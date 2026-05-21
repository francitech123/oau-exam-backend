const express = require('express');
const router = express.Router();
const AdminApplication = require('../models/AdminApplication');
const Admin = require('../models/Admin');
const User = require('../models/User');
const nodemailer = require('nodemailer');

// ==================== SIMPLE TECH QUIZ ====================
const TECH_QUIZ = [
    { text: 'What does "www" stand for in a website address?', options: ['World Wide Web', 'Web World Wide', 'Wide World Web', 'Web Wide World'], correctOption: 0 },
    { text: 'Which device is used to type on a computer?', options: ['Mouse', 'Keyboard', 'Monitor', 'Speaker'], correctOption: 1 },
    { text: 'What is the most popular search engine?', options: ['Bing', 'Yahoo', 'Google', 'Ask'], correctOption: 2 },
    { text: 'What does "email" stand for?', options: ['Electronic Mail', 'Electric Mail', 'Easy Mail', 'Express Mail'], correctOption: 0 },
    { text: 'Which of these is a web browser?', options: ['Windows', 'Chrome', 'Android', 'iOS'], correctOption: 1 },
    { text: 'What is a smartphone used for?', options: ['Only calling', 'Only texting', 'Multiple functions like calls, internet, apps', 'Only taking photos'], correctOption: 2 },
    { text: 'What does "WiFi" allow you to do?', options: ['Connect to internet wirelessly', 'Make phone calls only', 'Watch TV only', 'Play games only'], correctOption: 0 },
    { text: 'Which app is used for sending instant messages?', options: ['Calculator', 'Calendar', 'WhatsApp', 'Clock'], correctOption: 2 },
    { text: 'What is a password used for?', options: ['To open doors', 'To secure your account', 'To cook food', 'To drive a car'], correctOption: 1 },
    { text: 'What should you do if you receive a suspicious email?', options: ['Open it immediately', 'Click all links', 'Delete it or report as spam', 'Forward to everyone'], correctOption: 2 }
];

// ==================== CEO VERIFY ====================
router.post('/verify-ceo', async (req, res) => {
    try {
        const { password } = req.body;
        if (!password) return res.status(400).json({ error: 'Password is required' });
        const CEO_PASSWORD = process.env.CEO_PASSWORD;
        if (!CEO_PASSWORD) return res.status(500).json({ error: 'CEO password not configured on server' });
        if (password === CEO_PASSWORD) {
            res.json({ success: true, message: 'CEO verified', role: 'ceo', name: 'FrancisTech' });
        } else {
            res.status(401).json({ error: 'Incorrect password' });
        }
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==================== ADMIN LOGIN (NO CEO DEPENDENCY) ====================
router.post('/admin-login', async (req, res) => {
    try {
        const { email, password } = req.body;
        if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
        
        // Check password against environment variable
        const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
        if (!ADMIN_PASSWORD) return res.status(500).json({ error: 'Admin password not configured on server' });
        if (password !== ADMIN_PASSWORD) return res.status(401).json({ error: 'Invalid password' });
        
        // Check if admin exists and is approved
        const admin = await Admin.findOne({ email: email.toLowerCase().trim(), status: 'approved' });
        if (!admin) {
            // Check if there's a pending application
            const pending = await AdminApplication.findOne({ email: email.toLowerCase().trim(), status: 'pending' });
            if (pending) return res.status(401).json({ error: 'Your application is still pending approval. Please wait for CEO approval.' });
            return res.status(401).json({ error: 'Your email is not authorized. Contact CEO or apply for admin access.' });
        }
        
        // Update last login
        admin.lastLogin = new Date();
        await admin.save();
        
        console.log(`✅ Admin logged in: ${admin.email}`);
        
        res.json({ 
            success: true, 
            message: 'Login successful',
            admin: {
                id: admin._id,
                name: `${admin.firstName} ${admin.surname}`,
                email: admin.email,
                role: admin.role || 'admin',
                profilePicture: admin.profilePicture || '',
                performanceRate: admin.performanceRate || 0,
                totalContributions: admin.totalContributions || 0
            }
        });
    } catch (error) { 
        console.error('Admin login error:', error);
        res.status(500).json({ error: 'Login failed. Please try again.' }); 
    }
});

// ==================== APPLY FOR ADMIN ====================
router.post('/apply', async (req, res) => {
    try {
        const { surname, firstName, yearsOfExperience, educationLevel, phone, email, profilePicture, quizAnswers, ipAddress, browser } = req.body;
        if (!surname || !firstName || !email || !phone) return res.status(400).json({ error: 'Missing required fields' });
        if (!quizAnswers || !Array.isArray(quizAnswers) || quizAnswers.length < TECH_QUIZ.length) return res.status(400).json({ error: 'Please answer all 10 questions' });
        
        let quizScore = 0;
        quizAnswers.forEach((answer, index) => { if (index < TECH_QUIZ.length && answer === TECH_QUIZ[index].correctOption) quizScore++; });
        
        const existing = await AdminApplication.findOne({ email: email.toLowerCase(), status: 'pending' });
        if (existing) return res.status(400).json({ error: 'You already have a pending application.' });
        
        await AdminApplication.create({
            surname: surname.trim(), firstName: firstName.trim(),
            yearsOfExperience: yearsOfExperience || '', educationLevel: educationLevel || '',
            phone: phone.trim(), email: email.toLowerCase().trim(), profilePicture: profilePicture || '',
            quizAnswers, quizScore, quizTotal: TECH_QUIZ.length,
            ipAddress: ipAddress || req.ip, browser: browser || req.headers['user-agent'],
            status: 'pending', appliedAt: new Date()
        });
        
        res.status(201).json({ success: true, message: 'Application submitted! Check your email for updates within 24 hours.' });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// Get quiz questions
router.get('/quiz-questions', (req, res) => {
    res.json({ success: true, questions: TECH_QUIZ.map(q => ({ text: q.text, options: q.options })) });
});

// ==================== CEO MIDDLEWARE ====================
const ceoAuth = (req, res, next) => {
    const ceoPassword = req.headers['x-ceo-password'];
    if (!ceoPassword) return res.status(401).json({ error: 'CEO password required' });
    if (ceoPassword !== process.env.CEO_PASSWORD) return res.status(401).json({ error: 'Invalid CEO password' });
    next();
};

// ==================== CEO: APPLICATIONS ====================
router.get('/applications', ceoAuth, async (req, res) => {
    try {
        const applications = await AdminApplication.find().sort({ appliedAt: -1 });
        const stats = { total: applications.length, pending: applications.filter(a => a.status === 'pending').length, approved: applications.filter(a => a.status === 'approved').length, rejected: applications.filter(a => a.status === 'rejected').length };
        res.json({ success: true, stats, applications });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

router.get('/applications/:id', ceoAuth, async (req, res) => {
    try {
        const application = await AdminApplication.findById(req.params.id);
        if (!application) return res.status(404).json({ error: 'Not found' });
        res.json({ success: true, application });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

router.put('/applications/:id', ceoAuth, async (req, res) => {
    try {
        const { status, role, notes } = req.body;
        if (!status || !['approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Status must be approved or rejected' });
        const application = await AdminApplication.findById(req.params.id);
        if (!application) return res.status(404).json({ error: 'Not found' });
        application.status = status; application.reviewedAt = new Date(); application.notes = notes || '';
        if (status === 'approved') {
            await Admin.findOneAndUpdate({ email: application.email }, { firstName: application.firstName, surname: application.surname, email: application.email, phone: application.phone, profilePicture: application.profilePicture, role: role || 'admin', status: 'approved', approvedAt: new Date() }, { upsert: true, new: true });
        }
        await application.save();
        res.json({ success: true, application, message: status === 'approved' ? '✅ Approved!' : '❌ Rejected.' });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==================== CEO: MANAGE ADMINS ====================
router.get('/admins', ceoAuth, async (req, res) => {
    try { res.json({ success: true, admins: await Admin.find({ status: 'approved' }).sort({ approvedAt: -1 }) }); } catch (error) { res.status(500).json({ error: error.message }); }
});

router.delete('/admins/:id', ceoAuth, async (req, res) => {
    try {
        const admin = await Admin.findByIdAndUpdate(req.params.id, { status: 'removed' }, { new: true });
        if (!admin) return res.status(404).json({ error: 'Admin not found' });
        res.json({ success: true, message: `${admin.firstName} ${admin.surname} removed` });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

router.put('/admins/:id', ceoAuth, async (req, res) => {
    try { res.json({ success: true, admin: await Admin.findByIdAndUpdate(req.params.id, { role: req.body.role, notes: req.body.notes }, { new: true }) }); } catch (error) { res.status(500).json({ error: error.message }); }
});

router.get('/admin-contributions/:adminId', ceoAuth, async (req, res) => {
    try {
        const admin = await Admin.findById(req.params.adminId);
        if (!admin) return res.status(404).json({ error: 'Admin not found' });
        const Question = require('../models/Question'); const CourseMaterial = require('../models/CourseMaterial');
        res.json({ success: true, admin: { name: `${admin.firstName} ${admin.surname}`, email: admin.email, role: admin.role }, contributions: { questions: await Question.countDocuments({ createdBy: admin._id }), materials: await CourseMaterial.countDocuments({ uploadedBy: admin._id }) } });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==================== CEO: APP ANALYSIS ====================
router.get('/app-analysis', ceoAuth, async (req, res) => {
    try {
        const totalUsers = await User.countDocuments(); const totalAdmins = await Admin.countDocuments({ status: 'approved' });
        const totalQuestions = await require('../models/Question').countDocuments(); const totalCourses = await require('../models/Course').countDocuments();
        const totalMaterials = await require('../models/CourseMaterial').countDocuments();
        const activeUsers = await User.countDocuments({ lastLogin: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } });
        const usersByFaculty = await User.aggregate([{ $group: { _id: '$faculty', count: { $sum: 1 } } }, { $sort: { count: -1 } }]);
        const topUsers = await User.find().select('fullName username faculty level examsTaken currentStreak').sort({ examsTaken: -1 }).limit(20);
        res.json({ success: true, overview: { totalUsers, totalAdmins, totalQuestions, totalCourses, totalMaterials, activeUsers }, usersByFaculty, topUsers });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

module.exports = router;
