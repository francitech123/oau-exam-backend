const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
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
    premiumPlan: { type: String, default: '' }, // 'semester', 'full_session', 'trial'
    premiumActivatedAt: { type: Date },
    planType: { type: String, default: 'free' }, // 'free', 'premium', 'trial'
    freeCoursesTaken: { type: [String], default: [] }, // Track free courses used
    
    // ==================== COUPON FIELDS ====================
    couponCode: { type: String, default: '' },
    couponUsedAt: { type: Date, default: null },
    couponPlan: { type: String, default: '' },
    usedCouponCode: { type: String, default: '' }, // Alias for couponCode
    
    // ==================== SESSION FIELDS ====================
    sessionToken: { type: String, default: '' },
    sessionExpiry: { type: Date, default: null },
    lastActive: { type: Date, default: null },
    lastLogin: { type: Date, default: null },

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

    referralCount: { type: Number, default: 0 },
    referralLink: { type: String, default: '' },

    ipAddress: { type: String, default: '' },
    postalCode: { type: String, default: '' },

    securityQuestion: { type: String, default: '' },
    securityAnswer: { type: String, default: '' },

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

    achievements: [{
        title: { type: String },
        description: { type: String },
        icon: { type: String },
        dateEarned: { type: Date, default: Date.now }
    }],

    preferences: {
        darkMode: { type: Boolean, default: false },
        emailNotifications: { type: Boolean, default: true },
        pushNotifications: { type: Boolean, default: true },
        studyReminderTime: { type: String, default: '' }
    },

    studyGoals: {
        dailyQuestions: { type: Number, default: 0 },
        weeklyExams: { type: Number, default: 0 },
        targetScore: { type: Number, default: 70 }
    },

    createdAt: { type: Date, default: Date.now }
});

// ==================== INDEXES ====================
userSchema.index({ username: 1 });
userSchema.index({ email: 1 });
userSchema.index({ sessionToken: 1 });
userSchema.index({ couponCode: 1 });
userSchema.index({ usedCouponCode: 1 });

// ==================== PRE-SAVE HOOK ====================
userSchema.pre('save', async function(next) {
    // Sync couponCode to usedCouponCode for compatibility
    if (this.couponCode && this.couponCode.length > 0) {
        this.usedCouponCode = this.couponCode;
    }
    if (!this.isModified('password')) return next();
    try {
        const salt = await bcrypt.genSalt(12);
        this.password = await bcrypt.hash(this.password, salt);
        next();
    } catch (error) {
        next(error);
    }
});

// ==================== METHODS ====================
userSchema.methods.comparePassword = async function(candidatePassword) {
    try {
        return await bcrypt.compare(candidatePassword, this.password);
    } catch (error) {
        throw new Error('Password comparison failed');
    }
};

userSchema.methods.isSessionValid = function(tokenFromJWT) {
    if (!this.sessionToken || this.sessionToken === '') return true;
    if (this.sessionToken !== tokenFromJWT) return false;
    return true;
};

userSchema.methods.invalidateSession = async function() {
    this.sessionToken = '';
    this.sessionExpiry = null;
    return await this.save();
};

userSchema.methods.createSession = async function() {
    const crypto = require('crypto');
    this.sessionToken = crypto.randomBytes(32).toString('hex');
    this.sessionExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    this.lastLogin = new Date();
    this.lastActive = new Date();
    return await this.save();
};

userSchema.methods.extendSession = async function() {
    this.lastActive = new Date();
    if (this.sessionExpiry) {
        this.sessionExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    }
    return await this.save();
};

userSchema.methods.isPremiumActive = function() {
    if (!this.isPremium) return false;
    if (!this.premiumExpiry) return false;
    return new Date() < new Date(this.premiumExpiry);
};

userSchema.methods.getPremiumDaysLeft = function() {
    if (!this.isPremiumActive()) return 0;
    const now = new Date();
    const expiry = new Date(this.premiumExpiry);
    const diffTime = expiry - now;
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
};

userSchema.methods.hasUsedCoupon = function() {
    return this.couponCode && this.couponCode.length > 0;
};

// ==================== STATIC METHODS ====================
userSchema.statics.findByLogin = async function(login) {
    return await this.findOne({
        $or: [
            { username: login.toLowerCase() },
            { email: login.toLowerCase() }
        ]
    });
};

userSchema.statics.getLeaderboard = async function(limit = 20) {
    return await this.find()
        .select('fullName username faculty level examsTaken currentStreak profilePicture isPremium')
        .sort({ examsTaken: -1, currentStreak: -1 })
        .limit(limit);
};

userSchema.statics.cleanExpiredSessions = async function() {
    return 0;
};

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
                premiumActivatedAt: null,
                planType: 'free'
            }
        }
    );
    return result.modifiedCount;
};

// ==================== EXPORT ====================
const User = mongoose.model('User', userSchema);
module.exports = userSchema;