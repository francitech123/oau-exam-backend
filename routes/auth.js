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

        if (!fullName || !username || !password || !faculty || !department || !securityQuestion || !securityAnswer) {
            return res.status(400).json({ error: 'All required fields must be filled' });
        }

        if (password.length < 8) {
            return res.status(400).json({ error: 'Password must be at least 8 characters' });
        }

        const existingUser = await User.findOne({ username: username.toLowerCase() });
        if (existingUser) return res.status(400).json({ error: 'Username already exists' });

        if (email) {
            const existingEmail = await User.findOne({ email: email.toLowerCase() });
            if (existingEmail) return res.status(400).json({ error: 'Email already registered' });
        }

        const referralLink = username.toLowerCase() + '-' + Math.random().toString(36).substring(2, 8);
        
        // Generate session token for new user
        const sessionToken = crypto.randomBytes(32).toString('hex');
        const sessionExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);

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

        try {
            await Notification.create({
                user: user._id,
                title: '🎉 Welcome to OAU Exam CBT Practice!',
                message: `Welcome ${fullName.split(' ')[0]}! Start practicing for your exams today.`,
                type: 'success'
            });
        } catch (notifError) {
            console.log('Welcome notification failed:', notifError.message);
        }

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

// ==================== LOGIN (Smart Session Detection) ====================
router.post('/login', async (req, res) => {
    try {
        const { username, email, password, deviceInfo, resendVerification } = req.body;
        const loginValue = username || email;

        if (!loginValue || !password) {
            return res.status(400).json({ error: 'Please provide username/email and password' });
        }

        // Find user by username or email
        let user;
        if (username) {
            user = await User.findOne({ username: username.toLowerCase() });
        } else if (email) {
            user = await User.findOne({ email: email.toLowerCase() });
        }

        if (!user) {
            return res.status(401).json({ error: 'Invalid username/email or password' });
        }

        const isMatch = await user.comparePassword(password);
        if (!isMatch) {
            return res.status(401).json({ error: 'Invalid username/email or password' });
        }

        // ==================== RESEND VERIFICATION CODE ====================
        if (resendVerification) {
            // Only resend if there's a pending verification
            if (!user.pendingSessionToken || !user.verificationCode) {
                return res.status(400).json({ error: 'No pending verification. Please login normally.' });
            }
            
            // Generate new code
            const newCode = Math.floor(100000 + Math.random() * 900000).toString();
            user.verificationCode = newCode;
            user.verificationCodeExpiry = new Date(Date.now() + 10 * 60 * 1000);
            await user.save();

            // Send new notification
            await Notification.create({
                user: user._id,
                title: '🔐 New Verification Code',
                message: `Your new verification code is: ${newCode}. This code expires in 10 minutes.`,
                type: 'warning',
                isRead: false
            });

            console.log('📱 New verification code sent to:', user.username);
            return res.json({ success: true, message: 'New verification code sent.' });
        }

        // ==================== CHECK IF USER HAS ACTIVE SESSION ====================
        const hasActiveSession = user.sessionToken && 
                                  user.sessionExpiry && 
                                  new Date() < new Date(user.sessionExpiry);

        if (!hasActiveSession) {
            // NO active session - allow direct login
            console.log('✅ No active session - Direct login for:', user.username);
            
            const sessionToken = crypto.randomBytes(32).toString('hex');
            const sessionExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);

            user.sessionToken = sessionToken;
            user.sessionExpiry = sessionExpiry;
            user.verificationCode = '';
            user.verificationCodeExpiry = null;
            user.pendingSessionToken = '';
            user.lastActive = new Date();
            user.lastLogin = new Date();

            let averageScore = 0;
            if (user.scores && user.scores.length > 0) {
                const sum = user.scores.reduce((total, s) => {
                    const pct = s.percentage || (s.totalQuestions > 0 ? Math.round((s.score / s.totalQuestions) * 100) : 0);
                    return total + pct;
                }, 0);
                averageScore = Math.round(sum / user.scores.length);
            }

            await user.save();

            const token = generateToken(user._id, sessionToken);

            console.log('✅ Direct login successful:', user.username);

            return res.json({
                success: true,
                token,
                message: 'Login successful',
                user: {
                    id: user._id,
                    fullName: user.fullName,
                    username: user.username,
                    email: user.email,
                    faculty: user.faculty,
                    department: user.department,
                    // In the /me route response
                    isPremium: user.isPremium || false,
                    premiumExpiry: user.premiumExpiry,
                    premiumPlan: user.premiumPlan || '',
                    premiumActivatedAt: user.premiumActivatedAt,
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
        }

        // ==================== ACTIVE SESSION EXISTS - REQUIRE VERIFICATION ====================
        console.log('🔐 Active session exists - Verification required for:', user.username);

        // Generate verification code
        const verificationCode = Math.floor(100000 + Math.random() * 900000).toString();
        const verificationCodeExpiry = new Date(Date.now() + 10 * 60 * 1000);
        const pendingSessionToken = crypto.randomBytes(32).toString('hex');

        // Save to user
        user.verificationCode = verificationCode;
        user.verificationCodeExpiry = verificationCodeExpiry;
        user.pendingSessionToken = pendingSessionToken;
        await user.save();

        console.log('📋 Saved - Code:', verificationCode, '| Token:', pendingSessionToken.substring(0, 8) + '...');

        // Send verification code as notification
        await Notification.create({
            user: user._id,
            title: '🔐 New Device Login - Verification Code',
            message: `A new device is trying to login. Your verification code is: ${verificationCode}. This code expires in 10 minutes. If this was not you, change your password immediately.`,
            type: 'warning',
            isRead: false
        });

        console.log('📱 Verification code sent to:', user.username);

        res.status(403).json({
            success: false,
            requiresVerification: true,
            message: 'Verification code sent. Check your notifications on your logged-in device.',
            pendingSessionToken: pendingSessionToken,
            username: user.username,
            maskedEmail: user.email ? user.email.replace(/(.{3}).*(@.*)/, '$1***$2') : null,
            deviceInfo: deviceInfo || null
        });

    } catch (error) {
        console.error('❌ Login error:', error);
        res.status(500).json({ error: 'Login failed. Please try again.' });
    }
});

// ==================== VERIFY LOGIN CODE ====================
router.post('/verify-login', async (req, res) => {
    try {
        const { username, verificationCode, pendingSessionToken } = req.body;

        console.log('🔍 Verify attempt - Username:', username, '| Code:', verificationCode, '| Token:', pendingSessionToken?.substring(0, 8) + '...');

        if (!username || !verificationCode || !pendingSessionToken) {
            return res.status(400).json({ error: 'Missing required fields. Please login again.' });
        }

        // Find user
        const user = await User.findOne({ username: username.toLowerCase() });
        if (!user) {
            console.log('❌ User not found:', username);
            return res.status(401).json({ error: 'User not found. Please login again.' });
        }

        console.log('📋 DB - Stored code:', user.verificationCode, '| Received:', verificationCode);
        console.log('📋 DB - Stored token:', user.pendingSessionToken?.substring(0, 8) + '...', '| Received:', pendingSessionToken?.substring(0, 8) + '...');

        // Check verification code (compare as strings to be safe)
        if (String(user.verificationCode) !== String(verificationCode)) {
            console.log('❌ Code mismatch - DB:', user.verificationCode, 'Received:', verificationCode);
            return res.status(401).json({ error: 'Invalid verification code. Please check the code and try again.' });
        }

        // Check if code has expired
        if (user.verificationCodeExpiry && new Date() > new Date(user.verificationCodeExpiry)) {
            console.log('❌ Code expired at:', user.verificationCodeExpiry);
            user.verificationCode = '';
            user.verificationCodeExpiry = null;
            user.pendingSessionToken = '';
            await user.save();
            return res.status(401).json({ error: 'Verification code has expired (10 minutes). Please login again.' });
        }

        // Check pending session token
        if (user.pendingSessionToken !== pendingSessionToken) {
            console.log('❌ Token mismatch');
            return res.status(401).json({ error: 'Session expired. Please login again.' });
        }

        // ==================== VERIFICATION SUCCESSFUL ====================
        console.log('✅ Verification successful for:', user.username);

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

        let averageScore = 0;
        if (user.scores && user.scores.length > 0) {
            const sum = user.scores.reduce((total, s) => {
                const pct = s.percentage || (s.totalQuestions > 0 ? Math.round((s.score / s.totalQuestions) * 100) : 0);
                return total + pct;
            }, 0);
            averageScore = Math.round(sum / user.scores.length);
        }

        await user.save();

        // Notify about new device
        try {
            await Notification.create({
                user: user._id,
                title: '📱 New Device Authorized',
                message: 'A new device has been authorized to access your account. If this was not you, change your password immediately.',
                type: 'info',
                isRead: false
            });
        } catch (notifError) {
            console.log('Notification error:', notifError.message);
        }

        const token = generateToken(user._id, sessionToken);

        console.log('✅ Login completed for:', user.username);

        res.json({
            success: true,
            token,
            message: 'Device verified successfully!',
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

// ==================== LOGOUT ====================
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

// ==================== CHECK SESSION ====================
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
        const user = await User.findById(req.user._id).select('-password -securityAnswer -sessionToken -verificationCode -pendingSessionToken');

        if (!user) return res.status(404).json({ error: 'User not found' });

        let averageScore = 0;
        if (user.scores && user.scores.length > 0) {
            const sum = user.scores.reduce((total, s) => {
                const pct = s.percentage || (s.totalQuestions > 0 ? Math.round((s.score / s.totalQuestions) * 100) : 0);
                return total + pct;
            }, 0);
            averageScore = Math.round(sum / user.scores.length);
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
                
                isPremium: user.isPremium || false,
                premiumExpiry: user.premiumExpiry,
                premiumPlan: user.premiumPlan || '',
                premiumActivatedAt: user.premiumActivatedAt,
                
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
        console.error('❌ Get user error:', error);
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

        const user = await User.findOne({ username: username.toLowerCase(), securityQuestion });

        if (!user) return res.status(400).json({ error: 'No account found with these details' });

        if (user.securityAnswer.toLowerCase() !== securityAnswer.toLowerCase()) {
            return res.status(400).json({ error: 'Security answer does not match' });
        }

        res.json({ success: true, message: 'Identity verified. You can now reset your password.', userId: user._id });

    } catch (error) {
        console.error('❌ Forgot password error:', error);
        res.status(500).json({ error: 'Request failed. Please try again.' });
    }
});

// ==================== RESET PASSWORD ====================
router.post('/reset-password', async (req, res) => {
    try {
        const { username, securityQuestion, securityAnswer, newPassword } = req.body;

        if (!username || !securityQuestion || !securityAnswer || !newPassword) {
            return res.status(400).json({ error: 'All fields are required' });
        }

        if (newPassword.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });

        const user = await User.findOne({ username: username.toLowerCase(), securityQuestion });

        if (!user) return res.status(400).json({ error: 'Information does not match our records' });

        if (user.securityAnswer.toLowerCase() !== securityAnswer.toLowerCase()) {
            return res.status(400).json({ error: 'Security answer is incorrect' });
        }

        user.password = newPassword;
        user.sessionToken = '';
        user.sessionExpiry = null;
        user.verificationCode = '';
        user.pendingSessionToken = '';
        await user.save();

        console.log('✅ Password reset for:', user.username);

        res.json({ success: true, message: 'Password reset successful! You can now login.' });

    } catch (error) {
        console.error('❌ Reset password error:', error);
        res.status(500).json({ error: 'Password reset failed. Please try again.' });
    }
});

// ==================== CHANGE PASSWORD ====================
router.post('/change-password', protect, async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body;

        if (!currentPassword || !newPassword) return res.status(400).json({ error: 'Please provide both passwords' });
        if (newPassword.length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters' });

        const isMatch = await req.user.comparePassword(currentPassword);
        if (!isMatch) return res.status(400).json({ error: 'Current password is incorrect' });

        req.user.password = newPassword;
        req.user.sessionToken = crypto.randomBytes(32).toString('hex');
        req.user.sessionExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);
        await req.user.save();

        const token = generateToken(req.user._id, req.user.sessionToken);

        console.log('✅ Password changed for:', req.user.username);

        res.json({ success: true, message: 'Password changed!', token });

    } catch (error) {
        console.error('❌ Change password error:', error);
        res.status(500).json({ error: 'Password change failed.' });
    }
});

// ==================== UPDATE PREFERENCES ====================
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

        res.json({ success: true, message: 'Account deleted successfully.' });

    } catch (error) {
        console.error('❌ Delete account error:', error);
        res.status(500).json({ error: 'Failed to delete account' });
    }
});

module.exports = router;
