const express = require('express');
const router = express.Router();
const User = require('../models/User');

// Get full leaderboard
router.get('/', async (req, res) => {
    try {
        console.log('Fetching leaderboard...');
        
        const users = await User.find({ 'scores.0': { $exists: true } })
            .select('fullName username faculty department level examsTaken testsTaken totalStudyTime scores createdAt')
            .lean();

        const leaderboard = users.map(user => {
            let totalPercentage = 0;
            let scoreCount = 0;
            
            if (user.scores && user.scores.length > 0) {
                user.scores.forEach(s => {
                    let pct = 0;
                    if (s.percentage) {
                        pct = s.percentage;
                    } else if (s.totalQuestions > 0) {
                        pct = Math.round((s.score / s.totalQuestions) * 100);
                    }
                    totalPercentage += pct;
                    scoreCount++;
                });
            }
            
            const averageScore = scoreCount > 0 ? Math.round(totalPercentage / scoreCount) : 0;
            const firstName = (user.fullName || 'User').split(' ')[0];
            const displayName = firstName.substring(0, 2).toLowerCase() + '****';
            
            return {
                id: user._id,
                displayName: displayName,
                fullName: user.fullName,
                username: user.username,
                faculty: user.faculty || 'N/A',
                department: user.department || 'N/A',
                level: user.level || '100',
                examsTaken: user.examsTaken || 0,
                testsTaken: user.testsTaken || 0,
                totalStudyTime: user.totalStudyTime || 0,
                averageScore: averageScore,
                joinedDate: user.createdAt
            };
        })
        .filter(user => user.examsTaken > 0)
        .sort((a, b) => b.averageScore - a.averageScore)
        .slice(0, 50);

        console.log('Leaderboard loaded:', leaderboard.length, 'students');

        res.json({ 
            success: true,
            leaderboard,
            total: leaderboard.length,
            timestamp: new Date().toISOString()
        });

    } catch (error) {
        console.error('Leaderboard error:', error);
        res.status(500).json({ error: 'Failed to fetch leaderboard' });
    }
});

// Get top 3 only
router.get('/top', async (req, res) => {
    try {
        const users = await User.find({ 'scores.0': { $exists: true } })
            .select('fullName faculty department level examsTaken scores')
            .lean();

        const top3 = users.map(user => {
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
                averageScore: count > 0 ? Math.round(totalPct / count) : 0
            };
        })
        .filter(u => u.examsTaken > 0)
        .sort((a, b) => b.averageScore - a.averageScore)
        .slice(0, 3);

        res.json({ success: true, top3 });
    } catch (error) {
        console.error('Top 3 error:', error);
        res.status(500).json({ error: 'Failed to fetch top 3' });
    }
});

// Get total ranked count
router.get('/count', async (req, res) => {
    try {
        const count = await User.countDocuments({ 'scores.0': { $exists: true }, examsTaken: { $gt: 0 } });
        res.json({ success: true, totalRanked: count });
    } catch (error) {
        res.status(500).json({ error: 'Failed to get count' });
    }
});

module.exports = router;
