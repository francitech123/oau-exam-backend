router.post('/session/submit', protect, async (req, res) => {
    try {
        const { courseCode, answers, timeSpent } = req.body;
        
        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        
        const timeSpentSec = Math.floor((timeSpent || 0) / 1000);
        
        let correctCount = 0;
        let totalQuestions = 0;
        
        if (answers && Object.keys(answers).length > 0) {
            totalQuestions = Object.keys(answers).length;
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
        
        const today = new Date().toDateString();
        const lastStr = user.lastActive ? new Date(user.lastActive).toDateString() : null;
        if (lastStr !== today) {
            const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
            if (lastStr === yesterday.toDateString()) {
                user.currentStreak = (user.currentStreak || 0) + 1;
                if (user.currentStreak > (user.longestStreak || 0)) user.longestStreak = user.currentStreak;
            } else {
                user.currentStreak = 1;
            }
            user.lastActive = new Date();
        }
        
        await user.save();
        
        await Notification.create({
            user: user._id,
            title: '📝 Exam Completed!',
            message: 'You scored ' + exactScore + '% in ' + (courseCode || 'exam') + '. ' + correctCount + '/' + totalQuestions + ' correct.',
            type: exactScore >= 70 ? 'success' : exactScore >= 50 ? 'info' : 'warning'
        });
        
        res.json({
            success: true,
            score: exactScore,
            correctCount: correctCount,
            totalQuestions: totalQuestions
        });
        
    } catch (error) {
        console.error('Submit error:', error);
        res.status(500).json({ error: 'Failed to submit exam' });
    }
});
