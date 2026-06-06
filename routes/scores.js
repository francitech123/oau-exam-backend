const express = require('express');
const router = express.Router();
const Score = require('../models/Score');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

// Get user scores
router.get('/my-scores', protect, async (req, res) => {
    try {
        const scores = await Score.find({ user: req.user._id })
            .sort({ createdAt: -1 })
            .limit(50)
            .select('courseCode mode score total percentage timeSpent createdAt');
        res.json({ success: true, scores });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get score by ID
router.get('/:id', protect, async (req, res) => {
    try {
        const score = await Score.findById(req.params.id);
        if (!score) return res.status(404).json({ error: 'Score not found' });
        if (score.user.toString() !== req.user._id.toString() && !req.user.isAdmin) {
            return res.status(403).json({ error: 'Not authorized' });
        }
        res.json({ success: true, score });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Submit score (alternative endpoint)
router.post('/submit', protect, async (req, res) => {
    try {
        const { courseCode, score, correctCount, totalQuestions, timeSpent, percentage, mode } = req.body;
        
        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        const pct = percentage || (totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0);
        const correct = correctCount || score || 0;
        const total = totalQuestions || 0;
        const examMode = mode || 'exam';
        
        // Save to Score model
        const newScore = await Score.create({
            user: user._id,
            courseCode: courseCode || 'Unknown',
            score: correct,
            percentage: pct,
            mode: examMode,
            totalQuestions: total,
            correctAnswers: correct,
            timeSpent: timeSpent || 0
        });
        
        // Update user's scores array
        if (!user.scores) user.scores = [];
        user.scores.push({
            course: courseCode || 'Unknown',
            courseCode: courseCode || 'Unknown',
            score: correct,
            percentage: pct,
            totalQuestions: total,
            correctAnswers: correct,
            mode: examMode,
            timeSpent: timeSpent || 0,
            date: new Date()
        });
        
        // Update user counts
        if (examMode === 'exam') {
            user.examsTaken = (user.examsTaken || 0) + 1;
        } else {
            user.testsTaken = (user.testsTaken || 0) + 1;
        }
        
        user.totalStudyTime = (user.totalStudyTime || 0) + Math.floor((timeSpent || 0) / 1000);
        
        // Update average score
        if (user.scores.length > 0) {
            const sum = user.scores.reduce((total, s) => total + (s.percentage || 0), 0);
            user.averageScore = Math.round(sum / user.scores.length);
        }
        
        await user.save();
        
        // Create notification
        await Notification.create({
            user: user._id,
            title: examMode === 'exam' ? '📊 Exam Completed!' : '🧪 Test Completed!',
            message: `You scored ${pct}% on ${courseCode}. ${pct >= 50 ? 'Great job!' : 'Keep practicing!'}`,
            type: pct >= 70 ? 'success' : (pct >= 50 ? 'info' : 'warning'),
            isRead: false
        });
        
        res.json({ 
            success: true, 
            score: newScore,
            message: `${examMode === 'exam' ? 'Exam' : 'Test'} submitted successfully`
        });
        
    } catch (error) {
        console.error('Score submit error:', error);
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
