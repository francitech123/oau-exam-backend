const express = require('express');
const router = express.Router();
const Coupon = require('../models/Coupon');
const User = require('../models/User');

// ==================== GET COUPON STATUS ====================
router.get('/status', async (req, res) => {
    try {
        let coupon = await Coupon.findOne({ code: 'OAUFREE2026', isActive: true });
        
        if (!coupon) {
            coupon = await Coupon.create({
                code: 'OAUFREE2026',
                maxUses: 2000,
                usedCount: 0,
                plan: 'semester',
                isActive: true
            });
        }
        
        res.json({ 
            success: true,
            remainingUses: coupon.maxUses - coupon.usedCount, 
            maxUses: coupon.maxUses, 
            code: coupon.code,
            plan: coupon.plan
        });
    } catch (error) { 
        res.status(500).json({ error: error.message }); 
    }
});

// ==================== VERIFY COUPON CODE ====================
router.post('/verify', async (req, res) => {
    try {
        const { code } = req.body;
        if (!code) return res.status(400).json({ error: 'Coupon code is required' });
        
        const coupon = await Coupon.findOne({ code: code.toUpperCase(), isActive: true });
        
        if (!coupon) {
            return res.status(404).json({ valid: false, error: 'Invalid coupon code. Please check and try again.' });
        }
        
        if (coupon.expiresAt && new Date() > new Date(coupon.expiresAt)) {
            return res.status(400).json({ valid: false, error: 'This coupon code has expired.' });
        }
        
        if (coupon.usedCount >= coupon.maxUses) {
            return res.status(400).json({ 
                valid: false, 
                error: `All ${coupon.maxUses.toLocaleString()} free slots have been claimed! Upgrade to premium for ₦2,000/semester.` 
            });
        }
        
        res.json({ 
            valid: true, 
            plan: coupon.plan,
            planName: coupon.plan === 'semester' ? 'Semester Plan (₦2,000 value)' : 'Full Session Plan (₦3,500 value)',
            remainingUses: coupon.maxUses - coupon.usedCount,
            message: '✅ Code valid! You get FREE premium access for 1 semester!' 
        });
    } catch (error) { 
        res.status(500).json({ error: error.message }); 
    }
});

// ==================== USE COUPON (Called during registration) ====================
router.post('/use', async (req, res) => {
    try {
        const { code, userId } = req.body;
        
        if (!code) return res.status(400).json({ error: 'Coupon code is required' });
        
        const coupon = await Coupon.findOne({ code: code.toUpperCase(), isActive: true });
        
        if (!coupon) return res.status(404).json({ error: 'Invalid coupon code' });
        if (coupon.expiresAt && new Date() > coupon.expiresAt) return res.status(400).json({ error: 'Coupon has expired' });
        if (coupon.usedCount >= coupon.maxUses) return res.status(400).json({ error: 'All free slots have been claimed' });
        
        // Increment coupon usage
        coupon.usedCount += 1;
        await coupon.save();
        
        // If userId provided, activate premium for that user
        if (userId) {
            const expiryDate = new Date();
            expiryDate.setMonth(expiryDate.getMonth() + 6); // 6 months for semester
            
            const user = await User.findByIdAndUpdate(userId, {
                // Payment system fields
                paymentStatus: 'active',
                paymentPlan: coupon.plan || 'semester',
                paymentDate: new Date(),
                paymentExpiry: expiryDate,
                paymentAmount: 0, // Free via coupon
                paymentReference: 'coupon-' + coupon.code + '-' + Date.now(),
                
                // Premium sync fields (CRITICAL - these are what access check reads)
                isPremium: true,
                premiumPlan: coupon.plan || 'semester',
                premiumActivatedAt: new Date(),
                premiumExpiry: expiryDate,
                
                // planType fields (for users.js compatibility)
                planType: 'premium',
                premiumExpiresAt: expiryDate,
                
                // Coupon tracking
                couponActivated: true,
                couponCode: coupon.code,
                
                // Add to payment history
                $push: {
                    paymentHistory: {
                        reference: 'coupon-' + coupon.code,
                        plan: coupon.plan || 'semester',
                        amount: 0,
                        date: new Date(),
                        status: 'coupon_activated'
                    }
                }
            }, { new: true });
            
            console.log(`🎟️ Coupon ${coupon.code} used by ${user.username || userId}. Premium until ${expiryDate.toISOString().split('T')[0]}`);
        }
        
        res.json({ 
            success: true, 
            message: 'Coupon applied! Premium activated for 1 semester.',
            remainingUses: coupon.maxUses - coupon.usedCount,
            plan: coupon.plan
        });
    } catch (error) { 
        res.status(500).json({ error: error.message }); 
    }
});

// ==================== APPLY COUPON TO EXISTING USER ====================
router.post('/apply', async (req, res) => {
    try {
        const { code } = req.body;
        // This uses the protect middleware from the route where it's mounted
        // or you can add protect here
        
        if (!code) return res.status(400).json({ error: 'Coupon code is required' });
        
        const coupon = await Coupon.findOne({ code: code.toUpperCase(), isActive: true });
        
        if (!coupon) return res.status(404).json({ error: 'Invalid coupon code' });
        if (coupon.expiresAt && new Date() > coupon.expiresAt) return res.status(400).json({ error: 'Coupon has expired' });
        if (coupon.usedCount >= coupon.maxUses) return res.status(400).json({ error: 'All free slots claimed' });
        
        // Get user from token (assuming protect middleware is used)
        const userId = req.user?._id;
        if (!userId) return res.status(401).json({ error: 'Login required to apply coupon' });
        
        // Check if user already has premium
        const user = await User.findById(userId);
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        const alreadyPremium = 
            (user.paymentStatus === 'active' && user.paymentExpiry && new Date() < new Date(user.paymentExpiry)) ||
            (user.isPremium && user.premiumExpiry && new Date() < new Date(user.premiumExpiry)) ||
            user.couponActivated;
            
        if (alreadyPremium) {
            return res.status(400).json({ error: 'You already have premium access!' });
        }
        
        // Increment coupon usage
        coupon.usedCount += 1;
        await coupon.save();
        
        // Activate premium
        const expiryDate = new Date();
        expiryDate.setMonth(expiryDate.getMonth() + 6);
        
        user.paymentStatus = 'active';
        user.paymentPlan = coupon.plan || 'semester';
        user.paymentDate = new Date();
        user.paymentExpiry = expiryDate;
        user.paymentAmount = 0;
        user.paymentReference = 'coupon-' + coupon.code + '-' + Date.now();
        
        user.isPremium = true;
        user.premiumPlan = coupon.plan || 'semester';
        user.premiumActivatedAt = new Date();
        user.premiumExpiry = expiryDate;
        
        user.planType = 'premium';
        user.premiumExpiresAt = expiryDate;
        
        user.couponActivated = true;
        user.couponCode = coupon.code;
        
        if (!user.paymentHistory) user.paymentHistory = [];
        user.paymentHistory.push({
            reference: 'coupon-' + coupon.code,
            plan: coupon.plan || 'semester',
            amount: 0,
            date: new Date(),
            status: 'coupon_activated'
        });
        
        await user.save();
        
        console.log(`🎟️ Coupon ${coupon.code} applied by ${user.username}. Premium until ${expiryDate.toISOString().split('T')[0]}`);
        
        // Send notification
        try {
            const Notification = require('../models/Notification');
            await Notification.create({
                user: user._id,
                title: '🎉 Premium Activated via Coupon!',
                message: `Your free semester plan is now active until ${expiryDate.toLocaleDateString()}. Enjoy full access to ALL courses!`,
                type: 'success'
            });
        } catch(e) {}
        
        res.json({
            success: true,
            message: '🎉 Coupon applied! Premium activated for 1 semester.',
            isPremium: true,
            plan: 'semester',
            expiry: expiryDate,
            daysLeft: Math.ceil((expiryDate - new Date()) / (1000 * 60 * 60 * 24)),
            remainingUses: coupon.maxUses - coupon.usedCount
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== ADMIN: GET COUPON STATS ====================
router.get('/admin-stats', async (req, res) => {
    try {
        const ceoPassword = req.headers['x-ceo-password'];
        if (ceoPassword !== process.env.CEO_PASSWORD) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        
        const coupon = await Coupon.findOne({ code: 'OAUFREE2026' });
        if (!coupon) {
            return res.json({ 
                code: 'OAUFREE2026', 
                used: 0, 
                max: 2000, 
                remaining: 2000,
                isActive: true,
                plan: 'semester'
            });
        }
        
        // Get users who used this coupon
        const couponUsers = await User.find({ couponCode: 'OAUFREE2026' })
            .select('fullName username email faculty level createdAt')
            .sort({ createdAt: -1 })
            .limit(50);
        
        res.json({
            code: coupon.code,
            used: coupon.usedCount,
            max: coupon.maxUses,
            remaining: coupon.maxUses - coupon.usedCount,
            isActive: coupon.isActive,
            plan: coupon.plan,
            recentUsers: couponUsers
        });
    } catch (error) { 
        res.status(500).json({ error: error.message }); 
    }
});

// ==================== ADMIN: UPDATE COUPON SETTINGS ====================
router.put('/admin-update', async (req, res) => {
    try {
        const ceoPassword = req.headers['x-ceo-password'];
        if (ceoPassword !== process.env.CEO_PASSWORD) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        
        const { maxUses, isActive, code, plan } = req.body;
        
        const coupon = await Coupon.findOneAndUpdate(
            { code: 'OAUFREE2026' },
            { 
                maxUses: maxUses || 2000, 
                isActive: isActive !== undefined ? isActive : true,
                code: code || 'OAUFREE2026',
                plan: plan || 'semester'
            },
            { upsert: true, new: true }
        );
        
        res.json({ 
            success: true, 
            message: 'Coupon settings updated',
            coupon 
        });
    } catch (error) { 
        res.status(500).json({ error: error.message }); 
    }
});

module.exports = router;
