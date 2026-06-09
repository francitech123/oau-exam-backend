const jwt = require('jsonwebtoken');
const User = require('../models/User');

// ==================== MAIN PROTECT MIDDLEWARE ====================
const protect = async (req, res, next) => {
    let token;
    
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
        try {
            token = req.headers.authorization.split(' ')[1];
            
            const decoded = jwt.verify(token, process.env.JWT_SECRET);
            
            const user = await User.findById(decoded.id).select('-password');
            
            if (!user) {
                return res.status(401).json({ error: 'User not found' });
            }
            
            // Check if session is still valid
            const sessionToken = req.headers['x-session-token'];
            if (user.sessionToken && sessionToken !== user.sessionToken) {
                return res.status(401).json({ 
                    error: 'Session expired. You have been logged out from another device.',
                    sessionValid: false,
                    requiresReauth: true
                });
            }
            
            if (user.sessionExpires && new Date() > user.sessionExpires) {
                return res.status(401).json({ 
                    error: 'Session expired. Please login again.',
                    sessionValid: false
                });
            }
            
            // Update streak and last active
            const today = new Date().toDateString();
            const lastActive = user.lastActive?.toDateString();
            
            if (lastActive !== today) {
                const yesterday = new Date();
                yesterday.setDate(yesterday.getDate() - 1);
                if (lastActive === yesterday.toDateString()) {
                    user.currentStreak += 1;
                    if (user.currentStreak > user.longestStreak) {
                        user.longestStreak = user.currentStreak;
                    }
                } else if (lastActive !== today && lastActive !== yesterday.toDateString()) {
                    user.currentStreak = 1;
                }
                user.lastActive = new Date();
                await user.save();
            }
            
            req.user = user;
            next();
        } catch (error) {
            console.error('Auth error:', error);
            return res.status(401).json({ error: 'Not authorized, token failed' });
        }
    }
    
    if (!token) {
        return res.status(401).json({ error: 'Not authorized, no token' });
    }
};

// ==================== EXPORTED PROTECT MIDDLEWARE (Alternative export style) ====================
exports.protect = async (req, res, next) => {
    try {
        let token;
        if (req.headers.authorization?.startsWith('Bearer')) {
            token = req.headers.authorization.split(' ')[1];
        }

        if (!token) {
            return res.status(401).json({ error: 'Not authorized' });
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.user = await User.findById(decoded.id).select('-password');
        
        if (!req.user) {
            return res.status(401).json({ error: 'User not found' });
        }

        // Check session validity
        const sessionToken = req.headers['x-session-token'];
        if (req.user.sessionToken && sessionToken !== req.user.sessionToken) {
            return res.status(401).json({ 
                error: 'Session expired. You have been logged out from another device.',
                sessionValid: false,
                requiresReauth: true
            });
        }
        
        if (req.user.sessionExpires && new Date() > req.user.sessionExpires) {
            return res.status(401).json({ 
                error: 'Session expired. Please login again.',
                sessionValid: false
            });
        }

        // Update streak and last active
        const today = new Date().toDateString();
        const lastActive = req.user.lastActive?.toDateString();
        
        if (lastActive !== today) {
            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);
            if (lastActive === yesterday.toDateString()) {
                req.user.currentStreak += 1;
                if (req.user.currentStreak > req.user.longestStreak) {
                    req.user.longestStreak = req.user.currentStreak;
                }
            } else if (lastActive !== today && lastActive !== yesterday.toDateString()) {
                req.user.currentStreak = 1;
            }
            req.user.lastActive = new Date();
            await req.user.save();
        }

        next();
    } catch (error) {
        console.error('Auth error:', error);
        return res.status(401).json({ error: 'Not authorized' });
    }
};

// ==================== ADMIN PROTECT MIDDLEWARE ====================
const adminProtect = async (req, res, next) => {
    await protect(req, res, async () => {
        if (req.user && req.user.isAdmin) {
            next();
        } else {
            res.status(403).json({ error: 'Access denied. Admin only.' });
        }
    });
};

// ==================== CEO PROTECT MIDDLEWARE ====================
const ceoProtect = async (req, res, next) => {
    await protect(req, res, async () => {
        if (req.user && req.user.isCEO) {
            next();
        } else {
            res.status(403).json({ error: 'Access denied. CEO only.' });
        }
    });
};

// ==================== DEVICE VERIFICATION MIDDLEWARE ====================
const verifyDevice = async (req, res, next) => {
    try {
        const deviceId = req.headers['x-device-id'] || req.body.deviceId;
        
        if (!deviceId) {
            // New device, require verification for login
            req.needsVerification = true;
            return next();
        }
        
        const user = req.user;
        
        if (!user) {
            return res.status(401).json({ error: 'User not authenticated' });
        }
        
        const isVerified = user.isDeviceVerified(deviceId);
        
        if (!isVerified && user.verifiedDevices && user.verifiedDevices.length > 0) {
            return res.status(403).json({
                error: 'New device detected. Please verify your identity.',
                requiresVerification: true,
                deviceId: deviceId,
                deviceName: req.headers['x-device-name'] || 'Unknown Device'
            });
        }
        
        next();
    } catch (error) {
        console.error('Device verification error:', error);
        next();
    }
};

// ==================== SESSION VALIDATION MIDDLEWARE ====================
const validateSession = async (req, res, next) => {
    try {
        const token = req.headers.authorization?.split(' ')[1];
        const sessionToken = req.headers['x-session-token'];
        
        if (!token || !sessionToken) {
            return res.status(401).json({ error: 'Session validation failed' });
        }
        
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const user = await User.findById(decoded.id);
        
        if (!user) {
            return res.status(401).json({ error: 'User not found' });
        }
        
        if (user.sessionToken !== sessionToken) {
            return res.status(401).json({ 
                error: 'Session expired. You have been logged out from another device.',
                sessionValid: false
            });
        }
        
        if (user.sessionExpires && new Date() > user.sessionExpires) {
            return res.status(401).json({ 
                error: 'Session expired. Please login again.',
                sessionValid: false
            });
        }
        
        req.user = user;
        next();
    } catch (error) {
        return res.status(401).json({ error: 'Invalid session' });
    }
};

// ==================== PREMIUM ACCESS MIDDLEWARE ====================
const requirePremium = async (req, res, next) => {
    await protect(req, res, async () => {
        if (req.user && req.user.isActivePremium) {
            next();
        } else {
            res.status(403).json({ 
                error: 'Premium subscription required for this feature',
                requiresPremium: true,
                upgradeUrl: '/payment'
            });
        }
    });
};

// ==================== RATE LIMIT BYPASS FOR PREMIUM ====================
const checkRateLimit = (freeLimit, premiumLimit) => {
    return async (req, res, next) => {
        const user = req.user;
        const limit = user && user.isActivePremium ? premiumLimit : freeLimit;
        
        // You can implement actual rate limiting logic here
        // For now, just pass through
        req.rateLimit = limit;
        next();
    };
};

// ==================== EXPORT ALL MIDDLEWARES ====================
module.exports = { 
    protect,           // Main protect middleware (named export)
    adminProtect,      // Admin only access
    ceoProtect,        // CEO only access
    verifyDevice,      // Device verification middleware
    validateSession,   // Session validation middleware
    requirePremium,    // Premium access middleware
    checkRateLimit     // Rate limiting middleware
};
