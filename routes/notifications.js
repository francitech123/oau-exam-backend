const express = require('express');
const router = express.Router();
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

// Get notifications for current user
router.get('/', protect, async (req, res) => {
    try {
        const { search, filter } = req.query;
        const query = { user: req.user._id };
        
        if (search && search.trim()) {
            const regex = new RegExp(search.trim(), 'i');
            query.$or = [{ title: regex }, { message: regex }];
        }
        
        if (filter === 'unread') query.isRead = false;
        else if (filter === 'read') query.isRead = true;
        
        const notifications = await Notification.find(query).sort({ createdAt: -1 }).limit(50);
        const unreadCount = await Notification.countDocuments({ user: req.user._id, isRead: false });
        
        res.json({ success: true, notifications, unreadCount });
    } catch (error) {
        res.status(500).json({ error: 'Failed to load notifications' });
    }
});

// Mark single notification as read
router.put('/:id/read', protect, async (req, res) => {
    try {
        await Notification.findOneAndUpdate({ _id: req.params.id, user: req.user._id }, { isRead: true });
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Failed' });
    }
});

// Mark all as read
router.put('/mark-all-read', protect, async (req, res) => {
    try {
        const result = await Notification.updateMany({ user: req.user._id, isRead: false }, { isRead: true });
        res.json({ success: true, count: result.modifiedCount });
    } catch (error) {
        res.status(500).json({ error: 'Failed' });
    }
});

// Delete single notification
router.delete('/:id', protect, async (req, res) => {
    try {
        await Notification.findOneAndDelete({ _id: req.params.id, user: req.user._id });
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Failed' });
    }
});

// Clear all notifications
router.delete('/clear-all', protect, async (req, res) => {
    try {
        const result = await Notification.deleteMany({ user: req.user._id });
        res.json({ success: true, count: result.deletedCount });
    } catch (error) {
        res.status(500).json({ error: 'Failed' });
    }
});

module.exports = router;
