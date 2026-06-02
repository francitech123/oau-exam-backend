const express = require('express');
const router = express.Router();
const User = require('../models/User');
const { protect } = require('../middleware/auth');
const https = require('https');

// Initialize payment
router.post('/initialize', protect, async (req, res) => {
    try {
        const { plan, amount } = req.body;
        const user = req.user;
        
        // Validate plan
        const plans = {
            'semester': { amount: 200000, label: 'Semester Plan' }, // 2000 Naira in kobo
            'full_session': { amount: 350000, label: 'Full Session Plan' } // 3500 Naira in kobo
        };
        
        if (!plans[plan]) {
            return res.status(400).json({ error: 'Invalid plan selected' });
        }

        const params = JSON.stringify({
            email: user.email || user.username + '@oau.edu.ng',
            amount: plans[plan].amount,
            currency: 'NGN',
            reference: 'OAU-' + Date.now() + '-' + Math.random().toString(36).substring(2, 8),
            metadata: {
                userId: user._id.toString(),
                plan: plan,
                planLabel: plans[plan].label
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
                const response = JSON.parse(data);
                if (response.status) {
                    res.json({ 
                        success: true, 
                        authorization_url: response.data.authorization_url,
                        reference: response.data.reference
                    });
                } else {
                    res.status(400).json({ error: 'Payment initialization failed' });
                }
            });
        });

        paystackReq.on('error', (error) => {
            console.error('Paystack error:', error);
            res.status(500).json({ error: 'Payment service unavailable' });
        });

        paystackReq.write(params);
        paystackReq.end();

    } catch (error) {
        console.error('Payment init error:', error);
        res.status(500).json({ error: 'Failed to initialize payment' });
    }
});

// Verify payment
router.get('/verify/:reference', protect, async (req, res) => {
    try {
        const { reference } = req.params;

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
                const response = JSON.parse(data);
                
                if (response.status && response.data.status === 'success') {
                    const metadata = response.data.metadata;
                    const plan = metadata.plan;
                    
                    // Update user's payment status
                    const expiryDate = new Date();
                    if (plan === 'semester') {
                        expiryDate.setMonth(expiryDate.getMonth() + 6); // 6 months
                    } else if (plan === 'full_session') {
                        expiryDate.setMonth(expiryDate.getMonth() + 12); // 12 months
                    }
                    
                    await User.findByIdAndUpdate(metadata.userId, {
                        paymentStatus: 'active',
                        paymentPlan: plan,
                        paymentReference: reference,
                        paymentAmount: response.data.amount / 100,
                        paymentDate: new Date(),
                        paymentExpiry: expiryDate
                    });

                    res.json({ 
                        success: true, 
                        message: 'Payment verified successfully!',
                        plan: metadata.planLabel,
                        expiry: expiryDate
                    });
                } else {
                    res.status(400).json({ error: 'Payment verification failed' });
                }
            });
        }).on('error', (error) => {
            res.status(500).json({ error: 'Verification failed' });
        });

    } catch (error) {
        res.status(500).json({ error: 'Failed to verify payment' });
    }
});

// Get payment status
router.get('/status', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select('paymentStatus paymentPlan paymentExpiry paymentAmount');
        res.json({ success: true, payment: user });
    } catch (error) {
        res.status(500).json({ error: 'Failed to get payment status' });
    }
});

module.exports = router;
