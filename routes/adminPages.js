const express = require('express');
const router = express.Router();
const path = require('path');

// Admin auth check middleware
const adminAuth = (req, res, next) => {
    const adminToken = req.headers['x-admin-token'] || req.query.token;
    if (adminToken === process.env.ADMIN_PASSWORD) {
        return next();
    }
    res.status(401).json({ error: 'Unauthorized' });
};

// Verify admin token (for page access)
router.get('/verify', adminAuth, (req, res) => {
    res.json({ success: true, message: 'Admin verified' });
});

module.exports = router;
