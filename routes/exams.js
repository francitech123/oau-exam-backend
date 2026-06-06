const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Score = require('../models/Score');
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

// Helper function to update leaderboard ranks
async function updateLeaderboardRanks() {
    try {
        // Get all non-admin users sorted by average score
        const users = await User.find({ isAdmin: false })
            .select('_id averageScore examsTaken')
            .sort({ averageScore: -1, examsTaken: -1 });
        
        // Update ranks
        let rank = 1;
        for (const user of users) {
            await User.findByIdAndUpdate(user._id, { leaderboardRank: rank });
            rank++;
        }
        console.log(`✅ Leaderboard updated: ${users.length} users ranked`);
        return true;
    } catch (error) {
        console.error('Leaderboard update error:', error);
        return false;
    }
}

// Helper to check and award achievements
async function checkAchievements(user) {
    const achievements = user.achievements || [];
    let newAchievements = [];
    
    // First exam
    if (user.examsTaken === 1 && !achievements.find(a => a.title === 'First Exam')) {
        newAchievements.push({
            title: 'First Exam',
            description: 'Completed your first exam!',
            icon: '📝',
            dateEarned: new Date()
        });
    }
    
    // Perfect score
    const lastScore = user.scores[user.scores.length - 1];
    if (lastScore && lastScore.percentage === 100 && !achievements.find(a => a.title === 'Perfect Score')) {
        newAchievements.push({
            title: 'Perfect Score',
            description: 'Scored 100% on an exam!',
            icon: '🌟',
            dateEarned: new Date()
        });
    }
    
    // 5 exams
    if (user.examsTaken >= 5 && !achievements.find(a => a.title === 'Dedicated')) {
        newAchievements.push({
            title: 'Dedicated',
            description: 'Completed 5 exams!',
            icon: '🏆',
            dateEarned: new Date()
        });
    }
    
    // 10 exams
    if (user.examsTaken >= 10 && !achievements.find(a => a.title === 'Scholar')) {
        newAchievements.push({
            title: 'Scholar',
            description: 'Completed 10 exams!',
            icon: '🎓',
            dateEarned: new Date()
        });
    }
    
    // 25 exams
    if (user.examsTaken >= 25 && !achievements.find(a => a.title === 'Master')) {
        newAchievements.push({
            title: 'Master',
            description: 'Completed 25 exams!',
            icon: '👑',
            dateEarned: new Date()
        });
    }
    
    if (newAchievements.length) {
        user.achievements = [...achievements, ...newAchievements];
    }
    
    return newAchievements;
}

// ==================== EXAM SUBMIT ENDPOINT ====================
router.post('/session/submit', protect, async (req, res) => {
    try {
        const { courseCode, correctCount, totalQuestions, timeSpent, percentage, score } = req.body;
        
        // Handle both field naming conventions
        const correct = correctCount || score || 0;
        const total = totalQuestions || 0;
        const pct = percentage || (total > 0 ? Math.round((correct / total) * 100) : 0);
        
        console.log(`📊 Exam submission received:`, { courseCode, correct, total, pct, timeSpent });
        
        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        // Save score to user's scores array
        if (!user.scores) user.scores = [];
        
        const newScore = {
            course: courseCode || 'Unknown',
            courseCode: courseCode || 'Unknown',
            score: correct,
            percentage: pct,
            totalQuestions: total,
            correctAnswers: correct,
            mode: 'exam',
            timeSpent: timeSpent || 0,
            date: new Date()
        };
        
        user.scores.push(newScore);
        
        // Update user stats
        user.examsTaken = (user.examsTaken || 0) + 1;
        user.totalStudyTime = (user.totalStudyTime || 0) + Math.floor((timeSpent || 0) / 1000);
        
        // Save to Score model for analytics
        try {
            await Score.create({
                user: user._id,
                courseCode: courseCode || 'Unknown',
                score: correct,
                percentage: pct,
                mode: 'exam',
                totalQuestions: total,
                correctAnswers: correct,
                timeSpent: timeSpent || 0
            });
            console.log(`✅ Score saved to Score model`);
        } catch (scoreError) {
            console.error('Score model save error:', scoreError.message);
        }
        
        // Update average score
        if (user.scores.length > 0) {
            const sum = user.scores.reduce((total, s) => total + (s.percentage || 0), 0);
            user.averageScore = Math.round(sum / user.scores.length);
            console.log(`📊 New average score: ${user.averageScore}% (based on ${user.scores.length} scores)`);
        }
        
        // Update streak
        const today = new Date().toDateString();
        const lastActiveStr = user.lastActive ? new Date(user.lastActive).toDateString() : null;
        
        if (lastActiveStr !== today) {
            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);
            const yesterdayStr = yesterday.toDateString();
            
            if (lastActiveStr === yesterdayStr) {
                user.currentStreak = (user.currentStreak || 0) + 1;
            } else {
                user.currentStreak = 1;
            }
            
            if (user.currentStreak > (user.longestStreak || 0)) {
                user.longestStreak = user.currentStreak;
            }
        }
        
        user.lastActive = new Date();
        user.lastLogin = new Date();
        
        // Check achievements
        const newAchievements = await checkAchievements(user);
        
        await user.save();
        console.log(`✅ User ${user.username} updated: examsTaken=${user.examsTaken}, avgScore=${user.averageScore}, streak=${user.currentStreak}`);
        
        // Create notification
        let notificationMessage = '';
        let notificationType = 'success';
        let notificationTitle = '📊 Exam Completed!';
        
        if (pct >= 70) {
            notificationMessage = `🎉 Excellent work! You scored ${pct}% on ${courseCode}. Keep up the great performance!`;
            notificationType = 'success';
        } else if (pct >= 50) {
            notificationMessage = `✅ Good job! You scored ${pct}% on ${courseCode}. Review the questions you missed to improve further.`;
            notificationType = 'info';
        } else {
            notificationMessage = `📚 You scored ${pct}% on ${courseCode}. Don't give up! Review the material and try again. Every attempt makes you better!`;
            notificationType = 'warning';
        }
        
        try {
            await Notification.create({
                user: user._id,
                title: notificationTitle,
                message: notificationMessage,
                type: notificationType,
                isRead: false
            });
            console.log(`✅ Notification created for ${user.username}`);
        } catch (notifError) {
            console.error('Notification creation failed:', notifError.message);
        }
        
        // Update leaderboard
        await updateLeaderboardRanks();
        
        // Get updated user for response
        const updatedUser = await User.findById(user._id).select('examsTaken testsTaken averageScore currentStreak leaderboardRank scores');
        
        res.json({ 
            success: true, 
            message: 'Exam submitted successfully',
            stats: {
                examsTaken: updatedUser.examsTaken,
                testsTaken: updatedUser.testsTaken,
                averageScore: updatedUser.averageScore,
                currentStreak: updatedUser.currentStreak,
                leaderboardRank: updatedUser.leaderboardRank
            },
            newAchievements: newAchievements
        });
        
    } catch (error) {
        console.error('Exam submit error:', error);
        res.status(500).json({ error: 'Failed to submit exam: ' + error.message });
    }
});

// ==================== TEST SUBMIT ENDPOINT ====================
router.post('/test/submit', protect, async (req, res) => {
    try {
        const { courseCode, correctCount, totalQuestions, timeSpent, percentage, score } = req.body;
        
        const correct = correctCount || score || 0;
        const total = totalQuestions || 0;
        const pct = percentage || (total > 0 ? Math.round((correct / total) * 100) : 0);
        
        console.log(`🧪 Test submission received:`, { courseCode, correct, total, pct });
        
        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        // Save score to user's scores array
        if (!user.scores) user.scores = [];
        
        user.scores.push({
            course: courseCode || 'Unknown',
            courseCode: courseCode || 'Unknown',
            score: correct,
            percentage: pct,
            totalQuestions: total,
            correctAnswers: correct,
            mode: 'test',
            timeSpent: timeSpent || 0,
            date: new Date()
        });
        
        // Update user stats
        user.testsTaken = (user.testsTaken || 0) + 1;
        user.totalStudyTime = (user.totalStudyTime || 0) + Math.floor((timeSpent || 0) / 1000);
        
        // Save to Score model
        try {
            await Score.create({
                user: user._id,
                courseCode: courseCode || 'Unknown',
                score: correct,
                percentage: pct,
                mode: 'test',
                totalQuestions: total,
                correctAnswers: correct,
                timeSpent: timeSpent || 0
            });
        } catch (scoreError) {
            console.error('Score model save error:', scoreError.message);
        }
        
        // Update average score
        if (user.scores.length > 0) {
            const sum = user.scores.reduce((total, s) => total + (s.percentage || 0), 0);
            user.averageScore = Math.round(sum / user.scores.length);
        }
        
        // Update streak
        const today = new Date().toDateString();
        const lastActiveStr = user.lastActive ? new Date(user.lastActive).toDateString() : null;
        
        if (lastActiveStr !== today) {
            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);
            if (lastActiveStr === yesterday.toDateString()) {
                user.currentStreak = (user.currentStreak || 0) + 1;
            } else {
                user.currentStreak = 1;
            }
            if (user.currentStreak > (user.longestStreak || 0)) {
                user.longestStreak = user.currentStreak;
            }
        }
        
        user.lastActive = new Date();
        
        await user.save();
        console.log(`✅ Test saved for ${user.username}: testsTaken=${user.testsTaken}, avgScore=${user.averageScore}`);
        
        // Create notification
        try {
            await Notification.create({
                user: user._id,
                title: '🧪 Test Completed!',
                message: `You scored ${pct}% on ${courseCode} test. ${pct >= 50 ? 'Great job!' : 'Keep practicing!'}`,
                type: pct >= 50 ? 'success' : 'info',
                isRead: false
            });
        } catch (notifError) {
            console.error('Notification creation failed:', notifError.message);
        }
        
        // Update leaderboard
        await updateLeaderboardRanks();
        
        res.json({ 
            success: true, 
            message: 'Test submitted successfully',
            stats: {
                testsTaken: user.testsTaken,
                averageScore: user.averageScore,
                currentStreak: user.currentStreak
            }
        });
        
    } catch (error) {
        console.error('Test submit error:', error);
        res.status(500).json({ error: 'Failed to submit test: ' + error.message });
    }
});

// ==================== GET USER STATS ====================
router.get('/stats', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('examsTaken testsTaken totalStudyTime currentStreak longestStreak scores achievements averageScore leaderboardRank');
        
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        // Calculate average from scores array
        let avgScore = user.averageScore || 0;
        if (user.scores && user.scores.length > 0 && !avgScore) {
            const sum = user.scores.reduce((total, s) => total + (s.percentage || 0), 0);
            avgScore = Math.round(sum / user.scores.length);
        }
        
        res.json({
            success: true,
            stats: {
                examsTaken: user.examsTaken || 0,
                testsTaken: user.testsTaken || 0,
                totalStudyTime: user.totalStudyTime || 0,
                currentStreak: user.currentStreak || 0,
                longestStreak: user.longestStreak || 0,
                averageScore: avgScore,
                leaderboardRank: user.leaderboardRank || 0,
                scores: user.scores || [],
                achievements: user.achievements || []
            }
        });
        
    } catch (error) {
        console.error('Stats error:', error);
        res.status(500).json({ error: 'Failed to fetch stats' });
    }
});

// ==================== GET USER HISTORY ====================
router.get('/history', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('scores examsTaken testsTaken averageScore');
        
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        // Get recent scores from Score model
        const recentScores = await Score.find({ user: req.user._id })
            .sort({ createdAt: -1 })
            .limit(20);
        
        res.json({
            success: true,
            scores: user.scores || [],
            scoreModelScores: recentScores,
            stats: {
                examsTaken: user.examsTaken || 0,
                testsTaken: user.testsTaken || 0,
                averageScore: user.averageScore || 0
            }
        });
        
    } catch (error) {
        console.error('History error:', error);
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
