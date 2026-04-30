const express = require('express');
const router = express.Router();
const Score = require('../models/Score');
const User = require('../models/User');

router.get('/', async (req, res) => {
    try {
        const leaderboard = [];
        const seenUsers = new Set();

        // 1. Get scores from Score model (new system)
        const scoreData = await Score.aggregate([
            { $group: { _id: '$user', totalExams: { $sum: 1 }, totalPercentage: { $sum: '$percentage' }, totalScore: { $sum: '$score' }, totalQuestions: { $sum: '$total' } } },
            { $sort: { totalPercentage: -1 } },
            { $limit: 50 }
        ]);

        if (scoreData.length > 0) {
            const userIds = scoreData.map(s => s._id);
            const users = await User.find({ _id: { $in: userIds } }).select('fullName faculty department level createdAt').lean();
            const userMap = {};
            users.forEach(u => { userMap[u._id.toString()] = u; });

            scoreData.forEach(item => {
                const user = userMap[item._id.toString()];
                if (!user) return;
                seenUsers.add(user._id.toString());
                const avg = Math.round(item.totalPercentage / item.totalExams);
                const fn = (user.fullName || 'Student').split(' ')[0];
                leaderboard.push({
                    displayName: fn.substring(0, 2).toLowerCase() + '****',
                    fullName: user.fullName,
                    faculty: user.faculty || '',
                    department: user.department || '',
                    level: user.level || '100',
                    examsTaken: item.totalExams,
                    averageScore: avg,
                    joinedDate: user.createdAt
                });
            });
        }

        // 2. Get users with scores array (old system + backward compatibility)
        const legacyUsers = await User.find({ scores: { $exists: true, $not: { $size: 0 } } })
            .select('fullName faculty department level examsTaken scores createdAt')
            .lean();

        legacyUsers.forEach(user => {
            if (seenUsers.has(user._id.toString())) return;
            seenUsers.add(user._id.toString());
            let totalPct = 0, count = 0;
            (user.scores || []).forEach(s => {
                totalPct += (s.percentage !== undefined ? s.percentage : (s.score || 0));
                count++;
            });
            const avg = count > 0 ? Math.round(totalPct / count) : 0;
            const fn = (user.fullName || 'Student').split(' ')[0];
            leaderboard.push({
                displayName: fn.substring(0, 2).toLowerCase() + '****',
                fullName: user.fullName,
                faculty: user.faculty || '',
                department: user.department || '',
                level: user.level || '100',
                examsTaken: user.examsTaken || count,
                averageScore: avg,
                joinedDate: user.createdAt
            });
        });

        // 3. Also check users with examsTaken > 0 but no scores array
        const remainingUsers = await User.find({ 
            examsTaken: { $gt: 0 },
            _id: { $nin: Array.from(seenUsers).map(id => require('mongoose').Types.ObjectId(id)) }
        }).select('fullName faculty department level examsTaken createdAt').lean();

        remainingUsers.forEach(user => {
            const fn = (user.fullName || 'Student').split(' ')[0];
            leaderboard.push({
                displayName: fn.substring(0, 2).toLowerCase() + '****',
                fullName: user.fullName,
                faculty: user.faculty || '',
                department: user.department || '',
                level: user.level || '100',
                examsTaken: user.examsTaken || 0,
                averageScore: 0,
                joinedDate: user.createdAt
            });
        });

        // Sort and return top 50
        leaderboard.sort((a, b) => b.averageScore - a.averageScore);
        const top50 = leaderboard.slice(0, 50);

        console.log(`✅ Leaderboard: ${top50.length} students`);
        res.json({ success: true, leaderboard: top50 });
    } catch (error) {
        console.error('Leaderboard error:', error);
        res.status(500).json({ error: 'Failed to load leaderboard', details: error.message });
    }
});

module.exports = router;
