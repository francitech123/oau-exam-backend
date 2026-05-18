const mongoose = require('mongoose');

const scoreSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    courseCode: { type: String, required: true },
    score: { type: Number, default: 0 },
    percentage: { type: Number, default: 0 },
    mode: { type: String, enum: ['exam', 'test'], default: 'exam' },
    totalQuestions: { type: Number, default: 0 },
    correctAnswers: { type: Number, default: 0 },
    timeSpent: { type: Number, default: 0 },
    createdAt: { type: Date, default: Date.now }
});

scoreSchema.index({ user: 1, createdAt: -1 });
scoreSchema.index({ courseCode: 1 });

module.exports = mongoose.model('Score', scoreSchema);
