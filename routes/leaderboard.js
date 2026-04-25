const express = require('express');
const router = express.Router();
const User = require('../models/User');

router.get('/', async (req, res) => {
    try {
        const users = await User.find({ 'scores.0': { $exists: true } })
            .select('fullName faculty department level examsTaken scores createdAt')
            .lean();

        const leaderboard = users.map(user => {
            let totalPct = 0;
            let count = 0;
            
            if (user.scores && user.scores.length > 0) {
                user.scores.forEach(s => {
                    // Try percentage first, then calculate
                    let pct = 0;
                    if (s.percentage !== undefined && s.percentage !== null) {
                        pct = s.percentage;
                    } else if (s.totalQuestions > 0) {
                        pct = Math.round((s.score / s.totalQuestions) * 100);
                    }
                    totalPct += pct;
                    count++;
                });
            }
            
            const avgScore = count > 0 ? Math.round(totalPct / count) : 0;
            
            const firstName = (user.fullName || 'User').split(' ')[0];
            
            return {
                displayName: firstName.substring(0, 2).toLowerCase() + '****',
                fullName: user.fullName,
                faculty: user.faculty || '',
                department: user.department || '',
                level: user.level || '100',
                examsTaken: user.examsTaken || 0,
                averageScore: avgScore,
                joinedDate: user.createdAt
            };
        })
        .filter(u => u.examsTaken > 0)
        .sort((a, b) => b.averageScore - a.averageScore)
        .slice(0, 50);

        console.log('Leaderboard:', leaderboard.length, 'students');
        if (leaderboard.length > 0) {
            console.log('Top:', leaderboard[0].displayName, leaderboard[0].averageScore + '%');
        }

        res.json({ leaderboard });
    } catch (error) {
        console.error('Leaderboard error:', error);
        res.status(500).json({ error: 'Failed to fetch leaderboard' });
    }
});

module.exports = router;
