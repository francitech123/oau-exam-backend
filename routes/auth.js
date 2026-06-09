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

// Generate email verification token
const generateVerificationToken = () => {
    return crypto.randomBytes(32).toString('hex');
};

// ==================== REGISTER WITH PLAN ====================
router.post('/register', async (req, res) => {
    try {
        const { 
            fullName, username, email, password, 
            faculty, department, level,
            securityQuestion, securityAnswer,
            plan,  // 'free', 'semester', or 'full_session'
            couponCode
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
        let isPremium = false;
        let planType = 'free';
        let planExpiresAt = null;
        let premiumExpiresAt = null;
        
        if (plan === 'semester') {
            paymentPlan = 'semester';
            planType = 'semester';
            // Set expiry for 6 months
            const expiry = new Date();
            expiry.setMonth(expiry.getMonth() + 6);
            planExpiresAt = expiry;
            premiumExpiresAt = expiry;
        } else if (plan === 'full_session') {
            paymentPlan = 'full_session';
            planType = 'full_session';
            // Set expiry for 1 year
            const expiry = new Date();
            expiry.setFullYear(expiry.getFullYear() + 1);
            planExpiresAt = expiry;
            premiumExpiresAt = expiry;
        }

        // Generate email verification token if email provided
        let emailVerificationToken = null;
        let emailVerificationExpires = null;
        if (email) {
            emailVerificationToken = generateVerificationToken();
            emailVerificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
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
            paymentStatus: paymentStatus,
            paymentPlan: paymentPlan,
            paymentAmount: 0,
            paymentDate: null,
            paymentExpiry: null,
            paymentReference: '',
            paymentMethod: '',
            paymentHistory: [],
            // Premium fields
            plan: planType,
            planType: planType,
            isPremium: isPremium,
            planExpiresAt: planExpiresAt,
            premiumExpiresAt: premiumExpiresAt,
            freeCoursesTaken: [],
            // Email verification fields
            emailVerified: !email, // If no email provided, consider verified
            emailVerificationToken: emailVerificationToken,
            emailVerificationExpires: emailVerificationExpires,
            // Device verification
            verifiedDevices: [],
            lastActivity: new Date(),
            sessionToken: null,
            sessionExpires: null
        });

        // After user creation, handle coupon if provided
        let couponApplied = false;
        if (couponCode) {
            try {
                const coupon = await Coupon.findOne({ code: couponCode.toUpperCase(), isActive: true });
                
                if (coupon && coupon.usedCount < coupon.maxUses) {
                    // Apply coupon - gives premium access
                    coupon.usedCount += 1;
                    await coupon.save();
                    
                    // Set user as premium
                    user.plan = 'semester';
                    user.planType = 'premium';
                    user.isPremium = true;
                    user.couponUsed = couponCode;
                    user.paymentStatus = 'active';
                    user.paymentPlan = 'semester';
                    
                    // Set plan expiry (6 months for semester)
                    const expiry = new Date();
                    expiry.setMonth(expiry.getMonth() + 6);
                    user.planExpiresAt = expiry;
                    user.premiumExpiresAt = expiry;
                    user.paymentExpiry = expiry;
                    
                    await user.save();
                    couponApplied = true;
                    
                    // Add notification for coupon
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

        // Welcome notification
        try {
            let welcomeMessage = `Welcome ${fullName.split(' ')[0]}! `;
            if (couponApplied) {
                welcomeMessage += `Your coupon has been applied! You have Premium access for 6 months. Enjoy unlimited courses, Exam Mode, and AI Assistant.`;
            } else if (plan === 'free') {
                welcomeMessage += `You are on the Free plan with 2 courses. Upgrade to Premium for all 72+ courses, Exam Mode, and AI Assistant.`;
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

        // Send verification email if email provided
        if (email && emailVerificationToken) {
            // In production, send actual email here
            console.log(`📧 Verification link for ${email}: https://oau-exam-cbt-practice.vercel.app/verify-email?token=${emailVerificationToken}`);
            
            // Create notification about email verification
            await Notification.create({
                user: user._id,
                title: '📧 Verify Your Email',
                message: `Please verify your email address to secure your account. Check your inbox for the verification link.`,
                type: 'info',
                isRead: false
            });
        }

        const token = generateToken(user._id);
        console.log(`✅ New user registered: ${user.username} | Plan: ${plan} | Coupon: ${couponApplied ? 'Applied' : 'None'}`);

        res.status(201).json({
            success: true,
            token,
            requiresPayment: plan !== 'free' && !couponApplied,
            plan: plan,
            couponApplied: couponApplied,
            emailVerificationRequired: email && !user.emailVerified,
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
                planExpiry: user.planExpiresAt || user.premiumExpiresAt,
                emailVerified: user.emailVerified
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
        const { username, password, deviceInfo } = req.body;

        if (!username || !password) {
            return res.status(400).json({ error: 'Please provide username and password' });
        }

        const user = await User.findOne({ username: username.toLowerCase() });
        if (!user) return res.status(401).json({ error: 'Invalid username or password' });

        const isMatch = await user.comparePassword(password);
        if (!isMatch) return res.status(401).json({ error: 'Invalid username or password' });

        // Check if email is verified (only if email exists)
        if (user.email && !user.emailVerified) {
            return res.status(403).json({ 
                error: 'Email not verified', 
                message: 'Please verify your email before logging in. Check your inbox for the verification link.',
                requiresVerification: true,
                email: user.email
            });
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

        // Update last login and activity
        user.lastLogin = new Date();
        user.lastActive = new Date();
        user.lastActivity = new Date();

        // Track device if deviceInfo provided
        if (deviceInfo) {
            const deviceId = deviceInfo.deviceId || crypto.randomBytes(16).toString('hex');
            const existingDevice = user.verifiedDevices.find(d => d.deviceId === deviceId);
            
            if (!existingDevice) {
                user.verifiedDevices.push({
                    deviceId: deviceId,
                    deviceName: deviceInfo.deviceName || 'Unknown Device',
                    browser: deviceInfo.browser || 'Unknown Browser',
                    lastLogin: new Date(),
                    verified: true
                });
            } else {
                existingDevice.lastLogin = new Date();
            }
        }

        // Generate session token
        const sessionToken = crypto.randomBytes(32).toString('hex');
        user.sessionToken = sessionToken;
        user.sessionExpires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days

        // Check if payment expired
        if (user.paymentStatus === 'active' && user.paymentExpiry && new Date() > new Date(user.paymentExpiry)) {
            user.paymentStatus = 'expired';
        }
        
        // Check if premium expired
        if (user.isPremium && user.premiumExpiresAt && new Date() > new Date(user.premiumExpiresAt)) {
            user.isPremium = false;
            user.planType = 'free';
            user.plan = 'free';
            user.paymentStatus = 'expired';
        }

        await user.save();

        const token = generateToken(user._id);
        console.log('✅ User logged in:', user.username);

        res.json({
            success: true,
            token,
            sessionToken: sessionToken,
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
                emailVerified: user.emailVerified,
                verifiedDevices: user.verifiedDevices
            }
        });

    } catch (error) {
        console.error('❌ Login error:', error);
        res.status(500).json({ error: 'Login failed. Please try again.' });
    }
});

// ==================== VERIFY EMAIL ====================
router.post('/verify-email', async (req, res) => {
    try {
        const { token } = req.body;
        
        if (!token) {
            return res.status(400).json({ error: 'Verification token is required' });
        }
        
        const user = await User.findOne({ 
            emailVerificationToken: token,
            emailVerificationExpires: { $gt: new Date() }
        });
        
        if (!user) {
            return res.status(400).json({ error: 'Invalid or expired verification token' });
        }
        
        user.emailVerified = true;
        user.emailVerificationToken = null;
        user.emailVerificationExpires = null;
        await user.save();
        
        // Send welcome notification
        await Notification.create({
            user: user._id,
            title: '✅ Email Verified!',
            message: 'Your email has been successfully verified. Your account is now fully secured.',
            type: 'success',
            isRead: false
        });
        
        console.log(`✅ Email verified for: ${user.username}`);
        
        res.json({ 
            success: true, 
            message: 'Email verified successfully. You can now log in.'
        });
        
    } catch (error) {
        console.error('❌ Email verification error:', error);
        res.status(500).json({ error: 'Failed to verify email' });
    }
});

// ==================== RESEND VERIFICATION EMAIL ====================
router.post('/resend-verification', async (req, res) => {
    try {
        const { email } = req.body;
        
        if (!email) {
            return res.status(400).json({ error: 'Email is required' });
        }
        
        const user = await User.findOne({ email: email.toLowerCase() });
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        if (user.emailVerified) {
            return res.status(400).json({ error: 'Email already verified' });
        }
        
        // Generate new verification token
        const verificationToken = generateVerificationToken();
        user.emailVerificationToken = verificationToken;
        user.emailVerificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
        await user.save();
        
        // In production, send actual email here
        console.log(`📧 New verification link for ${email}: https://oau-exam-cbt-practice.vercel.app/verify-email?token=${verificationToken}`);
        
        res.json({ 
            success: true, 
            message: 'Verification email sent. Please check your inbox.'
        });
        
    } catch (error) {
        console.error('❌ Resend verification error:', error);
        res.status(500).json({ error: 'Failed to resend verification email' });
    }
});

// ==================== GET VERIFIED DEVICES ====================
router.get('/devices', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select('verifiedDevices');
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        res.json({
            success: true,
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

// ==================== LOGOUT (Invalidate session) ====================
router.post('/logout', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id);
        
        if (user) {
            user.sessionToken = null;
            user.sessionExpires = null;
            await user.save();
        }
        
        res.json({ success: true, message: 'Logged out successfully' });
        
    } catch (error) {
        console.error('❌ Logout error:', error);
        res.status(500).json({ error: 'Failed to logout' });
    }
});

// ==================== GET CURRENT USER ====================
router.get('/me', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select('-password -securityAnswer');
        if (!user) return res.status(404).json({ error: 'User not found' });

        // Update last activity
        user.lastActivity = new Date();
        await user.save();

        // Check payment expiry
        if (user.paymentStatus === 'active' && user.paymentExpiry && new Date() > new Date(user.paymentExpiry)) {
            user.paymentStatus = 'expired';
            await user.save();
        }
        
        // Check premium expiry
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

        // Determine plan expiry
        const planExpiry = user.planExpiresAt || user.premiumExpiresAt || null;
        
        // Determine if user has active premium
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
                emailVerified: user.emailVerified || false,
                verifiedDevices: user.verifiedDevices || []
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
        const { username, securityQuestion, securityAnswer, newPassword } = req.body;
        if (!username || !securityQuestion || !securityAnswer || !newPassword) {
            return res.status(400).json({ error: 'All fields are required' });
        }
        if (newPassword.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });

        const user = await User.findOne({ username: username.toLowerCase(), securityQuestion });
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
