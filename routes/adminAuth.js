const express = require('express');
const router = express.Router();
const AdminApplication = require('../models/AdminApplication');
const Admin = require('../models/Admin');
const User = require('../models/User');
const nodemailer = require('nodemailer');

// ==================== SIMPLE TECH QUIZ ====================
const TECH_QUIZ = [
    { text: 'What does "www" stand for?', options: ['World Wide Web', 'Web World Wide', 'Wide World Web', 'Web Wide World'], correctOption: 0 },
    { text: 'Which device is used to type on a computer?', options: ['Mouse', 'Keyboard', 'Monitor', 'Speaker'], correctOption: 1 },
    { text: 'What is the most popular search engine?', options: ['Bing', 'Yahoo', 'Google', 'Ask'], correctOption: 2 },
    { text: 'What does "email" stand for?', options: ['Electronic Mail', 'Electric Mail', 'Easy Mail', 'Express Mail'], correctOption: 0 },
    { text: 'Which is a web browser?', options: ['Windows', 'Chrome', 'Android', 'iOS'], correctOption: 1 },
    { text: 'What is a smartphone used for?', options: ['Only calling', 'Only texting', 'Multiple functions', 'Only photos'], correctOption: 2 },
    { text: 'What does WiFi do?', options: ['Connect wirelessly', 'Make calls', 'Watch TV', 'Play games'], correctOption: 0 },
    { text: 'Which app sends instant messages?', options: ['Calculator', 'Calendar', 'WhatsApp', 'Clock'], correctOption: 2 },
    { text: 'What is a password for?', options: ['Open doors', 'Secure account', 'Cook food', 'Drive car'], correctOption: 1 },
    { text: 'What to do with suspicious email?', options: ['Open it', 'Click links', 'Delete/report spam', 'Forward all'], correctOption: 2 }
];

// ==================== CEO VERIFY ====================
router.post('/verify-ceo', async (req, res) => {
    try {
        const { password } = req.body;
        if (!password) return res.status(400).json({ error: 'Password required' });
        const CEO_PASSWORD = process.env.CEO_PASSWORD;
        if (!CEO_PASSWORD) return res.status(500).json({ error: 'CEO password not configured' });
        if (password === CEO_PASSWORD) {
            res.json({ success: true, role: 'ceo', name: 'FrancisTech' });
        } else {
            res.status(401).json({ error: 'Incorrect password' });
        }
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==================== ADMIN LOGIN (FIXED) ====================
router.post('/admin-login', async (req, res) => {
    try {
        const { email, password } = req.body;
        console.log('🔑 Admin login attempt:', email);
        
        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password required' });
        }
        
        // Check password
        const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
        if (!ADMIN_PASSWORD) {
            console.error('❌ ADMIN_PASSWORD not set in environment');
            return res.status(500).json({ error: 'Server configuration error' });
        }
        
        if (password !== ADMIN_PASSWORD) {
            console.log('❌ Invalid password for:', email);
            return res.status(401).json({ error: 'Invalid password' });
        }
        
        // Find admin - case insensitive
        const adminEmail = email.toLowerCase().trim();
        console.log('🔍 Looking for admin:', adminEmail);
        
        let admin = await Admin.findOne({ email: adminEmail, status: 'approved' });
        
        // If not found in admins, check applications
        if (!admin) {
            console.log('⚠️ Admin not found in admins collection, checking applications...');
            const app = await AdminApplication.findOne({ email: adminEmail, status: 'approved' });
            
            if (app) {
                console.log('✅ Found approved application, creating admin account...');
                // Auto-create admin from approved application
                admin = await Admin.findOneAndUpdate(
                    { email: adminEmail },
                    {
                        firstName: app.firstName,
                        surname: app.surname,
                        email: adminEmail,
                        phone: app.phone || '',
                        profilePicture: app.profilePicture || '',
                        role: 'admin',
                        status: 'approved',
                        approvedAt: app.reviewedAt || new Date()
                    },
                    { upsert: true, new: true }
                );
                console.log('✅ Admin account created from application');
            }
        }
        
        if (!admin) {
            console.log('❌ No approved admin or application found for:', adminEmail);
            return res.status(401).json({ error: 'Email not authorized. Your application may not be approved yet.' });
        }
        
        // Update last login
        admin.lastLogin = new Date();
        await admin.save();
        
        console.log('✅ Admin logged in successfully:', admin.email);
        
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
        console.error('❌ Admin login error:', error);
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

// Quiz questions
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
    try { res.json({ success: true, application: await AdminApplication.findById(req.params.id) || null }); } catch (error) { res.status(500).json({ error: error.message }); }
});

router.put('/applications/:id', ceoAuth, async (req, res) => {
    try {
        const { status, role, notes } = req.body;
        if (!status || !['approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Status must be approved or rejected' });
        const app = await AdminApplication.findById(req.params.id);
        if (!app) return res.status(404).json({ error: 'Not found' });
        app.status = status; app.reviewedAt = new Date(); app.notes = notes || '';
        if (status === 'approved') {
            await Admin.findOneAndUpdate(
                { email: app.email },
                { firstName: app.firstName, surname: app.surname, email: app.email, phone: app.phone, profilePicture: app.profilePicture, role: role || 'admin', status: 'approved', approvedAt: new Date() },
                { upsert: true, new: true }
            );
        }
        await app.save();
        res.json({ success: true, application: app, message: status === 'approved' ? '✅ Approved! Admin can now login.' : '❌ Rejected.' });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==================== CEO: ADMINS ====================
router.get('/admins', ceoAuth, async (req, res) => {
    try { res.json({ success: true, admins: await Admin.find({ status: 'approved' }).sort({ approvedAt: -1 }) }); } catch (error) { res.status(500).json({ error: error.message }); }
});

router.delete('/admins/:id', ceoAuth, async (req, res) => {
    try { res.json({ success: true, message: 'Admin removed', admin: await Admin.findByIdAndUpdate(req.params.id, { status: 'removed' }, { new: true }) }); } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==================== CEO: APP ANALYSIS ====================
router.get('/app-analysis', ceoAuth, async (req, res) => {
    try {
        const [totalUsers, totalAdmins, totalQuestions, totalCourses, totalMaterials] = await Promise.all([
            User.countDocuments(), Admin.countDocuments({ status: 'approved' }),
            require('../models/Question').countDocuments(), require('../models/Course').countDocuments(),
            require('../models/CourseMaterial').countDocuments()
        ]);
        const activeUsers = await User.countDocuments({ lastLogin: { $gte: new Date(Date.now() - 7*24*60*60*1000) } });
        const topUsers = await User.find().select('fullName username faculty level examsTaken currentStreak').sort({ examsTaken: -1 }).limit(20);
        res.json({ success: true, overview: { totalUsers, totalAdmins, totalQuestions, totalCourses, totalMaterials, activeUsers }, topUsers });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

module.exports = router;
