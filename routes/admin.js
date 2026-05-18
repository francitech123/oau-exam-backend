// ==================== DUPLICATE CHECK & JSON VALIDATION ====================

// Check for duplicate questions
router.post('/questions/check-duplicates', async (req, res) => {
    try {
        const { questions } = req.body;
        if (!Array.isArray(questions)) return res.status(400).json({ error: 'Must be array' });
        
        const duplicates = [];
        for (const q of questions) {
            const existing = await Question.findOne({
                courseCode: q.courseCode?.toUpperCase(),
                text: { $regex: new RegExp(q.text?.substring(0, 30), 'i') },
                isActive: true
            });
            if (existing) duplicates.push({ question: q.text?.substring(0, 50), existingId: existing._id });
        }
        
        res.json({ 
            success: true, 
            hasDuplicates: duplicates.length > 0,
            duplicates,
            message: duplicates.length > 0 ? `Found ${duplicates.length} potential duplicates` : 'No duplicates found'
        });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// Validate JSON question format
router.post('/questions/validate-json', async (req, res) => {
    try {
        const { questions } = req.body;
        if (!Array.isArray(questions)) return res.status(400).json({ error: 'Must be JSON array' });
        
        const errors = [];
        questions.forEach((q, i) => {
            if (!q.courseCode) errors.push(`Item ${i}: Missing courseCode`);
            if (!q.text) errors.push(`Item ${i}: Missing text`);
            if (!Array.isArray(q.options) || q.options.length !== 4) errors.push(`Item ${i}: Must have exactly 4 options`);
            if (q.correctOption === undefined || q.correctOption < 0 || q.correctOption > 3) errors.push(`Item ${i}: correctOption must be 0-3`);
        });
        
        res.json({
            success: errors.length === 0,
            valid: errors.length === 0,
            errors,
            message: errors.length === 0 ? '✅ All questions valid' : `❌ ${errors.length} errors found`
        });
    } catch (error) { res.status(500).json({ error: 'Invalid JSON format' }); }
});

// ==================== USER SEARCH ====================

// Search users with performance data
router.get('/users/search', async (req, res) => {
    try {
        const { q } = req.query;
        if (!q) return res.json({ success: true, users: [] });
        
        const regex = new RegExp(q, 'i');
        const users = await User.find({
            $or: [
                { fullName: regex }, { username: regex }, { email: regex },
                { faculty: regex }, { department: regex }
            ]
        })
        .select('fullName username email faculty department level profilePicture examsTaken currentStreak totalStudyTime lastLogin')
        .limit(20);
        
        res.json({ success: true, users });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// Get user performance details
router.get('/users/:id/performance', async (req, res) => {
    try {
        const user = await User.findById(req.params.id)
            .select('fullName username email faculty department level profilePicture examsTaken testsTaken currentStreak totalStudyTime leaderboardRank referralCount lastLogin ipAddress');
        
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        // Get recent exam scores
        const Score = require('../models/Score');
        const recentScores = await Score.find({ user: req.params.id })
            .sort({ createdAt: -1 })
            .limit(10)
            .select('courseCode score percentage mode createdAt');
        
        res.json({ success: true, user, recentScores });
    } catch (error) { res.status(500).json({ error: error.message }); }
});

// ==================== ADMIN CONTRIBUTION TRACKING ====================

// Track admin contributions (called internally)
async function trackContribution(adminId, type) {
    try {
        const Admin = require('../models/Admin');
        await Admin.findByIdAndUpdate(adminId, {
            $inc: { totalContributions: 1 },
            $set: { performanceRate: await calculatePerformance(adminId) }
        });
    } catch (e) { console.log('Track error:', e.message); }
}

async function calculatePerformance(adminId) {
    const Admin = require('../models/Admin');
    const admin = await Admin.findById(adminId);
    if (!admin) return 0;
    const Question = require('../models/Question');
    const CourseMaterial = require('../models/CourseMaterial');
    const [qCount, mCount] = await Promise.all([
        Question.countDocuments({ createdBy: adminId }),
        CourseMaterial.countDocuments({ uploadedBy: adminId })
    ]);
    return Math.min(100, (qCount * 2 + mCount * 5));
}

// Override question creation to track admin
const originalCreateQuestion = router.stack.find(r => r.route?.path === '/questions/test' && r.route?.methods?.post);
if (originalCreateQuestion) {
    // Admin tracking is handled in the existing routes via req.user._id
}
