const express = require('express');
const router = express.Router();
const User = require('../models/User');

router.get('/', async (req, res) => {
    try {
        // Find all users who have scores
        const users = await User.find({ 'scores.0': { $exists: true } })
            .select('fullName faculty department level examsTaken scores averageScore createdAt')
            .lean();

        console.log(`Found ${users.length} users with scores`);

        const leaderboard = users.map(user => {
            let totalPct = 0, count = 0;
            
            (user.scores || []).forEach(s => {
                totalPct += (s.percentage !== undefined ? s.percentage : (s.score || 0));
                count++;
            });
            
            const avg = count > 0 ? Math.round(totalPct / count) : (user.averageScore || 0);
            const firstName = (user.fullName || 'Student').split(' ')[0];
            
            return {
                displayName: firstName.substring(0, 2).toLowerCase() + '****',
                fullName: user.fullName,
                faculty: user.faculty || '',
                department: user.department || '',
                level: user.level || '100',
                examsTaken: user.examsTaken || count,
                averageScore: avg,
                joinedDate: user.createdAt
            };
        });

        leaderboard.sort((a, b) => b.averageScore - a.averageScore);
        const top50 = leaderboard.slice(0, 50);

        console.log(`Leaderboard: ${top50.length} students ranked`);
        res.json({ success: true, leaderboard: top50 });
    } catch (error) {
        console.error('Leaderboard error:', error);
        res.status(500).json({ error: 'Failed to load leaderboard' });
    }
});

module.exports = router;
