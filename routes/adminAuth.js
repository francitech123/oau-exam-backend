const express = require('express');
const router = express.Router();
const AdminApplication = require('../models/AdminApplication');
const nodemailer = require('nodemailer');

// ==================== CEO VERIFY ====================

// CEO: Verify password against environment variable
router.post('/verify-ceo', async (req, res) => {
    try {
        const { password } = req.body;
        
        if (!password) {
            return res.status(400).json({ error: 'Password is required' });
        }

        const CEO_PASSWORD = process.env.CEO_PASSWORD;
        
        if (!CEO_PASSWORD) {
            console.error('❌ CEO_PASSWORD not set in environment variables');
            return res.status(500).json({ error: 'CEO password not configured on server' });
        }
        
        if (password === CEO_PASSWORD) {
            console.log('✅ CEO verified successfully');
            res.json({ success: true, message: 'CEO verified' });
        } else {
            console.log('❌ Failed CEO verification attempt');
            res.status(401).json({ error: 'Incorrect password' });
        }
    } catch (error) {
        console.error('CEO verify error:', error);
        res.status(500).json({ error: 'Server error during verification' });
    }
});

// ==================== ADMIN APPLICATION ====================

// Apply for admin access
router.post('/apply', async (req, res) => {
    try {
        const { 
            surname, 
            firstName, 
            yearsOfExperience, 
            educationLevel, 
            phone, 
            email, 
            profilePicture 
        } = req.body;
        
        // Validate required fields
        if (!surname || !firstName) {
            return res.status(400).json({ error: 'Surname and first name are required' });
        }
        if (!email) {
            return res.status(400).json({ error: 'Email is required' });
        }
        if (!phone) {
            return res.status(400).json({ error: 'Phone number is required' });
        }

        // Check if email already applied
        const existingApplication = await AdminApplication.findOne({ 
            email: email.toLowerCase(),
            status: 'pending'
        });
        
        if (existingApplication) {
            return res.status(400).json({ 
                error: 'You already have a pending application. Please wait for approval.' 
            });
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
            status: 'pending',
            appliedAt: new Date()
        });

        console.log(`📝 New admin application: ${firstName} ${surname} (${email})`);

        res.status(201).json({ 
            success: true, 
            message: 'Application submitted successfully! We will review and get back to you via email. Keep an eye on your inbox and spam folder.',
            applicationId: application._id
        });

    } catch (error) {
        console.error('Apply error:', error);
        res.status(500).json({ error: 'Failed to submit application. Please try again.' });
    }
});

// Check application status by email
router.get('/application-status/:email', async (req, res) => {
    try {
        const email = req.params.email.toLowerCase();
        const application = await AdminApplication.findOne({ email })
            .sort({ appliedAt: -1 })
            .select('status appliedAt reviewedAt');
        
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

// ==================== CEO: MANAGE APPLICATIONS ====================

// CEO middleware - checks password from header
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

// CEO: Get all applications
router.get('/applications', ceoAuth, async (req, res) => {
    try {
        const applications = await AdminApplication.find()
            .sort({ appliedAt: -1 })
            .select('-__v');
        
        const stats = {
            total: applications.length,
            pending: applications.filter(a => a.status === 'pending').length,
            approved: applications.filter(a => a.status === 'approved').length,
            rejected: applications.filter(a => a.status === 'rejected').length
        };

        res.json({ 
            success: true, 
            stats,
            applications 
        });
    } catch (error) {
        console.error('Get applications error:', error);
        res.status(500).json({ error: 'Failed to load applications' });
    }
});

// CEO: Get single application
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

// CEO: Approve or Reject application
router.put('/applications/:id', ceoAuth, async (req, res) => {
    try {
        const { status, adminPassword } = req.body;
        
        if (!status || !['approved', 'rejected'].includes(status)) {
            return res.status(400).json({ error: 'Status must be "approved" or "rejected"' });
        }

        if (status === 'approved' && !adminPassword) {
            return res.status(400).json({ error: 'Admin password is required for approval' });
        }

        const updateData = {
            status,
            reviewedAt: new Date()
        };

        if (status === 'approved') {
            updateData.adminPassword = adminPassword;
        }

        const application = await AdminApplication.findByIdAndUpdate(
            req.params.id,
            updateData,
            { new: true }
        );

        if (!application) {
            return res.status(404).json({ error: 'Application not found' });
        }

        // Send email if approved
        if (status === 'approved' && application.email) {
            const emailSent = await sendApprovalEmail(
                application.email, 
                application.firstName, 
                adminPassword
            );
            
            if (emailSent) {
                console.log(`✅ Approval email sent to ${application.email}`);
            } else {
                console.log(`⚠️ Failed to send email to ${application.email}, but application was approved`);
            }
        }

        // Send rejection email
        if (status === 'rejected' && application.email) {
            await sendRejectionEmail(application.email, application.firstName);
        }

        res.json({ 
            success: true, 
            application,
            message: status === 'approved' 
                ? `✅ ${application.firstName} ${application.surname} approved! Email sent with password.` 
                : `❌ ${application.firstName} ${application.surname} rejected.`
        });

    } catch (error) {
        console.error('Update application error:', error);
        res.status(500).json({ error: 'Failed to update application' });
    }
});

// CEO: Delete application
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

// ==================== EMAIL FUNCTIONS ====================

// Send approval email
async function sendApprovalEmail(email, name, password) {
    try {
        // Check if email credentials are configured
        if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
            console.log('⚠️ Email credentials not configured. Skipping email send.');
            console.log(`📧 Would have sent to ${email}: Password = ${password}`);
            return false;
        }

        const transporter = nodemailer.createTransport({
            service: 'gmail',
            auth: { 
                user: process.env.EMAIL_USER, 
                pass: process.env.EMAIL_PASS 
            }
        });

        const mailOptions = {
            from: `"OAU Exam CBT Practice" <${process.env.EMAIL_USER}>`,
            to: email,
            subject: '🎉 Admin Access Approved - OAU Exam CBT Practice',
            html: `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
                    <div style="text-align: center; margin-bottom: 30px;">
                        <h1 style="color: #3b82f6;">🎉 Congratulations ${name}!</h1>
                    </div>
                    
                    <div style="background: #f8fafc; border-radius: 12px; padding: 24px; margin-bottom: 20px;">
                        <p style="font-size: 16px; color: #1e293b;">Your admin application for <b>OAU Exam CBT Practice</b> has been <b style="color: #10b981;">approved</b>!</p>
                        
                        <div style="background: #eff6ff; border: 2px solid #3b82f6; border-radius: 10px; padding: 16px; margin: 20px 0; text-align: center;">
                            <p style="color: #64748b; margin-bottom: 8px;">Your Admin Password:</p>
                            <p style="font-size: 24px; font-weight: 700; color: #3b82f6; letter-spacing: 2px; margin: 0;">${password}</p>
                        </div>
                        
                        <p style="color: #475569;">📌 <b>Login here:</b></p>
                        <a href="https://oau-exam-cbt-practice.vercel.app/admin-login" 
                           style="display: inline-block; background: #3b82f6; color: white; padding: 12px 24px; border-radius: 10px; text-decoration: none; font-weight: 600; margin: 10px 0;">
                            🔓 Access Admin Panel
                        </a>
                    </div>
                    
                    <div style="background: #fef3c7; border: 1px solid #f59e0b; border-radius: 10px; padding: 16px;">
                        <p style="color: #92400e; margin: 0; font-size: 14px;">
                            ⚠️ <b>Important:</b> Keep this password safe. Do not share it with anyone. 
                            If you believe this was sent in error, please contact support immediately.
                        </p>
                    </div>
                    
                    <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;">
                    
                    <p style="color: #94a3b8; font-size: 12px; text-align: center;">
                        OAU Exam CBT Practice © 2026 by FrancisTech<br>
                        This is an automated message. Please do not reply directly to this email.
                    </p>
                </div>
            `
        };

        const info = await transporter.sendMail(mailOptions);
        console.log(`📧 Approval email sent to ${email}: ${info.messageId}`);
        return true;

    } catch (error) {
        console.error('❌ Email send error:', error.message);
        return false;
    }
}

// Send rejection email
async function sendRejectionEmail(email, name) {
    try {
        if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
            console.log('⚠️ Email credentials not configured. Skipping rejection email.');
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
            subject: 'Update on Your Admin Application - OAU Exam CBT Practice',
            html: `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
                    <h2>Dear ${name},</h2>
                    <p>Thank you for applying to become an admin at <b>OAU Exam CBT Practice</b>.</p>
                    <p>After careful review, we regret to inform you that your application has not been approved at this time.</p>
                    <p>You are welcome to apply again in the future.</p>
                    <hr>
                    <p style="color: #94a3b8; font-size: 12px;">OAU Exam CBT Practice © 2026 by FrancisTech</p>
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
