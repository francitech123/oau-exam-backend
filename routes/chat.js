const express = require('express');
const router = express.Router();
const Chat = require('../models/Chat');
const { protect } = require('../middleware/auth');

// User: Send message
router.post('/send', protect, async (req, res) => {
    try {
        const { message, category } = req.body;
        if (!message || message.trim().length < 5) return res.status(400).json({ error: 'Message must be at least 5 characters' });
        const chat = await Chat.create({
            user: req.user._id,
            userName: req.user.fullName,
            userEmail: req.user.email || '',
            message: message.trim(),
            category: category || 'general',
            status: 'pending'
        });
        res.status(201).json({ success: true, chat, message: 'Message sent! An admin will respond soon.' });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// User: Get own messages
router.get('/my-messages', protect, async (req, res) => {
    try {
        const chats = await Chat.find({ user: req.user._id }).sort({ createdAt: -1 });
        res.json({ success: true, chats });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// Admin: Get all messages
router.get('/all', protect, async (req, res) => {
    try {
        const { status } = req.query;
        const filter = {};
        if (status) filter.status = status;
        const chats = await Chat.find(filter).sort({ createdAt: -1 }).populate('user', 'fullName username email');
        res.json({ success: true, chats, stats: { pending: await Chat.countDocuments({ status: 'pending' }), replied: await Chat.countDocuments({ status: 'replied' }), closed: await Chat.countDocuments({ status: 'closed' }) } });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// Admin: Reply to message
router.put('/reply/:id', protect, async (req, res) => {
    try {
        const { reply } = req.body;
        if (!reply || reply.trim().length < 3) return res.status(400).json({ error: 'Reply must be at least 3 characters' });
        const chat = await Chat.findByIdAndUpdate(req.params.id, {
            reply: reply.trim(),
            repliedBy: req.user._id,
            repliedByName: req.user.fullName || 'Admin',
            status: 'replied',
            repliedAt: new Date()
        }, { new: true });
        if (!chat) return res.status(404).json({ error: 'Message not found' });
        res.json({ success: true, chat, message: 'Reply sent!' });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

module.exports = router;
