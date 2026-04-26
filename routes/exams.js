const express = require('express');
const router = express.Router();
const User = require('../models/User');
const { protect } = require('../middleware/auth');

router.post('/session/submit', protect, async (req, res) => {
    try {
        const { courseCode, score, timeSpent } = req.body;
        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        user.examsTaken = (user.examsTaken || 0) + 1;
        user.totalStudyTime = (user.totalStudyTime || 0) + Math.floor((timeSpent || 0) / 1000);
        if (!user.scores) user.scores = [];
        user.scores.push({
            course: courseCode || 'Unknown',
            score: score || 0,
            percentage: score || 0,
            mode: 'exam',
            date: new Date()
        });
        
        const today = new Date().toDateString();
        const lastStr = user.lastActive ? new Date(user.lastActive).toDateString() : null;
        if (lastStr !== today) {
            const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
            user.currentStreak = (lastStr === yesterday.toDateString()) ? (user.currentStreak || 0) + 1 : 1;
            if (user.currentStreak > (user.longestStreak || 0)) user.longestStreak = user.currentStreak;
            user.lastActive = new Date();
        }
        
        await user.save();
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Failed' });
    }
});

module.exports = router;
