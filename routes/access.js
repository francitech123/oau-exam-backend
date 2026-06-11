const express = require('express');
const router = express.Router();
const User = require('../models/User');
const { protect } = require('../middleware/auth');

// ==================== CHECK PREMIUM ACCESS ====================
// This bridges your payment.js fields to what the frontend expects
// Frontend calls: GET /api/access/check
// Frontend expects: { isPremium: true/false }
router.get('/check', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id);
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        // Check if payment has expired
        let isPremiumActive = false;
        
        if (user.paymentStatus === 'active' && user.paymentExpiry) {
            if (new Date() < new Date(user.paymentExpiry)) {
                isPremiumActive = true;
            } else {
                // Auto-expire the payment
                user.paymentStatus = 'expired';
                await user.save();
                console.log(`⏰ Payment expired for ${user.username}`);
            }
        }

        // Sync with the isPremium field for backward compatibility
        if (user.isPremium !== isPremiumActive) {
            user.isPremium = isPremiumActive;
            if (!isPremiumActive) {
                user.premiumPlan = '';
                user.premiumActivatedAt = null;
            }
            await user.save();
        }

        // Calculate days left
        const daysLeft = user.paymentExpiry && isPremiumActive 
            ? Math.ceil((new Date(user.paymentExpiry) - new Date()) / (1000 * 60 * 60 * 24))
            : 0;

        // Get plan label
        const planLabels = {
            'semester': 'Semester Plan (₦2,000)',
            'full_session': 'Full Session Plan (₦3,500)',
            'monthly': 'Monthly Plan',
            'weekly': 'Weekly Plan'
        };

        res.json({
            success: true,
            isPremium: isPremiumActive,
            premiumPlan: user.paymentPlan || user.premiumPlan || 'Free',
            premiumPlanLabel: planLabels[user.paymentPlan] || user.premiumPlan || 'Free Plan',
            premiumExpiry: user.paymentExpiry || user.premiumExpiry,
            premiumActivatedAt: user.paymentDate || user.premiumActivatedAt,
            daysLeft: daysLeft,
            paymentStatus: user.paymentStatus || 'inactive',
            paymentAmount: user.paymentAmount || 0,
            paymentDate: user.paymentDate || null,
            paymentReference: user.paymentReference || '',
            paymentHistory: user.paymentHistory || [],
            isAdmin: user.isAdmin || false,
            // Also include basic user info for convenience
            username: user.username,
            fullName: user.fullName,
            email: user.email
        });
    } catch (error) {
        console.error('❌ Access check error:', error);
        res.status(500).json({ error: 'Failed to check access' });
    }
});

// ==================== GET PREMIUM STATUS (Detailed) ====================
// Frontend calls: GET /api/access/premium-status
router.get('/premium-status', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('paymentStatus paymentPlan paymentExpiry paymentAmount paymentDate paymentReference paymentHistory isPremium premiumPlan premiumExpiry premiumActivatedAt');
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        // Check if payment is still active
        const isActive = user.paymentStatus === 'active' && 
                        user.paymentExpiry && 
                        new Date() < new Date(user.paymentExpiry);

        // Auto-expire if needed
        if (!isActive && user.paymentStatus === 'active') {
            user.paymentStatus = 'expired';
            user.isPremium = false;
            await user.save();
            console.log(`⏰ Premium expired for ${req.user.username}`);
        }

        // Sync premium fields
        if (isActive && !user.isPremium) {
            user.isPremium = true;
            user.premiumPlan = user.paymentPlan;
            user.premiumExpiry = user.paymentExpiry;
            user.premiumActivatedAt = user.paymentDate;
            await user.save();
        }

        const daysLeft = user.paymentExpiry && isActive 
            ? Math.ceil((new Date(user.paymentExpiry) - new Date()) / (1000 * 60 * 60 * 24))
            : 0;

        const planLabels = {
            'semester': 'Semester Plan',
            'full_session': 'Full Session Plan',
            'monthly': 'Monthly Plan',
            'weekly': 'Weekly Plan'
        };

        res.json({
            success: true,
            isPremium: isActive,
            premium: {
                plan: user.paymentPlan || 'none',
                planLabel: planLabels[user.paymentPlan] || 'Free Trial',
                amount: user.paymentAmount || 0,
                date: user.paymentDate || null,
                expiry: user.paymentExpiry || null,
                isActive: isActive,
                isExpired: !isActive && user.paymentStatus !== 'inactive',
                daysLeft: daysLeft,
                daysTotal: user.paymentExpiry && user.paymentDate
                    ? Math.ceil((new Date(user.paymentExpiry) - new Date(user.paymentDate)) / (1000 * 60 * 60 * 24))
                    : 0,
                reference: user.paymentReference || '',
                status: user.paymentStatus || 'inactive'
            },
            paymentHistory: user.paymentHistory || []
        });
    } catch (error) {
        console.error('❌ Premium status error:', error);
        res.status(500).json({ error: 'Failed to check premium status' });
    }
});

// ==================== FORCE REFRESH PREMIUM STATUS ====================
// Frontend calls: POST /api/access/refresh
// Useful after payment verification to force sync
router.post('/refresh', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id);
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        // Sync payment fields with premium fields
        if (user.paymentStatus === 'active' && user.paymentExpiry) {
            if (new Date() < new Date(user.paymentExpiry)) {
                // Payment is valid - activate premium
                user.isPremium = true;
                user.premiumPlan = user.paymentPlan || 'semester';
                user.premiumExpiry = user.paymentExpiry;
                user.premiumActivatedAt = user.paymentDate || new Date();
                
                console.log(`🔄 Premium refreshed for ${user.username}: Active until ${user.paymentExpiry.toDateString()}`);
            } else {
                // Payment expired
                user.isPremium = false;
                user.paymentStatus = 'expired';
                user.premiumPlan = '';
                user.premiumActivatedAt = null;
                
                console.log(`🔄 Premium expired for ${user.username}`);
            }
        } else if (user.isPremium && (!user.premiumExpiry || new Date() > new Date(user.premiumExpiry))) {
            // Premium field exists but expired
            user.isPremium = false;
            user.premiumPlan = '';
            user.premiumActivatedAt = null;
            
            console.log(`🔄 Premium cleaned up for ${user.username}`);
        } else if (!user.paymentStatus || user.paymentStatus === 'inactive') {
            // No payment record
            user.isPremium = false;
            user.premiumPlan = '';
            user.premiumActivatedAt = null;
            
            console.log(`🔄 Premium reset for ${user.username} (no payment)`);
        }
        
        await user.save();

        const isActive = user.isPremium && 
                        user.premiumExpiry && 
                        new Date() < new Date(user.premiumExpiry);

        res.json({
            success: true,
            isPremium: isActive,
            premiumPlan: user.premiumPlan || 'None',
            premiumExpiry: user.premiumExpiry,
            daysLeft: user.premiumExpiry && isActive
                ? Math.ceil((new Date(user.premiumExpiry) - new Date()) / (1000 * 60 * 60 * 24))
                : 0,
            message: isActive 
                ? `Premium active until ${user.premiumExpiry.toDateString()}` 
                : 'Premium is not active'
        });
    } catch (error) {
        console.error('❌ Refresh premium error:', error);
        res.status(500).json({ error: 'Failed to refresh premium status' });
    }
});

// ==================== CHECK COURSE ACCESS ====================
// Frontend can call: GET /api/access/course/:courseCode
// Returns whether user can access a specific course
router.get('/course/:courseCode', protect, async (req, res) => {
    try {
        const { courseCode } = req.params;
        const user = await User.findById(req.user._id);
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        // List of free courses (same as frontend)
        const FREE_COURSES = [
            'CHM 102', 'MTH 102', 'GET 102', 'GST 111', 'GST 112',
            'ACC 102', 'AGR 102', 'ENG 102', 'EDU 102', 'ECO 102'
        ];

        // Check if premium is active
        const isPremiumActive = user.paymentStatus === 'active' && 
                               user.paymentExpiry && 
                               new Date() < new Date(user.paymentExpiry);

        const isFree = FREE_COURSES.includes(courseCode.toUpperCase());
        const hasAccess = isPremiumActive || isFree || user.isAdmin;

        res.json({
            success: true,
            courseCode: courseCode.toUpperCase(),
            hasAccess: hasAccess,
            isFree: isFree,
            isPremium: isPremiumActive,
            isAdmin: user.isAdmin || false,
            message: hasAccess 
                ? 'Access granted' 
                : 'Premium subscription required for this course'
        });
    } catch (error) {
        console.error('❌ Course access check error:', error);
        res.status(500).json({ error: 'Failed to check course access' });
    }
});

// ==================== GET FREE COURSES LIST ====================
// Frontend can call: GET /api/access/free-courses
router.get('/free-courses', async (req, res) => {
    const FREE_COURSES = [
        { code: 'CHM 102', name: 'General Chemistry II' },
        { code: 'MTH 102', name: 'Elementary Math II' },
        { code: 'GET 102', name: 'Engineering Drawing II' },
        { code: 'GST 111', name: 'Use of English I' },
        { code: 'GST 112', name: 'Use of English II' },
        { code: 'ACC 102', name: 'Financial Accounting' },
        { code: 'AGR 102', name: 'Crop Production' },
        { code: 'ENG 102', name: 'Advanced Literature' },
        { code: 'EDU 102', name: 'Educational Psychology' },
        { code: 'ECO 102', name: 'Microeconomics' }
    ];

    res.json({
        success: true,
        count: FREE_COURSES.length,
        courses: FREE_COURSES
    });
});

// ==================== GET PREMIUM PLANS ====================
// Frontend can call: GET /api/access/plans
router.get('/plans', async (req, res) => {
    res.json({
        success: true,
        plans: [
            {
                id: 'semester',
                name: 'Semester Plan',
                amount: 2000,
                currency: 'NGN',
                duration: '6 months',
                features: [
                    'All 72+ courses',
                    '45k+ question bank',
                    'AI Tutor access',
                    'Leaderboard ranking',
                    'Performance analytics',
                    'Study streak tracking'
                ],
                popular: true,
                badge: 'Best Value'
            },
            {
                id: 'full_session',
                name: 'Full Session Plan',
                amount: 3500,
                currency: 'NGN',
                duration: '12 months',
                features: [
                    'All Semester features',
                    'Both semesters covered',
                    'Priority support',
                    'Downloadable materials',
                    'Completion certificate',
                    'Early access to new features'
                ],
                popular: false,
                badge: 'Most Complete'
            }
        ]
    });
});

// ==================== ADMIN: MANUALLY ACTIVATE PREMIUM ====================
// Admin can call: POST /api/access/admin-activate
router.post('/admin-activate', protect, async (req, res) => {
    try {
        // Check if requesting user is admin
        if (!req.user.isAdmin) {
            return res.status(403).json({ error: 'Admin access required' });
        }

        const { userId, plan, durationDays } = req.body;

        if (!userId) {
            return res.status(400).json({ error: 'User ID is required' });
        }

        const targetUser = await User.findById(userId);
        if (!targetUser) {
            return res.status(404).json({ error: 'User not found' });
        }

        const days = durationDays || 180; // Default 6 months
        const expiryDate = new Date();
        expiryDate.setDate(expiryDate.getDate() + days);

        targetUser.isPremium = true;
        targetUser.premiumPlan = plan || 'semester';
        targetUser.premiumActivatedAt = new Date();
        targetUser.premiumExpiry = expiryDate;
        targetUser.paymentStatus = 'active';
        targetUser.paymentPlan = plan || 'semester';
        targetUser.paymentDate = new Date();
        targetUser.paymentExpiry = expiryDate;
        targetUser.paymentAmount = 0;
        targetUser.paymentReference = 'admin-activation-' + Date.now();
        
        if (!targetUser.paymentHistory) targetUser.paymentHistory = [];
        targetUser.paymentHistory.push({
            reference: targetUser.paymentReference,
            plan: plan || 'semester',
            amount: 0,
            date: new Date(),
            status: 'admin_activated'
        });

        await targetUser.save();

        // Send notification
        try {
            const Notification = require('../models/Notification');
            await Notification.create({
                user: targetUser._id,
                title: '🎉 Premium Activated!',
                message: `An admin has activated your premium access until ${expiryDate.toDateString()}. Enjoy!`,
                type: 'success'
            });
        } catch(notifErr) {
            console.log('Notification failed:', notifErr.message);
        }

        console.log(`👑 Admin ${req.user.username} activated premium for ${targetUser.username} until ${expiryDate.toDateString()}`);

        res.json({
            success: true,
            message: `Premium activated for ${targetUser.username} until ${expiryDate.toDateString()}`,
            user: {
                id: targetUser._id,
                username: targetUser.username,
                isPremium: true,
                premiumExpiry: expiryDate,
                daysLeft: days
            }
        });
    } catch (error) {
        console.error('❌ Admin activate error:', error);
        res.status(500).json({ error: 'Failed to activate premium' });
    }
});

// ==================== ADMIN: REVOKE PREMIUM ====================
router.post('/admin-revoke', protect, async (req, res) => {
    try {
        if (!req.user.isAdmin) {
            return res.status(403).json({ error: 'Admin access required' });
        }

        const { userId } = req.body;
        if (!userId) {
            return res.status(400).json({ error: 'User ID is required' });
        }

        const targetUser = await User.findById(userId);
        if (!targetUser) {
            return res.status(404).json({ error: 'User not found' });
        }

        targetUser.isPremium = false;
        targetUser.premiumPlan = '';
        targetUser.premiumActivatedAt = null;
        targetUser.premiumExpiry = null;
        targetUser.paymentStatus = 'revoked';

        await targetUser.save();

        console.log(`👑 Admin ${req.user.username} revoked premium for ${targetUser.username}`);

        res.json({
            success: true,
            message: `Premium revoked for ${targetUser.username}`
        });
    } catch (error) {
        console.error('❌ Admin revoke error:', error);
        res.status(500).json({ error: 'Failed to revoke premium' });
    }
});

module.exports = router;
