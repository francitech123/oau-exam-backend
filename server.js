const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const multer = require('multer');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// Gemini API configuration
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_API_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

// Platform knowledge context
const PLATFORM_CONTEXT = `
You are an AI Study Assistant for "OAU Exam Cbt Practice" - a free online CBT platform for Obafemi Awolowo University (OAU) students built by Francis Oluwanje Bobola (EEE Department).

PLATFORM DETAILS:
- 72 courses across 14 faculties: Agriculture, Arts, Law, Science, Social Sciences, Education, Pharmacy, Technology, Administration, Environmental Design and Management, Basic Medical Sciences, Clinical Sciences, Dentistry, Computing
- Exam Mode: Questions drawn randomly from bank, timer set by admin
- Test Mode: Practice with hints available
- Leaderboard: Top 50 students ranked by average score
- Dashboard: Shows pass/fail charts, weekly progress, score trends

IMPORTANT FORMATTING RULES:
- For mathematical expressions, use LaTeX notation wrapped in $$ for display math or $ for inline math
- Use \\begin{bmatrix} ... \\end{bmatrix} for matrices
- Use \\frac{}{} for fractions
- Use \\sqrt{} for square roots
- Use \\det for determinants
- Format all math answers with proper LaTeX so they render beautifully
- Keep responses helpful, concise, and student-friendly
- Use emojis occasionally
- Show step-by-step solutions for math/chemistry/physics questions
`;

// ==================== CHAT HISTORY STORAGE ====================
// In-memory storage (reset on server restart). For production, use MongoDB.
const chatHistory = {};

function getUserHistory(userId) {
    if (!chatHistory[userId]) {
        chatHistory[userId] = [];
    }
    return chatHistory[userId];
}

// ==================== CHAT ENDPOINT ====================
router.post('/chat', protect, async (req, res) => {
    try {
        const { message, conversationId } = req.body;
        
        if (!message || !message.trim()) {
            return res.status(400).json({ error: 'Message is required' });
        }

        if (!GEMINI_API_KEY) {
            return res.status(500).json({ error: 'AI service not configured' });
        }

        const userId = req.user._id.toString();
        const convId = conversationId || 'default';
        const history = getUserHistory(convId);

        // Add user message to history
        history.push({ role: 'user', content: message });

        // Build conversation context (last 20 messages)
        const recentHistory = history.slice(-20);
        let historyText = '';
        recentHistory.forEach(h => {
            historyText += `${h.role === 'user' ? 'Student' : 'Assistant'}: ${h.content}\n`;
        });

        const fullPrompt = `${PLATFORM_CONTEXT}\n\nConversation history:\n${historyText}\n\nStudent's latest question: ${message}\n\nProvide a helpful response. Use LaTeX for math formatting with $$ or $.`;

        const response = await fetch(`${GEMINI_API_URL}?key=${GEMINI_API_KEY}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{ parts: [{ text: fullPrompt }] }],
                generationConfig: { temperature: 0.7, topK: 40, topP: 0.95, maxOutputTokens: 2000 },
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
            return res.status(500).json({ error: 'AI service error', details: data.error?.message });
        }

        const aiResponse = data.candidates?.[0]?.content?.parts?.[0]?.text || 'Sorry, I could not generate a response.';

        // Add assistant response to history
        history.push({ role: 'assistant', content: aiResponse.trim() });

        res.json({ success: true, response: aiResponse.trim(), conversationId: convId });

    } catch (error) {
        console.error('AI chat error:', error);
        res.status(500).json({ error: 'Failed to get AI response' });
    }
});

// ==================== IMAGE UPLOAD FOR QUESTION ====================
router.post('/upload-image', protect, upload.single('image'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No image uploaded' });
        }

        if (!GEMINI_API_KEY) {
            return res.status(500).json({ error: 'AI service not configured' });
        }

        // Convert image to base64
        const base64Image = req.file.buffer.toString('base64');
        const mimeType = req.file.mimetype;

        // Check if it's a PDF
        if (mimeType === 'application/pdf') {
            return res.status(400).json({ 
                error: 'PDF upload is not supported yet. Please convert to image first.',
                fallback: true 
            });
        }

        // Send to Gemini Vision
        const response = await fetch(`${GEMINI_API_URL}?key=${GEMINI_API_KEY}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{
                    parts: [
                        { text: `${PLATFORM_CONTEXT}\n\nAnalyze this image. If it contains a question, solve it step-by-step. If it's a math problem, use LaTeX formatting with $$ for display math. If it's a regular question, answer it clearly.` },
                        { inlineData: { mimeType: mimeType, data: base64Image } }
                    ]
                }],
                generationConfig: { temperature: 0.7, topK: 40, topP: 0.95, maxOutputTokens: 2000 }
            })
        });

        const data = await response.json();

        if (!response.ok) {
            console.error('Gemini Vision error:', JSON.stringify(data));
            return res.status(500).json({ error: 'Failed to analyze image' });
        }

        const aiResponse = data.candidates?.[0]?.content?.parts?.[0]?.text || 'Could not analyze this image.';
        res.json({ success: true, response: aiResponse.trim() });

    } catch (error) {
        console.error('Image upload error:', error);
        res.status(500).json({ error: 'Failed to process image' });
    }
});

// ==================== NEW CONVERSATION ====================
router.post('/new-conversation', protect, (req, res) => {
    const convId = 'conv_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    chatHistory[convId] = [];
    res.json({ success: true, conversationId: convId });
});

// ==================== GET CONVERSATIONS ====================
router.get('/conversations', protect, (req, res) => {
    const conversations = Object.keys(chatHistory).map(id => {
        const msgs = chatHistory[id];
        const firstMsg = msgs.length > 0 ? msgs[0].content.substring(0, 50) : 'Empty conversation';
        return { id, title: firstMsg, messageCount: msgs.length, createdAt: id.includes('conv_') ? parseInt(id.split('_')[1]) : Date.now() };
    }).sort((a, b) => b.createdAt - a.createdAt);
    res.json({ success: true, conversations });
});

// ==================== GET CONVERSATION MESSAGES ====================
router.get('/conversation/:id', protect, (req, res) => {
    const messages = chatHistory[req.params.id] || [];
    res.json({ success: true, messages });
});

// ==================== DELETE CONVERSATION ====================
router.delete('/conversation/:id', protect, (req, res) => {
    delete chatHistory[req.params.id];
    res.json({ success: true });
});

// ==================== HEALTH CHECK ====================
router.get('/health', async (req, res) => {
    if (!GEMINI_API_KEY) {
        return res.json({ status: 'not_configured' });
    }
    res.json({ status: 'ready', message: 'Gemini 2.5 Flash configured' });
});

module.exports = router;
