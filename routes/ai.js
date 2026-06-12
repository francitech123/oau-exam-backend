const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const protect = auth.protect;
const multer = require('multer');
const upload = multer({ 
    storage: multer.memoryStorage(), 
    limits: { fileSize: 50 * 1024 * 1024 } // 50MB limit for files
});
const https = require('https');
const User = require('../models/User');

// API Keys from environment variables
const GROQ_API_KEY = process.env.GROQ_API_KEY;
const MISTRAL_API_KEY = process.env.MISTRAL_API_KEY;
const TAVILY_API_KEY = process.env.TAVILY_API_KEY;

// ==================== ALL MISTRAL MODELS ====================
const MISTRAL_MODELS = {
    reasoning: "mistral-large-2512",      // Best for complex reasoning (250K tokens/min)
    fast: "ministral-8b-2512",             // Fast general (625K tokens/min, 3.13 req/sec)
    ultraFast: "ministral-3b-2512",        // Ultra-fast (1.3M tokens/min, 12.5 req/sec)
    vision: "pixtral-large-latest",        // Vision model for images and PDFs
    embedding: "mistral-embed-2312",       // Embeddings (20M tokens/min)
    code: "codestral-2508",                // Code generation (625K tokens/min)
    moderation1: "mistral-moderation-2411", // Content moderation
    moderation2: "mistral-moderation-2603",
    small1: "mistral-small-2506",
    small2: "mistral-small-2603",
    nemo: "open-mistral-nemo"
};

// ==================== ALL GROQ MODELS (FALLBACK) ====================
const GROQ_MODELS = {
    llama3_70b: "llama-3.3-70b-versatile",
    llama3_8b: "llama-3.1-8b-instant",
    mixtral_8x7b: "mixtral-8x7b-32768",
    qwen_2_5_72b: "qwen-2.5-72b",
    deepseek_r1: "deepseek-r1-distill-qwen-32b",
    gemma2_9b: "gemma2-9b-it",
    whisper: "whisper-large-v3-turbo"
};

// ==================== PLATFORM KNOWLEDGE CONTEXT ====================
const PLATFORM_CONTEXT = `You are an AI Study Tutor for OAU Exam CBT Practice, a comprehensive exam preparation platform for Obafemi Awolowo University (OAU) students.

PLATFORM DETAILS:
- Name: OAU Exam CBT Practice
- Built by: FrancisTech (contact: francistech123@gmail.com)
- Website: https://oau-exam-cbt-practice.vercel.app

CAPABILITIES:
- Analyze images, PDFs, documents, audio (transcribed), video (transcribed)
- Extract text from uploaded files
- Solve math problems with step-by-step LaTeX
- Write and explain code in any language
- Search the web for up-to-date information when webSearch=true
- Provide clear, educational responses

FORMATTING RULES:
- For math: Use LaTeX with $$ for display math or $ for inline math
- Use \\frac{}{} for fractions, \\sqrt{} for square roots
- Use \`\`\` for code blocks with language specification
- Keep responses helpful, encouraging, and student-friendly
- Show step-by-step solutions for problems
- When analyzing images/PDFs, extract all text and explain clearly

If user asks about platform features, pricing, or courses, provide accurate information from above.`;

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

// ==================== MISTRAL TEXT API CALL ====================
function callMistralTextAPI(messages, apiKey, model) {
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

// ==================== GROQ TEXT API CALL ====================
function callGroqTextAPI(messages, apiKey, model) {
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

// ==================== MISTRAL VISION API (Images, PDFs) ====================
function callMistralVisionAPI(fileBase64, mimeType, userQuestion, apiKey) {
    return new Promise((resolve, reject) => {
        let fileType = 'image_url';
        let fileField = 'image_url';
        
        if (mimeType === 'application/pdf') {
            fileType = 'document_url';
            fileField = 'document_url';
        } else if (mimeType.includes('image/')) {
            fileType = 'image_url';
            fileField = 'image_url';
        } else {
            reject(new Error(`Unsupported file type for vision: ${mimeType}`));
            return;
        }
        
        const prompt = `${PLATFORM_CONTEXT}\n\nAnalyze this file carefully. ${userQuestion || 'What is in this file? Extract and explain the content. If it contains questions, solve them step-by-step. If it contains math, use LaTeX formatting.'}`;
        
        const data = JSON.stringify({
            model: MISTRAL_MODELS.vision,
            messages: [
                {
                    role: "user",
                    content: [
                        { type: "text", text: prompt },
                        { type: fileType, [fileField]: `data:${mimeType};base64,${fileBase64}` }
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

// ==================== AUDIO TRANSCRIPTION (Whisper via Groq) ====================
async function transcribeAudio(audioBuffer, mimeType) {
    return new Promise((resolve, reject) => {
        const boundary = '----WebKitFormBoundary' + Math.random().toString(36).substring(2);
        let body = '';
        body += `--${boundary}\r\n`;
        body += `Content-Disposition: form-data; name="file"; filename="audio.${mimeType.split('/')[1] || 'webm'}"\r\n`;
        body += `Content-Type: ${mimeType}\r\n\r\n`;
        body += audioBuffer.toString('binary');
        body += `\r\n--${boundary}\r\n`;
        body += `Content-Disposition: form-data; name="model"\r\n\r\nwhisper-large-v3-turbo\r\n`;
        body += `--${boundary}--\r\n`;
        
        const options = {
            hostname: 'api.groq.com',
            path: '/openai/v1/audio/transcriptions',
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${GROQ_API_KEY}`,
                'Content-Type': `multipart/form-data; boundary=${boundary}`,
                'Content-Length': Buffer.byteLength(body, 'binary')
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
                        resolve(jsonResponse.text || 'Could not transcribe audio.');
                    }
                } catch (e) {
                    reject(e);
                }
            });
        });
        req.on('error', reject);
        req.write(body, 'binary');
        req.end();
    });
}

// ==================== WEB SEARCH (Tavily API) ====================
async function searchWeb(query) {
    return new Promise((resolve, reject) => {
        if (!TAVILY_API_KEY) {
            reject(new Error('Web search not configured. Add TAVILY_API_KEY to .env'));
            return;
        }
        
        const data = JSON.stringify({
            api_key: TAVILY_API_KEY,
            query: query,
            search_depth: "basic",
            max_results: 5,
            include_answer: true,
            include_raw_content: false
        });
        
        const options = {
            hostname: 'api.tavily.com',
            path: '/search',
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
                    const answer = jsonResponse.answer || '';
                    const results = jsonResponse.results || [];
                    const searchResults = results.map(r => `- ${r.title}: ${r.content}\n  Source: ${r.url}`).join('\n\n');
                    resolve({ answer, results: searchResults });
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

// ==================== TEXT PROCESSING WITH FALLBACK (Mistral → Groq) ====================
async function processWithFallback(messages, thinkMode = false, webSearchResults = null) {
    let systemPrompt = PLATFORM_CONTEXT;
    
    if (webSearchResults) {
        systemPrompt += `\n\nWEB SEARCH RESULTS:\n${webSearchResults}\n\nUse these search results to provide accurate, up-to-date information. Cite sources when possible.`;
    }
    
    if (thinkMode) {
        systemPrompt += `\n\nDEEP REASONING MODE: Provide EXTREMELY detailed step-by-step reasoning. Break down every step, explain your thought process, and be as thorough as possible. Think out loud before giving the final answer.`;
    }
    
    const fullMessages = [{ role: 'system', content: systemPrompt }, ...messages.slice(-15)];
    const errors = [];
    
    // Try Mistral models first (better rate limits)
    if (MISTRAL_API_KEY) {
        const mistralModelsToTry = [
            MISTRAL_MODELS.reasoning,
            MISTRAL_MODELS.fast,
            MISTRAL_MODELS.ultraFast,
            MISTRAL_MODELS.small1,
            MISTRAL_MODELS.small2,
            MISTRAL_MODELS.nemo
        ];
        
        for (const model of mistralModelsToTry) {
            try {
                console.log(`🔄 Trying Mistral: ${model}...`);
                const response = await callMistralTextAPI(fullMessages, MISTRAL_API_KEY, model);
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
            GROQ_MODELS.gemma2_9b
        ];
        
        for (const model of groqModelsToTry) {
            try {
                console.log(`🔄 Trying Groq: ${model}...`);
                const response = await callGroqTextAPI(fullMessages, GROQ_API_KEY, model);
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

// ==================== TEXT FILE PROCESSING ====================
function processTextFile(fileBuffer, fileType) {
    let content = fileBuffer.toString('utf-8');
    
    if (fileType === 'application/json') {
        try {
            const json = JSON.parse(content);
            content = JSON.stringify(json, null, 2);
        } catch (e) {
            // Keep as is if not valid JSON
        }
    } else if (fileType === 'text/html') {
        // Strip HTML tags for better analysis
        content = content.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').substring(0, 10000);
    }
    
    return content.substring(0, 10000); // Limit to 10k chars
}

// ==================== EXPRESS ROUTES ====================

// ==================== TEXT CHAT ENDPOINT ====================
router.post('/chat', protect, checkPremiumAccess, async (req, res) => {
    try {
        const { message, conversationId, thinkMode, webSearch } = req.body;
        
        if (!message || !message.trim()) {
            return res.status(400).json({ error: 'Message is required' });
        }

        const convId = conversationId || req.user._id.toString();
        const history = getUserHistory(convId);
        
        let context = message;
        let searchResults = null;
        
        // Add web search results if requested
        if (webSearch && TAVILY_API_KEY) {
            try {
                console.log(`🌐 Performing web search for: ${message}`);
                const searchData = await searchWeb(message);
                searchResults = searchData.results;
                if (searchData.answer) {
                    context = `Question: ${message}\n\nSearch Answer: ${searchData.answer}\n\nSources:\n${searchResults}`;
                } else {
                    context = `Question: ${message}\n\nWeb Search Results:\n${searchResults}\n\nBased on these search results, provide a comprehensive answer.`;
                }
                console.log(`✅ Web search completed`);
            } catch (e) {
                console.log('Web search failed:', e.message);
            }
        }

        history.push({ role: 'user', content: context });
        
        console.log(`🤖 Chat request - ThinkMode: ${thinkMode}, WebSearch: ${webSearch}`);
        
        const { response, modelUsed, provider } = await processWithFallback(history, thinkMode, searchResults);
        
        history.push({ role: 'assistant', content: response });
        
        // Keep only last 50 messages per conversation
        if (history.length > 50) {
            history.splice(0, history.length - 50);
        }
        
        res.json({ 
            success: true, 
            response: response, 
            conversationId: convId,
            modelUsed: modelUsed,
            provider: provider,
            webSearchUsed: webSearch && !!searchResults
        });
        
    } catch (error) {
        console.error('AI chat error:', error.message);
        res.status(500).json({ error: 'Failed to get AI response. Please try again.' });
    }
});

// ==================== MULTI-MODAL FILE ANALYSIS ENDPOINT ====================
router.post('/analyze', protect, checkPremiumAccess, upload.single('file'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }
        
        const { question, thinkMode } = req.body;
        const fileBuffer = req.file.buffer;
        const mimeType = req.file.mimetype;
        const fileName = req.file.originalname;
        
        let analysis = '';
        let provider = '';
        let modelUsed = '';
        
        console.log(`📁 File analysis request - Type: ${mimeType}, Name: ${fileName}`);
        
        // Handle different file types
        if (mimeType.includes('image/')) {
            // Images - use Mistral Vision
            const fileBase64 = fileBuffer.toString('base64');
            analysis = await callMistralVisionAPI(fileBase64, mimeType, question || 'Analyze this image', MISTRAL_API_KEY);
            provider = 'Mistral Pixtral';
            modelUsed = MISTRAL_MODELS.vision;
            
        } else if (mimeType === 'application/pdf') {
            // PDFs - use Mistral Vision
            const fileBase64 = fileBuffer.toString('base64');
            analysis = await callMistralVisionAPI(fileBase64, mimeType, question || 'Analyze this PDF document', MISTRAL_API_KEY);
            provider = 'Mistral Pixtral';
            modelUsed = MISTRAL_MODELS.vision;
            
        } else if (mimeType.includes('audio/')) {
            // Audio files - transcribe with Whisper
            const transcription = await transcribeAudio(fileBuffer, mimeType);
            const prompt = question || 'Summarize this audio transcription and provide key insights';
            const messages = [{ role: 'user', content: `Audio transcription: ${transcription}\n\n${prompt}` }];
            const result = await processWithFallback(messages, thinkMode);
            analysis = result.response;
            provider = result.provider;
            modelUsed = result.modelUsed;
            
        } else if (mimeType.includes('video/')) {
            // Video files - extract metadata (full video analysis would require more processing)
            analysis = `Video file: ${fileName}\nSize: ${(fileBuffer.length / 1024 / 1024).toFixed(2)} MB\nType: ${mimeType}\n\nFor detailed video analysis, please provide a transcript or describe the video content. ${question || ''}`;
            const messages = [{ role: 'user', content: analysis }];
            const result = await processWithFallback(messages, thinkMode);
            analysis = result.response;
            provider = result.provider;
            modelUsed = result.modelUsed;
            
        } else if (mimeType.includes('text/') || mimeType === 'application/json' || mimeType === 'text/html') {
            // Text files, JSON, HTML - extract content
            const fileContent = processTextFile(fileBuffer, mimeType);
            const prompt = question || 'Analyze this text file and provide key insights, summary, and answer any questions based on its content.';
            const messages = [{ role: 'user', content: `File content:\n${fileContent}\n\n${prompt}` }];
            const result = await processWithFallback(messages, thinkMode);
            analysis = result.response;
            provider = result.provider;
            modelUsed = result.modelUsed;
            
        } else {
            // Unsupported file types
            analysis = `File type ${mimeType} received but not fully supported yet. ${question || 'Please describe what you need help with.'}`;
            const messages = [{ role: 'user', content: analysis }];
            const result = await processWithFallback(messages, thinkMode);
            analysis = result.response;
            provider = result.provider;
            modelUsed = result.modelUsed;
        }
        
        res.json({ 
            success: true, 
            analysis: analysis,
            fileName: fileName,
            fileType: mimeType,
            provider: provider,
            modelUsed: modelUsed
        });
        
    } catch (error) {
        console.error('File analysis error:', error.message);
        res.status(500).json({ error: 'Failed to analyze file: ' + error.message });
    }
});

// ==================== AUDIO TRANSCRIPTION DIRECT ENDPOINT ====================
router.post('/transcribe', protect, checkPremiumAccess, upload.single('audio'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No audio file provided' });
        }
        
        if (!GROQ_API_KEY) {
            return res.status(500).json({ error: 'Audio transcription not configured. Please set GROQ_API_KEY.' });
        }
        
        const fileBuffer = req.file.buffer;
        const mimeType = req.file.mimetype;
        
        console.log(`🎤 Audio transcription request - Type: ${mimeType}`);
        
        const transcription = await transcribeAudio(fileBuffer, mimeType);
        
        res.json({ 
            success: true, 
            transcription: transcription,
            fileName: req.file.originalname,
            fileType: mimeType
        });
        
    } catch (error) {
        console.error('Transcription error:', error.message);
        res.status(500).json({ error: 'Failed to transcribe audio: ' + error.message });
    }
});

// ==================== WEB SEARCH DIRECT ENDPOINT ====================
router.post('/search', protect, checkPremiumAccess, async (req, res) => {
    try {
        const { query } = req.body;
        
        if (!query) {
            return res.status(400).json({ error: 'Search query is required' });
        }
        
        if (!TAVILY_API_KEY) {
            return res.status(500).json({ error: 'Web search not configured. Please set TAVILY_API_KEY.' });
        }
        
        console.log(`🌐 Web search request: ${query}`);
        
        const searchData = await searchWeb(query);
        
        res.json({ 
            success: true, 
            answer: searchData.answer,
            results: searchData.results,
            query: query
        });
        
    } catch (error) {
        console.error('Web search error:', error.message);
        res.status(500).json({ error: 'Failed to perform web search: ' + error.message });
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
router.get('/models', protect, async (req, res) => {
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
        defaultTextModel: MISTRAL_MODELS.reasoning,
        defaultVisionModel: MISTRAL_MODELS.vision,
        providers: {
            primary: 'Mistral AI',
            fallback: 'Groq',
            mistralConfigured: !!MISTRAL_API_KEY,
            groqConfigured: !!GROQ_API_KEY,
            tavilyConfigured: !!TAVILY_API_KEY
        },
        features: ['Text Chat', 'Image Analysis', 'PDF Analysis', 'Audio Transcription', 'Web Search', 'File Upload', 'Deep Reasoning']
    });
});

router.get('/health', async (req, res) => {
    res.json({ 
        status: 'ready', 
        provider: 'FrancisTech AI (Mistral + Groq with Fallback)',
        mistralConfigured: !!MISTRAL_API_KEY,
        groqConfigured: !!GROQ_API_KEY,
        tavilyConfigured: !!TAVILY_API_KEY,
        mistralModelsCount: Object.keys(MISTRAL_MODELS).length,
        groqModelsCount: Object.keys(GROQ_MODELS).length,
        features: ['Text Chat', 'Image Analysis', 'PDF Analysis', 'Audio Transcription', 'Video Processing', 'HTML/Text Files', 'Web Search', 'Code Formatting', 'Math with LaTeX', 'Deep Reasoning Mode'],
        endpoints: {
            chat: '/api/ai/chat',
            analyze: '/api/ai/analyze',
            transcribe: '/api/ai/transcribe',
            search: '/api/ai/search',
            conversations: '/api/ai/conversations'
        }
    });
});

module.exports = router;
