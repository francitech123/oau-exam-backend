const express = require('express');
const router = express.Router();
const User = require('../models/User');
const { protect } = require('../middleware/auth');

// ==================== PRICING CONFIG ====================
const PLANS = {
    semester: {
        name: 'Semester Plan',
        amount: 2000,
        durationMonths: 6,
        features: ['All 72+ courses', '45k+ question bank', 'AI Tutor', 'Leaderboard', 'Analytics']
    },
    full_session: {
        name: 'Full Session Plan',
        amount: 3500,
        durationMonths: 12,
        features: ['All Semester features', 'Both semesters', 'Priority support', 'Course materials', 'Certificate']
    }
};

// Free courses available to all users
const FREE_COURSES = [
    'CHM 102', 'MTH 102', 'GET 102', 'GST 111', 'GST 112',
    'ACC 102', 'AGR 102', 'ENG 102', 'EDU 102', 'ECO 102'
];

// ==================== CHECK PREMIUM ACCESS ====================
// Main endpoint called by frontend: GET /api/access/check
router.get('/check', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id);
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        // Determine premium status from all possible field combinations
        let isPremiumActive = false;
        let activePlan = '';
        let expiryDate = null;
        let activatedDate = null;

        // Check payment system fields (primary source)
        if (user.paymentStatus === 'active' && user.paymentExpiry) {
            if (new Date() < new Date(user.paymentExpiry)) {
                isPremiumActive = true;
                activePlan = user.paymentPlan || 'semester';
                expiryDate = user.paymentExpiry;
                activatedDate = user.paymentDate;
            } else {
                // Auto-expire
                user.paymentStatus = 'expired';
                await user.save();
            }
        }

        // Check user model premium fields (backup sync)
        if (!isPremiumActive && user.isPremium && user.premiumExpiry) {
            if (new Date() < new Date(user.premiumExpiry)) {
                isPremiumActive = true;
                activePlan = user.premiumPlan || 'semester';
                expiryDate = user.premiumExpiry;
                activatedDate = user.premiumActivatedAt;
            }
        }

        // Check legacy plan fields
        if (!isPremiumActive && user.plan && user.plan !== 'free' && user.planExpiresAt) {
            if (new Date() < new Date(user.planExpiresAt)) {
                isPremiumActive = true;
                activePlan = user.plan;
                expiryDate = user.planExpiresAt;
            }
        }

        // Admin override
        if (user.isAdmin) {
            isPremiumActive = true;
            if (!activePlan) activePlan = 'admin';
        }

        // Sync all premium fields to be consistent
        if (isPremiumActive && !user.isPremium) {
            user.isPremium = true;
            user.premiumPlan = activePlan;
            user.premiumExpiry = expiryDate;
            user.premiumActivatedAt = activatedDate || new Date();
            await user.save();
        } else if (!isPremiumActive && user.isPremium) {
            user.isPremium = false;
            user.premiumPlan = '';
            user.premiumActivatedAt = null;
            await user.save();
        }

        // Calculate days left
        const daysLeft = expiryDate && isPremiumActive 
            ? Math.ceil((new Date(expiryDate) - new Date()) / (1000 * 60 * 60 * 24))
            : 0;

        // Determine if expiring soon (within 7 days)
        const isExpiringSoon = isPremiumActive && daysLeft <= 7 && daysLeft > 0;

        res.json({
            success: true,
            isPremium: isPremiumActive,
            isAdmin: user.isAdmin || false,
            premiumPlan: activePlan || 'free',
            premiumPlanLabel: PLANS[activePlan]?.name || 'Free Plan',
            premiumExpiry: expiryDate,
            premiumActivatedAt: activatedDate,
            daysLeft: daysLeft,
            isExpiringSoon: isExpiringSoon,
            paymentStatus: user.paymentStatus || 'inactive',
            paymentAmount: user.paymentAmount || 0,
            paymentDate: user.paymentDate || null,
            paymentReference: user.paymentReference || '',
            paymentHistory: user.paymentHistory || [],
            // User info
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
router.get('/premium-status', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('paymentStatus paymentPlan paymentExpiry paymentAmount paymentDate paymentReference paymentHistory isPremium premiumPlan premiumExpiry premiumActivatedAt plan planExpiresAt isAdmin');

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        // Determine active status
        let isActive = false;
        let activePlan = '';
        let expiry = null;

        if (user.paymentStatus === 'active' && user.paymentExpiry && new Date() < new Date(user.paymentExpiry)) {
            isActive = true;
            activePlan = user.paymentPlan || 'semester';
            expiry = user.paymentExpiry;
        } else if (user.isPremium && user.premiumExpiry && new Date() < new Date(user.premiumExpiry)) {
            isActive = true;
            activePlan = user.premiumPlan || 'semester';
            expiry = user.premiumExpiry;
        } else if (user.plan && user.plan !== 'free' && user.planExpiresAt && new Date() < new Date(user.planExpiresAt)) {
            isActive = true;
            activePlan = user.plan;
            expiry = user.planExpiresAt;
        }

        if (user.isAdmin) isActive = true;

        // Handle expiry
        if (!isActive && user.paymentStatus === 'active') {
            user.paymentStatus = 'expired';
            user.isPremium = false;
            await user.save();
        }

        const daysLeft = expiry && isActive
            ? Math.ceil((new Date(expiry) - new Date()) / (1000 * 60 * 60 * 24))
            : 0;

        const daysTotal = expiry && user.paymentDate
            ? Math.ceil((new Date(expiry) - new Date(user.paymentDate)) / (1000 * 60 * 60 * 24))
            : 0;

        res.json({
            success: true,
            isPremium: isActive,
            premium: {
                plan: activePlan || 'none',
                planLabel: PLANS[activePlan]?.name || 'Free Plan',
                planAmount: PLANS[activePlan]?.amount || 0,
                amount: user.paymentAmount || 0,
                date: user.paymentDate || user.premiumActivatedAt || null,
                expiry: expiry,
                isActive: isActive,
                isExpired: !isActive && (user.paymentStatus === 'expired' || user.paymentStatus === 'active'),
                daysLeft: daysLeft,
                daysTotal: daysTotal,
                reference: user.paymentReference || '',
                status: user.paymentStatus || 'inactive',
                isExpiringSoon: isActive && daysLeft <= 7 && daysLeft > 0
            },
            paymentHistory: user.paymentHistory || []
        });
    } catch (error) {
        console.error('❌ Premium status error:', error);
        res.status(500).json({ error: 'Failed to check premium status' });
    }
});

// ==================== FORCE REFRESH PREMIUM STATUS ====================
router.post('/refresh', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ error: 'User not found' });

        // Sync all premium fields
        if (user.paymentStatus === 'active' && user.paymentExpiry && new Date() < new Date(user.paymentExpiry)) {
            user.isPremium = true;
            user.premiumPlan = user.paymentPlan || 'semester';
            user.premiumExpiry = user.paymentExpiry;
            user.premiumActivatedAt = user.paymentDate || new Date();
        } else if (user.isPremium && user.premiumExpiry && new Date() > new Date(user.premiumExpiry)) {
            user.isPremium = false;
            user.premiumPlan = '';
            user.premiumActivatedAt = null;
            if (user.paymentStatus === 'active') user.paymentStatus = 'expired';
        } else if (!user.paymentStatus || user.paymentStatus === 'inactive') {
            user.isPremium = false;
            user.premiumPlan = '';
            user.premiumActivatedAt = null;
        }

        await user.save();

        const isActive = user.isPremium && user.premiumExpiry && new Date() < new Date(user.premiumExpiry);

        res.json({
            success: true,
            isPremium: isActive,
            premiumPlan: user.premiumPlan || 'None',
            premiumExpiry: user.premiumExpiry,
            daysLeft: user.premiumExpiry && isActive
                ? Math.ceil((new Date(user.premiumExpiry) - new Date()) / (1000 * 60 * 60 * 24))
                : 0,
            message: isActive ? `Premium active until ${user.premiumExpiry.toDateString()}` : 'Premium is not active'
        });
    } catch (error) {
        console.error('❌ Refresh error:', error);
        res.status(500).json({ error: 'Failed to refresh' });
    }
});

// ==================== CHECK COURSE ACCESS ====================
router.get('/course/:courseCode', protect, async (req, res) => {
    try {
        const { courseCode } = req.params;
        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ error: 'User not found' });

        const isPremiumActive = (user.paymentStatus === 'active' && user.paymentExpiry && new Date() < new Date(user.paymentExpiry))
            || (user.isPremium && user.premiumExpiry && new Date() < new Date(user.premiumExpiry))
            || user.isAdmin;

        const isFree = FREE_COURSES.includes(courseCode.toUpperCase());
        const hasAccess = isPremiumActive || isFree || user.isAdmin;

        res.json({
            success: true,
            courseCode: courseCode.toUpperCase(),
            hasAccess: hasAccess,
            isFree: isFree,
            isPremium: isPremiumActive,
            isAdmin: user.isAdmin || false,
            message: hasAccess ? '✅ Access granted' : '🔒 Premium subscription required'
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to check course access' });
    }
});

// ==================== GET FREE COURSES ====================
router.get('/free-courses', async (req, res) => {
    res.json({
        success: true,
        count: FREE_COURSES.length,
        courses: FREE_COURSES.map(code => ({
            code,
            name: getCourseName(code)
        }))
    });
});

// ==================== GET PLANS ====================
router.get('/plans', async (req, res) => {
    res.json({
        success: true,
        plans: [
            {
                id: 'semester',
                name: 'Semester Plan',
                amount: 2000,
                currency: 'NGN',
                duration: '6 months (1 Semester)',
                durationMonths: 6,
                features: PLANS.semester.features,
                popular: true,
                badge: 'Best Value',
                description: 'Perfect for one semester. Covers all courses for either First or Second semester.'
            },
            {
                id: 'full_session',
                name: 'Full Session Plan',
                amount: 3500,
                currency: 'NGN',
                duration: '12 months (Full Session)',
                durationMonths: 12,
                features: PLANS.full_session.features,
                popular: false,
                badge: 'Most Complete',
                description: 'Covers both First AND Second semesters. Best deal for the entire academic year!'
            }
        ]
    });
});

// ==================== ADMIN: MANUALLY ACTIVATE PREMIUM ====================
router.post('/admin-activate', protect, async (req, res) => {
    try {
        if (!req.user.isAdmin) return res.status(403).json({ error: 'Admin access required' });

        const { userId, plan, durationMonths } = req.body;
        if (!userId) return res.status(400).json({ error: 'User ID required' });

        const targetUser = await User.findById(userId);
        if (!targetUser) return res.status(404).json({ error: 'User not found' });

        const months = durationMonths || PLANS[plan]?.durationMonths || 6;
        const expiryDate = new Date();
        expiryDate.setMonth(expiryDate.getMonth() + months);

        targetUser.isPremium = true;
        targetUser.premiumPlan = plan || 'semester';
        targetUser.premiumActivatedAt = new Date();
        targetUser.premiumExpiry = expiryDate;
        targetUser.paymentStatus = 'active';
        targetUser.paymentPlan = plan || 'semester';
        targetUser.paymentDate = new Date();
        targetUser.paymentExpiry = expiryDate;
        targetUser.paymentAmount = 0;
        targetUser.paymentReference = 'admin-' + Date.now();

        if (!targetUser.paymentHistory) targetUser.paymentHistory = [];
        targetUser.paymentHistory.push({
            reference: targetUser.paymentReference,
            plan: plan || 'semester',
            amount: 0,
            date: new Date(),
            status: 'admin_activated'
        });

        await targetUser.save();

        try {
            const Notification = require('../models/Notification');
            await Notification.create({
                user: targetUser._id,
                title: '🎉 Premium Activated!',
                message: `Admin activated your ${PLANS[plan]?.name || 'premium'} plan until ${expiryDate.toDateString()}.`,
                type: 'success'
            });
        } catch(e) {}

        res.json({
            success: true,
            message: `Premium activated for ${targetUser.username} until ${expiryDate.toDateString()}`,
            plan: PLANS[plan]?.name,
            expiry: expiryDate
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to activate premium' });
    }
});

// ==================== ADMIN: REVOKE PREMIUM ====================
router.post('/admin-revoke', protect, async (req, res) => {
    try {
        if (!req.user.isAdmin) return res.status(403).json({ error: 'Admin access required' });

        const { userId } = req.body;
        const targetUser = await User.findById(userId);
        if (!targetUser) return res.status(404).json({ error: 'User not found' });

        targetUser.isPremium = false;
        targetUser.premiumPlan = '';
        targetUser.premiumActivatedAt = null;
        targetUser.premiumExpiry = null;
        targetUser.paymentStatus = 'revoked';

        await targetUser.save();

        res.json({ success: true, message: `Premium revoked for ${targetUser.username}` });
    } catch (error) {
        res.status(500).json({ error: 'Failed to revoke premium' });
    }
});

// Helper: Get course name from code
function getCourseName(code) {
    const names = {
        'CHM 102': 'General Chemistry II', 'MTH 102': 'Elementary Math II',
        'GET 102': 'Engineering Drawing II', 'GST 111': 'Use of English I',
        'GST 112': 'Use of English II', 'ACC 102': 'Financial Accounting',
        'AGR 102': 'Crop Production', 'ENG 102': 'Advanced Literature',
        'EDU 102': 'Educational Psychology', 'ECO 102': 'Microeconomics'
    };
    return names[code] || 'Course';
}

module.exports = router;
