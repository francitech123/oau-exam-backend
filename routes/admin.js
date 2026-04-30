const express = require('express');
const router = express.Router();
const Question = require('../models/Question');
const Course = require('../models/Course');
const User = require('../models/User');
const Notification = require('../models/Notification');
const Score = require('../models/Score');
const { protect } = require('../middleware/auth');

// ==================== PUBLIC ROUTES ====================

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
    } catch (error) { res.status(500).json({ error: error.message }); }
});

router.get('/faculty-courses/:faculty/:level', async (req, res) => {
    try {
        const { faculty, level } = req.params;
        const courses = await Course.find({ faculties: faculty, level, isActive: true }).sort({ code: 1 });
        res.json({
            success: true, faculty, level,
            firstSemester: courses.filter(c => c.semester === 'first').map(c => ({ code: c.code, name: c.name, testSettings: c.testSettings, examSettings: c.examSettings, mode: c.mode, theme: c.theme || {}, allowCalculator: c.allowCalculator || false })),
            secondSemester: courses.filter(c => c.semester === 'second').map(c => ({ code: c.code, name: c.name, testSettings: c.testSettings, examSettings: c.examSettings, mode: c.mode, theme: c.theme || {}, allowCalculator: c.allowCalculator || false }))
        });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

router.get('/course-detail/:courseCode', async (req, res) => {
    try {
        const course = await Course.findOne({ code: req.params.courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        const testCount = await Question.countDocuments({ courseCode: course.code, mode: { $in: ['test', 'both'] }, isActive: true });
        const examCount = await Question.countDocuments({ courseCode: course.code, mode: { $in: ['exam', 'both'] }, isActive: true });
        res.json({
            success: true, course: {
                code: course.code, name: course.name, faculty: course.faculty, faculties: course.faculties || [],
                semester: course.semester, level: course.level, mode: course.mode, theme: course.theme || {},
                allowCalculator: course.allowCalculator || false, testSettings: course.testSettings, examSettings: course.examSettings,
                questionCounts: { test: testCount, exam: examCount },
                testReady: testCount >= course.testSettings.numberOfQuestions,
                examReady: examCount >= course.examSettings.numberOfQuestions
            }
        });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

router.get('/available-levels', async (req, res) => {
    try { res.json({ success: true, levels: (await Course.distinct('level', { isActive: true })).sort() }); }
    catch (error) { res.status(500).json({ error: error.message }); }
});

router.get('/questions/:courseCode/:mode', async (req, res) => {
    try {
        const { courseCode, mode } = req.params;
        const course = await Course.findOne({ code: courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        const limit = mode === 'test' ? course.testSettings.numberOfQuestions : course.examSettings.numberOfQuestions;
        const questions = await Question.find({ courseCode: courseCode.toUpperCase(), mode: { $in: [mode, 'both'] }, isActive: true }).select('-createdBy -__v').limit(limit).sort({ createdAt: -1 });
        res.json({ success: true, questions, courseSettings: { mode, totalAvailable: await Question.countDocuments({ courseCode: courseCode.toUpperCase(), mode: { $in: [mode, 'both'] }, isActive: true }), required: limit, timeLimit: mode === 'test' ? course.testSettings.timeLimit : course.examSettings.timeLimit, courseName: course.name, allowCalculator: course.allowCalculator || false } });
    } catch (error) { res.status(500).json({ error: 'Failed' }); }
});

router.get('/random-questions/:courseCode/:mode', async (req, res) => {
    try {
        const { courseCode, mode } = req.params;
        const course = await Course.findOne({ code: courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        const limit = mode === 'test' ? course.testSettings.numberOfQuestions : course.examSettings.numberOfQuestions;
        const allQuestions = await Question.find({ courseCode: courseCode.toUpperCase(), mode: { $in: [mode, 'both'] }, isActive: true }).select('-createdBy -__v');
        if (allQuestions.length < limit) return res.status(400).json({ error: `Not enough. Available: ${allQuestions.length}, Required: ${limit}`, available: allQuestions.length, required: limit });
        const shuffled = [...allQuestions];
        for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
        res.json({ success: true, questions: shuffled.slice(0, limit), courseSettings: { mode, required: limit, timeLimit: mode === 'test' ? course.testSettings.timeLimit : course.examSettings.timeLimit, totalAvailable: allQuestions.length, allowCalculator: course.allowCalculator || false } });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

router.get('/course-settings/:courseCode', async (req, res) => {
    try {
        const course = await Course.findOne({ code: req.params.courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Not found' });
        res.json({ success: true, course: { code: course.code, name: course.name, faculty: course.faculty, faculties: course.faculties || [], mode: course.mode, theme: course.theme || {}, allowCalculator: course.allowCalculator || false, testSettings: course.testSettings, examSettings: course.examSettings } });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

router.get('/questions/check/:courseCode', async (req, res) => {
    try {
        const courseCode = req.params.courseCode.toUpperCase();
        const testCount = await Question.countDocuments({ courseCode, mode: { $in: ['test', 'both'] }, isActive: true });
        const examCount = await Question.countDocuments({ courseCode, mode: { $in: ['exam', 'both'] }, isActive: true });
        const course = await Course.findOne({ code: courseCode });
        res.json({ courseCode, courseName: course?.name || 'Unknown', testQuestions: testCount, examQuestions: examCount, testRequired: course?.testSettings?.numberOfQuestions || 0, examRequired: course?.examSettings?.numberOfQuestions || 0, testTimer: course?.testSettings?.timeLimit || 15, examTimer: course?.examSettings?.timeLimit || 30, testReady: course ? testCount >= course.testSettings.numberOfQuestions : false, examReady: course ? examCount >= course.examSettings.numberOfQuestions : false });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==================== PROTECTED ROUTES ====================
router.use(protect);

function calculateSimilarity(str1, str2) {
    const stopWords = ['the','is','a','an','of','in','to','and','or','for','on','at','by','what','which','are','does','not','this','that','with','from'];
    const w1 = str1.split(/\s+/).filter(w => !stopWords.includes(w) && w.length > 1);
    const w2 = str2.split(/\s+/).filter(w => !stopWords.includes(w) && w.length > 1);
    if (!w1.length || !w2.length) return 0;
    const s1 = new Set(w1), s2 = new Set(w2); let m = 0;
    for (const w of s1) { if (s2.has(w)) m++; }
    const u = new Set([...s1, ...s2]).size;
    const ws = (m / u) * 100;
    const mx = Math.max(str1.length, str2.length);
    function ed(a, b) { const mx2 = []; for (let i = 0; i <= b.length; i++) mx2[i] = [i]; for (let j = 0; j <= a.length; j++) mx2[0][j] = j; for (let i = 1; i <= b.length; i++) { for (let j = 1; j <= a.length; j++) { if (b.charAt(i-1) === a.charAt(j-1)) mx2[i][j] = mx2[i-1][j-1]; else mx2[i][j] = Math.min(mx2[i-1][j-1]+1, mx2[i][j-1]+1, mx2[i-1][j]+1); } } return mx2[b.length][a.length]; }
    const ls = mx > 0 ? (1 - ed(str1, str2) / mx) * 100 : 100;
    return (ws * 0.6) + (ls * 0.4);
}

router.post('/questions/check-duplicate', async (req, res) => {
    try {
        const { courseCode, text } = req.body;
        if (!courseCode || !text) return res.status(400).json({ error: 'Missing fields' });
        const existing = await Question.find({ courseCode: courseCode.toUpperCase(), isActive: true }).select('text');
        const nt = text.toLowerCase().trim(); const dups = [];
        for (const q of existing) { const s = calculateSimilarity(nt, q.text.toLowerCase().trim()); if (s >= 70) dups.push({ questionId: q._id, text: q.text.substring(0,100)+'...', similarity: Math.round(s) }); }
        res.json({ success: true, isDuplicate: dups.length > 0, duplicates: dups, message: dups.length ? `⚠️ ${dups.length} similar` : '✅ No duplicates' });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

router.post('/questions/validate-bulk', async (req, res) => {
    try {
        const { questions, courseCode } = req.body;
        if (!questions) return res.json({ valid: false, error: 'No questions', issues: [] });
        let parsed;
        try { parsed = typeof questions === 'string' ? JSON.parse(questions) : questions; }
        catch (e) { return res.json({ valid: false, error: 'Invalid JSON: '+e.message, issues: [{type:'parse_error',message:e.message}] }); }
        if (!Array.isArray(parsed)) return res.json({ valid: false, error: 'Must be array', issues: [] });
        const issues = [], dups = []; let vc = 0;
        const existing = courseCode ? await Question.find({ courseCode: courseCode.toUpperCase(), isActive: true }).select('text') : [];
        for (let i = 0; i < parsed.length; i++) {
            const q = parsed[i], n = i+1;
            if (!q.text || typeof q.text !== 'string' || q.text.trim().length < 5) { issues.push({index:i,questionNum:n,type:'missing_text',message:`Q${n}: Missing text`}); continue; }
            if (!q.options || !Array.isArray(q.options) || q.options.length < 2) { issues.push({index:i,questionNum:n,type:'missing_options',message:`Q${n}: Need 2+ options`}); continue; }
            if (q.correctOption === undefined || typeof q.correctOption !== 'number' || q.correctOption < 0 || q.correctOption >= q.options.length) { issues.push({index:i,questionNum:n,type:'invalid_answer',message:`Q${n}: correctOption 0-${q.options.length-1}`}); continue; }
            if (existing.length) {
                const nt = q.text.toLowerCase().trim();
                for (const ex of existing) { const s = calculateSimilarity(nt, ex.text.toLowerCase().trim()); if (s >= 70) { dups.push({index:i,questionNum:n,text:q.text.substring(0,80),existingText:ex.text.substring(0,80),similarity:Math.round(s)}); break; } }
            }
            vc++;
        }
        res.json({ valid: issues.length===0&&dups.length===0, totalQuestions:parsed.length, validCount:vc, issueCount:issues.length, duplicateCount:dups.length, issues:issues.slice(0,20), duplicates:dups.slice(0,20), message: issues.length===0&&dups.length===0 ? `✅ ${vc} valid` : `⚠️ ${issues.length} issues, ${dups.length} dups` });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

router.get('/question-bank/:courseCode', async (req, res) => {
    try {
        const { courseCode } = req.params; const { mode, page=1, limit=50 } = req.query;
        const filter = { courseCode: courseCode.toUpperCase(), isActive: true };
        if (mode) filter.mode = { $in: [mode, 'both'] };
        const total = await Question.countDocuments(filter);
        const questions = await Question.find(filter).select('-__v').sort({ createdAt: -1 }).skip((page-1)*limit).limit(parseInt(limit));
        const tc = await Question.countDocuments({ courseCode: courseCode.toUpperCase(), mode: { $in: ['test','both'] }, isActive: true });
        const ec = await Question.countDocuments({ courseCode: courseCode.toUpperCase(), mode: { $in: ['exam','both'] }, isActive: true });
        const course = await Course.findOne({ code: courseCode.toUpperCase() });
        res.json({ success: true, courseCode, questions, pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total/limit) }, summary: { test: { available: tc, required: course?.testSettings?.numberOfQuestions||20 }, exam: { available: ec, required: course?.examSettings?.numberOfQuestions||40 } } });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

router.post('/questions', async (req, res) => {
    try {
        const { courseCode, mode, text, options, correctOption, hint, explanation } = req.body;
        if (!courseCode || !text || !options || correctOption === undefined) return res.status(400).json({ error: 'Missing fields' });
        const q = await Question.create({ courseCode: courseCode.trim().toUpperCase(), mode: mode || 'both', text: text.trim(), options: options.map(o => o.trim()), correctOption, hint: hint || '', explanation: explanation || '', createdBy: req.user._id, isApproved: true, isActive: true });
        res.status(201).json({ success: true, question: q });
    } catch (error) { res.status(500).json({ error: 'Failed' }); }
});

router.post('/questions/test', async (req, res) => {
    try {
        const { courseCode, text, options, correctOption, hint, explanation } = req.body;
        if (!courseCode || !text || !options || correctOption === undefined) return res.status(400).json({ error: 'Missing fields' });
        const course = await Course.findOne({ code: courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        const q = await Question.create({ courseCode: courseCode.trim().toUpperCase(), mode: 'test', text: text.trim(), options: options.map(o => o.trim()), correctOption, hint: hint || '', explanation: explanation || '', createdBy: req.user._id, isApproved: true, isActive: true });
        const tc = await Question.countDocuments({ courseCode: courseCode.toUpperCase(), mode: { $in: ['test','both'] }, isActive: true });
        res.status(201).json({ success: true, question: q, progress: `${tc}/${course.testSettings.numberOfQuestions}` });
    } catch (error) { res.status(500).json({ error: 'Failed' }); }
});

router.post('/questions/exam', async (req, res) => {
    try {
        const { courseCode, text, options, correctOption, hint, explanation } = req.body;
        if (!courseCode || !text || !options || correctOption === undefined) return res.status(400).json({ error: 'Missing fields' });
        const course = await Course.findOne({ code: courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        const q = await Question.create({ courseCode: courseCode.trim().toUpperCase(), mode: 'exam', text: text.trim(), options: options.map(o => o.trim()), correctOption, hint: hint || '', explanation: explanation || '', createdBy: req.user._id, isApproved: true, isActive: true });
        const ec = await Question.countDocuments({ courseCode: courseCode.toUpperCase(), mode: { $in: ['exam','both'] }, isActive: true });
        res.status(201).json({ success: true, question: q, progress: `${ec}/${course.examSettings.numberOfQuestions}` });
    } catch (error) { res.status(500).json({ error: 'Failed' }); }
});

router.post('/questions/bulk', async (req, res) => {
    try {
        const { questions } = req.body;
        if (!Array.isArray(questions)) return res.status(400).json({ error: 'Array required' });
        let a=0,f=0; const errs=[];
        for (const q of questions) {
            try {
                const course = await Course.findOne({ code: q.courseCode.toUpperCase() });
                if (!course) { errs.push(`Course ${q.courseCode} not found`); f++; continue; }
                await Question.create({ courseCode: q.courseCode.toUpperCase(), mode: q.mode || 'both', text: q.text, options: q.options, correctOption: q.correctOption, hint: q.hint||'', explanation: q.explanation||'', createdBy: req.user._id, isApproved: true, isActive: true });
                a++;
            } catch(e) { errs.push(e.message); f++; }
        }
        res.status(201).json({ success: true, added:a, failed:f, total:questions.length, errors:errs.slice(0,5) });
    } catch (error) { res.status(500).json({ error: 'Failed' }); }
});

router.put('/questions/:id', async (req, res) => {
    try {
        const { text, options, correctOption, hint, explanation, mode } = req.body;
        const ud = {};
        if (text) ud.text = text; if (options) ud.options = options;
        if (correctOption !== undefined) ud.correctOption = correctOption;
        if (hint !== undefined) ud.hint = hint; if (explanation !== undefined) ud.explanation = explanation;
        if (mode) ud.mode = mode;
        const q = await Question.findByIdAndUpdate(req.params.id, ud, { new: true });
        if (!q) return res.status(404).json({ error: 'Not found' });
        res.json({ success: true, question: q });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

router.delete('/questions/:id', async (req, res) => {
    try { await Question.findByIdAndDelete(req.params.id); res.json({ success: true }); }
    catch (error) { res.status(500).json({ error: 'Failed' }); }
});

router.post('/questions/delete-bulk', async (req, res) => {
    try {
        const { questionIds } = req.body;
        if (!Array.isArray(questionIds) || !questionIds.length) return res.status(400).json({ error: 'Array required' });
        const r = await Question.deleteMany({ _id: { $in: questionIds } });
        res.json({ success: true, deleted: r.deletedCount });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

router.get('/questions/stats/:courseCode', async (req, res) => {
    try {
        const course = await Course.findOne({ code: req.params.courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Not found' });
        const tc = await Question.countDocuments({ courseCode: req.params.courseCode.toUpperCase(), mode: { $in: ['test','both'] }, isActive: true });
        const ec = await Question.countDocuments({ courseCode: req.params.courseCode.toUpperCase(), mode: { $in: ['exam','both'] }, isActive: true });
        res.json({ success: true, courseCode: course.code, courseName: course.name, requirements: { test: { required: course.testSettings.numberOfQuestions, available: tc, ready: tc >= course.testSettings.numberOfQuestions }, exam: { required: course.examSettings.numberOfQuestions, available: ec, ready: ec >= course.examSettings.numberOfQuestions } }, timers: { test: `${course.testSettings.timeLimit} minutes`, exam: `${course.examSettings.timeLimit} minutes` } });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==================== COURSES ====================
router.get('/courses', async (req, res) => {
    try {
        const courses = await Course.find().sort({ faculty: 1, code: 1 });
        const enriched = await Promise.all(courses.map(async (c) => {
            const tc = await Question.countDocuments({ courseCode: c.code, mode: { $in: ['test','both'] }, isActive: true });
            const ec = await Question.countDocuments({ courseCode: c.code, mode: { $in: ['exam','both'] }, isActive: true });
            return { ...c.toObject(), questionCounts: { test: tc, exam: ec } };
        }));
        res.json({ success: true, courses: enriched });
    } catch (error) { res.status(500).json({ error: 'Failed' }); }
});

router.post('/courses', async (req, res) => {
    try {
        const { code, name, faculties, semester, level, mode, testNumberOfQuestions, testTimeLimit, examNumberOfQuestions, examTimeLimit, theme, allowCalculator } = req.body;
        const fl = Array.isArray(faculties) ? faculties : [faculties];
        const course = await Course.findOneAndUpdate({ code: code.trim().toUpperCase() }, { code: code.trim().toUpperCase(), name, faculty: fl[0]||'General Studies', faculties: fl, semester: semester||'first', level: level||'100', mode: mode||'both', allowCalculator: allowCalculator||false, theme: theme||{ gradient:'linear-gradient(135deg,#1e3a8a,#3b82f6)', icon:'fa-file-alt', textColor:'#ffffff' }, testSettings: { numberOfQuestions: parseInt(testNumberOfQuestions)||20, timeLimit: parseInt(testTimeLimit)||15 }, examSettings: { numberOfQuestions: parseInt(examNumberOfQuestions)||40, timeLimit: parseInt(examTimeLimit)||30 }, isActive: true }, { upsert: true, new: true });
        res.status(201).json({ success: true, course });
    } catch (error) { res.status(500).json({ error: 'Failed' }); }
});

router.post('/courses/with-questions', async (req, res) => {
    try {
        const { code, name, faculties, semester, level, mode, testNumberOfQuestions, testTimeLimit, examNumberOfQuestions, examTimeLimit, theme, allowCalculator, questions } = req.body;
        const fl = Array.isArray(faculties) ? faculties : [faculties];
        const course = await Course.findOneAndUpdate({ code: code.trim().toUpperCase() }, { code: code.trim().toUpperCase(), name, faculty: fl[0]||'General Studies', faculties: fl, semester: semester||'first', level: level||'100', mode: mode||'both', allowCalculator: allowCalculator||false, theme: theme||{ gradient:'linear-gradient(135deg,#1e3a8a,#3b82f6)', icon:'fa-file-alt', textColor:'#ffffff' }, testSettings: { numberOfQuestions: parseInt(testNumberOfQuestions)||20, timeLimit: parseInt(testTimeLimit)||15 }, examSettings: { numberOfQuestions: parseInt(examNumberOfQuestions)||40, timeLimit: parseInt(examTimeLimit)||30 }, isActive: true }, { upsert: true, new: true });
        let qa=0,qf=0; const errs=[];
        if (questions && Array.isArray(questions)) {
            for (const q of questions) {
                try { await Question.create({ courseCode: code.trim().toUpperCase(), mode: q.mode||'both', text: q.text.trim(), options: q.options.map(o=>typeof o==='string'?o.trim():o), correctOption: q.correctOption, hint: q.hint||'', explanation: q.explanation||'', createdBy: req.user._id, isApproved: true, isActive: true }); qa++; }
                catch(e) { qf++; if(errs.length<5) errs.push(e.message); }
            }
        }
        res.status(201).json({ success: true, course, questionsAdded: qa, questionsFailed: qf, errors: errs.slice(0,5), message: `✅ ${course.code} • ${qa} Qs added` });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

router.put('/courses/:code/settings', async (req, res) => {
    try {
        const { mode, testSettings, examSettings, faculties, theme, allowCalculator } = req.body;
        const ud = {};
        if (mode) ud.mode = mode; if (testSettings) ud.testSettings = testSettings; if (examSettings) ud.examSettings = examSettings;
        if (faculties) { ud.faculties = faculties; ud.faculty = faculties[0]; } if (theme) ud.theme = theme;
        if (allowCalculator !== undefined) ud.allowCalculator = allowCalculator;
        const course = await Course.findOneAndUpdate({ code: req.params.code.toUpperCase() }, ud, { new: true });
        if (!course) return res.status(404).json({ error: 'Not found' });
        res.json({ success: true, course });
    } catch (error) { res.status(500).json({ error: 'Failed' }); }
});

router.delete('/courses/:code', async (req, res) => {
    try { await Course.findOneAndDelete({ code: req.params.code.toUpperCase() }); await Question.deleteMany({ courseCode: req.params.code.toUpperCase() }); res.json({ success: true }); }
    catch (error) { res.status(500).json({ error: 'Failed' }); }
});

// ==================== SEED ====================
router.post('/seed-courses', async (req, res) => {
    try {
        const all = [
            { code:'AGR 101',name:'Intro to Agriculture',faculties:['Agriculture'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#15803d,#22c55e)',icon:'fa-seedling',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'AGR 102',name:'Crop Production',faculties:['Agriculture'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#166534,#16a34a)',icon:'fa-wheat-awn',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'AGR 103',name:'Soil Science',faculties:['Agriculture'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#854d0e,#a16207)',icon:'fa-mountain',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'AGR 104',name:'Animal Husbandry',faculties:['Agriculture'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#78350f,#b45309)',icon:'fa-cow',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'ENG 101',name:'Intro to Literature',faculties:['Arts'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#7c3aed,#a78bfa)',icon:'fa-book-open',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'ENG 102',name:'Advanced Literature',faculties:['Arts'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#6d28d9,#8b5cf6)',icon:'fa-book',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'PHL 101',name:'Intro to Philosophy',faculties:['Arts'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#4c1d95,#7c3aed)',icon:'fa-brain',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'PHL 102',name:'Logic & Critical Thinking',faculties:['Arts'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#5b21b6,#8b5cf6)',icon:'fa-puzzle-piece',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'HIS 101',name:'History of Nigeria',faculties:['Arts'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#92400e,#d97706)',icon:'fa-landmark',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'HIS 102',name:'World History',faculties:['Arts'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#b45309,#f59e0b)',icon:'fa-globe',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'JIL 101',name:'Legal Methods',faculties:['Law'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#0f172a,#1e3a8a)',icon:'fa-scale-balanced',textColor:'#fff'},testSettings:{numberOfQuestions:25,timeLimit:20},examSettings:{numberOfQuestions:50,timeLimit:40}},
            { code:'JIL 102',name:'Constitutional Law',faculties:['Law'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#1e293b,#1e40af)',icon:'fa-gavel',textColor:'#fff'},testSettings:{numberOfQuestions:25,timeLimit:20},examSettings:{numberOfQuestions:50,timeLimit:40}},
            { code:'PIL 101',name:'Public Intl Law',faculties:['Law'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#0f172a,#2563eb)',icon:'fa-globe-americas',textColor:'#fff'},testSettings:{numberOfQuestions:25,timeLimit:20},examSettings:{numberOfQuestions:50,timeLimit:40}},
            { code:'PIL 102',name:'Private Intl Law',faculties:['Law'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#172554,#1d4ed8)',icon:'fa-handshake',textColor:'#fff'},testSettings:{numberOfQuestions:25,timeLimit:20},examSettings:{numberOfQuestions:50,timeLimit:40}},
            { code:'BIO 101',name:'General Biology I',faculties:['Science','Pharmacy','Basic Medical Sciences','Clinical Sciences','Dentistry'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#14532d,#22c55e)',icon:'fa-dna',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'BIO 102',name:'General Biology II',faculties:['Science','Pharmacy','Basic Medical Sciences','Clinical Sciences','Dentistry'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#166534,#16a34a)',icon:'fa-leaf',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'CHM 101',name:'General Chemistry I',faculties:['Science','Pharmacy','Technology','Basic Medical Sciences','Clinical Sciences','Dentistry'],semester:'first',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#701a75,#c026d3)',icon:'fa-flask-vial',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'CHM 102',name:'General Chemistry II',faculties:['Science','Pharmacy','Technology','Basic Medical Sciences','Clinical Sciences','Dentistry'],semester:'second',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#86198f,#d946ef)',icon:'fa-flask',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'MTH 101',name:'Elementary Math I',faculties:['Science','Pharmacy','Technology','Computing','Basic Medical Sciences','Clinical Sciences','Dentistry'],semester:'first',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#1e3a8a,#3b82f6)',icon:'fa-calculator',textColor:'#fff'},testSettings:{numberOfQuestions:15,timeLimit:10},examSettings:{numberOfQuestions:30,timeLimit:25}},
            { code:'MTH 102',name:'Elementary Math II',faculties:['Science','Pharmacy','Technology','Computing','Basic Medical Sciences','Clinical Sciences','Dentistry'],semester:'second',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#1e40af,#60a5fa)',icon:'fa-square-root-variable',textColor:'#fff'},testSettings:{numberOfQuestions:15,timeLimit:10},examSettings:{numberOfQuestions:30,timeLimit:25}},
            { code:'PHY 101',name:'General Physics I',faculties:['Science','Technology','Computing'],semester:'first',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#0c4a6e,#0ea5e9)',icon:'fa-atom',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'PHY 102',name:'General Physics II',faculties:['Science','Technology','Computing'],semester:'second',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#164e63,#22d3ee)',icon:'fa-magnet',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'PHY 103',name:'Physics for Life Sci I',faculties:['Science','Pharmacy','Basic Medical Sciences','Clinical Sciences','Dentistry'],semester:'first',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#155e75,#06b6d4)',icon:'fa-wave-square',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'PHY 104',name:'Physics for Life Sci II',faculties:['Science','Pharmacy','Basic Medical Sciences','Clinical Sciences','Dentistry'],semester:'second',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#0e7490,#67e8f9)',icon:'fa-radiation',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'ECO 101',name:'Principles of Economics',faculties:['Social Sciences','Administration'],semester:'first',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#713f12,#ca8a04)',icon:'fa-chart-line',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'ECO 102',name:'Microeconomics',faculties:['Social Sciences','Administration'],semester:'second',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#854d0e,#eab308)',icon:'fa-chart-pie',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'POL 101',name:'Intro to Politics',faculties:['Social Sciences'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#991b1b,#ef4444)',icon:'fa-flag',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'POL 102',name:'Nigerian Government',faculties:['Social Sciences'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#7f1d1d,#dc2626)',icon:'fa-building-columns',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'SOC 101',name:'Intro to Sociology',faculties:['Social Sciences'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#4a044e,#a21caf)',icon:'fa-people-group',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'SOC 102',name:'Social Institutions',faculties:['Social Sciences'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#6b21a8,#c026d3)',icon:'fa-users-gear',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'PSY 101',name:'Intro to Psychology',faculties:['Social Sciences'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#831843,#db2777)',icon:'fa-brain',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'PSY 102',name:'Developmental Psych',faculties:['Social Sciences'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#9d174d,#ec4899)',icon:'fa-comments',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'EDU 101',name:'Foundations of Education',faculties:['Education'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#1e3a8a,#6366f1)',icon:'fa-chalkboard-teacher',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'EDU 102',name:'Educational Psychology',faculties:['Education'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#3730a3,#818cf8)',icon:'fa-brain',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'EDC 101',name:'Curriculum Studies',faculties:['Education'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#312e81,#6366f1)',icon:'fa-book-open',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'EDC 102',name:'Instructional Methods',faculties:['Education'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#4338ca,#8b5cf6)',icon:'fa-chalkboard',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'EDP 101',name:'Educational Planning',faculties:['Education'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#1d4ed8,#60a5fa)',icon:'fa-clipboard-list',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'EDP 102',name:'Educational Admin',faculties:['Education'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#2563eb,#93c5fd)',icon:'fa-building',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'PCY 101',name:'Intro to Pharmacy',faculties:['Pharmacy'],semester:'first',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#064e3b,#10b981)',icon:'fa-capsules',textColor:'#fff'},testSettings:{numberOfQuestions:25,timeLimit:20},examSettings:{numberOfQuestions:50,timeLimit:40}},
            { code:'PCY 102',name:'Pharmacy Practice',faculties:['Pharmacy'],semester:'second',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#065f46,#34d399)',icon:'fa-prescription',textColor:'#fff'},testSettings:{numberOfQuestions:25,timeLimit:20},examSettings:{numberOfQuestions:50,timeLimit:40}},
            { code:'GET 101',name:'Engineering Drawing I',faculties:['Technology'],semester:'first',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#1e293b,#475569)',icon:'fa-draw-polygon',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'GET 102',name:'Engineering Drawing II',faculties:['Technology'],semester:'second',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#334155,#64748b)',icon:'fa-compass-drafting',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'BUS 101',name:'Intro to Business',faculties:['Administration'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#0f172a,#1e40af)',icon:'fa-briefcase',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'BUS 102',name:'Business Environment',faculties:['Administration'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#1e293b,#2563eb)',icon:'fa-building',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'ACC 101',name:'Principles of Accounting',faculties:['Administration'],semester:'first',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#1e293b,#0891b2)',icon:'fa-calculator',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'ACC 102',name:'Financial Accounting',faculties:['Administration'],semester:'second',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#0f172a,#06b6d4)',icon:'fa-file-invoice-dollar',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'ARC 101',name:'Architectural Design',faculties:['Environmental Design and Management'],semester:'first',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#292524,#78716c)',icon:'fa-building',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'ARC 102',name:'Building Technology',faculties:['Environmental Design and Management'],semester:'second',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#44403c,#a8a29e)',icon:'fa-hammer',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'URP 101',name:'Urban Planning',faculties:['Environmental Design and Management'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#1e293b,#475569)',icon:'fa-city',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'URP 102',name:'Regional Planning',faculties:['Environmental Design and Management'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#334155,#64748b)',icon:'fa-map',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'QSV 101',name:'Quantity Surveying',faculties:['Environmental Design and Management'],semester:'first',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#1e293b,#0369a1)',icon:'fa-ruler-combined',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'QSV 102',name:'Construction Technology',faculties:['Environmental Design and Management'],semester:'second',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#0f172a,#0284c7)',icon:'fa-hard-hat',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'ANA 101',name:'Human Anatomy',faculties:['Basic Medical Sciences'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#7f1d1d,#dc2626)',icon:'fa-bone',textColor:'#fff'},testSettings:{numberOfQuestions:25,timeLimit:20},examSettings:{numberOfQuestions:50,timeLimit:40}},
            { code:'ANA 102',name:'Gross Anatomy',faculties:['Basic Medical Sciences'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#991b1b,#ef4444)',icon:'fa-skeleton',textColor:'#fff'},testSettings:{numberOfQuestions:25,timeLimit:20},examSettings:{numberOfQuestions:50,timeLimit:40}},
            { code:'PHS 101',name:'Physiology',faculties:['Basic Medical Sciences'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#701a75,#c026d3)',icon:'fa-heart-pulse',textColor:'#fff'},testSettings:{numberOfQuestions:25,timeLimit:20},examSettings:{numberOfQuestions:50,timeLimit:40}},
            { code:'PHS 102',name:'Systems Physiology',faculties:['Basic Medical Sciences'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#86198f,#d946ef)',icon:'fa-lungs',textColor:'#fff'},testSettings:{numberOfQuestions:25,timeLimit:20},examSettings:{numberOfQuestions:50,timeLimit:40}},
            { code:'BCH 101',name:'Biochemistry',faculties:['Basic Medical Sciences'],semester:'first',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#064e3b,#10b981)',icon:'fa-vial',textColor:'#fff'},testSettings:{numberOfQuestions:25,timeLimit:20},examSettings:{numberOfQuestions:50,timeLimit:40}},
            { code:'BCH 102',name:'Metabolism',faculties:['Basic Medical Sciences'],semester:'second',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#065f46,#34d399)',icon:'fa-microscope',textColor:'#fff'},testSettings:{numberOfQuestions:25,timeLimit:20},examSettings:{numberOfQuestions:50,timeLimit:40}},
            { code:'MED 101',name:'Intro to Medicine',faculties:['Clinical Sciences'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#1e3a8a,#3b82f6)',icon:'fa-stethoscope',textColor:'#fff'},testSettings:{numberOfQuestions:30,timeLimit:25},examSettings:{numberOfQuestions:60,timeLimit:45}},
            { code:'MED 102',name:'Clinical Methods',faculties:['Clinical Sciences'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#1e40af,#60a5fa)',icon:'fa-user-doctor',textColor:'#fff'},testSettings:{numberOfQuestions:30,timeLimit:25},examSettings:{numberOfQuestions:60,timeLimit:45}},
            { code:'SUR 101',name:'Principles of Surgery',faculties:['Clinical Sciences'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#1e293b,#475569)',icon:'fa-scalpel',textColor:'#fff'},testSettings:{numberOfQuestions:30,timeLimit:25},examSettings:{numberOfQuestions:60,timeLimit:45}},
            { code:'SUR 102',name:'Surgical Techniques',faculties:['Clinical Sciences'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#334155,#64748b)',icon:'fa-kit-medical',textColor:'#fff'},testSettings:{numberOfQuestions:30,timeLimit:25},examSettings:{numberOfQuestions:60,timeLimit:45}},
            { code:'OBS 101',name:'Obstetrics',faculties:['Clinical Sciences'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#831843,#db2777)',icon:'fa-baby',textColor:'#fff'},testSettings:{numberOfQuestions:30,timeLimit:25},examSettings:{numberOfQuestions:60,timeLimit:45}},
            { code:'OBS 102',name:'Gynecology',faculties:['Clinical Sciences'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#9d174d,#ec4899)',icon:'fa-female',textColor:'#fff'},testSettings:{numberOfQuestions:30,timeLimit:25},examSettings:{numberOfQuestions:60,timeLimit:45}},
            { code:'DEN 101',name:'Dental Anatomy',faculties:['Dentistry'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#1e3a8a,#6366f1)',icon:'fa-tooth',textColor:'#fff'},testSettings:{numberOfQuestions:25,timeLimit:20},examSettings:{numberOfQuestions:50,timeLimit:40}},
            { code:'DEN 102',name:'Oral Biology',faculties:['Dentistry'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#1e40af,#818cf8)',icon:'fa-teeth',textColor:'#fff'},testSettings:{numberOfQuestions:25,timeLimit:20},examSettings:{numberOfQuestions:50,timeLimit:40}},
            { code:'ORA 101',name:'Oral Health',faculties:['Dentistry'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#3730a3,#8b5cf6)',icon:'fa-teeth-open',textColor:'#fff'},testSettings:{numberOfQuestions:25,timeLimit:20},examSettings:{numberOfQuestions:50,timeLimit:40}},
            { code:'ORA 102',name:'Preventive Dentistry',faculties:['Dentistry'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#4338ca,#a78bfa)',icon:'fa-shield-virus',textColor:'#fff'},testSettings:{numberOfQuestions:25,timeLimit:20},examSettings:{numberOfQuestions:50,timeLimit:40}},
            { code:'COS 101',name:'Intro to Computing',faculties:['Computing','Technology'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#1e293b,#3b82f6)',icon:'fa-laptop-code',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'COS 102',name:'Programming Fundamentals',faculties:['Computing','Technology'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#0f172a,#6366f1)',icon:'fa-code',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'STA 111',name:'Intro to Statistics I',faculties:['Computing'],semester:'first',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#1e3a8a,#8b5cf6)',icon:'fa-chart-bar',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'STA 112',name:'Intro to Statistics II',faculties:['Computing'],semester:'second',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#1e40af,#a78bfa)',icon:'fa-table',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'STA 121',name:'Statistical Methods I',faculties:['Computing'],semester:'first',level:'100',allowCalculator:true,theme:{gradient:'linear-gradient(135deg,#3730a3,#c4b5fd)',icon:'fa-chart-simple',textColor:'#fff'},testSettings:{numberOfQuestions:20,timeLimit:15},examSettings:{numberOfQuestions:40,timeLimit:30}},
            { code:'GST 111',name:'Use of English I',faculties:['Agriculture','Arts','Law','Science','Social Sciences','Education','Pharmacy','Technology','Administration','Environmental Design and Management','Basic Medical Sciences','Clinical Sciences','Dentistry','Computing','General Studies'],semester:'first',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#0f172a,#6366f1)',icon:'fa-language',textColor:'#fff'},testSettings:{numberOfQuestions:25,timeLimit:20},examSettings:{numberOfQuestions:50,timeLimit:35}},
            { code:'GST 112',name:'Use of English II',faculties:['Agriculture','Arts','Law','Science','Social Sciences','Education','Pharmacy','Technology','Administration','Environmental Design and Management','Basic Medical Sciences','Clinical Sciences','Dentistry','Computing','General Studies'],semester:'second',level:'100',allowCalculator:false,theme:{gradient:'linear-gradient(135deg,#1e293b,#818cf8)',icon:'fa-pen-fancy',textColor:'#fff'},testSettings:{numberOfQuestions:25,timeLimit:20},examSettings:{numberOfQuestions:50,timeLimit:35}}
        ];
        let c=0; for (const x of all) { await Course.findOneAndUpdate({code:x.code},{...x,faculty:x.faculties[0],mode:'both',isActive:true},{upsert:true,new:true}); c++; }
        res.json({ success: true, message: `${c} courses seeded` });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==================== SCORES ====================
router.post('/submit-score', async (req, res) => {
    try {
        const { courseCode, mode, answers, questions, timeSpent, score, total, percentage } = req.body;
        const sr = await Score.create({ user: req.user._id, courseCode, mode, answers, questions, timeSpent, score, total, percentage });
        const emoji = percentage >= 70 ? '🎉' : percentage >= 50 ? '👍' : '📚';
        const grade = percentage >= 70 ? 'A' : percentage >= 60 ? 'B' : percentage >= 50 ? 'C' : percentage >= 45 ? 'D' : 'F';
        await Notification.create({ user: req.user._id, title: `${emoji} ${mode==='test'?'Test':'Exam'} Result`, message: `${courseCode}: ${score}/${total} (${percentage}%) - Grade: ${grade}`, type: percentage >= 50 ? 'success' : 'warning' });
        await User.findByIdAndUpdate(req.user._id, { $inc: { examsTaken: 1, totalStudyTime: Math.floor(timeSpent / 1000) } });
        res.status(201).json({ success: true, scoreId: sr._id });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

router.get('/score/:scoreId', async (req, res) => {
    try {
        const score = await Score.findById(req.params.scoreId);
        if (!score) return res.status(404).json({ error: 'Not found' });
        if (score.user.toString() !== req.user._id.toString() && !req.user.isAdmin) return res.status(403).json({ error: 'Unauthorized' });
        res.json({ success: true, score });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

router.get('/my-scores', async (req, res) => {
    try { res.json({ success: true, scores: await Score.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(50).select('courseCode mode score total percentage timeSpent createdAt') }); }
    catch (error) { res.status(500).json({ error: error.message }); }
});

// ==================== DASHBOARD & STATS ====================
router.get('/dashboard', async (req, res) => {
    try {
        const courses = await Course.find();
        let ttq=0,teq=0,cr=0; const cnr=[];
        for (const c of courses) {
            const tc = await Question.countDocuments({ courseCode: c.code, mode: { $in: ['test','both'] }, isActive: true });
            const ec = await Question.countDocuments({ courseCode: c.code, mode: { $in: ['exam','both'] }, isActive: true });
            ttq+=tc; teq+=ec;
            const tr = tc >= c.testSettings.numberOfQuestions, er = ec >= c.examSettings.numberOfQuestions;
            if (tr&&er) cr++; else cnr.push({ code: c.code, name: c.name, faculty: c.faculty, test: `${tc}/${c.testSettings.numberOfQuestions}`, exam: `${ec}/${c.examSettings.numberOfQuestions}`, testReady: tr, examReady: er });
        }
        cnr.sort((a,b)=>a.faculty.localeCompare(b.faculty));
        res.json({ success: true, totalCourses: courses.length, coursesReady: cr, coursesNotReady: cnr.slice(0,20), totalNotReady: cnr.length, totalTestQuestions: ttq, totalExamQuestions: teq, totalUsers: await User.countDocuments(), readinessPercentage: courses.length>0?Math.round((cr/courses.length)*100):0 });
    } catch (error) { res.status(500).json({ error: 'Failed' }); }
});

router.get('/stats', async (req, res) => {
    try { res.json({ success: true, totalUsers: await User.countDocuments(), totalQuestions: await Question.countDocuments(), totalTestQuestions: await Question.countDocuments({ mode: { $in: ['test','both'] } }), totalExamQuestions: await Question.countDocuments({ mode: { $in: ['exam','both'] } }), totalCourses: await Course.countDocuments(), totalNotifications: await Notification.countDocuments() }); }
    catch (error) { res.status(500).json({ error: 'Failed' }); }
});

// ==================== USERS ====================
router.get('/users', async (req, res) => { try { res.json({ success: true, users: await User.find().select('-password -securityAnswer').sort({ createdAt: -1 }) }); } catch (error) { res.status(500).json({ error: 'Failed' }); } });
router.delete('/users/:id', async (req, res) => { try { await Notification.deleteMany({ user: req.params.id }); await User.findByIdAndDelete(req.params.id); res.json({ success: true }); } catch (error) { res.status(500).json({ error: 'Failed' }); } });
router.put('/users/:id/toggle-admin', async (req, res) => { try { const u = await User.findById(req.params.id); if (!u) return res.status(404).json({ error: 'Not found' }); u.isAdmin = !u.isAdmin; await u.save(); res.json({ success: true, message: `${u.username} is now ${u.isAdmin?'admin':'user'}` }); } catch (error) { res.status(500).json({ error: 'Failed' }); } });

// ==================== NOTIFICATIONS ====================
router.post('/notifications/test', async (req, res) => { try { const n = await Notification.create({ user: req.user._id, title: req.body.title||'Test', message: req.body.message||'Test', type: req.body.type||'info' }); res.status(201).json({ success: true, notification: n }); } catch (error) { res.status(500).json({ error: 'Failed' }); } });
router.post('/notifications/global', async (req, res) => { try { const users = await User.find({}, '_id'); const ns = users.map(u => ({ user: u._id, title: req.body.title||'📢 Announcement', message: req.body.message||'Update!', type: req.body.type||'update', isGlobal: true })); if (ns.length) await Notification.insertMany(ns); res.status(201).json({ success: true, message: `Sent to ${ns.length}`, recipientCount: ns.length }); } catch (error) { res.status(500).json({ error: 'Failed' }); } });

module.exports = router;
