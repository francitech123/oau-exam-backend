const express = require('express');
const router = express.Router();
const Question = require('../models/Question');
const Course = require('../models/Course');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

// ==================== PUBLIC ROUTES (No Auth Needed) ====================

// Get questions for a course - PUBLIC
router.get('/questions/:courseCode/:mode', async (req, res) => {
    try {
        const { courseCode, mode } = req.params;
        const course = await Course.findOne({ code: courseCode.toUpperCase() });
        
        if (!course) {
            return res.status(404).json({ error: 'Course not found' });
        }

        const limit = mode === 'test' 
            ? course.testSettings.numberOfQuestions 
            : course.examSettings.numberOfQuestions;

        const questions = await Question.find({ 
            courseCode: courseCode.toUpperCase(), 
            mode, 
            isActive: true 
        })
            .select('-createdBy -__v')
            .limit(limit)
            .sort({ createdAt: -1 });

        res.json({ 
            success: true, 
            questions,
            courseSettings: {
                mode,
                totalAvailable: await Question.countDocuments({ 
                    courseCode: courseCode.toUpperCase(), 
                    mode, 
                    isActive: true 
                }),
                required: limit,
                timeLimit: mode === 'test' ? course.testSettings.timeLimit : course.examSettings.timeLimit,
                courseName: course.name
            }
        });
    } catch (error) {
        console.error('Get questions error:', error);
        res.status(500).json({ error: 'Failed to fetch questions' });
    }
});

// Get course settings - PUBLIC
router.get('/course-settings/:courseCode', async (req, res) => {
    try {
        const course = await Course.findOne({ code: req.params.courseCode.toUpperCase() });
        if (!course) {
            return res.status(404).json({ error: 'Course not found' });
        }
        res.json({
            success: true,
            course: {
                code: course.code,
                name: course.name,
                faculty: course.faculty,
                faculties: course.faculties || [],
                mode: course.mode,
                testSettings: course.testSettings,
                examSettings: course.examSettings
            }
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Check question count - PUBLIC (with timers)
router.get('/questions/check/:courseCode', async (req, res) => {
    try {
        const courseCode = req.params.courseCode.toUpperCase();
        const testCount = await Question.countDocuments({ courseCode, mode: 'test', isActive: true });
        const examCount = await Question.countDocuments({ courseCode, mode: 'exam', isActive: true });
        const course = await Course.findOne({ code: courseCode });
        
        res.json({ 
            courseCode,
            courseName: course ? course.name : 'Unknown',
            testQuestions: testCount,
            examQuestions: examCount,
            testRequired: course ? course.testSettings.numberOfQuestions : 0,
            examRequired: course ? course.examSettings.numberOfQuestions : 0,
            testTimer: course ? course.testSettings.timeLimit : 15,
            examTimer: course ? course.examSettings.timeLimit : 30,
            testReady: course ? testCount >= course.testSettings.numberOfQuestions : false,
            examReady: course ? examCount >= course.examSettings.numberOfQuestions : false
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== PROTECTED ROUTES (Auth Required) ====================
router.use(protect);

// ==================== QUESTION MANAGEMENT ====================

// Add single question (generic)
router.post('/questions', async (req, res) => {
    try {
        const { courseCode, mode, text, options, correctOption, hint, explanation } = req.body;
        if (!courseCode || !mode || !text || !options || correctOption === undefined) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        const question = await Question.create({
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
        console.log(`✅ Question added to ${courseCode.toUpperCase()} (${mode})`);
        res.status(201).json({ success: true, question });
    } catch (error) {
        console.error('Add question error:', error);
        res.status(500).json({ error: 'Failed to add question' });
    }
});

// Add test question
router.post('/questions/test', async (req, res) => {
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

        const testCount = await Question.countDocuments({ 
            courseCode: courseCode.toUpperCase(), 
            mode: 'test', 
            isActive: true 
        });

        res.status(201).json({ 
            success: true, 
            question,
            progress: `${testCount}/${course.testSettings.numberOfQuestions}`,
            warning: testCount < course.testSettings.numberOfQuestions 
                ? `⚠️ Need ${course.testSettings.numberOfQuestions} test questions, have ${testCount}`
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
            progress: `${examCount}/${course.examSettings.numberOfQuestions}`,
            warning: examCount < course.examSettings.numberOfQuestions 
                ? `⚠️ Need ${course.examSettings.numberOfQuestions} exam questions, have ${examCount}`
                : `✅ Exam questions complete (${examCount}/${course.examSettings.numberOfQuestions})`
        });
    } catch (error) {
        console.error('Add exam question error:', error);
        res.status(500).json({ error: 'Failed to add exam question' });
    }
});

// Bulk add questions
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
            errors: errors.slice(0, 5)
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to process bulk upload' });
    }
});

// Delete question
router.delete('/questions/:id', async (req, res) => {
    try {
        await Question.findByIdAndDelete(req.params.id);
        res.json({ success: true, message: 'Deleted' });
    } catch (error) {
        res.status(500).json({ error: 'Failed to delete' });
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
                test: { 
                    required: course.testSettings.numberOfQuestions, 
                    available: testCount, 
                    ready: testCount >= course.testSettings.numberOfQuestions 
                },
                exam: { 
                    required: course.examSettings.numberOfQuestions, 
                    available: examCount, 
                    ready: examCount >= course.examSettings.numberOfQuestions 
                }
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

// ==================== COURSE MANAGEMENT ====================

// Get all courses with settings and question counts
router.get('/courses', async (req, res) => {
    try {
        const courses = await Course.find().sort({ faculty: 1, code: 1 });
        
        const enrichedCourses = await Promise.all(courses.map(async (course) => {
            const testCount = await Question.countDocuments({ 
                courseCode: course.code, 
                mode: 'test', 
                isActive: true 
            });
            const examCount = await Question.countDocuments({ 
                courseCode: course.code, 
                mode: 'exam', 
                isActive: true 
            });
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

// Add or update course with settings (MULTI-FACULTY SUPPORT)
router.post('/courses', async (req, res) => {
    try {
        const { 
            code, name, faculties, semester, level, mode,
            testNumberOfQuestions, testTimeLimit,
            examNumberOfQuestions, examTimeLimit
        } = req.body;

        // faculties can be a string or array
        const facultyList = Array.isArray(faculties) ? faculties : [faculties];
        const primaryFaculty = facultyList[0] || 'General Studies';

        const course = await Course.findOneAndUpdate(
            { code: code.trim().toUpperCase() },
            { 
                code: code.trim().toUpperCase(),
                name, 
                faculty: primaryFaculty,
                faculties: facultyList,
                semester: semester || 'first', 
                level: level || '100',
                mode: mode || 'both',
                testSettings: {
                    numberOfQuestions: parseInt(testNumberOfQuestions) || 20,
                    timeLimit: parseInt(testTimeLimit) || 15
                },
                examSettings: {
                    numberOfQuestions: parseInt(examNumberOfQuestions) || 40,
                    timeLimit: parseInt(examTimeLimit) || 30
                },
                isActive: true 
            },
            { upsert: true, new: true }
        );
        
        res.status(201).json({ 
            success: true, 
            course,
            message: `✅ ${course.code} saved for ${facultyList.length} faculty/faculties • Test: ${course.testSettings.numberOfQuestions}Q/${course.testSettings.timeLimit}min • Exam: ${course.examSettings.numberOfQuestions}Q/${course.examSettings.timeLimit}min`
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to save course' });
    }
});

// Update course settings specifically (timer, question count)
router.put('/courses/:code/settings', async (req, res) => {
    try {
        const { mode, testSettings, examSettings, faculties } = req.body;
        const updateData = {};
        
        if (mode) updateData.mode = mode;
        if (testSettings) updateData.testSettings = testSettings;
        if (examSettings) updateData.examSettings = examSettings;
        if (faculties) {
            updateData.faculties = faculties;
            updateData.faculty = faculties[0];
        }
        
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
            message: `✅ ${course.code} updated • Test: ${course.testSettings.numberOfQuestions}Q/${course.testSettings.timeLimit}min • Exam: ${course.examSettings.numberOfQuestions}Q/${course.examSettings.timeLimit}min`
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
            ? { 'testSettings.timeLimit': parseInt(timeLimit), 'testSettings.numberOfQuestions': parseInt(numberOfQuestions) }
            : { 'examSettings.timeLimit': parseInt(timeLimit), 'examSettings.numberOfQuestions': parseInt(numberOfQuestions) };
        
        const result = await Course.updateMany(
            { code: { $in: courseCodes.map(c => c.toUpperCase()) } },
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

// ==================== SEED ALL COURSES WITH MULTI-FACULTY ====================

router.post('/seed-courses', async (req, res) => {
    try {
        const allCourses = [
            // AGRICULTURE
            { code: 'AGR 101', name: 'Intro to Agriculture', faculties: ['Agriculture'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'AGR 102', name: 'Crop Production', faculties: ['Agriculture'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'AGR 103', name: 'Soil Science', faculties: ['Agriculture'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'AGR 104', name: 'Animal Husbandry', faculties: ['Agriculture'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            
            // ARTS
            { code: 'ENG 101', name: 'Intro to Literature', faculties: ['Arts'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'ENG 102', name: 'Advanced Literature', faculties: ['Arts'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'PHL 101', name: 'Intro to Philosophy', faculties: ['Arts'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'PHL 102', name: 'Logic & Critical Thinking', faculties: ['Arts'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'HIS 101', name: 'History of Nigeria', faculties: ['Arts'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'HIS 102', name: 'World History', faculties: ['Arts'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            
            // LAW
            { code: 'JIL 101', name: 'Legal Methods', faculties: ['Law'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'JIL 102', name: 'Constitutional Law', faculties: ['Law'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'PIL 101', name: 'Public Intl Law', faculties: ['Law'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'PIL 102', name: 'Private Intl Law', faculties: ['Law'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            
            // SCIENCE
            { code: 'BIO 101', name: 'General Biology I', faculties: ['Science', 'Pharmacy', 'Basic Medical Sciences', 'Clinical Sciences', 'Dentistry'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'BIO 102', name: 'General Biology II', faculties: ['Science', 'Pharmacy', 'Basic Medical Sciences', 'Clinical Sciences', 'Dentistry'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'CHM 101', name: 'General Chemistry I', faculties: ['Science', 'Pharmacy', 'Technology', 'Basic Medical Sciences', 'Clinical Sciences', 'Dentistry'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'CHM 102', name: 'General Chemistry II', faculties: ['Science', 'Pharmacy', 'Technology', 'Basic Medical Sciences', 'Clinical Sciences', 'Dentistry'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'MTH 101', name: 'Elementary Math I', faculties: ['Science', 'Pharmacy', 'Technology', 'Computing', 'Basic Medical Sciences', 'Clinical Sciences', 'Dentistry'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 15, timeLimit: 10 }, examSettings: { numberOfQuestions: 30, timeLimit: 25 } },
            { code: 'MTH 102', name: 'Elementary Math II', faculties: ['Science', 'Pharmacy', 'Technology', 'Computing', 'Basic Medical Sciences', 'Clinical Sciences', 'Dentistry'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 15, timeLimit: 10 }, examSettings: { numberOfQuestions: 30, timeLimit: 25 } },
            { code: 'PHY 101', name: 'General Physics I', faculties: ['Science', 'Technology', 'Computing'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'PHY 102', name: 'General Physics II', faculties: ['Science', 'Technology', 'Computing'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'PHY 103', name: 'Physics for Life Sci I', faculties: ['Science', 'Pharmacy', 'Basic Medical Sciences', 'Clinical Sciences', 'Dentistry'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'PHY 104', name: 'Physics for Life Sci II', faculties: ['Science', 'Pharmacy', 'Basic Medical Sciences', 'Clinical Sciences', 'Dentistry'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            
            // SOCIAL SCIENCES
            { code: 'ECO 101', name: 'Principles of Economics', faculties: ['Social Sciences', 'Administration'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'ECO 102', name: 'Microeconomics', faculties: ['Social Sciences', 'Administration'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'POL 101', name: 'Intro to Politics', faculties: ['Social Sciences'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'POL 102', name: 'Nigerian Government', faculties: ['Social Sciences'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'SOC 101', name: 'Intro to Sociology', faculties: ['Social Sciences'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'SOC 102', name: 'Social Institutions', faculties: ['Social Sciences'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'PSY 101', name: 'Intro to Psychology', faculties: ['Social Sciences'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'PSY 102', name: 'Developmental Psych', faculties: ['Social Sciences'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            
            // EDUCATION
            { code: 'EDU 101', name: 'Foundations of Education', faculties: ['Education'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'EDU 102', name: 'Educational Psychology', faculties: ['Education'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'EDC 101', name: 'Curriculum Studies', faculties: ['Education'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'EDC 102', name: 'Instructional Methods', faculties: ['Education'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'EDP 101', name: 'Educational Planning', faculties: ['Education'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'EDP 102', name: 'Educational Admin', faculties: ['Education'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            
            // PHARMACY
            { code: 'PCY 101', name: 'Intro to Pharmacy', faculties: ['Pharmacy'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'PCY 102', name: 'Pharmacy Practice', faculties: ['Pharmacy'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            
            // TECHNOLOGY
            { code: 'GET 101', name: 'Engineering Drawing I', faculties: ['Technology'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'GET 102', name: 'Engineering Drawing II', faculties: ['Technology'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            
            // ADMINISTRATION
            { code: 'BUS 101', name: 'Intro to Business', faculties: ['Administration'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'BUS 102', name: 'Business Environment', faculties: ['Administration'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'ACC 101', name: 'Principles of Accounting', faculties: ['Administration'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'ACC 102', name: 'Financial Accounting', faculties: ['Administration'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            
            // ENVIRONMENTAL DESIGN
            { code: 'ARC 101', name: 'Architectural Design', faculties: ['Environmental Design and Management'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'ARC 102', name: 'Building Technology', faculties: ['Environmental Design and Management'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'URP 101', name: 'Urban Planning', faculties: ['Environmental Design and Management'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'URP 102', name: 'Regional Planning', faculties: ['Environmental Design and Management'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'QSV 101', name: 'Quantity Surveying', faculties: ['Environmental Design and Management'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'QSV 102', name: 'Construction Technology', faculties: ['Environmental Design and Management'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            
            // BASIC MEDICAL SCIENCES
            { code: 'ANA 101', name: 'Human Anatomy', faculties: ['Basic Medical Sciences'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'ANA 102', name: 'Gross Anatomy', faculties: ['Basic Medical Sciences'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'PHS 101', name: 'Physiology', faculties: ['Basic Medical Sciences'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'PHS 102', name: 'Systems Physiology', faculties: ['Basic Medical Sciences'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'BCH 101', name: 'Biochemistry', faculties: ['Basic Medical Sciences'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'BCH 102', name: 'Metabolism', faculties: ['Basic Medical Sciences'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            
            // CLINICAL SCIENCES
            { code: 'MED 101', name: 'Intro to Medicine', faculties: ['Clinical Sciences'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 30, timeLimit: 25 }, examSettings: { numberOfQuestions: 60, timeLimit: 45 } },
            { code: 'MED 102', name: 'Clinical Methods', faculties: ['Clinical Sciences'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 30, timeLimit: 25 }, examSettings: { numberOfQuestions: 60, timeLimit: 45 } },
            { code: 'SUR 101', name: 'Principles of Surgery', faculties: ['Clinical Sciences'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 30, timeLimit: 25 }, examSettings: { numberOfQuestions: 60, timeLimit: 45 } },
            { code: 'SUR 102', name: 'Surgical Techniques', faculties: ['Clinical Sciences'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 30, timeLimit: 25 }, examSettings: { numberOfQuestions: 60, timeLimit: 45 } },
            { code: 'OBS 101', name: 'Obstetrics', faculties: ['Clinical Sciences'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 30, timeLimit: 25 }, examSettings: { numberOfQuestions: 60, timeLimit: 45 } },
            { code: 'OBS 102', name: 'Gynecology', faculties: ['Clinical Sciences'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 30, timeLimit: 25 }, examSettings: { numberOfQuestions: 60, timeLimit: 45 } },
            
            // DENTISTRY
            { code: 'DEN 101', name: 'Dental Anatomy', faculties: ['Dentistry'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'DEN 102', name: 'Oral Biology', faculties: ['Dentistry'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'ORA 101', name: 'Oral Health', faculties: ['Dentistry'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'ORA 102', name: 'Preventive Dentistry', faculties: ['Dentistry'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            
            // COMPUTING
            { code: 'COS 101', name: 'Intro to Computing', faculties: ['Computing', 'Technology'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'COS 102', name: 'Programming Fundamentals', faculties: ['Computing', 'Technology'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'STA 111', name: 'Intro to Statistics I', faculties: ['Computing'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'STA 112', name: 'Intro to Statistics II', faculties: ['Computing'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'STA 121', name: 'Statistical Methods I', faculties: ['Computing'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            
            // GENERAL STUDIES (ALL FACULTIES)
            { code: 'GST 111', name: 'Use of English I', faculties: ['Agriculture', 'Arts', 'Law', 'Science', 'Social Sciences', 'Education', 'Pharmacy', 'Technology', 'Administration', 'Environmental Design and Management', 'Basic Medical Sciences', 'Clinical Sciences', 'Dentistry', 'Computing', 'General Studies'], semester: 'first', level: '100', testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 35 } },
            { code: 'GST 112', name: 'Use of English II', faculties: ['Agriculture', 'Arts', 'Law', 'Science', 'Social Sciences', 'Education', 'Pharmacy', 'Technology', 'Administration', 'Environmental Design and Management', 'Basic Medical Sciences', 'Clinical Sciences', 'Dentistry', 'Computing', 'General Studies'], semester: 'second', level: '100', testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 35 } }
        ];

        let count = 0;
        const seededCourses = [];
        
        for (const c of allCourses) {
            const facultyList = c.faculties || [c.faculty];
            const course = await Course.findOneAndUpdate(
                { code: c.code },
                {
                    code: c.code,
                    name: c.name,
                    faculty: facultyList[0],
                    faculties: facultyList,
                    semester: c.semester,
                    level: c.level,
                    mode: 'both',
                    testSettings: c.testSettings,
                    examSettings: c.examSettings,
                    isActive: true
                },
                { upsert: true, new: true }
            );
            seededCourses.push({ code: course.code, faculties: facultyList.length });
            count++;
        }

        // Count total faculty assignments
        const totalAssignments = seededCourses.reduce((sum, c) => sum + c.faculties, 0);

        res.json({ 
            success: true, 
            message: `${count} unique courses seeded across ${totalAssignments} faculty assignments`,
            courses: seededCourses.map(c => c.code),
            summary: {
                totalCourses: count,
                totalFacultyAssignments: totalAssignments,
                multiFacultyCourses: seededCourses.filter(c => c.faculties > 1).length
            }
        });
    } catch (error) {
        console.error('Seed courses error:', error);
        res.status(500).json({ error: 'Failed to seed courses: ' + error.message });
    }
});

// ==================== DASHBOARD ====================

router.get('/dashboard', async (req, res) => {
    try {
        const totalCourses = await Course.countDocuments();
        const courses = await Course.find();
        
        let totalTestQuestions = 0;
        let totalExamQuestions = 0;
        let coursesReady = 0;
        const coursesNotReady = [];

        for (const course of courses) {
            const testCount = await Question.countDocuments({ 
                courseCode: course.code, 
                mode: 'test', 
                isActive: true 
            });
            const examCount = await Question.countDocuments({ 
                courseCode: course.code, 
                mode: 'exam', 
                isActive: true 
            });
            
            totalTestQuestions += testCount;
            totalExamQuestions += examCount;
            
            const testReady = testCount >= course.testSettings.numberOfQuestions;
            const examReady = examCount >= course.examSettings.numberOfQuestions;
            const isReady = testReady && examReady;
            
            if (isReady) coursesReady++;
            else {
                coursesNotReady.push({
                    code: course.code,
                    name: course.name,
                    faculty: course.faculty,
                    faculties: course.faculties || [course.faculty],
                    test: `${testCount}/${course.testSettings.numberOfQuestions}`,
                    exam: `${examCount}/${course.examSettings.numberOfQuestions}`,
                    testReady,
                    examReady
                });
            }
        }

        coursesNotReady.sort((a, b) => a.faculty.localeCompare(b.faculty));

        res.json({
            success: true,
            totalCourses,
            coursesReady,
            coursesNotReady: coursesNotReady.slice(0, 20),
            totalNotReady: coursesNotReady.length,
            totalTestQuestions,
            totalExamQuestions,
            totalUsers: await User.countDocuments(),
            readinessPercentage: totalCourses > 0 ? Math.round((coursesReady / totalCourses) * 100) : 0
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to load dashboard' });
    }
});

// ==================== STATS ====================

router.get('/stats', async (req, res) => {
    try {
        const totalUsers = await User.countDocuments();
        const totalQuestions = await Question.countDocuments();
        const totalTestQuestions = await Question.countDocuments({ mode: 'test' });
        const totalExamQuestions = await Question.countDocuments({ mode: 'exam' });
        const totalCourses = await Course.countDocuments();
        const totalNotifications = await Notification.countDocuments();
        
        res.json({ 
            success: true, 
            totalUsers, 
            totalQuestions,
            totalTestQuestions,
            totalExamQuestions,
            totalCourses, 
            totalNotifications 
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to load stats' });
    }
});

// ==================== USER MANAGEMENT ====================

router.get('/users', async (req, res) => {
    try {
        const users = await User.find()
            .select('-password -securityAnswer')
            .sort({ createdAt: -1 });
        res.json({ success: true, users });
    } catch (error) {
        res.status(500).json({ error: 'Failed to load users' });
    }
});

router.delete('/users/:id', async (req, res) => {
    try {
        await Notification.deleteMany({ user: req.params.id });
        await User.findByIdAndDelete(req.params.id);
        res.json({ success: true, message: 'User deleted permanently' });
    } catch (error) {
        res.status(500).json({ error: 'Failed to delete user' });
    }
});

router.put('/users/:id/toggle-admin', async (req, res) => {
    try {
        const user = await User.findById(req.params.id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        user.isAdmin = !user.isAdmin;
        await user.save();
        
        res.json({ 
            success: true, 
            message: `${user.username} is now ${user.isAdmin ? 'an admin' : 'a regular user'}`,
            isAdmin: user.isAdmin
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to toggle admin' });
    }
});

// ==================== NOTIFICATIONS ====================

router.post('/notifications/test', async (req, res) => {
    try {
        const { title, message, type } = req.body;
        const notification = await Notification.create({
            user: req.user._id,
            title: title || 'Test Notification',
            message: message || 'This is a test notification.',
            type: type || 'info'
        });
        res.status(201).json({ success: true, notification });
    } catch (error) {
        res.status(500).json({ error: 'Failed to send test notification' });
    }
});

router.post('/notifications/global', async (req, res) => {
    try {
        const { title, message, type } = req.body;
        
        const users = await User.find({}, '_id');
        
        const notifications = users.map(user => ({
            user: user._id,
            title: title || '📢 Platform Announcement',
            message: message || 'New update available!',
            type: type || 'update',
            isGlobal: true
        }));
        
        if (notifications.length > 0) {
            await Notification.insertMany(notifications);
        }
        
        console.log(`🌍 Global notification sent to ${notifications.length} users`);
        res.status(201).json({ 
            success: true, 
            message: `Notification sent to ${notifications.length} users`,
            recipientCount: notifications.length
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to send global notification' });
    }
});

module.exports = router;
