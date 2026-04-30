const express = require('express');
const router = express.Router();
const Score = require('../models/Score');
const User = require('../models/User');

router.get('/', async (req, res) => {
    try {
        const leaderboardData = await Score.aggregate([
            { $group: { _id: '$user', totalExams: { $sum: 1 }, totalPercentage: { $sum: '$percentage' }, totalScore: { $sum: '$score' }, totalQuestions: { $sum: '$total' } } },
            { $sort: { totalPercentage: -1 } },
            { $limit: 50 }
        ]);
        const userIds = leaderboardData.map(item => item._id);
        const users = await User.find({ _id: { $in: userIds } }).select('fullName faculty department level createdAt scores examsTaken').lean();
        const userMap = {}; users.forEach(u => { userMap[u._id.toString()] = u; });
        const leaderboard = [];
        leaderboardData.forEach(item => {
            const user = userMap[item._id.toString()]; if (!user) return;
            const avg = Math.round(item.totalPercentage / item.totalExams);
            const fn = (user.fullName || 'Student').split(' ')[0];
            leaderboard.push({ displayName: fn.substring(0,2).toLowerCase()+'****', fullName: user.fullName, faculty: user.faculty||'', department: user.department||'', level: user.level||'100', examsTaken: item.totalExams, averageScore: avg, totalScore: item.totalScore, totalQuestions: item.totalQuestions, joinedDate: user.createdAt });
        });
        const included = leaderboard.map(l => l.fullName);
        users.forEach(user => {
            if (included.includes(user.fullName)) return;
            if (!user.scores || !user.scores.length) return;
            let tp=0,c=0; user.scores.forEach(s=>{tp+=(s.percentage!==undefined?s.percentage:(s.score||0));c++;});
            const avg=c>0?Math.round(tp/c):0; const fn=(user.fullName||'Student').split(' ')[0];
            leaderboard.push({ displayName: fn.substring(0,2).toLowerCase()+'****', fullName: user.fullName, faculty: user.faculty||'', department: user.department||'', level: user.level||'100', examsTaken: user.examsTaken||c, averageScore: avg, totalScore: tp, totalQuestions: 0, joinedDate: user.createdAt });
        });
        leaderboard.sort((a,b)=>b.averageScore-a.averageScore);
        res.json({ success: true, leaderboard: leaderboard.slice(0,50) });
    } catch (error) { res.status(500).json({ error: 'Failed', details: error.message }); }
});

module.exports = router;
