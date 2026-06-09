const User = require('../models/User');

const verifySession = async (req, res, next) => {
    try {
        // Get user from database
        const user = await User.findById(req.user._id).select('sessionToken sessionExpires currentDeviceId');
        
        if (!user) {
            return res.status(401).json({ error: 'User not found', sessionValid: false });
        }
        
        // Check if session token matches and is not expired
        if (!user.sessionToken || (user.sessionExpires && new Date() > user.sessionExpires)) {
            return res.status(401).json({ 
                error: 'Session expired. You have been logged out from another device.',
                sessionValid: false,
                requiresReauth: true
            });
        }
        
        // Check if the token in request matches the stored session token
        const requestSessionToken = req.headers['x-session-token'];
        if (requestSessionToken && requestSessionToken !== user.sessionToken) {
            return res.status(401).json({ 
                error: 'Session invalid. You have been logged out from another device.',
                sessionValid: false,
                requiresReauth: true
            });
        }
        
        next();
    } catch (error) {
        console.error('Session verification error:', error);
        return res.status(500).json({ error: 'Session verification failed' });
    }
};

module.exports = { verifySession };
