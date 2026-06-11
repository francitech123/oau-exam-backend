const express = require('express');
const router = express.Router();
const User = require('../models/User');
const { protect } = require('../middleware/auth');

// Check if user has premium access
router.get('/check', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('isPremium premiumExpiry premiumPlan premiumActivatedAt');
        
        if (!user) {
            return res.status(404).json({ success: false, error: 'User not found' });
        }
        
        // Check if premium is active and not expired
        const isPremium = user.isPremium && 
                          user.premiumExpiry && 
                          new Date() < new Date(user.premiumExpiry);
        
        res.json({
            success: true,
            isPremium: isPremium,
            premiumExpiry: user.premiumExpiry,
            premiumPlan: user.premiumPlan || '',
            premiumActivatedAt: user.premiumActivatedAt
        });
    } catch (error) {
        console.error('Access check error:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Activate premium (for payment callback)
router.post('/activate', protect, async (req, res) => {
    try {
        const { plan, duration } = req.body;
        
        // Calculate expiry based on duration
        const expiry = new Date();
        if (duration === 'semester') {
            expiry.setMonth(expiry.getMonth() + 4); // 4 months per semester
        } else if (duration === 'year') {
            expiry.setFullYear(expiry.getFullYear() + 1);
        } else {
            expiry.setMonth(expiry.getMonth() + 4); // Default to semester
        }
        
        const user = await User.findByIdAndUpdate(
            req.user._id,
            {
                isPremium: true,
                premiumExpiry: expiry,
                premiumPlan: plan || 'semester',
                premiumActivatedAt: new Date()
            },
            { new: true }
        ).select('isPremium premiumExpiry premiumPlan');
        
        res.json({
            success: true,
            isPremium: true,
            premiumExpiry: user.premiumExpiry,
            premiumPlan: user.premiumPlan,
            message: 'Premium activated successfully!'
        });
    } catch (error) {
        console.error('Premium activation error:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Check premium status (public - for payment verification)
router.get('/status/:userId', async (req, res) => {
    try {
        const user = await User.findById(req.params.userId)
            .select('fullName isPremium premiumExpiry premiumPlan');
        
        if (!user) {
            return res.status(404).json({ success: false, error: 'User not found' });
        }
        
        const isActive = user.isPremium && 
                         user.premiumExpiry && 
                         new Date() < new Date(user.premiumExpiry);
        
        res.json({
            success: true,
            fullName: user.fullName,
            isPremium: isActive,
            premiumExpiry: user.premiumExpiry,
            premiumPlan: user.premiumPlan
        });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

module.exports = router;
