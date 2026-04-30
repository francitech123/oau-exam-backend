const express = require('express');
const router = express.Router();
const Question = require('../models/Question');
const Course = require('../models/Course');
const User = require('../models/User');
const Notification = require('../models/Notification');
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
        
        const totalQuestions = await Question.countDocuments({ 
            courseCode: course.code, 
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
                questionCounts: { test: totalQuestions, exam: totalQuestions },
                testReady: totalQuestions >= course.testSettings.numberOfQuestions,
                examReady: totalQuestions >= course.examSettings.numberOfQuestions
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

// Get random questions for exam/test (NO mode filter - draws from ALL questions)
router.get('/random-questions/:courseCode/:mode', async (req, res) => {
    try {
        const { courseCode, mode } = req.params;
        const course = await Course.findOne({ code: courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        
        const limit = mode === 'test' 
            ? course.testSettings.numberOfQuestions 
            : course.examSettings.numberOfQuestions;
        
        // Fetch ALL active questions - no mode filter
        const allQuestions = await Question.find({ 
            courseCode: courseCode.toUpperCase(), 
            isActive: true 
        }).select('-createdBy -__v');
        
        if (allQuestions.length < limit) {
            return res.status(400).json({ 
                error: `Not enough questions. Available: ${allQuestions.length}, Required: ${limit}`,
                available: allQuestions.length,
                required: limit 
            });
        }
        
        // Shuffle using Fisher-Yates
        const shuffled = [...allQuestions];
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        
        // Take only required number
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

// Get questions for a course (for viewing in admin panel)
router.get('/questions/:courseCode/:mode', async (req, res) => {
    try {
        const { courseCode, mode } = req.params;
        const course = await Course.findOne({ code: courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        
        const questions = await Question.find({ 
            courseCode: courseCode.toUpperCase(), 
            isActive: true 
        }).select('-createdBy -__v').sort({ createdAt: -1 });
        
        res.json({
            success: true,
            questions,
            courseSettings: {
                mode,
                totalAvailable: questions.length,
                required: mode === 'test' ? course.testSettings.numberOfQuestions : course.examSettings.numberOfQuestions,
                timeLimit: mode === 'test' ? course.testSettings.timeLimit : course.examSettings.timeLimit,
                courseName: course.name,
                allowCalculator: course.allowCalculator || false
            }
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch questions' });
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
        const code = req.params.courseCode.toUpperCase();
        const total = await Question.countDocuments({ courseCode: code, isActive: true });
        const course = await Course.findOne({ code });
        res.json({
            courseCode: code,
            courseName: course ? course.name : 'Unknown',
            testQuestions: total,
            examQuestions: total,
            testRequired: course ? course.testSettings.numberOfQuestions : 0,
            examRequired: course ? course.examSettings.numberOfQuestions : 0,
            testTimer: course ? course.testSettings.timeLimit : 15,
            examTimer: course ? course.examSettings.timeLimit : 30,
            testReady: course ? total >= course.testSettings.numberOfQuestions : false,
            examReady: course ? total >= course.examSettings.numberOfQuestions : false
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
    for (const word of set1) {
        if (set2.has(word)) matches++;
    }
    
    const union = new Set([...set1, ...set2]).size;
    const wordSimilarity = (matches / union) * 100;
    
    const maxLen = Math.max(str1.length, str2.length);
    function editDistance(a, b) {
        const matrix = [];
        for (let i = 0; i <= b.length; i++) matrix[i] = [i];
        for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
        for (let i = 1; i <= b.length; i++) {
            for (let j = 1; j <= a.length; j++) {
                if (b.charAt(i - 1) === a.charAt(j - 1)) {
                    matrix[i][j] = matrix[i - 1][j - 1];
                } else {
                    matrix[i][j] = Math.min(matrix[i - 1][j - 1] + 1, matrix[i][j - 1] + 1, matrix[i - 1][j] + 1);
                }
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
        if (!courseCode || !text) {
            return res.status(400).json({ error: 'courseCode and text required' });
        }
        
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
            message: duplicates.length > 0 
                ? `⚠️ Found ${duplicates.length} similar question(s)` 
                : '✅ No duplicates found'
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Validate bulk questions JSON
router.post('/questions/validate-bulk', async (req, res) => {
    try {
        const { questions, courseCode } = req.body;
        
        if (!questions) {
            return res.json({ valid: false, error: 'No questions provided', issues: [] });
        }
        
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
        
        if (!Array.isArray(parsed)) {
            return res.json({ valid: false, error: 'Questions must be a JSON array', issues: [] });
        }
        
        if (parsed.length < 1) {
            return res.json({ valid: false, error: 'At least 1 question required', issues: [] });
        }
        
        const issues = [];
        const duplicates = [];
        let validCount = 0;
        
        const existingQuestions = courseCode ? 
            await Question.find({ courseCode: courseCode.toUpperCase(), isActive: true }).select('text') : [];
        
        for (let i = 0; i < parsed.length; i++) {
            const q = parsed[i];
            const qNum = i + 1;
            
            // Required fields check
            if (!q.text || typeof q.text !== 'string' || q.text.trim().length < 5) {
                issues.push({ index: i, questionNum: qNum, type: 'missing_text', message: `Question ${qNum}: Missing or too short text` });
                continue;
            }
            if (!q.options || !Array.isArray(q.options) || q.options.length < 2) {
                issues.push({ index: i, questionNum: qNum, type: 'missing_options', message: `Question ${qNum}: Must have at least 2 options` });
                continue;
            }
            if (q.options.length > 6) {
                issues.push({ index: i, questionNum: qNum, type: 'too_many_options', message: `Question ${qNum}: Maximum 6 options` });
                continue;
            }
            if (q.correctOption === undefined || q.correctOption === null || 
                typeof q.correctOption !== 'number' || q.correctOption < 0 || q.correctOption >= q.options.length) {
                issues.push({ index: i, questionNum: qNum, type: 'invalid_answer', message: `Question ${qNum}: correctOption must be 0-${q.options.length - 1}` });
                continue;
            }
            
            // Duplicate check against existing questions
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
            message: issues.length === 0 && duplicates.length === 0 
                ? `✅ All ${validCount} questions valid` 
                : `⚠️ ${issues.length} issue(s), ${duplicates.length} duplicate(s)`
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
        const { page = 1, limit = 50 } = req.query;
        
        const filter = { courseCode: courseCode.toUpperCase(), isActive: true };
        const total = await Question.countDocuments(filter);
        const questions = await Question.find(filter)
            .select('-__v')
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(parseInt(limit));
        
        const totalCount = await Question.countDocuments({ 
            courseCode: courseCode.toUpperCase(), 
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
                test: { available: totalCount, required: course?.testSettings?.numberOfQuestions || 20 },
                exam: { available: totalCount, required: course?.examSettings?.numberOfQuestions || 40 }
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

// ==================== COURSE MANAGEMENT ====================

// Get all courses
router.get('/courses', async (req, res) => {
    try {
        const courses = await Course.find().sort({ faculty: 1, code: 1 });
        const enrichedCourses = await Promise.all(courses.map(async (course) => {
            const totalQuestions = await Question.countDocuments({ 
                courseCode: course.code, 
                isActive: true 
            });
            return { 
                ...course.toObject(), 
                questionCounts: { test: totalQuestions, exam: totalQuestions } 
            };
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
        
        res.status(201).json({ 
            success: true, 
            course,
            message: `✅ ${course.code} saved for ${facultyList.length} faculties`
        });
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
        
        // Create/update course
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
        
        // Add questions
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
        if (faculties) { 
            updateData.faculties = faculties; 
            updateData.faculty = faculties[0]; 
        }
        if (theme) updateData.theme = theme;
        if (allowCalculator !== undefined) updateData.allowCalculator = allowCalculator;
        
        const course = await Course.findOneAndUpdate(
            { code: req.params.code.toUpperCase() },
            updateData,
            { new: true }
        );
        
        if (!course) return res.status(404).json({ error: 'Course not found' });
        res.json({ success: true, course, message: `✅ ${course.code} updated` });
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

// ==================== SEED COURSES ====================

router.post('/seed-courses', async (req, res) => {
    try {
        const allCourses = [
            { code: 'GST 111', name: 'Use of English I', faculties: ['General Studies'], semester: 'first', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #0f172a, #6366f1)', icon: 'fa-language', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 35 } },
            { code: 'GST 112', name: 'Use of English II', faculties: ['General Studies'], semester: 'second', level: '100', allowCalculator: false, theme: { gradient: 'linear-gradient(135deg, #1e293b, #818cf8)', icon: 'fa-pen-fancy', textColor: '#ffffff' }, testSettings: { numberOfQuestions: 25, timeLimit: 20 }, examSettings: { numberOfQuestions: 50, timeLimit: 35 } }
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

// ==================== SUBMIT SCORE ====================

router.post('/submit-score', async (req, res) => {
    try {
        const { courseCode, mode, answers, questions, timeSpent, score, total, percentage } = req.body;
        
        // Update user - increment examsTaken AND push score to scores array
        const user = await User.findByIdAndUpdate(req.user._id, {
            $inc: {
                examsTaken: 1,
                totalStudyTime: Math.floor((timeSpent || 0) / 1000)
            },
            $push: {
                scores: {
                    course: courseCode,
                    score: score,
                    totalQuestions: total,
                    percentage: percentage,
                    mode: mode,
                    date: new Date()
                }
            }
        }, { new: true });
        
        // Create notification with the score
        const emoji = percentage >= 70 ? '🎉' : percentage >= 50 ? '👍' : '📚';
        const grade = percentage >= 70 ? 'A' : percentage >= 60 ? 'B' : percentage >= 50 ? 'C' : percentage >= 45 ? 'D' : 'F';
        await Notification.create({
            user: req.user._id,
            title: `${emoji} ${mode === 'test' ? 'Test' : 'Exam'} Result`,
            message: `${courseCode}: ${score}/${total} (${percentage}%) - Grade: ${grade}`,
            type: percentage >= 50 ? 'success' : 'warning'
        });
        
        // Calculate and update average score on the user
        if (user && user.scores && user.scores.length > 0) {
            let totalPct = 0;
            user.scores.forEach(s => {
                totalPct += (s.percentage !== undefined ? s.percentage : (s.score || 0));
            });
            user.averageScore = Math.round(totalPct / user.scores.length);
            await user.save();
        }
        
        res.status(201).json({ 
            success: true, 
            scoreId: user._id,
            averageScore: user.averageScore,
            totalExams: user.examsTaken
        });
    } catch (error) {
        console.error('Submit score error:', error);
        res.status(500).json({ error: error.message });
    }
});

// ==================== SCORES ====================

router.get('/score/:scoreId', async (req, res) => {
    try {
        const user = await User.findById(req.params.scoreId)
            .select('scores examsTaken averageScore fullName');
        if (!user) return res.status(404).json({ error: 'Not found' });
        res.json({ success: true, score: user });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.get('/my-scores', async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('scores examsTaken averageScore');
        res.json({ 
            success: true, 
            scores: user?.scores || [], 
            examsTaken: user?.examsTaken || 0, 
            averageScore: user?.averageScore || 0 
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== DASHBOARD ====================

router.get('/dashboard', async (req, res) => {
    try {
        const totalCourses = await Course.countDocuments();
        const courses = await Course.find();
        
        let totalQuestions = 0;
        let coursesReady = 0;
        const coursesNotReady = [];
        
        for (const course of courses) {
            const questionCount = await Question.countDocuments({ 
                courseCode: course.code, 
                isActive: true 
            });
            totalQuestions += questionCount;
            
            const testReady = questionCount >= course.testSettings.numberOfQuestions;
            const examReady = questionCount >= course.examSettings.numberOfQuestions;
            const isReady = testReady && examReady;
            
            if (isReady) coursesReady++;
            else {
                coursesNotReady.push({
                    code: course.code,
                    name: course.name,
                    faculty: course.faculty,
                    test: `${questionCount}/${course.testSettings.numberOfQuestions}`,
                    exam: `${questionCount}/${course.examSettings.numberOfQuestions}`,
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
            totalTestQuestions: totalQuestions,
            totalExamQuestions: totalQuestions,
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
        res.json({
            success: true,
            totalUsers: await User.countDocuments(),
            totalQuestions: await Question.countDocuments(),
            totalCourses: await Course.countDocuments(),
            totalNotifications: await Notification.countDocuments()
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
