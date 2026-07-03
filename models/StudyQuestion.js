const mongoose = require('mongoose');

/**
 * StudyQuestion Schema
 * Stores questions for the Study Mode feature
 * Each question belongs to a specific course and topic
 */
const studyQuestionSchema = new mongoose.Schema({
    // === Required Fields ===
    courseId: { 
        type: String, 
        required: [true, 'Course ID is required'],
        trim: true,
        index: true,
        uppercase: true,
        enum: ['PHY102', 'PHY104', 'MTH102', 'STA112', 'CHM102']
    },
    topicId: { 
        type: String, 
        required: [true, 'Topic ID is required'],
        trim: true,
        index: true,
        lowercase: true
    },
    question: { 
        type: String, 
        required: [true, 'Question text is required'],
        trim: true,
        minlength: [3, 'Question must be at least 3 characters long'],
        maxlength: [2000, 'Question cannot exceed 2000 characters']
    },
    options: { 
        type: [String], 
        required: [true, 'Options are required'],
        validate: {
            validator: function(array) {
                return array.length === 4 && array.every(opt => opt && opt.trim().length > 0);
            },
            message: 'Must have exactly 4 non-empty options'
        }
    },
    correct: { 
        type: Number, 
        required: [true, 'Correct option index is required'],
        min: [0, 'Correct option must be between 0 and 3'],
        max: [3, 'Correct option must be between 0 and 3']
    },
    explanation: { 
        type: String, 
        default: 'No explanation provided.',
        trim: true,
        maxlength: [2000, 'Explanation cannot exceed 2000 characters']
    },
    
    // === Status Fields ===
    isActive: { 
        type: Boolean, 
        default: true,
        index: true
    },
    
    // === Tracking Fields ===
    createdBy: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User',
        required: [true, 'Created by is required']
    },
    updatedBy: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User'
    },
    
    // === Difficulty & Metadata ===
    difficulty: {
        type: String,
        enum: ['easy', 'medium', 'hard'],
        default: 'medium'
    },
    tags: {
        type: [String],
        default: []
    },
    timesAnswered: {
        type: Number,
        default: 0
    },
    timesCorrect: {
        type: Number,
        default: 0
    }
}, {
    // Automatic timestamps
    timestamps: true
});

// ==================== INDEXES ====================
// Compound unique index to prevent duplicate questions
studyQuestionSchema.index({ courseId: 1, topicId: 1, question: 1 }, { unique: true });

// Index for fast topic queries
studyQuestionSchema.index({ topicId: 1, isActive: 1 });

// Index for course queries
studyQuestionSchema.index({ courseId: 1, isActive: 1 });

// Index for createdBy queries
studyQuestionSchema.index({ createdBy: 1 });

// ==================== VIRTUAL PROPERTIES ====================
studyQuestionSchema.virtual('successRate').get(function() {
    if (this.timesAnswered === 0) return 0;
    return Math.round((this.timesCorrect / this.timesAnswered) * 100);
});

studyQuestionSchema.virtual('correctLetter').get(function() {
    const letters = ['A', 'B', 'C', 'D'];
    return letters[this.correct] || '?';
});

studyQuestionSchema.virtual('isValid').get(function() {
    return this.options.length === 4 && 
           this.options.every(opt => opt && opt.trim().length > 0) &&
           this.correct >= 0 && 
           this.correct <= 3 &&
           this.question && 
           this.question.trim().length >= 3;
});

// ==================== INSTANCE METHODS ====================
/**
 * Record an attempt on this question
 * @param {boolean} wasCorrect - Whether the answer was correct
 */
studyQuestionSchema.methods.recordAttempt = async function(wasCorrect) {
    this.timesAnswered += 1;
    if (wasCorrect) {
        this.timesCorrect += 1;
    }
    return await this.save();
};

/**
 * Get the question with formatted options including letters
 * @returns {Object} Question with lettered options
 */
studyQuestionSchema.methods.getFormattedQuestion = function() {
    const letters = ['A', 'B', 'C', 'D'];
    return {
        _id: this._id,
        courseId: this.courseId,
        topicId: this.topicId,
        question: this.question,
        options: this.options.map((opt, i) => ({
            letter: letters[i],
            text: opt,
            isCorrect: i === this.correct
        })),
        correct: this.correct,
        correctLetter: letters[this.correct],
        explanation: this.explanation,
        difficulty: this.difficulty,
        tags: this.tags
    };
};

// ==================== STATIC METHODS ====================
/**
 * Get questions for a specific topic
 * @param {string} topicId - The topic ID
 * @param {Object} options - Query options
 * @param {number} options.limit - Max number of questions
 * @param {number} options.skip - Number to skip
 * @param {boolean} options.includeInactive - Include inactive questions
 * @returns {Promise<Array>} Array of questions
 */
studyQuestionSchema.statics.getByTopic = async function(topicId, options = {}) {
    const { limit = 50, skip = 0, includeInactive = false } = options;
    
    const query = { topicId };
    if (!includeInactive) {
        query.isActive = true;
    }
    
    return await this.find(query)
        .sort({ createdAt: 1 })
        .skip(skip)
        .limit(limit)
        .select('-__v');
};

/**
 * Get questions for a specific course, grouped by topic
 * @param {string} courseId - The course ID
 * @param {Object} options - Query options
 * @returns {Promise<Object>} Questions grouped by topic
 */
studyQuestionSchema.statics.getByCourseGrouped = async function(courseId, options = {}) {
    const { includeInactive = false } = options;
    
    const query = { courseId };
    if (!includeInactive) {
        query.isActive = true;
    }
    
    const questions = await this.find(query)
        .sort({ topicId: 1, createdAt: 1 })
        .select('-__v');
    
    const grouped = {};
    questions.forEach(q => {
        if (!grouped[q.topicId]) {
            grouped[q.topicId] = [];
        }
        grouped[q.topicId].push(q);
    });
    
    return {
        courseId,
        total: questions.length,
        topics: Object.keys(grouped).length,
        grouped,
        questions
    };
};

/**
 * Get question count per topic for a course
 * @param {string} courseId - The course ID
 * @returns {Promise<Object>} Counts per topic
 */
studyQuestionSchema.statics.getCountsByTopic = async function(courseId) {
    const counts = await this.aggregate([
        { $match: { courseId, isActive: true } },
        { $group: { _id: '$topicId', count: { $sum: 1 } } }
    ]);
    
    const result = {};
    counts.forEach(c => { result[c._id] = c.count; });
    return result;
};

/**
 * Search questions by text
 * @param {string} searchTerm - Text to search for
 * @param {Object} options - Query options
 * @param {string} options.courseId - Filter by course
 * @param {string} options.topicId - Filter by topic
 * @param {number} options.limit - Max results
 * @returns {Promise<Array>} Matching questions
 */
studyQuestionSchema.statics.search = async function(searchTerm, options = {}) {
    const { courseId, topicId, limit = 20 } = options;
    
    const query = {
        isActive: true,
        $text: { $search: searchTerm }
    };
    
    if (courseId) query.courseId = courseId;
    if (topicId) query.topicId = topicId;
    
    return await this.find(query)
        .sort({ score: { $meta: 'textScore' } })
        .limit(limit)
        .select('-__v');
};

/**
 * Get random questions for a topic
 * @param {string} topicId - The topic ID
 * @param {number} count - Number of questions to get
 * @param {Array} excludeIds - Question IDs to exclude
 * @returns {Promise<Array>} Random questions
 */
studyQuestionSchema.statics.getRandom = async function(topicId, count = 10, excludeIds = []) {
    const query = { topicId, isActive: true };
    if (excludeIds.length > 0) {
        query._id = { $nin: excludeIds };
    }
    
    const questions = await this.aggregate([
        { $match: query },
        { $sample: { size: count } },
        { $project: { __v: 0 } }
    ]);
    
    return questions;
};

/**
 * Get total count for a topic
 * @param {string} topicId - The topic ID
 * @param {boolean} activeOnly - Only count active questions
 * @returns {Promise<number>} Total count
 */
studyQuestionSchema.statics.getCount = async function(topicId, activeOnly = true) {
    const query = { topicId };
    if (activeOnly) {
        query.isActive = true;
    }
    return await this.countDocuments(query);
};

/**
 * Get stats for a course
 * @param {string} courseId - The course ID
 * @returns {Promise<Object>} Course statistics
 */
studyQuestionSchema.statics.getCourseStats = async function(courseId) {
    const stats = await this.aggregate([
        { $match: { courseId, isActive: true } },
        { 
            $group: { 
                _id: '$topicId',
                count: { $sum: 1 },
                avgDifficulty: { $avg: '$difficulty' },
                totalAnswered: { $sum: '$timesAnswered' },
                totalCorrect: { $sum: '$timesCorrect' }
            } 
        },
        { 
            $project: {
                topicId: '$_id',
                count: 1,
                avgDifficulty: 1,
                totalAnswered: 1,
                totalCorrect: 1,
                successRate: {
                    $cond: [
                        { $eq: ['$totalAnswered', 0] },
                        0,
                        { $multiply: [{ $divide: ['$totalCorrect', '$totalAnswered'] }, 100] }
                    ]
                }
            }
        }
    ]);
    
    return stats;
};

// ==================== MIDDLEWARE ====================
// Pre-save validation
studyQuestionSchema.pre('save', function(next) {
    // Ensure options are trimmed and non-empty
    this.options = this.options.map(opt => opt.trim());
    
    // Ensure question is trimmed
    this.question = this.question.trim();
    
    // Ensure explanation is set
    if (!this.explanation || this.explanation.trim() === '') {
        this.explanation = 'No explanation provided.';
    }
    
    // Validate correct index is within range
    if (this.correct < 0 || this.correct > 3) {
        next(new Error('Correct option index must be between 0 and 3'));
    }
    
    // Validate options are non-empty
    if (this.options.some(opt => opt === '')) {
        next(new Error('All options must be non-empty'));
    }
    
    next();
});

// Update the updatedAt timestamp on save
studyQuestionSchema.pre('save', function(next) {
    this.updatedAt = new Date();
    next();
});

// ==================== JSON TRANSFORM ====================
studyQuestionSchema.set('toJSON', {
    transform: function(doc, ret) {
        delete ret.__v;
        delete ret.createdBy;
        delete ret.updatedBy;
        return ret;
    },
    virtuals: true
});

studyQuestionSchema.set('toObject', {
    virtuals: true
});

// ==================== EXPORT ====================
const StudyQuestion = mongoose.model('StudyQuestion', studyQuestionSchema);

module.exports = StudyQuestion;
