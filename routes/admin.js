const express = require('express');
const router = express.Router();
const Question = require('../models/Question');
const Course = require('../models/Course');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

// All routes require authentication
router.use(protect);

// ==================== STATS ====================
router.get('/stats', async (req, res) => {
    try {
        const totalUsers = await User.countDocuments();
        const totalQuestions = await Question.countDocuments();
        const totalCourses = await Course.countDocuments();
        const totalNotifications = await Notification.countDocuments();

        res.json({
            success: true,
            totalUsers,
            totalQuestions,
            totalCourses,
            totalNotifications
        });
    } catch (error) {
        console.error('Stats error:', error);
        res.status(500).json({ error: 'Failed to fetch stats' });
    }
});

// ==================== QUESTIONS ====================

// Get questions for a course
router.get('/questions/:courseCode/:mode', async (req, res) => {
    try {
        const { courseCode, mode } = req.params;
        const questions = await Question.find({ courseCode, mode })
            .populate('createdBy', 'fullName username')
            .sort({ createdAt: -1 });
        res.json({ success: true, questions });
    } catch (error) {
        console.error('Get questions error:', error);
        res.status(500).json({ error: 'Failed to fetch questions' });
    }
});

// Add single question
router.post('/questions', async (req, res) => {
    try {
        const { courseCode, mode, text, options, correctOption, hint, explanation, difficulty } = req.body;

        if (!courseCode || !mode || !text || !options || correctOption === undefined) {
            return res.status(400).json({ error: 'Missing required fields: courseCode, mode, text, options, correctOption' });
        }

        if (!Array.isArray(options) || options.length !== 4) {
            return res.status(400).json({ error: 'Options must be an array of 4' });
        }

        const question = await Question.create({
            courseCode: courseCode.trim(),
            mode,
            text: text.trim(),
            options: options.map(o => o.trim()),
            correctOption,
            hint: hint || '',
            explanation: explanation || '',
            difficulty: difficulty || 'medium',
            createdBy: req.user._id,
            isApproved: true,
            isActive: true
        });

        console.log(`✅ Question added to ${courseCode}: ${text.substring(0, 50)}...`);

        // Notify users about new question
        try {
            await Notification.create({
                isGlobal: true,
                title: '📚 New Question Added',
                message: `A new ${mode} question has been added to ${courseCode}. Check it out!`,
                type: 'update'
            });
        } catch (notifErr) {
            console.log('Notification skipped:', notifErr.message);
        }

        res.status(201).json({ success: true, question });
    } catch (error) {
        console.error('Add question error:', error);
        res.status(500).json({ error: 'Failed to add question: ' + error.message });
    }
});

// Bulk add questions
router.post('/questions/bulk', async (req, res) => {
    try {
        const { questions } = req.body;

        if (!Array.isArray(questions)) {
            return res.status(400).json({ error: 'Questions must be an array' });
        }

        let added = 0;
        let failed = 0;
        const errors = [];

        for (let i = 0; i < questions.length; i++) {
            const q = questions[i];
            try {
                if (!q.courseCode || !q.text || !q.options || q.correctOption === undefined) {
                    failed++;
                    errors.push(`Question ${i + 1}: Missing required fields`);
                    continue;
                }

                await Question.create({
                    courseCode: q.courseCode.trim(),
                    mode: q.mode || 'exam',
                    text: q.text.trim(),
                    options: Array.isArray(q.options) ? q.options.map(o => o.trim()) : q.options,
                    correctOption: q.correctOption,
                    hint: q.hint || '',
                    explanation: q.explanation || '',
                    difficulty: q.difficulty || 'medium',
                    createdBy: req.user._id,
                    isApproved: true,
                    isActive: true
                });
                added++;
            } catch (e) {
                failed++;
                errors.push(`Question ${i + 1}: ${e.message}`);
            }
        }

        console.log(`📝 Bulk add: ${added} added, ${failed} failed`);

        res.status(201).json({
            success: true,
            added,
            failed,
            total: questions.length,
            errors: errors.length > 0 ? errors : undefined
        });
    } catch (error) {
        console.error('Bulk add error:', error);
        res.status(500).json({ error: 'Failed to process bulk questions' });
    }
});

// Delete question
router.delete('/questions/:id', async (req, res) => {
    try {
        const question = await Question.findByIdAndDelete(req.params.id);
        if (!question) {
            return res.status(404).json({ error: 'Question not found' });
        }
        console.log(`🗑️ Question deleted from ${question.courseCode}`);
        res.json({ success: true, message: 'Question deleted successfully' });
    } catch (error) {
        console.error('Delete question error:', error);
        res.status(500).json({ error: 'Failed to delete question' });
    }
});

// Delete all questions for a course
router.delete('/questions/course/:courseCode', async (req, res) => {
    try {
        const result = await Question.deleteMany({ courseCode: req.params.courseCode });
        console.log(`🗑️ Deleted ${result.deletedCount} questions from ${req.params.courseCode}`);
        res.json({ success: true, deletedCount: result.deletedCount });
    } catch (error) {
        console.error('Delete course questions error:', error);
        res.status(500).json({ error: 'Failed to delete questions' });
    }
});

// ==================== COURSES ====================

// Get all courses
router.get('/courses', async (req, res) => {
    try {
        const courses = await Course.find().sort({ faculty: 1, code: 1 });
        res.json({ success: true, courses });
    } catch (error) {
        console.error('Get courses error:', error);
        res.status(500).json({ error: 'Failed to fetch courses' });
    }
});

// Add single course
router.post('/courses', async (req, res) => {
    try {
        const { code, name, faculty, semester, level } = req.body;

        if (!code || !name || !faculty) {
            return res.status(400).json({ error: 'Code, name, and faculty are required' });
        }

        const course = await Course.findOneAndUpdate(
            { code: code.trim() },
            {
                code: code.trim(),
                name: name.trim(),
                faculty: faculty.trim(),
                semester: semester || 'first',
                level: level || '100',
                isActive: true
            },
            { upsert: true, new: true }
        );

        console.log(`✅ Course saved: ${code}`);
        res.status(201).json({ success: true, course });
    } catch (error) {
        console.error('Add course error:', error);
        res.status(500).json({ error: 'Failed to add course' });
    }
});

// Delete course
router.delete('/courses/:code', async (req, res) => {
    try {
        const course = await Course.findOneAndDelete({ code: req.params.code });
        if (!course) {
            return res.status(404).json({ error: 'Course not found' });
        }

        // Also delete questions for this course
        await Question.deleteMany({ courseCode: req.params.code });

        console.log(`🗑️ Course deleted: ${req.params.code}`);
        res.json({ success: true, message: 'Course and its questions deleted' });
    } catch (error) {
        console.error('Delete course error:', error);
        res.status(500).json({ error: 'Failed to delete course' });
    }
});

// Seed all 72 courses
router.post('/seed-courses', async (req, res) => {
    try {
        const allCourses = [
            // Agriculture
            { code: 'AGR 101', name: 'Intro to Agriculture', faculty: 'Agriculture', semester: 'first', level: '100' },
            { code: 'AGR 102', name: 'Crop Production', faculty: 'Agriculture', semester: 'second', level: '100' },
            { code: 'AGR 103', name: 'Soil Science', faculty: 'Agriculture', semester: 'first', level: '100' },
            { code: 'AGR 104', name: 'Animal Husbandry', faculty: 'Agriculture', semester: 'second', level: '100' },
            // Arts
            { code: 'ENG 101', name: 'Intro to Literature', faculty: 'Arts', semester: 'first', level: '100' },
            { code: 'ENG 102', name: 'Advanced Literature', faculty: 'Arts', semester: 'second', level: '100' },
            { code: 'PHL 101', name: 'Intro to Philosophy', faculty: 'Arts', semester: 'first', level: '100' },
            { code: 'PHL 102', name: 'Logic & Critical Thinking', faculty: 'Arts', semester: 'second', level: '100' },
            { code: 'HIS 101', name: 'History of Nigeria', faculty: 'Arts', semester: 'first', level: '100' },
            { code: 'HIS 102', name: 'World History', faculty: 'Arts', semester: 'second', level: '100' },
            // Law
            { code: 'JIL 101', name: 'Legal Methods', faculty: 'Law', semester: 'first', level: '100' },
            { code: 'JIL 102', name: 'Constitutional Law', faculty: 'Law', semester: 'second', level: '100' },
            { code: 'PIL 101', name: 'Public Intl Law', faculty: 'Law', semester: 'first', level: '100' },
            { code: 'PIL 102', name: 'Private Intl Law', faculty: 'Law', semester: 'second', level: '100' },
            // Science
            { code: 'BIO 101', name: 'General Biology I', faculty: 'Science', semester: 'first', level: '100' },
            { code: 'BIO 102', name: 'General Biology II', faculty: 'Science', semester: 'second', level: '100' },
            { code: 'CHM 101', name: 'General Chemistry I', faculty: 'Science', semester: 'first', level: '100' },
            { code: 'CHM 102', name: 'General Chemistry II', faculty: 'Science', semester: 'second', level: '100' },
            { code: 'MTH 101', name: 'Elementary Math I', faculty: 'Science', semester: 'first', level: '100' },
            { code: 'MTH 102', name: 'Elementary Math II', faculty: 'Science', semester: 'second', level: '100' },
            { code: 'PHY 101', name: 'General Physics I', faculty: 'Science', semester: 'first', level: '100' },
            { code: 'PHY 102', name: 'General Physics II', faculty: 'Science', semester: 'second', level: '100' },
            { code: 'PHY 103', name: 'Physics for Life Sci I', faculty: 'Science', semester: 'first', level: '100' },
            { code: 'PHY 104', name: 'Physics for Life Sci II', faculty: 'Science', semester: 'second', level: '100' },
            // Social Sciences
            { code: 'ECO 101', name: 'Principles of Economics', faculty: 'Social Sciences', semester: 'first', level: '100' },
            { code: 'ECO 102', name: 'Microeconomics', faculty: 'Social Sciences', semester: 'second', level: '100' },
            { code: 'POL 101', name: 'Intro to Politics', faculty: 'Social Sciences', semester: 'first', level: '100' },
            { code: 'POL 102', name: 'Nigerian Government', faculty: 'Social Sciences', semester: 'second', level: '100' },
            { code: 'SOC 101', name: 'Intro to Sociology', faculty: 'Social Sciences', semester: 'first', level: '100' },
            { code: 'SOC 102', name: 'Social Institutions', faculty: 'Social Sciences', semester: 'second', level: '100' },
            { code: 'PSY 101', name: 'Intro to Psychology', faculty: 'Social Sciences', semester: 'first', level: '100' },
            { code: 'PSY 102', name: 'Developmental Psych', faculty: 'Social Sciences', semester: 'second', level: '100' },
            // Education
            { code: 'EDU 101', name: 'Foundations of Education', faculty: 'Education', semester: 'first', level: '100' },
            { code: 'EDU 102', name: 'Educational Psychology', faculty: 'Education', semester: 'second', level: '100' },
            { code: 'EDC 101', name: 'Curriculum Studies', faculty: 'Education', semester: 'first', level: '100' },
            { code: 'EDC 102', name: 'Instructional Methods', faculty: 'Education', semester: 'second', level: '100' },
            { code: 'EDP 101', name: 'Educational Planning', faculty: 'Education', semester: 'first', level: '100' },
            { code: 'EDP 102', name: 'Educational Admin', faculty: 'Education', semester: 'second', level: '100' },
            // Pharmacy
            { code: 'PCY 101', name: 'Intro to Pharmacy', faculty: 'Pharmacy', semester: 'first', level: '100' },
            { code: 'PCY 102', name: 'Pharmacy Practice', faculty: 'Pharmacy', semester: 'second', level: '100' },
            // Technology
            { code: 'GET 101', name: 'Engineering Drawing I', faculty: 'Technology', semester: 'first', level: '100' },
            { code: 'GET 102', name: 'Engineering Drawing II', faculty: 'Technology', semester: 'second', level: '100' },
            // Administration
            { code: 'BUS 101', name: 'Intro to Business', faculty: 'Administration', semester: 'first', level: '100' },
            { code: 'BUS 102', name: 'Business Environment', faculty: 'Administration', semester: 'second', level: '100' },
            { code: 'ACC 101', name: 'Principles of Accounting', faculty: 'Administration', semester: 'first', level: '100' },
            { code: 'ACC 102', name: 'Financial Accounting', faculty: 'Administration', semester: 'second', level: '100' },
            // Environmental Design
            { code: 'ARC 101', name: 'Architectural Design', faculty: 'Environmental Design and Management', semester: 'first', level: '100' },
            { code: 'ARC 102', name: 'Building Technology', faculty: 'Environmental Design and Management', semester: 'second', level: '100' },
            { code: 'URP 101', name: 'Urban Planning', faculty: 'Environmental Design and Management', semester: 'first', level: '100' },
            { code: 'URP 102', name: 'Regional Planning', faculty: 'Environmental Design and Management', semester: 'second', level: '100' },
            { code: 'QSV 101', name: 'Quantity Surveying', faculty: 'Environmental Design and Management', semester: 'first', level: '100' },
            { code: 'QSV 102', name: 'Construction Technology', faculty: 'Environmental Design and Management', semester: 'second', level: '100' },
            // Basic Medical Sciences
            { code: 'ANA 101', name: 'Human Anatomy', faculty: 'Basic Medical Sciences', semester: 'first', level: '100' },
            { code: 'ANA 102', name: 'Gross Anatomy', faculty: 'Basic Medical Sciences', semester: 'second', level: '100' },
            { code: 'PHS 101', name: 'Physiology', faculty: 'Basic Medical Sciences', semester: 'first', level: '100' },
            { code: 'PHS 102', name: 'Systems Physiology', faculty: 'Basic Medical Sciences', semester: 'second', level: '100' },
            { code: 'BCH 101', name: 'Biochemistry', faculty: 'Basic Medical Sciences', semester: 'first', level: '100' },
            { code: 'BCH 102', name: 'Metabolism', faculty: 'Basic Medical Sciences', semester: 'second', level: '100' },
            // Clinical Sciences
            { code: 'MED 101', name: 'Intro to Medicine', faculty: 'Clinical Sciences', semester: 'first', level: '100' },
            { code: 'MED 102', name: 'Clinical Methods', faculty: 'Clinical Sciences', semester: 'second', level: '100' },
            { code: 'SUR 101', name: 'Principles of Surgery', faculty: 'Clinical Sciences', semester: 'first', level: '100' },
            { code: 'SUR 102', name: 'Surgical Techniques', faculty: 'Clinical Sciences', semester: 'second', level: '100' },
            { code: 'OBS 101', name: 'Obstetrics', faculty: 'Clinical Sciences', semester: 'first', level: '100' },
            { code: 'OBS 102', name: 'Gynecology', faculty: 'Clinical Sciences', semester: 'second', level: '100' },
            // Dentistry
            { code: 'DEN 101', name: 'Dental Anatomy', faculty: 'Dentistry', semester: 'first', level: '100' },
            { code: 'DEN 102', name: 'Oral Biology', faculty: 'Dentistry', semester: 'second', level: '100' },
            { code: 'ORA 101', name: 'Oral Health', faculty: 'Dentistry', semester: 'first', level: '100' },
            { code: 'ORA 102', name: 'Preventive Dentistry', faculty: 'Dentistry', semester: 'second', level: '100' },
            // Computing
            { code: 'COS 101', name: 'Intro to Computing', faculty: 'Computing', semester: 'first', level: '100' },
            { code: 'COS 102', name: 'Programming Fundamentals', faculty: 'Computing', semester: 'second', level: '100' },
            { code: 'STA 111', name: 'Intro to Statistics I', faculty: 'Computing', semester: 'first', level: '100' },
            { code: 'STA 112', name: 'Intro to Statistics II', faculty: 'Computing', semester: 'second', level: '100' },
            { code: 'STA 121', name: 'Statistical Methods I', faculty: 'Computing', semester: 'first', level: '100' },
            // GST (All Faculties)
            { code: 'GST 111', name: 'Use of English I', faculty: 'All', semester: 'first', level: '100' },
            { code: 'GST 112', name: 'Use of English II', faculty: 'All', semester: 'second', level: '100' }
        ];

        let count = 0;
        for (const course of allCourses) {
            await Course.findOneAndUpdate(
                { code: course.code },
                course,
                { upsert: true, new: true }
            );
            count++;
        }

        console.log(`✅ Seeded ${count} courses`);
        res.json({ success: true, message: `${count} courses seeded successfully` });
    } catch (error) {
        console.error('Seed courses error:', error);
        res.status(500).json({ error: 'Failed to seed courses' });
    }
});

// ==================== USERS ====================

// Get all users (with profile pictures)
router.get('/users', async (req, res) => {
    try {
        const users = await User.find()
            .select('-password -securityAnswer')
            .sort({ createdAt: -1 });

        const formattedUsers = users.map(u => ({
            _id: u._id,
            fullName: u.fullName,
            username: u.username,
            email: u.email,
            faculty: u.faculty,
            department: u.department,
            level: u.level,
            profilePicture: u.profilePicture || null,
            isAdmin: u.isAdmin || false,
            examsTaken: u.examsTaken || 0,
            testsTaken: u.testsTaken || 0,
            totalStudyTime: u.totalStudyTime || 0,
            currentStreak: u.currentStreak || 0,
            scoresCount: (u.scores || []).length,
            achievementsCount: (u.achievements || []).length,
            lastActive: u.lastActive,
            createdAt: u.createdAt,
            hasProfilePicture: !!u.profilePicture
        }));

        res.json({ success: true, users: formattedUsers });
    } catch (error) {
        console.error('Get users error:', error);
        res.status(500).json({ error: 'Failed to fetch users' });
    }
});

// Get single user detail
router.get('/users/:id', async (req, res) => {
    try {
        const user = await User.findById(req.params.id)
            .select('-password -securityAnswer');

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json({ success: true, user });
    } catch (error) {
        console.error('Get user error:', error);
        res.status(500).json({ error: 'Failed to fetch user' });
    }
});

// Delete user and ALL their data
router.delete('/users/:id', async (req, res) => {
    try {
        const userId = req.params.id;

        // Find user first
        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        const username = user.username;

        // Delete all user's notifications
        const deletedNotifs = await Notification.deleteMany({ user: userId });
        console.log(`🗑️ Deleted ${deletedNotifs.deletedCount} notifications for ${username}`);

        // Delete questions created by user
        const deletedQuestions = await Question.deleteMany({ createdBy: userId });
        console.log(`🗑️ Deleted ${deletedQuestions.deletedCount} questions by ${username}`);

        // Delete the user
        await User.findByIdAndDelete(userId);

        console.log(`🗑️ User permanently deleted: ${username} (${user.fullName})`);

        res.json({
            success: true,
            message: `User "${username}" and all their data deleted permanently`,
            deletedData: {
                notifications: deletedNotifs.deletedCount,
                questions: deletedQuestions.deletedCount
            }
        });
    } catch (error) {
        console.error('Delete user error:', error);
        res.status(500).json({ error: 'Failed to delete user' });
    }
});

// Clear user's exam history only
router.delete('/users/:id/scores', async (req, res) => {
    try {
        const user = await User.findById(req.params.id);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        user.scores = [];
        user.examsTaken = 0;
        user.testsTaken = 0;
        user.totalStudyTime = 0;
        await user.save();

        console.log(`🗑️ Cleared scores for ${user.username}`);
        res.json({ success: true, message: `Cleared all exam history for ${user.username}` });
    } catch (error) {
        console.error('Clear scores error:', error);
        res.status(500).json({ error: 'Failed to clear scores' });
    }
});

// Toggle admin status
router.put('/users/:id/toggle-admin', async (req, res) => {
    try {
        const user = await User.findById(req.params.id);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        user.isAdmin = !user.isAdmin;
        await user.save();

        console.log(`👑 Admin status toggled for ${user.username}: ${user.isAdmin}`);
        res.json({ success: true, isAdmin: user.isAdmin, message: `${user.username} is now ${user.isAdmin ? 'Admin' : 'User'}` });
    } catch (error) {
        console.error('Toggle admin error:', error);
        res.status(500).json({ error: 'Failed to toggle admin' });
    }
});

// ==================== NOTIFICATIONS ====================

// Send test notification to self
router.post('/notifications/test', async (req, res) => {
    try {
        const { title, message, type } = req.body;
        const notification = await Notification.create({
            user: req.user._id,
            title: title || '🧪 Test Notification',
            message: message || 'This is a test notification to verify the system works.',
            type: type || 'success'
        });

        console.log(`✅ Test notification sent to ${req.user.username}`);
        res.status(201).json({ success: true, notification });
    } catch (error) {
        console.error('Test notification error:', error);
        res.status(500).json({ error: 'Failed to send test notification' });
    }
});

// Send global notification to ALL users
router.post('/notifications/global', async (req, res) => {
    try {
        const { title, message, type, link } = req.body;

        const notification = await Notification.create({
            isGlobal: true,
            title: title || '📢 Announcement',
            message: message || 'New update available!',
            type: type || 'update',
            link: link || null
        });

        console.log(`🌍 Global notification sent: "${title}"`);
        res.status(201).json({
            success: true,
            notification,
            message: 'Global notification sent to all users'
        });
    } catch (error) {
        console.error('Global notification error:', error);
        res.status(500).json({ error: 'Failed to send global notification' });
    }
});

// Get all notifications (admin view)
router.get('/notifications/all', async (req, res) => {
    try {
        const notifications = await Notification.find()
            .populate('user', 'fullName username')
            .sort({ createdAt: -1 })
            .limit(100);

        res.json({ success: true, notifications });
    } catch (error) {
        console.error('Get all notifications error:', error);
        res.status(500).json({ error: 'Failed to fetch notifications' });
    }
});

// Delete a notification
router.delete('/notifications/:id', async (req, res) => {
    try {
        await Notification.findByIdAndDelete(req.params.id);
        res.json({ success: true, message: 'Notification deleted' });
    } catch (error) {
        res.status(500).json({ error: 'Failed to delete notification' });
    }
});

module.exports = router;
