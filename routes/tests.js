const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Question = require('../models/Question');
const Score = require('../models/Score');
const Notification = require('../models/Notification');
const UserTestSession = require('../models/UserTestSession');
const { protect } = require('../middleware/auth');

// ==================== HELPER FUNCTIONS ====================

// Calculate text similarity between two strings (Levenshtein-based)
function getTextSimilarity(text1, text2) {
    if (!text1 || !text2) return 0;
    
    const s1 = text1.toLowerCase().replace(/[^a-zA-Z0-9\s]/g, '').trim();
    const s2 = text2.toLowerCase().replace(/[^a-zA-Z0-9\s]/g, '').trim();
    
    if (s1 === s2) return 100;
    if (s1.length === 0 || s2.length === 0) return 0;
    
    // Calculate word overlap percentage
    const words1 = s1.split(/\s+/);
    const words2 = s2.split(/\s+/);
    
    const commonWords = words1.filter(word => words2.includes(word));
    const similarity = (commonWords.length / Math.max(words1.length, words2.length)) * 100;
    
    return similarity;
}

// Get questions that are similar to a given question (70%+ match)
function findSimilarQuestions(questionText, allQuestions, threshold = 70) {
    const similar = [];
    const normalizedText = questionText.toLowerCase().replace(/[^a-zA-Z0-9\s]/g, '').trim();
    const words = normalizedText.split(/\s+/);
    
    for (const q of allQuestions) {
        if (!q.text) continue;
        const qText = q.text.toLowerCase().replace(/[^a-zA-Z0-9\s]/g, '').trim();
        const qWords = qText.split(/\s+/);
        
        // Quick pre-filter: if word count difference is too large, skip
        if (Math.abs(words.length - qWords.length) > Math.max(words.length, qWords.length) * 0.4) continue;
        
        const commonWords = words.filter(w => qWords.includes(w));
        const similarity = (commonWords.length / Math.max(words.length, qWords.length)) * 100;
        
        if (similarity >= threshold) {
            similar.push(q._id.toString());
        }
    }
    
    return similar;
}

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

// ==================== GET QUESTIONS (DEEP ROTATION - NO REPEATS + NO SIMILAR) ====================
router.post('/questions/rotate', protect, async (req, res) => {
    try {
        const { courseCode, numberOfQuestions = 30, excludeRecentSessions = 3, similarityThreshold = 70 } = req.body;
        
        if (!courseCode) {
            return res.status(400).json({ error: 'Course code required' });
        }
        
        const userId = req.user._id;
        
        console.log(`📚 Deep rotation for ${courseCode}, user: ${req.user.username}`);
        
        // Get or create user test session for this course
        let userSession = await UserTestSession.findOne({ userId, courseCode });
        if (!userSession) {
            userSession = new UserTestSession({ userId, courseCode });
            await userSession.save();
            console.log(`✅ New session created for ${courseCode}`);
        }
        
        // Get ALL questions for this course (including previously used ones for similarity check)
        const allQuestions = await Question.find({
            courseCode: courseCode.toUpperCase(),
            mode: 'test',
            isActive: true,
            isApproved: true
        });
        
        console.log(`📊 Total questions in bank: ${allQuestions.length}`);
        
        if (allQuestions.length === 0) {
            return res.status(404).json({ error: 'No questions available for this course' });
        }
        
        // STEP 1: Get questions used in recent sessions (exact IDs)
        const recentSessionIds = userSession.recentSessionIds.slice(-excludeRecentSessions);
        const recentlyUsedQuestionIds = new Set();
        
        for (const session of recentSessionIds) {
            if (session.questionsUsed && session.questionsUsed.length) {
                for (const id of session.questionsUsed) {
                    recentlyUsedQuestionIds.add(id.toString());
                }
            }
        }
        
        // STEP 2: Get ALL questions ever shown to this user (for similarity check)
        const allShownQuestionIds = new Set();
        const allShownQuestionTexts = [];
        
        // Get from questionHistory
        for (const history of userSession.questionHistory) {
            if (history.questionId) {
                const id = history.questionId.toString();
                allShownQuestionIds.add(id);
            }
        }
        
        // Get full text of all shown questions for similarity comparison
        const shownQuestions = allQuestions.filter(q => allShownQuestionIds.has(q._id.toString()));
        for (const q of shownQuestions) {
            allShownQuestionTexts.push({
                id: q._id.toString(),
                text: q.text
            });
        }
        
        console.log(`   📌 Recently used (exact): ${recentlyUsedQuestionIds.size} questions`);
        console.log(`   📌 All previously shown: ${allShownQuestionIds.size} questions`);
        
        // STEP 3: Filter questions - exclude exact matches AND similar matches
        const availableQuestions = [];
        const similarQuestionIds = new Set();
        
        for (const q of allQuestions) {
            const qId = q._id.toString();
            
            // Skip if exactly used recently
            if (recentlyUsedQuestionIds.has(qId)) {
                continue;
            }
            
            // Check similarity with previously shown questions
            let isSimilar = false;
            for (const shown of allShownQuestionTexts) {
                // Skip if it's the same question
                if (shown.id === qId) continue;
                
                const similarity = getTextSimilarity(q.text, shown.text);
                if (similarity >= similarityThreshold) {
                    isSimilar = true;
                    similarQuestionIds.add(qId);
                    break;
                }
            }
            
            if (!isSimilar) {
                availableQuestions.push(q);
            }
        }
        
        console.log(`   🚫 Similar questions excluded: ${similarQuestionIds.size}`);
        console.log(`   ✅ Available fresh questions: ${availableQuestions.length}`);
        
        // STEP 4: If not enough questions, gradually lower the threshold
        let selectedQuestions = [];
        let usedThreshold = similarityThreshold;
        
        if (availableQuestions.length < numberOfQuestions) {
            console.log(`   ⚠️ Not enough fresh questions. Lowering similarity threshold...`);
            
            // Try with lower thresholds
            const thresholds = [60, 50, 40, 30, 20, 10, 0];
            let fallbackQuestions = [];
            
            for (const threshold of thresholds) {
                const tempAvailable = [];
                for (const q of allQuestions) {
                    const qId = q._id.toString();
                    if (recentlyUsedQuestionIds.has(qId)) continue;
                    
                    let isSimilar = false;
                    for (const shown of allShownQuestionTexts) {
                        if (shown.id === qId) continue;
                        const similarity = getTextSimilarity(q.text, shown.text);
                        if (similarity >= threshold) {
                            isSimilar = true;
                            break;
                        }
                    }
                    
                    if (!isSimilar) {
                        tempAvailable.push(q);
                    }
                }
                
                console.log(`      Threshold ${threshold}%: ${tempAvailable.length} questions available`);
                
                if (tempAvailable.length >= numberOfQuestions) {
                    fallbackQuestions = tempAvailable;
                    usedThreshold = threshold;
                    break;
                } else if (tempAvailable.length > fallbackQuestions.length) {
                    fallbackQuestions = tempAvailable;
                    usedThreshold = threshold;
                }
            }
            
            // If still not enough, use all questions except exact recent ones
            if (fallbackQuestions.length < numberOfQuestions) {
                console.log(`   ⚠️ Still not enough. Using all questions (except exact recent ones)`);
                fallbackQuestions = allQuestions.filter(q => !recentlyUsedQuestionIds.has(q._id.toString()));
                usedThreshold = 0;
            }
            
            selectedQuestions = fallbackQuestions;
            console.log(`   ✅ Using ${selectedQuestions.length} questions with threshold ${usedThreshold}%`);
        } else {
            selectedQuestions = availableQuestions;
        }
        
        if (selectedQuestions.length < numberOfQuestions) {
            return res.status(404).json({ 
                error: `Not enough unique questions. Available: ${selectedQuestions.length}, Required: ${numberOfQuestions}`,
                available: selectedQuestions.length,
                required: numberOfQuestions
            });
        }
        
        // STEP 5: Shuffle and pick the required number
        const shuffled = [...selectedQuestions];
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        
        const pickedQuestions = shuffled.slice(0, numberOfQuestions);
        
        // STEP 6: Get course settings
        const courseDetail = await Question.findOne({ courseCode: courseCode.toUpperCase() })
            .select('courseName');
        
        const settings = {
            required: numberOfQuestions,
            timeLimit: 15 // Default fallback, will be overridden by frontend
        };
        
        // STEP 7: Format questions for response
        const formattedQuestions = pickedQuestions.map(q => ({
            _id: q._id,
            text: q.text,
            options: q.options,
            correctOption: q.correctOption,
            hint: q.hint || null,
            explanation: q.explanation || null,
            difficulty: q.difficulty
        }));
        
        // Generate a unique session ID
        const sessionId = Date.now() + '_' + Math.random().toString(36).substring(2, 15);
        
        // Store session data in global cache
        if (!global.testSessions) global.testSessions = new Map();
        global.testSessions.set(sessionId, {
            userId: userId.toString(),
            courseCode,
            questionIds: pickedQuestions.map(q => q._id.toString()),
            answers: new Array(numberOfQuestions).fill(null),
            startTime: Date.now(),
            timeLimit: settings.timeLimit
        });
        
        // Store question IDs in user session for future tracking (will be saved after completion)
        const sessionData = {
            sessionId,
            questionIds: pickedQuestions.map(q => q._id),
            questionsData: formattedQuestions
        };
        
        // Also update user session immediately so we can track even if test isn't completed
        // But we only add to history after completion to avoid blocking questions prematurely
        
        console.log(`✅ Session ${sessionId} created with ${pickedQuestions.length} unique questions`);
        console.log(`   Used similarity threshold: ${usedThreshold}%`);
        
        res.json({
            success: true,
            sessionId,
            questions: formattedQuestions,
            settings,
            courseName: courseDetail?.courseName || courseCode,
            stats: {
                totalInBank: allQuestions.length,
                excludedExact: recentlyUsedQuestionIds.size,
                excludedSimilar: similarQuestionIds.size,
                availableFresh: selectedQuestions.length,
                usedThreshold: usedThreshold
            }
        });
        
    } catch (error) {
        console.error('Deep rotation error:', error);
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
        
        // Get session from cache to get question IDs
        let questionIds = [];
        if (global.testSessions && global.testSessions.has(sessionId)) {
            const session = global.testSessions.get(sessionId);
            questionIds = session.questionIds || [];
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
        
        // Save question usage to user session history (for future rotation)
        // Only add if we have question IDs
        if (questionIds.length > 0) {
            // Add to question history
            for (const qId of questionIds) {
                const qIdStr = qId.toString();
                // Check if already in history
                const existing = userTestSession.questionHistory.find(h => 
                    h.questionId && h.questionId.toString() === qIdStr
                );
                if (!existing) {
                    userTestSession.questionHistory.push({
                        questionId: qId,
                        shownAt: new Date(),
                        sessionId: sessionId
                    });
                }
            }
            
            // Add to recent sessions
            const sessionRecord = {
                sessionId: sessionId,
                sessionDate: new Date(),
                questionsUsed: questionIds
            };
            
            userTestSession.recentSessionIds.push(sessionRecord);
            // Keep only last 5 sessions
            if (userTestSession.recentSessionIds.length > 5) {
                userTestSession.recentSessionIds = userTestSession.recentSessionIds.slice(-5);
            }
            
            console.log(`📊 Saved ${questionIds.length} questions to user history for ${courseCode}`);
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
        await user.save();
        
        // Check achievements
        const newAchievements = await checkTestAchievements(user);
        if (newAchievements.length > 0) {
            await user.save();
        }
        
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

// ==================== GET SESSION STATUS ====================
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