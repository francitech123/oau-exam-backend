const mongoose = require('mongoose');

const studyQuestionSchema = new mongoose.Schema({
    courseId: { 
        type: String, 
        required: true,
        index: true
    },
    topicId: { 
        type: String, 
        required: true,
        index: true
    },
    question: { 
        type: String, 
        required: true 
    },
    options: { 
        type: [String], 
        required: true,
        validate: [array => array.length === 4, 'Must have exactly 4 options']
    },
    correct: { 
        type: Number, 
        required: true,
        min: 0,
        max: 3
    },
    explanation: { 
        type: String, 
        default: 'No explanation provided.' 
    },
    isActive: { 
        type: Boolean, 
        default: true 
    },
    createdBy: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User',
        required: true 
    },
    createdAt: { 
        type: Date, 
        default: Date.now 
    },
    updatedAt: { 
        type: Date, 
        default: Date.now 
    }
}, {
    timestamps: true
});

// Compound index for uniqueness
studyQuestionSchema.index({ courseId: 1, topicId: 1, question: 1 }, { unique: true });

const StudyQuestion = mongoose.model('StudyQuestion', studyQuestionSchema);

module.exports = StudyQuestion;
