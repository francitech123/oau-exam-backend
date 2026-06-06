const express = require('express');
const router = express.Router();
const User = require('../models/User');
const { protect } = require('../middleware/auth');  // ← ADD THIS LINE

// Get leaderboard (top 100 users by average score)
router.get('/', async (req, res) => {
    try {
        // Get users with at least one exam, sorted by average score
        const users = await User.find({ 
            isAdmin: false,
            examsTaken: { $gt: 0 }
        })
        .select('fullName username averageScore examsTaken leaderboardRank profilePicture')
        .sort({ averageScore: -1, examsTaken: -1 })
        .limit(100);
        
        // Update ranks if needed
        let rank = 1;
        const leaderboard = users.map(user => ({
            rank: rank++,
            fullName: user.fullName,
            username: user.username,
            averageScore: user.averageScore || 0,
            examsTaken: user.examsTaken || 0,
            profilePicture: user.profilePicture
        }));
        
        res.json({ success: true, leaderboard });
        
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
        
        const rank = higherRanked + 1;
        
        res.json({ 
            success: true, 
            rank: rank,
            totalUsers: await User.countDocuments({ isAdmin: false })
        });
        
    } catch (error) {
        console.error('Rank error:', error);
        res.status(500).json({ error: 'Failed to fetch rank' });
    }
});

module.exports = router;
