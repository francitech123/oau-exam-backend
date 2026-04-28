const express = require('express');
const router = express.Router();
const Question = require('../models/Question');
const Course = require('../models/Course');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

// ==================== PUBLIC ROUTES ====================

// Get questions for a course - PUBLIC
router.get('/questions/:courseCode/:mode', async (req, res) => {
    try {
        const { courseCode, mode } = req.params;
        const course = await Course.findOne({ code: courseCode });
        
        if (!course) {
            return res.status(404).json({ error: 'Course not found' });
        }

        // Get limit from course settings based on mode
        const limit = mode === 'test' 
            ? course.testSettings.numberOfQuestions 
            : course.examSettings.numberOfQuestions;

        const questions = await Question.find({ courseCode, mode, isActive: true })
            .select('-createdBy -__v')
            .limit(limit)
            .sort({ createdAt: -1 });

        res.json({ 
            success: true, 
            questions,
            courseSettings: {
                mode,
                totalAvailable: await Question.countDocuments({ courseCode, mode, isActive: true }),
                required: limit,
                timeLimit: mode === 'test' ? course.testSettings.timeLimit : course.examSettings.timeLimit
            }
        });
    } catch (error) {
        console.error('Get questions error:', error);
        res.status(500).json({ error: 'Failed to fetch questions' });
    }
});

// Get course settings - PUBLIC (for exam page to load timer)
router.get('/course-settings/:courseCode', async (req, res) => {
    try {
        const course = await Course.findOne({ code: req.params.courseCode });
        if (!course) {
            return res.status(404).json({ error: 'Course not found' });
        }
        res.json({
            success: true,
            course: {
                code: course.code,
                name: course.name,
                mode: course.mode,
                testSettings: course.testSettings,
                examSettings: course.examSettings
            }
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== PROTECTED ROUTES (Admin Only) ====================
router.use(protect);

// ============ COURSE MANAGEMENT (with new settings) ============

// Get all courses with settings
router.get('/courses', async (req, res) => {
    try {
        const courses = await Course.find().sort({ faculty: 1, code: 1 });
        
        // Enrich with question counts
        const enrichedCourses = await Promise.all(courses.map(async (course) => {
            const testCount = await Question.countDocuments({ courseCode: course.code, mode: 'test', isActive: true });
            const examCount = await Question.countDocuments({ courseCode: course.code, mode: 'exam', isActive: true });
            return {
                ...course.toObject(),
                questionCounts: { test: testCount, exam: examCount }
            };
        }));
        
        res.json({ success: true, courses: enrichedCourses });
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch courses' });
    }
});

// Add course with settings
router.post('/courses', async (req, res) => {
    try {
        const { 
            code, name, faculty, semester, level, mode,
            testNumberOfQuestions, testTimeLimit,
            examNumberOfQuestions, examTimeLimit
        } = req.body;

        const course = await Course.findOneAndUpdate(
            { code: code.trim().toUpperCase() },
            { 
                code: code.trim().toUpperCase(),
                name, 
                faculty, 
                semester: semester || 'first', 
                level: level || '100',
                mode: mode || 'both',
                testSettings: {
                    numberOfQuestions: testNumberOfQuestions || 20,
                    timeLimit: testTimeLimit || 15
                },
                examSettings: {
                    numberOfQuestions: examNumberOfQuestions || 40,
                    timeLimit: examTimeLimit || 30
                },
                isActive: true 
            },
            { upsert: true, new: true }
        );
        
        res.status(201).json({ 
            success: true, 
            course,
            message: 'Course saved with test/exam settings' 
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to save course' });
    }
});

// Update course settings specifically (timer, question count)
router.put('/courses/:code/settings', async (req, res) => {
    try {
        const { mode, testSettings, examSettings } = req.body;
        const updateData = {};
        
        if (mode) updateData.mode = mode;
        if (testSettings) updateData.testSettings = testSettings;
        if (examSettings) updateData.examSettings = examSettings;
        
        const course = await Course.findOneAndUpdate(
            { code: req.params.code.toUpperCase() },
            updateData,
            { new: true }
        );
        
        if (!course) {
            return res.status(404).json({ error: 'Course not found' });
        }
        
        res.json({ 
            success: true, 
            course,
            message: `Updated ${course.code} - Test: ${course.testSettings.numberOfQuestions}Q/${course.testSettings.timeLimit}min | Exam: ${course.examSettings.numberOfQuestions}Q/${course.examSettings.timeLimit}min`
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to update settings' });
    }
});

// Bulk update timers for multiple courses
router.put('/courses/bulk-timer', async (req, res) => {
    try {
        const { courseCodes, mode, timeLimit, numberOfQuestions } = req.body;
        
        if (!Array.isArray(courseCodes) || courseCodes.length === 0) {
            return res.status(400).json({ error: 'Provide course codes array' });
        }
        
        const updateField = mode === 'test' 
            ? { 'testSettings.timeLimit': timeLimit, 'testSettings.numberOfQuestions': numberOfQuestions }
            : { 'examSettings.timeLimit': timeLimit, 'examSettings.numberOfQuestions': numberOfQuestions };
        
        const result = await Course.updateMany(
            { code: { $in: courseCodes } },
            updateField
        );
        
        res.json({ 
            success: true, 
            modified: result.modifiedCount,
            message: `Updated ${mode} timer for ${result.modifiedCount} courses` 
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to bulk update' });
    }
});

// Delete course
router.delete('/courses/:code', async (req, res) => {
    try {
        await Course.findOneAndDelete({ code: req.params.code.toUpperCase() });
        await Question.deleteMany({ courseCode: req.params.code.toUpperCase() });
        res.json({ success: true, message: 'Course and all questions deleted' });
    } catch (error) {
        res.status(500).json({ error: 'Failed to delete course' });
    }
});

// ============ QUESTION MANAGEMENT ============

// Add test question
router.post('/questions/test', async (req, res) => {
    try {
        const { courseCode, text, options, correctOption, hint, explanation } = req.body;
        
        if (!courseCode || !text || !options || correctOption === undefined) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        // Verify course exists
        const course = await Course.findOne({ code: courseCode.toUpperCase() });
        if (!course) {
            return res.status(404).json({ error: 'Course not found. Add course first.' });
        }

        const question = await Question.create({
            courseCode: courseCode.trim().toUpperCase(),
            mode: 'test',
            text: text.trim(),
            options: options.map(o => o.trim()),
            correctOption,
            hint: hint || '',
            explanation: explanation || '',
            createdBy: req.user._id,
            isApproved: true,
            isActive: true
        });

        // Check if enough questions now
        const testCount = await Question.countDocuments({ 
            courseCode: courseCode.toUpperCase(), 
            mode: 'test', 
            isActive: true 
        });

        res.status(201).json({ 
            success: true, 
            question,
            warning: testCount < course.testSettings.numberOfQuestions 
                ? `⚠️ Need ${course.testSettings.numberOfQuestions} test questions, only have ${testCount}`
                : `✅ Test questions complete (${testCount}/${course.testSettings.numberOfQuestions})`
        });
    } catch (error) {
        console.error('Add test question error:', error);
        res.status(500).json({ error: 'Failed to add test question' });
    }
});

// Add exam question
router.post('/questions/exam', async (req, res) => {
    try {
        const { courseCode, text, options, correctOption, hint, explanation } = req.body;
        
        if (!courseCode || !text || !options || correctOption === undefined) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        const course = await Course.findOne({ code: courseCode.toUpperCase() });
        if (!course) {
            return res.status(404).json({ error: 'Course not found. Add course first.' });
        }

        const question = await Question.create({
            courseCode: courseCode.trim().toUpperCase(),
            mode: 'exam',
            text: text.trim(),
            options: options.map(o => o.trim()),
            correctOption,
            hint: hint || '',
            explanation: explanation || '',
            createdBy: req.user._id,
            isApproved: true,
            isActive: true
        });

        const examCount = await Question.countDocuments({ 
            courseCode: courseCode.toUpperCase(), 
            mode: 'exam', 
            isActive: true 
        });

        res.status(201).json({ 
            success: true, 
            question,
            warning: examCount < course.examSettings.numberOfQuestions 
                ? `⚠️ Need ${course.examSettings.numberOfQuestions} exam questions, only have ${examCount}`
                : `✅ Exam questions complete (${examCount}/${course.examSettings.numberOfQuestions})`
        });
    } catch (error) {
        console.error('Add exam question error:', error);
        res.status(500).json({ error: 'Failed to add exam question' });
    }
});

// Get question statistics per course
router.get('/questions/stats/:courseCode', async (req, res) => {
    try {
        const course = await Course.findOne({ code: req.params.courseCode.toUpperCase() });
        if (!course) {
            return res.status(404).json({ error: 'Course not found' });
        }

        const testCount = await Question.countDocuments({ 
            courseCode: req.params.courseCode.toUpperCase(), 
            mode: 'test', 
            isActive: true 
        });
        const examCount = await Question.countDocuments({ 
            courseCode: req.params.courseCode.toUpperCase(), 
            mode: 'exam', 
            isActive: true 
        });

        res.json({
            success: true,
            courseCode: course.code,
            courseName: course.name,
            requirements: {
                test: { required: course.testSettings.numberOfQuestions, available: testCount, ready: testCount >= course.testSettings.numberOfQuestions },
                exam: { required: course.examSettings.numberOfQuestions, available: examCount, ready: examCount >= course.examSettings.numberOfQuestions }
            },
            timers: {
                test: `${course.testSettings.timeLimit} minutes`,
                exam: `${course.examSettings.timeLimit} minutes`
            }
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Bulk add questions (supports both modes)
router.post('/questions/bulk', async (req, res) => {
    try {
        const { questions } = req.body;
        if (!Array.isArray(questions)) {
            return res.status(400).json({ error: 'Must be array' });
        }

        let added = 0, failed = 0;
        const errors = [];

        for (const q of questions) {
            try {
                // Verify course exists
                const course = await Course.findOne({ code: q.courseCode.toUpperCase() });
                if (!course) {
                    errors.push(`Course ${q.courseCode} not found`);
                    failed++;
                    continue;
                }

                await Question.create({
                    courseCode: q.courseCode.toUpperCase(),
                    mode: q.mode || 'exam',
                    text: q.text,
                    options: q.options,
                    correctOption: q.correctOption,
                    hint: q.hint || '',
                    explanation: q.explanation || '',
                    createdBy: req.user._id,
                    isApproved: true,
                    isActive: true
                });
                added++;
            } catch(e) {
                errors.push(e.message);
                failed++;
            }
        }

        res.status(201).json({ 
            success: true, 
            added, 
            failed, 
            total: questions.length,
            errors: errors.slice(0, 5) // First 5 errors only
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to process bulk upload' });
    }
});

// ============ SEED COURSES WITH SETTINGS ============

router.post('/seed-courses', async (req, res) => {
    try {
        const defaultTestSettings = { numberOfQuestions: 20, timeLimit: 15 };
        const defaultExamSettings = { numberOfQuestions: 40, timeLimit: 30 };
        
        const allCourses = [
            // Science
            { code: 'MTH 101', name: 'Elementary Math I', faculty: 'Science', testSettings: { numberOfQuestions: 15, timeLimit: 10 }, examSettings: { numberOfQuestions: 30, timeLimit: 25 } },
            { code: 'PHY 101', name: 'General Physics I', faculty: 'Science', testSettings: defaultTestSettings, examSettings: defaultExamSettings },
            { code: 'CHM 101', name: 'General Chemistry I', faculty: 'Science', testSettings: defaultTestSettings, examSettings: defaultExamSettings },
            { code: 'BIO 101', name: 'General Biology I', faculty: 'Science', testSettings: defaultTestSettings, examSettings: defaultExamSettings },
            // Computing
            { code: 'COS 101', name: 'Intro to Computing', faculty: 'Computing', testSettings: defaultTestSettings, examSettings: defaultExamSettings },
            { code: 'STA 111', name: 'Intro to Statistics I', faculty: 'Computing', testSettings: defaultTestSettings, examSettings: defaultExamSettings },
            // General Studies
            { code: 'GST 111', name: 'Use of English I', faculty: 'General Studies', testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 35 } },
            // Arts
            { code: 'ENG 101', name: 'Intro to Literature', faculty: 'Arts', testSettings: defaultTestSettings, examSettings: defaultExamSettings },
            { code: 'PHL 101', name: 'Intro to Philosophy', faculty: 'Arts', testSettings: defaultTestSettings, examSettings: defaultExamSettings },
            // Social Sciences
            { code: 'ECO 101', name: 'Principles of Economics', faculty: 'Social Sciences', testSettings: defaultTestSettings, examSettings: defaultExamSettings },
            { code: 'POL 101', name: 'Intro to Politics', faculty: 'Social Sciences', testSettings: defaultTestSettings, examSettings: defaultExamSettings },
            // Law
            { code: 'JIL 101', name: 'Legal Methods', faculty: 'Law', testSettings: defaultTestSettings, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
        ];

        let count = 0;
        for (const c of allCourses) {
            await Course.findOneAndUpdate(
                { code: c.code },
                {
                    ...c,
                    mode: 'both',
                    semester: 'first',
                    level: '100',
                    isActive: true
                },
                { upsert: true, new: true }
            );
            count++;
        }

        res.json({ 
            success: true, 
            message: `${count} courses seeded with test/exam settings`,
            summary: 'Each course has custom timer and question count for both test and exam modes'
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to seed courses' });
    }
});

// Get dashboard summary
router.get('/dashboard', async (req, res) => {
    try {
        const totalCourses = await Course.countDocuments();
        const courses = await Course.find();
        
        let totalTestQuestions = 0;
        let totalExamQuestions = 0;
        let coursesReady = 0;
        let coursesNotReady = [];

        for (const course of courses) {
            const testCount = await Question.countDocuments({ courseCode: course.code, mode: 'test', isActive: true });
            const examCount = await Question.countDocuments({ courseCode: course.code, mode: 'exam', isActive: true });
            
            totalTestQuestions += testCount;
            totalExamQuestions += examCount;
            
            const isReady = testCount >= course.testSettings.numberOfQuestions && 
                           examCount >= course.examSettings.numberOfQuestions;
            
            if (isReady) coursesReady++;
            else {
                coursesNotReady.push({
                    code: course.code,
                    name: course.name,
                    test: `${testCount}/${course.testSettings.numberOfQuestions}`,
                    exam: `${examCount}/${course.examSettings.numberOfQuestions}`
                });
            }
        }

        res.json({
            success: true,
            totalCourses,
            coursesReady,
            coursesNotReady: coursesNotReady.slice(0, 10),
            totalTestQuestions,
            totalExamQuestions,
            totalUsers: await User.countDocuments()
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to load dashboard' });
    }
});

module.exports = router;
