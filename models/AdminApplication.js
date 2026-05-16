const mongoose = require('mongoose');

const adminApplicationSchema = new mongoose.Schema({
    surname: { type: String, required: true },
    firstName: { type: String, required: true },
    yearsOfExperience: { type: String, default: '' },
    educationLevel: { type: String, default: '' },
    phone: { type: String, required: true },
    email: { type: String, required: true },
    profilePicture: { type: String, default: '' },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
    adminPassword: { type: String, default: '' },
    appliedAt: { type: Date, default: Date.now },
    reviewedAt: { type: Date }
});

module.exports = mongoose.model('AdminApplication', adminApplicationSchema);
