const express = require('express');
const router = express.Router();
const Chat = require('../models/Chat');
const Admin = require('../models/Admin');
const { protect } = require('../middleware/auth');

// ==================== USER: SEND MESSAGE ====================
router.post('/send', protect, async (req, res) => {
    try {
        const { message, category } = req.body;
        if (!message || message.trim().length < 5) {
            return res.status(400).json({ error: 'Message must be at least 5 characters' });
        }
        const chat = await Chat.create({
            user: req.user._id,
            userName: req.user.fullName,
            userEmail: req.user.email || '',
            message: message.trim(),
            category: category || 'general',
            status: 'pending'
        });
        console.log(`💬 New chat from ${req.user.fullName}: ${message.substring(0, 50)}...`);
        res.status(201).json({ success: true, chat, message: 'Message sent! An admin will respond soon.' });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==================== USER: GET OWN MESSAGES ====================
router.get('/my-messages', protect, async (req, res) => {
    try {
        const chats = await Chat.find({ user: req.user._id }).sort({ createdAt: -1 });
        res.json({ success: true, chats });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==================== GUEST: SEND MESSAGE (NO LOGIN REQUIRED) ====================
router.post('/guest/send', async (req, res) => {
    try {
        const { guestId, guestName, message, category } = req.body;
        
        if (!guestId || !guestName) {
            return res.status(400).json({ error: 'Guest ID and name are required' });
        }
        if (!message || message.trim().length < 3) {
            return res.status(400).json({ error: 'Message must be at least 3 characters' });
        }
        
        const chat = await Chat.create({
            user: null, // Guest users have no user ID
            userName: guestName.trim(),
            userEmail: `guest_${guestId}@guest.com`,
            message: message.trim(),
            category: category || 'general',
            status: 'pending',
            guestId: guestId,
            isGuest: true
        });
        
        console.log(`💬 New GUEST chat from ${guestName}: ${message.substring(0, 50)}...`);
        res.status(201).json({ success: true, chat, message: 'Message sent! Support will respond soon.' });
    } catch (error) { 
        console.error('Guest send error:', error);
        res.status(500).json({ error: error.message }); 
    }
});

// ==================== GUEST: GET MESSAGES ====================
router.get('/guest/messages', async (req, res) => {
    try {
        const { guestId } = req.query;
        
        if (!guestId) {
            return res.status(400).json({ error: 'Guest ID is required' });
        }
        
        const messages = await Chat.find({ 
            guestId: guestId,
            $or: [
                { isGuest: true },
                { user: null }
            ]
        }).sort({ createdAt: 1 });
        
        res.json({ success: true, messages });
    } catch (error) { 
        console.error('Guest messages error:', error);
        res.status(500).json({ error: error.message }); 
    }
});

// ==================== ADMIN/CEO: GET ALL MESSAGES ====================
router.get('/all', async (req, res) => {
    try {
        const { status, category } = req.query;
        const filter = {};
        if (status && status !== 'all') filter.status = status;
        if (category) filter.category = category;
        
        const chats = await Chat.find(filter).sort({ createdAt: -1 });
        
        const stats = {
            pending: await Chat.countDocuments({ status: 'pending' }),
            replied: await Chat.countDocuments({ status: 'replied' }),
            closed: await Chat.countDocuments({ status: 'closed' }),
            guest: await Chat.countDocuments({ isGuest: true }),
            registered: await Chat.countDocuments({ isGuest: { $ne: true }, user: { $ne: null } })
        };
        
        res.json({ success: true, chats, stats });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==================== ADMIN: REPLY TO USER MESSAGE ====================
router.put('/reply/:id', async (req, res) => {
    try {
        const { reply, category } = req.body;
        if (!reply || reply.trim().length < 3) {
            return res.status(400).json({ error: 'Reply must be at least 3 characters' });
        }
        
        const updateData = {
            reply: reply.trim(),
            repliedBy: req.body.adminId || req.user?._id,
            repliedByName: req.body.adminName || req.user?.fullName || 'Admin',
            status: 'replied',
            repliedAt: new Date()
        };
        
        if (category) updateData.category = category;
        
        const chat = await Chat.findByIdAndUpdate(req.params.id, updateData, { new: true });
        if (!chat) return res.status(404).json({ error: 'Message not found' });
        
        console.log(`✅ Reply sent to ${chat.userName}`);
        res.json({ success: true, chat, message: 'Reply sent!' });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==================== CEO: SEND MESSAGE TO ADMIN ====================
router.post('/ceo-send', async (req, res) => {
    try {
        const { adminId, subject, message } = req.body;
        const ceoPassword = req.headers['x-ceo-password'];
        
        if (!ceoPassword || ceoPassword !== process.env.CEO_PASSWORD) {
            return res.status(401).json({ error: 'CEO password required' });
        }
        
        if (!adminId || !subject || !message) {
            return res.status(400).json({ error: 'Admin ID, subject, and message are required' });
        }
        
        const admin = await Admin.findById(adminId);
        if (!admin) {
            return res.status(404).json({ error: 'Admin not found' });
        }
        
        const chat = await Chat.create({
            user: admin._id,
            userName: admin.firstName + ' ' + admin.surname,
            userEmail: admin.email,
            message: message.trim(),
            title: '👑 CEO: ' + subject,
            category: 'ceo_message',
            type: 'ceo_message',
            status: 'pending'
        });
        
        console.log(`👑 CEO message sent to admin ${admin.email}: ${subject}`);
        res.status(201).json({ success: true, chat, message: `Message sent to ${admin.firstName}!` });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==================== ADMIN: REPLY TO CEO ====================
router.put('/ceo-reply/:id', async (req, res) => {
    try {
        const { reply } = req.body;
        
        if (!reply || reply.trim().length < 3) {
            return res.status(400).json({ error: 'Reply must be at least 3 characters' });
        }
        
        const chat = await Chat.findByIdAndUpdate(req.params.id, {
            reply: reply.trim(),
            category: 'ceo_reply',
            status: 'replied',
            repliedAt: new Date()
        }, { new: true });
        
        if (!chat) return res.status(404).json({ error: 'Message not found' });
        
        console.log(`📨 Admin replied to CEO: ${chat.userName}`);
        res.json({ success: true, chat, message: 'Reply sent to CEO!' });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==================== GET CEO MESSAGES FOR ADMIN ====================
router.get('/ceo-messages/:adminId', async (req, res) => {
    try {
        const chats = await Chat.find({ 
            user: req.params.adminId,
            category: { $in: ['ceo_message', 'ceo_reply'] }
        }).sort({ createdAt: -1 });
        
        const unreadCount = await Chat.countDocuments({
            user: req.params.adminId,
            category: 'ceo_message',
            status: 'pending'
        });
        
        res.json({ success: true, chats, unreadCount });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

module.exports = router;
