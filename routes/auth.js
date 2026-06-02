const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

const router = express.Router();

const generateToken = (id) => {
    return jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRE || '7d' });
};

// ==================== REGISTER WITH PLAN ====================
router.post('/register', async (req, res) => {
    try {
        const { 
            fullName, username, email, password, 
            faculty, department, level,
            securityQuestion, securityAnswer,
            plan  // 'free', 'semester', or 'full_session'
        } = req.body;

        if (!fullName || !username || !password || !faculty || !department || !securityQuestion || !securityAnswer) {
            return res.status(400).json({ error: 'All required fields must be filled' });
        }

        if (password.length < 8) {
            return res.status(400).json({ error: 'Password must be at least 8 characters' });
        }

        // Check existing user
        const existingUser = await User.findOne({ username: username.toLowerCase() });
        if (existingUser) return res.status(400).json({ error: 'Username already exists' });

        if (email) {
            const existingEmail = await User.findOne({ email: email.toLowerCase() });
            if (existingEmail) return res.status(400).json({ error: 'Email already registered' });
        }

        const referralLink = username.toLowerCase() + '-' + Math.random().toString(36).substring(2, 8);

        // Set payment status based on plan
        let paymentStatus = 'inactive';
        let paymentPlan = 'free';
        
        if (plan === 'semester') {
            paymentPlan = 'semester';
            paymentStatus = 'inactive'; // Will be activated after payment
        } else if (plan === 'full_session') {
            paymentPlan = 'full_session';
            paymentStatus = 'inactive'; // Will be activated after payment
        }

        // Create user
        const user = await User.create({
            fullName,
            username: username.toLowerCase(),
            email: email ? email.toLowerCase() : undefined,
            password,
            faculty,
            department,
            level: level || '100',
            securityQuestion,
            securityAnswer: securityAnswer.toLowerCase(),
            lastActive: new Date(),
            lastLogin: new Date(),
            currentStreak: 1,
            longestStreak: 1,
            examsTaken: 0,
            testsTaken: 0,
            totalStudyTime: 0,
            referralLink,
            referralCount: 0,
            leaderboardRank: 0,
            scores: [],
            achievements: [],
            isAdmin: false,
            preferences: {
                darkMode: false,
                emailNotifications: true,
                pushNotifications: true,
                studyReminderTime: ''
            },
            // Payment fields
            paymentStatus: paymentStatus,
            paymentPlan: paymentPlan,
            paymentAmount: 0,
            paymentDate: null,
            paymentExpiry: null,
            paymentHistory: []
        });

        // Welcome notification
        try {
            await Notification.create({
                user: user._id,
                title: '🎉 Welcome to OAU Exam CBT Practice!',
                message: `Welcome ${fullName.split(' ')[0]}! ${plan === 'free' ? 'You are on the Free Trial plan with limited access.' : 'Complete your payment to unlock all features.'}`,
                type: 'success'
            });
        } catch (notifError) {
            console.log('Welcome notification failed:', notifError.message);
        }

        // Generate token
        const token = generateToken(user._id);

        console.log(`✅ New user registered: ${user.username} | Plan: ${plan} | Payment: ${paymentStatus}`);

        // If free plan, return full user data for auto-login
        // If paid plan, return token + redirect to payment
        res.status(201).json({
            success: true,
            token,
            requiresPayment: plan !== 'free',
            plan: plan,
            user: {
                id: user._id,
                fullName: user.fullName,
                username: user.username,
                email: user.email,
                faculty: user.faculty,
                department: user.department,
                level: user.level,
                profilePicture: user.profilePicture,
                examsTaken: 0,
                testsTaken: 0,
                totalStudyTime: 0,
                currentStreak: 1,
                longestStreak: 1,
                averageScore: 0,
                leaderboardRank: 0,
                referralCount: 0,
                referralLink: user.referralLink,
                scores: [],
                achievements: [],
                preferences: user.preferences,
                isAdmin: false,
                createdAt: user.createdAt,
                // Payment info
                paymentStatus: user.paymentStatus,
                paymentPlan: user.paymentPlan,
                paymentExpiry: user.paymentExpiry
            }
        });

    } catch (error) {
        console.error('❌ Register error:', error);
        if (error.code === 11000) {
            return res.status(400).json({ error: 'Username or email already exists' });
        }
        res.status(500).json({ error: 'Registration failed. Please try again.' });
    }
});

// ... rest of auth routes (login, /me, forgot-password, etc.) remain the same ...

module.exports = router;const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

const router = express.Router();

const generateToken = (id) => {
    return jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRE || '7d' });
};

// ==================== REGISTER WITH PLAN ====================
router.post('/register', async (req, res) => {
    try {
        const { 
            fullName, username, email, password, 
            faculty, department, level,
            securityQuestion, securityAnswer,
            plan  // 'free', 'semester', or 'full_session'
        } = req.body;

        if (!fullName || !username || !password || !faculty || !department || !securityQuestion || !securityAnswer) {
            return res.status(400).json({ error: 'All required fields must be filled' });
        }

        if (password.length < 8) {
            return res.status(400).json({ error: 'Password must be at least 8 characters' });
        }

        // Check existing user
        const existingUser = await User.findOne({ username: username.toLowerCase() });
        if (existingUser) return res.status(400).json({ error: 'Username already exists' });

        if (email) {
            const existingEmail = await User.findOne({ email: email.toLowerCase() });
            if (existingEmail) return res.status(400).json({ error: 'Email already registered' });
        }

        const referralLink = username.toLowerCase() + '-' + Math.random().toString(36).substring(2, 8);

        // Set payment status based on plan
        let paymentStatus = 'inactive';
        let paymentPlan = 'free';
        
        if (plan === 'semester') {
            paymentPlan = 'semester';
            paymentStatus = 'inactive'; // Will be activated after payment
        } else if (plan === 'full_session') {
            paymentPlan = 'full_session';
            paymentStatus = 'inactive'; // Will be activated after payment
        }

        // Create user
        const user = await User.create({
            fullName,
            username: username.toLowerCase(),
            email: email ? email.toLowerCase() : undefined,
            password,
            faculty,
            department,
            level: level || '100',
            securityQuestion,
            securityAnswer: securityAnswer.toLowerCase(),
            lastActive: new Date(),
            lastLogin: new Date(),
            currentStreak: 1,
            longestStreak: 1,
            examsTaken: 0,
            testsTaken: 0,
            totalStudyTime: 0,
            referralLink,
            referralCount: 0,
            leaderboardRank: 0,
            scores: [],
            achievements: [],
            isAdmin: false,
            preferences: {
                darkMode: false,
                emailNotifications: true,
                pushNotifications: true,
                studyReminderTime: ''
            },
            // Payment fields
            paymentStatus: paymentStatus,
            paymentPlan: paymentPlan,
            paymentAmount: 0,
            paymentDate: null,
            paymentExpiry: null,
            paymentHistory: []
        });

        // Welcome notification
        try {
            await Notification.create({
                user: user._id,
                title: '🎉 Welcome to OAU Exam CBT Practice!',
                message: `Welcome ${fullName.split(' ')[0]}! ${plan === 'free' ? 'You are on the Free Trial plan with limited access.' : 'Complete your payment to unlock all features.'}`,
                type: 'success'
            });
        } catch (notifError) {
            console.log('Welcome notification failed:', notifError.message);
        }

        // Generate token
        const token = generateToken(user._id);

        console.log(`✅ New user registered: ${user.username} | Plan: ${plan} | Payment: ${paymentStatus}`);

        // If free plan, return full user data for auto-login
        // If paid plan, return token + redirect to payment
        res.status(201).json({
            success: true,
            token,
            requiresPayment: plan !== 'free',
            plan: plan,
            user: {
                id: user._id,
                fullName: user.fullName,
                username: user.username,
                email: user.email,
                faculty: user.faculty,
                department: user.department,
                level: user.level,
                profilePicture: user.profilePicture,
                examsTaken: 0,
                testsTaken: 0,
                totalStudyTime: 0,
                currentStreak: 1,
                longestStreak: 1,
                averageScore: 0,
                leaderboardRank: 0,
                referralCount: 0,
                referralLink: user.referralLink,
                scores: [],
                achievements: [],
                preferences: user.preferences,
                isAdmin: false,
                createdAt: user.createdAt,
                // Payment info
                paymentStatus: user.paymentStatus,
                paymentPlan: user.paymentPlan,
                paymentExpiry: user.paymentExpiry
            }
        });

    } catch (error) {
        console.error('❌ Register error:', error);
        if (error.code === 11000) {
            return res.status(400).json({ error: 'Username or email already exists' });
        }
        res.status(500).json({ error: 'Registration failed. Please try again.' });
    }
});

// ... rest of auth routes (login, /me, forgot-password, etc.) remain the same ...

module.exports = router;
