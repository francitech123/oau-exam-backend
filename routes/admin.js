const express = require('express');
const router = express.Router();
const Question = require('../models/Question');
const Course = require('../models/Course');
const User = require('../models/User');
const Notification = require('../models/Notification');
const CourseMaterial = require('../models/CourseMaterial');
const { protect } = require('../middleware/auth');

// ==================== PUBLIC ROUTES (No Auth Needed) ====================

// Get all faculties with course counts
router.get('/faculties', async (req, res) => {
    try {
        const courses = await Course.find({ isActive: true });
        const facultyMap = {};
        courses.forEach(course => {
            const faculties = course.faculties || [course.faculty];
            faculties.forEach(fac => {
                if (!fac) return;
                if (!facultyMap[fac]) facultyMap[fac] = { name: fac, totalCourses: 0, courses: [] };
                facultyMap[fac].totalCourses++;
                facultyMap[fac].courses.push(course.code);
            });
        });
        const faculties = Object.values(facultyMap).sort((a, b) => a.name.localeCompare(b.name));
        res.json({ success: true, faculties });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get courses by faculty and level
router.get('/faculty-courses/:faculty/:level', async (req, res) => {
    try {
        const { faculty, level } = req.params;
        const courses = await Course.find({ faculties: faculty, level, isActive: true }).sort({ code: 1 });
        const firstSemester = courses.filter(c => c.semester === 'first');
        const secondSemester = courses.filter(c => c.semester === 'second');
        res.json({
            success: true, faculty, level,
            firstSemester: firstSemester.map(c => ({ code: c.code, name: c.name, testSettings: c.testSettings, examSettings: c.examSettings, mode: c.mode, theme: c.theme || {} })),
            secondSemester: secondSemester.map(c => ({ code: c.code, name: c.name, testSettings: c.testSettings, examSettings: c.examSettings, mode: c.mode, theme: c.theme || {} }))
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get course details for entry card
router.get('/course-detail/:courseCode', async (req, res) => {
    try {
        const course = await Course.findOne({ code: req.params.courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        const testCount = await Question.countDocuments({ courseCode: course.code, mode: 'test', isActive: true });
        const examCount = await Question.countDocuments({ courseCode: course.code, mode: 'exam', isActive: true });
        res.json({
            success: true,
            course: {
                code: course.code, name: course.name, faculty: course.faculty,
                faculties: course.faculties || [], semester: course.semester, level: course.level,
                mode: course.mode, theme: course.theme || {},
                testSettings: course.testSettings, examSettings: course.examSettings,
                questionCounts: { test: testCount, exam: examCount },
                testReady: testCount >= course.testSettings.numberOfQuestions,
                examReady: examCount >= course.examSettings.numberOfQuestions
            }
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get all levels that have courses
router.get('/available-levels', async (req, res) => {
    try {
        const levels = await Course.distinct('level', { isActive: true });
        res.json({ success: true, levels: levels.sort() });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get questions for a course
router.get('/questions/:courseCode/:mode', async (req, res) => {
    try {
        const { courseCode, mode } = req.params;
        const course = await Course.findOne({ code: courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        const limit = mode === 'test' ? course.testSettings.numberOfQuestions : course.examSettings.numberOfQuestions;
        const questions = await Question.find({ courseCode: courseCode.toUpperCase(), mode, isActive: true }).select('-createdBy -__v').limit(limit).sort({ createdAt: -1 });
        res.json({ success: true, questions, courseSettings: { mode, totalAvailable: await Question.countDocuments({ courseCode: courseCode.toUpperCase(), mode, isActive: true }), required: limit, timeLimit: mode === 'test' ? course.testSettings.timeLimit : course.examSettings.timeLimit, courseName: course.name } });
    } catch (error) {
        console.error('Get questions error:', error);
        res.status(500).json({ error: 'Failed to fetch questions' });
    }
});

// Get course settings
router.get('/course-settings/:courseCode', async (req, res) => {
    try {
        const course = await Course.findOne({ code: req.params.courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        res.json({ success: true, course: { code: course.code, name: course.name, faculty: course.faculty, faculties: course.faculties || [], mode: course.mode, theme: course.theme || {}, testSettings: course.testSettings, examSettings: course.examSettings } });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Check question count
router.get('/questions/check/:courseCode', async (req, res) => {
    try {
        const courseCode = req.params.courseCode.toUpperCase();
        const testCount = await Question.countDocuments({ courseCode, mode: 'test', isActive: true });
        const examCount = await Question.countDocuments({ courseCode, mode: 'exam', isActive: true });
        const course = await Course.findOne({ code: courseCode });
        res.json({ courseCode, courseName: course ? course.name : 'Unknown', testQuestions: testCount, examQuestions: examCount, testRequired: course ? course.testSettings.numberOfQuestions : 0, examRequired: course ? course.examSettings.numberOfQuestions : 0, testTimer: course ? course.testSettings.timeLimit : 15, examTimer: course ? course.examSettings.timeLimit : 30, testReady: course ? testCount >= course.testSettings.numberOfQuestions : false, examReady: course ? examCount >= course.examSettings.numberOfQuestions : false });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get materials with filters
router.get('/materials', async (req, res) => {
    try {
        const { faculty, level, type, semester, courseCode } = req.query;
        const filter = { isActive: true };
        if (faculty) filter.faculty = faculty;
        if (level) filter.level = level;
        if (type) filter.type = type;
        if (semester) filter.semester = semester;
        if (courseCode) filter.courseCode = courseCode.toUpperCase();
        const materials = await CourseMaterial.find(filter).sort({ createdAt: -1 });
        res.json({ success: true, materials });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==================== PROTECTED ROUTES (Auth Required) ====================
router.use(protect);

// ==================== QUESTION MANAGEMENT ====================

router.post('/questions', async (req, res) => {
    try {
        const { courseCode, mode, text, options, correctOption, hint, explanation } = req.body;
        if (!courseCode || !mode || !text || !options || correctOption === undefined) return res.status(400).json({ error: 'Missing required fields' });
        const question = await Question.create({ courseCode: courseCode.trim().toUpperCase(), mode, text: text.trim(), options: options.map(o => o.trim()), correctOption, hint: hint || '', explanation: explanation || '', createdBy: req.user._id, isApproved: true, isActive: true });
        res.status(201).json({ success: true, question });
    } catch (error) { res.status(500).json({ error: 'Failed to add question' }); }
});

router.post('/questions/test', async (req, res) => {
    try {
        const { courseCode, text, options, correctOption, hint, explanation } = req.body;
        if (!courseCode || !text || !options || correctOption === undefined) return res.status(400).json({ error: 'Missing required fields' });
        const course = await Course.findOne({ code: courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Course not found. Add course first.' });
        const question = await Question.create({ courseCode: courseCode.trim().toUpperCase(), mode: 'test', text: text.trim(), options: options.map(o => o.trim()), correctOption, hint: hint || '', explanation: explanation || '', createdBy: req.user._id, isApproved: true, isActive: true });
        const testCount = await Question.countDocuments({ courseCode: courseCode.toUpperCase(), mode: 'test', isActive: true });
        res.status(201).json({ success: true, question, progress: `${testCount}/${course.testSettings.numberOfQuestions}`, warning: testCount < course.testSettings.numberOfQuestions ? `⚠️ Need ${course.testSettings.numberOfQuestions} test questions, have ${testCount}` : `✅ Test questions complete` });
    } catch (error) { res.status(500).json({ error: 'Failed to add test question' }); }
});

router.post('/questions/exam', async (req, res) => {
    try {
        const { courseCode, text, options, correctOption, hint, explanation } = req.body;
        if (!courseCode || !text || !options || correctOption === undefined) return res.status(400).json({ error: 'Missing required fields' });
        const course = await Course.findOne({ code: courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Course not found. Add course first.' });
        const question = await Question.create({ courseCode: courseCode.trim().toUpperCase(), mode: 'exam', text: text.trim(), options: options.map(o => o.trim()), correctOption, hint: hint || '', explanation: explanation || '', createdBy: req.user._id, isApproved: true, isActive: true });
        const examCount = await Question.countDocuments({ courseCode: courseCode.toUpperCase(), mode: 'exam', isActive: true });
        res.status(201).json({ success: true, question, progress: `${examCount}/${course.examSettings.numberOfQuestions}`, warning: examCount < course.examSettings.numberOfQuestions ? `⚠️ Need ${course.examSettings.numberOfQuestions} exam questions, have ${examCount}` : `✅ Exam questions complete` });
    } catch (error) { res.status(500).json({ error: 'Failed to add exam question' }); }
});

router.post('/questions/bulk', async (req, res) => {
    try {
        const { questions } = req.body;
        if (!Array.isArray(questions)) return res.status(400).json({ error: 'Must be array' });
        let added = 0, failed = 0;
        const errors = [];
        for (const q of questions) {
            try {
                const course = await Course.findOne({ code: q.courseCode.toUpperCase() });
                if (!course) { errors.push(`Course ${q.courseCode} not found`); failed++; continue; }
                await Question.create({ courseCode: q.courseCode.toUpperCase(), mode: q.mode || 'exam', text: q.text, options: q.options, correctOption: q.correctOption, hint: q.hint || '', explanation: q.explanation || '', createdBy: req.user._id, isApproved: true, isActive: true });
                added++;
            } catch(e) { errors.push(e.message); failed++; }
        }
        res.status(201).json({ success: true, added, failed, total: questions.length, errors: errors.slice(0, 5) });
    } catch (error) { res.status(500).json({ error: 'Failed to process bulk upload' }); }
});

router.delete('/questions/:id', async (req, res) => {
    try { await Question.findByIdAndDelete(req.params.id); res.json({ success: true, message: 'Deleted' }); } catch (error) { res.status(500).json({ error: 'Failed to delete' }); }
});

router.get('/questions/stats/:courseCode', async (req, res) => {
    try {
        const course = await Course.findOne({ code: req.params.courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        const testCount = await Question.countDocuments({ courseCode: req.params.courseCode.toUpperCase(), mode: 'test', isActive: true });
        const examCount = await Question.countDocuments({ courseCode: req.params.courseCode.toUpperCase(), mode: 'exam', isActive: true });
        res.json({ success: true, courseCode: course.code, courseName: course.name, requirements: { test: { required: course.testSettings.numberOfQuestions, available: testCount, ready: testCount >= course.testSettings.numberOfQuestions }, exam: { required: course.examSettings.numberOfQuestions, available: examCount, ready: examCount >= course.examSettings.numberOfQuestions } }, timers: { test: `${course.testSettings.timeLimit} minutes`, exam: `${course.examSettings.timeLimit} minutes` } });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==================== DUPLICATE CHECK & JSON VALIDATION ====================

router.post('/questions/check-duplicates', async (req, res) => {
    try {
        const { questions } = req.body;
        if (!Array.isArray(questions)) return res.status(400).json({ error: 'Must be array' });
        const duplicates = [];
        for (const q of questions) {
            const existing = await Question.findOne({
                courseCode: q.courseCode?.toUpperCase(),
                text: { $regex: new RegExp(q.text?.substring(0, 30)?.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') },
                isActive: true
            });
            if (existing) duplicates.push({ question: q.text?.substring(0, 50), existingId: existing._id });
        }
        res.json({ success: true, hasDuplicates: duplicates.length > 0, duplicates, message: duplicates.length > 0 ? `Found ${duplicates.length} potential duplicates` : '✅ No duplicates found' });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

router.post('/questions/validate-json', async (req, res) => {
    try {
        const { questions } = req.body;
        if (!Array.isArray(questions)) return res.status(400).json({ error: 'Must be JSON array' });
        const errors = [];
        questions.forEach((q, i) => {
            if (!q.courseCode) errors.push(`Item ${i}: Missing courseCode`);
            if (!q.text) errors.push(`Item ${i}: Missing text`);
            if (!Array.isArray(q.options) || q.options.length !== 4) errors.push(`Item ${i}: Must have exactly 4 options`);
            if (q.correctOption === undefined || q.correctOption < 0 || q.correctOption > 3) errors.push(`Item ${i}: correctOption must be 0-3`);
            if (q.mode && !['exam', 'test', 'practice'].includes(q.mode)) errors.push(`Item ${i}: Invalid mode`);
        });
        res.json({ success: errors.length === 0, valid: errors.length === 0, errors, message: errors.length === 0 ? '✅ All questions are valid' : `❌ ${errors.length} errors found` });
    } catch (error) { res.status(500).json({ error: 'Invalid JSON format' }); }
});

// ==================== COURSE MATERIALS ====================

router.post('/materials', async (req, res) => {
    try {
        const { courseCode, title, type, faculty, level, semester, fileData, fileName } = req.body;
        if (!courseCode || !title || !type || !faculty) return res.status(400).json({ error: 'Missing required fields: courseCode, title, type, faculty' });
        const material = await CourseMaterial.create({ courseCode: courseCode.toUpperCase(), title, type, faculty, level: level || '100', semester: semester || 'first', fileData: fileData || '', fileName: fileName || 'file', uploadedBy: req.user._id });
        res.status(201).json({ success: true, material, message: 'Material uploaded successfully' });
    } catch (error) { res.status(500).json({ error: 'Failed to upload material: ' + error.message }); }
});

router.delete('/materials/:id', async (req, res) => {
    try { await CourseMaterial.findByIdAndDelete(req.params.id); res.json({ success: true, message: 'Material deleted' }); } catch (error) { res.status(500).json({ error: 'Failed to delete material' }); }
});

// ==================== COURSE MANAGEMENT ====================

router.get('/courses', async (req, res) => {
    try {
        const courses = await Course.find().sort({ faculty: 1, code: 1 });
        const enrichedCourses = await Promise.all(courses.map(async (course) => {
            const testCount = await Question.countDocuments({ courseCode: course.code, mode: 'test', isActive: true });
            const examCount = await Question.countDocuments({ courseCode: course.code, mode: 'exam', isActive: true });
            return { ...course.toObject(), questionCounts: { test: testCount, exam: examCount } };
        }));
        res.json({ success: true, courses: enrichedCourses });
    } catch (error) { res.status(500).json({ error: 'Failed to fetch courses' }); }
});

router.post('/courses', async (req, res) => {
    try {
        const { code, name, faculties, semester, level, mode, testNumberOfQuestions, testTimeLimit, examNumberOfQuestions, examTimeLimit, theme } = req.body;
        const facultyList = Array.isArray(faculties) ? faculties : [faculties];
        const primaryFaculty = facultyList[0] || 'General Studies';
        const course = await Course.findOneAndUpdate(
            { code: code.trim().toUpperCase() },
            { code: code.trim().toUpperCase(), name, faculty: primaryFaculty, faculties: facultyList, semester: semester || 'first', level: level || '100', mode: mode || 'both', theme: theme || { gradient: 'linear-gradient(135deg, #1e3a8a, #3b82f6)', icon: 'fa-file-alt', textColor: '#ffffff' }, testSettings: { numberOfQuestions: parseInt(testNumberOfQuestions) || 20, timeLimit: parseInt(testTimeLimit) || 15 }, examSettings: { numberOfQuestions: parseInt(examNumberOfQuestions) || 40, timeLimit: parseInt(examTimeLimit) || 30 }, isActive: true },
            { upsert: true, new: true }
        );
        res.status(201).json({ success: true, course, message: `✅ ${course.code} saved for ${facultyList.length} faculties` });
    } catch (error) { res.status(500).json({ error: 'Failed to save course' }); }
});

router.put('/courses/:code/settings', async (req, res) => {
    try {
        const { mode, testSettings, examSettings, faculties, theme } = req.body;
        const updateData = {};
        if (mode) updateData.mode = mode;
        if (testSettings) updateData.testSettings = testSettings;
        if (examSettings) updateData.examSettings = examSettings;
        if (faculties) { updateData.faculties = faculties; updateData.faculty = faculties[0]; }
        if (theme) updateData.theme = theme;
        const course = await Course.findOneAndUpdate({ code: req.params.code.toUpperCase() }, updateData, { new: true });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        res.json({ success: true, course, message: `✅ ${course.code} updated` });
    } catch (error) { res.status(500).json({ error: 'Failed to update settings' }); }
});
router.put('/courses/bulk-timer', async (req, res) => {
    try {
        const { courseCodes, mode, timeLimit, numberOfQuestions } = req.body;
        if (!Array.isArray(courseCodes) || courseCodes.length === 0) {
            return res.status(400).json({ error: 'Provide course codes array' });
        }
        const updateField = mode === 'test' 
            ? { 'testSettings.timeLimit': parseInt(timeLimit), 'testSettings.numberOfQuestions': parseInt(numberOfQuestions) }
            : { 'examSettings.timeLimit': parseInt(timeLimit), 'examSettings.numberOfQuestions': parseInt(numberOfQuestions) };
        const result = await Course.updateMany(
            { code: { $in: courseCodes.map(c => c.toUpperCase()) } },
            updateField
        );
        res.json({ 
            success: true, 
            modified: result.modifiedCount,
            message: `Updated ${mode} for ${result.modifiedCount} courses` 
        });
    } catch (error) { 
        res.status(500).json({ error: 'Failed to bulk update' }); 
    }
})
