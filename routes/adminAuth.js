const express = require('express');
const router = express.Router();
const AdminApplication = require('../models/AdminApplication');
const Admin = require('../models/Admin');
const User = require('../models/User');
const nodemailer = require('nodemailer');

// ==================== TECH QUIZ QUESTIONS ====================
const TECH_QUIZ = [
    { text: 'What does HTML stand for?', options: ['Hyper Text Markup Language', 'High Tech Modern Language', 'Home Tool Markup Language', 'Hyper Transfer Markup Language'], correctOption: 0 },
    { text: 'What is the correct way to declare a JavaScript variable?', options: ['variable name;', 'v name;', 'var name;', 'let name;'], correctOption: 3 },
    { text: 'What does API stand for?', options: ['Application Programming Interface', 'Applied Program Integration', 'Automated Platform Interface', 'Application Process Integration'], correctOption: 0 },
    { text: 'Which is NOT a valid HTTP method?', options: ['GET', 'POST', 'SEND', 'DELETE'], correctOption: 2 },
    { text: 'What is MongoDB?', options: ['Relational Database', 'NoSQL Database', 'File System', 'Operating System'], correctOption: 1 },
    { text: 'What does CSS stand for?', options: ['Cascading Style Sheets', 'Computer Style System', 'Creative Style Sheets', 'Colorful Style Sheets'], correctOption: 0 },
    { text: 'How do you create a function in JavaScript?', options: ['function = myFunc()', 'function:myFunc()', 'function myFunc()', 'create myFunc()'], correctOption: 2 },
    { text: 'What is the purpose of a CDN?', options: ['Content Delivery Network', 'Computer Data Node', 'Central Database Network', 'Code Distribution Network'], correctOption: 0 },
    { text: 'Which tag is used to create a hyperlink?', options: ['<link>', '<a>', '<href>', '<url>'], correctOption: 1 },
    { text: 'What is responsive web design?', options: ['Design that responds to user actions', 'Design that adapts to different screen sizes', 'Design that loads quickly', 'Design with animations'], correctOption: 1 }
];

// ==================== CEO VERIFY ====================
router.post('/verify-ceo', async (req, res) => {
    try {
        const { password } = req.body;
        if (!password) return res.status(400).json({ error: 'Password is required' });
        const CEO_PASSWORD = process.env.CEO_PASSWORD;
        if (!CEO_PASSWORD) return res.status(500).json({ error: 'CEO password not configured' });
        if (password === CEO_PASSWORD) {
            res.json({ success: true, message: 'CEO verified', role: 'ceo', name: 'FrancisTech' });
        } else {
            res.status(401).json({ error: 'Incorrect password' });
        }
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==================== ADMIN LOGIN ====================
router.post('/admin-login', async (req, res) => {
    try {
        const { email, password } = req.body;
        if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
        
        const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
        if (password !== ADMIN_PASSWORD) return res.status(401).json({ error: 'Invalid password' });
        
        // Check if admin exists and is approved
        const admin = await Admin.findOne({ email: email.toLowerCase().trim(), status: 'approved' });
        if (!admin) return res.status(401).json({ error: 'Your email is not authorized. Contact CEO.' });
        
        // Update last login
        admin.lastLogin = new Date();
        await admin.save();
        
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
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==================== APPLY FOR ADMIN ====================
router.post('/apply', async (req, res) => {
    try {
        const { 
            surname, firstName, yearsOfExperience, educationLevel, 
            phone, email, profilePicture, quizAnswers, ipAddress, browser 
        } = req.body;
        
        if (!surname || !firstName || !email || !phone) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        
        if (!quizAnswers || !Array.isArray(quizAnswers) || quizAnswers.length < TECH_QUIZ.length) {
            return res.status(400).json({ error: 'Please complete the tech quiz' });
        }
        
        // Calculate quiz score
        let quizScore = 0;
        quizAnswers.forEach((answer, index) => {
            if (answer === TECH_QUIZ[index].correctOption) quizScore++;
        });
        
        const existing = await AdminApplication.findOne({ email: email.toLowerCase(), status: 'pending' });
        if (existing) return res.status(400).json({ error: 'You already have a pending application.' });
        
        const application = await AdminApplication.create({
            surname, firstName, yearsOfExperience, educationLevel,
            phone, email: email.toLowerCase(), profilePicture,
            quizAnswers, quizScore, quizTotal: TECH_QUIZ.length,
            ipAddress: ipAddress || req.ip,
            browser: browser || req.headers['user-agent'],
            status: 'pending', appliedAt: new Date()
        });
        
        console.log(`📝 New admin application: ${firstName} ${surname} (${email}) - Quiz: ${quizScore}/${TECH_QUIZ.length}`);
        
        res.status(201).json({
            success: true,
            message: 'Application submitted successfully! Keep an eye on your email inbox (and spam folder) for our response within 24 hours.'
        });
    } catch (error) {
        console.error('Apply error:', error);
        res.status(500).json({ error: 'Failed to submit application' });
    }
});

// Get tech quiz questions (public)
router.get('/quiz-questions', (req, res) => {
    const questions = TECH_QUIZ.map(q => ({ text: q.text, options: q.options }));
    res.json({ success: true, questions });
});

// ==================== CEO: MANAGE APPLICATIONS ====================
const ceoAuth = async (req, res, next) => {
    const ceoPassword = req.headers['x-ceo-password'];
    const CEO_PASSWORD = process.env.CEO_PASSWORD;
    if (!ceoPassword) return res.status(401).json({ error: 'CEO password required' });
    if (ceoPassword !== CEO_PASSWORD) return res.status(401).json({ error: 'Invalid CEO password' });
    next();
};

// Get all applications
router.get('/applications', ceoAuth, async (req, res) => {
    try {
        const applications = await AdminApplication.find().sort({ appliedAt: -1 });
        const stats = {
            total: applications.length,
            pending: applications.filter(a => a.status === 'pending').length,
            approved: applications.filter(a => a.status === 'approved').length,
            rejected: applications.filter(a => a.status === 'rejected').length
        };
        res.json({ success: true, stats, applications });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// Get single application with full details
router.get('/applications/:id', ceoAuth, async (req, res) => {
    try {
        const application = await AdminApplication.findById(req.params.id);
        if (!application) return res.status(404).json({ error: 'Not found' });
        res.json({ success: true, application });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// Approve application - creates Admin account
router.put('/applications/:id', ceoAuth, async (req, res) => {
    try {
        const { status, adminPassword, role, notes } = req.body;
        if (!status || !['approved', 'rejected'].includes(status)) {
            return res.status(400).json({ error: 'Status must be approved or rejected' });
        }
        
        const application = await AdminApplication.findById(req.params.id);
        if (!application) return res.status(404).json({ error: 'Not found' });
        
        application.status = status;
        application.reviewedAt = new Date();
        application.notes = notes || '';
        
        if (status === 'approved') {
            // Create admin account
            await Admin.findOneAndUpdate(
                { email: application.email },
                {
                    firstName: application.firstName,
                    surname: application.surname,
                    email: application.email,
                    phone: application.phone,
                    profilePicture: application.profilePicture,
                    role: role || 'admin',
                    status: 'approved',
                    approvedAt: new Date(),
                    performanceRate: 0,
                    totalContributions: 0
                },
                { upsert: true, new: true }
            );
            
            application.adminPassword = process.env.ADMIN_PASSWORD;
        }
        
        await application.save();
        
        res.json({ 
            success: true, 
            application,
            message: status === 'approved' 
                ? `✅ Approved! Admin account created. Send email with login details.` 
                : `❌ Application rejected.`
        });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// CEO: Get all approved admins
router.get('/admins', ceoAuth, async (req, res) => {
    try {
        const admins = await Admin.find({ status: 'approved' }).sort({ approvedAt: -1 });
        res.json({ success: true, admins });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// CEO: Remove admin
router.delete('/admins/:id', ceoAuth, async (req, res) => {
    try {
        const admin = await Admin.findByIdAndUpdate(req.params.id, { status: 'removed' });
        if (!admin) return res.status(404).json({ error: 'Admin not found' });
        res.json({ success: true, message: `${admin.firstName} ${admin.surname} removed` });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// CEO: Update admin role
router.put('/admins/:id', ceoAuth, async (req, res) => {
    try {
        const { role, notes } = req.body;
        const admin = await Admin.findByIdAndUpdate(req.params.id, { role, notes }, { new: true });
        if (!admin) return res.status(404).json({ error: 'Admin not found' });
        res.json({ success: true, admin });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// CEO: Get admin contributions
router.get('/admin-contributions/:adminId', ceoAuth, async (req, res) => {
    try {
        const admin = await Admin.findById(req.params.adminId);
        if (!admin) return res.status(404).json({ error: 'Admin not found' });
        
        const Question = require('../models/Question');
        const Course = require('../models/Course');
        const CourseMaterial = require('../models/CourseMaterial');
        
        const [questions, courses, materials] = await Promise.all([
            Question.find({ createdBy: admin._id }).countDocuments(),
            Course.find({}).countDocuments(), // Approximate
            CourseMaterial.find({ uploadedBy: admin._id }).countDocuments()
        ]);
        
        res.json({ 
            success: true, 
            admin: { name: `${admin.firstName} ${admin.surname}`, email: admin.email },
            contributions: { questions, courses, materials }
        });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==================== APP ANALYSIS (CEO) ====================
router.get('/app-analysis', ceoAuth, async (req, res) => {
    try {
        const totalUsers = await User.countDocuments();
        const totalAdmins = await Admin.countDocuments({ status: 'approved' });
        const totalQuestions = await require('../models/Question').countDocuments();
        const totalCourses = await require('../models/Course').countDocuments();
        const totalMaterials = await require('../models/CourseMaterial').countDocuments();
        
        // Active users (logged in within 7 days)
        const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        const activeUsers = await User.countDocuments({ lastLogin: { $gte: weekAgo } });
        
        // Users by faculty
        const usersByFaculty = await User.aggregate([
            { $group: { _id: '$faculty', count: { $sum: 1 } } },
            { $sort: { count: -1 } }
        ]);
        
        // Users by level
        const usersByLevel = await User.aggregate([
            { $group: { _id: '$level', count: { $sum: 1 } } },
            { $sort: { _id: 1 } }
        ]);
        
        // Top exam takers
        const topUsers = await User.find()
            .select('fullName username faculty level examsTaken currentStreak profilePicture')
            .sort({ examsTaken: -1 })
            .limit(20);
        
        res.json({
            success: true,
            overview: { totalUsers, totalAdmins, totalQuestions, totalCourses, totalMaterials, activeUsers },
            usersByFaculty,
            usersByLevel,
            topUsers
        });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

module.exports = router;
