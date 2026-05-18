const express = require('express');
const User = require('../models/User');
const Score = require('../models/Score');
const { protect } = require('../middleware/auth');

const router = express.Router();

// ==================== GET USER STATS ====================
router.get('/stats', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('examsTaken testsTaken totalStudyTime currentStreak longestStreak scores achievements averageScore leaderboardRank referralCount referralLink lastActive');
        
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        // Calculate average from all scores
        let averageScore = 0;
        if (user.scores && user.scores.length > 0) {
            const sumOfPercentages = user.scores.reduce((sum, s) => {
                const pct = s.percentage || (s.totalQuestions > 0 ? Math.round((s.score / s.totalQuestions) * 100) : 0);
                return sum + pct;
            }, 0);
            averageScore = Math.round(sumOfPercentages / user.scores.length);
        }

        // Get recent scores from Score model as well
        const recentScores = await Score.find({ user: req.user._id })
            .sort({ createdAt: -1 })
            .limit(10)
            .select('courseCode score percentage mode totalQuestions correctAnswers timeSpent createdAt');
        
        res.json({
            examsTaken: user.examsTaken || 0,
            testsTaken: user.testsTaken || 0,
            totalStudyTime: user.totalStudyTime || 0,
            currentStreak: user.currentStreak || 0,
            longestStreak: user.longestStreak || 0,
            averageScore: averageScore,
            leaderboardRank: user.leaderboardRank || 0,
            referralCount: user.referralCount || 0,
            referralLink: user.referralLink || '',
            scores: user.scores || [],
            achievements: user.achievements || [],
            recentScores: recentScores || [],
            lastActive: user.lastActive
        });
        
    } catch (error) {
        console.error('Stats error:', error);
        res.status(500).json({ error: 'Failed to fetch stats' });
    }
});

// ==================== GET USER PROFILE ====================
router.get('/profile', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('-password -securityAnswer');
        if (!user) return res.status(404).json({ error: 'User not found' });
        res.json({ success: true, user });
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch profile' });
    }
});

// ==================== UPDATE USER PROFILE ====================
router.put('/profile', protect, async (req, res) => {
    try {
        const { fullName, faculty, department, level, profilePicture, email } = req.body;
        
        if (fullName) req.user.fullName = fullName;
        if (faculty) req.user.faculty = faculty;
        if (department) req.user.department = department;
        if (level) req.user.level = level;
        if (profilePicture) {
            req.user.profilePicture = profilePicture;
            req.user.hasProfilePicture = true;
        }
        if (email) req.user.email = email.toLowerCase();
        
        await req.user.save();
        
        res.json({ 
            success: true, 
            user: {
                id: req.user._id,
                fullName: req.user.fullName,
                username: req.user.username,
                email: req.user.email,
                faculty: req.user.faculty,
                department: req.user.department,
                level: req.user.level,
                profilePicture: req.user.profilePicture,
                hasProfilePicture: req.user.hasProfilePicture
            }
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to update profile' });
    }
});

// ==================== GET PUBLIC USER PROFILE ====================
router.get('/public/:username', async (req, res) => {
    try {
        const user = await User.findOne({ username: req.params.username.toLowerCase() })
            .select('fullName username faculty department level profilePicture examsTaken testsTaken currentStreak longestStreak averageScore leaderboardRank achievements createdAt');
        
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        res.json({ success: true, user });
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch user' });
    }
});

module.exports = router;
