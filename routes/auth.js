const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

const router = express.Router();

const generateToken = (id) => {
    return jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRE || '7d' });
};

// Register
router.post('/register', async (req, res) => {
    try {
        const { fullName, username, email, password, faculty, department, level, securityQuestion, securityAnswer } = req.body;
        if (!fullName || !username || !password || !faculty || !department || !securityQuestion || !securityAnswer) {
            return res.status(400).json({ error: 'All required fields must be filled' });
        }
        if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
        const existingUser = await User.findOne({ username: username.toLowerCase() });
        if (existingUser) return res.status(400).json({ error: 'Username already exists' });
        if (email) {
            const existingEmail = await User.findOne({ email: email.toLowerCase() });
            if (existingEmail) return res.status(400).json({ error: 'Email already registered' });
        }
        const referralLink = username.toLowerCase() + '-' + Math.random().toString(36).substring(2, 8);
        const user = await User.create({
            fullName, username: username.toLowerCase(), email: email ? email.toLowerCase() : undefined, password,
            faculty, department, level: level || '100', securityQuestion, securityAnswer: securityAnswer.toLowerCase(),
            lastActive: new Date(), lastLogin: new Date(), currentStreak: 1, longestStreak: 1,
            examsTaken: 0, testsTaken: 0, totalStudyTime: 0, referralLink, referralCount: 0, leaderboardRank: 0,
            scores: [], achievements: [], isAdmin: false,
            preferences: { darkMode: false, emailNotifications: true, pushNotifications: true, studyReminderTime: '' }
        });
        try {
            await Notification.create({ user: user._id, title: '🎉 Welcome to OAU Exam CBT Practice!', message: `Welcome ${fullName.split(' ')[0]}! Start practicing for your exams today.`, type: 'success' });
        } catch (notifError) { console.log('Welcome notification failed'); }
        const token = generateToken(user._id);
        res.status(201).json({ success: true, token, user: { id: user._id, fullName: user.fullName, username: user.username, email: user.email, faculty: user.faculty, department: user.department, level: user.level, profilePicture: user.profilePicture, examsTaken: 0, testsTaken: 0, totalStudyTime: 0, currentStreak: 1, longestStreak: 1, averageScore: 0, leaderboardRank: 0, referralCount: 0, referralLink: user.referralLink, scores: [], achievements: [], preferences: user.preferences, isAdmin: false, createdAt: user.createdAt } });
    } catch (error) {
        console.error('Register error:', error);
        if (error.code === 11000) return res.status(400).json({ error: 'Username or email already exists' });
        res.status(500).json({ error: 'Registration failed' });
    }
});

// Login
router.post('/login', async (req, res) => {
    try {
        const { username, password } = req.body;
        if (!username || !password) return res.status(400).json({ error: 'Please provide username and password' });
        const user = await User.findOne({ username: username.toLowerCase() });
        if (!user) return res.status(401).json({ error: 'Invalid username or password' });
        const isMatch = await user.comparePassword(password);
        if (!isMatch) return res.status(401).json({ error: 'Invalid username or password' });
        let averageScore = 0;
        if (user.scores && user.scores.length > 0) {
            const sum = user.scores.reduce((total, s) => total + (s.percentage || (s.totalQuestions > 0 ? Math.round((s.score / s.totalQuestions) * 100) : 0)), 0);
            averageScore = Math.round(sum / user.scores.length);
        }
        user.lastLogin = new Date(); user.lastActive = new Date(); await user.save();
        const token = generateToken(user._id);
        res.json({ success: true, token, user: { id: user._id, fullName: user.fullName, username: user.username, email: user.email, faculty: user.faculty, department: user.department, level: user.level, profilePicture: user.profilePicture, hasProfilePicture: user.hasProfilePicture || false, examsTaken: user.examsTaken || 0, testsTaken: user.testsTaken || 0, totalStudyTime: user.totalStudyTime || 0, currentStreak: user.currentStreak || 0, longestStreak: user.longestStreak || 0, averageScore, leaderboardRank: user.leaderboardRank || 0, referralCount: user.referralCount || 0, referralLink: user.referralLink || '', scores: user.scores || [], achievements: user.achievements || [], preferences: user.preferences || {}, isAdmin: user.isAdmin || false, createdAt: user.createdAt, lastActive: user.lastActive, lastLogin: user.lastLogin } });
    } catch (error) { console.error('Login error:', error); res.status(500).json({ error: 'Login failed' }); }
});

// Get current user
router.get('/me', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select('-password -securityAnswer');
        if (!user) return res.status(404).json({ error: 'User not found' });
        let averageScore = 0;
        if (user.scores && user.scores.length > 0) {
            const sum = user.scores.reduce((total, s) => total + (s.percentage || (s.totalQuestions > 0 ? Math.round((s.score / s.totalQuestions) * 100) : 0)), 0);
            averageScore = Math.round(sum / user.scores.length);
        }
        res.json({ success: true, user: { id: user._id, fullName: user.fullName, username: user.username, email: user.email, faculty: user.faculty, department: user.department, level: user.level, profilePicture: user.profilePicture, hasProfilePicture: user.hasProfilePicture || false, isAdmin: user.isAdmin || false, examsTaken: user.examsTaken || 0, testsTaken: user.testsTaken || 0, totalStudyTime: user.totalStudyTime || 0, currentStreak: user.currentStreak || 0, longestStreak: user.longestStreak || 0, averageScore, leaderboardRank: user.leaderboardRank || 0, referralCount: user.referralCount || 0, referralLink: user.referralLink || '', scores: user.scores || [], achievements: user.achievements || [], preferences: user.preferences || {}, lastActive: user.lastActive, lastLogin: user.lastLogin, createdAt: user.createdAt } });
    } catch (error) { res.status(500).json({ error: 'Failed to fetch user data' }); }
});

// Forgot password
router.post('/forgot-password', async (req, res) => {
    try {
        const { username, securityQuestion, securityAnswer } = req.body;
        if (!username || !securityQuestion || !securityAnswer) return res.status(400).json({ error: 'Please provide all required fields' });
        const user = await User.findOne({ username: username.toLowerCase(), securityQuestion });
        if (!user) return res.status(400).json({ error: 'No account found' });
        if (user.securityAnswer.toLowerCase() !== securityAnswer.toLowerCase()) return res.status(400).json({ error: 'Security answer does not match' });
        res.json({ success: true, message: 'Identity verified', userId: user._id });
    } catch (error) { res.status(500).json({ error: 'Request failed' }); }
});

// Reset password
router.post('/reset-password', async (req, res) => {
    try {
        const { username, securityQuestion, securityAnswer, newPassword } = req.body;
        if (!username || !securityQuestion || !securityAnswer || !newPassword) return res.status(400).json({ error: 'All fields required' });
        if (newPassword.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
        const user = await User.findOne({ username: username.toLowerCase(), securityQuestion });
        if (!user) return res.status(400).json({ error: 'Information does not match' });
        if (user.securityAnswer.toLowerCase() !== securityAnswer.toLowerCase()) return res.status(400).json({ error: 'Security answer incorrect' });
        user.password = newPassword; await user.save();
        res.json({ success: true, message: 'Password reset successful!' });
    } catch (error) { res.status(500).json({ error: 'Password reset failed' }); }
});

// Change password
router.post('/change-password', protect, async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body;
        if (!currentPassword || !newPassword) return res.status(400).json({ error: 'Please provide both passwords' });
        if (newPassword.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
        const isMatch = await req.user.comparePassword(currentPassword);
        if (!isMatch) return res.status(400).json({ error: 'Current password is incorrect' });
        req.user.password = newPassword; await req.user.save();
        res.json({ success: true, message: 'Password changed!' });
    } catch (error) { res.status(500).json({ error: 'Password change failed' }); }
});

// Update preferences
router.put('/preferences', protect, async (req, res) => {
    try {
        const { darkMode, emailNotifications, pushNotifications, studyReminderTime } = req.body;
        if (!req.user.preferences) req.user.preferences = {};
        if (darkMode !== undefined) req.user.preferences.darkMode = darkMode;
        if (emailNotifications !== undefined) req.user.preferences.emailNotifications = emailNotifications;
        if (pushNotifications !== undefined) req.user.preferences.pushNotifications = pushNotifications;
        if (studyReminderTime) req.user.preferences.studyReminderTime = studyReminderTime;
        await req.user.save();
        res.json({ success: true, preferences: req.user.preferences });
    } catch (error) { res.status(500).json({ error: 'Failed to update preferences' }); }
});

// Delete account
router.delete('/account', protect, async (req, res) => {
    try {
        await Notification.deleteMany({ user: req.user._id });
        await User.findByIdAndDelete(req.user._id);
        res.json({ success: true, message: 'Account deleted' });
    } catch (error) { res.status(500).json({ error: 'Failed to delete account' }); }
});

module.exports = router;
