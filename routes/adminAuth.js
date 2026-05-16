const express = require('express');
const router = express.Router();
const AdminApplication = require('../models/AdminApplication');
const nodemailer = require('nodemailer');

// CEO Password (from env)
const CEO_PASSWORD = process.env.CEO_PASSWORD || 'ceo123456';

// Apply for admin
router.post('/apply', async (req, res) => {
    try {
        const { surname, firstName, yearsOfExperience, educationLevel, phone, email, profilePicture } = req.body;
        
        if (!surname || !firstName || !email || !phone) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        const application = await AdminApplication.create({
            surname, firstName, yearsOfExperience, educationLevel, phone, email, profilePicture,
            status: 'pending', appliedAt: new Date()
        });

        res.json({ success: true, message: 'Application submitted! We will review and get back to you via email.' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// CEO: Get all applications
router.get('/applications', async (req, res) => {
    try {
        const ceoPassword = req.headers['x-ceo-password'];
        if (ceoPassword !== CEO_PASSWORD) return res.status(401).json({ error: 'Unauthorized' });

        const applications = await AdminApplication.find().sort({ appliedAt: -1 });
        res.json({ success: true, applications });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// CEO: Approve/Reject application
router.put('/applications/:id', async (req, res) => {
    try {
        const ceoPassword = req.headers['x-ceo-password'];
        if (ceoPassword !== CEO_PASSWORD) return res.status(401).json({ error: 'Unauthorized' });

        const { status, adminPassword } = req.body;
        const application = await AdminApplication.findByIdAndUpdate(
            req.params.id,
            { status, adminPassword, reviewedAt: new Date() },
            { new: true }
        );

        // Send email if approved
        if (status === 'approved' && application.email) {
            await sendApprovalEmail(application.email, application.firstName, adminPassword);
        }

        res.json({ success: true, application, message: status === 'approved' ? 'Approved & email sent!' : 'Rejected' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Send approval email
async function sendApprovalEmail(email, name, password) {
    const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS }
    });

    await transporter.sendMail({
        from: process.env.EMAIL_USER,
        to: email,
        subject: '🎉 Admin Access Approved - OAU Exam Plug',
        html: `
            <h2>Congratulations ${name}!</h2>
            <p>Your admin application for <b>OAU Exam Plug</b> has been <b>approved</b>.</p>
            <p>Your admin password is: <b style="font-size:1.2rem;color:#3b82f6">${password}</b></p>
            <p>Login at: <a href="https://oau-exam-plug.vercel.app/admin-login.html">Admin Panel</a></p>
            <hr>
            <p style="color:#64748b;font-size:0.8rem">Keep this password safe. Do not share.</p>
        `
    });

    console.log(`✅ Approval email sent to ${email}`);
}

module.exports = router;
