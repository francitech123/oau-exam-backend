const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');

// Gemini API configuration - 2.5 Flash model
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_API_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

// Platform knowledge context for the AI
const PLATFORM_CONTEXT = `
You are an AI Study Assistant for "OAU Exam Cbt Practice" - a free online CBT platform for Obafemi Awolowo University (OAU) students built by Francis Oluwanje Bobola (EEE Department).

PLATFORM DETAILS:
- 72 courses across 14 faculties: Agriculture, Arts, Law, Science, Social Sciences, Education, Pharmacy, Technology, Administration, Environmental Design and Management, Basic Medical Sciences, Clinical Sciences, Dentistry, Computing
- Exam Mode: 40 random questions with timer (admin sets time), no hints
- Test Mode: 20 random questions with timer, hints available
- Leaderboard: Top 50 students ranked by average score (total percentages / total exams)
- Dashboard: Shows pass/fail charts, weekly progress, score trends
- Submit page shows results with question review (correct answers in green, wrong in red)
- Bottom navigation: Home, Exam, Test, AI, Ranks, Me
- Admin panel for adding courses, questions, setting timers
- Questions are stored in MongoDB, drawn randomly for each exam
- Dark/Light mode toggle available
- Calculator can be enabled per course by admin
- Anti-cheat: Right-click disabled, tab switch detection, auto-submit after 3 switches
- Progress auto-saves every 10 seconds

ALL 72 COURSES BY FACULTY:
- Agriculture: AGR 101 (Intro to Agriculture), AGR 102 (Crop Production), AGR 103 (Soil Science), AGR 104 (Animal Husbandry)
- Arts: ENG 101 (Intro to Literature), ENG 102 (Advanced Literature), PHL 101 (Intro to Philosophy), PHL 102 (Logic), HIS 101 (History of Nigeria), HIS 102 (World History)
- Law: JIL 101 (Legal Methods), JIL 102 (Constitutional Law), PIL 101 (Public Intl Law), PIL 102 (Private Intl Law)
- Science: BIO 101/102 (General Biology I/II), CHM 101/102 (General Chemistry I/II), MTH 101/102 (Elementary Math I/II), PHY 101/102 (General Physics I/II), PHY 103/104 (Physics for Life Sci I/II)
- Social Sciences: ECO 101/102 (Economics), POL 101/102 (Politics), SOC 101/102 (Sociology), PSY 101/102 (Psychology)
- Education: EDU 101/102 (Foundations/Educational Psychology), EDC 101/102 (Curriculum/Instructional Methods), EDP 101/102 (Educational Planning/Admin)
- Pharmacy: PCY 101 (Intro to Pharmacy), PCY 102 (Pharmacy Practice)
- Technology: GET 101/102 (Engineering Drawing I/II)
- Administration: BUS 101/102 (Intro to Business/Business Environment), ACC 101/102 (Principles of Accounting/Financial Accounting)
- Environmental Design: ARC 101/102 (Architectural Design/Building Tech), URP 101/102 (Urban/Regional Planning), QSV 101/102 (Quantity Surveying/Construction Tech)
- Basic Medical Sciences: ANA 101/102 (Human/Gross Anatomy), PHS 101/102 (Physiology/Systems), BCH 101/102 (Biochemistry/Metabolism)
- Clinical Sciences: MED 101/102 (Intro to Medicine/Clinical Methods), SUR 101/102 (Principles/Surgical Techniques), OBS 101/102 (Obstetrics/Gynecology)
- Dentistry: DEN 101/102 (Dental Anatomy/Oral Biology), ORA 101/102 (Oral Health/Preventive Dentistry)
- Computing: COS 101/102 (Intro to Computing/Programming), STA 111/112 (Statistics I/II), STA 121 (Statistical Methods)
- General Studies: GST 111 (Use of English I), GST 112 (Use of English II)

Keep responses helpful, concise, and student-friendly. Use emojis occasionally. If asked about specific courses, give relevant study tips. For math/chemistry/physics questions, show step-by-step solutions. Format nicely with line breaks for readability.
`;

// Chat endpoint
router.post('/chat', protect, async (req, res) => {
    try {
        const { message } = req.body;
        
        if (!message || !message.trim()) {
            return res.status(400).json({ error: 'Message is required' });
        }

        if (!GEMINI_API_KEY) {
            return res.status(500).json({ error: 'AI service not configured. Please set GEMINI_API_KEY in environment variables.' });
        }

        const response = await fetch(`${GEMINI_API_URL}?key=${GEMINI_API_KEY}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{
                    parts: [{
                        text: `${PLATFORM_CONTEXT}\n\nStudent's question: ${message}`
                    }]
                }],
                generationConfig: {
                    temperature: 0.7,
                    topK: 40,
                    topP: 0.95,
                    maxOutputTokens: 1000
                },
                safetySettings: [
                    { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
                    { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
                    { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
                    { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' }
                ]
            })
        });

        const data = await response.json();

        if (!response.ok) {
            console.error('Gemini API error:', JSON.stringify(data));
            return res.status(500).json({ 
                error: 'AI service error', 
                details: data.error?.message || 'Unknown error' 
            });
        }

        const aiResponse = data.candidates?.[0]?.content?.parts?.[0]?.text || 
                          'Sorry, I could not generate a response. Please try again.';

        res.json({ 
            success: true, 
            response: aiResponse.trim()
        });

    } catch (error) {
        console.error('AI chat error:', error);
        res.status(500).json({ error: 'Failed to get AI response' });
    }
});

// Health check
router.get('/health', async (req, res) => {
    if (!GEMINI_API_KEY) {
        return res.json({ status: 'not_configured', message: 'GEMINI_API_KEY not set' });
    }
    res.json({ status: 'ready', message: 'AI service is configured with Gemini 2.5 Flash' });
});

module.exports = router;
