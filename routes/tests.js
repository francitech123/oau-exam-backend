const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Score = require('../models/Score');
const Notification = require('../models/Notification');
const { protect } = require('../middleware/auth');

// Helper function to update leaderboard ranks
async function updateLeaderboardRanks() {
    try {
        const users = await User.find({ isAdmin: false })
            .select('_id averageScore examsTaken testsTaken')
            .sort({ averageScore: -1, examsTaken: -1, testsTaken: -1 });
        
        let rank = 1;
        for (const user of users) {
            await User.findByIdAndUpdate(user._id, { leaderboardRank: rank });
            rank++;
        }
        console.log(`✅ Leaderboard updated: ${users.length} users ranked`);
        return true;
    } catch (error) {
        console.error('Leaderboard update error:', error);
        return false;
    }
}

// Helper to check and award achievements
async function checkTestAchievements(user) {
    const achievements = user.achievements || [];
    let newAchievements = [];
    
    // First test
    if (user.testsTaken === 1 && !achievements.find(a => a.title === 'First Test')) {
        newAchievements.push({
            title: 'First Test',
            description: 'Completed your first practice test!',
            icon: '🧪',
            dateEarned: new Date()
        });
    }
    
    // 5 tests
    if (user.testsTaken >= 5 && !achievements.find(a => a.title === 'Practice Master')) {
        newAchievements.push({
            title: 'Practice Master',
            description: 'Completed 5 practice tests!',
            icon: '🎯',
            dateEarned: new Date()
        });
    }
    
    // 10 tests
    if (user.testsTaken >= 10 && !achievements.find(a => a.title === 'Test Warrior')) {
        newAchievements.push({
            title: 'Test Warrior',
            description: 'Completed 10 practice tests!',
            icon: '⚔️',
            dateEarned: new Date()
        });
    }
    
    // 25 tests
    if (user.testsTaken >= 25 && !achievements.find(a => a.title === 'Test Champion')) {
        newAchievements.push({
            title: 'Test Champion',
            description: 'Completed 25 practice tests!',
            icon: '🏆',
            dateEarned: new Date()
        });
    }
    
    // Perfect test score
    const lastScore = user.scores[user.scores.length - 1];
    if (lastScore && lastScore.percentage === 100 && !achievements.find(a => a.title === 'Perfect Practice')) {
        newAchievements.push({
            title: 'Perfect Practice',
            description: 'Scored 100% on a practice test!',
            icon: '💯',
            dateEarned: new Date()
        });
    }
    
    // Streak achievement
    if (user.currentStreak >= 7 && !achievements.find(a => a.title === 'Weekly Warrior')) {
        newAchievements.push({
            title: 'Weekly Warrior',
            description: '7-day study streak!',
            icon: '🔥',
            dateEarned: new Date()
        });
    }
    
    if (newAchievements.length) {
        user.achievements = [...achievements, ...newAchievements];
    }
    
    return newAchievements;
}

// ==================== TEST SESSION SUBMIT ====================
router.post('/session/submit', protect, async (req, res) => {
    try {
        const { courseCode, correctCount, totalQuestions, timeSpent, percentage, score } = req.body;
        
        // Handle both field naming conventions
        const correct = correctCount || score || 0;
        const total = totalQuestions || 0;
        const pct = percentage || (total > 0 ? Math.round((correct / total) * 100) : 0);
        
        console.log(`🧪 Test submission:`, { courseCode, correct, total, pct, timeSpent });
        
        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        // Save score to user's scores array
        if (!user.scores) user.scores = [];
        
        const newScore = {
            course: courseCode || 'Unknown',
            courseCode: courseCode || 'Unknown',
            score: correct,
            percentage: pct,
            totalQuestions: total,
            correctAnswers: correct,
            mode: 'test',
            timeSpent: timeSpent || 0,
            date: new Date()
        };
        
        user.scores.push(newScore);
        
        // Update user stats
        user.testsTaken = (user.testsTaken || 0) + 1;
        user.totalStudyTime = (user.totalStudyTime || 0) + Math.floor((timeSpent || 0) / 1000);
        
        // Save to Score model for analytics
        try {
            await Score.create({
                user: user._id,
                courseCode: courseCode || 'Unknown',
                score: correct,
                percentage: pct,
                mode: 'test',
                totalQuestions: total,
                correctAnswers: correct,
                timeSpent: timeSpent || 0
            });
            console.log(`✅ Test score saved to Score model`);
        } catch (scoreError) {
            console.error('Score model save error:', scoreError.message);
        }
        
        // Update average score
        if (user.scores.length > 0) {
            const sum = user.scores.reduce((total, s) => total + (s.percentage || 0), 0);
            user.averageScore = Math.round(sum / user.scores.length);
            console.log(`📊 New average score: ${user.averageScore}% (based on ${user.scores.length} scores)`);
        }
        
        // Update streak
        const today = new Date().toDateString();
        const lastActiveStr = user.lastActive ? new Date(user.lastActive).toDateString() : null;
        
        if (lastActiveStr !== today) {
            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);
            const yesterdayStr = yesterday.toDateString();
            
            if (lastActiveStr === yesterdayStr) {
                user.currentStreak = (user.currentStreak || 0) + 1;
            } else {
                user.currentStreak = 1;
            }
            
            if (user.currentStreak > (user.longestStreak || 0)) {
                user.longestStreak = user.currentStreak;
            }
        }
        
        user.lastActive = new Date();
        user.lastLogin = new Date();
        
        // Check achievements
        const newAchievements = await checkTestAchievements(user);
        
        await user.save();
        console.log(`✅ User ${user.username} updated: testsTaken=${user.testsTaken}, avgScore=${user.averageScore}, streak=${user.currentStreak}`);
        
        // Create notification
        let notificationMessage = '';
        let notificationType = 'success';
        let notificationTitle = '🧪 Test Completed!';
        
        if (pct >= 70) {
            notificationMessage = `🎉 Great work! You scored ${pct}% on the ${courseCode} practice test. You're well prepared for the exam!`;
            notificationType = 'success';
        } else if (pct >= 50) {
            notificationMessage = `✅ Good effort! You scored ${pct}% on ${courseCode} test. Review the hints and explanations to improve.`;
            notificationType = 'info';
        } else {
            notificationMessage = `📚 You scored ${pct}% on ${courseCode} test. Don't worry! Practice makes perfect. Try again and use the hints!`;
            notificationType = 'warning';
        }
        
        try {
            await Notification.create({
                user: user._id,
                title: notificationTitle,
                message: notificationMessage,
                type: notificationType,
                isRead: false
            });
            console.log(`✅ Notification created for ${user.username}`);
        } catch (notifError) {
            console.error('Notification creation failed:', notifError.message);
        }
        
        // Update leaderboard
        await updateLeaderboardRanks();
        
        // Get updated user for response
        const updatedUser = await User.findById(user._id).select('testsTaken examsTaken averageScore currentStreak leaderboardRank scores');
        
        res.json({ 
            success: true, 
            message: 'Test submitted successfully',
            stats: {
                testsTaken: updatedUser.testsTaken,
                examsTaken: updatedUser.examsTaken,
                averageScore: updatedUser.averageScore,
                currentStreak: updatedUser.currentStreak,
                leaderboardRank: updatedUser.leaderboardRank
            },
            newAchievements: newAchievements
        });
        
    } catch (error) {
        console.error('Test submit error:', error);
        res.status(500).json({ error: 'Failed to submit test: ' + error.message });
    }
});

// ==================== TEST SESSION START ====================
router.post('/session/start', protect, async (req, res) => {
    try {
        const { courseCode } = req.body;
        
        if (!courseCode) {
            return res.status(400).json({ error: 'Course code is required' });
        }
        
        console.log(`🧪 Test session started: ${req.user.username} - ${courseCode}`);
        
        res.json({ 
            success: true, 
            message: 'Test session started',
            courseCode: courseCode
        });
        
    } catch (error) {
        console.error('Test session start error:', error);
        res.status(500).json({ error: 'Failed to start test session' });
    }
});

// ==================== GET TEST STATS ====================
router.get('/stats', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('testsTaken examsTaken totalStudyTime currentStreak longestStreak scores achievements averageScore leaderboardRank');
        
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        // Calculate average from scores array
        let avgScore = user.averageScore || 0;
        if (user.scores && user.scores.length > 0 && !avgScore) {
            const sum = user.scores.reduce((total, s) => total + (s.percentage || 0), 0);
            avgScore = Math.round(sum / user.scores.length);
        }
        
        // Get test-specific scores
        const testScores = user.scores ? user.scores.filter(s => s.mode === 'test') : [];
        const examScores = user.scores ? user.scores.filter(s => s.mode === 'exam') : [];
        
        // Calculate test average
        let testAvg = 0;
        if (testScores.length > 0) {
            const sum = testScores.reduce((total, s) => total + (s.percentage || 0), 0);
            testAvg = Math.round(sum / testScores.length);
        }
        
        res.json({
            success: true,
            stats: {
                testsTaken: user.testsTaken || 0,
                examsTaken: user.examsTaken || 0,
                totalStudyTime: user.totalStudyTime || 0,
                currentStreak: user.currentStreak || 0,
                longestStreak: user.longestStreak || 0,
                averageScore: avgScore,
                testAverage: testAvg,
                leaderboardRank: user.leaderboardRank || 0,
                testScores: testScores.slice(-10), // Last 10 test scores
                examScores: examScores.slice(-10), // Last 10 exam scores
                achievements: user.achievements || []
            }
        });
        
    } catch (error) {
        console.error('Test stats error:', error);
        res.status(500).json({ error: 'Failed to fetch test stats' });
    }
});

// ==================== GET TEST HISTORY ====================
router.get('/history', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('scores testsTaken averageScore');
        
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        // Get test scores from user's scores array
        const testScores = (user.scores || []).filter(s => s.mode === 'test');
        
        // Get recent test scores from Score model
        const recentTestScores = await Score.find({ 
            user: req.user._id, 
            mode: 'test' 
        })
            .sort({ createdAt: -1 })
            .limit(20);
        
        res.json({
            success: true,
            testScores: testScores,
            recentTestScores: recentTestScores,
            stats: {
                testsTaken: user.testsTaken || 0,
                averageScore: user.averageScore || 0
            }
        });
        
    } catch (error) {
        console.error('Test history error:', error);
        res.status(500).json({ error: error.message });
    }
});

// ==================== GET PERFORMANCE ANALYTICS ====================
router.get('/analytics', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('scores testsTaken averageScore currentStreak');
        
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        const testScores = (user.scores || []).filter(s => s.mode === 'test');
        
        // Calculate performance over time
        const performanceByDate = {};
        testScores.forEach(s => {
            const date = new Date(s.date).toLocaleDateString();
            if (!performanceByDate[date]) {
                performanceByDate[date] = { total: 0, count: 0 };
            }
            performanceByDate[date].total += s.percentage || 0;
            performanceByDate[date].count += 1;
        });
        
        const performanceTrend = Object.entries(performanceByDate).map(([date, data]) => ({
            date,
            average: Math.round(data.total / data.count)
        }));
        
        // Course-wise performance
        const coursePerformance = {};
        testScores.forEach(s => {
            const code = s.courseCode || 'Unknown';
            if (!coursePerformance[code]) {
                coursePerformance[code] = { total: 0, count: 0, best: 0 };
            }
            coursePerformance[code].total += s.percentage || 0;
            coursePerformance[code].count += 1;
            coursePerformance[code].best = Math.max(coursePerformance[code].best, s.percentage || 0);
        });
        
        const courseAnalytics = Object.entries(coursePerformance).map(([code, data]) => ({
            courseCode: code,
            average: Math.round(data.total / data.count),
            attempts: data.count,
            bestScore: data.best
        }));
        
        res.json({
            success: true,
            analytics: {
                totalTests: user.testsTaken || 0,
                averageScore: user.averageScore || 0,
                currentStreak: user.currentStreak || 0,
                performanceTrend: performanceTrend.slice(-14), // Last 14 days
                courseAnalytics: courseAnalytics
            }
        });
        
    } catch (error) {
        console.error('Test analytics error:', error);
        res.status(500).json({ error: 'Failed to fetch analytics' });
    }
});

module.exports = router;
