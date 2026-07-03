const express = require('express');
const router = express.Router();
const StudyQuestion = require('../models/StudyQuestion');
const { protect } = require('../middleware/auth');

// ==================== GET QUESTIONS FOR TOPIC ====================
router.get('/questions/:topicId', async (req, res) => {
    try {
        const { topicId } = req.params;
        const questions = await StudyQuestion.find({ topicId, isActive: true })
            .select('-__v -createdBy -createdAt -updatedAt')
            .sort({ createdAt: 1 });
        
        res.json({
            success: true,
            topicId,
            count: questions.length,
            questions: questions.map(q => ({
                _id: q._id,
                question: q.question,
                options: q.options,
                correct: q.correct,
                explanation: q.explanation
            }))
        });
    } catch (error) {
        console.error('Get questions error:', error);
        res.status(500).json({ error: 'Failed to fetch questions' });
    }
});

// ==================== GET QUESTIONS FOR COURSE ====================
router.get('/questions/course/:courseId', async (req, res) => {
    try {
        const { courseId } = req.params;
        const questions = await StudyQuestion.find({ courseId, isActive: true })
            .select('-__v -createdBy')
            .sort({ topicId: 1, createdAt: 1 });
        
        const grouped = {};
        questions.forEach(q => {
            if (!grouped[q.topicId]) grouped[q.topicId] = [];
            grouped[q.topicId].push({
                _id: q._id,
                question: q.question,
                options: q.options,
                correct: q.correct,
                explanation: q.explanation
            });
        });
        
        res.json({
            success: true,
            courseId,
            total: questions.length,
            topics: Object.keys(grouped).length,
            grouped,
            questions: questions.map(q => ({
                _id: q._id,
                topicId: q.topicId,
                question: q.question,
                options: q.options,
                correct: q.correct,
                explanation: q.explanation
            }))
        });
    } catch (error) {
        console.error('Get course questions error:', error);
        res.status(500).json({ error: 'Failed to fetch questions' });
    }
});

// ==================== ADD SINGLE QUESTION ====================
router.post('/questions', protect, async (req, res) => {
    try {
        const { courseId, topicId, question, options, correct, explanation } = req.body;
        
        if (!courseId || !topicId || !question || !options || correct === undefined) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        
        if (!Array.isArray(options) || options.length !== 4) {
            return res.status(400).json({ error: 'Must have exactly 4 options' });
        }
        
        if (correct < 0 || correct > 3) {
            return res.status(400).json({ error: 'Correct option must be 0-3' });
        }
        
        const existing = await StudyQuestion.findOne({
            courseId,
            topicId,
            question: question.trim()
        });
        
        if (existing) {
            return res.status(409).json({ 
                error: 'Question already exists for this topic',
                existing: existing._id
            });
        }
        
        const studyQuestion = new StudyQuestion({
            courseId,
            topicId,
            question: question.trim(),
            options: options.map(o => o.trim()),
            correct,
            explanation: explanation || 'No explanation provided.',
            createdBy: req.user._id,
            isActive: true
        });
        
        await studyQuestion.save();
        
        res.status(201).json({
            success: true,
            question: {
                _id: studyQuestion._id,
                question: studyQuestion.question,
                options: studyQuestion.options,
                correct: studyQuestion.correct,
                explanation: studyQuestion.explanation
            },
            message: 'Question added successfully!'
        });
    } catch (error) {
        console.error('Add question error:', error);
        res.status(500).json({ error: 'Failed to add question' });
    }
});

// ==================== BULK UPLOAD QUESTIONS (FIXED) ====================
router.post('/questions/bulk', protect, async (req, res) => {
    try {
        const { courseId, topicId, questions } = req.body;
        
        console.log('📥 Bulk upload request:');
        console.log('  Course:', courseId);
        console.log('  Topic:', topicId);
        console.log('  Questions:', questions ? questions.length : 0);
        
        // Validate required fields
        if (!courseId || !topicId) {
            return res.status(400).json({ 
                success: false,
                error: 'Course ID and Topic ID are required' 
            });
        }
        
        if (!Array.isArray(questions) || questions.length === 0) {
            return res.status(400).json({ 
                success: false,
                error: 'Please provide at least one question' 
            });
        }
        
        // Limit batch size
        if (questions.length > 100) {
            return res.status(400).json({
                success: false,
                error: `Too many questions (${questions.length}). Maximum 100 per batch.`
            });
        }
        
        // Validate each question
        const validationErrors = [];
        questions.forEach((q, i) => {
            if (!q.question || q.question.trim().length < 2) {
                validationErrors.push(`Question ${i+1}: Missing or too short question text`);
            }
            if (!Array.isArray(q.options) || q.options.length !== 4) {
                validationErrors.push(`Question ${i+1}: Must have exactly 4 options`);
            } else {
                q.options.forEach((opt, j) => {
                    if (!opt || opt.trim().length === 0) {
                        validationErrors.push(`Question ${i+1}: Option ${j+1} is empty`);
                    }
                });
            }
            if (q.correct === undefined || q.correct === null || q.correct < 0 || q.correct > 3) {
                validationErrors.push(`Question ${i+1}: Correct option must be 0-3`);
            }
        });
        
        if (validationErrors.length > 0) {
            return res.status(400).json({
                success: false,
                error: 'Validation errors',
                errors: validationErrors.slice(0, 10)
            });
        }
        
        // Process questions
        let added = 0;
        let updated = 0;
        let failed = 0;
        const errors = [];
        
        for (const q of questions) {
            try {
                // Check if question already exists
                const existing = await StudyQuestion.findOne({
                    courseId,
                    topicId,
                    question: q.question.trim()
                });
                
                if (existing) {
                    // Update existing
                    existing.options = q.options.map(o => o.trim());
                    existing.correct = q.correct;
                    existing.explanation = q.explanation || 'No explanation provided.';
                    existing.updatedAt = new Date();
                    await existing.save();
                    updated++;
                } else {
                    // Create new
                    const studyQuestion = new StudyQuestion({
                        courseId,
                        topicId,
                        question: q.question.trim(),
                        options: q.options.map(o => o.trim()),
                        correct: q.correct,
                        explanation: q.explanation || 'No explanation provided.',
                        createdBy: req.user._id,
                        isActive: true
                    });
                    await studyQuestion.save();
                    added++;
                }
            } catch(e) {
                failed++;
                errors.push(`Error on question: ${e.message}`);
            }
        }
        
        console.log(`✅ Bulk upload complete: Added ${added}, Updated ${updated}, Failed ${failed}`);
        
        res.json({
            success: true,
            stats: {
                added,
                updated,
                failed,
                total: questions.length
            },
            errors: errors.slice(0, 10),
            message: `✅ Added ${added}, Updated ${updated}, Failed ${failed}`
        });
        
    } catch (error) {
        console.error('Bulk upload error:', error);
        res.status(500).json({ 
            success: false,
            error: 'Failed to upload questions: ' + error.message 
        });
    }
});

// ==================== UPDATE QUESTION ====================
router.put('/questions/:id', protect, async (req, res) => {
    try {
        const { question, options, correct, explanation, isActive } = req.body;
        const q = await StudyQuestion.findById(req.params.id);
        
        if (!q) {
            return res.status(404).json({ error: 'Question not found' });
        }
        
        if (question) q.question = question.trim();
        if (options && Array.isArray(options) && options.length === 4) {
            q.options = options.map(o => o.trim());
        }
        if (correct !== undefined && correct >= 0 && correct <= 3) q.correct = correct;
        if (explanation) q.explanation = explanation.trim();
        if (isActive !== undefined) q.isActive = isActive;
        q.updatedAt = new Date();
        
        await q.save();
        
        res.json({
            success: true,
            question: {
                _id: q._id,
                question: q.question,
                options: q.options,
                correct: q.correct,
                explanation: q.explanation
            },
            message: 'Question updated successfully!'
        });
    } catch (error) {
        console.error('Update question error:', error);
        res.status(500).json({ error: 'Failed to update question' });
    }
});

// ==================== DELETE QUESTION ====================
router.delete('/questions/:id', protect, async (req, res) => {
    try {
        const q = await StudyQuestion.findByIdAndDelete(req.params.id);
        if (!q) {
            return res.status(404).json({ error: 'Question not found' });
        }
        res.json({
            success: true,
            message: 'Question deleted successfully!'
        });
    } catch (error) {
        console.error('Delete question error:', error);
        res.status(500).json({ error: 'Failed to delete question' });
    }
});

// ==================== DELETE ALL QUESTIONS FOR TOPIC ====================
router.delete('/topic/:topicId', protect, async (req, res) => {
    try {
        const { topicId } = req.params;
        const result = await StudyQuestion.deleteMany({ topicId });
        res.json({
            success: true,
            deletedCount: result.deletedCount,
            message: `Deleted ${result.deletedCount} questions from topic`
        });
    } catch (error) {
        console.error('Delete topic questions error:', error);
        res.status(500).json({ error: 'Failed to delete questions' });
    }
});

// ==================== GET QUESTION COUNT PER TOPIC ====================
router.get('/count/:courseId', async (req, res) => {
    try {
        const { courseId } = req.params;
        const counts = await StudyQuestion.aggregate([
            { $match: { courseId, isActive: true } },
            { $group: { _id: '$topicId', count: { $sum: 1 } } }
        ]);
        
        const result = {};
        counts.forEach(c => { result[c._id] = c.count; });
        
        res.json({
            success: true,
            courseId,
            counts: result
        });
    } catch (error) {
        console.error('Get counts error:', error);
        res.status(500).json({ error: 'Failed to get question counts' });
    }
});

module.exports = router;
