const mongoose = require('mongoose');

const userTestSessionSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    courseCode: { type: String, required: true, uppercase: true, index: true },
    
    questionHistory: [{
        questionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Question' },
        shownAt: { type: Date, default: Date.now },
        answeredCorrectly: { type: Boolean, default: false },
        sessionId: { type: String }
    }],
    
    recentSessionIds: [{
        sessionId: { type: String },
        sessionDate: { type: Date, default: Date.now },
        questionsUsed: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Question' }]
    }],
    
    totalAttempts: { type: Number, default: 0 },
    totalQuestionsAnswered: { type: Number, default: 0 },
    averageScore: { type: Number, default: 0 },
    
    lastTestDate: { type: Date, default: null },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
});

userTestSessionSchema.index({ userId: 1, courseCode: 1 }, { unique: true });

module.exports = mongoose.model('UserTestSession', userTestSessionSchema);
