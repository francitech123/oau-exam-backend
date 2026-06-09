const express = require('express');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { Resend } = require('resend');
const User = require('../models/User');
const Notification = require('../models/Notification');
const Coupon = require('../models/Coupon');
const { protect } = require('../middleware/auth');

const router = express.Router();

// Initialize Resend
const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

const generateToken = (id) => {
    return jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRE || '7d' });
};

const generateVerificationToken = () => {
    return crypto.randomBytes(32).toString('hex');
};

// Generate device ID from user agent and IP
const generateDeviceId = (userAgent, ip) => {
    return crypto.createHash('sha256').update(`${userAgent}-${ip}`).digest('hex');
};

// Send email using Resend
async function sendEmail(to, subject, htmlContent) {
    if (!resend) {
        console.log('⚠️ RESEND_API_KEY not configured. Email not sent.');
        console.log(`📧 Would have sent to ${to}: ${subject}`);
        return false;
    }
    
    try {
        const { data, error } = await resend.emails.send({
            from: 'OAU Exam CBT <onboarding@resend.dev>',
            to: [to],
            subject: subject,
            html: htmlContent
        });
        
        if (error) {
            console.error('Resend error:', error);
            return false;
        }
        
        console.log(`✅ Email sent to ${to}: ${data?.id}`);
        return true;
    } catch (error) {
        console.error('Email send error:', error);
        return false;
    }
}

// Generate verification email HTML
function getVerificationEmailHtml(username, verificationToken, isNewDevice = false) {
    const baseUrl = process.env.FRONTEND_URL || 'https://oau-exam-cbt-practice.vercel.app';
    const verifyLink = `${baseUrl}/verify-email?token=${verificationToken}`;
    
    if (isNewDevice) {
        return `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <title>New Device Verification</title>
                <style>
                    body{font-family:Arial,sans-serif;background:#f4f4f4;padding:20px}
                    .container{max-width:500px;margin:0 auto;background:#fff;border-radius:10px;padding:30px;box-shadow:0 2px 10px rgba(0,0,0,0.1)}
                    .header{text-align:center;margin-bottom:20px}
                    .logo{font-size:2rem}
                    h2{color:#333;margin-bottom:10px}
                    .btn{display:inline-block;padding:12px 24px;background:linear-gradient(135deg,#6366f1,#8b5cf6);color:#fff;text-decoration:none;border-radius:5px;margin:20px 0}
                    .warning{color:#f59e0b;font-size:12px;margin-top:15px}
                    .footer{font-size:11px;color:#999;margin-top:20px;text-align:center}
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="header"><div class="logo">🔐</div></div>
                    <h2>New Device Login Detected</h2>
                    <p>Hi <strong>${username}</strong>,</p>
                    <p>We noticed a login attempt from a new device. To secure your account, please verify this device by clicking the button below:</p>
                    <div style="text-align:center"><a href="${verifyLink}" class="btn">Verify This Device</a></div>
                    <p class="warning">⚠️ If you didn't attempt to log in from a new device, please ignore this email or change your password immediately.</p>
                    <div class="footer">OAU Exam CBT Practice - Secure Your Account</div>
                </div>
            </body>
            </html>
        `;
    }
    
    return `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <title>Verify Your Email</title>
            <style>
                body{font-family:Arial,sans-serif;background:#f4f4f4;padding:20px}
                .container{max-width:500px;margin:0 auto;background:#fff;border-radius:10px;padding:30px;box-shadow:0 2px 10px rgba(0,0,0,0.1)}
                .header{text-align:center;margin-bottom:20px}
                .logo{font-size:2rem}
                h2{color:#333;margin-bottom:10px}
                .btn{display:inline-block;padding:12px 24px;background:linear-gradient(135deg,#6366f1,#8b5cf6);color:#fff;text-decoration:none;border-radius:5px;margin:20px 0}
                .footer{font-size:11px;color:#999;margin-top:20px;text-align:center}
            </style>
        </head>
        <body>
            <div class="container">
                <div class="header"><div class="logo">🎓</div></div>
                <h2>Verify Your Email Address</h2>
                <p>Hi <strong>${username}</strong>,</p>
                <p>Thank you for registering with OAU Exam CBT Practice! Please verify your email address to complete your registration and secure your account.</p>
                <div style="text-align:center"><a href="${verifyLink}" class="btn">Verify Email Address</a></div>
                <p>Or copy and paste this link: <br> <code style="font-size:12px;word-break:break-all">${verifyLink}</code></p>
                <p>This link expires in 24 hours.</p>
                <div class="footer">OAU Exam CBT Practice - Your Exam Preparation Companion</div>
            </div>
        </body>
        </html>
    `;
}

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

        let emailVerificationToken = null;
        let emailVerificationExpires = null;
        if (email) {
            emailVerificationToken = generateVerificationToken();
            emailVerificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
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
            emailVerified: !email,
            emailVerificationToken: emailVerificationToken,
            emailVerificationExpires: emailVerificationExpires,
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

        // Send verification email via Resend
        if (email && emailVerificationToken && resend) {
            const emailSent = await sendEmail(
                email,
                'Verify Your Email - OAU Exam CBT Practice',
                getVerificationEmailHtml(username, emailVerificationToken, false)
            );
            
            if (emailSent) {
                console.log(`📧 Verification email sent to ${email}`);
            } else {
                console.log(`⚠️ Failed to send verification email to ${email}`);
            }
        } else if (email && emailVerificationToken && !resend) {
            console.log(`📧 [DEMO] Verification link for ${email}: https://oau-exam-cbt-practice.vercel.app/verify-email?token=${emailVerificationToken}`);
            await Notification.create({
                user: user._id,
                title: '📧 Email Verification Required',
                message: `Please use this link to verify your email: https://oau-exam-cbt-practice.vercel.app/verify-email?token=${emailVerificationToken}`,
                type: 'info',
                isRead: false
            });
        }

        const authToken = generateToken(user._id);
        console.log(`✅ New user registered: ${user.username}`);

        res.status(201).json({
            success: true,
            token: authToken,
            sessionToken: sessionTokenValue,
            requiresPayment: plan !== 'free' && !couponApplied,
            plan: plan,
            couponApplied: couponApplied,
            emailVerificationRequired: email && !user.emailVerified,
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

// ==================== LOGIN (Supports Username OR Email) ====================
router.post('/login', async (req, res) => {
    try {
        const { username, email, password } = req.body;
        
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

        const userAgent = req.headers['user-agent'] || 'Unknown';
        const ip = req.ip || req.connection.remoteAddress || '0.0.0.0';
        const currentDeviceId = generateDeviceId(userAgent, ip);
        
        const isNewDevice = !user.verifiedDevices || !user.verifiedDevices.some(d => d.deviceId === currentDeviceId);
        
        // If email exists and not verified, require verification for new devices
        if (user.email && !user.emailVerified && isNewDevice) {
            const verificationToken = generateVerificationToken();
            user.emailVerificationToken = verificationToken;
            user.emailVerificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
            await user.save();
            
            if (resend) {
                await sendEmail(
                    user.email,
                    'Verify Your New Device - OAU Exam CBT Practice',
                    getVerificationEmailHtml(user.username, verificationToken, true)
                );
            }
            
            console.log(`📧 Verification required for new device: ${user.email}`);
            
            return res.status(403).json({ 
                error: 'New device detected. Verification email sent.',
                message: `A verification link has been sent to ${user.email}. Please check your inbox to verify this device.`,
                requiresVerification: true,
                email: user.email,
                deviceType: 'new'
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

        const newSessionToken = crypto.randomBytes(32).toString('hex');
        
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
        
        user.currentDeviceId = currentDeviceId;
        user.sessionToken = newSessionToken;
        user.sessionExpires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
        user.lastLogin = new Date();
        user.lastActive = new Date();
        user.lastActivity = new Date();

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
        console.log(`✅ User logged in: ${user.username}`);

        res.json({
            success: true,
            token: authToken,
            sessionToken: newSessionToken,
            deviceId: currentDeviceId,
            isNewDevice: isNewDevice,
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
        
        const userAgent = req.headers['user-agent'] || 'Unknown';
        const ip = req.ip || req.connection.remoteAddress || '0.0.0.0';
        const currentDeviceId = generateDeviceId(userAgent, ip);
        
        user.emailVerified = true;
        user.emailVerificationToken = null;
        user.emailVerificationExpires = null;
        
        const existingDevice = user.verifiedDevices.find(d => d.deviceId === currentDeviceId);
        if (!existingDevice) {
            user.verifiedDevices.push({
                deviceId: currentDeviceId,
                deviceName: userAgent.substring(0, 100),
                browser: userAgent.split(' ').slice(-2).join(' ') || 'Unknown Browser',
                lastLogin: new Date(),
                verified: true
            });
        }
        
        const newSessionToken = crypto.randomBytes(32).toString('hex');
        user.currentDeviceId = currentDeviceId;
        user.sessionToken = newSessionToken;
        user.sessionExpires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
        
        await user.save();
        
        await Notification.create({
            user: user._id,
            title: '✅ Email Verified!',
            message: 'Your email has been successfully verified. Your account is now fully secured.',
            type: 'success',
            isRead: false
        });
        
        console.log(`✅ Email verified for: ${user.username}`);
        
        const authToken = generateToken(user._id);
        
        res.json({ 
            success: true, 
            message: 'Email verified successfully. You can now log in.',
            token: authToken,
            sessionToken: newSessionToken,
            deviceId: currentDeviceId,
            user: {
                id: user._id,
                fullName: user.fullName,
                username: user.username,
                email: user.email,
                emailVerified: true
            }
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
        
        const verificationToken = generateVerificationToken();
        user.emailVerificationToken = verificationToken;
        user.emailVerificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
        await user.save();
        
        if (resend) {
            await sendEmail(
                user.email,
                'Verify Your Email - OAU Exam CBT Practice',
                getVerificationEmailHtml(user.username, verificationToken, false)
            );
        } else {
            console.log(`📧 [DEMO] Verification link for ${email}: https://oau-exam-cbt-practice.vercel.app/verify-email?token=${verificationToken}`);
        }
        
        console.log(`📧 Verification email resent to ${user.email}`);
        
        res.json({ 
            success: true, 
            message: 'Verification email sent. Please check your inbox.'
        });
        
    } catch (error) {
        console.error('❌ Resend verification error:', error);
        res.status(500).json({ error: 'Failed to resend verification email' });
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

// ==================== LOGOUT ====================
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

// ==================== GET CURRENT USER ====================
router.get('/me', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select('-password -securityAnswer');
        if (!user) return res.status(404).json({ error: 'User not found' });

        user.lastActivity = new Date();
        await user.save();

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
                emailVerified: user.emailVerified || false,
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
