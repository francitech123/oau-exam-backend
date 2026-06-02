const express = require('express');
const router = express.Router();
const Coupon = require('../models/Coupon');

// Get coupon status (remaining uses)
router.get('/status', async (req, res) => {
    try {
        const coupon = await Coupon.findOne({ code: 'OAUFREE2026', isActive: true });
        if (!coupon) {
            // Auto-create the coupon if it doesn't exist
            const newCoupon = await Coupon.create({
                code: 'OAUFREE2026',
                maxUses: 2000,
                usedCount: 0,
                plan: 'semester',
                isActive: true
            });
            return res.json({ 
                remainingUses: 2000, 
                maxUses: 2000, 
                code: 'OAUFREE2026' 
            });
        }
        res.json({ 
            remainingUses: coupon.maxUses - coupon.usedCount, 
            maxUses: coupon.maxUses, 
            code: coupon.code 
        });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// Verify coupon code
router.post('/verify', async (req, res) => {
    try {
        const { code } = req.body;
        if (!code) return res.status(400).json({ error: 'Code required' });
        
        const coupon = await Coupon.findOne({ code: code.toUpperCase(), isActive: true });
        
        if (!coupon) {
            return res.status(404).json({ valid: false, error: 'Invalid code' });
        }
        
        if (coupon.expiresAt && new Date() > coupon.expiresAt) {
            return res.status(400).json({ valid: false, error: 'Code has expired' });
        }
        
        if (coupon.usedCount >= coupon.maxUses) {
            return res.status(400).json({ valid: false, error: 'All 2,000 free slots have been claimed!' });
        }
        
        res.json({ 
            valid: true, 
            plan: coupon.plan, 
            remainingUses: coupon.maxUses - coupon.usedCount,
            message: 'Code valid! You get FREE premium access!' 
        });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// Use coupon (called during registration)
router.post('/use', async (req, res) => {
    try {
        const { code } = req.body;
        if (!code) return res.status(400).json({ error: 'Code required' });
        
        const coupon = await Coupon.findOne({ code: code.toUpperCase(), isActive: true });
        
        if (!coupon) return res.status(404).json({ error: 'Invalid code' });
        if (coupon.usedCount >= coupon.maxUses) return res.status(400).json({ error: 'All slots claimed' });
        
        coupon.usedCount += 1;
        await coupon.save();
        
        res.json({ success: true, remainingUses: coupon.maxUses - coupon.usedCount });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

module.exports = router;
// Admin: Get coupon stats
router.get('/admin-stats', async (req, res) => {
    try {
        const ceoPassword = req.headers['x-ceo-password'];
        if (ceoPassword !== process.env.CEO_PASSWORD) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        
        const coupon = await Coupon.findOne({ code: 'OAUFREE2026' });
        if (!coupon) {
            return res.json({ code: 'OAUFREE2026', used: 0, max: 2000, remaining: 2000 });
        }
        
        res.json({
            code: coupon.code,
            used: coupon.usedCount,
            max: coupon.maxUses,
            remaining: coupon.maxUses - coupon.usedCount,
            isActive: coupon.isActive
        });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// Admin: Reset or update coupon
router.put('/admin-update', async (req, res) => {
    try {
        const ceoPassword = req.headers['x-ceo-password'];
        if (ceoPassword !== process.env.CEO_PASSWORD) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        
        const { maxUses, isActive, code } = req.body;
        const coupon = await Coupon.findOneAndUpdate(
            { code: 'OAUFREE2026' },
            { 
                maxUses: maxUses || 2000, 
                isActive: isActive !== undefined ? isActive : true,
                code: code || 'OAUFREE2026'
            },
            { upsert: true, new: true }
        );
        
        res.json({ success: true, coupon });
    } catch (error) { res.status(500).json({ error: error.message }); }
});
