const express = require('express');
const router = express.Router();
const Question = require('../models/Question');
const Course = require('../models/Course');
const User = require('../models/User');
const Coupon = require('../models/Coupon');
const Notification = require('../models/Notification');
const CourseMaterial = require('../models/CourseMaterial');
const { protect } = require('../middleware/auth');

// ==================== CEO AUTHENTICATION MIDDLEWARE ====================
const CEO_PASSWORD = process.env.CEO_PASSWORD || 'francistech123';

const requireCEO = (req, res, next) => {
    const ceoPassword = req.headers['x-ceo-password'] || req.headers['ceo-password'];
    
    if (!ceoPassword) {
        return res.status(403).json({ 
            error: 'CEO access required. Please provide password.',
            code: 'CEO_PASSWORD_REQUIRED'
        });
    }
    
    if (ceoPassword !== CEO_PASSWORD) {
        return res.status(403).json({ 
            error: 'Invalid CEO credentials.',
            code: 'CEO_PASSWORD_INVALID'
        });
    }
    
    req.isCEO = true;
    req.user = { _id: 'ceo', fullName: 'FrancisTech', isAdmin: true, isCEO: true };
    next();
};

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
        console.error('❌ Get faculties error:', error);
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
            firstSemester: firstSemester.map(c => ({ 
                code: c.code, name: c.name, testSettings: c.testSettings, 
                examSettings: c.examSettings, mode: c.mode, theme: c.theme || {} 
            })),
            secondSemester: secondSemester.map(c => ({ 
                code: c.code, name: c.name, testSettings: c.testSettings, 
                examSettings: c.examSettings, mode: c.mode, theme: c.theme || {} 
            }))
        });
    } catch (error) { 
        console.error('❌ Get faculty courses error:', error);
        res.status(500).json({ error: error.message }); 
    }
});

// Get course details
router.get('/course-detail/:courseCode', async (req, res) => {
    try {
        const decodedCode = decodeURIComponent(req.params.courseCode).toUpperCase();
        const course = await Course.findOne({ code: decodedCode });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        const testCount = await Question.countDocuments({ courseCode: decodedCode, mode: 'test', isActive: true });
        const examCount = await Question.countDocuments({ courseCode: decodedCode, mode: 'exam', isActive: true });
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
        console.error('❌ Get course detail error:', error);
        res.status(500).json({ error: error.message }); 
    }
});

// Get available levels
router.get('/available-levels', async (req, res) => {
    try { 
        const levels = await Course.distinct('level', { isActive: true });
        res.json({ success: true, levels: levels.sort() }); 
    } catch (error) { 
        console.error('❌ Get available levels error:', error);
        res.status(500).json({ error: error.message }); 
    }
});

// Get questions for a course
router.get('/questions/:courseCode/:mode', async (req, res) => {
    try {
        const decodedCode = decodeURIComponent(req.params.courseCode).toUpperCase();
        const { mode } = req.params;
        
        const course = await Course.findOne({ code: decodedCode });
        if (!course) {
            return res.status(404).json({ error: 'Course not found: ' + decodedCode });
        }
        
        const limit = mode === 'test' 
            ? course.testSettings.numberOfQuestions 
            : course.examSettings.numberOfQuestions;
        
        const questions = await Question.find({ 
            courseCode: decodedCode, 
            mode, 
            isActive: true 
        })
        .select('-createdBy -__v')
        .limit(limit)
        .sort({ createdAt: -1 });
        
        const totalAvailable = await Question.countDocuments({ 
            courseCode: decodedCode, 
            mode, 
            isActive: true 
        });
        
        res.json({ 
            success: true, 
            questions,
            courseSettings: {
                mode,
                totalAvailable,
                required: limit,
                timeLimit: mode === 'test' ? course.testSettings.timeLimit : course.examSettings.timeLimit,
                courseName: course.name
            }
        });
    } catch (error) { 
        console.error('❌ Get questions error:', error);
        res.status(500).json({ error: 'Failed to fetch questions' }); 
    }
});

// Get course settings
router.get('/course-settings/:courseCode', async (req, res) => {
    try {
        const decodedCode = decodeURIComponent(req.params.courseCode).toUpperCase();
        const course = await Course.findOne({ code: decodedCode });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        res.json({ 
            success: true, 
            course: {
                code: course.code,
                name: course.name,
                faculty: course.faculty,
                faculties: course.faculties || [],
                semester: course.semester,
                level: course.level,
                mode: course.mode,
                isActive: course.isActive,
                theme: course.theme || {},
                testSettings: course.testSettings,
                examSettings: course.examSettings
            }
        });
    } catch (error) { 
        console.error('❌ Get course settings error:', error);
        res.status(500).json({ error: error.message }); 
    }
});

// Check question count
router.get('/questions/check/:courseCode', async (req, res) => {
    try {
        const decodedCode = decodeURIComponent(req.params.courseCode).toUpperCase();
        const [testCount, examCount, course] = await Promise.all([
            Question.countDocuments({ courseCode: decodedCode, mode: 'test', isActive: true }),
            Question.countDocuments({ courseCode: decodedCode, mode: 'exam', isActive: true }),
            Course.findOne({ code: decodedCode })
        ]);
        res.json({ 
            courseCode: decodedCode, 
            courseName: course?.name || 'Unknown', 
            testQuestions: testCount, 
            examQuestions: examCount, 
            testRequired: course?.testSettings?.numberOfQuestions || 0, 
            examRequired: course?.examSettings?.numberOfQuestions || 0, 
            testTimer: course?.testSettings?.timeLimit || 15, 
            examTimer: course?.examSettings?.timeLimit || 30, 
            testReady: course ? testCount >= course.testSettings.numberOfQuestions : false, 
            examReady: course ? examCount >= course.examSettings.numberOfQuestions : false 
        });
    } catch (error) { 
        console.error('❌ Check questions error:', error);
        res.status(500).json({ error: error.message }); 
    }
});

// Get materials
router.get('/materials', async (req, res) => {
    try {
        const { faculty, level, type, semester, courseCode } = req.query;
        const filter = { isActive: true };
        if (faculty) filter.faculty = faculty;
        if (level) filter.level = level;
        if (type) filter.type = type;
        if (semester) filter.semester = semester;
        if (courseCode) filter.courseCode = courseCode.toUpperCase();
        res.json({ success: true, materials: await CourseMaterial.find(filter).sort({ createdAt: -1 }) });
    } catch (error) { 
        console.error('❌ Get materials error:', error);
        res.status(500).json({ error: error.message }); 
    }
});

// ==================== AUTH MIDDLEWARE ====================
const adminOrUserAuth = async (req, res, next) => {
    const adminToken = req.headers['x-admin-token'];
    const adminEmail = req.headers['x-admin-email'];
    const ceoPassword = req.headers['x-ceo-password'];
    
    if (ceoPassword) {
        if (ceoPassword === CEO_PASSWORD) {
            req.user = { _id: 'ceo', fullName: 'FrancisTech', isAdmin: true, isCEO: true };
            req.isAdmin = true;
            req.isCEO = true;
            return next();
        }
        return res.status(401).json({ error: 'Invalid CEO credentials' });
    }
    
    if (adminToken && adminEmail) {
        if (adminToken === process.env.ADMIN_PASSWORD) {
            try {
                const Admin = require('../models/Admin');
                const admin = await Admin.findOne({ email: adminEmail.toLowerCase(), status: 'approved' });
                if (admin) {
                    req.user = { _id: admin._id, fullName: `${admin.firstName} ${admin.surname}`, isAdmin: true };
                    req.isAdmin = true;
                    return next();
                }
            } catch(e) {}
        }
        return res.status(401).json({ error: 'Invalid admin credentials' });
    }
    
    protect(req, res, next);
};

router.use(adminOrUserAuth);

// ==================== PAYMENT CHECK MIDDLEWARE ====================
const checkPayment = async (req, res, next) => {
    if (req.isAdmin || req.isCEO) return next();
    
    try {
        const user = await User.findById(req.user._id);
        if (!user || user.paymentStatus !== 'active' || (user.paymentExpiry && new Date() > user.paymentExpiry)) {
            return res.status(402).json({ error: 'Payment required', message: 'Please subscribe to access this feature' });
        } 
        next();
    } catch (error) {
        return res.status(402).json({ error: 'Payment required', message: 'Please subscribe to access this feature' });
    }
};

// ==================== QUESTION MANAGEMENT ====================
router.post('/questions', async (req, res) => {
    try {
        const { courseCode, mode, text, options, correctOption, hint, explanation } = req.body;
        if (!courseCode || !mode || !text || !options || correctOption === undefined) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        const q = await Question.create({ 
            courseCode: courseCode.trim().toUpperCase(), 
            mode, 
            text: text.trim(), 
            options: options.map(o => o.trim()), 
            correctOption, 
            hint: hint || '', 
            explanation: explanation || '', 
            createdBy: req.user._id, 
            isApproved: true, 
            isActive: true 
        });
        res.status(201).json({ success: true, question: q });
    } catch (error) { 
        console.error('❌ Add question error:', error);
        res.status(500).json({ error: 'Failed to add question' }); 
    }
});

router.post('/questions/test', async (req, res) => {
    try {
        const { courseCode, text, options, correctOption, hint, explanation } = req.body;
        if (!courseCode || !text || !options || correctOption === undefined) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        const course = await Course.findOne({ code: courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        const q = await Question.create({ 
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
        const testCount = await Question.countDocuments({ courseCode: courseCode.toUpperCase(), mode: 'test', isActive: true });
        res.status(201).json({ 
            success: true, 
            question: q, 
            progress: `${testCount}/${course.testSettings.numberOfQuestions}`, 
            warning: testCount < course.testSettings.numberOfQuestions ? `⚠️ Need ${course.testSettings.numberOfQuestions} test questions` : '✅ Complete' 
        });
    } catch (error) { 
        console.error('❌ Add test question error:', error);
        res.status(500).json({ error: 'Failed to add test question' }); 
    }
});

router.post('/questions/exam', async (req, res) => {
    try {
        const { courseCode, text, options, correctOption, hint, explanation } = req.body;
        if (!courseCode || !text || !options || correctOption === undefined) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        const course = await Course.findOne({ code: courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        const q = await Question.create({ 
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
        const examCount = await Question.countDocuments({ courseCode: courseCode.toUpperCase(), mode: 'exam', isActive: true });
        res.status(201).json({ 
            success: true, 
            question: q, 
            progress: `${examCount}/${course.examSettings.numberOfQuestions}`, 
            warning: examCount < course.examSettings.numberOfQuestions ? `⚠️ Need ${course.examSettings.numberOfQuestions} exam questions` : '✅ Complete' 
        });
    } catch (error) { 
        console.error('❌ Add exam question error:', error);
        res.status(500).json({ error: 'Failed to add exam question' }); 
    }
});

router.post('/questions/bulk', async (req, res) => {
    try {
        const { questions } = req.body;
        if (!Array.isArray(questions)) return res.status(400).json({ error: 'Must be array' });
        let added = 0, failed = 0;
        const errors = [];
        for (const q of questions) {
            try {
                const code = q.courseCode?.toUpperCase();
                const course = await Course.findOne({ code });
                if (!course) { 
                    errors.push(`Course ${code} not found`); 
                    failed++; 
                    continue; 
                }
                await Question.create({ 
                    courseCode: code, 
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
        res.status(201).json({ success: true, added, failed, total: questions.length, errors: errors.slice(0, 5) });
    } catch (error) { 
        console.error('❌ Bulk upload error:', error);
        res.status(500).json({ error: 'Failed to process bulk upload' }); 
    }
});

router.delete('/questions/:id', async (req, res) => {
    try { 
        await Question.findByIdAndDelete(req.params.id); 
        res.json({ success: true }); 
    } catch (error) { 
        console.error('❌ Delete question error:', error);
        res.status(500).json({ error: 'Failed' }); 
    }
});

router.get('/questions/stats/:courseCode', async (req, res) => {
    try {
        const decodedCode = decodeURIComponent(req.params.courseCode).toUpperCase();
        const course = await Course.findOne({ code: decodedCode });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        const [testCount, examCount] = await Promise.all([
            Question.countDocuments({ courseCode: decodedCode, mode: 'test', isActive: true }),
            Question.countDocuments({ courseCode: decodedCode, mode: 'exam', isActive: true })
        ]);
        res.json({ 
            success: true, 
            courseCode: course.code, 
            courseName: course.name, 
            requirements: { 
                test: { required: course.testSettings.numberOfQuestions, available: testCount, ready: testCount >= course.testSettings.numberOfQuestions }, 
                exam: { required: course.examSettings.numberOfQuestions, available: examCount, ready: examCount >= course.examSettings.numberOfQuestions } 
            }, 
            timers: { test: `${course.testSettings.timeLimit} minutes`, exam: `${course.examSettings.timeLimit} minutes` } 
        });
    } catch (error) { 
        console.error('❌ Get questions stats error:', error);
        res.status(500).json({ error: error.message }); 
    }
});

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
        res.json({ 
            success: true, 
            hasDuplicates: duplicates.length > 0, 
            duplicates, 
            message: duplicates.length > 0 ? `Found ${duplicates.length} duplicates` : '✅ No duplicates' 
        });
    } catch (error) { 
        console.error('❌ Check duplicates error:', error);
        res.status(500).json({ error: error.message }); 
    }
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
        });
        res.json({ 
            success: errors.length === 0, 
            valid: errors.length === 0, 
            errors, 
            message: errors.length === 0 ? '✅ All valid' : `❌ ${errors.length} errors` 
        });
    } catch (error) { 
        console.error('❌ Validate JSON error:', error);
        res.status(500).json({ error: 'Invalid JSON' }); 
    }
});

// ==================== COURSE MATERIALS ====================
router.post('/materials', async (req, res) => {
    try {
        const { courseCode, title, type, faculty, level, semester, fileData, fileName, youtubeLink } = req.body;
        if (!courseCode || !title || !type || !faculty) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        const m = await CourseMaterial.create({ 
            courseCode: courseCode.toUpperCase(), 
            title, 
            type, 
            faculty, 
            level: level || '100', 
            semester: semester || 'first', 
            fileData: fileData || '', 
            fileName: fileName || 'file', 
            youtubeLink: youtubeLink || '', 
            uploadedBy: req.user._id 
        });
        res.status(201).json({ success: true, material: m });
    } catch (error) { 
        console.error('❌ Add material error:', error);
        res.status(500).json({ error: 'Failed to upload' }); 
    }
});

router.delete('/materials/:id', async (req, res) => {
    try { 
        await CourseMaterial.findByIdAndDelete(req.params.id); 
        res.json({ success: true }); 
    } catch (error) { 
        console.error('❌ Delete material error:', error);
        res.status(500).json({ error: 'Failed' }); 
    }
});

// ==================== COURSE MANAGEMENT ====================
router.get('/courses', async (req, res) => {
    try {
        const courses = await Course.find().sort({ faculty: 1, code: 1 });
        const enriched = await Promise.all(courses.map(async (c) => ({ 
            ...c.toObject(), 
            questionCounts: { 
                test: await Question.countDocuments({ courseCode: c.code, mode: 'test', isActive: true }), 
                exam: await Question.countDocuments({ courseCode: c.code, mode: 'exam', isActive: true }) 
            } 
        })));
        res.json({ success: true, courses: enriched });
    } catch (error) { 
        console.error('❌ Get courses error:', error);
        res.status(500).json({ error: 'Failed' }); 
    }
});

router.post('/courses', async (req, res) => {
    try {
        const { code, name, faculties, semester, level, mode, testNumberOfQuestions, testTimeLimit, examNumberOfQuestions, examTimeLimit, theme } = req.body;
        const flist = Array.isArray(faculties) ? faculties : [faculties];
        const course = await Course.findOneAndUpdate(
            { code: code.trim().toUpperCase() }, 
            { 
                code: code.trim().toUpperCase(), 
                name, 
                faculty: flist[0] || 'General Studies', 
                faculties: flist, 
                semester: semester || 'first', 
                level: level || '100', 
                mode: mode || 'both', 
                theme: theme || { gradient: 'linear-gradient(135deg, #1e3a8a, #3b82f6)', icon: 'fa-file-alt', textColor: '#ffffff' }, 
                testSettings: { numberOfQuestions: parseInt(testNumberOfQuestions) || 20, timeLimit: parseInt(testTimeLimit) || 15 }, 
                examSettings: { numberOfQuestions: parseInt(examNumberOfQuestions) || 40, timeLimit: parseInt(examTimeLimit) || 30 }, 
                isActive: true 
            }, 
            { upsert: true, new: true }
        );
        res.status(201).json({ success: true, course });
    } catch (error) { 
        console.error('❌ Add course error:', error);
        res.status(500).json({ error: 'Failed to save course' }); 
    }
});

router.put('/courses/:code/settings', async (req, res) => {
    try {
        const { code: newCode, name, semester, level, mode, isActive, testSettings, examSettings, faculties, theme } = req.body;
        const update = {};
        
        if (newCode) update.code = newCode.trim().toUpperCase();
        if (name !== undefined) update.name = name.trim();
        if (semester) update.semester = semester;
        if (level) update.level = level;
        if (mode) update.mode = mode;
        if (isActive !== undefined) update.isActive = isActive;
        
        if (testSettings) {
            update.testSettings = {
                numberOfQuestions: parseInt(testSettings.numberOfQuestions) || 20,
                timeLimit: parseInt(testSettings.timeLimit) || 15
            };
        }
        
        if (examSettings) {
            update.examSettings = {
                numberOfQuestions: parseInt(examSettings.numberOfQuestions) || 40,
                timeLimit: parseInt(examSettings.timeLimit) || 30
            };
        }
        
        if (faculties && Array.isArray(faculties) && faculties.length > 0) {
            update.faculties = faculties;
            update.faculty = faculties[0];
        }
        
        if (theme) {
            update.theme = {
                gradient: theme.gradient || 'linear-gradient(135deg, #1e3a8a, #3b82f6)',
                icon: theme.icon || 'fa-file-alt',
                textColor: theme.textColor || '#ffffff'
            };
        }
        
        const course = await Course.findOneAndUpdate(
            { code: req.params.code.toUpperCase() },
            update,
            { new: true }
        );
        
        if (!course) return res.status(404).json({ error: 'Course not found' });
        
        res.json({ 
            success: true, 
            course,
            message: `✅ ${course.code} updated! Test: ${course.testSettings.numberOfQuestions}Q/${course.testSettings.timeLimit}min • Exam: ${course.examSettings.numberOfQuestions}Q/${course.examSettings.timeLimit}min`
        });
    } catch (error) {
        console.error('❌ Update course settings error:', error);
        res.status(500).json({ error: 'Failed: ' + error.message });
    }
});

router.put('/courses/bulk-timer', async (req, res) => {
    try {
        const { courseCodes, mode, timeLimit, numberOfQuestions } = req.body;
        if (!Array.isArray(courseCodes) || !courseCodes.length) {
            return res.status(400).json({ error: 'Provide course codes' });
        }
        const field = mode === 'test' 
            ? { 'testSettings.timeLimit': parseInt(timeLimit), 'testSettings.numberOfQuestions': parseInt(numberOfQuestions) } 
            : { 'examSettings.timeLimit': parseInt(timeLimit), 'examSettings.numberOfQuestions': parseInt(numberOfQuestions) };
        const result = await Course.updateMany(
            { code: { $in: courseCodes.map(c => c.toUpperCase()) } }, 
            field
        );
        res.json({ success: true, modified: result.modifiedCount });
    } catch (error) { 
        console.error('❌ Bulk timer error:', error);
        res.status(500).json({ error: 'Failed' }); 
    }
});

router.delete('/courses/:code', async (req, res) => {
    try {
        const code = req.params.code.toUpperCase();
        await Promise.all([
            Course.findOneAndDelete({ code }), 
            Question.deleteMany({ courseCode: code }), 
            CourseMaterial.deleteMany({ courseCode: code })
        ]);
        res.json({ success: true });
    } catch (error) { 
        console.error('❌ Delete course error:', error);
        res.status(500).json({ error: 'Failed' }); 
    }
});

router.post('/seed-courses', async (req, res) => {
    try {
        const allCourses = [
            { 
                code: 'GST 111', 
                name: 'Use of English I', 
                faculties: ['Agriculture','Arts','Law','Science','Social Sciences','Education','Pharmacy','Technology','Administration','Environmental Design and Management','Basic Medical Sciences','Clinical Sciences','Dentistry','Computing','General Studies'], 
                semester: 'first', 
                level: '100', 
                theme: { gradient: 'linear-gradient(135deg, #0f172a, #6366f1)', icon: 'fa-language', textColor: '#ffffff' }, 
                testSettings: { numberOfQuestions: 25, timeLimit: 20 }, 
                examSettings: { numberOfQuestions: 50, timeLimit: 35 } 
            },
            { 
                code: 'GST 112', 
                name: 'Use of English II', 
                faculties: ['Agriculture','Arts','Law','Science','Social Sciences','Education','Pharmacy','Technology','Administration','Environmental Design and Management','Basic Medical Sciences','Clinical Sciences','Dentistry','Computing','General Studies'], 
                semester: 'second', 
                level: '100', 
                theme: { gradient: 'linear-gradient(135deg, #1e293b, #818cf8)', icon: 'fa-pen-fancy', textColor: '#ffffff' }, 
                testSettings: { numberOfQuestions: 25, timeLimit: 20 }, 
                examSettings: { numberOfQuestions: 50, timeLimit: 35 } 
            }
        ];
        let count = 0;
        for (const c of allCourses) {
            await Course.findOneAndUpdate(
                { code: c.code }, 
                { ...c, mode: 'both', isActive: true }, 
                { upsert: true, new: true }
            );
            count++;
        }
        res.json({ success: true, message: `${count} courses seeded` });
    } catch (error) { 
        console.error('❌ Seed courses error:', error);
        res.status(500).json({ error: 'Failed' }); 
    }
});

// ==================== DASHBOARD & STATS ====================
router.get('/dashboard', async (req, res) => {
    try {
        const courses = await Course.find();
        let totalTestQ = 0, totalExamQ = 0, ready = 0;
        const notReady = [];
        for (const c of courses) {
            const [tCount, eCount] = await Promise.all([
                Question.countDocuments({ courseCode: c.code, mode: 'test', isActive: true }), 
                Question.countDocuments({ courseCode: c.code, mode: 'exam', isActive: true })
            ]);
            totalTestQ += tCount; 
            totalExamQ += eCount;
            const tReady = tCount >= c.testSettings.numberOfQuestions, 
                  eReady = eCount >= c.examSettings.numberOfQuestions;
            if (tReady && eReady) ready++;
            else notReady.push({ 
                code: c.code, 
                name: c.name, 
                faculty: c.faculty, 
                test: `${tCount}/${c.testSettings.numberOfQuestions}`, 
                exam: `${eCount}/${c.examSettings.numberOfQuestions}`, 
                testReady: tReady, 
                examReady: eReady 
            });
        }
        res.json({ 
            success: true, 
            totalCourses: courses.length, 
            coursesReady: ready, 
            coursesNotReady: notReady.slice(0, 20), 
            totalNotReady: notReady.length, 
            totalTestQuestions: totalTestQ, 
            totalExamQuestions: totalExamQ, 
            totalUsers: await User.countDocuments() 
        });
    } catch (error) { 
        console.error('❌ Dashboard error:', error);
        res.status(500).json({ error: 'Failed' }); 
    }
});

router.get('/stats', async (req, res) => {
    try {
        const [totalUsers, totalQuestions, totalCourses, totalNotifications, totalMaterials] = await Promise.all([
            User.countDocuments(), 
            Question.countDocuments(), 
            Course.countDocuments(), 
            Notification.countDocuments(), 
            CourseMaterial.countDocuments()
        ]);
        res.json({ 
            success: true, 
            totalUsers, 
            totalQuestions, 
            totalCourses, 
            totalNotifications, 
            totalMaterials, 
            totalTestQuestions: await Question.countDocuments({ mode: 'test' }), 
            totalExamQuestions: await Question.countDocuments({ mode: 'exam' }) 
        });
    } catch (error) { 
        console.error('❌ Stats error:', error);
        res.status(500).json({ error: 'Failed' }); 
    }
});

// ==================== USER SEARCH (Admin/CEO) ====================
router.get('/users/search', async (req, res) => {
    try {
        const { q } = req.query;
        if (!q) return res.json({ success: true, users: [] });
        res.json({ 
            success: true, 
            users: await User.find({ 
                $or: [
                    { fullName: new RegExp(q, 'i') }, 
                    { username: new RegExp(q, 'i') }, 
                    { email: new RegExp(q, 'i') }, 
                    { faculty: new RegExp(q, 'i') }
                ] 
            })
            .select('fullName username email faculty department level profilePicture examsTaken currentStreak')
            .limit(20) 
        });
    } catch (error) { 
        console.error('❌ User search error:', error);
        res.status(500).json({ error: error.message }); 
    }
});

// ==================== CEO ROUTES (CEO Only - No JWT required) ====================

// Get all users - CEO only
router.get('/admin/users', requireCEO, async (req, res) => {
    try {
        const users = await User.find({})
            .select('-password -securityAnswer -__v')
            .sort({ createdAt: -1 });
        res.json({ success: true, users });
    } catch (error) {
        console.error('❌ Error fetching users:', error);
        res.status(500).json({ error: error.message });
    }
});

// Get user performance details - CEO only
router.get('/admin/users/:id/performance', requireCEO, async (req, res) => {
    try {
        const user = await User.findById(req.params.id)
            .select('-password -securityAnswer -__v');
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        res.json({ success: true, user });
    } catch (error) {
        console.error('❌ Error fetching user performance:', error);
        res.status(500).json({ error: error.message });
    }
});

// ==================== TOGGLE PREMIUM - FIXED ====================
router.put('/admin/users/:id/toggle-premium', requireCEO, async (req, res) => {
    try {
        const { enable, enabled, duration } = req.body;
        // Support both 'enable' and 'enabled' field names
        const shouldEnable = enable !== undefined ? enable : enabled;
        
        const user = await User.findById(req.params.id);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        const isCouponUser = user.couponCode && user.couponCode.length > 0;
        
        if (shouldEnable === false) {
            // Disable premium
            user.isPremium = false;
            user.premiumExpiry = null;
            user.planType = 'free';
            user.premiumPlan = '';
            // Keep couponCode for historical tracking
            await user.save();
            
            return res.json({ 
                success: true, 
                message: `Premium removed from ${user.username}`,
                isPremium: false,
                premiumExpiry: null,
                couponCode: user.couponCode || null,
                isCouponUser: isCouponUser,
                planType: 'free'
            });
        }
        
        // Enable premium
        const expiryDate = new Date();
        const planDuration = duration || 'semester';
        
        if (planDuration === 'full_session' || planDuration === 'session') {
            expiryDate.setMonth(expiryDate.getMonth() + 12);
        } else {
            expiryDate.setMonth(expiryDate.getMonth() + 6);
        }
        
        user.isPremium = true;
        user.premiumExpiry = expiryDate;
        user.planType = 'premium';
        user.premiumPlan = planDuration;
        
        // If not already a coupon user, assign a coupon code
        if (!isCouponUser) {
            const couponCode = 'CEO_' + Date.now().toString(36).toUpperCase() + '_' + Math.random().toString(36).substring(2, 6).toUpperCase();
            user.couponCode = couponCode;
            user.usedCouponCode = couponCode;
            user.couponUsedAt = new Date();
            user.couponPlan = planDuration;
        }
        
        await user.save();
        
        res.json({ 
            success: true, 
            message: `Premium enabled for ${user.username}`,
            isPremium: user.isPremium,
            premiumExpiry: user.premiumExpiry,
            couponCode: user.couponCode || null,
            isCouponUser: isCouponUser || !!user.couponCode,
            planType: user.planType,
            premiumPlan: user.premiumPlan
        });
    } catch (error) {
        console.error('❌ Toggle premium error:', error);
        res.status(500).json({ error: error.message });
    }
});

// ==================== BULK TOGGLE PREMIUM - NEW ====================
router.post('/admin/users/bulk-toggle-premium', requireCEO, async (req, res) => {
    try {
        const { userIds, enable, duration } = req.body;
        
        if (!Array.isArray(userIds) || !userIds.length) {
            return res.status(400).json({ error: 'User IDs required' });
        }
        
        const results = [];
        const errors = [];
        
        for (const id of userIds) {
            try {
                const user = await User.findById(id);
                if (!user) {
                    errors.push({ id, error: 'User not found' });
                    continue;
                }
                
                const isCouponUser = user.couponCode && user.couponCode.length > 0;
                
                if (enable === false) {
                    user.isPremium = false;
                    user.premiumExpiry = null;
                    user.planType = 'free';
                    user.premiumPlan = '';
                    // Keep couponCode for historical tracking
                } else {
                    const expiryDate = new Date();
                    const planDuration = duration || 'semester';
                    
                    if (planDuration === 'full_session' || planDuration === 'session') {
                        expiryDate.setMonth(expiryDate.getMonth() + 12);
                    } else {
                        expiryDate.setMonth(expiryDate.getMonth() + 6);
                    }
                    
                    user.isPremium = true;
                    user.premiumExpiry = expiryDate;
                    user.planType = 'premium';
                    user.premiumPlan = planDuration;
                    
                    if (!isCouponUser) {
                        const couponCode = 'BULK_' + Date.now().toString(36).toUpperCase() + '_' + Math.random().toString(36).substring(2, 6).toUpperCase();
                        user.couponCode = couponCode;
                        user.usedCouponCode = couponCode;
                        user.couponUsedAt = new Date();
                        user.couponPlan = planDuration;
                    }
                }
                
                await user.save();
                results.push({ 
                    id: user._id, 
                    username: user.username, 
                    isPremium: user.isPremium,
                    couponCode: user.couponCode || null,
                    planType: user.planType
                });
            } catch (err) {
                errors.push({ id, error: err.message });
            }
        }
        
        res.json({
            success: true,
            message: `Processed ${results.length} users, ${errors.length} errors`,
            results,
            errors
        });
    } catch (error) {
        console.error('❌ Bulk toggle premium error:', error);
        res.status(500).json({ error: error.message });
    }
});

// ==================== COUPON STATS - NEW ====================
router.get('/admin/coupons/stats', requireCEO, async (req, res) => {
    try {
        const couponUsers = await User.find({ 
            couponCode: { $ne: '' }
        }).select('username fullName email couponCode couponUsedAt couponPlan premiumExpiry createdAt isPremium planType');
        
        const totalCouponUsers = couponUsers.length;
        const activeCouponUsers = couponUsers.filter(u => u.isPremiumActive()).length;
        const expiredCouponUsers = couponUsers.filter(u => u.isPremium && !u.isPremiumActive()).length;
        const freeCouponUsers = couponUsers.filter(u => !u.isPremium).length;
        
        // Group by coupon code
        const couponGroups = {};
        couponUsers.forEach(u => {
            if (!couponGroups[u.couponCode]) {
                couponGroups[u.couponCode] = [];
            }
            couponGroups[u.couponCode].push(u);
        });
        
        res.json({
            success: true,
            stats: {
                totalCouponUsers,
                activeCouponUsers,
                expiredCouponUsers,
                freeCouponUsers,
                uniqueCouponCodes: Object.keys(couponGroups).length
            },
            couponGroups,
            couponUsers: couponUsers.slice(0, 100)
        });
    } catch (error) {
        console.error('❌ Coupon stats error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Toggle user admin - CEO only
router.put('/admin/users/:id/toggle-admin', requireCEO, async (req, res) => {
    try {
        const user = await User.findById(req.params.id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        user.isAdmin = !user.isAdmin;
        await user.save();
        res.json({ 
            success: true, 
            message: `${user.username} is now ${user.isAdmin ? 'an admin' : 'a user'}`,
            isAdmin: user.isAdmin
        });
    } catch (error) {
        console.error('❌ Toggle admin error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Delete user - CEO only
router.delete('/admin/users/:id', requireCEO, async (req, res) => {
    try {
        const user = await User.findById(req.params.id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        await Promise.all([
            Notification.deleteMany({ user: req.params.id }),
            User.findByIdAndDelete(req.params.id)
        ]);
        res.json({ success: true, message: `User ${user.username} deleted` });
    } catch (error) {
        console.error('❌ Delete user error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Send private notification - CEO only
router.post('/admin/notifications/private', requireCEO, async (req, res) => {
    try {
        const { userId, title, message, type } = req.body;
        if (!userId || !title || !message) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        const notification = new Notification({
            user: userId,
            title,
            message,
            type: type || 'info',
            isRead: false,
            isGlobal: false
        });
        await notification.save();
        res.json({ success: true, message: 'Notification sent' });
    } catch (error) {
        console.error('❌ Send notification error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Send global notification - CEO only
router.post('/admin/notifications/global', requireCEO, async (req, res) => {
    try {
        const { title, message, type } = req.body;
        if (!title || !message) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        const users = await User.find({}, '_id');
        const notifications = users.map(user => ({
            user: user._id,
            title,
            message,
            type: type || 'info',
            isRead: false,
            isGlobal: true
        }));
        await Notification.insertMany(notifications);
        res.json({ success: true, message: `Global notification sent to ${users.length} users` });
    } catch (error) {
        console.error('❌ Send global notification error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Get all notifications - CEO only
router.get('/admin/notifications', requireCEO, async (req, res) => {
    try {
        const notifications = await Notification.find({})
            .populate('user', 'username fullName email')
            .sort({ createdAt: -1 })
            .limit(100);
        res.json({ success: true, notifications });
    } catch (error) {
        console.error('❌ Get notifications error:', error);
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;