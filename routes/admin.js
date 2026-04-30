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
            success: true, faculty, level,
            firstSemester: firstSemester.map(c => ({
                code: c.code, name: c.name, testSettings: c.testSettings,
                examSettings: c.examSettings, mode: c.mode, theme: c.theme || {},
                allowCalculator: c.allowCalculator || false
            })),
            secondSemester: secondSemester.map(c => ({
                code: c.code, name: c.name, testSettings: c.testSettings,
                examSettings: c.examSettings, mode: c.mode, theme: c.theme || {},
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
        const totalQ = await Question.countDocuments({ courseCode: course.code, isActive: true });
        res.json({
            success: true,
            course: {
                code: course.code, name: course.name, faculty: course.faculty,
                faculties: course.faculties || [], semester: course.semester,
                level: course.level, mode: course.mode, theme: course.theme || {},
                allowCalculator: course.allowCalculator || false,
                testSettings: course.testSettings, examSettings: course.examSettings,
                questionCounts: { test: totalQ, exam: totalQ },
                testReady: totalQ >= course.testSettings.numberOfQuestions,
                examReady: totalQ >= course.examSettings.numberOfQuestions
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

// Get random questions for exam/test (NO mode filter - draws from all questions)
router.get('/random-questions/:courseCode/:mode', async (req, res) => {
    try {
        const { courseCode, mode } = req.params;
        const course = await Course.findOne({ code: courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        
        const limit = mode === 'test' 
            ? course.testSettings.numberOfQuestions 
            : course.examSettings.numberOfQuestions;
        
        const allQ = await Question.find({ 
            courseCode: courseCode.toUpperCase(), 
            isActive: true 
        }).select('-createdBy -__v');
        
        if (allQ.length < limit) {
            return res.status(400).json({ 
                error: `Not enough questions. Available: ${allQ.length}, Required: ${limit}`,
                available: allQ.length, required: limit 
            });
        }
        
        const shuffled = [...allQ];
        for (let i = shuffled.length - 1; i > 0; i--) { 
            const j = Math.floor(Math.random() * (i + 1)); 
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; 
        }
        
        res.json({ 
            success: true, 
            questions: shuffled.slice(0, limit),
            courseSettings: { 
                mode, 
                required: limit, 
                timeLimit: mode === 'test' ? course.testSettings.timeLimit : course.examSettings.timeLimit,
                totalAvailable: allQ.length, 
                allowCalculator: course.allowCalculator || false 
            }
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get questions for a course (for viewing - same as random but with limit)
router.get('/questions/:courseCode/:mode', async (req, res) => {
    try {
        const { courseCode, mode } = req.params;
        const course = await Course.findOne({ code: courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        
        const limit = mode === 'test' 
            ? course.testSettings.numberOfQuestions 
            : course.examSettings.numberOfQuestions;
        
        const questions = await Question.find({ 
            courseCode: courseCode.toUpperCase(), 
            isActive: true 
        }).select('-createdBy -__v').limit(limit).sort({ createdAt: -1 });
        
        res.json({
            success: true, questions,
            courseSettings: {
                mode,
                totalAvailable: await Question.countDocuments({ 
                    courseCode: courseCode.toUpperCase(), isActive: true 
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

// Get course settings
router.get('/course-settings/:courseCode', async (req, res) => {
    try {
        const course = await Course.findOne({ code: req.params.courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Not found' });
        res.json({
            success: true,
            course: {
                code: course.code, name: course.name, faculty: course.faculty,
                faculties: course.faculties || [], mode: course.mode,
                theme: course.theme || {}, allowCalculator: course.allowCalculator || false,
                testSettings: course.testSettings, examSettings: course.examSettings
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
    const w1 = str1.split(/\s+/).filter(w => !stopWords.includes(w) && w.length > 1);
    const w2 = str2.split(/\s+/).filter(w => !stopWords.includes(w) && w.length > 1);
    if (!w1.length || !w2.length) return 0;
    const s1 = new Set(w1), s2 = new Set(w2);
    let m = 0;
    for (const w of s1) { if (s2.has(w)) m++; }
    const u = new Set([...s1, ...s2]).size;
    const ws = (m / u) * 100;
    const mx = Math.max(str1.length, str2.length);
    function ed(a, b) {
        const mx2 = [];
        for (let i = 0; i <= b.length; i++) mx2[i] = [i];
        for (let j = 0; j <= a.length; j++) mx2[0][j] = j;
        for (let i = 1; i <= b.length; i++) {
            for (let j = 1; j <= a.length; j++) {
                if (b.charAt(i-1) === a.charAt(j-1)) mx2[i][j] = mx2[i-1][j-1];
                else mx2[i][j] = Math.min(mx2[i-1][j-1]+1, mx2[i][j-1]+1, mx2[i-1][j]+1);
            }
        }
        return mx2[b.length][a.length];
    }
    const ls = mx > 0 ? (1 - ed(str1, str2) / mx) * 100 : 100;
    return (ws * 0.6) + (ls * 0.4);
}

// Check for duplicate questions
router.post('/questions/check-duplicate', async (req, res) => {
    try {
        const { courseCode, text } = req.body;
        if (!courseCode || !text) return res.status(400).json({ error: 'Missing fields' });
        const existing = await Question.find({ 
            courseCode: courseCode.toUpperCase(), isActive: true 
        }).select('text');
        const nt = text.toLowerCase().trim();
        const dups = [];
        for (const q of existing) {
            const s = calculateSimilarity(nt, q.text.toLowerCase().trim());
            if (s >= 70) {
                dups.push({ 
                    questionId: q._id, 
                    text: q.text.substring(0, 100) + '...', 
                    similarity: Math.round(s) 
                });
            }
        }
        res.json({
            success: true, 
            isDuplicate: dups.length > 0, 
            duplicates: dups,
            message: dups.length ? `⚠️ ${dups.length} similar` : '✅ No duplicates'
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Validate bulk questions JSON
router.post('/questions/validate-bulk', async (req, res) => {
    try {
        const { questions, courseCode } = req.body;
        if (!questions) return res.json({ valid: false, error: 'No questions', issues: [] });
        
        let parsed;
        try { 
            parsed = typeof questions === 'string' ? JSON.parse(questions) : questions; 
        } catch(e) { 
            return res.json({ 
                valid: false, error: 'Invalid JSON: ' + e.message, 
                issues: [{ type: 'parse_error', message: e.message }] 
            }); 
        }
        
        if (!Array.isArray(parsed)) return res.json({ valid: false, error: 'Must be array', issues: [] });
        
        const issues = [], dups = [];
        let vc = 0;
        const existing = courseCode ? 
            await Question.find({ courseCode: courseCode.toUpperCase(), isActive: true }).select('text') : [];
        
        for (let i = 0; i < parsed.length; i++) {
            const q = parsed[i], n = i + 1;
            if (!q.text || typeof q.text !== 'string' || q.text.trim().length < 5) {
                issues.push({ index: i, questionNum: n, type: 'missing_text', message: `Q${n}: Missing text` });
                continue;
            }
            if (!q.options || !Array.isArray(q.options) || q.options.length < 2) {
                issues.push({ index: i, questionNum: n, type: 'missing_options', message: `Q${n}: Need 2+ options` });
                continue;
            }
            if (q.correctOption === undefined || typeof q.correctOption !== 'number' || q.correctOption < 0 || q.correctOption >= q.options.length) {
                issues.push({ index: i, questionNum: n, type: 'invalid_answer', message: `Q${n}: correctOption 0-${q.options.length-1}` });
                continue;
            }
            if (existing.length) {
                const nt = q.text.toLowerCase().trim();
                for (const ex of existing) {
                    const s = calculateSimilarity(nt, ex.text.toLowerCase().trim());
                    if (s >= 70) {
                        dups.push({
                            index: i, questionNum: n,
                            text: q.text.substring(0, 80),
                            existingText: ex.text.substring(0, 80),
                            similarity: Math.round(s)
                        });
                        break;
                    }
                }
            }
            vc++;
        }
        
        res.json({
            valid: issues.length === 0 && dups.length === 0,
            totalQuestions: parsed.length,
            validCount: vc,
            issueCount: issues.length,
            duplicateCount: dups.length,
            issues: issues.slice(0, 20),
            duplicates: dups.slice(0, 20),
            message: issues.length === 0 && dups.length === 0 ? 
                `✅ ${vc} valid` : `⚠️ ${issues.length} issues, ${dups.length} dups`
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== QUESTION BANK ====================

router.get('/question-bank/:courseCode', async (req, res) => {
    try {
        const { courseCode } = req.params;
        const { page = 1, limit = 50 } = req.query;
        const filter = { courseCode: courseCode.toUpperCase(), isActive: true };
        const total = await Question.countDocuments(filter);
        const questions = await Question.find(filter)
            .select('-__v').sort({ createdAt: -1 })
            .skip((page - 1) * limit).limit(parseInt(limit));
        const totalCount = await Question.countDocuments({ 
            courseCode: courseCode.toUpperCase(), isActive: true 
        });
        const course = await Course.findOne({ code: courseCode.toUpperCase() });
        res.json({
            success: true, courseCode, questions,
            pagination: { 
                page: parseInt(page), limit: parseInt(limit), 
                total, pages: Math.ceil(total / limit) 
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

router.post('/questions', async (req, res) => {
    try {
        const { courseCode, mode, text, options, correctOption, hint, explanation } = req.body;
        if (!courseCode || !text || !options || correctOption === undefined) {
            return res.status(400).json({ error: 'Missing fields' });
        }
        const q = await Question.create({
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
        res.status(201).json({ success: true, question: q });
    } catch (error) {
        res.status(500).json({ error: 'Failed' });
    }
});

router.post('/questions/bulk', async (req, res) => {
    try {
        const { questions } = req.body;
        if (!Array.isArray(questions)) return res.status(400).json({ error: 'Array required' });
        let a = 0, f = 0;
        const errs = [];
        for (const q of questions) {
            try {
                const course = await Course.findOne({ code: q.courseCode.toUpperCase() });
                if (!course) { errs.push(`Course ${q.courseCode} not found`); f++; continue; }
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
                a++;
            } catch(e) { errs.push(e.message); f++; }
        }
        res.status(201).json({ 
            success: true, added: a, failed: f, 
            total: questions.length, errors: errs.slice(0, 5) 
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed' });
    }
});

router.put('/questions/:id', async (req, res) => {
    try {
        const { text, options, correctOption, hint, explanation, mode } = req.body;
        const ud = {};
        if (text) ud.text = text;
        if (options) ud.options = options;
        if (correctOption !== undefined) ud.correctOption = correctOption;
        if (hint !== undefined) ud.hint = hint;
        if (explanation !== undefined) ud.explanation = explanation;
        if (mode) ud.mode = mode;
        const q = await Question.findByIdAndUpdate(req.params.id, ud, { new: true });
        if (!q) return res.status(404).json({ error: 'Not found' });
        res.json({ success: true, question: q });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.delete('/questions/:id', async (req, res) => {
    try {
        await Question.findByIdAndDelete(req.params.id);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Failed' });
    }
});

router.post('/questions/delete-bulk', async (req, res) => {
    try {
        const { questionIds } = req.body;
        if (!Array.isArray(questionIds) || !questionIds.length) {
            return res.status(400).json({ error: 'Array required' });
        }
        const r = await Question.deleteMany({ _id: { $in: questionIds } });
        res.json({ success: true, deleted: r.deletedCount });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== COURSE MANAGEMENT ====================

router.get('/courses', async (req, res) => {
    try {
        const courses = await Course.find().sort({ faculty: 1, code: 1 });
        const enriched = await Promise.all(courses.map(async (c) => {
            const tc = await Question.countDocuments({ courseCode: c.code, isActive: true });
            return { ...c.toObject(), questionCounts: { test: tc, exam: tc } };
        }));
        res.json({ success: true, courses: enriched });
    } catch (error) {
        res.status(500).json({ error: 'Failed' });
    }
});

router.post('/courses', async (req, res) => {
    try {
        const { code, name, faculties, semester, level, mode, testNumberOfQuestions, 
                testTimeLimit, examNumberOfQuestions, examTimeLimit, theme, allowCalculator } = req.body;
        const fl = Array.isArray(faculties) ? faculties : [faculties];
        const course = await Course.findOneAndUpdate(
            { code: code.trim().toUpperCase() },
            {
                code: code.trim().toUpperCase(), name,
                faculty: fl[0] || 'General Studies', faculties: fl,
                semester: semester || 'first', level: level || '100',
                mode: mode || 'both', allowCalculator: allowCalculator || false,
                theme: theme || { 
                    gradient: 'linear-gradient(135deg, #1e3a8a, #3b82f6)', 
                    icon: 'fa-file-alt', textColor: '#fff' 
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
        res.status(500).json({ error: 'Failed' });
    }
});

router.post('/courses/with-questions', async (req, res) => {
    try {
        const { code, name, faculties, semester, level, mode, testNumberOfQuestions, 
                testTimeLimit, examNumberOfQuestions, examTimeLimit, theme, 
                allowCalculator, questions } = req.body;
        const fl = Array.isArray(faculties) ? faculties : [faculties];
        
        const course = await Course.findOneAndUpdate(
            { code: code.trim().toUpperCase() },
            {
                code: code.trim().toUpperCase(), name,
                faculty: fl[0] || 'General Studies', faculties: fl,
                semester: semester || 'first', level: level || '100',
                mode: mode || 'both', allowCalculator: allowCalculator || false,
                theme: theme || { 
                    gradient: 'linear-gradient(135deg, #1e3a8a, #3b82f6)', 
                    icon: 'fa-file-alt', textColor: '#fff' 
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
        
        let qa = 0, qf = 0;
        const errs = [];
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
                    qa++;
                } catch(e) {
                    qf++;
                    if (errs.length < 5) errs.push(e.message);
                }
            }
        }
        
        res.status(201).json({
            success: true, course, questionsAdded: qa, questionsFailed: qf,
            errors: errs.slice(0, 5),
            message: `✅ ${course.code} • ${qa} Qs added`
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.put('/courses/:code/settings', async (req, res) => {
    try {
        const { mode, testSettings, examSettings, faculties, theme, allowCalculator } = req.body;
        const ud = {};
        if (mode) ud.mode = mode;
        if (testSettings) ud.testSettings = testSettings;
        if (examSettings) ud.examSettings = examSettings;
        if (faculties) { ud.faculties = faculties; ud.faculty = faculties[0]; }
        if (theme) ud.theme = theme;
        if (allowCalculator !== undefined) ud.allowCalculator = allowCalculator;
        
        const course = await Course.findOneAndUpdate(
            { code: req.params.code.toUpperCase() }, ud, { new: true }
        );
        if (!course) return res.status(404).json({ error: 'Not found' });
        res.json({ success: true, course });
    } catch (error) {
        res.status(500).json({ error: 'Failed' });
    }
});

router.delete('/courses/:code', async (req, res) => {
    try {
        await Course.findOneAndDelete({ code: req.params.code.toUpperCase() });
        await Question.deleteMany({ courseCode: req.params.code.toUpperCase() });
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Failed' });
    }
});

// ==================== SEED COURSES ====================
router.post('/seed-courses', async (req, res) => {
    try {
        const all = [
            { code:'GST 111', name:'Use of English I', faculties:['General Studies'], semester:'first', level:'100', allowCalculator:false, theme:{gradient:'linear-gradient(135deg,#0f172a,#6366f1)',icon:'fa-language',textColor:'#fff'}, testSettings:{numberOfQuestions:25,timeLimit:20}, examSettings:{numberOfQuestions:50,timeLimit:35} },
            { code:'GST 112', name:'Use of English II', faculties:['General Studies'], semester:'second', level:'100', allowCalculator:false, theme:{gradient:'linear-gradient(135deg,#1e293b,#818cf8)',icon:'fa-pen-fancy',textColor:'#fff'}, testSettings:{numberOfQuestions:25,timeLimit:20}, examSettings:{numberOfQuestions:50,timeLimit:35} }
        ];
        let c = 0;
        for (const x of all) {
            await Course.findOneAndUpdate(
                { code: x.code },
                { ...x, faculty: x.faculties[0], mode: 'both', isActive: true },
                { upsert: true, new: true }
            );
            c++;
        }
        res.json({ success: true, message: `${c} courses seeded` });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== SUBMIT SCORE ====================
router.post('/submit-score', async (req, res) => {
    try {
        const { courseCode, mode, answers, questions, timeSpent, score, total, percentage } = req.body;
        
        // Update user - increment examsTaken and push score to scores array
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
        
        // Create notification
        const emoji = percentage >= 70 ? '🎉' : percentage >= 50 ? '��' : '📚';
        const grade = percentage >= 70 ? 'A' : percentage >= 60 ? 'B' : percentage >= 50 ? 'C' : percentage >= 45 ? 'D' : 'F';
        await Notification.create({
            user: req.user._id,
            title: `${emoji} ${mode === 'test' ? 'Test' : 'Exam'} Result`,
            message: `${courseCode}: ${score}/${total} (${percentage}%) - Grade: ${grade}`,
            type: percentage >= 50 ? 'success' : 'warning'
        });
        
        // Calculate new average score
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

// ==================== SCORES & DASHBOARD ====================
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

router.get('/dashboard', async (req, res) => {
    try {
        const courses = await Course.find();
        let ttq = 0, cr = 0;
        const cnr = [];
        for (const c of courses) {
            const tc = await Question.countDocuments({ courseCode: c.code, isActive: true });
            ttq += tc;
            const tr = tc >= c.testSettings.numberOfQuestions;
            const er = tc >= c.examSettings.numberOfQuestions;
            if (tr && er) cr++;
            else cnr.push({
                code: c.code, name: c.name, faculty: c.faculty,
                test: `${tc}/${c.testSettings.numberOfQuestions}`,
                exam: `${tc}/${c.examSettings.numberOfQuestions}`,
                testReady: tr, examReady: er
            });
        }
        cnr.sort((a, b) => a.faculty.localeCompare(b.faculty));
        res.json({
            success: true, totalCourses: courses.length, coursesReady: cr,
            coursesNotReady: cnr.slice(0, 20), totalNotReady: cnr.length,
            totalTestQuestions: ttq, totalExamQuestions: ttq,
            totalUsers: await User.countDocuments(),
            readinessPercentage: courses.length > 0 ? Math.round((cr / courses.length) * 100) : 0
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed' });
    }
});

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
        res.status(500).json({ error: 'Failed' });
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
        res.status(500).json({ error: 'Failed' });
    }
});

router.delete('/users/:id', async (req, res) => {
    try {
        await Notification.deleteMany({ user: req.params.id });
        await User.findByIdAndDelete(req.params.id);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Failed' });
    }
});

router.put('/users/:id/toggle-admin', async (req, res) => {
    try {
        const u = await User.findById(req.params.id);
        if (!u) return res.status(404).json({ error: 'Not found' });
        u.isAdmin = !u.isAdmin;
        await u.save();
        res.json({ 
            success: true, 
            message: `${u.username} is now ${u.isAdmin ? 'admin' : 'user'}` 
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed' });
    }
});

// ==================== NOTIFICATIONS ====================
router.post('/notifications/test', async (req, res) => {
    try {
        const n = await Notification.create({
            user: req.user._id,
            title: req.body.title || 'Test',
            message: req.body.message || 'Test',
            type: req.body.type || 'info'
        });
        res.status(201).json({ success: true, notification: n });
    } catch (error) {
        res.status(500).json({ error: 'Failed' });
    }
});

router.post('/notifications/global', async (req, res) => {
    try {
        const users = await User.find({}, '_id');
        const ns = users.map(u => ({
            user: u._id,
            title: req.body.title || '📢 Announcement',
            message: req.body.message || 'Update!',
            type: req.body.type || 'update',
            isGlobal: true
        }));
        if (ns.length) await Notification.insertMany(ns);
        res.status(201).json({ 
            success: true, 
            message: `Sent to ${ns.length}`, 
            recipientCount: ns.length 
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed' });
    }
});

module.exports = router;
