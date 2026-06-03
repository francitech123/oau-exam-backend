const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const protect = auth.protect;
const multer = require('multer');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const https = require('https');

// Groq API configuration
const GROQ_API_KEY = process.env.GROQ_API_KEY;

// Multiple models with different capabilities
const MODELS = {
    // Best for complex reasoning, math, code (Recommended)
    primary: "llama-3.3-70b-versatile",
    // Faster responses, good for simple Q&A
    fast: "llama-3.1-8b-instant",
    // Best for long documents (32K context)
    longContext: "mixtral-8x7b-32768",
    // Lightweight, good for basic tasks
    lightweight: "gemma2-9b-it"
};

// Model capabilities mapping
const MODEL_CAPABILITIES = {
    "llama-3.3-70b-versatile": { reasoning: "excellent", speed: "fast", context: 8192 },
    "llama-3.1-8b-instant": { reasoning: "good", speed: "very_fast", context: 8192 },
    "mixtral-8x7b-32768": { reasoning: "excellent", speed: "fast", context: 32768 },
    "gemma2-9b-it": { reasoning: "decent", speed: "fast", context: 8192 }
};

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

// Function to call Groq API with specific model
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

// Function to try multiple models with fallback
async function callGroqWithFallback(messages, apiKey, preferredModel = MODELS.primary) {
    const modelsToTry = [preferredModel, MODELS.fast, MODELS.longContext, MODELS.lightweight];
    const errors = [];
    
    for (const model of modelsToTry) {
        try {
            console.log(`🔄 Trying model: ${model}...`);
            const response = await callGroqAPI(messages, apiKey, model);
            console.log(`✅ Success with model: ${model}`);
            return { response, modelUsed: model };
        } catch (error) {
            console.log(`❌ Model ${model} failed: ${error.message}`);
            errors.push({ model, error: error.message });
            // Continue to next model
        }
    }
    
    throw new Error(`All models failed: ${JSON.stringify(errors)}`);
}

// ==================== CHAT ENDPOINT ====================
router.post('/chat', protect, async (req, res) => {
    try {
        const { message, conversationId, thinkMode, modelPreference } = req.body;
        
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

        // Choose model based on preference or message type
        let selectedModel = MODELS.primary;
        
        if (modelPreference === 'fast') {
            selectedModel = MODELS.fast;
        } else if (modelPreference === 'long') {
            selectedModel = MODELS.longContext;
        } else if (modelPreference === 'light') {
            selectedModel = MODELS.lightweight;
        } else if (message.length > 8000) {
            // Long message, use long context model
            selectedModel = MODELS.longContext;
        } else if (message.toLowerCase().includes('quick') || message.toLowerCase().includes('simple')) {
            // Simple questions can use faster model
            selectedModel = MODELS.fast;
        }

        // Build messages
        let systemPrompt = `${PLATFORM_CONTEXT}\n\nYou are a helpful study assistant. Provide clear, step-by-step explanations. Use LaTeX for math with $$ or $.`;

        if (thinkMode) {
            systemPrompt += ` Provide EXTREMELY detailed step-by-step reasoning.`;
            // Use primary model for deep thinking (best reasoning)
            selectedModel = MODELS.primary;
        }

        const messages = [{ role: 'system', content: systemPrompt }];
        
        // Add last 10 messages for context
        const recentHistory = history.slice(-10);
        messages.push(...recentHistory);
        
        // Add current message
        messages.push({ role: 'user', content: message });

        console.log(`🤖 Calling Groq API with preferred model: ${selectedModel}...`);

        const { response: aiResponse, modelUsed } = await callGroqWithFallback(messages, GROQ_API_KEY, selectedModel);

        // Add response to history
        history.push({ role: 'assistant', content: aiResponse });

        res.json({ 
            success: true, 
            response: aiResponse, 
            conversationId: convId,
            modelUsed: modelUsed  // Optional: let frontend know which model was used
        });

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

        res.json({ 
            success: true, 
            response: "Image upload is coming soon! For now, please describe the question in text, and I'll help you solve it step by step."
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

// ==================== GET AVAILABLE MODELS ====================
router.get('/models', protect, (req, res) => {
    res.json({ 
        success: true, 
        models: MODELS,
        capabilities: MODEL_CAPABILITIES,
        defaultModel: MODELS.primary
    });
});

// ==================== HEALTH CHECK ====================
router.get('/health', async (req, res) => {
    if (!GROQ_API_KEY) {
        return res.json({ status: 'not_configured', message: 'GROQ_API_KEY not set', provider: 'Groq' });
    }
    res.json({ 
        status: 'ready', 
        message: `AI service configured with multiple models`,
        provider: 'Groq',
        availableModels: Object.values(MODELS),
        defaultModel: MODELS.primary
    });
});

module.exports = router;
