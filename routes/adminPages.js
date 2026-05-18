const express = require('express');
const router = express.Router();
const Admin = require('../models/Admin');
const AdminApplication = require('../models/AdminApplication');

// Verify admin token with role detection
const verifyAccess = async (req, res, next) => {
    const adminToken = req.headers['x-admin-token'] || req.query.token;
    const email = req.headers['x-admin-email'] || req.query.email;
    
    if (!adminToken) return res.status(401).json({ error: 'Password required' });
    
    // Check against CEO password
    if (adminToken === process.env.CEO_PASSWORD) {
        req.role = 'ceo';
        req.ceoName = 'FrancisTech';
        return next();
    }
    
    // Check against fixed admin password
    if (adminToken === process.env.ADMIN_PASSWORD) {
        if (email) {
            const admin = await Admin.findOne({ email: email.toLowerCase(), status: 'approved' });
            if (admin) {
                req.admin = admin;
                req.role = 'admin';
                return next();
            }
            const pending = await AdminApplication.findOne({ email: email.toLowerCase(), status: 'pending' });
            if (pending) return res.status(403).json({ error: 'Application still pending approval' });
            return res.status(403).json({ error: 'Email not authorized. Contact CEO.' });
        }
        req.role = 'unknown';
        return next();
    }
    
    res.status(401).json({ error: 'Invalid credentials' });
};

// Verify page access
router.get('/verify', verifyAccess, (req, res) => {
    if (req.role === 'ceo') {
        return res.json({ 
            success: true, 
            role: 'ceo', 
            name: 'FrancisTech', 
            message: 'CEO verified' 
        });
    }
    if (req.role === 'admin' && req.admin) {
        return res.json({ 
            success: true, 
            role: 'admin', 
            admin: {
                id: req.admin._id,
                name: `${req.admin.firstName} ${req.admin.surname}`,
                email: req.admin.email,
                role: req.admin.role,
                profilePicture: req.admin.profilePicture || '',
                performanceRate: req.admin.performanceRate || 0,
                totalContributions: req.admin.totalContributions || 0
            },
            message: 'Admin verified' 
        });
    }
    res.json({ success: true, role: 'authenticated', message: 'Password verified' });
});

module.exports = router;
