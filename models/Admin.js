const mongoose = require('mongoose');

const adminSchema = new mongoose.Schema({
    firstName: { type: String, required: true },
    surname: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    phone: { type: String, default: '' },
    profilePicture: { type: String, default: '' },
    role: { type: String, enum: ['admin', 'moderator', 'content_manager'], default: 'admin' },
    status: { type: String, enum: ['approved', 'removed', 'suspended'], default: 'approved' },
    performanceRate: { type: Number, default: 0 },
    totalContributions: { type: Number, default: 0 },
    approvedAt: { type: Date, default: Date.now },
    lastLogin: { type: Date },
    notes: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Admin', adminSchema);
