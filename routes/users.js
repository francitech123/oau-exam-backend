const express = require('express');
const User = require('../models/User');
const Score = require('../models/Score');
const Course = require('../models/Course');
const { protect } = require('../middleware/auth');

const router = express.Router();

// ==================== GET USER STATS ====================
router.get('/stats', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('examsTaken testsTaken totalStudyTime currentStreak longestStreak scores achievements averageScore leaderboardRank referralCount referralLink lastActive planType premiumExpiresAt');
        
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
        
        // Get all courses for free tier count
        const allCourses = await Course.find({ isActive: true }).select('code');
        
        // Get free courses (first 2 by default or based on user's taken courses)
        const takenCourses = user.freeCoursesTaken || [];
        const freeCourses = allCourses.slice(0, 2).map(c => ({ code: c.code, name: c.name || c.code }));
        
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
            lastActive: user.lastActive,
            isPremium: user.planType === 'premium' || user.planType === 'trial',
            planType: user.planType || 'free',
            premiumExpiresAt: user.premiumExpiresAt,
            freeCoursesTaken: takenCourses,
            freeCoursesRemaining: Math.max(0, 2 - takenCourses.length),
            freeCourses: freeCourses,
            totalCourses: allCourses.length
        });
        
    } catch (error) {
        console.error('Stats error:', error);
        res.status(500).json({ error: 'Failed to fetch stats' });
    }
});

// ==================== GET USER PLAN (for access control) ====================
router.get('/user-plan', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('planType premiumExpiresAt freeCoursesTaken');
        
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        const isPremium = user.planType === 'premium' || user.planType === 'trial';
        const daysLeft = isPremium && user.premiumExpiresAt 
            ? Math.max(0, Math.ceil((user.premiumExpiresAt - new Date()) / (1000 * 60 * 60 * 24)))
            : 0;
        
        // Get all courses for free tier
        const allCourses = await Course.find({ isActive: true }).select('code name');
        const freeCourses = allCourses.slice(0, 2).map(c => ({ code: c.code, name: c.name || c.code }));
        
        res.json({
            isPremium: isPremium,
            plan: user.planType || 'free',
            daysLeft: daysLeft,
            freeCoursesTaken: user.freeCoursesTaken || [],
            freeCoursesRemaining: Math.max(0, 2 - (user.freeCoursesTaken?.length || 0)),
            freeCourses: freeCourses,
            canAccessMoreCourses: !isPremium && (user.freeCoursesTaken?.length || 0) < 2
        });
        
    } catch (error) {
        console.error('User plan error:', error);
        res.status(500).json({ error: 'Failed to fetch plan info' });
    }
});

// ==================== TRACK FREE COURSE USAGE ====================
router.post('/track-course', protect, async (req, res) => {
    try {
        const { courseCode } = req.body;
        
        if (!courseCode) {
            return res.status(400).json({ error: 'Course code required' });
        }
        
        const user = await User.findById(req.user._id);
        
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        // Check if premium - unlimited access
        if (user.planType === 'premium' || user.planType === 'trial') {
            return res.json({ success: true, isPremium: true });
        }
        
        // Initialize freeCoursesTaken if not exists
        if (!user.freeCoursesTaken) {
            user.freeCoursesTaken = [];
        }
        
        // Check if already tracked
        if (user.freeCoursesTaken.includes(courseCode)) {
            return res.json({ success: true, alreadyTracked: true });
        }
        
        // Check if limit reached
        if (user.freeCoursesTaken.length >= 2) {
            return res.status(403).json({ 
                error: 'Free plan limited to 2 courses. Upgrade to premium for unlimited access.',
                limitReached: true,
                upgradeRequired: true
            });
        }
        
        // Track the course
        user.freeCoursesTaken.push(courseCode);
        await user.save();
        
        res.json({ 
            success: true, 
            coursesUsed: user.freeCoursesTaken.length,
            coursesRemaining: 2 - user.freeCoursesTaken.length
        });
        
    } catch (error) {
        console.error('Track course error:', error);
        res.status(500).json({ error: 'Failed to track course usage' });
    }
});

// ==================== CHECK IF USER CAN ACCESS COURSE ====================
router.get('/can-access/:courseCode', protect, async (req, res) => {
    try {
        const { courseCode } = req.params;
        const user = await User.findById(req.user._id)
            .select('planType premiumExpiresAt freeCoursesTaken');
        
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        const isPremium = user.planType === 'premium' || user.planType === 'trial';
        
        // Premium users can access all courses
        if (isPremium) {
            return res.json({ canAccess: true, isPremium: true });
        }
        
        // Check if user has already accessed this course
        const freeCoursesTaken = user.freeCoursesTaken || [];
        const hasAccessToCourse = freeCoursesTaken.includes(courseCode);
        
        // Free users can access up to 2 courses
        const canAccess = hasAccessToCourse || freeCoursesTaken.length < 2;
        
        res.json({
            canAccess: canAccess,
            isPremium: false,
            coursesUsed: freeCoursesTaken.length,
            coursesRemaining: Math.max(0, 2 - freeCoursesTaken.length),
            hasAccessToCourse: hasAccessToCourse
        });
        
    } catch (error) {
        console.error('Course access check error:', error);
        res.status(500).json({ error: 'Failed to check course access' });
    }
});

// ==================== GET AI ACCESS STATUS ====================
router.get('/ai-access', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('planType premiumExpiresAt');
        
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        const isPremium = user.planType === 'premium' || user.planType === 'trial';
        const isExpired = user.premiumExpiresAt && new Date() > user.premiumExpiresAt;
        
        // AI access is only for premium users who are not expired
        const aiAllowed = isPremium && !isExpired;
        
        res.json({
            aiAllowed: aiAllowed,
            isPremium: isPremium,
            isExpired: isExpired,
            planType: user.planType || 'free',
            premiumExpiresAt: user.premiumExpiresAt
        });
        
    } catch (error) {
        console.error('AI access error:', error);
        res.status(500).json({ error: 'Failed to check AI access' });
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

// Update user profile
router.put('/profile', protect, async (req, res) => {
    try {
        const { fullName, faculty, department, level, profilePicture, studyGoals } = req.body;
        
        if (fullName) req.user.fullName = fullName;
        if (faculty) req.user.faculty = faculty;
        if (department) req.user.department = department;
        if (level) req.user.level = level;
        if (profilePicture) {
            req.user.profilePicture = profilePicture;
            req.user.hasProfilePicture = true;
        }
        if (studyGoals) {
            if (!req.user.studyGoals) req.user.studyGoals = {};
            req.user.studyGoals = { ...req.user.studyGoals, ...studyGoals };
        }
        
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
                hasProfilePicture: req.user.hasProfilePicture,
                studyGoals: req.user.studyGoals
            }
        });
        
    } catch (error) {
        console.error('Profile update error:', error);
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

// ==================== CHECK ACCESS STATUS (Full Access Check) ====================
router.get('/check', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('planType premiumExpiresAt freeCoursesTaken');
        
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        const isPremium = user.planType === 'premium' || user.planType === 'trial';
        const isExpired = user.premiumExpiresAt && new Date() > user.premiumExpiresAt;
        const isActivePremium = isPremium && !isExpired;
        
        // Get all courses
        const allCourses = await Course.find({ isActive: true }).select('code name');
        const freeCourses = allCourses.slice(0, 2).map(c => ({ code: c.code, name: c.name || c.code }));
        
        res.json({
            isPremium: isActivePremium,
            planType: user.planType || 'free',
            daysLeft: isActivePremium && user.premiumExpiresAt 
                ? Math.max(0, Math.ceil((user.premiumExpiresAt - new Date()) / (1000 * 60 * 60 * 24)))
                : 0,
            access: {
                examMode: isActivePremium,
                testMode: true, // Test mode always available
                aiAssistant: isActivePremium,
                allCourses: isActivePremium,
                leaderboard: true
            },
            freeCoursesTaken: user.freeCoursesTaken || [],
            freeCoursesRemaining: Math.max(0, 2 - (user.freeCoursesTaken?.length || 0)),
            freeCourses: freeCourses,
            totalCourses: allCourses.length
        });
        
    } catch (error) {
        console.error('Access check error:', error);
        res.status(500).json({ error: 'Failed to check access' });
    }
});

module.exports = router;
