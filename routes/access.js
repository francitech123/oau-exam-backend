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
        
        // Use the isPremiumActive() method from the model if it exists,
        // otherwise check manually
        const isPremium = user.isPremium && 
                         user.premiumExpiry && 
                         new Date() < new Date(user.premiumExpiry);
        
        console.log('🔍 Access check:', user.fullName, '| Premium:', isPremium);
        
        // Get free courses for this user
        const freeCourses = !isPremium ? await getFreeCoursesForFaculty(user.faculty) : [];
        
        res.json({
            success: true,
            isPremium,
            plan: user.premiumPlan || 'free',
            expiry: user.premiumExpiry,
            daysLeft: user.premiumExpiry ? 
                Math.ceil((new Date(user.premiumExpiry) - new Date()) / (1000 * 60 * 60 * 24)) : 0,
            access: {
                examMode: true,           // Exam mode available to all
                testMode: true,           // Test mode available to all
                aiAssistant: isPremium,   // AI only for premium
                leaderboard: true,        // Available to all
                allCourses: isPremium,    // All courses for premium
                freeCourses: !isPremium ? freeCourses : []
            },
            freeCourses: !isPremium ? freeCourses : null
        });
    } catch (error) {
        console.error('❌ Access check error:', error);
        res.status(500).json({ error: error.message });
    }
});

// ==================== GET FREE COURSES FOR A FACULTY ====================
async function getFreeCoursesForFaculty(faculty) {
    // Fixed 10 free courses
    const FREE_COURSE_CODES = [
        'CHM 102', 'MTH 102', 'GET 102', 'GST 111', 'GST 112',
        'ACC 102', 'AGR 102', 'ENG 102', 'EDU 102', 'ECO 102'
    ];
    
    try {
        const courses = await Course.find({
            code: { $in: FREE_COURSE_CODES },
            isActive: true
        });
        
        return courses.map(c => ({
            code: c.code,
            name: c.name,
            semester: c.semester,
            faculty: c.faculty,
            testSettings: c.testSettings,
            examSettings: c.examSettings,
            theme: c.theme || {}
        }));
    } catch(e) {
        console.error('Free courses error:', e);
        return [];
    }
}

// ==================== VERIFY COURSE ACCESS ====================
router.get('/can-access/:courseCode', protect, async (req, res) => {
    try {
        const { courseCode } = req.params;
        const user = await User.findById(req.user._id)
            .select('isPremium premiumExpiry faculty');
        
        const isPremium = user.isPremium && 
                         user.premiumExpiry && 
                         new Date() < new Date(user.premiumExpiry);
        
        // Premium users can access all
        if (isPremium) {
            return res.json({ success: true, canAccess: true, isPremium: true });
        }
        
        // Free users: check if course is in the 10 free courses
        const FREE_COURSE_CODES = [
            'CHM 102', 'MTH 102', 'GET 102', 'GST 111', 'GST 112',
            'ACC 102', 'AGR 102', 'ENG 102', 'EDU 102', 'ECO 102'
        ];
        
        const canAccess = FREE_COURSE_CODES.includes(courseCode.toUpperCase());
        
        res.json({ 
            success: true, 
            canAccess, 
            isPremium: false,
            message: canAccess ? '✅ Free course' : '🔒 Premium required'
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== GET USER'S FREE COURSES ====================
router.get('/free-courses', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select('faculty');
        const freeCourses = await getFreeCoursesForFaculty(user.faculty);
        
        res.json({
            success: true,
            faculty: user.faculty,
            courses: freeCourses,
            count: freeCourses.length
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== ACTIVATE PREMIUM ====================
router.post('/activate', protect, async (req, res) => {
    try {
        const { plan, duration } = req.body;
        
        const expiry = new Date();
        if (duration === 'semester') {
            expiry.setMonth(expiry.getMonth() + 4);
        } else if (duration === 'year') {
            expiry.setFullYear(expiry.getFullYear() + 1);
        } else {
            expiry.setMonth(expiry.getMonth() + 4); // Default semester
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
        ).select('isPremium premiumExpiry premiumPlan premiumActivatedAt');
        
        console.log('✅ Premium activated for:', req.user.username || req.user.fullName);
        
        res.json({
            success: true,
            isPremium: true,
            premiumExpiry: user.premiumExpiry,
            premiumPlan: user.premiumPlan,
            message: '✅ Premium activated successfully!'
        });
    } catch (error) {
        console.error('❌ Activation error:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// ==================== CHECK AI ACCESS ====================
router.get('/ai-access', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('isPremium premiumExpiry');
        
        const isPremium = user.isPremium && 
                         user.premiumExpiry && 
                         new Date() < new Date(user.premiumExpiry);
        
        res.json({
            success: true,
            aiAllowed: isPremium,
            message: isPremium ? 'AI Assistant available' : 'AI requires premium'
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
