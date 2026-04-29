const mongoose = require('mongoose');

const courseSchema = new mongoose.Schema({
    code: { type: String, required: true, unique: true, uppercase: true },
    name: { type: String, required: true },
    faculty: { type: String, required: true },
    faculties: [{ type: String }],
    semester: { type: String, enum: ['first', 'second'], default: 'first' },
    level: { type: String, default: '100' },
    mode: { type: String, enum: ['test', 'exam', 'both'], default: 'both' },
    
    // Theme settings for course card colors
    theme: {
        gradient: { type: String, default: 'linear-gradient(135deg, #1e3a8a, #3b82f6)' },
        icon: { type: String, default: 'fa-file-alt' },
        textColor: { type: String, default: '#ffffff' }
    },
    
    testSettings: {
        numberOfQuestions: { type: Number, default: 20 },
        timeLimit: { type: Number, default: 15 }
    },
    examSettings: {
        numberOfQuestions: { type: Number, default: 40 },
        timeLimit: { type: Number, default: 30 }
    },
    isActive: { type: Boolean, default: true },
    createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Course', courseSchema);
