const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Score = require('../models/Score');
const Question = require('../models/Question');
const Course = require('../models/Course');
const { protect } = require('../middleware/auth');

// ==================== START TEST SESSION ====================
router.post('/session/start', protect, async (req, res) => {
    try {
        const { courseCode } = req.body;
        
        if (!courseCode) {
            return res.status(400).json({ error: 'Course code is required' });
        }

        const course = await Course.findOne({ code: courseCode.toUpperCase() });
        if (!course) {
            return res.status(404).json({ error: 'Course not found' });
        }

        // Get test questions
        const limit = course.testSettings?.numberOfQuestions || 20;
        const timeLimit = course.testSettings?.timeLimit || 15;
        
        const questions = await Question.find({
            courseCode: courseCode.toUpperCase(),
            mode: 'test',
            isActive: true
        })
        .select('-createdBy -__v')
        .limit(limit)
        .sort({ createdAt: -1 });

        if (!questions.length) {
            return res.status(404).json({ error: 'No test questions available for this course yet' });
        }

        // Shuffle questions
        const shuffled = questions.sort(() => Math.random() - 0.5).slice(0, limit);

        res.json({
            success: true,
            course: courseCode.toUpperCase(),
            courseName: course.name,
            questions: shuffled,
            timeLimit: timeLimit,
            totalQuestions: shuffled.length
        });

    } catch (error) {
        console.error('Start test error:', error);
        res.status(500).json({ error: 'Failed to start test' });
    }
});

// ==================== SUBMIT TEST SESSION ====================
router.post('/session/submit', protect, async (req, res) => {
    try {
        const { 
            courseCode, 
            answers, 
            timeSpent, 
            correctCount, 
            totalQuestions, 
            percentage,
            questions,
            sessionId,
            mode
        } = req.body;
        
        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        // Calculate score if not provided
        let finalCorrectCount = correctCount || 0;
        let finalTotalQuestions = totalQuestions || 0;
        let finalPercentage = percentage || 0;
        
        if (questions && answers && (!correctCount || !percentage)) {
            finalTotalQuestions = questions.length;
            finalCorrectCount = 0;
            
            questions.forEach((q, i) => {
                if (answers[i] !== null && answers[i] !== undefined && answers[i] === q.correctOption) {
                    finalCorrectCount++;
                }
            });
            
            finalPercentage = finalTotalQuestions > 0 
                ? Math.round((finalCorrectCount / finalTotalQuestions) * 100) 
                : 0;
        }
        
        // Update user stats
        user.testsTaken = (user.testsTaken || 0) + 1;
        user.totalStudyTime = (user.totalStudyTime || 0) + Math.floor((timeSpent || 0) / 1000);
        user.lastActive = new Date();
        user.lastLogin = new Date();
        
        // Save score to user's scores array
        if (!user.scores) user.scores = [];
        user.scores.push({
            course: courseCode || 'Unknown',
            courseCode: courseCode || 'Unknown',
            score: finalCorrectCount,
            percentage: finalPercentage,
            totalQuestions: finalTotalQuestions,
            correctAnswers: finalCorrectCount,
            mode: mode || 'test',
            timeSpent: timeSpent || 0,
            date: new Date()
        });
        
        // Also save to Score model for analytics
        try {
            await Score.create({
                user: user._id,
                courseCode: courseCode || 'Unknown',
                score: finalCorrectCount,
                percentage: finalPercentage,
                mode: mode || 'test',
                totalQuestions: finalTotalQuestions,
                correctAnswers: finalCorrectCount,
                timeSpent: timeSpent || 0,
                sessionId: sessionId || ''
            });
        } catch (scoreError) {
            console.log('Score model save failed:', scoreError.message);
        }
        
        // Update average score
        if (user.scores.length > 0) {
            const sum = user.scores.reduce((total, s) => total + (s.percentage || 0), 0);
            user.averageScore = Math.round(sum / user.scores.length);
        }
        
        // Update streak
        const today = new Date().toDateString();
        const lastStr = user.lastActive ? new Date(user.lastActive).toDateString() : null;
        if (lastStr !== today) {
            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);
            
            if (lastStr === yesterday.toDateString()) {
                user.currentStreak = (user.currentStreak || 0) + 1;
            } else {
                user.currentStreak = 1;
            }
            
            if (user.currentStreak > (user.longestStreak || 0)) {
                user.longestStreak = user.currentStreak;
            }
        }
        
        // Check achievements
        if (!user.achievements) user.achievements = [];
        
        // First test achievement
        if (user.testsTaken === 1 && !user.achievements.find(a => a.title === 'First Test')) {
            user.achievements.push({
                title: 'First Test',
                description: 'Completed your first practice test!',
                icon: '🧪',
                dateEarned: new Date()
            });
        }
        
        // 5 tests achievement
        if (user.testsTaken >= 5 && !user.achievements.find(a => a.title === 'Practice Master')) {
            user.achievements.push({
                title: 'Practice Master',
                description: 'Completed 5 practice tests!',
                icon: '🎯',
                dateEarned: new Date()
            });
        }
        
        // 10 tests achievement
        if (user.testsTaken >= 10 && !user.achievements.find(a => a.title === 'Test Warrior')) {
            user.achievements.push({
                title: 'Test Warrior',
                description: 'Completed 10 practice tests!',
                icon: '⚔️',
                dateEarned: new Date()
            });
        }
        
        // Perfect score achievement
        if (finalPercentage === 100 && !user.achievements.find(a => a.title === 'Perfect Score')) {
            user.achievements.push({
                title: 'Perfect Score',
                description: 'Scored 100% on a test!',
                icon: '🌟',
                dateEarned: new Date()
            });
        }
        
        // High score achievement (90%+)
        if (finalPercentage >= 90 && !user.achievements.find(a => a.title === 'High Scorer')) {
            user.achievements.push({
                title: 'High Scorer',
                description: 'Scored 90% or above on a test!',
                icon: '🏆',
                dateEarned: new Date()
            });
        }
        
        await user.save();
        
        // Calculate grade
        let grade = 'F';
        if (finalPercentage >= 70) grade = 'A';
        else if (finalPercentage >= 60) grade = 'B';
        else if (finalPercentage >= 50) grade = 'C';
        else if (finalPercentage >= 45) grade = 'D';
        else if (finalPercentage >= 40) grade = 'E';
        
        // Send notification for milestone achievements
        try {
            const Notification = require('../models/Notification');
            
            // Notify on first test
            if (user.testsTaken === 1) {
                await Notification.create({
                    user: user._id,
                    title: '🧪 First Test Completed!',
                    message: `Great job! You scored ${finalPercentage}% on your first test. Keep practicing to improve!`,
                    type: 'success'
                });
            }
            
            // Notify on high score
            if (finalPercentage >= 80) {
                await Notification.create({
                    user: user._id,
                    title: '🌟 Excellent Performance!',
                    message: `You scored ${finalPercentage}% on your ${courseCode} test. Outstanding work!`,
                    type: 'success'
                });
            }
            
            // Notify on streak milestones
            if (user.currentStreak === 7) {
                await Notification.create({
                    user: user._id,
                    title: '🔥 7-Day Streak!',
                    message: 'You\'ve been studying for 7 days in a row! Keep the streak alive!',
                    type: 'success'
                });
            }
        } catch (notifError) {
            console.log('Notification error:', notifError.message);
        }
        
        console.log(`✅ Test submitted: ${user.username} - ${courseCode} - ${finalPercentage}% (${finalCorrectCount}/${finalTotalQuestions})`);
        
        res.json({ 
            success: true, 
            message: 'Test submitted successfully!',
            score: {
                course: courseCode,
                correctCount: finalCorrectCount,
                totalQuestions: finalTotalQuestions,
                percentage: finalPercentage,
                grade: grade,
                timeSpent: timeSpent || 0
            },
            stats: {
                testsTaken: user.testsTaken,
                averageScore: user.averageScore,
                currentStreak: user.currentStreak,
                longestStreak: user.longestStreak,
                totalStudyTime: user.totalStudyTime
            },
            achievements: user.achievements?.slice(-3) || [] // Return last 3 achievements
        });
        
    } catch (error) {
        console.error('Test submit error:', error);
        res.status(500).json({ error: 'Failed to submit test. Please try again.' });
    }
});

// ==================== GET TEST HISTORY ====================
router.get('/history', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('scores testsTaken averageScore');
        
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        // Filter only test scores
        const testScores = (user.scores || []).filter(s => s.mode === 'test');
        
        // Get recent from Score model
        const recentScores = await Score.find({ 
            user: req.user._id, 
            mode: 'test' 
        })
        .sort({ createdAt: -1 })
        .limit(20)
        .select('courseCode score percentage totalQuestions correctAnswers timeSpent createdAt');
        
        res.json({
            success: true,
            stats: {
                testsTaken: user.testsTaken || 0,
                averageScore: user.averageScore || 0
            },
            recentTests: recentScores,
            allTestScores: testScores.slice(-50) // Last 50 test scores
        });
        
    } catch (error) {
        console.error('Test history error:', error);
        res.status(500).json({ error: 'Failed to fetch test history' });
    }
});

// ==================== GET TEST STATS FOR A COURSE ====================
router.get('/stats/:courseCode', protect, async (req, res) => {
    try {
        const { courseCode } = req.params;
        const user = await User.findById(req.user._id).select('scores');
        
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        const courseScores = (user.scores || []).filter(s => 
            s.courseCode === courseCode.toUpperCase() && s.mode === 'test'
        );
        
        const totalTests = courseScores.length;
        const averageScore = totalTests > 0 
            ? Math.round(courseScores.reduce((sum, s) => sum + (s.percentage || 0), 0) / totalTests)
            : 0;
        const bestScore = totalTests > 0 
            ? Math.max(...courseScores.map(s => s.percentage || 0))
            : 0;
        const latestScore = totalTests > 0 
            ? courseScores[courseScores.length - 1].percentage 
            : 0;
        
        res.json({
            success: true,
            courseCode: courseCode.toUpperCase(),
            stats: {
                totalTests,
                averageScore,
                bestScore,
                latestScore,
                scores: courseScores.slice(-10) // Last 10 scores
            }
        });
        
    } catch (error) {
        console.error('Test stats error:', error);
        res.status(500).json({ error: 'Failed to fetch test stats' });
    }
});

// ==================== GET LEADERBOARD (Test Mode) ====================
router.get('/leaderboard', async (req, res) => {
    try {
        const { limit = 20 } = req.query;
        
        const users = await User.find({ testsTaken: { $gt: 0 } })
            .select('fullName username faculty level profilePicture testsTaken averageScore currentStreak isPremium')
            .sort({ averageScore: -1, testsTaken: -1 })
            .limit(parseInt(limit));
        
        const leaderboard = users.map((user, index) => ({
            rank: index + 1,
            fullName: user.fullName,
            username: user.username,
            faculty: user.faculty,
            level: user.level,
            profilePicture: user.profilePicture,
            testsTaken: user.testsTaken,
            averageScore: user.averageScore,
            currentStreak: user.currentStreak,
            isPremium: user.isPremium || false
        }));
        
        res.json({
            success: true,
            leaderboard,
            totalParticipants: await User.countDocuments({ testsTaken: { $gt: 0 } })
        });
        
    } catch (error) {
        console.error('Leaderboard error:', error);
        res.status(500).json({ error: 'Failed to fetch leaderboard' });
    }
});

// ==================== GET TEST QUESTIONS REVIEW ====================
router.post('/review', protect, async (req, res) => {
    try {
        const { courseCode, questionIds } = req.body;
        
        if (!questionIds || !Array.isArray(questionIds)) {
            return res.status(400).json({ error: 'Question IDs are required' });
        }
        
        const questions = await Question.find({
            _id: { $in: questionIds },
            mode: 'test',
            isActive: true
        }).select('text options correctOption explanation hint courseCode');
        
        res.json({
            success: true,
            questions: questions.map(q => ({
                id: q._id,
                text: q.text,
                options: q.options,
                correctOption: q.correctOption,
                explanation: q.explanation || 'No explanation available',
                hint: q.hint || ''
            }))
        });
        
    } catch (error) {
        console.error('Review error:', error);
        res.status(500).json({ error: 'Failed to fetch review' });
    }
});

module.exports = router;
