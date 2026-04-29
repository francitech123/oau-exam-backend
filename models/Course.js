const mongoose = require('mongoose');

const courseSchema = new mongoose.Schema({
    code: { type: String, required: true, unique: true, uppercase: true },
    name: { type: String, required: true },
    faculty: { type: String, required: true },
    semester: { type: String, enum: ['first', 'second'], default: 'first' },
    level: { type: String, default: '100' },
    mode: { 
        type: String, 
        enum: ['test', 'exam', 'both'], 
        default: 'both' 
    },
    testSettings: {
        numberOfQuestions: { type: Number, default: 20 },
        timeLimit: { type: Number, default: 15 } // in minutes
    },
    examSettings: {
        numberOfQuestions: { type: Number, default: 40 },
        timeLimit: { type: Number, default: 30 } // in minutes
    },
    isActive: { type: Boolean, default: true },
    createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Course', courseSchema);
