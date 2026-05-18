const express = require('express');
const router = express.Router();
const AdminApplication = require('../models/AdminApplication');
const Admin = require('../models/Admin');
const User = require('../models/User');
const nodemailer = require('nodemailer');

// ==================== SIMPLE TECH QUIZ (10 Questions) ====================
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

// ==================== ADMIN LOGIN ====================
router.post('/admin-login', async (req, res) => {
    try {
        const { email, password } = req.body;
        if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
        
        const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
        if (password !== ADMIN_PASSWORD) return res.status(401).json({ error: 'Invalid password' });
        
        const admin = await Admin.findOne({ email: email.toLowerCase().trim(), status: 'approved' });
        if (!admin) return res.status(401).json({ error: 'Your email is not authorized. Contact CEO or apply for admin access.' });
        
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
            return res.status(400).json({ error: 'Missing required fields: surname, firstName, email, phone' });
        }
        
        if (!quizAnswers || !Array.isArray(quizAnswers) || quizAnswers.length < TECH_QUIZ.length) {
            return res.status(400).json({ error: 'Please answer all 10 quiz questions' });
        }
        
        // Calculate quiz score
        let quizScore = 0;
        quizAnswers.forEach((answer, index) => {
            if (index < TECH_QUIZ.length && answer === TECH_QUIZ[index].correctOption) quizScore++;
        });
        
        // Check for existing pending application
        const existing = await AdminApplication.findOne({ email: email.toLowerCase(), status: 'pending' });
        if (existing) {
            return res.status(400).json({ error: 'You already have a pending application. Please wait for approval.' });
        }
        
        // Create application
        const application = await AdminApplication.create({
            surname: surname.trim(),
            firstName: firstName.trim(),
            yearsOfExperience: yearsOfExperience || '',
            educationLevel: educationLevel || '',
            phone: phone.trim(),
            email: email.toLowerCase().trim(),
            profilePicture: profilePicture || '',
            quizAnswers,
            quizScore,
            quizTotal: TECH_QUIZ.length,
            ipAddress: ipAddress || req.ip,
            browser: browser || req.headers['user-agent'],
            status: 'pending',
            appliedAt: new Date()
        });
        
        console.log(`📝 New admin application: ${firstName} ${surname} (${email}) - Quiz: ${quizScore}/${TECH_QUIZ.length}`);
        
        res.status(201).json({
            success: true,
            message: 'Application submitted successfully! Keep an eye on your email inbox (and spam folder) for our response within 24 hours.'
        });
        
    } catch (error) {
        console.error('Apply error:', error);
        res.status(500).json({ error: 'Failed to submit application. Please try again.' });
    }
});

// Get quiz questions (public)
router.get('/quiz-questions', (req, res) => {
    const questions = TECH_QUIZ.map(q => ({ text: q.text, options: q.options }));
    res.json({ success: true, questions });
});

// Check application status by email
router.get('/application-status/:email', async (req, res) => {
    try {
        const email = req.params.email.toLowerCase();
        const application = await AdminApplication.findOne({ email }).sort({ appliedAt: -1 });
        
        if (!application) {
            return res.json({ success: true, found: false, message: 'No application found' });
        }
        
        res.json({ 
            success: true, 
            found: true,
            status: application.status,
            appliedAt: application.appliedAt,
            reviewedAt: application.reviewedAt
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== CEO MIDDLEWARE ====================
const ceoAuth = async (req, res, next) => {
    const ceoPassword = req.headers['x-ceo-password'];
    const CEO_PASSWORD = process.env.CEO_PASSWORD;
    
    if (!ceoPassword) {
        return res.status(401).json({ error: 'CEO password required' });
    }
    
    if (!CEO_PASSWORD) {
        return res.status(500).json({ error: 'CEO password not configured on server' });
    }
    
    if (ceoPassword !== CEO_PASSWORD) {
        return res.status(401).json({ error: 'Invalid CEO password' });
    }
    
    next();
};

// ==================== CEO: MANAGE APPLICATIONS ====================

// Get all applications with stats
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
    } catch (error) {
        console.error('Get applications error:', error);
        res.status(500).json({ error: 'Failed to load applications' });
    }
});

// Get single application with full details
router.get('/applications/:id', ceoAuth, async (req, res) => {
    try {
        const application = await AdminApplication.findById(req.params.id);
        if (!application) {
            return res.status(404).json({ error: 'Application not found' });
        }
        res.json({ success: true, application });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Approve or Reject application
router.put('/applications/:id', ceoAuth, async (req, res) => {
    try {
        const { status, role, notes } = req.body;
        
        if (!status || !['approved', 'rejected'].includes(status)) {
            return res.status(400).json({ error: 'Status must be "approved" or "rejected"' });
        }
        
        const application = await AdminApplication.findById(req.params.id);
        if (!application) {
            return res.status(404).json({ error: 'Application not found' });
        }
        
        // Update application
        application.status = status;
        application.reviewedAt = new Date();
        application.notes = notes || '';
        
        // If approved, create admin account
        if (status === 'approved') {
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
                    approvedAt: new Date()
                },
                { upsert: true, new: true }
            );
        }
        
        await application.save();
        
        res.json({ 
            success: true, 
            application,
            message: status === 'approved' 
                ? `✅ ${application.firstName} ${application.surname} approved! Admin account created.` 
                : `❌ ${application.firstName} ${application.surname} rejected.`
        });
        
    } catch (error) {
        console.error('Update application error:', error);
        res.status(500).json({ error: 'Failed to update application' });
    }
});

// Delete application
router.delete('/applications/:id', ceoAuth, async (req, res) => {
    try {
        const application = await AdminApplication.findByIdAndDelete(req.params.id);
        if (!application) {
            return res.status(404).json({ error: 'Application not found' });
        }
        res.json({ success: true, message: 'Application deleted' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== CEO: MANAGE ADMINS ====================

// Get all approved admins
router.get('/admins', ceoAuth, async (req, res) => {
    try {
        const admins = await Admin.find({ status: 'approved' }).sort({ approvedAt: -1 });
        res.json({ success: true, admins });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Remove admin
router.delete('/admins/:id', ceoAuth, async (req, res) => {
    try {
        const admin = await Admin.findByIdAndUpdate(
            req.params.id, 
            { status: 'removed' }, 
            { new: true }
        );
        if (!admin) {
            return res.status(404).json({ error: 'Admin not found' });
        }
        res.json({ 
            success: true, 
            message: `${admin.firstName} ${admin.surname} removed from admin access` 
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Update admin role
router.put('/admins/:id', ceoAuth, async (req, res) => {
    try {
        const { role, notes } = req.body;
        const admin = await Admin.findByIdAndUpdate(
            req.params.id, 
            { role, notes }, 
            { new: true }
        );
        if (!admin) {
            return res.status(404).json({ error: 'Admin not found' });
        }
        res.json({ success: true, admin });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get admin contributions
router.get('/admin-contributions/:adminId', ceoAuth, async (req, res) => {
    try {
        const admin = await Admin.findById(req.params.adminId);
        if (!admin) {
            return res.status(404).json({ error: 'Admin not found' });
        }
        
        const Question = require('../models/Question');
        const CourseMaterial = require('../models/CourseMaterial');
        
        const [questions, materials] = await Promise.all([
            Question.countDocuments({ createdBy: admin._id }),
            CourseMaterial.countDocuments({ uploadedBy: admin._id })
        ]);
        
        res.json({ 
            success: true, 
            admin: { 
                name: `${admin.firstName} ${admin.surname}`, 
                email: admin.email, 
                role: admin.role 
            },
            contributions: { 
                questions, 
                materials 
            }
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== CEO: APP ANALYSIS ====================

router.get('/app-analysis', ceoAuth, async (req, res) => {
    try {
        const totalUsers = await User.countDocuments();
        const totalAdmins = await Admin.countDocuments({ status: 'approved' });
        const totalQuestions = await require('../models/Question').countDocuments();
        const totalCourses = await require('../models/Course').countDocuments();
        const totalMaterials = await require('../models/CourseMaterial').countDocuments();
        
        // Active users in last 7 days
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
            overview: {
                totalUsers,
                totalAdmins,
                totalQuestions,
                totalCourses,
                totalMaterials,
                activeUsers
            },
            usersByFaculty,
            usersByLevel,
            topUsers
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== EMAIL FUNCTIONS ====================

// Send approval email
async function sendApprovalEmail(email, name, password) {
    try {
        if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
            console.log('⚠️ Email credentials not configured. Skipping email.');
            return false;
        }

        const transporter = nodemailer.createTransport({
            service: 'gmail',
            auth: { 
                user: process.env.EMAIL_USER, 
                pass: process.env.EMAIL_PASS 
            }
        });

        await transporter.sendMail({
            from: `"OAU Exam CBT Practice" <${process.env.EMAIL_USER}>`,
            to: email,
            subject: '🎉 Admin Access Approved - OAU Exam CBT Practice',
            html: `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
                    <h1 style="color: #3b82f6;">Congratulations ${name}!</h1>
                    <p>Your admin application for <b>OAU Exam CBT Practice</b> has been <b style="color: #10b981;">approved</b>!</p>
                    <div style="background: #eff6ff; border: 2px solid #3b82f6; border-radius: 10px; padding: 16px; margin: 20px 0; text-align: center;">
                        <p style="color: #64748b; margin-bottom: 8px;">Your Admin Password:</p>
                        <p style="font-size: 24px; font-weight: 700; color: #3b82f6; letter-spacing: 2px;">${password}</p>
                    </div>
                    <p>📌 <b>Login here:</b></p>
                    <a href="https://oau-exam-cbt-practice.vercel.app/admin-login" style="display: inline-block; background: #3b82f6; color: white; padding: 12px 24px; border-radius: 10px; text-decoration: none; font-weight: 600;">Access Admin Panel</a>
                    <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;">
                    <p style="color: #94a3b8; font-size: 12px;">⚠️ Keep this password safe. Do not share with anyone.</p>
                </div>
            `
        });

        console.log(`✅ Approval email sent to ${email}`);
        return true;
    } catch (error) {
        console.error('❌ Email error:', error.message);
        return false;
    }
}

// Send rejection email
async function sendRejectionEmail(email, name) {
    try {
        if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) return false;

        const transporter = nodemailer.createTransport({
            service: 'gmail',
            auth: { 
                user: process.env.EMAIL_USER, 
                pass: process.env.EMAIL_PASS 
            }
        });

        await transporter.sendMail({
            from: `"OAU Exam CBT Practice" <${process.env.EMAIL_USER}>`,
            to: email,
            subject: 'Update on Your Admin Application - OAU Exam CBT Practice',
            html: `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
                    <h2>Dear ${name},</h2>
                    <p>Thank you for applying to become an admin at <b>OAU Exam CBT Practice</b>.</p>
                    <p>After careful review, we regret to inform you that your application has not been approved at this time.</p>
                    <p>You are welcome to apply again in the future.</p>
                </div>
            `
        });

        console.log(`📧 Rejection email sent to ${email}`);
        return true;
    } catch (error) {
        console.error('❌ Rejection email error:', error.message);
        return false;
    }
}

module.exports = router;
