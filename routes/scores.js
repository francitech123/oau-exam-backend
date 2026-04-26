const express = require('express');
const router = express.Router();
const User = require('../models/User');
const { protect } = require('../middleware/auth');

// Add score after exam
router.post('/add', protect, async (req, res) => {
    try {
        const { course, score, timeSpent } = req.body;
        
        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        // Count exam
        user.examsTaken = (user.examsTaken || 0) + 1;
        user.totalStudyTime = (user.totalStudyTime || 0) + Math.floor((timeSpent || 0) / 1000);
        
        // Save score
        if (!user.scores) user.scores = [];
        user.scores.push({
            course: course || 'Unknown',
            score: score || 0,
            percentage: score || 0,
            mode: 'exam',
            date: new Date()
        });
        
        // Update streak
        const today = new Date().toDateString();
        const lastStr = user.lastActive ? new Date(user.lastActive).toDateString() : null;
        if (lastStr !== today) {
            const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
            user.currentStreak = (lastStr === yesterday.toDateString()) ? (user.currentStreak || 0) + 1 : 1;
            if (user.currentStreak > (user.longestStreak || 0)) user.longestStreak = user.currentStreak;
            user.lastActive = new Date();
        }
        
        await user.save();
        
        console.log('✅ Score saved:', user.username, '-', course, '-', score + '%');
        
        res.json({ success: true, score: score, examsTaken: user.examsTaken });
    } catch (error) {
        console.error('Score save error:', error);
        res.status(500).json({ error: 'Failed to save score' });
    }
});

// Get all scores for a user
router.get('/my', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select('scores examsTaken');
        res.json({ scores: user.scores || [], examsTaken: user.examsTaken || 0 });
    } catch (error) {
        res.status(500).json({ error: 'Failed to get scores' });
    }
});

module.exports = router;
