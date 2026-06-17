const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
    // ==================== BASIC INFO ====================
    fullName: { type: String, required: true },
    username: { type: String, required: true, unique: true },
    email: { type: String, unique: true, sparse: true },
    password: { type: String, required: true },
    faculty: { type: String, default: '' },
    department: { type: String, default: '' },
    level: { type: String, default: '100' },
    profilePicture: { type: String, default: '' },
    hasProfilePicture: { type: Boolean, default: false },
    isAdmin: { type: Boolean, default: false },

    // ==================== PREMIUM FIELDS ====================
    isPremium: { type: Boolean, default: false },
    premiumExpiry: { type: Date },
    premiumPlan: { type: String, default: '' },
    premiumActivatedAt: { type: Date },
    
    // ==================== SESSION MANAGEMENT ====================
    sessionToken: { type: String, default: '' },
    sessionExpiry: { type: Date, default: null },
    lastActive: { type: Date, default: null },
    lastLogin: { type: Date, default: null },

    // ==================== VERIFICATION FIELDS ====================
    verificationCode: { type: String, default: '' },
    verificationCodeExpiry: { type: Date, default: null },
    pendingSessionToken: { type: String, default: '' },

    // ==================== STATS ====================
    examsTaken: { type: Number, default: 0 },
    testsTaken: { type: Number, default: 0 },
    currentStreak: { type: Number, default: 0 },
    longestStreak: { type: Number, default: 0 },
    totalStudyTime: { type: Number, default: 0 },
    leaderboardRank: { type: Number, default: 0 },
    averageScore: { type: Number, default: 0 },

    // ==================== REFERRAL ====================
    referralCount: { type: Number, default: 0 },
    referralLink: { type: String, default: '' },

    // ==================== LOCATION ====================
    ipAddress: { type: String, default: '' },
    postalCode: { type: String, default: '' },

    // ==================== SECURITY ====================
    securityQuestion: { type: String, default: '' },
    securityAnswer: { type: String, default: '' },

    // ==================== SCORES ====================
    scores: [{
        course: { type: String },
        courseCode: { type: String },
        score: { type: Number },
        percentage: { type: Number },
        totalQuestions: { type: Number },
        correctAnswers: { type: Number },
        mode: { type: String, enum: ['exam', 'test'] },
        timeSpent: { type: Number },
        date: { type: Date, default: Date.now }
    }],

    // ==================== ACHIEVEMENTS ====================
    achievements: [{
        title: { type: String },
        description: { type: String },
        icon: { type: String },
        dateEarned: { type: Date, default: Date.now }
    }],

    // ==================== PREFERENCES ====================
    preferences: {
        darkMode: { type: Boolean, default: false },
        emailNotifications: { type: Boolean, default: true },
        pushNotifications: { type: Boolean, default: true },
        studyReminderTime: { type: String, default: '' }
    },

    // ==================== STUDY GOALS ====================
    studyGoals: {
        dailyQuestions: { type: Number, default: 0 },
        weeklyExams: { type: Number, default: 0 },
        targetScore: { type: Number, default: 70 }
    },

    // ==================== TIMESTAMPS ====================
    createdAt: { type: Date, default: Date.now }
});

// ==================== INDEXES ====================
userSchema.index({ username: 1 });
userSchema.index({ email: 1 });
userSchema.index({ sessionToken: 1 });
userSchema.index({ leaderboardRank: 1 });
userSchema.index({ examsTaken: -1 });
userSchema.index({ isPremium: 1 });
userSchema.index({ premiumExpiry: 1 });

// ==================== PRE-SAVE HOOK: Hash Password ====================
userSchema.pre('save', async function(next) {
    if (!this.isModified('password')) return next();
    
    try {
        const salt = await bcrypt.genSalt(12);
        this.password = await bcrypt.hash(this.password, salt);
        next();
    } catch (error) {
        next(error);
    }
});

// ==================== INSTANCE METHODS ====================

// Compare password
userSchema.methods.comparePassword = async function(candidatePassword) {
    try {
        return await bcrypt.compare(candidatePassword, this.password);
    } catch (error) {
        throw new Error('Password comparison failed');
    }
};

// Check if session is valid - ALWAYS returns true if sessionToken matches (no expiry limit)
userSchema.methods.isSessionValid = function(tokenFromJWT) {
    // If no session token set, allow (backward compatibility)
    if (!this.sessionToken || this.sessionToken === '') return true;
    
    // Check if session token matches
    if (this.sessionToken !== tokenFromJWT) return false;
    
    // SESSION NEVER EXPIRES - user stays logged in until manual logout
    return true;
};

// Invalidate session (logout)
userSchema.methods.invalidateSession = async function() {
    this.sessionToken = '';
    this.sessionExpiry = null;
    return await this.save();
};

// Create new session (login) - No expiry, session lasts forever
userSchema.methods.createSession = async function() {
    const crypto = require('crypto');
    this.sessionToken = crypto.randomBytes(32).toString('hex');
    // Session never expires - set to far future
    this.sessionExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000); // 1 year
    this.lastLogin = new Date();
    this.lastActive = new Date();
    return await this.save();
};

// Extend session - update lastActive only, keep session alive
userSchema.methods.extendSession = async function() {
    this.lastActive = new Date();
    // Keep session alive - update expiry to far future
    if (this.sessionExpiry) {
        this.sessionExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    }
    return await this.save();
};

// Check if premium is active
userSchema.methods.isPremiumActive = function() {
    if (!this.isPremium) return false;
    if (!this.premiumExpiry) return false;
    return new Date() < new Date(this.premiumExpiry);
};

// Get premium days remaining
userSchema.methods.getPremiumDaysLeft = function() {
    if (!this.isPremiumActive()) return 0;
    const now = new Date();
    const expiry = new Date(this.premiumExpiry);
    const diffTime = expiry - now;
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
};

// ==================== STATIC METHODS ====================

// Find by username or email
userSchema.statics.findByLogin = async function(login) {
    return await this.findOne({
        $or: [
            { username: login.toLowerCase() },
            { email: login.toLowerCase() }
        ]
    });
};

// Get top users by exams taken
userSchema.statics.getLeaderboard = async function(limit = 20) {
    return await this.find()
        .select('fullName username faculty level examsTaken currentStreak profilePicture isPremium')
        .sort({ examsTaken: -1, currentStreak: -1 })
        .limit(limit);
};

// Clean expired sessions - REMOVED (sessions don't expire)
// Keep function but do nothing - prevents errors
userSchema.statics.cleanExpiredSessions = async function() {
    // Sessions never expire - no cleanup needed
    return 0;
};

// Clean expired premium subscriptions
userSchema.statics.cleanExpiredPremium = async function() {
    const result = await this.updateMany(
        { 
            isPremium: true, 
            premiumExpiry: { $lt: new Date() } 
        },
        { 
            $set: {
                isPremium: false,
                premiumPlan: '',
                premiumActivatedAt: null
            }
        }
    );
    return result.modifiedCount;
};

module.exports = mongoose.model('User', userSchema);