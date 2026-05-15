const express = require('express');
const router = express.Router();

// In-memory storage (reset on server restart)
const comments = [];

// POST - Submit a comment
router.post('/', async (req, res) => {
    try {
        const { name, text, page } = req.body;
        if (!name || !text) return res.status(400).json({ error: 'Name and comment required' });
        if (name.length > 30) return res.status(400).json({ error: 'Name too long (max 30 characters)' });
        if (text.length > 300) return res.status(400).json({ error: 'Comment too long (max 300 characters)' });

        const comment = {
            id: 'cmt_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
            name: name.trim(),
            text: text.trim(),
            page: page || 'index',
            createdAt: new Date().toISOString()
        };
        comments.push(comment);

        // Keep only last 100 comments
        if (comments.length > 100) comments.shift();

        console.log(`💬 New comment from ${name}: ${text.substring(0, 40)}...`);
        res.status(201).json({ success: true, comment });
    } catch (error) {
        res.status(500).json({ error: 'Failed to save comment' });
    }
});

// GET - Get comments
router.get('/', async (req, res) => {
    try {
        const { page, limit = 20 } = req.query;
        let filtered = comments;
        if (page) filtered = comments.filter(c => c.page === page);
        filtered.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        res.json({ success: true, comments: filtered.slice(0, parseInt(limit)) });
    } catch (error) {
        res.status(500).json({ error: 'Failed to load comments' });
    }
});

module.exports = router;
