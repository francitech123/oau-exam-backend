const express = require('express');
const router = express.Router();
const User = require('../models/User');
const { protect } = require('../middleware/auth');
const https = require('https');
const crypto = require('crypto');

// ==================== PLANS ====================
const PLANS = {
    semester: {
        name: 'Semester Plan',
        amount: 2000, // Naira
        amountKobo: 200000, // Kobo for Paystack
        durationMonths: 6,
        label: '1 Semester',
        features: ['All 72+ courses', '45k+ question bank', 'AI Tutor', 'Leaderboard', 'Analytics']
    },
    full_session: {
        name: 'Full Session Plan',
        amount: 3500,
        amountKobo: 350000,
        durationMonths: 12,
        label: 'Full Academic Session',
        features: ['All Semester features', 'Both semesters', 'Priority support', 'Course materials', 'Certificate']
    }
};

// ==================== VERIFY PAYSTACK SIGNATURE ====================
function verifyPaystackSignature(req) {
    const hash = crypto
        .createHmac('sha512', process.env.PAYSTACK_SECRET_KEY)
        .update(JSON.stringify(req.body))
        .digest('hex');
    return hash === req.headers['x-paystack-signature'];
}

// ==================== GET PLANS ====================
router.get('/plans', async (req, res) => {
    res.json({
        success: true,
        plans: [
            {
                id: 'semester',
                name: 'Semester Plan',
                amount: 2000,
                duration: '6 months (1 Semester)',
                features: PLANS.semester.features,
                popular: true,
                badge: 'Best Value'
            },
            {
                id: 'full_session',
                name: 'Full Session Plan',
                amount: 3500,
                duration: '12 months (Full Session)',
                features: PLANS.full_session.features,
                popular: false,
                badge: 'Most Complete'
            }
        ]
    });
});

// ==================== INITIALIZE PAYMENT ====================
router.post('/initialize', protect, async (req, res) => {
    try {
        const { plan } = req.body;
        const user = await User.findById(req.user._id);

        if (!PLANS[plan]) {
            return res.status(400).json({ error: 'Invalid plan selected' });
        }

        // Check if already active
        if (user.paymentStatus === 'active' && user.paymentExpiry && new Date() < new Date(user.paymentExpiry)) {
            return res.status(400).json({
                error: 'You already have an active plan until ' + new Date(user.paymentExpiry).toLocaleDateString()
            });
        }

        const selectedPlan = PLANS[plan];
        const reference = 'OAU-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex');

        // Save pending transaction
        user.pendingPayment = {
            reference,
            plan,
            amount: selectedPlan.amount,
            initiatedAt: new Date()
        };
        await user.save();

        const params = JSON.stringify({
            email: user.email || user.username + '@oau.edu.ng',
            amount: selectedPlan.amountKobo,
            currency: 'NGN',
            reference: reference,
            metadata: {
                userId: user._id.toString(),
                plan: plan,
                username: user.username
            },
            callback_url: (process.env.FRONTEND_URL || 'https://oau-exam-cbt-practice.vercel.app') + '/payment-success'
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
                        console.log(`💳 Payment initialized: ${user.username} - ${selectedPlan.name} (Ref: ${reference})`);
                        res.json({
                            success: true,
                            authorization_url: response.data.authorization_url,
                            reference: response.data.reference,
                            plan: selectedPlan.name,
                            amount: selectedPlan.amount
                        });
                    } else {
                        res.status(400).json({ error: response.message || 'Payment initialization failed' });
                    }
                } catch (e) {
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

        // Already verified?
        if (user.paymentReference === reference && user.paymentStatus === 'active') {
            return res.json({
                success: true,
                alreadyVerified: true,
                message: 'Payment already verified',
                isPremium: true,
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
                        const metadata = paystackData.metadata || {};
                        const plan = metadata.plan || user.pendingPayment?.plan || 'semester';
                        const selectedPlan = PLANS[plan];

                        // Calculate expiry
                        const expiryDate = new Date();
                        expiryDate.setMonth(expiryDate.getMonth() + (selectedPlan?.durationMonths || 6));

                        // ==================== UPDATE USER - ALL PREMIUM FIELDS ====================
                        const updatedUser = await User.findByIdAndUpdate(user._id, {
                            // Payment system fields
                            paymentStatus: 'active',
                            paymentPlan: plan,
                            paymentReference: reference,
                            paymentAmount: paystackData.amount / 100,
                            paymentDate: new Date(),
                            paymentExpiry: expiryDate,
                            paymentMethod: paystackData.channel || 'paystack',

                            // Premium sync fields (CRITICAL - these are what the access check reads)
                            isPremium: true,
                            premiumPlan: plan,
                            premiumActivatedAt: new Date(),
                            premiumExpiry: expiryDate,

                            // Also sync planType for users.js compatibility
                            planType: 'premium',
                            premiumExpiresAt: expiryDate,
                            plan: plan,
                            planExpiresAt: expiryDate,

                            // Add to history
                            $push: {
                                paymentHistory: {
                                    reference,
                                    plan,
                                    amount: paystackData.amount / 100,
                                    date: new Date(),
                                    status: 'success'
                                }
                            },

                            // Clear pending
                            $unset: { pendingPayment: '' }
                        }, { new: true });

                        console.log(`✅ Payment verified: ${user.username} - ${selectedPlan?.name}`);
                        console.log(`✅ Premium ACTIVE: isPremium=${updatedUser.isPremium}, expiry=${expiryDate.toISOString().split('T')[0]}`);

                        // Send notification
                        try {
                            const Notification = require('../models/Notification');
                            await Notification.create({
                                user: user._id,
                                title: '🎉 Payment Successful!',
                                message: `Your ${selectedPlan?.name} (₦${selectedPlan.amount}) is now active until ${expiryDate.toLocaleDateString()}. You now have access to ALL courses!`,
                                type: 'success'
                            });
                        } catch (e) { console.log('Notification skipped:', e.message); }

                        res.json({
                            success: true,
                            message: 'Payment verified! Premium is now active.',
                            isPremium: true,
                            plan: selectedPlan.name,
                            planType: plan,
                            amount: paystackData.amount / 100,
                            expiry: expiryDate,
                            reference: reference,
                            daysLeft: Math.ceil((expiryDate - new Date()) / (1000 * 60 * 60 * 24))
                        });
                    } else {
                        res.status(400).json({
                            error: 'Payment verification failed',
                            status: response.data?.status || 'unknown'
                        });
                    }
                } catch (e) {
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
            .select('paymentStatus paymentPlan paymentExpiry paymentAmount paymentDate paymentReference paymentHistory isPremium premiumExpiry premiumExpiresAt planType plan');

        const isExpired = user.paymentExpiry && new Date() > new Date(user.paymentExpiry);

        if (isExpired && user.paymentStatus === 'active') {
            user.paymentStatus = 'expired';
            user.isPremium = false;
            user.planType = 'free';
            user.plan = 'free';
            await user.save();
        }

        const isActive = user.paymentStatus === 'active' && !isExpired;

        res.json({
            success: true,
            payment: {
                status: user.paymentStatus || 'inactive',
                plan: user.paymentPlan || 'none',
                planLabel: PLANS[user.paymentPlan]?.name || 'Free',
                amount: user.paymentAmount || 0,
                date: user.paymentDate,
                expiry: user.paymentExpiry,
                isActive: isActive,
                isExpired: isExpired,
                daysLeft: user.paymentExpiry ? Math.max(0, Math.ceil((new Date(user.paymentExpiry) - new Date()) / (1000 * 60 * 60 * 24))) : 0,
                history: user.paymentHistory || [],
                reference: user.paymentReference || '',
                isPremium: isActive,
                premiumExpiresAt: user.premiumExpiresAt || user.premiumExpiry
            }
        });
    } catch (error) {
        console.error('Payment status error:', error);
        res.status(500).json({ error: 'Failed to get payment status' });
    }
});

// ==================== PAYSTACK WEBHOOK ====================
router.post('/webhook', async (req, res) => {
    try {
        // Verify this is actually Paystack calling
        if (!verifyPaystackSignature(req)) {
            console.warn('⚠️ Invalid webhook signature - possible attack');
            return res.sendStatus(401);
        }

        const event = req.body;

        if (event.event === 'charge.success') {
            const paystackData = event.data;
            const metadata = paystackData.metadata || {};
            const userId = metadata.userId;
            const plan = metadata.plan || 'semester';
            const selectedPlan = PLANS[plan];

            if (userId && selectedPlan) {
                // Calculate expiry
                const expiryDate = new Date();
                expiryDate.setMonth(expiryDate.getMonth() + (selectedPlan.durationMonths || 6));

                // Update user with premium status
                await User.findByIdAndUpdate(userId, {
                    paymentStatus: 'active',
                    paymentPlan: plan,
                    paymentReference: paystackData.reference,
                    paymentAmount: paystackData.amount / 100,
                    paymentDate: new Date(),
                    paymentExpiry: expiryDate,
                    paymentMethod: paystackData.channel || 'paystack',
                    isPremium: true,
                    premiumPlan: plan,
                    premiumActivatedAt: new Date(),
                    premiumExpiry: expiryDate,
                    planType: 'premium',
                    premiumExpiresAt: expiryDate,
                    plan: plan,
                    planExpiresAt: expiryDate,
                    $push: {
                        paymentHistory: {
                            reference: paystackData.reference,
                            plan,
                            amount: paystackData.amount / 100,
                            date: new Date(),
                            status: 'success'
                        }
                    },
                    $unset: { pendingPayment: '' }
                });

                console.log(`🌐 Webhook: Premium activated for user ${userId} until ${expiryDate.toISOString().split('T')[0]}`);
                
                // Send notification
                try {
                    const Notification = require('../models/Notification');
                    await Notification.create({
                        user: userId,
                        title: '🎉 Payment Successful!',
                        message: `Your ${selectedPlan.name} (₦${selectedPlan.amount}) is now active until ${expiryDate.toLocaleDateString()}. You now have access to ALL courses!`,
                        type: 'success'
                    });
                } catch (e) { console.log('Webhook notification skipped:', e.message); }
            }
        }

        res.sendStatus(200);
    } catch (error) {
        console.error('Webhook error:', error);
        res.sendStatus(500);
    }
});

module.exports = router;
