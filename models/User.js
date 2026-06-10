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
    hasProfilePicture: { type: Boolean, default: false },`
    isAdmin: { type: Boolean, default: false },
    examsTaken: { type: Number, default: 0 },
    testsTaken: { type: Number, default: 0 },
    currentStreak: { type: Number, default: 0 },
    longestStreak: { type: Number, default: 0 },
    totalStudyTime: { type: Number, default: 0 },
    leaderboardRank: { type: Number, default: 0 },
    currentDeviceId: { type: String, default: null },
    referralCount: { type: Number, default: 0 },
    referralLink: { type: String, default: '' },
    ipAddress: { type: String, default: '' },
    postalCode: { type: String, default: '' },
    lastLogin: { type: Date },
    lastActive: { type: Date },
    verificationCode: { type: String, default: '' },
    verificationCodeExpiry: { type: Date },
    pendingSessionToken: { type: String, default: '' }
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
    
    // Premium plan fields
    plan: { type: String, enum: ['free', 'semester', 'full_session', 'none'], default: 'free' },
    planType: { type: String, enum: ['free', 'premium', 'trial', 'semester', 'full_session'], default: 'free' },
    planExpiresAt: { type: Date },
    planExpiry: { type: Date },
    premiumExpiresAt: { type: Date },
    isPremium: { type: Boolean, default: false },
    couponUsed: { type: String, default: '' },
    
    // Free tier tracking - courses user has accessed (max 2)
    freeCoursesTaken: [{ type: String, default: [] }],
    
    paymentHistory: [{
        reference: String,
        plan: String,
        amount: Number,
        date: { type: Date, default: Date.now },
        status: { type: String, enum: ['success', 'failed', 'refunded'], default: 'success' }
    }],
    
    // ==================== DEVICE & EMAIL VERIFICATION FIELDS ====================
    verifiedDevices: [{
        deviceId: String,
        deviceName: String,
        browser: String,
        lastLogin: Date,
        verified: { type: Boolean, default: false }
    }],
    emailVerified: { type: Boolean, default: false },
    emailVerificationToken: String,
    emailVerificationExpires: Date,
    lastActivity: { type: Date, default: Date.now },
    sessionToken: String,
    sessionExpires: Date,
    
    // ==================== PENDING VERIFICATION FIELDS (NEW) ====================
    pendingVerificationCode: { type: String, default: null },        // 6-digit code for device verification
    pendingVerificationDeviceId: { type: String, default: null },    // Device ID awaiting verification
    pendingVerificationExpires: { type: Date, default: null },       // Expiry time for verification code
    
    // Additional payments array for compatibility
    payments: [{
        amount: Number,
        plan: String,
        reference: String,
        status: String,
        date: { type: Date, default: Date.now }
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

// ==================== VERIFICATION METHODS (NEW) ====================
// Method to generate pending verification code
userSchema.methods.generatePendingVerificationCode = function(deviceId) {
    // Generate 6-digit random code
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expires = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes expiry
    
    this.pendingVerificationCode = code;
    this.pendingVerificationDeviceId = deviceId;
    this.pendingVerificationExpires = expires;
    
    return code;
};

// Method to verify pending device code
userSchema.methods.verifyPendingCode = function(code, deviceId) {
    // Check if code exists and matches
    if (!this.pendingVerificationCode || !this.pendingVerificationDeviceId) {
        return { valid: false, error: 'No pending verification found' };
    }
    
    // Check if expired
    if (this.pendingVerificationExpires && new Date() > this.pendingVerificationExpires) {
        return { valid: false, error: 'Verification code has expired' };
    }
    
    // Check if code matches
    if (this.pendingVerificationCode !== code) {
        return { valid: false, error: 'Invalid verification code' };
    }
    
    // Check if device matches
    if (this.pendingVerificationDeviceId !== deviceId) {
        return { valid: false, error: 'Device mismatch' };
    }
    
    return { valid: true };
};

// Method to clear pending verification
userSchema.methods.clearPendingVerification = function() {
    this.pendingVerificationCode = null;
    this.pendingVerificationDeviceId = null;
    this.pendingVerificationExpires = null;
};

// Method to add verified device
userSchema.methods.addVerifiedDevice = function(deviceId, deviceName, browser) {
    if (!this.verifiedDevices) this.verifiedDevices = [];
    
    // Check if device already exists
    const existingDevice = this.verifiedDevices.find(d => d.deviceId === deviceId);
    if (existingDevice) {
        existingDevice.lastLogin = new Date();
        existingDevice.verified = true;
        return existingDevice;
    }
    
    // Add new device
    const newDevice = {
        deviceId,
        deviceName: deviceName || 'Unknown Device',
        browser: browser || 'Unknown Browser',
        lastLogin: new Date(),
        verified: true
    };
    
    this.verifiedDevices.push(newDevice);
    this.currentDeviceId = deviceId;
    
    return newDevice;
};

// Method to check if device is verified
userSchema.methods.isDeviceVerified = function(deviceId) {
    if (!this.verifiedDevices || this.verifiedDevices.length === 0) return false;
    return this.verifiedDevices.some(d => d.deviceId === deviceId && d.verified === true);
};

// Method to get device verification status
userSchema.methods.getDeviceStatus = function(deviceId) {
    if (!deviceId) return { verified: false, error: 'No device ID provided' };
    const device = this.verifiedDevices?.find(d => d.deviceId === deviceId);
    return {
        verified: !!device,
        deviceInfo: device || null,
        requiresVerification: !device && this.verifiedDevices?.length > 0
    };
};

// Virtual to check if premium is active and not expired
userSchema.virtual('isActivePremium').get(function() {
    if (!this.isPremium && this.planType !== 'premium' && this.planType !== 'semester' && this.planType !== 'full_session') {
        return false;
    }
    if (this.premiumExpiresAt && new Date() > this.premiumExpiresAt) {
        return false;
    }
    if (this.planExpiresAt && new Date() > this.planExpiresAt) {
        return false;
    }
    if (this.planExpiry && new Date() > this.planExpiry) {
        return false;
    }
    return true;
});

// Virtual to get remaining free courses
userSchema.virtual('freeCoursesRemaining').get(function() {
    const taken = this.freeCoursesTaken?.length || 0;
    return Math.max(0, 2 - taken);
});

// Method to check if user can access a course
userSchema.methods.canAccessCourse = function(courseCode) {
    // Premium users can access all courses
    if (this.isActivePremium) return true;
    
    // Check if user has already accessed this course
    const freeCoursesTaken = this.freeCoursesTaken || [];
    if (freeCoursesTaken.includes(courseCode)) return true;
    
    // Check if user can take a new free course
    return freeCoursesTaken.length < 2;
};

// Method to track a new free course
userSchema.methods.trackFreeCourse = async function(courseCode) {
    if (this.isActivePremium) return { success: true, isPremium: true };
    
    if (!this.freeCoursesTaken) this.freeCoursesTaken = [];
    
    if (this.freeCoursesTaken.includes(courseCode)) {
        return { success: true, alreadyTracked: true };
    }
    
    if (this.freeCoursesTaken.length >= 2) {
        return { success: false, error: 'Free plan limited to 2 courses' };
    }
    
    this.freeCoursesTaken.push(courseCode);
    await this.save();
    
    return { 
        success: true, 
        coursesUsed: this.freeCoursesTaken.length,
        coursesRemaining: 2 - this.freeCoursesTaken.length
    };
};

// Method to check AI access
userSchema.methods.hasAiAccess = function() {
    return this.isActivePremium;
};

// Method to check exam mode access
userSchema.methods.hasExamAccess = function() {
    return this.isActivePremium;
};

// Method to check test mode access (always true for free users limited to 2 courses)
userSchema.methods.hasTestAccess = function() {
    return true; // Test mode always available, but limited by courses
};

module.exports = mongoose.model('User', userSchema);
