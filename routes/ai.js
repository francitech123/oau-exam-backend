const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const protect = auth.protect;
const multer = require('multer');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const https = require('https');
const User = require('../models/User');

// API Keys
const GROQ_API_KEY = process.env.GROQ_API_KEY;
const MISTRAL_API_KEY = process.env.MISTRAL_API_KEY;

// ==================== MISTRAL MODELS (COMPLETE LIST) ====================
const MISTRAL_MODELS = {
    // Best for complex reasoning, math, science (250K tokens/min)
    reasoning: "mistral-large-2512",
    
    // Fast, good for general tutoring (625K tokens/min, 3.13 req/sec)
    fast: "ministral-8b-2512",
    
    // Ultra-fast for simple questions (1.3M tokens/min, 12.5 req/sec)
    ultraFast: "ministral-3b-2512",
    
    // Vision model for images and PDFs
    vision: "pixtral-large-latest",
    
    // Embedding model
    embedding: "mistral-embed-2312",
    
    // Moderation models
    moderation1: "mistral-moderation-2411",
    moderation2: "mistral-moderation-2603",
    
    // Code model
    code: "codestral-2508",
    
    // Development model
    dev: "devstral-2512",
    
    // Research model
    research: "labs-leanstral-2603",
    
    // Magistral models
    magistralMedium: "magistral-medium-2509",
    magistralSmall: "magistral-small-2509",
    
    // Additional models
    small1: "mistral-small-2506",
    small2: "mistral-small-2603",
    medium1: "mistral-medium-2505",
    medium2: "mistral-medium-2508",
    mediumLatest: "mistral-medium-latest",
    nemo: "open-mistral-nemo",
    
    // Fallback models
    fallback1: "mistral-small-2603",
    fallback2: "open-mistral-nemo",
    fallback3: "ministral-8b-2512"
};

// ==================== GROQ MODELS (COMPLETE LIST) ====================
const GROQ_MODELS = {
    // Llama models (Meta)
    llama3_70b: "llama-3.3-70b-versatile",
    llama3_8b: "llama-3.1-8b-instant",
    llama3_70b_4096: "llama-3.3-70b-specdec",
    llama_guard: "llama-3.2-11b-vision-preview",
    llama3_1_405b: "llama-3.1-405b-reasoning",
    llama3_1_70b: "llama-3.1-70b-versatile",
    llama3_1_8b: "llama-3.1-8b-instant",
    llama3_2_1b: "llama-3.2-1b-preview",
    llama3_2_3b: "llama-3.2-3b-preview",
    llama3_2_11b: "llama-3.2-11b-vision-preview",
    llama3_2_90b: "llama-3.2-90b-vision-preview",
    
    // Mixtral models (Mistral)
    mixtral_8x7b: "mixtral-8x7b-32768",
    mixtral_8x7b_inst: "mixtral-8x7b-instruct-v0.1",
    mixtral_8x22b: "mixtral-8x22b-32768",
    mixtral_8x22b_inst: "mixtral-8x22b-instruct-v0.1",
    mistral_7b: "mistral-sft-7b-32k",
    
    // Gemma models (Google)
    gemma2_9b: "gemma2-9b-it",
    gemma_7b: "gemma-7b-it",
    
    // Qwen models (Alibaba)
    qwen_2_5_32b: "qwen-2.5-32b",
    qwen_2_5_14b: "qwen-2.5-14b",
    qwen_2_5_72b: "qwen-2.5-72b",
    qwen_2_5_coder_32b: "qwen-2.5-coder-32b",
    
    // DeepSeek models
    deepseek_r1: "deepseek-r1-distill-qwen-32b",
    deepseek_r1_llama: "deepseek-r1-distill-llama-70b",
    
    // Whisper (audio)
    whisper_large_v3: "whisper-large-v3",
    whisper_large_v3_turbo: "whisper-large-v3-turbo",
    
    // Tool use models
    tool_use: "llama-3.1-70b-versatile",
    
    // Fast models (prioritized)
    primary: "llama-3.3-70b-versatile",
    fast: "llama-3.1-8b-instant",
    longContext: "mixtral-8x7b-32768",
    lightweight: "gemma2-9b-it"
};

// ==================== MODEL PRIORITY ORDER (For Fallback) ====================
const TEXT_MODEL_PRIORITY = [
    // Mistral models (better rate limits)
    MISTRAL_MODELS.reasoning,      // mistral-large-2512
    MISTRAL_MODELS.fast,            // ministral-8b-2512
    MISTRAL_MODELS.ultraFast,       // ministral-3b-2512
    MISTRAL_MODELS.small1,          // mistral-small-2506
    MISTRAL_MODELS.small2,          // mistral-small-2603
    MISTRAL_MODELS.medium1,         // mistral-medium-2505
    MISTRAL_MODELS.medium2,         // mistral-medium-2508
    MISTRAL_MODELS.nemo,            // open-mistral-nemo
    
    // Groq models (fallback)
    GROQ_MODELS.llama3_70b,         // llama-3.3-70b-versatile
    GROQ_MODELS.mixtral_8x7b,       // mixtral-8x7b-32768
    GROQ_MODELS.llama3_8b,          // llama-3.1-8b-instant
    GROQ_MODELS.qwen_2_5_32b,       // qwen-2.5-32b
    GROQ_MODELS.deepseek_r1,        // deepseek-r1-distill-qwen-32b
    GROQ_MODELS.gemma2_9b,          // gemma2-9b-it
    GROQ_MODELS.llama3_2_3b,        // llama-3.2-3b-preview
    GROQ_MODELS.llama3_2_1b         // llama-3.2-1b-preview
];

// ==================== PLATFORM KNOWLEDGE CONTEXT ====================
const PLATFORM_CONTEXT = `You are an AI Study Tutor for OAU Exam CBT Practice, a comprehensive exam preparation platform for Obafemi Awolowo University (OAU) students.

PLATFORM DETAILS:
- Name: OAU Exam CBT Practice
- Built by: FrancisTech (contact: francistech123@gmail.com)
- Website: https://oau-exam-cbt-practice.vercel.app

KEY PAGES:
- /app - Main Dashboard with stats, progress tracking, and leaderboard
- /exam - Exam Mode (timed, no hints, anti-cheat protection)
- /test - Test Mode (timed, hints available for each question)
- /ai - AI Tutor (this page - powered by Mistral AI + Groq)
- /payment - Premium Upgrade page
- /leaderboard - Student rankings
- /profile - User profile & settings

PRICING:
- Semester Plan: ₦2,000 Naira (6 months, covers 1 semester)
- Full Session Plan: ₦3,500 Naira (12 months, covers full academic year)
- Free users: Limited to 10 free courses only

FREE COURSES AVAILABLE:
CHM 102, MTH 102, GET 102, GST 111, GST 112, ACC 102, AGR 102, ENG 102, EDU 102, ECO 102

PREMIUM FEATURES:
- All 72+ courses across 15 faculties
- 45,000+ question bank
- AI Tutor with file analysis (Mistral Pixtral Vision)
- Performance analytics
- Leaderboard rankings
- Study streak tracking

FORMATTING RULES:
- For math: Use LaTeX with $$ for display math or $ for inline math
- Use \\frac{}{} for fractions, \\sqrt{} for square roots
- Use \`\`\` for code blocks with language specification
- Keep responses helpful, encouraging, and student-friendly
- Show step-by-step solutions for problems
- When analyzing images/PDFs, extract all text and explain clearly`;

// ==================== PREMIUM CHECK MIDDLEWARE ====================
async function checkPremiumAccess(req, res, next) {
    try {
        const user = await User.findById(req.user._id)
            .select('isPremium premiumExpiry paymentStatus paymentExpiry planType premiumExpiresAt isAdmin');

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        const isPremiumActive = 
            user.isAdmin ||
            (user.paymentStatus === 'active' && user.paymentExpiry && new Date() < new Date(user.paymentExpiry)) ||
            (user.isPremium && user.premiumExpiry && new Date() < new Date(user.premiumExpiry)) ||
            ((user.planType === 'premium' || user.planType === 'trial') && user.premiumExpiresAt && new Date() < new Date(user.premiumExpiresAt));

        if (!isPremiumActive) {
            return res.status(403).json({ 
                error: 'Premium subscription required',
                message: 'The AI Tutor is a premium feature. Upgrade to Premium (₦2,000/semester or ₦3,500/session) for unlimited access.',
                code: 'PREMIUM_REQUIRED',
                upgradeUrl: '/payment'
            });
        }

        req.isPremium = true;
        next();
    } catch (error) {
        console.error('Premium check error:', error);
        res.status(500).json({ error: 'Failed to verify premium status' });
    }
}

// ==================== IN-MEMORY CHAT HISTORY ====================
const chatHistory = {};

function getUserHistory(userId) {
    if (!chatHistory[userId]) {
        chatHistory[userId] = [];
    }
    return chatHistory[userId];
}

// ==================== MISTRAL API CALL ====================
function callMistralAPI(messages, apiKey, model) {
    return new Promise((resolve, reject) => {
        const data = JSON.stringify({
            model: model,
            messages: messages,
            temperature: 0.7,
            max_tokens: 4096,
            top_p: 0.95
        });

        const options = {
            hostname: 'api.mistral.ai',
            path: '/v1/chat/completions',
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
                        reject(new Error(jsonResponse.error.message || 'Mistral API error'));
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

// ==================== GROQ API CALL ====================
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

// ==================== MISTRAL VISION API CALL ====================
function callMistralVisionAPI(imageBase64, mimeType, userQuestion, apiKey) {
    return new Promise((resolve, reject) => {
        let mediaType = mimeType;
        if (mimeType === 'application/pdf') {
            mediaType = 'application/pdf';
        } else if (mimeType.startsWith('image/')) {
            mediaType = mimeType;
        } else {
            mediaType = 'image/jpeg';
        }
        
        const prompt = `${PLATFORM_CONTEXT}\n\nAnalyze this file carefully. ${userQuestion || 'What is in this file? If it contains a question or problem, solve it step-by-step. If it contains math, use LaTeX formatting. If it contains text, extract and explain it. If it contains a diagram, describe and explain it clearly.'}`;
        
        const data = JSON.stringify({
            model: MISTRAL_MODELS.vision,
            messages: [
                {
                    role: "user",
                    content: [
                        {
                            type: "text",
                            text: prompt
                        },
                        {
                            type: "image_url",
                            image_url: `data:${mediaType};base64,${imageBase64}`
                        }
                    ]
                }
            ],
            temperature: 0.4,
            max_tokens: 4096
        });

        const options = {
            hostname: 'api.mistral.ai',
            path: '/v1/chat/completions',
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
                        reject(new Error(jsonResponse.error.message || 'Mistral Vision API error'));
                    } else {
                        const text = jsonResponse.choices?.[0]?.message?.content || 'Could not analyze this file.';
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

// ==================== UNIVERSAL FALLBACK CHAIN (Mistral → Groq → More Groq) ====================
async function callWithFallback(messages, thinkMode = false, preferredProvider = 'mistral') {
    let systemPrompt = PLATFORM_CONTEXT;
    
    if (thinkMode) {
        systemPrompt += `\n\nDEEP REASONING MODE: Provide EXTREMELY detailed step-by-step reasoning. Break down every step, explain your thought process, and be as thorough as possible. Think out loud.`;
    }
    
    const fullMessages = [{ role: 'system', content: systemPrompt }, ...messages.slice(-12)];
    const errors = [];
    
    // Try Mistral models first (better rate limits)
    if (MISTRAL_API_KEY && preferredProvider !== 'groq') {
        const mistralModelsToTry = [
            MISTRAL_MODELS.reasoning,
            MISTRAL_MODELS.fast,
            MISTRAL_MODELS.ultraFast,
            MISTRAL_MODELS.small1,
            MISTRAL_MODELS.small2,
            MISTRAL_MODELS.medium1,
            MISTRAL_MODELS.nemo
        ];
        
        for (const model of mistralModelsToTry) {
            try {
                console.log(`🔄 Trying Mistral: ${model}...`);
                const response = await callMistralAPI(fullMessages, MISTRAL_API_KEY, model);
                console.log(`✅ Success with Mistral: ${model}`);
                return { response, modelUsed: model, provider: 'Mistral' };
            } catch (error) {
                console.log(`❌ Mistral ${model} failed: ${error.message}`);
                errors.push({ provider: 'Mistral', model, error: error.message });
            }
        }
    }
    
    // Try Groq models as fallback
    if (GROQ_API_KEY) {
        const groqModelsToTry = [
            GROQ_MODELS.llama3_70b,
            GROQ_MODELS.mixtral_8x7b,
            GROQ_MODELS.qwen_2_5_72b,
            GROQ_MODELS.llama3_8b,
            GROQ_MODELS.deepseek_r1,
            GROQ_MODELS.qwen_2_5_32b,
            GROQ_MODELS.gemma2_9b,
            GROQ_MODELS.mixtral_8x22b,
            GROQ_MODELS.llama3_2_11b,
            GROQ_MODELS.llama3_2_3b,
            GROQ_MODELS.llama3_2_1b
        ];
        
        for (const model of groqModelsToTry) {
            try {
                console.log(`🔄 Trying Groq: ${model}...`);
                const response = await callGroqAPI(fullMessages, GROQ_API_KEY, model);
                console.log(`✅ Success with Groq: ${model}`);
                return { response, modelUsed: model, provider: 'Groq' };
            } catch (error) {
                console.log(`❌ Groq ${model} failed: ${error.message}`);
                errors.push({ provider: 'Groq', model, error: error.message });
            }
        }
    }
    
    throw new Error(`All models failed: ${JSON.stringify(errors)}`);
}

// ==================== TEXT CHAT ENDPOINT ====================
router.post('/chat', protect, checkPremiumAccess, async (req, res) => {
    try {
        const { message, conversationId, thinkMode, modelPreference } = req.body;
        
        if (!message || !message.trim()) {
            return res.status(400).json({ error: 'Message is required' });
        }

        if (!MISTRAL_API_KEY && !GROQ_API_KEY) {
            return res.status(500).json({ error: 'AI service not configured. Please check API keys.' });
        }

        const convId = conversationId || req.user._id.toString();
        const history = getUserHistory(convId);

        history.push({ role: 'user', content: message });

        const messages = history.slice(-12); // Last 12 messages for context

        console.log(`🤖 Chat request - ThinkMode: ${thinkMode}, Preferred: ${modelPreference || 'auto'}`);

        const { response, modelUsed, provider } = await callWithFallback(messages, thinkMode, modelPreference);

        history.push({ role: 'assistant', content: response });

        res.json({ 
            success: true, 
            response: response, 
            conversationId: convId,
            modelUsed: modelUsed,
            provider: provider
        });

    } catch (error) {
        console.error('AI chat error:', error.message);
        res.status(500).json({ error: 'Failed to get AI response. Please try again.' });
    }
});

// ==================== CHAT WITH VISION (Mistral Pixtral) ====================
router.post('/chat-with-vision', protect, checkPremiumAccess, async (req, res) => {
    try {
        const { message, conversationId, thinkMode, fileData, fileType } = req.body;
        
        if (!fileData) {
            return res.status(400).json({ error: 'No file provided for analysis' });
        }

        if (!MISTRAL_API_KEY) {
            return res.status(500).json({ error: 'Vision analysis not configured. Please set MISTRAL_API_KEY.' });
        }

        const convId = conversationId || req.user._id.toString();
        const history = getUserHistory(convId);

        const userMessage = message || 'Analyze this file';
        history.push({ role: 'user', content: `[File uploaded: ${fileType || 'image'}] ${userMessage}` });

        let cleanBase64 = fileData;
        if (fileData.includes(',')) {
            cleanBase64 = fileData.split(',')[1];
        }
        
        const mimeType = fileType === 'pdf' ? 'application/pdf' : 'image/jpeg';

        console.log(`🖼️ Mistral Vision request - Type: ${fileType || mimeType}, Model: ${MISTRAL_MODELS.vision}`);

        const analysis = await callMistralVisionAPI(cleanBase64, mimeType, userMessage, MISTRAL_API_KEY);

        history.push({ role: 'assistant', content: analysis });

        res.json({ 
            success: true, 
            response: analysis,
            analysis: analysis,
            conversationId: convId,
            modelUsed: MISTRAL_MODELS.vision,
            provider: 'Mistral Pixtral'
        });

    } catch (error) {
        console.error('Mistral Vision error:', error.message);
        res.status(500).json({ error: 'Failed to analyze file: ' + error.message });
    }
});

// ==================== ANALYZE FILE (PDF/Image) ====================
router.post('/analyze-file', protect, checkPremiumAccess, async (req, res) => {
    try {
        const { fileData, fileType, caption } = req.body;

        if (!fileData) {
            return res.status(400).json({ error: 'No file data provided' });
        }

        if (!MISTRAL_API_KEY) {
            return res.status(500).json({ error: 'Vision analysis not configured.' });
        }

        let cleanBase64 = fileData;
        if (fileData.includes(',')) {
            cleanBase64 = fileData.split(',')[1];
        }
        
        const mimeType = fileType === 'pdf' ? 'application/pdf' : 'image/jpeg';

        console.log(`📄 Mistral File analysis - Type: ${fileType}, Model: ${MISTRAL_MODELS.vision}`);

        const analysis = await callMistralVisionAPI(cleanBase64, mimeType, caption || 'Analyze this file', MISTRAL_API_KEY);

        res.json({ 
            success: true, 
            analysis: analysis,
            response: analysis,
            modelUsed: MISTRAL_MODELS.vision,
            provider: 'Mistral Pixtral'
        });

    } catch (error) {
        console.error('File analysis error:', error.message);
        res.status(500).json({ error: 'Failed to analyze file: ' + error.message });
    }
});

// ==================== LEGACY IMAGE UPLOAD ====================
router.post('/upload-image', protect, checkPremiumAccess, upload.single('image'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }

        if (!MISTRAL_API_KEY) {
            return res.status(500).json({ error: 'Vision analysis not configured.' });
        }

        const caption = req.body.caption || '';
        const imageBase64 = req.file.buffer.toString('base64');
        const mimeType = req.file.mimetype;

        console.log(`📷 Mistral Image analysis - Type: ${mimeType}`);

        const analysis = await callMistralVisionAPI(imageBase64, mimeType, caption, MISTRAL_API_KEY);

        res.json({ 
            success: true, 
            response: analysis,
            analysis: analysis,
            modelUsed: MISTRAL_MODELS.vision,
            provider: 'Mistral Pixtral'
        });

    } catch (error) {
        console.error('Image upload error:', error.message);
        res.status(500).json({ error: 'Failed to analyze image: ' + error.message });
    }
});

// ==================== CONVERSATION MANAGEMENT ====================
router.post('/new-conversation', protect, checkPremiumAccess, (req, res) => {
    const userId = req.user._id.toString();
    const convId = userId + '_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    chatHistory[convId] = [];
    res.json({ success: true, conversationId: convId });
});

router.get('/conversations', protect, (req, res) => {
    const userId = req.user._id.toString();
    const conversations = Object.keys(chatHistory)
        .filter(id => id.startsWith(userId))
        .map(id => {
            const msgs = chatHistory[id];
            const firstMsg = msgs.length > 0 ? msgs[0].content.substring(0, 50) : 'Empty conversation';
            return { 
                id, 
                title: firstMsg, 
                messageCount: msgs.length, 
                createdAt: parseInt(id.split('_')[1]) || Date.now() 
            };
        })
        .sort((a, b) => b.createdAt - a.createdAt);
    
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

// ==================== UTILITY ENDPOINTS ====================
router.get('/models', protect, (req, res) => {
    res.json({ 
        success: true, 
        mistralModels: Object.keys(MISTRAL_MODELS).reduce((acc, key) => {
            acc[key] = MISTRAL_MODELS[key];
            return acc;
        }, {}),
        groqModels: Object.keys(GROQ_MODELS).reduce((acc, key) => {
            acc[key] = GROQ_MODELS[key];
            return acc;
        }, {}),
        priorityOrder: TEXT_MODEL_PRIORITY,
        defaultVisionModel: MISTRAL_MODELS.vision,
        providers: {
            primary: 'Mistral AI (fallback to Groq)',
            mistralConfigured: !!MISTRAL_API_KEY,
            groqConfigured: !!GROQ_API_KEY
        }
    });
});

router.get('/health', async (req, res) => {
    res.json({ 
        status: 'ready', 
        provider: 'FrancisTech AI (Mistral + Groq Multi-Model)',
        mistralConfigured: !!MISTRAL_API_KEY,
        groqConfigured: !!GROQ_API_KEY,
        mistralModelsCount: Object.keys(MISTRAL_MODELS).length,
        groqModelsCount: Object.keys(GROQ_MODELS).length,
        features: ['Text Chat', 'Image Analysis', 'PDF Analysis', 'Math with LaTeX', 'Code Formatting', 'Auto Fallback']
    });
});

module.exports = router;
