const express = require('express');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('../models/User');
const Notification = require('../models/Notification');
const Coupon = require('../models/Coupon');
const { protect } = require('../middleware/auth');

const router = express.Router();

const generateToken = (id) => {
    return jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRE || '7d' });
};

// Generate 6-digit verification code
const generateVerificationCode = () => {
    return Math.floor(100000 + Math.random() * 900000).toString();
};

// Generate device ID from user agent and IP
const generateDeviceId = (userAgent, ip) => {
    return crypto.createHash('sha256').update(`${userAgent}-${ip}`).digest('hex');
};

// ==================== REGISTER WITH PLAN ====================
router.post('/register', async (req, res) => {
    try {
        const { 
            fullName, username, email, password, 
            faculty, department, level,
            securityQuestion, securityAnswer,
            plan,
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

        const referralLink = username.toLowerCase() + '-' + Math.random().toString(36).substring(2, 8);

        let paymentStatus = 'inactive';
        let paymentPlan = 'free';
        let isPremium = false;
        let planType = 'free';
        let planExpiresAt = null;
        let premiumExpiresAt = null;
        
        if (plan === 'semester') {
            paymentPlan = 'semester';
            planType = 'semester';
            const expiry = new Date();
            expiry.setMonth(expiry.getMonth() + 6);
            planExpiresAt = expiry;
            premiumExpiresAt = expiry;
        } else if (plan === 'full_session') {
            paymentPlan = 'full_session';
            planType = 'full_session';
            const expiry = new Date();
            expiry.setFullYear(expiry.getFullYear() + 1);
            planExpiresAt = expiry;
            premiumExpiresAt = expiry;
        }

        // Get device info from request
        const userAgent = req.headers['user-agent'] || 'Unknown';
        const ip = req.ip || req.connection.remoteAddress || '0.0.0.0';
        const deviceId = generateDeviceId(userAgent, ip);
        const sessionTokenValue = crypto.randomBytes(32).toString('hex');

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
            paymentStatus: paymentStatus,
            paymentPlan: paymentPlan,
            paymentAmount: 0,
            paymentDate: null,
            paymentExpiry: null,
            paymentReference: '',
            paymentMethod: '',
            paymentHistory: [],
            plan: planType,
            planType: planType,
            isPremium: isPremium,
            planExpiresAt: planExpiresAt,
            premiumExpiresAt: premiumExpiresAt,
            freeCoursesTaken: [],
            verifiedDevices: [{
                deviceId: deviceId,
                deviceName: userAgent.substring(0, 100),
                browser: userAgent.split(' ').slice(-2).join(' ') || 'Unknown Browser',
                lastLogin: new Date(),
                verified: true
            }],
            currentDeviceId: deviceId,
            sessionToken: sessionTokenValue,
            sessionExpires: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
            lastActivity: new Date()
        });

        let couponApplied = false;
        if (couponCode) {
            try {
                const coupon = await Coupon.findOne({ code: couponCode.toUpperCase(), isActive: true });
                if (coupon && coupon.usedCount < coupon.maxUses) {
                    coupon.usedCount += 1;
                    await coupon.save();
                    user.plan = 'semester';
                    user.planType = 'premium';
                    user.isPremium = true;
                    user.couponUsed = couponCode;
                    user.paymentStatus = 'active';
                    user.paymentPlan = 'semester';
                    const expiry = new Date();
                    expiry.setMonth(expiry.getMonth() + 6);
                    user.planExpiresAt = expiry;
                    user.premiumExpiresAt = expiry;
                    user.paymentExpiry = expiry;
                    await user.save();
                    couponApplied = true;
                    await Notification.create({
                        user: user._id,
                        title: '🎉 Coupon Applied Successfully!',
                        message: `Your coupon ${couponCode} has been applied. You now have Premium access for 6 months!`,
                        type: 'success'
                    });
                }
            } catch (couponError) {
                console.log('Coupon application failed:', couponError.message);
            }
        }

        try {
            let welcomeMessage = `Welcome ${fullName.split(' ')[0]}! `;
            if (couponApplied) {
                welcomeMessage += `Your coupon has been applied! You have Premium access for 6 months. Enjoy unlimited courses, Exam Mode, and AI Assistant.`;
            } else if (plan === 'free') {
                welcomeMessage += `You are on the Free plan. Upgrade to Premium for all courses, Exam Mode, and AI Assistant.`;
            } else {
                welcomeMessage += `Complete your payment to unlock all features.`;
            }
            await Notification.create({
                user: user._id,
                title: couponApplied ? '🎉 Welcome to Premium!' : '🎉 Welcome to OAU Exam CBT Practice!',
                message: welcomeMessage,
                type: 'success'
            });
        } catch (notifError) {
            console.log('Welcome notification failed:', notifError.message);
        }

        const authToken = generateToken(user._id);
        console.log(`✅ New user registered: ${user.username} | Device ID: ${deviceId.substring(0, 10)}...`);

        res.status(201).json({
            success: true,
            token: authToken,
            sessionToken: sessionTokenValue,
            requiresPayment: plan !== 'free' && !couponApplied,
            plan: plan,
            couponApplied: couponApplied,
            deviceId: deviceId,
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
                paymentStatus: user.paymentStatus,
                paymentPlan: user.paymentPlan,
                paymentExpiry: user.paymentExpiry,
                isPremium: user.isPremium,
                planType: user.planType,
                plan: user.plan,
                planExpiry: user.planExpiresAt || user.premiumExpiresAt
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

// ==================== LOGIN (Supports Username OR Email) ====================
router.post('/login', async (req, res) => {
    try {
        const { username, email, password, deviceInfo } = req.body;
        
        const identifier = username || email;
        
        if (!identifier || !password) {
            return res.status(400).json({ error: 'Please provide username/email and password' });
        }

        const user = await User.findOne({ 
            $or: [
                { username: identifier.toLowerCase() },
                { email: identifier.toLowerCase() }
            ]
        });
        
        if (!user) return res.status(401).json({ error: 'Invalid username/email or password' });

        const isMatch = await user.comparePassword(password);
        if (!isMatch) return res.status(401).json({ error: 'Invalid username/email or password' });

        // Get current device ID
        const userAgent = req.headers['user-agent'] || 'Unknown';
        const ip = req.ip || req.connection.remoteAddress || '0.0.0.0';
        const currentDeviceId = generateDeviceId(userAgent, ip);
        
        // Check if this is a new device
        const isNewDevice = !user.verifiedDevices || !user.verifiedDevices.some(d => d.deviceId === currentDeviceId);
        
        // Check if user has an active session on another device
        const hasActiveSession = user.sessionToken && user.sessionExpires && new Date() < user.sessionExpires;
        
        // If new device AND user has an active session on another device, require verification
        if (isNewDevice && hasActiveSession) {
            // Generate verification code
            const verificationCode = generateVerificationCode();
            user.pendingVerificationCode = verificationCode;
            user.pendingVerificationDeviceId = currentDeviceId;
            user.pendingVerificationExpires = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
            await user.save();
            
            // Send verification code to the currently logged in device via notification
            await Notification.create({
                user: user._id,
                title: '🔐 New Device Login Request',
                message: `A new device is trying to log into your account. Use this code to verify: **${verificationCode}**\n\nCode expires in 10 minutes. If this wasn't you, please change your password immediately.`,
                type: 'warning',
                isRead: false
            });
            
            console.log(`📱 Verification code sent to ${user.username}'s notifications: ${verificationCode}`);
            
            return res.status(403).json({ 
                error: 'New device detected. Verification required.',
                message: 'A verification code has been sent to your currently logged in device. Please check your notifications and enter the code to continue.',
                requiresVerification: true,
                deviceId: currentDeviceId,
                deviceName: userAgent.substring(0, 50),
                hasActiveSession: true,
                username: user.username
            });
        }
        
        // If user has NO active session (logged out everywhere), allow login directly
        // This handles the case where user logged out and needs to log back in
        if (!hasActiveSession) {
            console.log(`✅ User has no active sessions, allowing direct login: ${user.username}`);
        }
        
        // Calculate average score
        let averageScore = 0;
        if (user.scores && user.scores.length > 0) {
            const sumOfPercentages = user.scores.reduce((sum, s) => {
                const pct = s.percentage || (s.totalQuestions > 0 ? Math.round((s.score / s.totalQuestions) * 100) : 0);
                return sum + pct;
            }, 0);
            averageScore = Math.round(sumOfPercentages / user.scores.length);
        }

        // Generate new session token
        const newSessionToken = crypto.randomBytes(32).toString('hex');
        
        // Update device info
        const existingDevice = user.verifiedDevices.find(d => d.deviceId === currentDeviceId);
        if (!existingDevice) {
            user.verifiedDevices.push({
                deviceId: currentDeviceId,
                deviceName: userAgent.substring(0, 100),
                browser: userAgent.split(' ').slice(-2).join(' ') || 'Unknown Browser',
                lastLogin: new Date(),
                verified: true
            });
        } else {
            existingDevice.lastLogin = new Date();
        }
        
        // Update user session data
        user.currentDeviceId = currentDeviceId;
        user.sessionToken = newSessionToken;
        user.sessionExpires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
        user.lastLogin = new Date();
        user.lastActive = new Date();
        user.lastActivity = new Date();
        user.pendingVerificationCode = null;
        user.pendingVerificationDeviceId = null;
        user.pendingVerificationExpires = null;

        // Check payment expiry
        if (user.paymentStatus === 'active' && user.paymentExpiry && new Date() > new Date(user.paymentExpiry)) {
            user.paymentStatus = 'expired';
        }
        
        // Check premium expiry
        if (user.isPremium && user.premiumExpiresAt && new Date() > new Date(user.premiumExpiresAt)) {
            user.isPremium = false;
            user.planType = 'free';
            user.plan = 'free';
            user.paymentStatus = 'expired';
        }

        await user.save();

        const authToken = generateToken(user._id);
        console.log(`✅ User logged in: ${user.username} | Device: ${currentDeviceId.substring(0, 10)}... | HasActiveSession: ${hasActiveSession}`);

        res.json({
            success: true,
            token: authToken,
            sessionToken: newSessionToken,
            deviceId: currentDeviceId,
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
                lastActive: user.lastActive,
                lastLogin: user.lastLogin,
                paymentStatus: user.paymentStatus || 'inactive',
                paymentPlan: user.paymentPlan || 'free',
                paymentExpiry: user.paymentExpiry || null,
                isPremium: user.isPremium || false,
                planType: user.planType || 'free',
                plan: user.plan || 'free',
                planExpiry: user.planExpiresAt || user.premiumExpiresAt || null,
                freeCoursesTaken: user.freeCoursesTaken || [],
                verifiedDevices: user.verifiedDevices
            }
        });

    } catch (error) {
        console.error('❌ Login error:', error);
        res.status(500).json({ error: 'Login failed. Please try again.' });
    }
});

// ==================== RESEND VERIFICATION CODE ====================
router.post('/resend-verification-code', async (req, res) => {
    try {
        const { username, deviceId } = req.body;
        
        if (!username || !deviceId) {
            return res.status(400).json({ error: 'Username and device ID required' });
        }
        
        const user = await User.findOne({ username: username.toLowerCase() });
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        // Check if there's a pending verification for this device
        if (user.pendingVerificationDeviceId !== deviceId) {
            return res.status(400).json({ error: 'No pending verification for this device' });
        }
        
        if (user.pendingVerificationExpires && new Date() > user.pendingVerificationExpires) {
            // Generate new code
            const verificationCode = generateVerificationCode();
            user.pendingVerificationCode = verificationCode;
            user.pendingVerificationExpires = new Date(Date.now() + 10 * 60 * 1000);
            await user.save();
            
            // Send new code via notification
            await Notification.create({
                user: user._id,
                title: '🔐 New Verification Code',
                message: `Your new verification code is: **${verificationCode}**\n\nCode expires in 10 minutes.`,
                type: 'info',
                isRead: false
            });
            
            return res.json({ success: true, message: 'New verification code sent to your logged in device' });
        }
        
        // Resend existing code
        await Notification.create({
            user: user._id,
            title: '🔐 Verification Code (Resent)',
            message: `Your verification code is: **${user.pendingVerificationCode}**\n\nCode expires in ${Math.ceil((user.pendingVerificationExpires - new Date()) / 60000)} minutes.`,
            type: 'info',
            isRead: false
        });
        
        res.json({ success: true, message: 'Verification code resent to your logged in device' });
        
    } catch (error) {
        console.error('❌ Resend code error:', error);
        res.status(500).json({ error: 'Failed to resend verification code' });
    }
});

// ==================== VERIFY DEVICE CODE ====================
router.post('/verify-device', async (req, res) => {
    try {
        const { deviceId, code, username } = req.body;
        
        if (!deviceId || !code || !username) {
            return res.status(400).json({ error: 'Device ID, verification code, and username are required' });
        }
        
        const user = await User.findOne({ username: username.toLowerCase() });
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        // Check if verification code matches and is not expired
        if (user.pendingVerificationCode !== code) {
            return res.status(400).json({ error: 'Invalid verification code' });
        }
        
        if (user.pendingVerificationDeviceId !== deviceId) {
            return res.status(400).json({ error: 'Device mismatch. Please try logging in again.' });
        }
        
        if (user.pendingVerificationExpires && new Date() > user.pendingVerificationExpires) {
            return res.status(400).json({ error: 'Verification code expired. Please try logging in again.' });
        }
        
        // Invalidate the previous session (logout old device)
        const oldSessionToken = user.sessionToken;
        user.sessionToken = null;
        user.sessionExpires = null;
        
        // Clear pending verification
        user.pendingVerificationCode = null;
        user.pendingVerificationDeviceId = null;
        user.pendingVerificationExpires = null;
        
        // Add new device to verified devices
        const userAgent = req.headers['user-agent'] || 'Unknown';
        const existingDevice = user.verifiedDevices.find(d => d.deviceId === deviceId);
        if (!existingDevice) {
            user.verifiedDevices.push({
                deviceId: deviceId,
                deviceName: userAgent.substring(0, 100),
                browser: userAgent.split(' ').slice(-2).join(' ') || 'Unknown Browser',
                lastLogin: new Date(),
                verified: true
            });
        }
        
        // Generate new session for this device
        const newSessionToken = crypto.randomBytes(32).toString('hex');
        user.currentDeviceId = deviceId;
        user.sessionToken = newSessionToken;
        user.sessionExpires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
        
        await user.save();
        
        // Send notification to old device that it was logged out (if there was an active session)
        if (oldSessionToken) {
            await Notification.create({
                user: user._id,
                title: '🔐 Logged Out From Another Device',
                message: `Your account was logged in from a new device. You have been automatically logged out from this device. If this wasn't you, please change your password immediately.`,
                type: 'warning',
                isRead: false
            });
        }
        
        const authToken = generateToken(user._id);
        
        res.json({
            success: true,
            message: 'Device verified successfully. Old device has been logged out.',
            token: authToken,
            sessionToken: newSessionToken,
            deviceId: deviceId,
            user: {
                id: user._id,
                fullName: user.fullName,
                username: user.username,
                email: user.email
            }
        });
        
    } catch (error) {
        console.error('❌ Device verification error:', error);
        res.status(500).json({ error: 'Failed to verify device' });
    }
});

// ==================== GET VERIFIED DEVICES ====================
router.get('/devices', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select('verifiedDevices currentDeviceId');
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        res.json({
            success: true,
            currentDeviceId: user.currentDeviceId,
            devices: user.verifiedDevices || []
        });
        
    } catch (error) {
        console.error('❌ Get devices error:', error);
        res.status(500).json({ error: 'Failed to fetch devices' });
    }
});

// ==================== REMOVE DEVICE ====================
router.delete('/devices/:deviceId', protect, async (req, res) => {
    try {
        const { deviceId } = req.params;
        
        const user = await User.findById(req.user._id);
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        // Don't allow removing current device
        if (deviceId === user.currentDeviceId) {
            return res.status(400).json({ error: 'Cannot remove current device. Please logout instead.' });
        }
        
        user.verifiedDevices = user.verifiedDevices.filter(d => d.deviceId !== deviceId);
        await user.save();
        
        res.json({
            success: true,
            message: 'Device removed successfully'
        });
        
    } catch (error) {
        console.error('❌ Remove device error:', error);
        res.status(500).json({ error: 'Failed to remove device' });
    }
});

// ==================== LOGOUT (Clear session) ====================
router.post('/logout', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id);
        
        if (user) {
            user.sessionToken = null;
            user.sessionExpires = null;
            user.currentDeviceId = null;
            await user.save();
            console.log(`✅ User logged out: ${user.username}`);
        }
        
        res.json({ success: true, message: 'Logged out successfully' });
        
    } catch (error) {
        console.error('❌ Logout error:', error);
        res.status(500).json({ error: 'Failed to logout' });
    }
});

// ==================== LOGOUT FROM ALL DEVICES ====================
router.post('/logout-all', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id);
        
        if (user) {
            user.sessionToken = null;
            user.sessionExpires = null;
            user.currentDeviceId = null;
            await user.save();
            console.log(`✅ User logged out from all devices: ${user.username}`);
        }
        
        res.json({ success: true, message: 'Logged out from all devices successfully' });
        
    } catch (error) {
        console.error('❌ Logout all error:', error);
        res.status(500).json({ error: 'Failed to logout from all devices' });
    }
});

// ==================== VALIDATE SESSION ====================
router.get('/validate-session', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select('sessionToken sessionExpires currentDeviceId');
        
        if (!user) {
            return res.status(401).json({ error: 'User not found', sessionValid: false });
        }
        
        if (!user.sessionToken || (user.sessionExpires && new Date() > user.sessionExpires)) {
            return res.json({ sessionValid: false, message: 'Session expired. Please login again.' });
        }
        
        res.json({ 
            sessionValid: true,
            deviceId: user.currentDeviceId,
            expiresAt: user.sessionExpires
        });
        
    } catch (error) {
        console.error('Session validation error:', error);
        res.status(500).json({ error: 'Failed to validate session' });
    }
});

// ==================== GET CURRENT USER ====================
router.get('/me', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select('-password -securityAnswer');
        if (!user) return res.status(404).json({ error: 'User not found' });

        user.lastActivity = new Date();
        await user.save();

        // Check if session is still valid
        if (user.sessionToken && user.sessionExpires && new Date() > user.sessionExpires) {
            user.sessionToken = null;
            user.sessionExpires = null;
            user.currentDeviceId = null;
            await user.save();
            return res.status(401).json({ error: 'Session expired. Please login again.' });
        }

        if (user.paymentStatus === 'active' && user.paymentExpiry && new Date() > new Date(user.paymentExpiry)) {
            user.paymentStatus = 'expired';
            await user.save();
        }
        
        if (user.isPremium && user.premiumExpiresAt && new Date() > new Date(user.premiumExpiresAt)) {
            user.isPremium = false;
            user.planType = 'free';
            user.plan = 'free';
            await user.save();
        }

        let averageScore = 0;
        if (user.scores && user.scores.length > 0) {
            const sum = user.scores.reduce((total, s) => total + (s.percentage || (s.totalQuestions > 0 ? Math.round((s.score / s.totalQuestions) * 100) : 0)), 0);
            averageScore = Math.round(sum / user.scores.length);
        }

        const planExpiry = user.planExpiresAt || user.premiumExpiresAt || null;
        const hasActivePremium = (user.isPremium || user.plan === 'semester' || user.plan === 'full_session') && 
                                 planExpiry && new Date() < new Date(planExpiry);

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
                createdAt: user.createdAt,
                paymentStatus: user.paymentStatus || 'inactive',
                paymentPlan: user.paymentPlan || 'free',
                paymentExpiry: user.paymentExpiry || null,
                paymentAmount: user.paymentAmount || 0,
                isPremium: hasActivePremium,
                planType: user.planType || 'free',
                plan: user.plan || 'free',
                planExpiry: planExpiry,
                freeCoursesTaken: user.freeCoursesTaken || [],
                verifiedDevices: user.verifiedDevices || [],
                currentDeviceId: user.currentDeviceId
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
        const { username, email, securityQuestion, securityAnswer } = req.body;
        
        const identifier = username || email;
        
        if (!identifier || !securityQuestion || !securityAnswer) {
            return res.status(400).json({ error: 'Please provide all required fields' });
        }

        const user = await User.findOne({ 
            $or: [
                { username: identifier.toLowerCase() },
                { email: identifier.toLowerCase() }
            ],
            securityQuestion: securityQuestion
        });
        
        if (!user) return res.status(400).json({ error: 'No account found with these details' });

        const isMatch = user.securityAnswer.toLowerCase() === securityAnswer.toLowerCase();
        if (!isMatch) return res.status(400).json({ error: 'Security answer does not match' });

        res.json({ success: true, message: 'Identity verified. You can now reset your password.', userId: user._id });
    } catch (error) {
        console.error('❌ Forgot password error:', error);
        res.status(500).json({ error: 'Request failed. Please try again.' });
    }
});

// ==================== RESET PASSWORD ====================
router.post('/reset-password', async (req, res) => {
    try {
        const { username, email, securityQuestion, securityAnswer, newPassword } = req.body;
        
        const identifier = username || email;
        
        if (!identifier || !securityQuestion || !securityAnswer || !newPassword) {
            return res.status(400).json({ error: 'All fields are required' });
        }
        if (newPassword.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });

        const user = await User.findOne({ 
            $or: [
                { username: identifier.toLowerCase() },
                { email: identifier.toLowerCase() }
            ],
            securityQuestion: securityQuestion
        });
        
        if (!user) return res.status(400).json({ error: 'Information does not match our records' });

        const isMatch = user.securityAnswer.toLowerCase() === securityAnswer.toLowerCase();
        if (!isMatch) return res.status(400).json({ error: 'Security answer is incorrect' });

        user.password = newPassword;
        await user.save();
        console.log('✅ Password reset for:', user.username);

        res.json({ success: true, message: 'Password reset successful! You can now login with your new password.' });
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
        await req.user.save();
        console.log('✅ Password changed for:', req.user.username);

        res.json({ success: true, message: 'Password changed successfully!' });
    } catch (error) {
        console.error('❌ Change password error:', error);
        res.status(500).json({ error: 'Password change failed. Please try again.' });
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
        await Notification.deleteMany({ user: req.user._id });
        await User.findByIdAndDelete(req.user._id);
        console.log('🗑️ Account deleted:', req.user.username);

        res.json({ success: true, message: 'Account deleted successfully.' });
    } catch (error) {
        console.error('❌ Delete account error:', error);
        res.status(500).json({ error: 'Failed to delete account' });
    }
});

module.exports = router;
