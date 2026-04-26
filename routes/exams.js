const express = require('express');
const router = express.Router();
const Question = require('../models/Question');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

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
        res.json({ course: courseCode, timeLimit: 50, questions: questions.map(q => ({
            id: q._id, text: q.text, options: q.options,
            correctOption: q.correctOption, explanation: q.explanation || ''
        })) });
    } catch (error) {
        res.status(500).json({ error: 'Failed to start exam' });
    }
});

router.post('/session/submit', protect, async (req, res) => {
    try {
        const { courseCode, answers, timeSpent, score } = req.body;
        
        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        const timeSpentSec = Math.floor((timeSpent || 0) / 1000);
        const finalScore = score || 0;
        
        // Update user stats
        user.examsTaken = (user.examsTaken || 0) + 1;
        user.totalStudyTime = (user.totalStudyTime || 0) + timeSpentSec;
        
        if (!user.scores) user.scores = [];
        user.scores.push({
            course: courseCode || 'Unknown',
            score: finalScore,
            totalQuestions: req.body.totalQuestions || 0,
            percentage: finalScore,
            mode: 'exam',
            date: new Date()
        });
        
        // Calculate average for the user
        let totalPct = 0;
        user.scores.forEach(s => {
            totalPct += (s.percentage || s.score || 0);
        });
        const avgScore = user.scores.length > 0 ? Math.round(totalPct / user.scores.length) : 0;
        
        // Streak
        const today = new Date().toDateString();
        const lastStr = user.lastActive ? new Date(user.lastActive).toDateString() : null;
        if (lastStr !== today) {
            const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
            user.currentStreak = (lastStr === yesterday.toDateString()) ? (user.currentStreak || 0) + 1 : 1;
            if (user.currentStreak > (user.longestStreak || 0)) user.longestStreak = user.currentStreak;
            user.lastActive = new Date();
        }
        
        await user.save();
        
        console.log('EXAM SAVED:', {
            user: user.username,
            course: courseCode,
            score: finalScore + '%',
            totalExams: user.examsTaken,
            avgScore: avgScore + '%'
        });
        
        // ==================== CREATE NOTIFICATION WITH REAL SCORE ====================
        const notification = await Notification.create({
            user: user._id,
            title: '📝 Exam Completed!',
            message: 'You scored ' + finalScore + '% in ' + (courseCode || 'exam') + '. Keep up the good work!',
            type: finalScore >= 70 ? 'success' : finalScore >= 50 ? 'info' : 'warning'
        });
        
        console.log('NOTIFICATION CREATED:', {
            id: notification._id,
            message: notification.message
        });
        
        res.json({
            success: true,
            score: finalScore,
            examsTaken: user.examsTaken,
            averageScore: avgScore
        });
        
    } catch (error) {
        console.error('Submit error:', error);
        res.status(500).json({ error: 'Failed to submit exam' });
    }
});

module.exports = router;
