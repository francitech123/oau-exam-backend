const express = require('express');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

const router = express.Router();

// ==================== GENERATE JWT TOKEN ====================
const generateToken = (id, sessionToken) => {
    return jwt.sign(
        { id, sessionToken }, 
        process.env.JWT_SECRET, 
        { expiresIn: '24h' }
    );
};

// ==================== REGISTER ====================
router.post('/register', async (req, res) => {
    try {
        const { 
            fullName, username, email, password, 
            faculty, department, level, 
            securityQuestion, securityAnswer 
        } = req.body;

        // Validate required fields
        if (!fullName || !username || !password || !faculty || !department || !securityQuestion || !securityAnswer) {
            return res.status(400).json({ error: 'All required fields must be filled' });
        }

        if (password.length < 8) {
            return res.status(400).json({ error: 'Password must be at least 8 characters' });
        }

        // Check if username exists
        const existingUser = await User.findOne({ username: username.toLowerCase() });
        if (existingUser) {
            return res.status(400).json({ error: 'Username already exists' });
        }

        // Check if email exists (if provided)
        if (email) {
            const existingEmail = await User.findOne({ email: email.toLowerCase() });
            if (existingEmail) {
                return res.status(400).json({ error: 'Email already registered' });
            }
        }

        // Generate unique referral link
        const referralLink = username.toLowerCase() + '-' + Math.random().toString(36).substring(2, 8);

        // Generate session token for new user
        const sessionToken = crypto.randomBytes(32).toString('hex');
        const sessionExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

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
            sessionToken,
            sessionExpiry,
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
            }
        });

        // Create welcome notification
        try {
            await Notification.create({
                user: user._id,
                title: '🎉 Welcome to OAU Exam CBT Practice!',
                message: `Welcome ${fullName.split(' ')[0]}! Start practicing for your exams today. 14 faculties with 100 level courses available.`,
                type: 'success'
            });
        } catch (notifError) {
            console.log('Welcome notification failed:', notifError.message);
        }

        // Generate token with session
        const token = generateToken(user._id, sessionToken);

        console.log('✅ New user registered:', user.username);

        res.status(201).json({
            success: true,
            token,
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
                createdAt: user.createdAt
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

// ==================== STEP 1: LOGIN REQUEST (Sends verification code) ====================
router.post('/login', async (req, res) => {
    try {
        const { username, password } = req.body;

        if (!username || !password) {
            return res.status(400).json({ error: 'Please provide username and password' });
        }

        const user = await User.findOne({ username: username.toLowerCase() });
        if (!user) {
            return res.status(401).json({ error: 'Invalid username or password' });
        }

        const isMatch = await user.comparePassword(password);
        if (!isMatch) {
            return res.status(401).json({ error: 'Invalid username or password' });
        }

        // Generate a 6-digit verification code
        const verificationCode = Math.floor(100000 + Math.random() * 900000).toString();
        const verificationCodeExpiry = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

        // Generate pending session token (will be activated after verification)
        const pendingSessionToken = crypto.randomBytes(32).toString('hex');

        user.verificationCode = verificationCode;
        user.verificationCodeExpiry = verificationCodeExpiry;
        user.pendingSessionToken = pendingSessionToken;
        await user.save();

        // Send verification code as a notification to the user
        await Notification.create({
            user: user._id,
            title: '🔐 Login Verification Code',
            message: `Your verification code is: ${verificationCode}. Enter this code on the new device to complete login. This code expires in 10 minutes. If you did not request this, change your password immediately.`,
            type: 'warning',
            isRead: false
        });

        console.log('📱 Verification code sent to:', user.username, '| Code:', verificationCode);

        res.json({
            success: true,
            message: 'Verification code sent. Check your notifications on your logged-in device.',
            requiresVerification: true,
            pendingSessionToken: pendingSessionToken,
            maskedEmail: user.email ? user.email.replace(/(.{3}).*(@.*)/, '$1***$2') : null
        });

    } catch (error) {
        console.error('❌ Login error:', error);
        res.status(500).json({ error: 'Login failed. Please try again.' });
    }
});

// ==================== STEP 2: VERIFY CODE & COMPLETE LOGIN ====================
router.post('/verify-login', async (req, res) => {
    try {
        const { username, verificationCode, pendingSessionToken } = req.body;

        if (!username || !verificationCode || !pendingSessionToken) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        const user = await User.findOne({ username: username.toLowerCase() });
        if (!user) {
            return res.status(401).json({ error: 'User not found' });
        }

        // Check if verification code matches
        if (user.verificationCode !== verificationCode) {
            return res.status(401).json({ error: 'Invalid verification code' });
        }

        // Check if code has expired
        if (user.verificationCodeExpiry && new Date() > user.verificationCodeExpiry) {
            user.verificationCode = '';
            user.verificationCodeExpiry = null;
            user.pendingSessionToken = '';
            await user.save();
            return res.status(401).json({ error: 'Verification code has expired. Please login again.' });
        }

        // Check if pending session token matches
        if (user.pendingSessionToken !== pendingSessionToken) {
            return res.status(401).json({ error: 'Invalid session. Please login again.' });
        }

        // VERIFICATION SUCCESSFUL - Activate the new session
        const sessionToken = pendingSessionToken;
        const sessionExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);

        // Clear verification data and set new session
        user.verificationCode = '';
        user.verificationCodeExpiry = null;
        user.pendingSessionToken = '';
        user.sessionToken = sessionToken;
        user.sessionExpiry = sessionExpiry;
        user.lastActive = new Date();
        user.lastLogin = new Date();

        // Calculate average score
        let averageScore = 0;
        if (user.scores && user.scores.length > 0) {
            const sum = user.scores.reduce((total, s) => {
                const pct = s.percentage || (s.totalQuestions > 0 ? Math.round((s.score / s.totalQuestions) * 100) : 0);
                return total + pct;
            }, 0);
            averageScore = Math.round(sum / user.scores.length);
        }

        await user.save();

        // Notify user that a new device logged in
        await Notification.create({
            user: user._id,
            title: '📱 New Device Login',
            message: 'A new device has been authorized to access your account. If this was not you, change your password immediately.',
            type: 'info',
            isRead: false
        });

        // Generate JWT
        const token = generateToken(user._id, sessionToken);

        console.log('✅ Login verified for:', user.username, '| New device authorized');

        res.json({
            success: true,
            token,
            user: {
                id: user._id,
                fullName: user.fullName,
                username: user.username,
                email: user.email,
                faculty: user.faculty,
                department: user.department,
                level: user.level,
                profilePicture: user.profilePicture,
                hasProfilePicture: user.hasProfilePicture || false,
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
                preferences: user.preferences || {},
                isAdmin: user.isAdmin || false,
                createdAt: user.createdAt,
                lastLogin: user.lastLogin
            }
        });

    } catch (error) {
        console.error('❌ Verify login error:', error);
        res.status(500).json({ error: 'Verification failed. Please try again.' });
    }
});

// ==================== LOGOUT (Invalidate Session) ====================
router.post('/logout', protect, async (req, res) => {
    try {
        req.user.sessionToken = '';
        req.user.sessionExpiry = null;
        await req.user.save();
        
        console.log('✅ User logged out:', req.user.username);
        res.json({ success: true, message: 'Logged out successfully' });
    } catch (error) {
        res.status(500).json({ error: 'Logout failed' });
    }
});

// ==================== CHECK SESSION (For frontend validation) ====================
router.get('/check-session', protect, async (req, res) => {
    try {
        res.json({ 
            success: true, 
            message: 'Session valid',
            sessionExpiry: req.user.sessionExpiry
        });
    } catch (error) {
        res.status(500).json({ error: 'Session check failed' });
    }
});

// ==================== GET CURRENT USER ====================
router.get('/me', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('-password -securityAnswer -sessionToken');

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        // Calculate average score from all exam scores
        let averageScore = 0;
        if (user.scores && user.scores.length > 0) {
            const sumOfPercentages = user.scores.reduce((sum, s) => {
                const pct = s.percentage || 
                    (s.totalQuestions > 0 ? Math.round((s.score / s.totalQuestions) * 100) : 0);
                return sum + pct;
            }, 0);
            averageScore = Math.round(sumOfPercentages / user.scores.length);
        }

        res.json({
            success: true,
            user: {
                id: user._id,
                fullName: user.fullName,
                username: user.username,
                email: user.email,
                faculty: user.faculty,
                department: user.department,
                level: user.level,
                profilePicture: user.profilePicture,
                hasProfilePicture: user.hasProfilePicture || false,
                isAdmin: user.isAdmin || false,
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
                preferences: user.preferences || {},
                lastActive: user.lastActive,
                lastLogin: user.lastLogin,
                sessionExpiry: user.sessionExpiry,
                createdAt: user.createdAt
            }
        });

    } catch (error) {
        console.error('❌ Get user (/me) error:', error);
        res.status(500).json({ error: 'Failed to fetch user data' });
    }
});

// ==================== FORGOT PASSWORD ====================
router.post('/forgot-password', async (req, res) => {
    try {
        const { username, securityQuestion, securityAnswer } = req.body;

        if (!username || !securityQuestion || !securityAnswer) {
            return res.status(400).json({ error: 'Please provide all required fields' });
        }

        const user = await User.findOne({
            username: username.toLowerCase(),
            securityQuestion: securityQuestion
        });

        if (!user) {
            return res.status(400).json({ error: 'No account found with these details' });
        }

        const isMatch = user.securityAnswer.toLowerCase() === securityAnswer.toLowerCase();
        if (!isMatch) {
            return res.status(400).json({ error: 'Security answer does not match' });
        }

        res.json({
            success: true,
            message: 'Identity verified. You can now reset your password.',
            userId: user._id
        });

    } catch (error) {
        console.error('❌ Forgot password error:', error);
        res.status(500).json({ error: 'Request failed. Please try again.' });
    }
});

// ==================== RESET PASSWORD (WITHOUT LOGIN) ====================
router.post('/reset-password', async (req, res) => {
    try {
        const { username, securityQuestion, securityAnswer, newPassword } = req.body;

        if (!username || !securityQuestion || !securityAnswer || !newPassword) {
            return res.status(400).json({ error: 'All fields are required' });
        }

        if (newPassword.length < 8) {
            return res.status(400).json({ error: 'Password must be at least 8 characters' });
        }

        const user = await User.findOne({
            username: username.toLowerCase(),
            securityQuestion: securityQuestion
        });

        if (!user) {
            return res.status(400).json({ error: 'Information does not match our records' });
        }

        const isMatch = user.securityAnswer.toLowerCase() === securityAnswer.toLowerCase();
        if (!isMatch) {
            return res.status(400).json({ error: 'Security answer is incorrect' });
        }

        // Update password and invalidate all sessions
        user.password = newPassword;
        user.sessionToken = '';
        user.sessionExpiry = null;
        await user.save();

        console.log('✅ Password reset for:', user.username);

        res.json({ 
            success: true, 
            message: 'Password reset successful! You can now login with your new password.' 
        });

    } catch (error) {
        console.error('❌ Reset password error:', error);
        res.status(500).json({ error: 'Password reset failed. Please try again.' });
    }
});

// ==================== CHANGE PASSWORD (AUTHENTICATED) ====================
router.post('/change-password', protect, async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body;

        if (!currentPassword || !newPassword) {
            return res.status(400).json({ error: 'Please provide current and new password' });
        }

        if (newPassword.length < 8) {
            return res.status(400).json({ error: 'New password must be at least 8 characters' });
        }

        const isMatch = await req.user.comparePassword(currentPassword);
        if (!isMatch) {
            return res.status(400).json({ error: 'Current password is incorrect' });
        }

        req.user.password = newPassword;
        // Generate new session so old devices get logged out
        req.user.sessionToken = crypto.randomBytes(32).toString('hex');
        req.user.sessionExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);
        await req.user.save();

        console.log('✅ Password changed for:', req.user.username);

        // Return new token
        const token = generateToken(req.user._id, req.user.sessionToken);

        res.json({ 
            success: true, 
            message: 'Password changed successfully!',
            token
        });

    } catch (error) {
        console.error('❌ Change password error:', error);
        res.status(500).json({ error: 'Password change failed. Please try again.' });
    }
});

// ==================== UPDATE PREFERENCES ====================
router.put('/preferences', protect, async (req, res) => {
    try {
        const { darkMode, emailNotifications, pushNotifications, studyReminderTime } = req.body;

        if (!req.user.preferences) {
            req.user.preferences = {};
        }

        if (darkMode !== undefined) req.user.preferences.darkMode = darkMode;
        if (emailNotifications !== undefined) req.user.preferences.emailNotifications = emailNotifications;
        if (pushNotifications !== undefined) req.user.preferences.pushNotifications = pushNotifications;
        if (studyReminderTime) req.user.preferences.studyReminderTime = studyReminderTime;

        await req.user.save();

        res.json({ 
            success: true, 
            preferences: req.user.preferences 
        });

    } catch (error) {
        console.error('❌ Update preferences error:', error);
        res.status(500).json({ error: 'Failed to update preferences' });
    }
});

// ==================== DELETE ACCOUNT ====================
router.delete('/account', protect, async (req, res) => {
    try {
        const userId = req.user._id;

        await Notification.deleteMany({ user: userId });
        await User.findByIdAndDelete(userId);

        console.log('🗑️ Account deleted:', req.user.username);

        res.json({ 
            success: true, 
            message: 'Account deleted successfully.' 
        });

    } catch (error) {
        console.error('❌ Delete account error:', error);
        res.status(500).json({ error: 'Failed to delete account' });
    }
});

module.exports = router;
