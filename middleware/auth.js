const jwt = require('jsonwebtoken');
const User = require('../models/User');

const protect = async (req, res, next) => {
    let token;

    // Get token from Authorization header
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
        token = req.headers.authorization.split(' ')[1];
    }

    // Check if token exists
    if (!token) {
        return res.status(401).json({ 
            error: 'Not authorized. Please login.',
            code: 'NO_TOKEN'
        });
    }

    try {
        // Verify JWT
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        
        // Find user by ID
        const user = await User.findById(decoded.id).select('-password -securityAnswer');
        
        if (!user) {
            return res.status(401).json({ 
                error: 'User not found. Please login again.',
                code: 'USER_NOT_FOUND'
            });
        }

        // ==================== SESSION VALIDATION ====================
        // Only check if BOTH user has sessionToken AND JWT has sessionToken
        // This handles new users and old users who haven't logged in since the update
        if (user.sessionToken && decoded.sessionToken) {
            // Both exist - verify they match
            if (user.sessionToken !== decoded.sessionToken) {
                console.log('❌ Session mismatch for:', user.username);
                return res.status(401).json({ 
                    error: 'Your account was logged in on another device. You have been logged out. Please login again.',
                    code: 'SESSION_INVALIDATED'
                });
            }
        }

        // ==================== SESSION EXPIRY CHECK ====================
        if (user.sessionExpiry && new Date() > new Date(user.sessionExpiry)) {
            console.log('⏰ Session expired for:', user.username);
            // Clear expired session
            user.sessionToken = '';
            user.sessionExpiry = null;
            await user.save();
            
            return res.status(401).json({ 
                error: 'Session expired due to inactivity. Please login again.',
                code: 'SESSION_EXPIRED'
            });
        }

        // ==================== UPDATE ACTIVITY ====================
        user.lastActive = new Date();
        
        // Extend session expiry by 24 hours from now (only if session exists)
        if (user.sessionExpiry) {
            user.sessionExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);
        }
        
        await user.save();

        // Attach user to request object
        req.user = user;
        next();

    } catch (error) {
        console.error('🔒 Auth middleware error:', error.name, '-', error.message);
        
        // Handle specific JWT errors
        if (error.name === 'TokenExpiredError') {
            return res.status(401).json({ 
                error: 'Your session has expired. Please login again.',
                code: 'TOKEN_EXPIRED'
            });
        }
        
        if (error.name === 'JsonWebTokenError') {
            return res.status(401).json({ 
                error: 'Invalid session. Please login again.',
                code: 'INVALID_TOKEN'
            });
        }
        
        if (error.name === 'NotBeforeError') {
            return res.status(401).json({ 
                error: 'Session not yet active. Please try again.',
                code: 'TOKEN_NOT_ACTIVE'
            });
        }
        
        // Generic error
        return res.status(401).json({ 
            error: 'Not authorized. Please login again.',
            code: 'AUTH_FAILED'
        });
    }
};

module.exports = { protect };
