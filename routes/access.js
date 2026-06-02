const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Course = require('../models/Course');
const { protect } = require('../middleware/auth');

// ==================== CHECK USER ACCESS LEVEL ====================
router.get('/check', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('paymentStatus paymentPlan paymentExpiry faculty');
        
        const isPremium = user.paymentStatus === 'active' && 
                         user.paymentExpiry && 
                         new Date() < new Date(user.paymentExpiry);
        
        // Get free courses for this user's faculty
        const freeCourses = await getFreeCoursesForFaculty(user.faculty);
        
        res.json({
            success: true,
            isPremium,
            plan: user.paymentPlan || 'free',
            expiry: user.paymentExpiry,
            daysLeft: user.paymentExpiry ? 
                Math.ceil((new Date(user.paymentExpiry) - new Date()) / (1000 * 60 * 60 * 24)) : 0,
            access: {
                examMode: isPremium,        // Only premium users
                testMode: true,             // Available to all (limited courses for free)
                aiAssistant: isPremium,     // Only premium users
                leaderboard: true,          // Available to all
                allCourses: isPremium,      // Only premium users see all courses
                freeCourses: !isPremium ? freeCourses : [] // Free users see only these
            },
            freeCourses: !isPremium ? freeCourses : null
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== GET FREE COURSES FOR A FACULTY ====================
async function getFreeCoursesForFaculty(faculty) {
    if (!faculty) return [];
    
    try {
        // Get all courses for this faculty
        const allCourses = await Course.find({ 
            faculties: faculty, 
            level: '100',
            isActive: true 
        });
        
        if (allCourses.length <= 2) {
            return allCourses.map(c => ({
                code: c.code,
                name: c.name,
                semester: c.semester,
                testSettings: c.testSettings,
                examSettings: c.examSettings,
                theme: c.theme || {}
            }));
        }
        
        // Randomly select 2 courses
        const shuffled = allCourses.sort(() => Math.random() - 0.5);
        return shuffled.slice(0, 2).map(c => ({
            code: c.code,
            name: c.name,
            semester: c.semester,
            testSettings: c.testSettings,
            examSettings: c.examSettings,
            theme: c.theme || {}
        }));
    } catch(e) {
        return [];
    }
}

// ==================== VERIFY COURSE ACCESS ====================
router.get('/can-access/:courseCode', protect, async (req, res) => {
    try {
        const { courseCode } = req.params;
        const user = await User.findById(req.user._id)
            .select('paymentStatus paymentPlan paymentExpiry faculty');
        
        const isPremium = user.paymentStatus === 'active' && 
                         user.paymentExpiry && 
                         new Date() < new Date(user.paymentExpiry);
        
        // Premium users can access all courses
        if (isPremium) {
            return res.json({ success: true, canAccess: true, isPremium: true });
        }
        
        // Free users: check if this course is in their 2 free courses
        const freeCourses = await getFreeCoursesForFaculty(user.faculty);
        const canAccess = freeCourses.some(c => c.code === courseCode.toUpperCase());
        
        res.json({ 
            success: true, 
            canAccess, 
            isPremium: false,
            message: canAccess ? 'Course available in free plan' : 'This course requires a premium plan'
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

// ==================== CHECK AI ACCESS ====================
router.get('/ai-access', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('paymentStatus paymentExpiry');
        
        const isPremium = user.paymentStatus === 'active' && 
                         user.paymentExpiry && 
                         new Date() < new Date(user.paymentExpiry);
        
        res.json({
            success: true,
            aiAllowed: isPremium,
            message: isPremium ? 'AI Assistant available' : 'AI Assistant requires a premium plan'
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
