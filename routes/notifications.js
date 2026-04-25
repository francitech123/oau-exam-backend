const express = require('express');
const router = express.Router();
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

// Get user notifications
router.get('/', protect, async (req, res) => {
    try {
        const notifications = await Notification.find({
            $or: [
                { user: req.user._id },
                { isGlobal: true }
            ]
        })
        .sort({ createdAt: -1 })
        .limit(50);

        const unreadCount = notifications.filter(n => !n.read).length;

        res.json({
            success: true,
            notifications,
            unreadCount,
            total: notifications.length
        });
    } catch (error) {
        console.error('Get notifications error:', error);
        res.status(500).json({ error: 'Failed to fetch notifications' });
    }
});

// Mark all as read
router.put('/read', protect, async (req, res) => {
    try {
        const result = await Notification.updateMany(
            { user: req.user._id, read: false },
            { read: true }
        );
        res.json({ success: true, markedRead: result.modifiedCount });
    } catch (error) {
        console.error('Mark read error:', error);
        res.status(500).json({ error: 'Failed to mark as read' });
    }
});

// Mark single as read
router.put('/read/:id', protect, async (req, res) => {
    try {
        const notification = await Notification.findOneAndUpdate(
            { _id: req.params.id, user: req.user._id },
            { read: true },
            { new: true }
        );
        if (!notification) {
            return res.status(404).json({ error: 'Notification not found' });
        }
        res.json({ success: true, notification });
    } catch (error) {
        console.error('Mark single error:', error);
        res.status(500).json({ error: 'Failed to update notification' });
    }
});

// Delete notification
router.delete('/:id', protect, async (req, res) => {
    try {
        const notification = await Notification.findOneAndDelete({
            _id: req.params.id,
            user: req.user._id
        });
        if (!notification) {
            return res.status(404).json({ error: 'Notification not found' });
        }
        res.json({ success: true, message: 'Notification deleted' });
    } catch (error) {
        console.error('Delete error:', error);
        res.status(500).json({ error: 'Failed to delete notification' });
    }
});

// Get unread count only
router.get('/unread-count', protect, async (req, res) => {
    try {
        const count = await Notification.countDocuments({
            user: req.user._id,
            read: false
        });
        res.json({ success: true, unreadCount: count });
    } catch (error) {
        console.error('Count error:', error);
        res.status(500).json({ error: 'Failed to get unread count' });
    }
});

// Create test notification
router.post('/test', protect, async (req, res) => {
    try {
        const { title, message, type } = req.body;
        const notification = await Notification.create({
            user: req.user._id,
            title: title || 'Test Notification',
            message: message || 'This is a test notification.',
            type: type || 'info'
        });
        res.status(201).json({ success: true, notification });
    } catch (error) {
        console.error('Test error:', error);
        res.status(500).json({ error: 'Failed to create test notification' });
    }
});

// Create global notification (admin only)
router.post('/global', protect, async (req, res) => {
    try {
        if (!req.user.isAdmin) {
            return res.status(403).json({ error: 'Only admins can send global notifications' });
        }
        const { title, message, type, link } = req.body;
        const notification = await Notification.create({
            isGlobal: true,
            title: title || 'Announcement',
            message: message || 'New update available!',
            type: type || 'update',
            link: link || null
        });
        res.status(201).json({ success: true, notification });
    } catch (error) {
        console.error('Global error:', error);
        res.status(500).json({ error: 'Failed to create global notification' });
    }
});

module.exports = router;
