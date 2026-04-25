router.post('/session/submit', protect, async (req, res) => {
    try {
        const { courseCode, answers, timeSpent } = req.body;
        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        const timeSpentSec = Math.floor((timeSpent || 0) / 1000);
        
        // Calculate score
        let correctCount = 0;
        let totalQuestions = Object.keys(answers || {}).length || 0;
        
        if (totalQuestions > 0) {
            try {
                const questions = await Question.find({ courseCode, mode: 'exam' }).limit(totalQuestions);
                if (questions.length > 0) {
                    questions.forEach((q, i) => {
                        if (answers[i] !== undefined && answers[i] !== null && answers[i] === q.correctOption) {
                            correctCount++;
                        }
                    });
                    totalQuestions = questions.length;
                }
            } catch(e) {}
        }
        
        const exactScore = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
        
        // UPDATE USER - MAKE SURE percentage IS SAVED
        user.examsTaken = (user.examsTaken || 0) + 1;
        user.totalStudyTime = (user.totalStudyTime || 0) + timeSpentSec;
        
        if (!user.scores) user.scores = [];
        user.scores.push({
            course: courseCode || 'Unknown',
            score: correctCount,
            totalQuestions: totalQuestions,
            percentage: exactScore,  // ← THIS MUST BE SAVED
            mode: 'exam',
            date: new Date()
        });
        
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
        
        // Verify it was saved
        console.log('Score saved:', {
            user: user.username,
            course: courseCode,
            percentage: exactScore,
            totalScores: user.scores.length
        });
        
        // Notification
        await Notification.create({
            user: user._id,
            title: '📝 Exam Completed!',
            message: `You scored ${exactScore}% in ${courseCode || 'exam'}. ${correctCount}/${totalQuestions} correct.`,
            type: exactScore >= 70 ? 'success' : 'info'
        });
        
        res.json({ success: true, score: exactScore, correctCount, totalQuestions });
        
    } catch (error) {
        console.error('Submit error:', error);
        res.status(500).json({ error: 'Failed to submit exam' });
    }
});
