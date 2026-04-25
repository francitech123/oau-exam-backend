const express = require('express');
const router = express.Router();
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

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

router.put('/read', protect, async (req, res) => {
    try {
        await Notification.updateMany({ user: req.user._id, read: false }, { read: true });
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Failed to mark as read' });
    }
});

module.exports = router;
