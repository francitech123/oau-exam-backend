const express = require('express');
const router = express.Router();
const Admin = require('../models/Admin');
const AdminApplication = require('../models/AdminApplication');

// Verify admin token (from Render env)
const verifyAdminToken = async (req, res, next) => {
    const adminToken = req.headers['x-admin-token'] || req.query.token;
    const email = req.headers['x-admin-email'] || req.query.email;
    
    if (!adminToken) return res.status(401).json({ error: 'Password required' });
    
    // Check against fixed admin password
    if (adminToken === process.env.ADMIN_PASSWORD) {
        // If email provided, check if admin is approved
        if (email) {
            const admin = await Admin.findOne({ email: email.toLowerCase(), status: 'approved' });
            if (admin) {
                req.admin = admin;
                req.role = 'admin';
                return next();
            }
            // Check if email is pending
            const pending = await AdminApplication.findOne({ email: email.toLowerCase(), status: 'pending' });
            if (pending) return res.status(403).json({ error: 'Application still pending approval' });
            return res.status(403).json({ error: 'Email not authorized' });
        }
        req.role = 'unknown';
        return next();
    }
    
    // Check against CEO password
    if (adminToken === process.env.CEO_PASSWORD) {
        req.role = 'ceo';
        req.ceoName = 'FrancisTech';
        return next();
    }
    
    res.status(401).json({ error: 'Invalid credentials' });
};

// Verify page access
router.get('/verify', verifyAdminToken, (req, res) => {
    if (req.role === 'ceo') {
        return res.json({ success: true, role: 'ceo', name: 'FrancisTech', message: 'CEO verified' });
    }
    if (req.role === 'admin' && req.admin) {
        return res.json({ 
            success: true, 
            role: 'admin', 
            admin: {
                name: `${req.admin.firstName} ${req.admin.surname}`,
                email: req.admin.email,
                role: req.admin.role,
                profilePicture: req.admin.profilePicture,
                performanceRate: req.admin.performanceRate,
                totalContributions: req.admin.totalContributions
            },
            message: 'Admin verified' 
        });
    }
    res.json({ success: true, role: 'authenticated', message: 'Password verified' });
});

// Get current admin profile
router.get('/profile', verifyAdminToken, async (req, res) => {
    if (!req.admin) return res.status(401).json({ error: 'Not authenticated as admin' });
    res.json({ success: true, admin: req.admin });
});

module.exports = router;
