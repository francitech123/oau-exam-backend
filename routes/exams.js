const express = require('express');
const router = express.Router();
const User = require('../models/User');
const { protect } = require('../middleware/auth');

// This file ONLY records exam count and saves scores
// It does NOT create notifications - that's done by submit.html directly

router.post('/session/submit', protect, async (req, res) => {
    try {
        const { courseCode, score, correctCount, totalQuestions, timeSpent } = req.body;
        
        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        // Count the exam
        user.examsTaken = (user.examsTaken || 0) + 1;
        user.totalStudyTime = (user.totalStudyTime || 0) + Math.floor((timeSpent || 0) / 1000);
        
        // Save score
        if (!user.scores) user.scores = [];
        user.scores.push({
            course: courseCode || 'Unknown',
            score: score || 0,
            totalQuestions: totalQuestions || 0,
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
        
        console.log('EXAM RECORDED:', user.username, '-', courseCode, '-', score + '%');
        
        res.json({ success: true, score: score, examsTaken: user.examsTaken });
        
    } catch (error) {
        console.error('Submit error:', error);
        res.status(500).json({ error: 'Failed to submit exam' });
    }
});

module.exports = router;
