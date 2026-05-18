const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Score = require('../models/Score');
const { protect } = require('../middleware/auth');

router.post('/session/submit', protect, async (req, res) => {
    try {
        const { courseCode, score, correctCount, totalQuestions, timeSpent, percentage } = req.body;
        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        // Update user stats
        user.testsTaken = (user.testsTaken || 0) + 1;
        user.totalStudyTime = (user.totalStudyTime || 0) + Math.floor((timeSpent || 0) / 1000);
        
        const pct = percentage || (totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0);
        
        // Save score to user's scores array
        if (!user.scores) user.scores = [];
        user.scores.push({
            course: courseCode || 'Unknown',
            courseCode: courseCode || 'Unknown',
            score: correctCount || score || 0,
            percentage: pct,
            totalQuestions: totalQuestions || 0,
            correctAnswers: correctCount || 0,
            mode: 'test',
            timeSpent: timeSpent || 0,
            date: new Date()
        });
        
        // Also save to Score model for analytics
        try {
            await Score.create({
                user: user._id,
                courseCode: courseCode || 'Unknown',
                score: correctCount || score || 0,
                percentage: pct,
                mode: 'test',
                totalQuestions: totalQuestions || 0,
                correctAnswers: correctCount || 0,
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
        user.lastLogin = new Date();
        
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
        
        await user.save();
        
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
        res.status(500).json({ error: 'Failed to submit test' });
    }
});

module.exports = router;
