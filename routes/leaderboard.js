const express = require('express');
const router = express.Router();
const User = require('../models/User');
const { protect } = require('../middleware/auth');

// Get leaderboard (ALL users ranked by average score)
router.get('/', async (req, res) => {
    try {
        // Get ALL users (including those with 0 exams)
        // Sort by average score descending (highest first)
        // Users with same average score are sorted by exams taken
        const users = await User.find({ 
            isAdmin: false
        })
        .select('fullName username averageScore examsTaken testsTaken leaderboardRank profilePicture faculty level department')
        .sort({ averageScore: -1, examsTaken: -1, testsTaken: -1 });
        
        // Update ranks based on average score
        let rank = 1;
        let prevScore = null;
        let rankOffset = 0;
        
        const leaderboard = users.map((user, index) => {
            // If same score as previous, keep same rank
            if (prevScore !== null && user.averageScore === prevScore) {
                rankOffset++;
            } else {
                rank = index + 1;
                rankOffset = 0;
            }
            prevScore = user.averageScore;
            
            // Update user's leaderboard rank in database
            User.findByIdAndUpdate(user._id, { leaderboardRank: rank }).catch(() => {});
            
            return {
                rank: rank,
                fullName: user.fullName,
                username: user.username,
                averageScore: user.averageScore || 0,
                examsTaken: user.examsTaken || 0,
                testsTaken: user.testsTaken || 0,
                profilePicture: user.profilePicture,
                faculty: user.faculty || '',
                level: user.level || '100',
                department: user.department || ''
            };
        });
        
        // Calculate stats
        const totalStudents = leaderboard.length;
        const totalExams = leaderboard.reduce((sum, u) => sum + u.examsTaken, 0);
        const avgScoreAll = totalStudents > 0 
            ? Math.round(leaderboard.reduce((sum, u) => sum + u.averageScore, 0) / totalStudents) 
            : 0;
        
        res.json({ 
            success: true, 
            leaderboard,
            stats: {
                totalStudents,
                totalExams,
                averageScore: avgScoreAll
            }
        });
        
    } catch (error) {
        console.error('Leaderboard error:', error);
        res.status(500).json({ error: 'Failed to fetch leaderboard' });
    }
});

// Get user's rank
router.get('/rank', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        // Count users with higher average score
        const higherRanked = await User.countDocuments({
            isAdmin: false,
            averageScore: { $gt: user.averageScore || 0 }
        });
        
        // Count users with same score (for tie handling)
        const sameScore = await User.countDocuments({
            isAdmin: false,
            averageScore: user.averageScore || 0,
            _id: { $ne: user._id }
        });
        
        const rank = higherRanked + 1;
        const totalUsers = await User.countDocuments({ isAdmin: false });
        
        res.json({ 
            success: true, 
            rank: rank,
            totalUsers: totalUsers,
            sameScore: sameScore,
            averageScore: user.averageScore || 0
        });
        
    } catch (error) {
        console.error('Rank error:', error);
        res.status(500).json({ error: 'Failed to fetch rank' });
    }
});

// Get top performers (for mini leaderboard on dashboard)
router.get('/top', async (req, res) => {
    try {
        const limit = parseInt(req.query.limit) || 5;
        
        const users = await User.find({ 
            isAdmin: false
        })
        .select('fullName username averageScore examsTaken profilePicture faculty level')
        .sort({ averageScore: -1, examsTaken: -1 })
        .limit(limit);
        
        const leaderboard = users.map((u, index) => ({
            rank: index + 1,
            fullName: u.fullName,
            username: u.username,
            averageScore: u.averageScore || 0,
            examsTaken: u.examsTaken || 0,
            profilePicture: u.profilePicture,
            faculty: u.faculty || '',
            level: u.level || '100'
        }));
        
        res.json({ 
            success: true, 
            leaderboard 
        });
        
    } catch (error) {
        console.error('Top performers error:', error);
        res.status(500).json({ error: 'Failed to fetch top performers' });
    }
});

module.exports = router;