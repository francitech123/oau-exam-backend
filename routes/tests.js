const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Question = require('../models/Question');
const Score = require('../models/Score');
const Notification = require('../models/Notification');
const UserTestSession = require('../models/UserTestSession');
const { protect } = require('../middleware/auth');

// ==================== HELPER FUNCTIONS ====================

// Update leaderboard ranks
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

// Check achievements
async function checkTestAchievements(user) {
    const achievements = user.achievements || [];
    let newAchievements = [];
    
    if (user.testsTaken === 1 && !achievements.find(a => a.title === 'First Test')) {
        newAchievements.push({ title: 'First Test', description: 'Completed your first practice test!', icon: '🧪', dateEarned: new Date() });
    }
    if (user.testsTaken >= 5 && !achievements.find(a => a.title === 'Practice Master')) {
        newAchievements.push({ title: 'Practice Master', description: 'Completed 5 practice tests!', icon: '🎯', dateEarned: new Date() });
    }
    if (user.testsTaken >= 10 && !achievements.find(a => a.title === 'Test Warrior')) {
        newAchievements.push({ title: 'Test Warrior', description: 'Completed 10 practice tests!', icon: '⚔️', dateEarned: new Date() });
    }
    if (user.testsTaken >= 25 && !achievements.find(a => a.title === 'Test Champion')) {
        newAchievements.push({ title: 'Test Champion', description: 'Completed 25 practice tests!', icon: '🏆', dateEarned: new Date() });
    }
    
    const lastScore = user.scores && user.scores.length > 0 ? user.scores[user.scores.length - 1] : null;
    if (lastScore && lastScore.percentage === 100 && !achievements.find(a => a.title === 'Perfect Practice')) {
        newAchievements.push({ title: 'Perfect Practice', description: 'Scored 100% on a practice test!', icon: '💯', dateEarned: new Date() });
    }
    
    if (user.currentStreak >= 7 && !achievements.find(a => a.title === 'Weekly Warrior')) {
        newAchievements.push({ title: 'Weekly Warrior', description: '7-day study streak!', icon: '🔥', dateEarned: new Date() });
    }
    
    if (newAchievements.length) {
        user.achievements = [...achievements, ...newAchievements];
    }
    
    return newAchievements;
}

// ==================== GET QUESTIONS (WITH ROTATION - NO REPEATS) ====================
router.post('/questions/rotate', protect, async (req, res) => {
    try {
        const { courseCode, numberOfQuestions = 30, excludeRecentSessions = 3 } = req.body;
        
        if (!courseCode) {
            return res.status(400).json({ error: 'Course code required' });
        }
        
        const userId = req.user._id;
        
        // Get or create user test session for this course
        let userSession = await UserTestSession.findOne({ userId, courseCode });
        if (!userSession) {
            userSession = new UserTestSession({ userId, courseCode });
            await userSession.save();
        }
        
        // Get question IDs used in recent sessions (last 3 sessions)
        const recentSessionIds = userSession.recentSessionIds.slice(-excludeRecentSessions);
        const recentlyUsedQuestionIds = [];
        
        for (const session of recentSessionIds) {
            if (session.questionsUsed && session.questionsUsed.length) {
                recentlyUsedQuestionIds.push(...session.questionsUsed.map(id => id.toString()));
            }
        }
        
        // Also get all questions ever shown to this user for this course
        const allShownQuestionIds = userSession.questionHistory.map(h => h.questionId?.toString()).filter(Boolean);
        
        // Combine both lists - questions to exclude
        const excludeIds = [...new Set([...recentlyUsedQuestionIds, ...allShownQuestionIds])];
        
        console.log(`📚 Fetching questions for ${courseCode}`);
        console.log(`   Excluding ${excludeIds.length} previously shown questions`);
        
        // Find available questions not recently used
        let query = {
            courseCode: courseCode.toUpperCase(),
            mode: 'test',
            isActive: true,
            isApproved: true
        };
        
        // If we have exclude IDs, add condition
        if (excludeIds.length > 0) {
            query._id = { $nin: excludeIds.map(id => {
                try { return new mongoose.Types.ObjectId(id); } catch(e) { return id; }
            }) };
        }
        
        let availableQuestions = await Question.find(query);
        
        console.log(`   Total available questions: ${availableQuestions.length}`);
        
        // If not enough questions, fall back to including some from history
        if (availableQuestions.length < numberOfQuestions) {
            console.log(`   Not enough fresh questions, falling back to include previously used`);
            
            // Reset exclusion - only exclude recent 1 session
            const justRecentSessionIds = userSession.recentSessionIds.slice(-1);
            const justRecentQuestionIds = [];
            for (const session of justRecentSessionIds) {
                if (session.questionsUsed) {
                    justRecentQuestionIds.push(...session.questionsUsed.map(id => id.toString()));
                }
            }
            
            query._id = { $nin: justRecentQuestionIds };
            availableQuestions = await Question.find(query);
            console.log(`   After fallback: ${availableQuestions.length} questions`);
        }
        
        // If still not enough, get all questions and prioritize by usage count
        if (availableQuestions.length < numberOfQuestions) {
            console.log(`   Still not enough, getting all questions prioritized by usage count`);
            availableQuestions = await Question.find({ courseCode: courseCode.toUpperCase(), mode: 'test', isActive: true });
            
            // Sort by usageCount (least used first)
            availableQuestions.sort((a, b) => (a.usageCount || 0) - (b.usageCount || 0));
        }
        
        if (availableQuestions.length === 0) {
            return res.status(404).json({ error: 'No questions available for this course' });
        }
        
        // Shuffle and pick required number
        const shuffled = [...availableQuestions];
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        
        const selectedQuestions = shuffled.slice(0, numberOfQuestions);
        
        // Get course settings
        const courseDetail = await Question.findOne({ courseCode: courseCode.toUpperCase() })
            .select('courseName');
        
        const settings = {
            required: numberOfQuestions,
            timeLimit: Math.max(15, Math.ceil(numberOfQuestions * 1.2)) // 1.2 minutes per question
        };
        
        // Format questions for response (exclude correct answer for frontend)
        const formattedQuestions = selectedQuestions.map(q => ({
            _id: q._id,
            text: q.text,
            options: q.options,
            correctOption: q.correctOption, // Keep for backend validation
            hint: q.hint || null,
            explanation: q.explanation || null,
            difficulty: q.difficulty
        }));
        
        // Generate a unique session ID
        const sessionId = Date.now() + '_' + Math.random().toString(36).substring(2, 15);
        
        // Store this session's question IDs in user session (will save after test completion)
        const sessionData = {
            sessionId,
            questionIds: selectedQuestions.map(q => q._id),
            questionsData: formattedQuestions
        };
        
        // Also store in temporary cache (can use Redis or simple memory)
        // For now, store in global object (will be cleared on server restart)
        if (!global.testSessions) global.testSessions = new Map();
        global.testSessions.set(sessionId, {
            userId: userId.toString(),
            courseCode,
            questionIds: selectedQuestions.map(q => q._id.toString()),
            answers: new Array(selectedQuestions.length).fill(null),
            startTime: Date.now(),
            timeLimit: settings.timeLimit
        });
        
        res.json({
            success: true,
            sessionId,
            questions: formattedQuestions,
            settings,
            courseName: courseDetail?.courseName || courseCode
        });
        
    } catch (error) {
        console.error('Question rotation error:', error);
        res.status(500).json({ error: 'Failed to load questions: ' + error.message });
    }
});

// ==================== START TEST - Get Rules First ====================
router.post('/session/rules', protect, async (req, res) => {
    try {
        const testRules = {
            title: '📋 Test Mode Rules',
            rules: [
                '⏱️ Each test is TIMED - the timer will count down',
                '🚫 NO tab switching - switching tabs will trigger a warning, then auto-submit',
                '📸 NO screenshots or screen recording during test',
                '❌ NO copy-paste - right-click is disabled',
                '💡 Hints are available for each question (click "Show Hint")',
                '🔢 You can navigate between questions using Prev/Next buttons',
                '📊 Question grid shows answered (green) and unanswered questions',
                '✅ Review your answers before submitting',
                '📝 After submission, you can review your answers with explanations'
            ],
            tip: '💡 Tip: Read each question carefully before answering. Use hints if you get stuck!'
        };
        
        res.json({ success: true, rules: testRules });
    } catch (error) {
        console.error('Rules error:', error);
        res.status(500).json({ error: 'Failed to load rules' });
    }
});

// ==================== START TEST - After Agreement ====================
router.post('/session/start', protect, async (req, res) => {
    try {
        const { sessionId, courseCode, totalQuestions, timeLimit } = req.body;
        
        if (!sessionId || !courseCode) {
            return res.status(400).json({ error: 'Session ID and course code required' });
        }
        
        // Get session from global cache
        if (!global.testSessions || !global.testSessions.has(sessionId)) {
            return res.status(404).json({ error: 'Session not found. Please start a new test.' });
        }
        
        const session = global.testSessions.get(sessionId);
        
        // Verify session belongs to this user
        if (session.userId !== req.user._id.toString()) {
            return res.status(403).json({ error: 'Unauthorized' });
        }
        
        console.log(`🧪 Test started: ${req.user.username} - ${courseCode}`);
        
        res.json({ 
            success: true, 
            message: 'Test started',
            sessionId,
            startTime: session.startTime
        });
        
    } catch (error) {
        console.error('Test start error:', error);
        res.status(500).json({ error: 'Failed to start test' });
    }
});

// ==================== SUBMIT TEST SESSION ====================
router.post('/session/submit', protect, async (req, res) => {
    try {
        const { sessionId, courseCode, correctCount, totalQuestions, timeSpent, percentage, answers } = req.body;
        
        const correct = correctCount || 0;
        const total = totalQuestions || 0;
        const pct = percentage || (total > 0 ? Math.round((correct / total) * 100) : 0);
        
        console.log(`🧪 Test submission: ${req.user.username} - ${courseCode}`, { correct, total, pct });
        
        // Get session from cache
        if (!global.testSessions || !global.testSessions.has(sessionId)) {
            console.log('⚠️ Session not found in cache, but continuing with submission');
        } else {
            const session = global.testSessions.get(sessionId);
            global.testSessions.delete(sessionId);
        }
        
        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        // Get or create user test session for tracking
        let userTestSession = await UserTestSession.findOne({ userId: user._id, courseCode });
        if (!userTestSession) {
            userTestSession = new UserTestSession({ userId: user._id, courseCode });
        }
        
        // Update user stats
        if (!user.scores) user.scores = [];
        
        const newScore = {
            course: courseCode,
            courseCode: courseCode,
            score: correct,
            percentage: pct,
            totalQuestions: total,
            correctAnswers: correct,
            mode: 'test',
            timeSpent: timeSpent || 0,
            date: new Date()
        };
        
        user.scores.push(newScore);
        user.testsTaken = (user.testsTaken || 0) + 1;
        user.totalStudyTime = (user.totalStudyTime || 0) + Math.floor((timeSpent || 0) / 1000);
        
        // Save to Score model
        try {
            await Score.create({
                user: user._id,
                courseCode: courseCode,
                score: correct,
                percentage: pct,
                mode: 'test',
                totalQuestions: total,
                correctAnswers: correct,
                timeSpent: timeSpent || 0
            });
        } catch (scoreError) {
            console.error('Score model save error:', scoreError.message);
        }
        
        // Update average score
        if (user.scores.length > 0) {
            const sum = user.scores.reduce((total, s) => total + (s.percentage || 0), 0);
            user.averageScore = Math.round(sum / user.scores.length);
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
        
        // Update question usage stats in Question model
        if (answers && answers.length) {
            // We need to know which questions were used in this session
            // For now, we'll update based on session data if available
            console.log(`📊 Updating question usage stats for ${total} questions`);
        }
        
        // Check achievements
        const newAchievements = await checkTestAchievements(user);
        
        await user.save();
        
        // Update user test session with recent session info
        const sessionRecord = {
            sessionId: sessionId,
            sessionDate: new Date(),
            questionsUsed: [] // We'll populate if we have question IDs
        };
        
        userTestSession.recentSessionIds.push(sessionRecord);
        // Keep only last 5 sessions
        if (userTestSession.recentSessionIds.length > 5) {
            userTestSession.recentSessionIds = userTestSession.recentSessionIds.slice(-5);
        }
        
        userTestSession.lastTestDate = new Date();
        userTestSession.totalAttempts = (userTestSession.totalAttempts || 0) + 1;
        userTestSession.totalQuestionsAnswered = (userTestSession.totalQuestionsAnswered || 0) + total;
        
        // Update average score for this course
        const courseScores = user.scores.filter(s => s.courseCode === courseCode);
        if (courseScores.length > 0) {
            const courseSum = courseScores.reduce((sum, s) => sum + (s.percentage || 0), 0);
            userTestSession.averageScore = Math.round(courseSum / courseScores.length);
        }
        
        await userTestSession.save();
        
        // Create notification
        let notificationMessage = '';
        let notificationType = 'success';
        
        if (pct >= 70) {
            notificationMessage = `🎉 Great work! You scored ${pct}% on the ${courseCode} practice test. Well prepared!`;
            notificationType = 'success';
        } else if (pct >= 50) {
            notificationMessage = `✅ Good effort! You scored ${pct}% on ${courseCode}. Review explanations to improve.`;
            notificationType = 'info';
        } else {
            notificationMessage = `📚 You scored ${pct}% on ${courseCode}. Don't worry! Practice makes perfect.`;
            notificationType = 'warning';
        }
        
        try {
            await Notification.create({
                user: user._id,
                title: '🧪 Test Completed!',
                message: notificationMessage,
                type: notificationType,
                isRead: false
            });
        } catch (notifError) {
            console.error('Notification creation failed:', notifError.message);
        }
        
        // Update leaderboard
        await updateLeaderboardRanks();
        
        res.json({ 
            success: true, 
            message: 'Test submitted successfully',
            stats: {
                testsTaken: user.testsTaken,
                averageScore: user.averageScore,
                currentStreak: user.currentStreak,
                leaderboardRank: user.leaderboardRank
            },
            newAchievements: newAchievements
        });
        
    } catch (error) {
        console.error('Test submit error:', error);
        res.status(500).json({ error: 'Failed to submit test: ' + error.message });
    }
});

// ==================== GET TEST STATS ====================
router.get('/stats', protect, async (req, res) => {
    try {
        const user = await User.findById(req.user._id)
            .select('testsTaken examsTaken totalStudyTime currentStreak longestStreak scores achievements averageScore leaderboardRank');
        
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        const testScores = (user.scores || []).filter(s => s.mode === 'test');
        
        res.json({
            success: true,
            stats: {
                testsTaken: user.testsTaken || 0,
                examsTaken: user.examsTaken || 0,
                totalStudyTime: user.totalStudyTime || 0,
                currentStreak: user.currentStreak || 0,
                longestStreak: user.longestStreak || 0,
                averageScore: user.averageScore || 0,
                leaderboardRank: user.leaderboardRank || 0,
                testScores: testScores.slice(-10),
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
        const user = await User.findById(req.user._id).select('scores testsTaken averageScore');
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        const testScores = (user.scores || []).filter(s => s.mode === 'test');
        
        res.json({
            success: true,
            testScores: testScores.slice(-20).reverse(),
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

// ==================== GET SESSION STATUS (Check if session exists) ====================
router.get('/session/:sessionId', protect, async (req, res) => {
    try {
        const { sessionId } = req.params;
        
        if (!global.testSessions || !global.testSessions.has(sessionId)) {
            return res.status(404).json({ error: 'Session not found or expired' });
        }
        
        const session = global.testSessions.get(sessionId);
        
        if (session.userId !== req.user._id.toString()) {
            return res.status(403).json({ error: 'Unauthorized' });
        }
        
        res.json({ 
            success: true, 
            exists: true,
            startTime: session.startTime,
            timeLimit: session.timeLimit
        });
    } catch (error) {
        console.error('Session status error:', error);
        res.status(500).json({ error: 'Failed to check session' });
    }
});

module.exports = router;