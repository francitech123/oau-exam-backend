const express = require('express');
const router = express.Router();
const User = require('../models/User');
const { protect } = require('../middleware/auth');
const https = require('https');
const crypto = require('crypto');

// ==================== PAYMENT PLANS ====================
const PLANS = {
    semester: {
        name: 'Semester Plan',
        amount: 200000, // ₦2,000 in kobo
        durationMonths: 6,
        features: ['All 72+ courses', '45k+ question bank', 'AI Tutor', 'Leaderboard', 'Analytics']
    },
    full_session: {
        name: 'Full Session Plan',
        amount: 350000, // ₦3,500 in kobo
        durationMonths: 12,
        features: ['All Semester features', 'Both semesters', 'Priority support', 'Course materials', 'Certificate']
    }
};

// ==================== INITIALIZE PAYMENT ====================
router.post('/initialize', protect, async (req, res) => {
    try {
        const { plan } = req.body;
        const user = await User.findById(req.user._id);
        
        if (!PLANS[plan]) {
            return res.status(400).json({ error: 'Invalid plan selected' });
        }

        // Check if user already has active plan
        if (user.paymentStatus === 'active' && user.paymentExpiry && new Date() < new Date(user.paymentExpiry)) {
            return res.status(400).json({ 
                error: 'You already have an active plan until ' + new Date(user.paymentExpiry).toLocaleDateString() 
            });
        }

        const selectedPlan = PLANS[plan];
        const reference = 'OAU-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex');

        // Save pending transaction to user
        user.pendingPayment = {
            reference,
            plan,
            amount: selectedPlan.amount / 100,
            initiatedAt: new Date()
        };
        await user.save();

        const params = JSON.stringify({
            email: user.email || user.username + '@oau.edu.ng',
            amount: selectedPlan.amount,
            currency: 'NGN',
            reference: reference,
            metadata: {
                userId: user._id.toString(),
                plan: plan,
                planName: selectedPlan.name,
                username: user.username,
                custom_fields: [
                    { display_name: 'Plan', variable_name: 'plan', value: selectedPlan.name },
                    { display_name: 'User ID', variable_name: 'user_id', value: user._id.toString() }
                ]
            },
            callback_url: 'https://oau-exam-cbt-practice.vercel.app/payment-verify'
        });

        const options = {
            hostname: 'api.paystack.co',
            port: 443,
            path: '/transaction/initialize',
            method: 'POST',
            headers: {
                Authorization: 'Bearer ' + process.env.PAYSTACK_SECRET_KEY,
                'Content-Type': 'application/json',
                'Cache-Control': 'no-cache'
            }
        };

        const paystackReq = https.request(options, (paystackRes) => {
            let data = '';
            paystackRes.on('data', (chunk) => { data += chunk; });
            paystackRes.on('end', () => {
                try {
                    const response = JSON.parse(data);
                    if (response.status) {
                        console.log(`💳 Payment initialized: ${user.username} - ${selectedPlan.name} (Ref: ${reference})`);
                        res.json({ 
                            success: true, 
                            authorization_url: response.data.authorization_url,
                            reference: response.data.reference,
                            plan: selectedPlan.name,
                            amount: selectedPlan.amount / 100
                        });
                    } else {
                        res.status(400).json({ error: response.message || 'Payment initialization failed' });
                    }
                } catch(e) {
                    res.status(500).json({ error: 'Invalid response from payment provider' });
                }
            });
        });

        paystackReq.on('error', (error) => {
            console.error('Paystack error:', error);
            res.status(500).json({ error: 'Payment service temporarily unavailable' });
        });

        paystackReq.write(params);
        paystackReq.end();

    } catch (error) {
        console.error('Payment init error:', error);
        res.status(500).json({ error: 'Failed to initialize payment' });
    }
});

// ==================== VERIFY PAYMENT ====================
router.get('/verify/:reference', protect, async (req, res) => {
    try {
        const { reference } = req.params;
        const user = await User.findById(req.user._id);

        // Check if this reference was already processed
        if (user.paymentReference === reference && user.paymentStatus === 'active') {
            return res.json({ 
                success: true, 
                alreadyVerified: true,
                message: 'Payment already verified',
                plan: user.paymentPlan,
                expiry: user.paymentExpiry
            });
        }

        const options = {
            hostname: 'api.paystack.co',
            port: 443,
            path: '/transaction/verify/' + reference,
            method: 'GET',
            headers: {
                Authorization: 'Bearer ' + process.env.PAYSTACK_SECRET_KEY
            }
        };

        https.get(options, (paystackRes) => {
            let data = '';
            paystackRes.on('data', (chunk) => { data += chunk; });
            paystackRes.on('end', async () => {
                try {
                    const response = JSON.parse(data);
                    
                    if (response.status && response.data.status === 'success') {
                        const paystackData = response.data;
                        const metadata = paystackData.metadata;
                        const plan = metadata.plan || user.pendingPayment?.plan || 'semester';
                        const selectedPlan = PLANS[plan];
                        
                        // Calculate expiry date
                        const expiryDate = new Date();
                        expiryDate.setMonth(expiryDate.getMonth() + (selectedPlan?.durationMonths || 6));
                        
                        // ==================== UPDATE USER ====================
                        // This is the CRITICAL section - must sync ALL premium fields
                        const updatedUser = await User.findByIdAndUpdate(user._id, {
                            // Payment system fields
                            paymentStatus: 'active',
                            paymentPlan: plan,
                            paymentReference: reference,
                            paymentAmount: paystackData.amount / 100,
                            paymentDate: new Date(),
                            paymentExpiry: expiryDate,
                            paymentMethod: paystackData.channel || 'paystack',
                            
                            // ===== PREMIUM SYNC FIELDS (CRITICAL FIX) =====
                            isPremium: true,
                            premiumPlan: plan,
                            premiumActivatedAt: new Date(),
                            premiumExpiry: expiryDate,
                            // ===== END PREMIUM SYNC =====
                            
                            // Add to payment history
                            $push: {
                                paymentHistory: {
                                    reference,
                                    plan,
                                    amount: paystackData.amount / 100,
                                    date: new Date(),
                                    status: 'success'
                                }
                            },
                            
                            // Clear pending payment
                            $unset: { pendingPayment: '' }
                        }, { new: true });

                        console.log(`✅ Payment verified: ${user.username} - ${selectedPlan?.name} - Expires: ${expiryDate.toLocaleDateString()}`);
                        console.log(`✅ Premium synced: isPremium=${updatedUser.isPremium}, premiumPlan=${updatedUser.premiumPlan}, premiumExpiry=${updatedUser.premiumExpiry?.toISOString()}`);
                        
                        // Send notification to user
                        try {
                            const Notification = require('../models/Notification');
                            await Notification.create({
                                user: user._id,
                                title: '🎉 Payment Successful!',
                                message: `Your ${selectedPlan?.name} is now active until ${expiryDate.toLocaleDateString()}. You now have access to ALL courses! Happy studying! 📚`,
                                type: 'success'
                            });
                        } catch(notifErr) {
                            console.log('Notification creation failed:', notifErr.message);
                        }

                        res.json({ 
                            success: true, 
                            message: 'Payment verified successfully!',
                            plan: selectedPlan?.name,
                            planType: plan,
                            amount: paystackData.amount / 100,
                            expiry: expiryDate,
                            reference: reference,
                            isPremium: true,
                            daysLeft: Math.ceil((expiryDate - new Date()) / (1000 * 60 * 60 * 24))
                        });
                    } else {
                        res.status(400).json({ 
                            error: 'Payment verification failed',
                            status: response.data?.status || 'unknown'
                        });
                    }
                } catch(e) {
                    console.error('Verification parse error:', e);
                    res.status(500).json({ error: 'Failed to process verification' });
                }
            });
        }).on('error', (error) => {
            console.error('Verification error:', error);
            res.status(500).json({ error: 'Verification service unavailable' });
        });

    } catch (error) {
        console.error('Verify payment error:', error);
        res.status(500).json({ error: 'Failed to verify payment' });
    }
});

// ==================== GET PAYMENT STATUS ====================
router.get('/status', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('paymentStatus paymentPlan paymentExpiry paymentAmount paymentDate paymentReference paymentHistory isPremium premiumPlan premiumExpiry premiumActivatedAt');
        
        // Check if expired
        const isExpired = user.paymentExpiry && new Date() > new Date(user.paymentExpiry);
        
        if (isExpired && user.paymentStatus === 'active') {
            user.paymentStatus = 'expired';
            user.isPremium = false;
            await user.save();
            console.log(`⏰ Payment expired for ${req.user.username}`);
        }

        const isActive = user.paymentStatus === 'active' && !isExpired;

        res.json({ 
            success: true, 
            payment: {
                status: user.paymentStatus || 'inactive',
                plan: user.paymentPlan || 'none',
                planLabel: PLANS[user.paymentPlan]?.name || 'Free Trial',
                amount: user.paymentAmount || 0,
                date: user.paymentDate || null,
                expiry: user.paymentExpiry || null,
                isActive: isActive,
                isExpired: isExpired,
                daysLeft: user.paymentExpiry 
                    ? Math.ceil((new Date(user.paymentExpiry) - new Date()) / (1000 * 60 * 60 * 24)) 
                    : 0,
                history: user.paymentHistory || [],
                reference: user.paymentReference || '',
                // Premium sync fields
                isPremium: user.isPremium || false,
                premiumPlan: user.premiumPlan || '',
                premiumExpiry: user.premiumExpiry || null
            }
        });
    } catch (error) {
        console.error('Payment status error:', error);
        res.status(500).json({ error: 'Failed to get payment status' });
    }
});

// ==================== CHECK ACCESS (Middleware) ====================
const checkPaymentAccess = async (req, res, next) => {
    try {
        // Allow admin/CEO
        if (req.isAdmin || req.isCEO) return next();
        
        const user = await User.findById(req.user._id);
        if (!user) return res.status(401).json({ error: 'User not found' });
        
        // Check if premium is active from any field
        const isActive = (
            (user.paymentStatus === 'active' && user.paymentExpiry && new Date() < new Date(user.paymentExpiry)) ||
            (user.isPremium && user.premiumExpiry && new Date() < new Date(user.premiumExpiry))
        );
        
        if (!isActive && user.paymentStatus === 'inactive') {
            return res.status(402).json({ 
                error: 'Payment required',
                message: 'Please subscribe to access premium features',
                code: 'PAYMENT_REQUIRED'
            });
        }
        
        if (!isActive && user.paymentExpiry && new Date() > new Date(user.paymentExpiry)) {
            if (user.paymentStatus === 'active') {
                user.paymentStatus = 'expired';
                user.isPremium = false;
                await user.save();
            }
            return res.status(402).json({ 
                error: 'Subscription expired',
                message: 'Your plan has expired. Please renew to continue.',
                expiredOn: user.paymentExpiry,
                code: 'SUBSCRIPTION_EXPIRED'
            });
        }
        
        next();
    } catch (error) {
        res.status(500).json({ error: 'Access check failed' });
    }
};

// ==================== RENEW PAYMENT ====================
router.post('/renew', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id);
        const lastPlan = user.paymentPlan || 'semester';
        
        // Re-initialize with the same plan
        req.body.plan = lastPlan;
        
        // Call initialize logic directly
        const { plan } = req.body;
        
        if (!PLANS[plan]) {
            return res.status(400).json({ error: 'Invalid plan selected' });
        }

        const selectedPlan = PLANS[plan];
        const reference = 'OAU-RENEW-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex');

        user.pendingPayment = {
            reference,
            plan,
            amount: selectedPlan.amount / 100,
            initiatedAt: new Date()
        };
        await user.save();

        const params = JSON.stringify({
            email: user.email || user.username + '@oau.edu.ng',
            amount: selectedPlan.amount,
            currency: 'NGN',
            reference: reference,
            metadata: {
                userId: user._id.toString(),
                plan: plan,
                planName: selectedPlan.name,
                username: user.username
            },
            callback_url: 'https://oau-exam-cbt-practice.vercel.app/payment-verify'
        });

        const options = {
            hostname: 'api.paystack.co',
            port: 443,
            path: '/transaction/initialize',
            method: 'POST',
            headers: {
                Authorization: 'Bearer ' + process.env.PAYSTACK_SECRET_KEY,
                'Content-Type': 'application/json'
            }
        };

        const paystackReq = https.request(options, (paystackRes) => {
            let data = '';
            paystackRes.on('data', (chunk) => { data += chunk; });
            paystackRes.on('end', () => {
                try {
                    const response = JSON.parse(data);
                    if (response.status) {
                        console.log(`💳 Renewal initialized: ${user.username} - ${selectedPlan.name}`);
                        res.json({ 
                            success: true, 
                            authorization_url: response.data.authorization_url,
                            reference: response.data.reference,
                            plan: selectedPlan.name,
                            amount: selectedPlan.amount / 100
                        });
                    } else {
                        res.status(400).json({ error: response.message || 'Renewal failed' });
                    }
                } catch(e) {
                    res.status(500).json({ error: 'Invalid response' });
                }
            });
        });

        paystackReq.on('error', (error) => {
            console.error('Renewal error:', error);
            res.status(500).json({ error: 'Payment service unavailable' });
        });

        paystackReq.write(params);
        paystackReq.end();

    } catch (error) {
        console.error('Renew error:', error);
        res.status(500).json({ error: 'Failed to renew' });
    }
});

// ==================== MANUALLY ACTIVATE PREMIUM (Admin Only) ====================
router.post('/manual-activate', protect, async (req, res) => {
    try {
        // Check if admin
        if (!req.user.isAdmin) {
            return res.status(403).json({ error: 'Admin access required' });
        }

        const { userId, plan, durationMonths } = req.body;
        
        if (!userId) {
            return res.status(400).json({ error: 'User ID is required' });
        }

        const targetUser = await User.findById(userId);
        if (!targetUser) {
            return res.status(404).json({ error: 'User not found' });
        }

        const selectedPlan = PLANS[plan] || PLANS['semester'];
        const months = durationMonths || selectedPlan.durationMonths;
        const expiryDate = new Date();
        expiryDate.setMonth(expiryDate.getMonth() + months);

        // Update ALL premium fields
        targetUser.paymentStatus = 'active';
        targetUser.paymentPlan = plan || 'semester';
        targetUser.paymentDate = new Date();
        targetUser.paymentExpiry = expiryDate;
        targetUser.paymentAmount = 0;
        targetUser.paymentReference = 'admin-manual-' + Date.now();
        
        // SYNC PREMIUM FIELDS
        targetUser.isPremium = true;
        targetUser.premiumPlan = plan || 'semester';
        targetUser.premiumActivatedAt = new Date();
        targetUser.premiumExpiry = expiryDate;

        if (!targetUser.paymentHistory) targetUser.paymentHistory = [];
        targetUser.paymentHistory.push({
            reference: targetUser.paymentReference,
            plan: plan || 'semester',
            amount: 0,
            date: new Date(),
            status: 'admin_activated'
        });

        await targetUser.save();

        console.log(`👑 Admin manually activated premium for ${targetUser.username} until ${expiryDate.toLocaleDateString()}`);

        // Send notification
        try {
            const Notification = require('../models/Notification');
            await Notification.create({
                user: targetUser._id,
                title: '🎉 Premium Activated by Admin!',
                message: `Your ${selectedPlan.name} has been activated until ${expiryDate.toLocaleDateString()}. Enjoy full access!`,
                type: 'success'
            });
        } catch(e) {}

        res.json({
            success: true,
            message: `Premium activated for ${targetUser.username} until ${expiryDate.toLocaleDateString()}`,
            plan: selectedPlan.name,
            expiry: expiryDate,
            daysLeft: Math.ceil((expiryDate - new Date()) / (1000 * 60 * 60 * 24))
        });
    } catch (error) {
        console.error('Manual activate error:', error);
        res.status(500).json({ error: 'Failed to activate premium' });
    }
});

// ==================== WEBHOOK (Paystack server callback) ====================
router.post('/webhook', async (req, res) => {
    try {
        const event = req.body;

        // Verify webhook signature (recommended for production)
        // const hash = crypto.createHmac('sha512', process.env.PAYSTACK_SECRET_KEY)
        //     .update(JSON.stringify(req.body)).digest('hex');
        // if (hash !== req.headers['x-paystack-signature']) {
        //     return res.sendStatus(401);
        // }

        if (event.event === 'charge.success') {
            const paystackData = event.data;
            const metadata = paystackData.metadata || {};
            const userId = metadata.userId;
            const plan = metadata.plan || 'semester';
            const selectedPlan = PLANS[plan];

            if (userId && selectedPlan) {
                const expiryDate = new Date();
                expiryDate.setMonth(expiryDate.getMonth() + selectedPlan.durationMonths);

                await User.findByIdAndUpdate(userId, {
                    paymentStatus: 'active',
                    paymentPlan: plan,
                    paymentReference: paystackData.reference,
                    paymentAmount: paystackData.amount / 100,
                    paymentDate: new Date(),
                    paymentExpiry: expiryDate,
                    paymentMethod: paystackData.channel || 'paystack',
                    
                    // SYNC PREMIUM FIELDS
                    isPremium: true,
                    premiumPlan: plan,
                    premiumActivatedAt: new Date(),
                    premiumExpiry: expiryDate,
                    
                    $push: {
                        paymentHistory: {
                            reference: paystackData.reference,
                            plan,
                            amount: paystackData.amount / 100,
                            date: new Date(),
                            status: 'success'
                        }
                    }
                });

                console.log(`🌐 Webhook: Premium activated for user ${userId} until ${expiryDate.toLocaleDateString()}`);
            }
        }

        res.sendStatus(200);
    } catch (error) {
        console.error('Webhook error:', error);
        res.sendStatus(500);
    }
});

// Export middleware for other routes
router.checkPaymentAccess = checkPaymentAccess;

module.exports = router;
