const express = require('express');
const router = express.Router();
const User = require('../models/User');

router.get('/', async (req, res) => {
    try {
        const users = await User.find({ 'scores.0': { $exists: true } })
            .select('fullName faculty department level examsTaken scores createdAt')
            .lean();

        const leaderboard = users.map(user => {
            let totalPct = 0, count = 0;
            (user.scores || []).forEach(s => {
                const pct = s.percentage || (s.totalQuestions > 0 ? Math.round((s.score / s.totalQuestions) * 100) : 0);
                totalPct += pct; count++;
            });
            const firstName = (user.fullName || 'User').split(' ')[0];
            return {
                displayName: firstName.substring(0, 2) + '****',
                faculty: user.faculty || '',
                department: user.department || '',
                level: user.level || '100',
                examsTaken: user.examsTaken || 0,
                averageScore: count > 0 ? Math.round(totalPct / count) : 0,
                joinedDate: user.createdAt
            };
        }).filter(u => u.examsTaken > 0).sort((a, b) => b.averageScore - a.averageScore).slice(0, 50);

        res.json({ leaderboard });
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch leaderboard' });
    }
});

module.exports = router;
