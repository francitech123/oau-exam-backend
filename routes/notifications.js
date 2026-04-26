const express = require('express');
const router = express.Router();
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

// GET all notifications for user
router.get('/', protect, async (req, res) => {
    try {
        const notifications = await Notification.find({
            $or: [{ user: req.user._id }, { isGlobal: true }]
        }).sort({ createdAt: -1 }).limit(50);
        
        res.json({ success: true, notifications });
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch notifications' });
    }
});

// CREATE notification (called by submit.html after exam)
router.post('/create', protect, async (req, res) => {
    try {
        const { courseCode, score, correctCount, totalQuestions } = req.body;
        
        const notification = await Notification.create({
            user: req.user._id,
            title: '📝 Exam Completed!',
            message: 'You scored ' + score + '% in ' + courseCode + '. ' + correctCount + '/' + totalQuestions + ' correct.',
            type: score >= 70 ? 'success' : score >= 50 ? 'info' : 'warning'
        });
        
        console.log('NOTIFICATION CREATED:', notification.message);
        
        res.status(201).json({ success: true, notification });
    } catch (error) {
        res.status(500).json({ error: 'Failed to create notification' });
    }
});

// Mark all as read
router.put('/read', protect, async (req, res) => {
    try {
        await Notification.updateMany({ user: req.user._id, read: false }, { read: true });
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Failed to mark read' });
    }
});

module.exports = router;
