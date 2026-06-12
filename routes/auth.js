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
        { expiresIn: '24h' }
    );
};

// ==================== REGISTER (with Coupon Support) ====================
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

        // ==================== COUPON VALIDATION ====================
        let couponActivated = false;
        let premiumExpiryDate = null;
        let couponPlan = 'semester';
        
        if (couponCode) {
            const coupon = await Coupon.findOne({ 
                code: couponCode.toUpperCase(), 
                isActive: true 
            });
            
            if (coupon) {
                // Check expiry
                if (coupon.expiresAt && new Date() > coupon.expiresAt) {
                    return res.status(400).json({ 
                        error: 'This coupon code has expired.',
                        couponExpired: true
                    });
                }
                
                // Check availability
                if (coupon.usedCount >= coupon.maxUses) {
                    return res.status(400).json({ 
                        error: `All ${coupon.maxUses.toLocaleString()} free slots have been claimed! You can still register without the coupon or upgrade to premium for ₦2,000/semester.`,
                        couponFull: true,
                        maxUses: coupon.maxUses,
                        usedCount: coupon.usedCount
                    });
                }
                
                // Valid coupon! Activate premium
                coupon.usedCount += 1;
                await coupon.save();
                
                couponActivated = true;
                couponPlan = coupon.plan || 'semester';
                
                // Set premium expiry based on plan
                premiumExpiryDate = new Date();
                if (couponPlan === 'full_session') {
                    premiumExpiryDate.setMonth(premiumExpiryDate.getMonth() + 12);
                } else {
                    premiumExpiryDate.setMonth(premiumExpiryDate.getMonth() + 6);
                }
                
                console.log(`🎟️ Coupon ${couponCode} used by new user ${username}. Premium until ${premiumExpiryDate.toISOString().split('T')[0]}`);
            } else {
                return res.status(400).json({ 
                    error: 'Invalid coupon code. Please check and try again, or register without a coupon.',
                    invalidCoupon: true
                });
            }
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
            
            // ==================== PREMIUM FIELDS (from coupon) ====================
            // User model premium fields
            isPremium: couponActivated,
            premiumPlan: couponActivated ? couponPlan : '',
            premiumActivatedAt: couponActivated ? new Date() : null,
            premiumExpiry: premiumExpiryDate,
            
            // Payment system fields
            paymentStatus: couponActivated ? 'active' : 'inactive',
            paymentPlan: couponActivated ? couponPlan : '',
            paymentDate: couponActivated ? new Date() : null,
            paymentExpiry: premiumExpiryDate,
            paymentAmount: couponActivated ? 0 : null,
            paymentReference: couponActivated ? 'coupon-OAUFREE2026-' + Date.now() : '',
            
            // planType fields (for users.js compatibility)
            planType: couponActivated ? 'premium' : 'free',
            premiumExpiresAt: premiumExpiryDate,
            
            // Coupon tracking
            couponActivated: couponActivated,
            couponCode: couponActivated ? couponCode.toUpperCase() : '',
            
            // Payment history
            paymentHistory: couponActivated ? [{
                reference: 'coupon-OAUFREE2026',
                plan: couponPlan,
                amount: 0,
                date: new Date(),
                status: 'coupon_activated'
            }] : [],
            
            // Session
            sessionToken,
            sessionExpiry,
            lastActive: new Date(),
            lastLogin: new Date(),
            
            // Stats
            currentStreak: 1,
            longestStreak: 1,
            examsTaken: 0,
            testsTaken: 0,
            totalStudyTime: 0,
            
            // Referral
            referralLink,
            referralCount: 0,
            
            // Other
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

        // Send welcome notification
        try {
            const welcomeMessage = couponActivated 
                ? `Welcome ${fullName.split(' ')[0]}! 🎉 Your FREE premium access (via coupon) is active until ${premiumExpiryDate.toLocaleDateString()}. Enjoy unlimited access to ALL courses!`
                : `Welcome ${fullName.split(' ')[0]}! Start practicing for your exams today. Free access to 10 courses or upgrade to premium for ₦2,000/semester.`;
            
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

        console.log(`✅ New user registered: ${user.username} | Premium: ${couponActivated ? 'YES (coupon)' : 'NO'}`);

        res.status(201).json({
            success: true,
            token,
            couponActivated: couponActivated,
            couponMessage: couponActivated 
                ? `🎉 Coupon applied! Free premium until ${premiumExpiryDate.toLocaleDateString()}.` 
                : null,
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
                
                // Premium info
                isPremium: couponActivated,
                premiumPlan: couponActivated ? couponPlan : 'free',
                premiumExpiry: premiumExpiryDate,
                premiumActivatedAt: couponActivated ? new Date() : null,
                daysLeft: premiumExpiryDate ? Math.ceil((premiumExpiryDate - new Date()) / (1000 * 60 * 60 * 24)) : 0,
                
                paymentHistory: user.paymentHistory || [],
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

// ==================== LOGIN (Smart Session Detection - FIXED) ====================
router.post('/login', async (req, res) => {
    try {
        const { username, email, password, deviceInfo, resendVerification } = req.body;
        const loginValue = username || email;

        if (!loginValue) {
            return res.status(400).json({ error: 'Please provide username/email' });
        }
        
        // Allow resend without password
        if (!password && !resendVerification) {
            return res.status(400).json({ error: 'Please provide password' });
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

        // ==================== RESEND VERIFICATION CODE ====================
        if (resendVerification) {
            if (!user.pendingSessionToken || !user.verificationCode) {
                return res.status(400).json({ error: 'No pending verification. Please login normally.' });
            }
            
            const newCode = Math.floor(100000 + Math.random() * 900000).toString();
            user.verificationCode = newCode;
            user.verificationCodeExpiry = new Date(Date.now() + 10 * 60 * 1000);
            await user.save();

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

        // ==================== CHECK PASSWORD ====================
        const isMatch = await user.comparePassword(password);
        if (!isMatch) {
            return res.status(401).json({ error: 'Invalid username/email or password' });
        }

        // ==================== FIX: CLEAR EXPIRED SESSIONS FIRST ====================
        if (user.sessionExpiry && new Date() > new Date(user.sessionExpiry)) {
            // Session has expired - clear it
            console.log('⏰ Clearing expired session for:', user.username);
            user.sessionToken = '';
            user.sessionExpiry = null;
            user.verificationCode = '';
            user.verificationCodeExpiry = null;
            user.pendingSessionToken = '';
            await user.save();
        }

        // ==================== CHECK PREMIUM EXPIRY ====================
        if (user.isPremium || user.paymentStatus === 'active') {
            const expiryDate = user.premiumExpiry || user.paymentExpiry || user.premiumExpiresAt;
            if (expiryDate && new Date() > new Date(expiryDate)) {
                user.isPremium = false;
                user.premiumPlan = '';
                user.premiumActivatedAt = null;
                if (user.paymentStatus === 'active') user.paymentStatus = 'expired';
                if (user.planType === 'premium' || user.planType === 'trial') user.planType = 'free';
                await user.save();
                console.log(`⏰ Premium expired for ${user.username} on login`);
            }
        }

        // ==================== FIX: RELOAD USER AFTER CLEANUP ====================
        user = await User.findById(user._id);

        // ==================== CHECK IF USER HAS ACTIVE SESSION ====================
        const hasActiveSession = user.sessionToken && 
                                  user.sessionToken !== '' && 
                                  user.sessionExpiry && 
                                  new Date() < new Date(user.sessionExpiry);

        console.log('🔍 Session check for', user.username, '| hasActiveSession:', hasActiveSession, '| sessionToken:', user.sessionToken ? user.sessionToken.substring(0, 8) + '...' : 'none');

        if (!hasActiveSession) {
            // ==================== NO ACTIVE SESSION - DIRECT LOGIN ====================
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

            const premiumExpiry = user.premiumExpiry || user.paymentExpiry || user.premiumExpiresAt;
            const isPremiumActive = (user.isPremium || user.paymentStatus === 'active') && 
                                     premiumExpiry && new Date() < new Date(premiumExpiry);

            console.log('✅ Direct login successful:', user.username, '| Premium:', isPremiumActive);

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
                    isPremium: isPremiumActive,
                    premiumPlan: isPremiumActive ? (user.premiumPlan || user.paymentPlan || 'semester') : 'free',
                    premiumExpiry: premiumExpiry,
                    premiumActivatedAt: user.premiumActivatedAt || user.paymentDate,
                    daysLeft: premiumExpiry && isPremiumActive ? Math.ceil((new Date(premiumExpiry) - new Date()) / (1000 * 60 * 60 * 24)) : 0,
                    couponActivated: user.couponActivated || false,
                    couponCode: user.couponCode || '',
                    paymentHistory: user.paymentHistory || [],
                    preferences: user.preferences || {},
                    createdAt: user.createdAt,
                    lastLogin: user.lastLogin
                }
            });
        }

        // ==================== ACTIVE SESSION EXISTS - REQUIRE VERIFICATION ====================
        console.log('🔐 Active session exists - Verification required for:', user.username);

        const verificationCode = Math.floor(100000 + Math.random() * 900000).toString();
        const verificationCodeExpiry = new Date(Date.now() + 10 * 60 * 1000);
        const pendingSessionToken = crypto.randomBytes(32).toString('hex');

        user.verificationCode = verificationCode;
        user.verificationCodeExpiry = verificationCodeExpiry;
        user.pendingSessionToken = pendingSessionToken;
        await user.save();

        console.log('📋 Saved verification - Code:', verificationCode, '| PendingToken:', pendingSessionToken.substring(0, 8) + '...');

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

        const user = await User.findOne({ username: username.toLowerCase() });
        if (!user) {
            console.log('❌ User not found:', username);
            return res.status(401).json({ error: 'User not found. Please login again.' });
        }

        console.log('📋 DB - Stored code:', user.verificationCode, '| Received:', verificationCode);
        console.log('📋 DB - Stored token:', user.pendingSessionToken?.substring(0, 8) + '...', '| Received:', pendingSessionToken?.substring(0, 8) + '...');

        if (String(user.verificationCode) !== String(verificationCode)) {
            console.log('❌ Code mismatch - DB:', user.verificationCode, 'Received:', verificationCode);
            return res.status(401).json({ error: 'Invalid verification code. Please check the code and try again.' });
        }

        if (user.verificationCodeExpiry && new Date() > new Date(user.verificationCodeExpiry)) {
            console.log('❌ Code expired at:', user.verificationCodeExpiry);
            user.verificationCode = '';
            user.verificationCodeExpiry = null;
            user.pendingSessionToken = '';
            await user.save();
            return res.status(401).json({ error: 'Verification code has expired (10 minutes). Please login again.' });
        }

        if (user.pendingSessionToken !== pendingSessionToken) {
            console.log('❌ Token mismatch');
            return res.status(401).json({ error: 'Session expired. Please login again.' });
        }

        // ==================== VERIFICATION SUCCESSFUL ====================
        console.log('✅ Verification successful for:', user.username);

        const sessionToken = pendingSessionToken;
        const sessionExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);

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

        const premiumExpiry = user.premiumExpiry || user.paymentExpiry || user.premiumExpiresAt;
        const isPremiumActive = (user.isPremium || user.paymentStatus === 'active') && 
                                 premiumExpiry && new Date() < new Date(premiumExpiry);

        console.log('✅ Login completed for:', user.username, '| Premium:', isPremiumActive);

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
                
                // Premium info
                isPremium: isPremiumActive,
                premiumPlan: isPremiumActive ? (user.premiumPlan || user.paymentPlan || 'semester') : 'free',
                premiumExpiry: premiumExpiry,
                premiumActivatedAt: user.premiumActivatedAt || user.paymentDate,
                daysLeft: premiumExpiry && isPremiumActive ? Math.ceil((new Date(premiumExpiry) - new Date()) / (1000 * 60 * 60 * 24)) : 0,
                couponActivated: user.couponActivated || false,
                couponCode: user.couponCode || '',
                
                paymentHistory: user.paymentHistory || [],
                preferences: user.preferences || {},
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

// ==================== GET CURRENT USER (with Premium Info) ====================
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

        // Check premium status
        const premiumExpiry = user.premiumExpiry || user.paymentExpiry || user.premiumExpiresAt;
        const isPremiumActive = (user.isPremium || user.paymentStatus === 'active') && 
                                 premiumExpiry && new Date() < new Date(premiumExpiry);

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
                
                // Premium info (synced from all sources)
                isPremium: isPremiumActive,
                premiumPlan: isPremiumActive ? (user.premiumPlan || user.paymentPlan || user.planType || 'semester') : 'free',
                premiumExpiry: premiumExpiry,
                premiumActivatedAt: user.premiumActivatedAt || user.paymentDate,
                daysLeft: premiumExpiry && isPremiumActive ? Math.ceil((new Date(premiumExpiry) - new Date()) / (1000 * 60 * 60 * 24)) : 0,
                couponActivated: user.couponActivated || false,
                couponCode: user.couponCode || '',
                
                totalStudyTime: user.totalStudyTime || 0,
                currentStreak: user.currentStreak || 0,
                longestStreak: user.longestStreak || 0,
                averageScore: averageScore,
                leaderboardRank: user.leaderboardRank || 0,
                referralCount: user.referralCount || 0,
                referralLink: user.referralLink || '',
                scores: user.scores || [],
                achievements: user.achievements || [],
                paymentHistory: user.paymentHistory || [],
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

// ==================== PREMIUM ACCESS CHECK ====================
router.get('/access-check', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('isPremium premiumExpiry premiumPlan paymentStatus paymentExpiry paymentPlan planType premiumExpiresAt couponActivated isAdmin');

        if (!user) return res.status(404).json({ error: 'User not found' });

        // Unified premium check
        const premiumExpiry = user.premiumExpiry || user.paymentExpiry || user.premiumExpiresAt;
        const isPremiumActive = 
            user.isAdmin ||
            (user.paymentStatus === 'active' && user.paymentExpiry && new Date() < new Date(user.paymentExpiry)) ||
            (user.isPremium && user.premiumExpiry && new Date() < new Date(user.premiumExpiry)) ||
            ((user.planType === 'premium' || user.planType === 'trial') && user.premiumExpiresAt && new Date() < new Date(user.premiumExpiresAt)) ||
            (user.couponActivated && premiumExpiry && new Date() < new Date(premiumExpiry));

        const daysLeft = premiumExpiry && isPremiumActive
            ? Math.ceil((new Date(premiumExpiry) - new Date()) / (1000 * 60 * 60 * 24))
            : 0;

        res.json({
            success: true,
            isPremium: isPremiumActive,
            premiumPlan: isPremiumActive ? (user.premiumPlan || user.paymentPlan || 'premium') : 'free',
            premiumExpiry: premiumExpiry,
            daysLeft: daysLeft,
            isAdmin: user.isAdmin || false,
            couponActivated: user.couponActivated || false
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

        console.log('🗑️ Account deleted:', req.user.username);

        res.json({ success: true, message: 'Account deleted successfully.' });

    } catch (error) {
        console.error('❌ Delete account error:', error);
        res.status(500).json({ error: 'Failed to delete account' });
    }
});

// ==================== ONE-TIME MIGRATION: Add verification fields ====================
router.post('/migrate-verification-fields', async (req, res) => {
    try {
        const result = await User.updateMany(
            { 
                $or: [
                    { verificationCode: { $exists: false } },
                    { pendingSessionToken: { $exists: false } }
                ]
            },
            { 
                $set: { 
                    verificationCode: '', 
                    verificationCodeExpiry: null, 
                    pendingSessionToken: '' 
                } 
            }
        );
        
        // Also clear all existing sessions so users can login directly
        const clearResult = await User.updateMany(
            { sessionToken: { $ne: '' } },
            { 
                $set: { 
                    sessionToken: '', 
                    sessionExpiry: null,
                    verificationCode: '',
                    verificationCodeExpiry: null,
                    pendingSessionToken: ''
                } 
            }
        );
        
        res.json({ 
            success: true, 
            message: `Migration complete. ${result.modifiedCount} users updated with verification fields. ${clearResult.modifiedCount} sessions cleared.`,
            updatedUsers: result.modifiedCount,
            clearedSessions: clearResult.modifiedCount
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
