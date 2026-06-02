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
    examsTaken: { type: Number, default: 0 },
    testsTaken: { type: Number, default: 0 },
    currentStreak: { type: Number, default: 0 },
    longestStreak: { type: Number, default: 0 },
    totalStudyTime: { type: Number, default: 0 },
    leaderboardRank: { type: Number, default: 0 },
    referralCount: { type: Number, default: 0 },
    referralLink: { type: String, default: '' },
    ipAddress: { type: String, default: '' },
    postalCode: { type: String, default: '' },
    lastLogin: { type: Date },
    lastActive: { type: Date },
    securityQuestion: { type: String, default: '' },
    securityAnswer: { type: String, default: '' },
    studyGoals: {
        dailyQuestions: { type: Number, default: 0 },
        weeklyExams: { type: Number, default: 0 },
        targetScore: { type: Number, default: 70 }
    },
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
    averageScore: { type: Number, default: 0 },
    
    // ==================== PAYMENT FIELDS ====================
    paymentStatus: { type: String, enum: ['inactive', 'active', 'expired'], default: 'inactive' },
    paymentPlan: { type: String, enum: ['semester', 'full_session', 'free'], default: 'free' },
    paymentReference: { type: String, default: '' },
    paymentAmount: { type: Number, default: 0 },
    paymentDate: { type: Date },
    paymentExpiry: { type: Date },
    paymentMethod: { type: String, default: '' },
    pendingPayment: {
        reference: String,
        plan: String,
        amount: Number,
        initiatedAt: Date
    },
    // Add this field to your user schema
plan: { type: String, enum: ['free', 'semester', 'full_session'], default: 'free' },
planExpiresAt: { type: Date },
isPremium: { type: Boolean, default: false },
couponUsed: { type: String, default: '' }
    paymentHistory: [{
        reference: String,
        plan: String,
        amount: Number,
        date: { type: Date, default: Date.now },
        status: { type: String, enum: ['success', 'failed', 'refunded'], default: 'success' }
    }],
    
    createdAt: { type: Date, default: Date.now }
});

// Hash password before saving
userSchema.pre('save', async function(next) {
    if (!this.isModified('password')) return next();
    this.password = await bcrypt.hash(this.password, 12);
    next();
});

// Compare password method
userSchema.methods.comparePassword = async function(candidatePassword) {
    return bcrypt.compare(candidatePassword, this.password);
};

module.exports = mongoose.model('User', userSchema);
