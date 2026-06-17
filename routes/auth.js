const express = require('express');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('../models/User');
const Notification = require('../models/Notification');
const Coupon = require('../models/Coupon');
const { protect } = require('../middleware/auth');

const router = express.Router();

// ==================== GENERATE JWT TOKEN ====================
const generateToken = (id, sessionToken) => {
    return jwt.sign(
        { id, sessionToken }, 
        process.env.JWT_SECRET, 
        { expiresIn: '365d' }
    );
};

// ==================== REGISTER ====================
router.post('/register', async (req, res) => {
    try {
        const { 
            fullName, username, email, password, 
            faculty, department, level, 
            securityQuestion, securityAnswer,
            couponCode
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

        let couponActivated = false;
        let premiumExpiryDate = null;
        let couponPlan = 'semester';
        
        if (couponCode) {
            const coupon = await Coupon.findOne({ 
                code: couponCode.toUpperCase(), 
                isActive: true 
            });
            
            if (coupon) {
                if (coupon.expiresAt && new Date() > coupon.expiresAt) {
                    return res.status(400).json({ 
                        error: 'This coupon code has expired.',
                        couponExpired: true
                    });
                }
                
                if (coupon.usedCount >= coupon.maxUses) {
                    return res.status(400).json({ 
                        error: `All ${coupon.maxUses.toLocaleString()} free slots have been claimed!`,
                        couponFull: true
                    });
                }
                
                coupon.usedCount += 1;
                await coupon.save();
                
                couponActivated = true;
                couponPlan = coupon.plan || 'semester';
                
                premiumExpiryDate = new Date();
                if (couponPlan === 'full_session') {
                    premiumExpiryDate.setMonth(premiumExpiryDate.getMonth() + 12);
                } else {
                    premiumExpiryDate.setMonth(premiumExpiryDate.getMonth() + 6);
                }
            } else {
                return res.status(400).json({ 
                    error: 'Invalid coupon code.',
                    invalidCoupon: true
                });
            }
        }

        const referralLink = username.toLowerCase() + '-' + Math.random().toString(36).substring(2, 8);
        
        const sessionToken = crypto.randomBytes(32).toString('hex');
        const sessionExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);

        const userData = {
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
        };
        
        if (couponActivated) {
            userData.isPremium = true;
            userData.premiumPlan = couponPlan;
            userData.premiumActivatedAt = new Date();
            userData.premiumExpiry = premiumExpiryDate;
        }

        const user = await User.create(userData);

        try {
            const welcomeMessage = couponActivated 
                ? `Welcome ${fullName.split(' ')[0]}! 🎉 Your FREE premium access is active until ${premiumExpiryDate.toLocaleDateString()}.`
                : `Welcome ${fullName.split(' ')[0]}! Start practicing for your exams today.`;
            
            await Notification.create({
                user: user._id,
                title: couponActivated ? '🎉 Welcome + Premium Activated!' : '🎉 Welcome to OAU Exam CBT Practice!',
                message: welcomeMessage,
                type: 'success'
            });
        } catch (notifError) {
            console.log('Welcome notification failed:', notifError.message);
        }

        const token = generateToken(user._id, sessionToken);

        res.status(201).json({
            success: true,
            token,
            couponActivated: couponActivated,
            user: {
                id: user._id,
                fullName: user.fullName,
                username: user.username,
                email: user.email,
                faculty: user.faculty,
                department: user.department,
                level: user.level,
                isAdmin: user.isAdmin || false,
                isPremium: couponActivated,
                premiumPlan: couponActivated ? couponPlan : 'free',
                premiumExpiry: premiumExpiryDate,
                daysLeft: premiumExpiryDate ? Math.ceil((premiumExpiryDate - new Date()) / (1000 * 60 * 60 * 24)) : 0,
                referralLink: user.referralLink,
                preferences: user.preferences || {},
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

// ==================== LOGIN ====================
router.post('/login', async (req, res) => {
    try {
        const { username, email, password, deviceInfo, resendVerification } = req.body;
        const loginValue = username || email;

        if (!loginValue) {
            return res.status(400).json({ error: 'Please provide username/email' });
        }
        
        if (!password && !resendVerification) {
            return res.status(400).json({ error: 'Please provide password' });
        }

        let user;
        if (username) {
            user = await User.findOne({ username: username.toLowerCase() });
        } else if (email) {
            user = await User.findOne({ email: email.toLowerCase() });
        }

        if (!user) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        if (resendVerification) {
            if (!user.pendingSessionToken || !user.verificationCode) {
                return res.status(400).json({ error: 'No pending verification' });
            }
            
            const newCode = Math.floor(100000 + Math.random() * 900000).toString();
            user.verificationCode = newCode;
            user.verificationCodeExpiry = new Date(Date.now() + 10 * 60 * 1000);
            await user.save();

            return res.json({ success: true, message: 'New verification code sent.' });
        }

        const isMatch = await user.comparePassword(password);
        if (!isMatch) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        if (user.isPremium && user.premiumExpiry && new Date() > new Date(user.premiumExpiry)) {
            user.isPremium = false;
            user.premiumPlan = '';
            user.premiumActivatedAt = null;
            await user.save();
        }

        user = await User.findById(user._id);

        const hasActiveSession = user.sessionToken && user.sessionToken !== '';

        if (!hasActiveSession) {
            const sessionToken = crypto.randomBytes(32).toString('hex');
            const sessionExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);

            user.sessionToken = sessionToken;
            user.sessionExpiry = sessionExpiry;
            user.verificationCode = '';
            user.verificationCodeExpiry = null;
            user.pendingSessionToken = '';
            user.lastActive = new Date();
            user.lastLogin = new Date();

            await user.save();

            const token = generateToken(user._id, sessionToken);
            const isPremiumActive = user.isPremium && user.premiumExpiry && new Date() < new Date(user.premiumExpiry);

            return res.json({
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
                    isAdmin: user.isAdmin || false,
                    isPremium: isPremiumActive,
                    premiumPlan: isPremiumActive ? (user.premiumPlan || 'semester') : 'free',
                    premiumExpiry: user.premiumExpiry,
                    daysLeft: isPremiumActive && user.premiumExpiry ? Math.ceil((new Date(user.premiumExpiry) - new Date()) / (1000 * 60 * 60 * 24)) : 0,
                    referralLink: user.referralLink || '',
                    preferences: user.preferences || {},
                    createdAt: user.createdAt
                }
            });
        }

        // Active session exists - require verification
        const verificationCode = Math.floor(100000 + Math.random() * 900000).toString();
        const verificationCodeExpiry = new Date(Date.now() + 10 * 60 * 1000);
        const pendingSessionToken = crypto.randomBytes(32).toString('hex');

        user.verificationCode = verificationCode;
        user.verificationCodeExpiry = verificationCodeExpiry;
        user.pendingSessionToken = pendingSessionToken;
        await user.save();

        res.status(403).json({
            success: false,
            requiresVerification: true,
            message: 'Verification code sent.',
            pendingSessionToken: pendingSessionToken,
            username: user.username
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

        if (!username || !verificationCode || !pendingSessionToken) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        const user = await User.findOne({ username: username.toLowerCase() });
        if (!user) {
            return res.status(401).json({ error: 'User not found' });
        }

        if (String(user.verificationCode) !== String(verificationCode)) {
            return res.status(401).json({ error: 'Invalid verification code' });
        }

        if (user.verificationCodeExpiry && new Date() > new Date(user.verificationCodeExpiry)) {
            user.verificationCode = '';
            user.verificationCodeExpiry = null;
            user.pendingSessionToken = '';
            await user.save();
            return res.status(401).json({ error: 'Verification code expired' });
        }

        if (user.pendingSessionToken !== pendingSessionToken) {
            return res.status(401).json({ error: 'Session expired' });
        }

        const sessionToken = pendingSessionToken;
        const sessionExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);

        user.verificationCode = '';
        user.verificationCodeExpiry = null;
        user.pendingSessionToken = '';
        user.sessionToken = sessionToken;
        user.sessionExpiry = sessionExpiry;
        user.lastActive = new Date();
        user.lastLogin = new Date();

        await user.save();

        const token = generateToken(user._id, sessionToken);
        const isPremiumActive = user.isPremium && user.premiumExpiry && new Date() < new Date(user.premiumExpiry);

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
                isAdmin: user.isAdmin || false,
                isPremium: isPremiumActive,
                premiumPlan: isPremiumActive ? (user.premiumPlan || 'semester') : 'free',
                premiumExpiry: user.premiumExpiry,
                daysLeft: isPremiumActive && user.premiumExpiry ? Math.ceil((new Date(user.premiumExpiry) - new Date()) / (1000 * 60 * 60 * 24)) : 0,
                referralLink: user.referralLink || '',
                preferences: user.preferences || {},
                createdAt: user.createdAt
            }
        });

    } catch (error) {
        console.error('❌ Verify login error:', error);
        res.status(500).json({ error: 'Verification failed' });
    }
});

// ==================== LOGOUT ====================
router.post('/logout', protect, async (req, res) => {
    try {
        req.user.sessionToken = '';
        req.user.sessionExpiry = null;
        await req.user.save();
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
            message: 'Session valid'
        });
    } catch (error) {
        res.status(500).json({ error: 'Session check failed' });
    }
});

// ==================== GET CURRENT USER ====================
router.get('/me', protect, async (req, res) => {
    try {
        await req.user.extendSession();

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

        const isPremiumActive = user.isPremium && user.premiumExpiry && new Date() < new Date(user.premiumExpiry);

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
                isPremium: isPremiumActive,
                premiumPlan: isPremiumActive ? (user.premiumPlan || 'semester') : 'free',
                premiumExpiry: user.premiumExpiry,
                daysLeft: isPremiumActive && user.premiumExpiry ? Math.ceil((new Date(user.premiumExpiry) - new Date()) / (1000 * 60 * 60 * 24)) : 0,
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

        if (!user) return res.status(400).json({ error: 'No account found' });

        if (user.securityAnswer.toLowerCase() !== securityAnswer.toLowerCase()) {
            return res.status(400).json({ error: 'Security answer does not match' });
        }

        res.json({ success: true, message: 'Identity verified.', userId: user._id });

    } catch (error) {
        console.error('❌ Forgot password error:', error);
        res.status(500).json({ error: 'Request failed' });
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

        if (!user) return res.status(400).json({ error: 'Information does not match' });

        if (user.securityAnswer.toLowerCase() !== securityAnswer.toLowerCase()) {
            return res.status(400).json({ error: 'Security answer is incorrect' });
        }

        user.password = newPassword;
        user.sessionToken = '';
        user.sessionExpiry = null;
        user.verificationCode = '';
        user.pendingSessionToken = '';
        await user.save();

        res.json({ success: true, message: 'Password reset successful!' });

    } catch (error) {
        console.error('❌ Reset password error:', error);
        res.status(500).json({ error: 'Password reset failed' });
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
        req.user.sessionExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
        await req.user.save();

        const token = generateToken(req.user._id, req.user.sessionToken);

        res.json({ success: true, message: 'Password changed!', token });

    } catch (error) {
        console.error('❌ Change password error:', error);
        res.status(500).json({ error: 'Password change failed' });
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

// ==================== PREMIUM ACCESS CHECK ====================
router.get('/access-check', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select('isPremium premiumExpiry premiumPlan isAdmin');

        if (!user) return res.status(404).json({ error: 'User not found' });

        const isPremiumActive = user.isAdmin || (user.isPremium && user.premiumExpiry && new Date() < new Date(user.premiumExpiry));

        res.json({
            success: true,
            isPremium: isPremiumActive,
            premiumPlan: isPremiumActive ? (user.premiumPlan || 'premium') : 'free',
            premiumExpiry: user.premiumExpiry,
            daysLeft: isPremiumActive ? Math.ceil((new Date(user.premiumExpiry) - new Date()) / (1000 * 60 * 60 * 24)) : 0,
            isAdmin: user.isAdmin || false
        });
    } catch (error) {
        console.error('❌ Access check error:', error);
        res.status(500).json({ error: 'Failed to check access' });
    }
});

// ==================== DELETE ACCOUNT ====================
router.delete('/account', protect, async (req, res) => {
    try {
        const userId = req.user._id;
        await Notification.deleteMany({ user: userId });
        await User.findByIdAndDelete(userId);
        res.json({ success: true, message: 'Account deleted successfully.' });
    } catch (error) {
        console.error('❌ Delete account error:', error);
        res.status(500).json({ error: 'Failed to delete account' });
    }
});

module.exports = router;
