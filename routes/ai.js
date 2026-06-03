const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const protect = auth.protect;
const multer = require('multer');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const https = require('https');

// Groq API configuration
const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';

// Platform knowledge context
const PLATFORM_CONTEXT = `
You are an AI Study Assistant for a university CBT exam practice platform.

PLATFORM DETAILS:
- Exam Mode: Timed exams with random questions
- Test Mode: Practice with hints available
- Leaderboard: Top students ranked by performance
- Dashboard: Shows pass/fail charts, weekly progress
- Anti-cheat: Tab switch detection, auto-submit

IMPORTANT FORMATTING RULES:
- For mathematical expressions, use LaTeX notation wrapped in $$ for display math or $ for inline math
- Use \\begin{bmatrix} ... \\end{bmatrix} for matrices
- Use \\frac{}{} for fractions, \\sqrt{} for square roots
- Format all math answers with proper LaTeX so they render beautifully
- Keep responses helpful, concise, and student-friendly
- Show step-by-step solutions for math/chemistry/physics questions
`;

// In-memory chat history
const chatHistory = {};

function getUserHistory(userId) {
    if (!chatHistory[userId]) {
        chatHistory[userId] = [];
    }
    return chatHistory[userId];
}

function callGroqAPI(messages, apiKey) {
    return new Promise((resolve, reject) => {
        const data = JSON.stringify({
            messages: messages,
            model: "llama3-70b-8192",
            temperature: 0.7,
            max_tokens: 4096,
            top_p: 0.95
        });

        const options = {
            hostname: 'api.groq.com',
            path: '/openai/v1/chat/completions',
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(data)
            }
        };

        const req = https.request(options, (res) => {
            let responseData = '';
            res.on('data', (chunk) => { responseData += chunk; });
            res.on('end', () => {
                try {
                    const jsonResponse = JSON.parse(responseData);
                    if (jsonResponse.error) {
                        reject(new Error(jsonResponse.error.message));
                    } else {
                        resolve(jsonResponse.choices[0].message.content);
                    }
                } catch (e) {
                    reject(e);
                }
            });
        });
        req.on('error', reject);
        req.write(data);
        req.end();
    });
}

// ==================== CHAT ENDPOINT ====================
router.post('/chat', protect, async (req, res) => {
    try {
        const { message, conversationId, thinkMode } = req.body;
        
        if (!message || !message.trim()) {
            return res.status(400).json({ error: 'Message is required' });
        }

        if (!GROQ_API_KEY) {
            return res.status(500).json({ error: 'AI service not configured. Please set GROQ_API_KEY in environment variables.' });
        }

        const convId = conversationId || 'default';
        const history = getUserHistory(convId);

        // Add user message
        history.push({ role: 'user', content: message });

        // Build messages
        let systemPrompt = `${PLATFORM_CONTEXT}\n\nYou are a helpful study assistant. Provide clear, step-by-step explanations. Use LaTeX for math with $$ or $.`;

        if (thinkMode) {
            systemPrompt += ` Provide EXTREMELY detailed step-by-step reasoning.`;
        }

        const messages = [{ role: 'system', content: systemPrompt }];
        
        // Add last 10 messages for context
        const recentHistory = history.slice(-10);
        messages.push(...recentHistory);
        
        // Add current message
        messages.push({ role: 'user', content: message });

        console.log(`🤖 Calling Groq API...`);

        const aiResponse = await callGroqAPI(messages, GROQ_API_KEY);

        // Add response to history
        history.push({ role: 'assistant', content: aiResponse });

        res.json({ success: true, response: aiResponse, conversationId: convId });

    } catch (error) {
        console.error('AI chat error:', error.message);
        res.status(500).json({ error: 'Failed to get AI response: ' + error.message });
    }
});

// ==================== IMAGE UPLOAD ====================
router.post('/upload-image', protect, upload.single('image'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }

        if (!GROQ_API_KEY) {
            return res.status(500).json({ error: 'AI service not configured' });
        }

        const base64Image = req.file.buffer.toString('base64');
        const mimeType = req.file.mimetype;

        // Groq doesn't support vision yet, so return helpful message
        res.json({ 
            success: true, 
            response: "Image upload is coming soon! For now, please describe the question in text, and I'll help you solve it step by step. You can also type math problems using LaTeX format like $$\\frac{x}{2}$$."
        });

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
        return { id, title: firstMsg, messageCount: msgs.length, createdAt: parseInt(id.split('_')[1]) || Date.now() };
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
    if (!GROQ_API_KEY) {
        return res.json({ status: 'not_configured', message: 'GROQ_API_KEY not set', provider: 'Groq' });
    }
    res.json({ status: 'ready', message: 'AI service is configured with Groq Llama 3', provider: 'Groq' });
});

module.exports = router;
