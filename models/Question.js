const mongoose = require('mongoose');

const questionSchema = new mongoose.Schema({
    courseCode: { type: String, required: true, uppercase: true, index: true },
    courseName: { type: String, default: '' },
    mode: { type: String, required: true, enum: ['exam', 'test'], index: true },
    text: { type: String, required: true },
    options: [{ type: String, required: true }],
    correctOption: { type: Number, required: true, min: 0, max: 3 },
    hint: { type: String, default: '' },
    explanation: { type: String, default: '' },
    difficulty: { type: String, enum: ['easy', 'medium', 'hard'], default: 'medium' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    isApproved: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true },
    createdAt: { type: Date, default: Date.now },
    
    // Tracking for question usage across sessions
    usageCount: { type: Number, default: 0 },
    lastUsedAt: { type: Date, default: null },
    averageScore: { type: Number, default: 0 },
    timesCorrect: { type: Number, default: 0 },
    timesIncorrect: { type: Number, default: 0 }
});

// Indexes for efficient querying
questionSchema.index({ courseCode: 1, mode: 1 });
questionSchema.index({ courseCode: 1, mode: 1, isActive: 1, isApproved: 1 });
questionSchema.index({ text: 'text' });
questionSchema.index({ usageCount: 1, lastUsedAt: 1 });

module.exports = mongoose.model('Question', questionSchema);