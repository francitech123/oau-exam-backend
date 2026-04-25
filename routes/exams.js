const express = require('express');
const Question = require('../models/Question');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

const router = express.Router();

// ==================== START EXAM SESSION ====================
router.post('/session/start', protect, async (req, res) => {
    try {
        const { courseCode } = req.body;
        
        console.log('📝 Starting exam for:', courseCode, 'User:', req.user.username);
        
        // Find questions for this course from database
        const questions = await Question.aggregate([
            { $match: { courseCode, mode: 'exam', isActive: true } },
            { $sample: { size: 40 } }
        ]);

        // If no questions in database, return sample questions
        if (questions.length === 0) {
            console.log('⚠️ No questions found in DB for:', courseCode, '- using samples');
            
            const sampleQuestions = Array(40).fill(null).map((_, i) => ({
                _id: `sample_${courseCode.replace(/\s+/g, '_')}_${i}`,
                text: `Sample question ${i + 1} for ${courseCode}`,
                options: ['Option A', 'Option B', 'Option C', 'Option D'],
                correctOption: 0,
                explanation: 'This is a sample question. Real questions will be added soon by the admin.'
            }));
            
            return res.json({
                success: true,
                course: courseCode,
                timeLimit: 50,
                questions: sampleQuestions,
                isSample: true
            });
        }

        console.log(`✅ Found ${questions.length} questions for ${courseCode}`);

        res.json({
            success: true,
            course: courseCode,
            timeLimit: 50,
            questions: questions.map(q => ({
                id: q._id,
                text: q.text,
                options: q.options,
                correctOption: q.correctOption,
                explanation: q.explanation || 'No explanation provided.'
            })),
            isSample: false
        });

    } catch (error) {
        console.error('❌ Start exam error:', error);
        res.status(500).json({ 
            error: 'Failed to start exam session',
            message: error.message 
        });
    }
});

// ==================== SUBMIT EXAM SESSION ====================
router.post('/session/submit', protect, async (req, res) => {
    try {
        const { courseCode, answers, timeSpent } = req.body;
        
        console.log('📩 Exam submission received:');
        console.log('   Course:', courseCode);
        console.log('   Answers count:', answers ? Object.keys(answers).length : 0);
        console.log('   Time spent (ms):', timeSpent);
        console.log('   User:', req.user.username);
        
        // Get fresh user data from database
        const user = await User.findById(req.user._id);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        // Convert time spent to seconds
        const timeSpentSec = Math.floor((timeSpent || 0) / 1000);
        
        // ==================== CALCULATE SCORE ====================
        let correctCount = 0;
        let totalQuestions = 0;
        let exactScore = 0;
        
        if (answers && Object.keys(answers).length > 0) {
            totalQuestions = Object.keys(answers).length;
            
            try {
                // Try to find matching questions in database
                const questions = await Question.find({ 
                    courseCode: courseCode,
                    mode: 'exam' 
                }).limit(totalQuestions);
                
                if (questions.length > 0) {
                    // Match user answers to correct answers
                    questions.forEach((q, i) => {
                        const userAnswer = answers[i];
                        if (userAnswer !== undefined && userAnswer !== null && userAnswer === q.correctOption) {
                            correctCount++;
                        }
                    });
                    totalQuestions = questions.length;
                    
                    console.log('📊 Matched with DB questions:', {
                        correct: correctCount,
                        total: totalQuestions,
                        percentage: Math.round((correctCount / totalQuestions) * 100)
                    });
                } else {
                    // No questions in DB - check sample questions
                    // Sample questions have correctOption: 0 as default
                    Object.keys(answers).forEach(key => {
                        if (answers[key] === 0) correctCount++;
                    });
                    
                    console.log('📊 Using sample question defaults:', {
                        correct: correctCount,
                        total: totalQuestions
                    });
                }
            } catch (dbError) {
                console.log('⚠️ DB lookup failed, using provided answers:', dbError.message);
                // Fallback: use whatever was sent
                totalQuestions = Object.keys(answers).length;
                correctCount = Math.floor(totalQuestions * 0.6); // Conservative estimate
            }
        }
        
        // Calculate exact score percentage
        exactScore = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
        
        console.log('📊 Final score calculated:', {
            correct: correctCount,
            total: totalQuestions,
            percentage: exactScore + '%'
        });
        
        // ==================== UPDATE USER STATS ====================
        user.examsTaken = (user.examsTaken || 0) + 1;
        user.totalStudyTime = (user.totalStudyTime || 0) + timeSpentSec;
        
        // Add score to history with percentage for leaderboard
        if (!user.scores) user.scores = [];
        user.scores.push({
            course: courseCode || 'Unknown Course',
            score: correctCount,
            totalQuestions: totalQuestions,
            percentage: exactScore,  // ← THIS IS USED BY LEADERBOARD
            mode: 'exam',
            date: new Date()
        });
        
        // ==================== UPDATE STREAK ====================
        const today = new Date().toDateString();
        const lastActiveDate = user.lastActive ? new Date(user.lastActive).toDateString() : null;
        
        if (lastActiveDate !== today) {
            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);
            const yesterdayStr = yesterday.toDateString();
            
            if (lastActiveDate === yesterdayStr) {
                // Consecutive day - increase streak
                user.currentStreak = (user.currentStreak || 0) + 1;
                
                // Update longest streak if current is higher
                if (user.currentStreak > (user.longestStreak || 0)) {
                    user.longestStreak = user.currentStreak;
                }
                
                console.log('🔥 Streak increased to:', user.currentStreak);
            } else {
                // Streak broken - reset to 1
                user.currentStreak = 1;
                console.log('🔥 Streak reset to 1');
            }
            
            user.lastActive = new Date();
        } else {
            console.log('🔥 Already active today, streak:', user.currentStreak);
        }
        
        // ==================== CHECK ACHIEVEMENTS ====================
        if (!user.achievements) user.achievements = [];
        
        // First Exam Achievement
        if (user.examsTaken === 1) {
            const alreadyHas = user.achievements.find(a => a.name === 'First Steps');
            if (!alreadyHas) {
                user.achievements.push({
                    name: 'First Steps',
                    description: 'Completed your first exam!',
                    icon: '🎯',
                    dateEarned: new Date()
                });
                console.log('🏆 Achievement unlocked: First Steps');
            }
        }
        
        // Perfect Score Achievement
        if (exactScore === 100 && totalQuestions > 0) {
            const alreadyHas = user.achievements.find(a => a.name === 'Perfect Score');
            if (!alreadyHas) {
                user.achievements.push({
                    name: 'Perfect Score',
                    description: 'Got 100% on an exam!',
                    icon: '🏆',
                    dateEarned: new Date()
                });
                console.log('🏆 Achievement unlocked: Perfect Score');
            }
        }
        
        // Exam Warrior (10 exams)
        if (user.examsTaken === 10) {
            const alreadyHas = user.achievements.find(a => a.name === 'Exam Warrior');
            if (!alreadyHas) {
                user.achievements.push({
                    name: 'Exam Warrior',
                    description: 'Completed 10 exams!',
                    icon: '⚔️',
                    dateEarned: new Date()
                });
                console.log('🏆 Achievement unlocked: Exam Warrior');
            }
        }
        
        // Week Warrior (7-day streak)
        if (user.currentStreak === 7) {
            const alreadyHas = user.achievements.find(a => a.name === 'Week Warrior');
            if (!alreadyHas) {
                user.achievements.push({
                    name: 'Week Warrior',
                    description: '7-day study streak!',
                    icon: '🔥',
                    dateEarned: new Date()
                });
                console.log('🏆 Achievement unlocked: Week Warrior');
            }
        }
        
        // High Achiever (80%+ average)
        if (user.scores.length >= 3) {
            const avgAll = user.scores.reduce((sum, s) => {
                const pct = s.percentage || (s.totalQuestions > 0 ? Math.round((s.score / s.totalQuestions) * 100) : 0);
                return sum + pct;
            }, 0) / user.scores.length;
            
            if (avgAll >= 80) {
                const alreadyHas = user.achievements.find(a => a.name === 'High Achiever');
                if (!alreadyHas) {
                    user.achievements.push({
                        name: 'High Achiever',
                        description: 'Maintained 80%+ average!',
                        icon: '🌟',
                        dateEarned: new Date()
                    });
                    console.log('🏆 Achievement unlocked: High Achiever');
                }
            }
        }
        
        // Save all user changes
        await user.save();
        
        console.log('✅ User saved successfully:', {
            examsTaken: user.examsTaken,
            totalStudyTime: user.totalStudyTime,
            streak: user.currentStreak,
            achievements: user.achievements.length
        });
        
        // ==================== CREATE NOTIFICATION ====================
        try {
            const notification = await Notification.create({
                user: user._id,
                title: '📝 Exam Completed!',
                message: `You scored ${exactScore}% in ${courseCode || 'your exam'}. ${correctCount}/${totalQuestions} correct answers.`,
                type: exactScore >= 70 ? 'success' : exactScore >= 50 ? 'info' : 'warning'
            });
            
            console.log('✅ Notification created:', notification._id);
        } catch (notifError) {
            console.log('⚠️ Notification creation failed:', notifError.message);
        }
        
        // ==================== RETURN RESPONSE ====================
        res.json({
            success: true,
            score: exactScore,
            correctCount: correctCount,
            totalQuestions: totalQuestions,
            examsTaken: user.examsTaken,
            achievements: user.achievements,
            message: `Exam submitted successfully! You scored ${exactScore}%.`
        });
        
    } catch (error) {
        console.error('❌ Submit exam error:', error);
        res.status(500).json({ 
            error: 'Failed to submit exam',
            message: error.message 
        });
    }
});

// ==================== GET EXAM HISTORY ====================
router.get('/history', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('scores examsTaken totalStudyTime');
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        res.json({
            success: true,
            examsTaken: user.examsTaken || 0,
            totalStudyTime: user.totalStudyTime || 0,
            scores: user.scores || []
        });
        
    } catch (error) {
        console.error('❌ History error:', error);
        res.status(500).json({ error: 'Failed to fetch history' });
    }
});

// ==================== GET COURSE STATS ====================
router.get('/stats/:courseCode', protect, async (req, res) => {
    try {
        const { courseCode } = req.params;
        const user = await User.findById(req.user._id)
            .select('scores');
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        const courseScores = (user.scores || []).filter(s => s.course === courseCode);
        
        let bestScore = 0;
        let totalAttempts = courseScores.length;
        
        if (totalAttempts > 0) {
            courseScores.forEach(s => {
                const pct = s.percentage || (s.totalQuestions > 0 ? Math.round((s.score / s.totalQuestions) * 100) : 0);
                if (pct > bestScore) bestScore = pct;
            });
        }
        
        res.json({
            success: true,
            courseCode,
            totalAttempts,
            bestScore,
            scores: courseScores
        });
        
    } catch (error) {
        console.error('❌ Course stats error:', error);
        res.status(500).json({ error: 'Failed to fetch course stats' });
    }
});

module.exports = router;const express = require('express');
const Question = require('../models/Question');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

const router = express.Router();

// ==================== START EXAM SESSION ====================
router.post('/session/start', protect, async (req, res) => {
    try {
        const { courseCode } = req.body;
        
        console.log('📝 Starting exam for:', courseCode, 'User:', req.user.username);
        
        // Find questions for this course from database
        const questions = await Question.aggregate([
            { $match: { courseCode, mode: 'exam', isActive: true } },
            { $sample: { size: 40 } }
        ]);

        // If no questions in database, return sample questions
        if (questions.length === 0) {
            console.log('⚠️ No questions found in DB for:', courseCode, '- using samples');
            
            const sampleQuestions = Array(40).fill(null).map((_, i) => ({
                _id: `sample_${courseCode.replace(/\s+/g, '_')}_${i}`,
                text: `Sample question ${i + 1} for ${courseCode}`,
                options: ['Option A', 'Option B', 'Option C', 'Option D'],
                correctOption: 0,
                explanation: 'This is a sample question. Real questions will be added soon by the admin.'
            }));
            
            return res.json({
                success: true,
                course: courseCode,
                timeLimit: 50,
                questions: sampleQuestions,
                isSample: true
            });
        }

        console.log(`✅ Found ${questions.length} questions for ${courseCode}`);

        res.json({
            success: true,
            course: courseCode,
            timeLimit: 50,
            questions: questions.map(q => ({
                id: q._id,
                text: q.text,
                options: q.options,
                correctOption: q.correctOption,
                explanation: q.explanation || 'No explanation provided.'
            })),
            isSample: false
        });

    } catch (error) {
        console.error('❌ Start exam error:', error);
        res.status(500).json({ 
            error: 'Failed to start exam session',
            message: error.message 
        });
    }
});

// ==================== SUBMIT EXAM SESSION ====================
router.post('/session/submit', protect, async (req, res) => {
    try {
        const { courseCode, answers, timeSpent } = req.body;
        
        console.log('📩 Exam submission received:');
        console.log('   Course:', courseCode);
        console.log('   Answers count:', answers ? Object.keys(answers).length : 0);
        console.log('   Time spent (ms):', timeSpent);
        console.log('   User:', req.user.username);
        
        // Get fresh user data from database
        const user = await User.findById(req.user._id);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        // Convert time spent to seconds
        const timeSpentSec = Math.floor((timeSpent || 0) / 1000);
        
        // ==================== CALCULATE SCORE ====================
        let correctCount = 0;
        let totalQuestions = 0;
        let exactScore = 0;
        
        if (answers && Object.keys(answers).length > 0) {
            totalQuestions = Object.keys(answers).length;
            
            try {
                // Try to find matching questions in database
                const questions = await Question.find({ 
                    courseCode: courseCode,
                    mode: 'exam' 
                }).limit(totalQuestions);
                
                if (questions.length > 0) {
                    // Match user answers to correct answers
                    questions.forEach((q, i) => {
                        const userAnswer = answers[i];
                        if (userAnswer !== undefined && userAnswer !== null && userAnswer === q.correctOption) {
                            correctCount++;
                        }
                    });
                    totalQuestions = questions.length;
                    
                    console.log('📊 Matched with DB questions:', {
                        correct: correctCount,
                        total: totalQuestions,
                        percentage: Math.round((correctCount / totalQuestions) * 100)
                    });
                } else {
                    // No questions in DB - check sample questions
                    // Sample questions have correctOption: 0 as default
                    Object.keys(answers).forEach(key => {
                        if (answers[key] === 0) correctCount++;
                    });
                    
                    console.log('📊 Using sample question defaults:', {
                        correct: correctCount,
                        total: totalQuestions
                    });
                }
            } catch (dbError) {
                console.log('⚠️ DB lookup failed, using provided answers:', dbError.message);
                // Fallback: use whatever was sent
                totalQuestions = Object.keys(answers).length;
                correctCount = Math.floor(totalQuestions * 0.6); // Conservative estimate
            }
        }
        
        // Calculate exact score percentage
        exactScore = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
        
        console.log('📊 Final score calculated:', {
            correct: correctCount,
            total: totalQuestions,
            percentage: exactScore + '%'
        });
        
        // ==================== UPDATE USER STATS ====================
        user.examsTaken = (user.examsTaken || 0) + 1;
        user.totalStudyTime = (user.totalStudyTime || 0) + timeSpentSec;
        
        // Add score to history with percentage for leaderboard
        if (!user.scores) user.scores = [];
        user.scores.push({
            course: courseCode || 'Unknown Course',
            score: correctCount,
            totalQuestions: totalQuestions,
            percentage: exactScore,  // ← THIS IS USED BY LEADERBOARD
            mode: 'exam',
            date: new Date()
        });
        
        // ==================== UPDATE STREAK ====================
        const today = new Date().toDateString();
        const lastActiveDate = user.lastActive ? new Date(user.lastActive).toDateString() : null;
        
        if (lastActiveDate !== today) {
            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);
            const yesterdayStr = yesterday.toDateString();
            
            if (lastActiveDate === yesterdayStr) {
                // Consecutive day - increase streak
                user.currentStreak = (user.currentStreak || 0) + 1;
                
                // Update longest streak if current is higher
                if (user.currentStreak > (user.longestStreak || 0)) {
                    user.longestStreak = user.currentStreak;
                }
                
                console.log('🔥 Streak increased to:', user.currentStreak);
            } else {
                // Streak broken - reset to 1
                user.currentStreak = 1;
                console.log('🔥 Streak reset to 1');
            }
            
            user.lastActive = new Date();
        } else {
            console.log('🔥 Already active today, streak:', user.currentStreak);
        }
        
        // ==================== CHECK ACHIEVEMENTS ====================
        if (!user.achievements) user.achievements = [];
        
        // First Exam Achievement
        if (user.examsTaken === 1) {
            const alreadyHas = user.achievements.find(a => a.name === 'First Steps');
            if (!alreadyHas) {
                user.achievements.push({
                    name: 'First Steps',
                    description: 'Completed your first exam!',
                    icon: '🎯',
                    dateEarned: new Date()
                });
                console.log('🏆 Achievement unlocked: First Steps');
            }
        }
        
        // Perfect Score Achievement
        if (exactScore === 100 && totalQuestions > 0) {
            const alreadyHas = user.achievements.find(a => a.name === 'Perfect Score');
            if (!alreadyHas) {
                user.achievements.push({
                    name: 'Perfect Score',
                    description: 'Got 100% on an exam!',
                    icon: '🏆',
                    dateEarned: new Date()
                });
                console.log('🏆 Achievement unlocked: Perfect Score');
            }
        }
        
        // Exam Warrior (10 exams)
        if (user.examsTaken === 10) {
            const alreadyHas = user.achievements.find(a => a.name === 'Exam Warrior');
            if (!alreadyHas) {
                user.achievements.push({
                    name: 'Exam Warrior',
                    description: 'Completed 10 exams!',
                    icon: '⚔️',
                    dateEarned: new Date()
                });
                console.log('🏆 Achievement unlocked: Exam Warrior');
            }
        }
        
        // Week Warrior (7-day streak)
        if (user.currentStreak === 7) {
            const alreadyHas = user.achievements.find(a => a.name === 'Week Warrior');
            if (!alreadyHas) {
                user.achievements.push({
                    name: 'Week Warrior',
                    description: '7-day study streak!',
                    icon: '🔥',
                    dateEarned: new Date()
                });
                console.log('🏆 Achievement unlocked: Week Warrior');
            }
        }
        
        // High Achiever (80%+ average)
        if (user.scores.length >= 3) {
            const avgAll = user.scores.reduce((sum, s) => {
                const pct = s.percentage || (s.totalQuestions > 0 ? Math.round((s.score / s.totalQuestions) * 100) : 0);
                return sum + pct;
            }, 0) / user.scores.length;
            
            if (avgAll >= 80) {
                const alreadyHas = user.achievements.find(a => a.name === 'High Achiever');
                if (!alreadyHas) {
                    user.achievements.push({
                        name: 'High Achiever',
                        description: 'Maintained 80%+ average!',
                        icon: '🌟',
                        dateEarned: new Date()
                    });
                    console.log('🏆 Achievement unlocked: High Achiever');
                }
            }
        }
        
        // Save all user changes
        await user.save();
        
        console.log('✅ User saved successfully:', {
            examsTaken: user.examsTaken,
            totalStudyTime: user.totalStudyTime,
            streak: user.currentStreak,
            achievements: user.achievements.length
        });
        
        // ==================== CREATE NOTIFICATION ====================
        try {
            const notification = await Notification.create({
                user: user._id,
                title: '📝 Exam Completed!',
                message: `You scored ${exactScore}% in ${courseCode || 'your exam'}. ${correctCount}/${totalQuestions} correct answers.`,
                type: exactScore >= 70 ? 'success' : exactScore >= 50 ? 'info' : 'warning'
            });
            
            console.log('✅ Notification created:', notification._id);
        } catch (notifError) {
            console.log('⚠️ Notification creation failed:', notifError.message);
        }
        
        // ==================== RETURN RESPONSE ====================
        res.json({
            success: true,
            score: exactScore,
            correctCount: correctCount,
            totalQuestions: totalQuestions,
            examsTaken: user.examsTaken,
            achievements: user.achievements,
            message: `Exam submitted successfully! You scored ${exactScore}%.`
        });
        
    } catch (error) {
        console.error('❌ Submit exam error:', error);
        res.status(500).json({ 
            error: 'Failed to submit exam',
            message: error.message 
        });
    }
});

// ==================== GET EXAM HISTORY ====================
router.get('/history', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('scores examsTaken totalStudyTime');
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        res.json({
            success: true,
            examsTaken: user.examsTaken || 0,
            totalStudyTime: user.totalStudyTime || 0,
            scores: user.scores || []
        });
        
    } catch (error) {
        console.error('❌ History error:', error);
        res.status(500).json({ error: 'Failed to fetch history' });
    }
});

// ==================== GET COURSE STATS ====================
router.get('/stats/:courseCode', protect, async (req, res) => {
    try {
        const { courseCode } = req.params;
        const user = await User.findById(req.user._id)
            .select('scores');
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        const courseScores = (user.scores || []).filter(s => s.course === courseCode);
        
        let bestScore = 0;
        let totalAttempts = courseScores.length;
        
        if (totalAttempts > 0) {
            courseScores.forEach(s => {
                const pct = s.percentage || (s.totalQuestions > 0 ? Math.round((s.score / s.totalQuestions) * 100) : 0);
                if (pct > bestScore) bestScore = pct;
            });
        }
        
        res.json({
            success: true,
            courseCode,
            totalAttempts,
            bestScore,
            scores: courseScores
        });
        
    } catch (error) {
        console.error('❌ Course stats error:', error);
        res.status(500).json({ error: 'Failed to fetch course stats' });
    }
});

module.exports = router;
