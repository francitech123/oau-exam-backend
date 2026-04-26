const express = require('express');
const router = express.Router();
const User = require('../models/User');

router.get('/', async (req, res) => {
    try {
        const users = await User.find({ 'scores.0': { $exists: true }, examsTaken: { $gt: 0 } })
            .select('fullName faculty department level examsTaken scores createdAt').lean();

        const leaderboard = users.map(user => {
            let totalPct = 0, count = 0;
            (user.scores || []).forEach(s => {
                totalPct += (s.percentage !== undefined ? s.percentage : (s.score || 0));
                count++;
            });
            const avg = count > 0 ? Math.round(totalPct / count) : 0;
            const fn = (user.fullName || 'User').split(' ')[0];
            return {
                displayName: fn.substring(0, 2).toLowerCase() + '****',
                faculty: user.faculty || '', department: user.department || '',
                level: user.level || '100', examsTaken: user.examsTaken || 0,
                averageScore: avg, joinedDate: user.createdAt
            };
        }).sort((a, b) => b.averageScore - a.averageScore).slice(0, 50);

        res.json({ leaderboard });
    } catch (error) {
        res.status(500).json({ error: 'Failed' });
    }
});

module.exports = router;
