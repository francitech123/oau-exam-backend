const express = require('express');
const router = express.Router();
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

// Get notifications - FIXED: No duplicates, global + personal combined
router.get('/', protect, async (req, res) => {
    try {
        const { search, filter } = req.query;
        
        // Build query
        const query = { user: req.user._id };
        
        // If search provided, filter by title or message
        if (search && search.trim()) {
            const regex = new RegExp(search.trim(), 'i');
            query.$or = [
                { title: regex },
                { message: regex }
            ];
        }
        
        // If filter provided
        if (filter === 'unread') {
            query.isRead = false;
        } else if (filter === 'read') {
            query.isRead = true;
        }
        
        const notifications = await Notification.find(query)
            .sort({ createdAt: -1 })
            .limit(50);
        
        // Count unread
        const unreadCount = await Notification.countDocuments({ user: req.user._id, isRead: false });
        
        res.json({ 
            success: true, 
            notifications,
            unreadCount
        });
    } catch (error) {
        console.error('Load notifications error:', error);
        res.status(500).json({ error: 'Failed to load notifications' });
    }
});

// Mark single notification as read
router.put('/:id/read', protect, async (req, res) => {
    try {
        const notification = await Notification.findOneAndUpdate(
            { _id: req.params.id, user: req.user._id },
            { isRead: true },
            { new: true }
        );
        if (!notification) return res.status(404).json({ error: 'Not found' });
        res.json({ success: true, notification });
    } catch (error) {
        res.status(500).json({ error: 'Failed to mark as read' });
    }
});

// Mark all as read
router.put('/mark-all-read', protect, async (req, res) => {
    try {
        const result = await Notification.updateMany(
            { user: req.user._id, isRead: false },
            { isRead: true }
        );
        res.json({ 
            success: true, 
            message: `${result.modifiedCount} notifications marked as read`,
            count: result.modifiedCount
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to mark all as read' });
    }
});

// Delete single notification
router.delete('/:id', protect, async (req, res) => {
    try {
        const notification = await Notification.findOneAndDelete({ 
            _id: req.params.id, 
            user: req.user._id 
        });
        if (!notification) return res.status(404).json({ error: 'Not found' });
        res.json({ success: true, message: 'Notification deleted' });
    } catch (error) {
        res.status(500).json({ error: 'Failed to delete notification' });
    }
});

// Delete all notifications
router.delete('/clear-all', protect, async (req, res) => {
    try {
        const result = await Notification.deleteMany({ user: req.user._id });
        res.json({ 
            success: true, 
            message: `${result.deletedCount} notifications cleared`,
            count: result.deletedCount
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to clear notifications' });
    }
});

module.exports = router;
