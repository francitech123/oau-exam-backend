const express = require('express');
const router = express.Router();
const User = require('../models/User');
const { protect } = require('../middleware/auth');

// Get user scores
router.get('/my-scores', protect, async (req, res) => {
    try {
        const Score = require('../models/Score');
        const scores = await Score.find({ user: req.user._id })
            .sort({ createdAt: -1 })
            .limit(50)
            .select('courseCode mode score total percentage timeSpent createdAt');
        res.json({ success: true, scores });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get score by ID
router.get('/:id', protect, async (req, res) => {
    try {
        const Score = require('../models/Score');
        const score = await Score.findById(req.params.id);
        if (!score) return res.status(404).json({ error: 'Score not found' });
        if (score.user.toString() !== req.user._id.toString() && !req.user.isAdmin) {
            return res.status(403).json({ error: 'Not authorized' });
        }
        res.json({ success: true, score });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
