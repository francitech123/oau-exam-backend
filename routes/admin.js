const express = require('express');
const router = express.Router();
const Question = require('../models/Question');
const Course = require('../models/Course');
const User = require('../models/User');
const Notification = require('../models/Notification');
const Score = require('../models/Score');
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
            success: true,
            faculty,
            level,
            firstSemester: firstSemester.map(c => ({
                code: c.code,
                name: c.name,
                testSettings: c.testSettings,
                examSettings: c.examSettings,
                mode: c.mode,
                theme: c.theme || {},
                allowCalculator: c.allowCalculator || false
            })),
            secondSemester: secondSemester.map(c => ({
                code: c.code,
                name: c.name,
                testSettings: c.testSettings,
                examSettings: c.examSettings,
                mode: c.mode,
                theme: c.theme || {},
                allowCalculator: c.allowCalculator || false
            }))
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
        const testCount = await Question.countDocuments({ 
            courseCode: course.code, 
            mode: { $in: ['test', 'both'] }, 
            isActive: true 
        });
        const examCount = await Question.countDocuments({ 
            courseCode: course.code, 
            mode: { $in: ['exam', 'both'] }, 
            isActive: true 
        });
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
                theme: course.theme || {},
                allowCalculator: course.allowCalculator || false,
                testSettings: course.testSettings,
                examSettings: course.examSettings,
                questionCounts: { test: testCount, exam: examCount },
                testReady: testCount >= course.testSettings.numberOfQuestions,
                examReady: examCount >= course.examSettings.numberOfQuestions
            }
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get available levels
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
        const questions = await Question.find({ 
            courseCode: courseCode.toUpperCase(), 
            mode: { $in: [mode, 'both'] }, 
            isActive: true 
        }).select('-createdBy -__v').limit(limit).sort({ createdAt: -1 });
        res.json({
            success: true,
            questions,
            courseSettings: {
                mode,
                totalAvailable: await Question.countDocuments({ 
                    courseCode: courseCode.toUpperCase(), 
                    mode: { $in: [mode, 'both'] }, 
                    isActive: true 
                }),
                required: limit,
                timeLimit: mode === 'test' ? course.testSettings.timeLimit : course.examSettings.timeLimit,
                courseName: course.name,
                allowCalculator: course.allowCalculator || false
            }
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch questions' });
    }
});

// Get random questions for exam/test
router.get('/random-questions/:courseCode/:mode', async (req, res) => {
    try {
        const { courseCode, mode } = req.params;
        const course = await Course.findOne({ code: courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        const limit = mode === 'test' ? course.testSettings.numberOfQuestions : course.examSettings.numberOfQuestions;
        const allQuestions = await Question.find({ 
            courseCode: courseCode.toUpperCase(), 
            mode: { $in: [mode, 'both'] }, 
            isActive: true 
        }).select('-createdBy -__v');
        if (allQuestions.length < limit) {
            return res.status(400).json({ 
                error: `Not enough questions. Available: ${allQuestions.length}, Required: ${limit}`,
                available: allQuestions.length,
                required: limit 
            });
        }
        const shuffled = [...allQuestions];
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        const selected = shuffled.slice(0, limit);
        res.json({
            success: true,
            questions: selected,
            courseSettings: {
                mode,
                required: limit,
                timeLimit: mode === 'test' ? course.testSettings.timeLimit : course.examSettings.timeLimit,
                totalAvailable: allQuestions.length,
                allowCalculator: course.allowCalculator || false
            }
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get course settings
router.get('/course-settings/:courseCode', async (req, res) => {
    try {
        const course = await Course.findOne({ code: req.params.courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        res.json({
            success: true,
            course: {
                code: course.code,
                name: course.name,
                faculty: course.faculty,
                faculties: course.faculties || [],
                mode: course.mode,
                theme: course.theme || {},
                allowCalculator: course.allowCalculator || false,
                testSettings: course.testSettings,
                examSettings: course.examSettings
            }
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Check question count
router.get('/questions/check/:courseCode', async (req, res) => {
    try {
        const courseCode = req.params.courseCode.toUpperCase();
        const testCount = await Question.countDocuments({ 
            courseCode, 
            mode: { $in: ['test', 'both'] }, 
            isActive: true 
        });
        const examCount = await Question.countDocuments({ 
            courseCode, 
            mode: { $in: ['exam', 'both'] }, 
            isActive: true 
        });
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

// ==================== DUPLICATE DETECTION ====================

function calculateSimilarity(str1, str2) {
    const stopWords = ['the','is','a','an','of','in','to','and','or','for','on','at','by','what','which','are','does','not','this','that','with','from'];
    const words1 = str1.split(/\s+/).filter(w => !stopWords.includes(w) && w.length > 1);
    const words2 = str2.split(/\s+/).filter(w => !stopWords.includes(w) && w.length > 1);
    if (words1.length === 0 || words2.length === 0) return 0;
    const set1 = new Set(words1);
    const set2 = new Set(words2);
    let matches = 0;
    for (const word of set1) { if (set2.has(word)) matches++; }
    const union = new Set([...set1, ...set2]).size;
    const wordSimilarity = (matches / union) * 100;
    const maxLen = Math.max(str1.length, str2.length);
    function editDistance(a, b) {
        const matrix = [];
        for (let i = 0; i <= b.length; i++) matrix[i] = [i];
        for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
        for (let i = 1; i <= b.length; i++) {
            for (let j = 1; j <= a.length; j++) {
                if (b.charAt(i - 1) === a.charAt(j - 1)) matrix[i][j] = matrix[i - 1][j - 1];
                else matrix[i][j] = Math.min(matrix[i - 1][j - 1] + 1, matrix[i][j - 1] + 1, matrix[i - 1][j] + 1);
            }
        }
        return matrix[b.length][a.length];
    }
    const levenshtein = maxLen > 0 ? (1 - editDistance(str1, str2) / maxLen) * 100 : 100;
    return (wordSimilarity * 0.6) + (levenshtein * 0.4);
}

// Check for duplicate questions
router.post('/questions/check-duplicate', async (req, res) => {
    try {
        const { courseCode, text } = req.body;
        if (!courseCode || !text) return res.status(400).json({ error: 'courseCode and text required' });
        const existingQuestions = await Question.find({ 
            courseCode: courseCode.toUpperCase(), 
            isActive: true 
        }).select('text');
        const newText = text.toLowerCase().trim();
        const duplicates = [];
        for (const q of existingQuestions) {
            const existingText = q.text.toLowerCase().trim();
            const similarity = calculateSimilarity(newText, existingText);
            if (similarity >= 70) {
                duplicates.push({
                    questionId: q._id,
                    text: q.text.substring(0, 100) + '...',
                    similarity: Math.round(similarity)
                });
            }
        }
        res.json({
            success: true,
            isDuplicate: duplicates.length > 0,
            duplicates,
            message: duplicates.length > 0 ? `⚠️ Found ${duplicates.length} similar question(s)` : '✅ No duplicates found'
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Validate bulk questions JSON
router.post('/questions/validate-bulk', async (req, res) => {
    try {
        const { questions, courseCode } = req.body;
        if (!questions) return res.json({ valid: false, error: 'No questions provided', issues: [] });
        let parsed;
        try {
            parsed = typeof questions === 'string' ? JSON.parse(questions) : questions;
        } catch (e) {
            return res.json({ 
                valid: false, 
                error: 'Invalid JSON format: ' + e.message, 
                issues: [{ type: 'parse_error', message: e.message }] 
            });
        }
        if (!Array.isArray(parsed)) return res.json({ valid: false, error: 'Questions must be a JSON array', issues: [] });
        if (parsed.length < 1) return res.json({ valid: false, error: 'At least 1 question required', issues: [] });
        const issues = [];
        const duplicates = [];
        let validCount = 0;
        const existingQuestions = courseCode ? 
            await Question.find({ courseCode: courseCode.toUpperCase(), isActive: true }).select('text') : [];
        for (let i = 0; i < parsed.length; i++) {
            const q = parsed[i];
            const qNum = i + 1;
            if (!q.text || typeof q.text !== 'string' || q.text.trim().length < 5) {
                issues.push({ index: i, questionNum: qNum, type: 'missing_text', message: `Question ${qNum}: Missing or too short text` });
                continue;
            }
            if (!q.options || !Array.isArray(q.options) || q.options.length < 2) {
                issues.push({ index: i, questionNum: qNum, type: 'missing_options', message: `Question ${qNum}: Must have at least 2 options` });
                continue;
            }
            if (q.correctOption === undefined || q.correctOption === null || typeof q.correctOption !== 'number' || q.correctOption < 0 || q.correctOption >= q.options.length) {
                issues.push({ index: i, questionNum: qNum, type: 'invalid_answer', message: `Question ${qNum}: correctOption must be 0-${q.options.length - 1}` });
                continue;
            }
            if (existingQuestions.length > 0) {
                const newText = q.text.toLowerCase().trim();
                for (const existing of existingQuestions) {
                    const similarity = calculateSimilarity(newText, existing.text.toLowerCase().trim());
                    if (similarity >= 70) {
                        duplicates.push({
                            index: i,
                            questionNum: qNum,
                            text: q.text.substring(0, 80),
                            existingText: existing.text.substring(0, 80),
                            similarity: Math.round(similarity)
                        });
                        break;
                    }
                }
            }
            validCount++;
        }
        res.json({
            valid: issues.length === 0 && duplicates.length === 0,
            totalQuestions: parsed.length,
            validCount,
            issueCount: issues.length,
            duplicateCount: duplicates.length,
            issues: issues.slice(0, 20),
            duplicates: duplicates.slice(0, 20),
            message: issues.length === 0 && duplicates.length === 0 ? 
                `✅ All ${validCount} questions valid` : 
                `⚠️ ${issues.length} issue(s), ${duplicates.length} duplicate(s)`
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== QUESTION BANK ====================

// Get question bank with pagination
router.get('/question-bank/:courseCode', async (req, res) => {
    try {
        const { courseCode } = req.params;
        const { mode, page = 1, limit = 50 } = req.query;
        const filter = { courseCode: courseCode.toUpperCase(), isActive: true };
        if (mode) filter.mode = { $in: [mode, 'both'] };
        const total = await Question.countDocuments(filter);
        const questions = await Question.find(filter)
            .select('-__v')
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(parseInt(limit));
        const testCount = await Question.countDocuments({ 
            courseCode: courseCode.toUpperCase(), 
            mode: { $in: ['test', 'both'] }, 
            isActive: true 
        });
        const examCount = await Question.countDocuments({ 
            courseCode: courseCode.toUpperCase(), 
            mode: { $in: ['exam', 'both'] }, 
            isActive: true 
        });
        const course = await Course.findOne({ code: courseCode.toUpperCase() });
        res.json({
            success: true,
            courseCode,
            questions,
            pagination: { 
                page: parseInt(page), 
                limit: parseInt(limit), 
                total, 
                pages: Math.ceil(total / limit) 
            },
            summary: {
                test: { available: testCount, required: course?.testSettings?.numberOfQuestions || 20 },
                exam: { available: examCount, required: course?.examSettings?.numberOfQuestions || 40 }
            }
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== QUESTION MANAGEMENT ====================

// Add single question
router.post('/questions', async (req, res) => {
    try {
        const { courseCode, mode, text, options, correctOption, hint, explanation } = req.body;
        if (!courseCode || !text || !options || correctOption === undefined) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        const question = await Question.create({
            courseCode: courseCode.trim().toUpperCase(),
            mode: mode || 'both',
            text: text.trim(),
            options: options.map(o => o.trim()),
            correctOption,
            hint: hint || '',
            explanation: explanation || '',
            createdBy: req.user._id,
            isApproved: true,
            isActive: true
        });
        res.status(201).json({ success: true, question });
    } catch (error) {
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
        if (!course) return res.status(404).json({ error: 'Course not found' });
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
            mode: { $in: ['test', 'both'] }, 
            isActive: true 
        });
        res.status(201).json({ 
            success: true, 
            question,
            progress: `${testCount}/${course.testSettings.numberOfQuestions}`,
            warning: testCount < course.testSettings.numberOfQuestions ? 'Need more test questions' : 'Complete'
        });
    } catch (error) {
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
        if (!course) return res.status(404).json({ error: 'Course not found' });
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
            mode: { $in: ['exam', 'both'] }, 
            isActive: true 
        });
        res.status(201).json({ 
            success: true, 
            question,
            progress: `${examCount}/${course.examSettings.numberOfQuestions}`,
            warning: examCount < course.examSettings.numberOfQuestions ? 'Need more exam questions' : 'Complete'
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to add exam question' });
    }
});

// Bulk add questions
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
                await Question.create({
                    courseCode: q.courseCode.toUpperCase(),
                    mode: q.mode || 'both',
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
            } catch(e) { errors.push(e.message); failed++; }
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

// Update question
router.put('/questions/:id', async (req, res) => {
    try {
        const { text, options, correctOption, hint, explanation, mode } = req.body;
        const updateData = {};
        if (text) updateData.text = text;
        if (options) updateData.options = options;
        if (correctOption !== undefined) updateData.correctOption = correctOption;
        if (hint !== undefined) updateData.hint = hint;
        if (explanation !== undefined) updateData.explanation = explanation;
        if (mode) updateData.mode = mode;
        const question = await Question.findByIdAndUpdate(req.params.id, updateData, { new: true });
        if (!question) return res.status(404).json({ error: 'Question not found' });
        res.json({ success: true, question });
    } catch (error) {
        res.status(500).json({ error: error.message });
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

// Bulk delete questions
router.post('/questions/delete-bulk', async (req, res) => {
    try {
        const { questionIds } = req.body;
        if (!Array.isArray(questionIds) || questionIds.length === 0) {
            return res.status(400).json({ error: 'Provide questionIds array' });
        }
        const result = await Question.deleteMany({ _id: { $in: questionIds } });
        res.json({ success: true, deleted: result.deletedCount });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get question statistics per course
router.get('/questions/stats/:courseCode', async (req, res) => {
    try {
        const course = await Course.findOne({ code: req.params.courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        const testCount = await Question.countDocuments({ 
            courseCode: req.params.courseCode.toUpperCase(), 
            mode: { $in: ['test', 'both'] }, 
            isActive: true 
        });
        const examCount = await Question.countDocuments({ 
            courseCode: req.params.courseCode.toUpperCase(), 
            mode: { $in: ['exam', 'both'] }, 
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

// Get all courses
router.get('/courses', async (req, res) => {
    try {
        const courses = await Course.find().sort({ faculty: 1, code: 1 });
        const enrichedCourses = await Promise.all(courses.map(async (course) => {
            const testCount = await Question.countDocuments({ 
                courseCode: course.code, 
                mode: { $in: ['test', 'both'] }, 
                isActive: true 
            });
            const examCount = await Question.countDocuments({ 
                courseCode: course.code, 
                mode: { $in: ['exam', 'both'] }, 
                isActive: true 
            });
            return { ...course.toObject(), questionCounts: { test: testCount, exam: examCount } };
        }));
        res.json({ success: true, courses: enrichedCourses });
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch courses' });
    }
});

// Add or update course
router.post('/courses', async (req, res) => {
    try {
        const { 
            code, name, faculties, semester, level, mode,
            testNumberOfQuestions, testTimeLimit,
            examNumberOfQuestions, examTimeLimit,
            theme, allowCalculator 
        } = req.body;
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
                allowCalculator: allowCalculator || false,
                theme: theme || { 
                    gradient: 'linear-gradient(135deg, #1e3a8a, #3b82f6)', 
                    icon: 'fa-file-alt', 
                    textColor: '#ffffff' 
                },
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
        res.status(201).json({ success: true, course });
    } catch (error) {
        res.status(500).json({ error: 'Failed to save course' });
    }
});

// Add course with questions
router.post('/courses/with-questions', async (req, res) => {
    try {
        const { 
            code, name, faculties, semester, level, mode,
            testNumberOfQuestions, testTimeLimit,
            examNumberOfQuestions, examTimeLimit,
            theme, allowCalculator, questions 
        } = req.body;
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
                allowCalculator: allowCalculator || false,
                theme: theme || { 
                    gradient: 'linear-gradient(135deg, #1e3a8a, #3b82f6)', 
                    icon: 'fa-file-alt', 
                    textColor: '#ffffff' 
                },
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
        let questionsAdded = 0, questionsFailed = 0;
        const errors = [];
        if (questions && Array.isArray(questions)) {
            for (const q of questions) {
                try {
                    await Question.create({
                        courseCode: code.trim().toUpperCase(),
                        mode: q.mode || 'both',
                        text: q.text.trim(),
                        options: q.options.map(o => typeof o === 'string' ? o.trim() : o),
                        correctOption: q.correctOption,
                        hint: q.hint || '',
                        explanation: q.explanation || '',
                        createdBy: req.user._id,
                        isApproved: true,
                        isActive: true
                    });
                    questionsAdded++;
                } catch(e) {
                    questionsFailed++;
                    if (errors.length < 5) errors.push(e.message);
                }
            }
        }
        res.status(201).json({
            success: true,
            course,
            questionsAdded,
            questionsFailed,
            errors: errors.slice(0, 5),
            message: `✅ ${course.code} created • ${questionsAdded} questions added`
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Update course settings
router.put('/courses/:code/settings', async (req, res) => {
    try {
        const { mode, testSettings, examSettings, faculties, theme, allowCalculator } = req.body;
        const updateData = {};
        if (mode) updateData.mode = mode;
        if (testSettings) updateData.testSettings = testSettings;
        if (examSettings) updateData.examSettings = examSettings;
        if (faculties) { updateData.faculties = faculties; updateData.faculty = faculties[0]; }
        if (theme) updateData.theme = theme;
        if (allowCalculator !== undefined) updateData.allowCalculator = allowCalculator;
        const course = await Course.findOneAndUpdate(
            { code: req.params.code.toUpperCase() },
            updateData,
            { new: true }
        );
        if (!course) return res.status(404).json({ error: 'Course not found' });
        res.json({ success: true, course });
    } catch (error) {
        res.status(500).json({ error: 'Failed to update settings' });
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

// ==================== SEED ALL COURSES ====================

router.post('/seed-courses', async (req, res) => {
    try {
        const allCourses = [
            { code: 'AGR 101', name: 'Intro to Agriculture', faculties: ['Agriculture'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #15803d, #22c55e)', icon: 'fa-seedling', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'AGR 102', name: 'Crop Production', faculties: ['Agriculture'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #166534, #16a34a)', icon: 'fa-wheat-awn', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'AGR 103', name: 'Soil Science', faculties: ['Agriculture'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #854d0e, #a16207)', icon: 'fa-mountain', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'AGR 104', name: 'Animal Husbandry', faculties: ['Agriculture'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #78350f, #b45309)', icon: 'fa-cow', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'ENG 101', name: 'Intro to Literature', faculties: ['Arts'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #7c3aed, #a78bfa)', icon: 'fa-book-open', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'ENG 102', name: 'Advanced Literature', faculties: ['Arts'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #6d28d9, #8b5cf6)', icon: 'fa-book', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'PHL 101', name: 'Intro to Philosophy', faculties: ['Arts'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #4c1d95, #7c3aed)', icon: 'fa-brain', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'PHL 102', name: 'Logic & Critical Thinking', faculties: ['Arts'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #5b21b6, #8b5cf6)', icon: 'fa-puzzle-piece', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'HIS 101', name: 'History of Nigeria', faculties: ['Arts'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #92400e, #d97706)', icon: 'fa-landmark', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'HIS 102', name: 'World History', faculties: ['Arts'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #b45309, #f59e0b)', icon: 'fa-globe', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'JIL 101', name: 'Legal Methods', faculties: ['Law'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #0f172a, #1e3a8a)', icon: 'fa-scale-balanced', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'JIL 102', name: 'Constitutional Law', faculties: ['Law'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #1e293b, #1e40af)', icon: 'fa-gavel', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'PIL 101', name: 'Public Intl Law', faculties: ['Law'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #0f172a, #2563eb)', icon: 'fa-globe-americas', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'PIL 102', name: 'Private Intl Law', faculties: ['Law'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #172554, #1d4ed8)', icon: 'fa-handshake', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'BIO 101', name: 'General Biology I', faculties: ['Science', 'Pharmacy', 'Basic Medical Sciences', 'Clinical Sciences', 'Dentistry'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #14532d, #22c55e)', icon: 'fa-dna', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'BIO 102', name: 'General Biology II', faculties: ['Science', 'Pharmacy', 'Basic Medical Sciences', 'Clinical Sciences', 'Dentistry'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #166534, #16a34a)', icon: 'fa-leaf', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'CHM 101', name: 'General Chemistry I', faculties: ['Science', 'Pharmacy', 'Technology', 'Basic Medical Sciences', 'Clinical Sciences', 'Dentistry'], semester: 'first', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #701a75, #c026d3)', icon: 'fa-flask-vial', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'CHM 102', name: 'General Chemistry II', faculties: ['Science', 'Pharmacy', 'Technology', 'Basic Medical Sciences', 'Clinical Sciences', 'Dentistry'], semester: 'second', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #86198f, #d946ef)', icon: 'fa-flask', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'MTH 101', name: 'Elementary Math I', faculties: ['Science', 'Pharmacy', 'Technology', 'Computing', 'Basic Medical Sciences', 'Clinical Sciences', 'Dentistry'], semester: 'first', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #1e3a8a, #3b82f6)', icon: 'fa-calculator', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 15, timeLimit: 10 }, examSettings: { numberOfQuestions: 30, timeLimit: 25 } },
            { code: 'MTH 102', name: 'Elementary Math II', faculties: ['Science', 'Pharmacy', 'Technology', 'Computing', 'Basic Medical Sciences', 'Clinical Sciences', 'Dentistry'], semester: 'second', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #1e40af, #60a5fa)', icon: 'fa-square-root-variable', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 15, timeLimit: 10 }, examSettings: { numberOfQuestions: 30, timeLimit: 25 } },
            { code: 'PHY 101', name: 'General Physics I', faculties: ['Science', 'Technology', 'Computing'], semester: 'first', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #0c4a6e, #0ea5e9)', icon: 'fa-atom', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'PHY 102', name: 'General Physics II', faculties: ['Science', 'Technology', 'Computing'], semester: 'second', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #164e63, #22d3ee)', icon: 'fa-magnet', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'PHY 103', name: 'Physics for Life Sci I', faculties: ['Science', 'Pharmacy', 'Basic Medical Sciences', 'Clinical Sciences', 'Dentistry'], semester: 'first', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #155e75, #06b6d4)', icon: 'fa-wave-square', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'PHY 104', name: 'Physics for Life Sci II', faculties: ['Science', 'Pharmacy', 'Basic Medical Sciences', 'Clinical Sciences', 'Dentistry'], semester: 'second', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #0e7490, #67e8f9)', icon: 'fa-radiation', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'ECO 101', name: 'Principles of Economics', faculties: ['Social Sciences', 'Administration'], semester: 'first', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #713f12, #ca8a04)', icon: 'fa-chart-line', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'ECO 102', name: 'Microeconomics', faculties: ['Social Sciences', 'Administration'], semester: 'second', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #854d0e, #eab308)', icon: 'fa-chart-pie', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'POL 101', name: 'Intro to Politics', faculties: ['Social Sciences'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #991b1b, #ef4444)', icon: 'fa-flag', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'POL 102', name: 'Nigerian Government', faculties: ['Social Sciences'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #7f1d1d, #dc2626)', icon: 'fa-building-columns', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'SOC 101', name: 'Intro to Sociology', faculties: ['Social Sciences'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #4a044e, #a21caf)', icon: 'fa-people-group', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'SOC 102', name: 'Social Institutions', faculties: ['Social Sciences'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #6b21a8, #c026d3)', icon: 'fa-users-gear', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'PSY 101', name: 'Intro to Psychology', faculties: ['Social Sciences'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #831843, #db2777)', icon: 'fa-brain', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'PSY 102', name: 'Developmental Psych', faculties: ['Social Sciences'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #9d174d, #ec4899)', icon: 'fa-comments', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'EDU 101', name: 'Foundations of Education', faculties: ['Education'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #1e3a8a, #6366f1)', icon: 'fa-chalkboard-teacher', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'EDU 102', name: 'Educational Psychology', faculties: ['Education'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #3730a3, #818cf8)', icon: 'fa-brain', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'EDC 101', name: 'Curriculum Studies', faculties: ['Education'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #312e81, #6366f1)', icon: 'fa-book-open', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'EDC 102', name: 'Instructional Methods', faculties: ['Education'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #4338ca, #8b5cf6)', icon: 'fa-chalkboard', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'EDP 101', name: 'Educational Planning', faculties: ['Education'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #1d4ed8, #60a5fa)', icon: 'fa-clipboard-list', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'EDP 102', name: 'Educational Admin', faculties: ['Education'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #2563eb, #93c5fd)', icon: 'fa-building', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'PCY 101', name: 'Intro to Pharmacy', faculties: ['Pharmacy'], semester: 'first', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #064e3b, #10b981)', icon: 'fa-capsules', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'PCY 102', name: 'Pharmacy Practice', faculties: ['Pharmacy'], semester: 'second', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #065f46, #34d399)', icon: 'fa-prescription', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'GET 101', name: 'Engineering Drawing I', faculties: ['Technology'], semester: 'first', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #1e293b, #475569)', icon: 'fa-draw-polygon', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'GET 102', name: 'Engineering Drawing II', faculties: ['Technology'], semester: 'second', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #334155, #64748b)', icon: 'fa-compass-drafting', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'BUS 101', name: 'Intro to Business', faculties: ['Administration'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #0f172a, #1e40af)', icon: 'fa-briefcase', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'BUS 102', name: 'Business Environment', faculties: ['Administration'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #1e293b, #2563eb)', icon: 'fa-building', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'ACC 101', name: 'Principles of Accounting', faculties: ['Administration'], semester: 'first', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #1e293b, #0891b2)', icon: 'fa-calculator', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'ACC 102', name: 'Financial Accounting', faculties: ['Administration'], semester: 'second', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #0f172a, #06b6d4)', icon: 'fa-file-invoice-dollar', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'ARC 101', name: 'Architectural Design', faculties: ['Environmental Design and Management'], semester: 'first', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #292524, #78716c)', icon: 'fa-building', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'ARC 102', name: 'Building Technology', faculties: ['Environmental Design and Management'], semester: 'second', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #44403c, #a8a29e)', icon: 'fa-hammer', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'URP 101', name: 'Urban Planning', faculties: ['Environmental Design and Management'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #1e293b, #475569)', icon: 'fa-city', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'URP 102', name: 'Regional Planning', faculties: ['Environmental Design and Management'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #334155, #64748b)', icon: 'fa-map', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'QSV 101', name: 'Quantity Surveying', faculties: ['Environmental Design and Management'], semester: 'first', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #1e293b, #0369a1)', icon: 'fa-ruler-combined', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'QSV 102', name: 'Construction Technology', faculties: ['Environmental Design and Management'], semester: 'second', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #0f172a, #0284c7)', icon: 'fa-hard-hat', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'ANA 101', name: 'Human Anatomy', faculties: ['Basic Medical Sciences'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #7f1d1d, #dc2626)', icon: 'fa-bone', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'ANA 102', name: 'Gross Anatomy', faculties: ['Basic Medical Sciences'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #991b1b, #ef4444)', icon: 'fa-skeleton', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'PHS 101', name: 'Physiology', faculties: ['Basic Medical Sciences'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #701a75, #c026d3)', icon: 'fa-heart-pulse', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'PHS 102', name: 'Systems Physiology', faculties: ['Basic Medical Sciences'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #86198f, #d946ef)', icon: 'fa-lungs', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'BCH 101', name: 'Biochemistry', faculties: ['Basic Medical Sciences'], semester: 'first', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #064e3b, #10b981)', icon: 'fa-vial', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'BCH 102', name: 'Metabolism', faculties: ['Basic Medical Sciences'], semester: 'second', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #065f46, #34d399)', icon: 'fa-microscope', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'MED 101', name: 'Intro to Medicine', faculties: ['Clinical Sciences'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #1e3a8a, #3b82f6)', icon: 'fa-stethoscope', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 30, timeLimit: 25 }, examSettings: { numberOfQuestions: 60, timeLimit: 45 } },
            { code: 'MED 102', name: 'Clinical Methods', faculties: ['Clinical Sciences'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #1e40af, #60a5fa)', icon: 'fa-user-doctor', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 30, timeLimit: 25 }, examSettings: { numberOfQuestions: 60, timeLimit: 45 } },
            { code: 'SUR 101', name: 'Principles of Surgery', faculties: ['Clinical Sciences'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #1e293b, #475569)', icon: 'fa-scalpel', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 30, timeLimit: 25 }, examSettings: { numberOfQuestions: 60, timeLimit: 45 } },
            { code: 'SUR 102', name: 'Surgical Techniques', faculties: ['Clinical Sciences'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #334155, #64748b)', icon: 'fa-kit-medical', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 30, timeLimit: 25 }, examSettings: { numberOfQuestions: 60, timeLimit: 45 } },
            { code: 'OBS 101', name: 'Obstetrics', faculties: ['Clinical Sciences'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #831843, #db2777)', icon: 'fa-baby', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 30, timeLimit: 25 }, examSettings: { numberOfQuestions: 60, timeLimit: 45 } },
            { code: 'OBS 102', name: 'Gynecology', faculties: ['Clinical Sciences'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #9d174d, #ec4899)', icon: 'fa-female', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 30, timeLimit: 25 }, examSettings: { numberOfQuestions: 60, timeLimit: 45 } },
            { code: 'DEN 101', name: 'Dental Anatomy', faculties: ['Dentistry'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #1e3a8a, #6366f1)', icon: 'fa-tooth', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'DEN 102', name: 'Oral Biology', faculties: ['Dentistry'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #1e40af, #818cf8)', icon: 'fa-teeth', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'ORA 101', name: 'Oral Health', faculties: ['Dentistry'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #3730a3, #8b5cf6)', icon: 'fa-teeth-open', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'ORA 102', name: 'Preventive Dentistry', faculties: ['Dentistry'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #4338ca, #a78bfa)', icon: 'fa-shield-virus', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 40 } },
            { code: 'COS 101', name: 'Intro to Computing', faculties: ['Computing', 'Technology'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #1e293b, #3b82f6)', icon: 'fa-laptop-code', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'COS 102', name: 'Programming Fundamentals', faculties: ['Computing', 'Technology'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #0f172a, #6366f1)', icon: 'fa-code', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'STA 111', name: 'Intro to Statistics I', faculties: ['Computing'], semester: 'first', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #1e3a8a, #8b5cf6)', icon: 'fa-chart-bar', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'STA 112', name: 'Intro to Statistics II', faculties: ['Computing'], semester: 'second', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #1e40af, #a78bfa)', icon: 'fa-table', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'STA 121', name: 'Statistical Methods I', faculties: ['Computing'], semester: 'first', level: '100', allowCalculator: true, theme: { gradient: 'linear-gradient(135deg, #3730a3, #c4b5fd)', icon: 'fa-chart-simple', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 20, timeLimit: 15 }, examSettings: { numberOfQuestions: 40, timeLimit: 30 } },
            { code: 'GST 111', name: 'Use of English I', faculties: ['Agriculture', 'Arts', 'Law', 'Science', 'Social Sciences', 'Education', 'Pharmacy', 'Technology', 'Administration', 'Environmental Design and Management', 'Basic Medical Sciences', 'Clinical Sciences', 'Dentistry', 'Computing', 'General Studies'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #0f172a, #6366f1)', icon: 'fa-language', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 35 } },
            { code: 'GST 112', name: 'Use of English II', faculties: ['Agriculture', 'Arts', 'Law', 'Science', 'Social Sciences', 'Education', 'Pharmacy', 'Technology', 'Administration', 'Environmental Design and Management', 'Basic Medical Sciences', 'Clinical Sciences', 'Dentistry', 'Computing', 'General Studies'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #1e293b, #818cf8)', icon: 'fa-pen-fancy', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 35 } }
        ];
        let count = 0;
        for (const c of allCourses) {
            await Course.findOneAndUpdate(
                { code: c.code },
                { ...c, faculty: c.faculties[0], mode: 'both', isActive: true },
                { upsert: true, new: true }
            );
            count++;
        }
        res.json({ success: true, message: `${count} courses seeded`, totalCourses: count });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== SCORE SUBMISSION ====================

// Submit exam/test score
router.post('/submit-score', async (req, res) => {
    try {
        const { courseCode, mode, answers, questions, timeSpent, score, total, percentage } = req.body;
        const scoreRecord = await Score.create({
            user: req.user._id,
            courseCode,
            mode,
            answers,
            questions,
            timeSpent,
            score,
            total,
            percentage
        });
        const emoji = percentage >= 70 ? '🎉' : percentage >= 50 ? '👍' : '📚';
        const grade = percentage >= 70 ? 'A' : percentage >= 60 ? 'B' : percentage >= 50 ? 'C' : percentage >= 45 ? 'D' : 'F';
        await Notification.create({
            user: req.user._id,
            title: `${emoji} ${mode === 'test' ? 'Test' : 'Exam'} Result`,
            message: `${courseCode}: ${score}/${total} (${percentage}%) - Grade: ${grade}`,
            type: percentage >= 50 ? 'success' : 'warning'
        });
        await User.findByIdAndUpdate(req.user._id, {
            $inc: {
                examsTaken: 1,
                totalStudyTime: Math.floor(timeSpent / 1000)
            }
        });
        res.status(201).json({ success: true, scoreId: scoreRecord._id });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get score by ID
router.get('/score/:scoreId', async (req, res) => {
    try {
        const score = await Score.findById(req.params.scoreId);
        if (!score) return res.status(404).json({ error: 'Score not found' });
        if (score.user.toString() !== req.user._id.toString() && !req.user.isAdmin) {
            return res.status(403).json({ error: 'Not authorized' });
        }
        res.json({ success: true, score });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get my scores
router.get('/my-scores', async (req, res) => {
    try {
        const scores = await Score.find({ user: req.user._id })
            .sort({ createdAt: -1 })
            .limit(50)
            .select('courseCode mode score total percentage timeSpent createdAt');
        res.json({ success: true, scores });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== DASHBOARD ====================

router.get('/dashboard', async (req, res) => {
    try {
        const totalCourses = await Course.countDocuments();
        const courses = await Course.find();
        let totalTestQuestions = 0, totalExamQuestions = 0, coursesReady = 0;
        const coursesNotReady = [];
        for (const course of courses) {
            const testCount = await Question.countDocuments({ 
                courseCode: course.code, 
                mode: { $in: ['test', 'both'] }, 
                isActive: true 
            });
            const examCount = await Question.countDocuments({ 
                courseCode: course.code, 
                mode: { $in: ['exam', 'both'] }, 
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
        const totalTestQuestions = await Question.countDocuments({ mode: { $in: ['test', 'both'] } });
        const totalExamQuestions = await Question.countDocuments({ mode: { $in: ['exam', 'both'] } });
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
        const users = await User.find().select('-password -securityAnswer').sort({ createdAt: -1 });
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
