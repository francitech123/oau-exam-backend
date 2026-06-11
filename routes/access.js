const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Course = require('../models/Course');
const { protect } = require('../middleware/auth');

// ==================== CHECK USER ACCESS LEVEL ====================
router.get('/check', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('isPremium premiumExpiry premiumPlan premiumActivatedAt faculty fullName');
        
        // Check premium status - simple boolean check
        const isPremium = user.isPremium === true && 
                         user.premiumExpiry && 
                         new Date(user.premiumExpiry) > new Date();
        
        // Get free courses (same 10 as frontend)
        const freeCourses = !isPremium ? FREE_COURSES_LIST : [];
        
        // Return EXACTLY what the frontend expects
        res.json({
            success: true,
            isPremium: isPremium,
            plan: user.premiumPlan || 'free',
            expiry: user.premiumExpiry || null,
            daysLeft: user.premiumExpiry ? 
                Math.max(0, Math.ceil((new Date(user.premiumExpiry) - new Date()) / (1000 * 60 * 60 * 24))) : 0,
            access: {
                examMode: true,
                testMode: true,
                aiAssistant: isPremium,
                leaderboard: true,
                allCourses: isPremium,
                freeCourses: !isPremium ? freeCourses : []
            },
            freeCourses: !isPremium ? freeCourses : null
        });
    } catch (error) {
        console.error('Access check error:', error);
        // Return default free access on error
        res.json({
            success: true,
            isPremium: false,
            plan: 'free',
            expiry: null,
            daysLeft: 0,
            access: {
                examMode: true,
                testMode: true,
                aiAssistant: false,
                leaderboard: true,
                allCourses: false,
                freeCourses: FREE_COURSES_LIST
            },
            freeCourses: FREE_COURSES_LIST
        });
    }
});

// ==================== THE 10 FREE COURSES (Matches Frontend) ====================
const FREE_COURSES_LIST = [
    { code: 'CHM 102', name: 'General Chemistry II', semester: 'second' },
    { code: 'MTH 102', name: 'Elementary Math II', semester: 'second' },
    { code: 'GET 102', name: 'Engineering Drawing II', semester: 'second' },
    { code: 'GST 111', name: 'Use of English I', semester: 'first' },
    { code: 'GST 112', name: 'Use of English II', semester: 'second' },
    { code: 'ACC 102', name: 'Financial Accounting', semester: 'second' },
    { code: 'AGR 102', name: 'Crop Production', semester: 'second' },
    { code: 'ENG 102', name: 'Advanced Literature', semester: 'second' },
    { code: 'EDU 102', name: 'Educational Psychology', semester: 'second' },
    { code: 'ECO 102', name: 'Microeconomics', semester: 'second' }
];

// ==================== VERIFY SINGLE COURSE ACCESS ====================
router.get('/can-access/:courseCode', protect, async (req, res) => {
    try {
        const { courseCode } = req.params;
        const user = await User.findById(req.user._id)
            .select('isPremium premiumExpiry faculty');
        
        const isPremium = user.isPremium === true && 
                         user.premiumExpiry && 
                         new Date(user.premiumExpiry) > new Date();
        
        // Premium users can access everything
        if (isPremium) {
            return res.json({ 
                success: true, 
                canAccess: true, 
                isPremium: true,
                message: 'Premium access granted'
            });
        }
        
        // Check if it's one of the 10 free courses
        const freeCourseCodes = FREE_COURSES_LIST.map(c => c.code);
        const canAccess = freeCourseCodes.includes(courseCode.toUpperCase());
        
        res.json({ 
            success: true, 
            canAccess: canAccess, 
            isPremium: false,
            message: canAccess ? 'Free course - access granted' : 'Premium required for this course'
        });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// ==================== GET FREE COURSES LIST ====================
router.get('/free-courses', protect, async (req, res) => {
    try {
        res.json({
            success: true,
            courses: FREE_COURSES_LIST,
            count: FREE_COURSES_LIST.length
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== ACTIVATE PREMIUM (For Payment Callback) ====================
router.post('/activate', protect, async (req, res) => {
    try {
        const { plan, duration, reference } = req.body;
        
        const expiry = new Date();
        if (duration === 'semester') {
            expiry.setMonth(expiry.getMonth() + 4);
        } else if (duration === 'year') {
            expiry.setFullYear(expiry.getFullYear() + 1);
        } else {
            expiry.setMonth(expiry.getMonth() + 4); // Default: 1 semester
        }
        
        const user = await User.findByIdAndUpdate(
            req.user._id,
            {
                isPremium: true,
                premiumExpiry: expiry,
                premiumPlan: plan || 'semester',
                premiumActivatedAt: new Date()
            },
            { new: true }
        ).select('isPremium premiumExpiry premiumPlan fullName');
        
        console.log(`✅ Premium activated: ${user.fullName} | Plan: ${plan} | Expiry: ${expiry.toISOString()}`);
        
        res.json({
            success: true,
            isPremium: true,
            message: 'Premium activated successfully!',
            premiumExpiry: user.premiumExpiry,
            premiumPlan: user.premiumPlan,
            daysLeft: Math.ceil((new Date(user.premiumExpiry) - new Date()) / (1000 * 60 * 60 * 24))
        });
    } catch (error) {
        console.error('Activation error:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// ==================== CHECK AI ACCESS ====================
router.get('/ai-access', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('isPremium premiumExpiry');
        
        const isPremium = user.isPremium === true && 
                         user.premiumExpiry && 
                         new Date(user.premiumExpiry) > new Date();
        
        res.json({
            success: true,
            aiAllowed: isPremium,
            message: isPremium ? 'AI Assistant available' : 'AI Assistant requires premium'
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
