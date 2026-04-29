const mongoose = require('mongoose');

const scoreSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    courseCode: { type: String, required: true },
    mode: { type: String, enum: ['exam', 'test'], required: true },
    answers: [{ type: Number }],
    questions: [{
        text: String,
        options: [String],
        correctOption: Number,
        explanation: String
    }],
    timeSpent: { type: Number, default: 0 },
    score: { type: Number, required: true },
    total: { type: Number, required: true },
    percentage: { type: Number, required: true },
    createdAt: { type: Date, default: Date.now }
});

scoreSchema.index({ user: 1, createdAt: -1 });
scoreSchema.index({ courseCode: 1 });

module.exports = mongoose.model('Score', scoreSchema);
