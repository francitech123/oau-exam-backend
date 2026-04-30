const express = require('express');
const router = express.Router();
const Score = require('../models/Score');
const User = require('../models/User');

router.get('/', async (req, res) => {
    try {
        // Get scores from the Score model, grouped by user
        const leaderboardData = await Score.aggregate([
            {
                $group: {
                    _id: '$user',
                    totalExams: { $sum: 1 },
                    totalPercentage: { $sum: '$percentage' },
                    totalScore: { $sum: '$score' },
                    totalQuestions: { $sum: '$total' }
                }
            },
            { $sort: { totalPercentage: -1 } },
            { $limit: 50 }
        ]);

        // Get user details for each score group
        const userIds = leaderboardData.map(item => item._id);
        const users = await User.find({ _id: { $in: userIds } })
            .select('fullName faculty department level createdAt scores examsTaken')
            .lean();

        const userMap = {};
        users.forEach(u => { 
            userMap[u._id.toString()] = u; 
        });

        const leaderboard = [];

        // Add users from Score model
        leaderboardData.forEach(item => {
            const userId = item._id.toString();
            const user = userMap[userId];
            if (!user) return;
            
            const avgScore = Math.round(item.totalPercentage / item.totalExams);
            const firstName = (user.fullName || 'Student').split(' ')[0];
            
            leaderboard.push({
                displayName: firstName.substring(0, 2).toLowerCase() + '****',
                fullName: user.fullName,
                faculty: user.faculty || '',
                department: user.department || '',
                level: user.level || '100',
                examsTaken: item.totalExams,
                averageScore: avgScore,
                totalScore: item.totalScore,
                totalQuestions: item.totalQuestions,
                joinedDate: user.createdAt,
                source: 'new'
            });
        });

        // Also include users who have scores in the old format (user.scores array)
        const alreadyIncluded = leaderboard.map(l => l.fullName);
        const legacyUsers = users.filter(u => 
            (u.scores && u.scores.length > 0) && 
            !alreadyIncluded.includes(u.fullName)
        );

        legacyUsers.forEach(user => {
            let totalPct = 0, count = 0;
            (user.scores || []).forEach(s => {
                totalPct += (s.percentage !== undefined ? s.percentage : (s.score || 0));
                count++;
            });
            const avgScore = count > 0 ? Math.round(totalPct / count) : 0;
            const firstName = (user.fullName || 'Student').split(' ')[0];
            
            leaderboard.push({
                displayName: firstName.substring(0, 2).toLowerCase() + '****',
                fullName: user.fullName,
                faculty: user.faculty || '',
                department: user.department || '',
                level: user.level || '100',
                examsTaken: user.examsTaken || count,
                averageScore: avgScore,
                totalScore: totalPct,
                totalQuestions: 0,
                joinedDate: user.createdAt,
                source: 'legacy'
            });
        });

        // Also get users who have examsTaken > 0 but no scores in either system
        const existingIds = leaderboard.map(l => {
            const u = users.find(us => us.fullName === l.fullName);
            return u ? u._id : null;
        }).filter(Boolean);
        
        const remainingUsers = await User.find({
            examsTaken: { $gt: 0 },
            _id: { $nin: existingIds }
        }).select('fullName faculty department level examsTaken createdAt').lean();

        remainingUsers.forEach(user => {
            const firstName = (user.fullName || 'Student').split(' ')[0];
            leaderboard.push({
                displayName: firstName.substring(0, 2).toLowerCase() + '****',
                fullName: user.fullName,
                faculty: user.faculty || '',
                department: user.department || '',
                level: user.level || '100',
                examsTaken: user.examsTaken || 0,
                averageScore: 0,
                totalScore: 0,
                totalQuestions: 0,
                joinedDate: user.createdAt,
                source: 'remaining'
            });
        });

        // Sort by average score descending
        leaderboard.sort((a, b) => b.averageScore - a.averageScore);
        const top50 = leaderboard.slice(0, 50);

        console.log(`✅ Leaderboard: ${top50.length} students ranked`);
        res.json({ success: true, leaderboard: top50 });
    } catch (error) {
        console.error('Leaderboard error:', error);
        res.status(500).json({ error: 'Failed to load leaderboard', details: error.message });
    }
});

module.exports = router;
