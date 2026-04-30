const express = require('express');
const router = express.Router();
const User = require('../models/User');

router.get('/', async (req, res) => {
    try {
        // Find all users who have taken at least one exam
        const users = await User.find({ 
            $or: [
                { 'scores.0': { $exists: true } },
                { examsTaken: { $gt: 0 } }
            ]
        })
        .select('fullName faculty department level examsTaken scores averageScore createdAt')
        .lean();

        console.log(`Found ${users.length} users with scores or exams`);

        const leaderboard = users.map(user => {
            let totalPct = 0;
            let count = 0;
            
            // Calculate from scores array
            if (user.scores && user.scores.length > 0) {
                user.scores.forEach(s => {
                    // Use percentage if available, otherwise calculate
                    const pct = s.percentage !== undefined 
                        ? s.percentage 
                        : (s.totalQuestions > 0 ? Math.round((s.score / s.totalQuestions) * 100) : 0);
                    totalPct += pct;
                    count++;
                });
            }
            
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

        // Sort by average score descending
        leaderboard.sort((a, b) => b.averageScore - a.averageScore);
        
        // Return top 50
        const top50 = leaderboard.slice(0, 50);

        console.log(`Leaderboard: ${top50.length} students ranked (top score: ${top50[0]?.averageScore || 0}%)`);
        res.json({ success: true, leaderboard: top50 });
    } catch (error) {
        console.error('Leaderboard error:', error);
        res.status(500).json({ error: 'Failed to load leaderboard' });
    }
});

module.exports = router;
