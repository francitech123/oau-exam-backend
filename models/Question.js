// Get random questions for exam/test (includes 'both' mode questions)
router.get('/random-questions/:courseCode/:mode', async (req, res) => {
    try {
        const { courseCode, mode } = req.params;
        const course = await Course.findOne({ code: courseCode.toUpperCase() });
        if (!course) return res.status(404).json({ error: 'Course not found' });
        const limit = mode === 'test' ? course.testSettings.numberOfQuestions : course.examSettings.numberOfQuestions;
        
        // Fetch questions that match the requested mode OR are 'both'
        const allQuestions = await Question.find({ 
            courseCode: courseCode.toUpperCase(), 
            mode: { $in: [mode, 'both'] },  // ← KEY CHANGE
            isActive: true 
        }).select('-createdBy -__v');
        
        if (allQuestions.length < limit) {
            return res.status(400).json({ 
                error: `Not enough questions. Available: ${allQuestions.length}, Required: ${limit}`,
                available: allQuestions.length, 
                required: limit 
            });
        }
        const shuffled = [...allQuestions];
        for (let i = shuffled.length - 1; i > 0; i--) { 
            const j = Math.floor(Math.random() * (i + 1)); 
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; 
        }
        const selected = shuffled.slice(0, limit);
        res.json({
            success: true, 
            questions: selected,
            courseSettings: { 
                mode, 
                required: limit, 
                timeLimit: mode === 'test' ? course.testSettings.timeLimit : course.examSettings.timeLimit,
                totalAvailable: allQuestions.length, 
                allowCalculator: course.allowCalculator || false 
            }
        });
    } catch (error) { 
        res.status(500).json({ error: error.message }); 
    }
});
