const mongoose = require('mongoose');

const adminApplicationSchema = new mongoose.Schema({
    surname: { type: String, required: true },
    firstName: { type: String, required: true },
    yearsOfExperience: { type: String, default: '' },
    educationLevel: { type: String, default: '' },
    phone: { type: String, required: true },
    email: { type: String, required: true, lowercase: true },
    profilePicture: { type: String, default: '' },
    quizAnswers: [{ type: Number }],
    quizScore: { type: Number, default: 0 },
    quizTotal: { type: Number, default: 10 },
    ipAddress: { type: String, default: '' },
    browser: { type: String, default: '' },
    status: { 
        type: String, 
        enum: ['pending', 'approved', 'rejected'], 
        default: 'pending' 
    },
    adminPassword: { type: String, default: '' },
    notes: { type: String, default: '' },
    appliedAt: { type: Date, default: Date.now },
    reviewedAt: { type: Date }
});

adminApplicationSchema.index({ email: 1, status: 1 });

module.exports = mongoose.model('AdminApplication', adminApplicationSchema);
