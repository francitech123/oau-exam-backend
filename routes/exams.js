const express = require('express');
const router = express.Router();
const Question = require('../models/Question');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

// ==================== START EXAM ====================
router.post('/session/start', protect, async (req, res) => {
    try {
        const { courseCode } = req.body;
        
        const questions = await Question.aggregate([
            { $match: { courseCode, mode: 'exam', isActive: true } },
            { $sample: { size: 40 } }
        ]);

        if (questions.length === 0) {
            const sample = Array(40).fill(null).map((_, i) => ({
                _id: 'sample_' + i,
                text: 'Sample question ' + (i + 1) + ' for ' + courseCode,
                options: ['Option A', 'Option B', 'Option C', 'Option D'],
                correctOption: 0,
                explanation: 'Real questions coming soon!'
            }));
            return res.json({ course: courseCode, timeLimit: 50, questions: sample });
        }

        res.json({
            course: courseCode,
            timeLimit: 50,
            questions: questions.map(q => ({
                id: q._id,
                text: q.text,
                options: q.options,
                correctOption: q.correctOption,
                explanation: q.explanation || ''
            }))
        });
    } catch (error) {
        console.error('Start exam error:', error);
        res.status(500).json({ error: 'Failed to start exam' });
    }
});

// ==================== SUBMIT EXAM ====================
router.post('/session/submit', protect, async (req, res) => {
    try {
        const { courseCode, answers, timeSpent } = req.body;
        
        const user = await User.findById(req.user._id);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        const timeSpentSec = Math.floor((timeSpent || 0) / 1000);
        
        // Calculate score
        let correctCount = 0;
        let totalQuestions = 0;
        
        if (answers && Object.keys(answers).length > 0) {
            totalQuestions = Object.keys(answers).length;
            
            try {
                const questions = await Question.find({ 
                    courseCode: courseCode, 
                    mode: 'exam' 
                }).limit(totalQuestions);
                
                if (questions.length > 0) {
                    questions.forEach((q, i) => {
                        const userAnswer = answers[i];
                        if (userAnswer !== undefined && userAnswer !== null && userAnswer === q.correctOption) {
                            correctCount++;
                        }
                    });
                    totalQuestions = questions.length;
                }
            } catch (e) {
                console.log('Question lookup failed:', e.message);
            }
        }
        
        const exactScore = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
        
        // Update user
        user.examsTaken = (user.examsTaken || 0) + 1;
        user.totalStudyTime = (user.totalStudyTime || 0) + timeSpentSec;
        
        if (!user.scores) user.scores = [];
        user.scores.push({
            course: courseCode || 'Unknown',
            score: correctCount,
            totalQuestions: totalQuestions,
            percentage: exactScore,
            mode: 'exam',
            date: new Date()
        });
        
        // Update streak
        const today = new Date().toDateString();
        const lastActiveStr = user.lastActive ? new Date(user.lastActive).toDateString() : null;
        
        if (lastActiveStr !== today) {
            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);
            
            if (lastActiveStr === yesterday.toDateString()) {
                user.currentStreak = (user.currentStreak || 0) + 1;
                if (user.currentStreak > (user.longestStreak || 0)) {
                    user.longestStreak = user.currentStreak;
                }
            } else {
                user.currentStreak = 1;
            }
            user.lastActive = new Date();
        }
        
        // Save user
        await user.save();
        
        console.log('Exam saved:', {
            user: user.username,
            course: courseCode,
            score: exactScore + '%',
            totalScores: user.scores.length
        });
        
        // Create notification
        try {
            await Notification.create({
                user: user._id,
                title: '📝 Exam Completed!',
                message: 'You scored ' + exactScore + '% in ' + (courseCode || 'exam') + '. ' + correctCount + '/' + totalQuestions + ' correct.',
                type: exactScore >= 70 ? 'success' : exactScore >= 50 ? 'info' : 'warning'
            });
        } catch (notifErr) {
            console.log('Notification failed:', notifErr.message);
        }
        
        res.json({
            success: true,
            score: exactScore,
            correctCount: correctCount,
            totalQuestions: totalQuestions
        });
        
    } catch (error) {
        console.error('Submit exam error:', error);
        res.status(500).json({ error: 'Failed to submit exam' });
    }
});

// ==================== GET EXAM HISTORY ====================
router.get('/history', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select('scores examsTaken totalStudyTime');
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        res.json({
            success: true,
            examsTaken: user.examsTaken || 0,
            totalStudyTime: user.totalStudyTime || 0,
            scores: user.scores || []
        });
    } catch (error) {
        console.error('History error:', error);
        res.status(500).json({ error: 'Failed to fetch history' });
    }
});

module.exports = router;
