const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Score = require('../models/Score');
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

// Helper function to update leaderboard ranks
async function updateLeaderboardRanks() {
    try {
        // Get all users sorted by average score
        const users = await User.find({ isAdmin: false })
            .select('_id averageScore examsTaken')
            .sort({ averageScore: -1, examsTaken: -1 });
        
        // Update ranks
        for (let i = 0; i < users.length; i++) {
            await User.findByIdAndUpdate(users[i]._id, { leaderboardRank: i + 1 });
        }
        console.log(`✅ Leaderboard updated: ${users.length} users ranked`);
    } catch (error) {
        console.error('Leaderboard update error:', error);
    }
}

router.post('/session/submit', protect, async (req, res) => {
    try {
        const { courseCode, score, correctCount, totalQuestions, timeSpent, percentage } = req.body;
        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        const pct = percentage || (totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0);
        const correct = correctCount || score || 0;
        const total = totalQuestions || 0;
        
        console.log(`📊 Exam submitted: ${user.username} | ${courseCode} | Score: ${correct}/${total} (${pct}%)`);
        
        // Save score to user's scores array
        if (!user.scores) user.scores = [];
        user.scores.push({
            course: courseCode || 'Unknown',
            courseCode: courseCode || 'Unknown',
            score: correct,
            percentage: pct,
            totalQuestions: total,
            correctAnswers: correct,
            mode: 'exam',
            timeSpent: timeSpent || 0,
            date: new Date()
        });
        
        // Update user stats
        user.examsTaken = (user.examsTaken || 0) + 1;
        user.totalStudyTime = (user.totalStudyTime || 0) + Math.floor((timeSpent || 0) / 1000);
        
        // Save to Score model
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
            user.currentStreak = (lastStr === yesterday.toDateString()) ? (user.currentStreak || 0) + 1 : 1;
            if (user.currentStreak > (user.longestStreak || 0)) {
                user.longestStreak = user.currentStreak;
            }
        }
        user.lastActive = new Date();
        user.lastLogin = new Date();
        
        // Check achievements
        if (!user.achievements) user.achievements = [];
        
        // First exam achievement
        if (user.examsTaken === 1 && !user.achievements.find(a => a.title === 'First Exam')) {
            user.achievements.push({
                title: 'First Exam',
                description: 'Completed your first exam!',
                icon: '📝',
                dateEarned: new Date()
            });
            console.log(`🏆 Achievement unlocked: First Exam for ${user.username}`);
        }
        
        // Perfect score achievement
        if (pct === 100 && !user.achievements.find(a => a.title === 'Perfect Score')) {
            user.achievements.push({
                title: 'Perfect Score',
                description: 'Scored 100% on an exam!',
                icon: '🌟',
                dateEarned: new Date()
            });
            console.log(`🏆 Achievement unlocked: Perfect Score for ${user.username}`);
        }
        
        // 5 exams achievement
        if (user.examsTaken >= 5 && !user.achievements.find(a => a.title === 'Dedicated')) {
            user.achievements.push({
                title: 'Dedicated',
                description: 'Completed 5 exams!',
                icon: '🏆',
                dateEarned: new Date()
            });
            console.log(`🏆 Achievement unlocked: Dedicated for ${user.username}`);
        }
        
        // 10 exams achievement
        if (user.examsTaken >= 10 && !user.achievements.find(a => a.title === 'Scholar')) {
            user.achievements.push({
                title: 'Scholar',
                description: 'Completed 10 exams!',
                icon: '🎓',
                dateEarned: new Date()
            });
            console.log(`🏆 Achievement unlocked: Scholar for ${user.username}`);
        }
        
        await user.save();
        
        // ==================== CREATE NOTIFICATION ====================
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
            console.log(`✅ Notification created for ${user.username}: ${pct}% on ${courseCode}`);
        } catch (notifError) {
            console.log('Notification creation failed:', notifError.message);
        }
        
        // Update leaderboard ranks
        await updateLeaderboardRanks();
        
        res.json({ 
            success: true, 
            message: 'Exam submitted successfully',
            stats: {
                examsTaken: user.examsTaken,
                averageScore: user.averageScore,
                currentStreak: user.currentStreak,
                leaderboardRank: user.leaderboardRank
            }
        });
        
    } catch (error) {
        console.error('Exam submit error:', error);
        res.status(500).json({ error: 'Failed to submit exam: ' + error.message });
    }
});

// Test submission endpoint (for test mode)
router.post('/test/submit', protect, async (req, res) => {
    try {
        const { courseCode, score, correctCount, totalQuestions, timeSpent, percentage } = req.body;
        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        const pct = percentage || (totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0);
        const correct = correctCount || score || 0;
        const total = totalQuestions || 0;
        
        console.log(`📊 Test submitted: ${user.username} | ${courseCode} | Score: ${correct}/${total} (${pct}%)`);
        
        // Save score to user's scores array (with mode 'test')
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
            user.currentStreak = (lastStr === yesterday.toDateString()) ? (user.currentStreak || 0) + 1 : 1;
            if (user.currentStreak > (user.longestStreak || 0)) {
                user.longestStreak = user.currentStreak;
            }
        }
        user.lastActive = new Date();
        
        await user.save();
        
        // Create notification for test completion
        try {
            await Notification.create({
                user: user._id,
                title: '🧪 Test Completed!',
                message: `You scored ${pct}% on ${courseCode} test. ${pct >= 50 ? 'Great job!' : 'Keep practicing!'}`,
                type: pct >= 50 ? 'success' : 'info',
                isRead: false
            });
            console.log(`✅ Test notification created for ${user.username}`);
        } catch (notifError) {
            console.log('Notification creation failed:', notifError.message);
        }
        
        // Update leaderboard ranks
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

// Get user exam history
router.get('/history', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('scores examsTaken testsTaken averageScore currentStreak longestStreak');
        
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        // Get scores from Score model as well
        const scoreModelScores = await Score.find({ user: req.user._id })
            .sort({ createdAt: -1 })
            .limit(20);
        
        res.json({
            success: true,
            scores: user.scores || [],
            scoreModelScores: scoreModelScores,
            stats: {
                examsTaken: user.examsTaken,
                testsTaken: user.testsTaken,
                averageScore: user.averageScore,
                currentStreak: user.currentStreak,
                longestStreak: user.longestStreak
            }
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
