const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const protect = auth.protect;
const multer = require('multer');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const https = require('https');

// API Keys
const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY; // For image analysis

// Models
const MODELS = {
    primary: "llama-3.3-70b-versatile",
    fast: "llama-3.1-8b-instant",
    longContext: "mixtral-8x7b-32768",
    lightweight: "gemma2-9b-it"
};

// Platform context
const PLATFORM_CONTEXT = `
You are an AI Study Assistant for a university CBT exam practice platform.

PLATFORM DETAILS:
- Exam Mode: Timed exams with random questions
- Test Mode: Practice with hints available
- Leaderboard: Top students ranked by performance
- Dashboard: Shows pass/fail charts, weekly progress

FORMATTING RULES:
- For math: Use LaTeX with $$ for display math or $ for inline math
- Use \\frac{}{} for fractions, \\sqrt{} for square roots
- Keep responses helpful and student-friendly
- Show step-by-step solutions
`;

// In-memory chat history
const chatHistory = {};

function getUserHistory(userId) {
    if (!chatHistory[userId]) {
        chatHistory[userId] = [];
    }
    return chatHistory[userId];
}

// Call Groq API for text
function callGroqAPI(messages, apiKey, model) {
    return new Promise((resolve, reject) => {
        const data = JSON.stringify({
            messages: messages,
            model: model,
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

// Call Gemini API for image analysis
async function analyzeImageWithGemini(imageBase64, mimeType, question) {
    return new Promise((resolve, reject) => {
        const prompt = `${PLATFORM_CONTEXT}\n\nAnalyze this image carefully. ${question || 'What is in this image? If it contains a question, solve it step-by-step. If it contains math, use LaTeX formatting. If it contains a diagram or problem, explain it clearly.'}`;
        
        const data = JSON.stringify({
            contents: [{
                parts: [
                    { text: prompt },
                    { inlineData: { mimeType: mimeType, data: imageBase64 } }
                ]
            }],
            generationConfig: {
                temperature: 0.7,
                maxOutputTokens: 4096
            }
        });

        const options = {
            hostname: 'generativelanguage.googleapis.com',
            path: `/v1beta/models/gemini-1.5-flash:generateContent?key=${GEMINI_API_KEY}`,
            method: 'POST',
            headers: {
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
                        const text = jsonResponse.candidates?.[0]?.content?.parts?.[0]?.text || 'Could not analyze the image.';
                        resolve(text);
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

// Try multiple models with fallback
async function callGroqWithFallback(messages, apiKey, preferredModel = MODELS.primary) {
    const modelsToTry = [preferredModel, MODELS.fast, MODELS.longContext, MODELS.lightweight];
    const errors = [];
    
    for (const model of modelsToTry) {
        try {
            console.log(`🔄 Trying Groq model: ${model}...`);
            const response = await callGroqAPI(messages, apiKey, model);
            console.log(`✅ Success with model: ${model}`);
            return { response, modelUsed: model };
        } catch (error) {
            console.log(`❌ Model ${model} failed: ${error.message}`);
            errors.push({ model, error: error.message });
        }
    }
    
    throw new Error(`All models failed: ${JSON.stringify(errors)}`);
}

// ==================== TEXT CHAT ENDPOINT ====================
router.post('/chat', protect, async (req, res) => {
    try {
        const { message, conversationId, thinkMode, modelPreference } = req.body;
        
        if (!message || !message.trim()) {
            return res.status(400).json({ error: 'Message is required' });
        }

        if (!GROQ_API_KEY) {
            return res.status(500).json({ error: 'AI service not configured. Please set GROQ_API_KEY.' });
        }

        const convId = conversationId || 'default';
        const history = getUserHistory(convId);

        history.push({ role: 'user', content: message });

        let selectedModel = MODELS.primary;
        if (modelPreference === 'fast') selectedModel = MODELS.fast;
        else if (modelPreference === 'long') selectedModel = MODELS.longContext;
        else if (modelPreference === 'light') selectedModel = MODELS.lightweight;

        let systemPrompt = `${PLATFORM_CONTEXT}\n\nYou are a helpful study assistant. Provide clear, step-by-step explanations.`;

        if (thinkMode) {
            systemPrompt += ` Provide EXTREMELY detailed step-by-step reasoning.`;
        }

        const messages = [{ role: 'system', content: systemPrompt }];
        const recentHistory = history.slice(-10);
        messages.push(...recentHistory);
        messages.push({ role: 'user', content: message });

        console.log(`🤖 Calling Groq API with model: ${selectedModel}...`);

        const { response: aiResponse, modelUsed } = await callGroqWithFallback(messages, GROQ_API_KEY, selectedModel);

        history.push({ role: 'assistant', content: aiResponse });

        res.json({ 
            success: true, 
            response: aiResponse, 
            conversationId: convId,
            modelUsed: modelUsed
        });

    } catch (error) {
        console.error('AI chat error:', error.message);
        res.status(500).json({ error: 'Failed to get AI response: ' + error.message });
    }
});

// ==================== IMAGE UPLOAD ENDPOINT (Uses Gemini Vision) ====================
router.post('/upload-image', protect, upload.single('image'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }

        if (!GEMINI_API_KEY) {
            return res.status(500).json({ error: 'Image analysis not configured. Please set GEMINI_API_KEY for vision capabilities.' });
        }

        const caption = req.body.caption || '';
        const base64Image = req.file.buffer.toString('base64');
        const mimeType = req.file.mimetype;

        console.log(`📷 Analyzing ${mimeType} image...`);

        // Analyze image with Gemini Vision
        const analysis = await analyzeImageWithGemini(base64Image, mimeType, caption);

        // Also get a conversational response from Groq based on the analysis
        if (GROQ_API_KEY) {
            try {
                const groqMessages = [
                    { role: 'system', content: `${PLATFORM_CONTEXT}\n\nYou are a helpful study assistant. Based on the image analysis below, provide a friendly, helpful response to the student.` },
                    { role: 'user', content: `Image analysis result: ${analysis}\n\nStudent's question: ${caption || 'Please explain what you see in this image.'}\n\nProvide a helpful response.` }
                ];
                
                const groqResponse = await callGroqAPI(groqMessages, GROQ_API_KEY, MODELS.primary);
                
                return res.json({ 
                    success: true, 
                    response: groqResponse,
                    analysis: analysis
                });
            } catch (groqError) {
                console.log('Groq enhancement failed, returning raw analysis:', groqError.message);
            }
        }

        res.json({ 
            success: true, 
            response: analysis
        });

    } catch (error) {
        console.error('Image upload error:', error.message);
        res.status(500).json({ error: 'Failed to analyze image: ' + error.message });
    }
});

// ==================== CONVERSATION MANAGEMENT ====================
router.post('/new-conversation', protect, (req, res) => {
    const convId = 'conv_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    chatHistory[convId] = [];
    res.json({ success: true, conversationId: convId });
});

router.get('/conversations', protect, (req, res) => {
    const conversations = Object.keys(chatHistory).map(id => {
        const msgs = chatHistory[id];
        const firstMsg = msgs.length > 0 ? msgs[0].content.substring(0, 50) : 'Empty conversation';
        return { id, title: firstMsg, messageCount: msgs.length, createdAt: parseInt(id.split('_')[1]) || Date.now() };
    }).sort((a, b) => b.createdAt - a.createdAt);
    res.json({ success: true, conversations });
});

router.get('/conversation/:id', protect, (req, res) => {
    const messages = chatHistory[req.params.id] || [];
    res.json({ success: true, messages });
});

router.delete('/conversation/:id', protect, (req, res) => {
    delete chatHistory[req.params.id];
    res.json({ success: true });
});

router.get('/models', protect, (req, res) => {
    res.json({ 
        success: true, 
        models: MODELS,
        defaultModel: MODELS.primary
    });
});

router.get('/health', async (req, res) => {
    res.json({ 
        status: 'ready', 
        provider: 'Groq + Gemini Vision',
        groqConfigured: !!GROQ_API_KEY,
        geminiConfigured: !!GEMINI_API_KEY,
        models: MODELS
    });
});

module.exports = router;
