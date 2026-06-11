const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Course = require('../models/Course');
const { protect } = require('../middleware/auth');

// ==================== CHECK USER ACCESS LEVEL ====================
router.get('/check', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('isPremium premiumExpiry premiumPlan paymentStatus paymentPlan paymentExpiry faculty');
        
        console.log('🔍 Access check for:', user.username || user.fullName);
        console.log('  - isPremium:', user.isPremium);
        console.log('  - premiumExpiry:', user.premiumExpiry);
        console.log('  - paymentStatus:', user.paymentStatus);
        
        // Check premium from BOTH possible fields (isPremium OR paymentStatus)
        const hasPremiumAccess = (
            (user.isPremium && user.premiumExpiry && new Date() < new Date(user.premiumExpiry)) ||
            (user.paymentStatus === 'active' && user.paymentExpiry && new Date() < new Date(user.paymentExpiry))
        );
        
        const premiumExpiryDate = user.premiumExpiry || user.paymentExpiry;
        
        console.log('  - hasPremiumAccess:', hasPremiumAccess);
        
        // Get free courses for this user's faculty
        const freeCourses = !hasPremiumAccess ? await getFreeCoursesForFaculty(user.faculty) : [];
        
        res.json({
            success: true,
            isPremium: hasPremiumAccess,
            plan: user.premiumPlan || user.paymentPlan || 'free',
            expiry: premiumExpiryDate,
            daysLeft: premiumExpiryDate ? 
                Math.ceil((new Date(premiumExpiryDate) - new Date()) / (1000 * 60 * 60 * 24)) : 0,
            access: {
                examMode: hasPremiumAccess,
                testMode: true,
                aiAssistant: hasPremiumAccess,
                leaderboard: true,
                allCourses: hasPremiumAccess,
                freeCourses: !hasPremiumAccess ? freeCourses : []
            },
            freeCourses: !hasPremiumAccess ? freeCourses : null
        });
    } catch (error) {
        console.error('❌ Access check error:', error);
        res.status(500).json({ error: error.message });
    }
});

// ==================== GET FREE COURSES FOR A FACULTY ====================
async function getFreeCoursesForFaculty(faculty) {
    if (!faculty) return [];
    
    try {
        // Define the 10 fixed free courses (same as frontend)
        const FREE_COURSE_CODES = [
            'CHM 102', 'MTH 102', 'GET 102', 'GST 111', 'GST 112',
            'ACC 102', 'AGR 102', 'ENG 102', 'EDU 102', 'ECO 102'
        ];
        
        const allFreeCourses = await Course.find({
            code: { $in: FREE_COURSE_CODES },
            isActive: true
        });
        
        // Also get courses specifically for this user's faculty
        const facultyCourses = await Course.find({
            faculties: faculty,
            level: '100',
            isActive: true,
            code: { $in: FREE_COURSE_CODES }
        });
        
        // Combine and deduplicate
        const combined = [...allFreeCourses, ...facultyCourses];
        const unique = [];
        const seen = new Set();
        for (const c of combined) {
            if (!seen.has(c.code)) {
                seen.add(c.code);
                unique.push({
                    code: c.code,
                    name: c.name,
                    semester: c.semester,
                    testSettings: c.testSettings,
                    examSettings: c.examSettings,
                    theme: c.theme || {}
                });
            }
        }
        
        return unique.slice(0, 5); // Return max 5 free courses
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
            .select('isPremium premiumExpiry paymentStatus paymentExpiry faculty');
        
        const hasPremiumAccess = (
            (user.isPremium && user.premiumExpiry && new Date() < new Date(user.premiumExpiry)) ||
            (user.paymentStatus === 'active' && user.paymentExpiry && new Date() < new Date(user.paymentExpiry))
        );
        
        if (hasPremiumAccess) {
            return res.json({ success: true, canAccess: true, isPremium: true });
        }
        
        // Check if it's one of the 10 free courses
        const FREE_COURSE_CODES = [
            'CHM 102', 'MTH 102', 'GET 102', 'GST 111', 'GST 112',
            'ACC 102', 'AGR 102', 'ENG 102', 'EDU 102', 'ECO 102'
        ];
        
        const canAccess = FREE_COURSE_CODES.includes(courseCode.toUpperCase());
        
        res.json({ 
            success: true, 
            canAccess, 
            isPremium: false,
            message: canAccess ? 'Course available in free plan' : 'This course requires premium access'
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
            expiry.setMonth(expiry.getMonth() + 4);
        }
        
        // Set BOTH premium fields for compatibility
        const user = await User.findByIdAndUpdate(
            req.user._id,
            {
                isPremium: true,
                premiumExpiry: expiry,
                premiumPlan: plan || 'semester',
                premiumActivatedAt: new Date(),
                paymentStatus: 'active',
                paymentExpiry: expiry,
                paymentPlan: plan || 'semester'
            },
            { new: true }
        ).select('isPremium premiumExpiry premiumPlan paymentStatus paymentExpiry');
        
        res.json({
            success: true,
            isPremium: true,
            premiumExpiry: user.premiumExpiry,
            premiumPlan: user.premiumPlan || user.paymentPlan,
            message: '✅ Premium activated successfully!'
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
            .select('isPremium premiumExpiry paymentStatus paymentExpiry');
        
        const hasPremiumAccess = (
            (user.isPremium && user.premiumExpiry && new Date() < new Date(user.premiumExpiry)) ||
            (user.paymentStatus === 'active' && user.paymentExpiry && new Date() < new Date(user.paymentExpiry))
        );
        
        res.json({
            success: true,
            aiAllowed: hasPremiumAccess,
            message: hasPremiumAccess ? 'AI Assistant available' : 'AI Assistant requires premium'
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
