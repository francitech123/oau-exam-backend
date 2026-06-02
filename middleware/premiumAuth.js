const premiumAuth = async (req, res, next) => {
    try {
        const user = req.user;
        
        // If user is premium (via coupon or payment), allow
        if (user.isPremium && user.planExpiresAt && new Date() < user.planExpiresAt) {
            return next();
        }
        
        // If plan is paid, allow
        if (user.plan && user.plan !== 'free') {
            return next();
        }
        
        // Free plan - check if premium features are being accessed
        // For now, allow basic access but limit premium features
        req.isFreePlan = true;
        next();
        
    } catch (error) {
        res.status(500).json({ error: 'Auth error' });
    }
};

module.exports = { premiumAuth };
