const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const protect = auth.protect;
const multer = require('multer');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } }); // 50MB limit
const https = require('https');
const User = require('../models/User');

// API Keys
const GROQ_API_KEY = process.env.GROQ_API_KEY;
const MISTRAL_API_KEY = process.env.MISTRAL_API_KEY;
const TAVILY_API_KEY = process.env.TAVILY_API_KEY; // For web search

// ==================== ALL MISTRAL MODELS ====================
const MISTRAL_MODELS = {
    reasoning: "mistral-large-2512",
    fast: "ministral-8b-2512",
    ultraFast: "ministral-3b-2512",
    vision: "pixtral-large-latest",
    embedding: "mistral-embed-2312",
    code: "codestral-2508",
    moderation1: "mistral-moderation-2411",
    moderation2: "mistral-moderation-2603",
    small1: "mistral-small-2506",
    small2: "mistral-small-2603",
    nemo: "open-mistral-nemo"
};

// ==================== ALL GROQ MODELS ====================
const GROQ_MODELS = {
    llama3_70b: "llama-3.3-70b-versatile",
    llama3_8b: "llama-3.1-8b-instant",
    mixtral_8x7b: "mixtral-8x7b-32768",
    qwen_2_5_72b: "qwen-2.5-72b",
    deepseek_r1: "deepseek-r1-distill-qwen-32b",
    gemma2_9b: "gemma2-9b-it"
};

// ==================== PLATFORM CONTEXT ====================
const PLATFORM_CONTEXT = `You are an AI Study Tutor for OAU Exam CBT Practice. Help students with academics, problem-solving, and exam preparation.

CAPABILITIES:
- Analyze images, PDFs, documents, audio (transcribed), video (transcribed)
- Extract text from uploaded files
- Solve math problems with step-by-step LaTeX
- Write and explain code
- Search the web when webSearch=true
- Provide clear, educational responses

FORMATTING:
- Use $$ for display math, $ for inline math
- Use \`\`\` for code blocks
- Be helpful and thorough`;

// ==================== WEB SEARCH FUNCTION ====================
async function searchWeb(query) {
    return new Promise((resolve, reject) => {
        if (!TAVILY_API_KEY) {
            reject(new Error('Web search not configured. Add TAVILY_API_KEY.'));
            return;
        }
        
        const data = JSON.stringify({
            api_key: TAVILY_API_KEY,
            query: query,
            search_depth: "basic",
            max_results: 5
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
                    const results = jsonResponse.results || [];
                    const searchResults = results.map(r => `- ${r.title}: ${r.content}\nSource: ${r.url}`).join('\n\n');
                    resolve(searchResults);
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
async function transcribeAudio(audioBase64, mimeType) {
    return new Promise((resolve, reject) => {
        // Convert base64 to buffer for Groq Whisper
        const audioBuffer = Buffer.from(audioBase64, 'base64');
        
        const boundary = '----WebKitFormBoundary' + Math.random().toString(36).substring(2);
        let body = '';
        body += `--${boundary}\r\n`;
        body += `Content-Disposition: form-data; name="file"; filename="audio.${mimeType.split('/')[1] || 'webm'}"\r\n`;
        body += `Content-Type: ${mimeType}\r\n\r\n`;
        body += audioBuffer.toString('binary');
        body += `\r\n--${boundary}\r\n`;
        body += `Content-Disposition: form-data; name="model"\r\n\r\nwhisper-large-v3\r\n`;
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
                    resolve(jsonResponse.text || 'Could not transcribe audio.');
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

// ==================== MISTRAL VISION API (Images, PDFs, Documents) ====================
function callMistralVision(fileBase64, mimeType, userQuestion, apiKey) {
    return new Promise((resolve, reject) => {
        let fileType = 'image_url';
        let fileField = 'image_url';
        
        // Determine file type for Mistral
        if (mimeType === 'application/pdf') {
            fileType = 'document_url';
            fileField = 'document_url';
        } else if (mimeType.includes('image/')) {
            fileType = 'image_url';
            fileField = 'image_url';
        } else if (mimeType.includes('text/')) {
            // For text files, just use the content directly
            const textContent = Buffer.from(fileBase64, 'base64').toString('utf-8');
            resolve(textContent);
            return;
        } else {
            // Unsupported file type
            reject(new Error(`Unsupported file type: ${mimeType}`));
            return;
        }
        
        const prompt = `${PLATFORM_CONTEXT}\n\nAnalyze this file carefully. ${userQuestion || 'What is in this file? Extract and explain the content. If it contains questions, solve them step-by-step.'}`;
        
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
                        reject(new Error(jsonResponse.error.message || 'Mistral API error'));
                    } else {
                        resolve(jsonResponse.choices?.[0]?.message?.content || 'Could not analyze file.');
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

// ==================== TEXT CHAT WITH FALLBACK ====================
async function callWithFallback(messages, thinkMode = false) {
    let systemPrompt = PLATFORM_CONTEXT;
    if (thinkMode) {
        systemPrompt += `\n\nDEEP REASONING MODE: Provide extremely detailed step-by-step reasoning.`;
    }
    
    const fullMessages = [{ role: 'system', content: systemPrompt }, ...messages.slice(-15)];
    
    // Try Mistral first
    if (MISTRAL_API_KEY) {
        const mistralModels = [MISTRAL_MODELS.reasoning, MISTRAL_MODELS.fast, MISTRAL_MODELS.ultraFast];
        for (const model of mistralModels) {
            try {
                const response = await callMistralText(fullMessages, MISTRAL_API_KEY, model);
                return { response, modelUsed: model, provider: 'Mistral' };
            } catch (e) { console.log(`Mistral ${model} failed:`, e.message); }
        }
    }
    
    // Try Groq as fallback
    if (GROQ_API_KEY) {
        const groqModels = [GROQ_MODELS.llama3_70b, GROQ_MODELS.mixtral_8x7b, GROQ_MODELS.qwen_2_5_72b];
        for (const model of groqModels) {
            try {
                const response = await callGroqText(fullMessages, GROQ_API_KEY, model);
                return { response, modelUsed: model, provider: 'Groq' };
            } catch (e) { console.log(`Groq ${model} failed:`, e.message); }
        }
    }
    
    throw new Error('All AI models failed');
}

function callMistralText(messages, apiKey, model) {
    return new Promise((resolve, reject) => {
        const data = JSON.stringify({ model, messages, temperature: 0.7, max_tokens: 4096 });
        const options = {
            hostname: 'api.mistral.ai',
            path: '/v1/chat/completions',
            method: 'POST',
            headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' }
        };
        const req = https.request(options, (res) => {
            let responseData = '';
            res.on('data', chunk => responseData += chunk);
            res.on('end', () => {
                try {
                    const json = JSON.parse(responseData);
                    resolve(json.choices[0].message.content);
                } catch (e) { reject(e); }
            });
        });
        req.on('error', reject);
        req.write(data);
        req.end();
    });
}

function callGroqText(messages, apiKey, model) {
    return new Promise((resolve, reject) => {
        const data = JSON.stringify({ messages, model, temperature: 0.7, max_tokens: 4096 });
        const options = {
            hostname: 'api.groq.com',
            path: '/openai/v1/chat/completions',
            method: 'POST',
            headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' }
        };
        const req = https.request(options, (res) => {
            let responseData = '';
            res.on('data', chunk => responseData += chunk);
            res.on('end', () => {
                try {
                    const json = JSON.parse(responseData);
                    resolve(json.choices[0].message.content);
                } catch (e) { reject(e); }
            });
        });
        req.on('error', reject);
        req.write(data);
        req.end();
    });
}

// ==================== EXPRESS ROUTES ====================
router.post('/chat', protect, async (req, res) => {
    try {
        const { message, conversationId, thinkMode, webSearch } = req.body;
        if (!message) return res.status(400).json({ error: 'Message required' });
        
        let context = message;
        
        // Add web search results if requested
        if (webSearch && TAVILY_API_KEY) {
            try {
                const searchResults = await searchWeb(message);
                context = `Web search results for "${message}":\n${searchResults}\n\nBased on these search results, answer: ${message}`;
            } catch (e) { console.log('Search failed:', e.message); }
        }
        
        const history = []; // Would load from DB in production
        history.push({ role: 'user', content: context });
        
        const { response, modelUsed, provider } = await callWithFallback(history, thinkMode);
        history.push({ role: 'assistant', content: response });
        
        res.json({ success: true, response, modelUsed, provider });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== MULTI-MODAL FILE ANALYSIS ====================
router.post('/analyze', protect, upload.single('file'), async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
        
        const { question, thinkMode } = req.body;
        const fileBase64 = req.file.buffer.toString('base64');
        const mimeType = req.file.mimetype;
        const fileName = req.file.originalname;
        
        let fileContent = '';
        let analysis = '';
        
        // Handle different file types
        if (mimeType.includes('image/') || mimeType === 'application/pdf') {
            // Use Mistral Vision
            analysis = await callMistralVision(fileBase64, mimeType, question || 'Analyze this file', MISTRAL_API_KEY);
        } else if (mimeType.includes('audio/')) {
            // Transcribe audio
            const transcription = await transcribeAudio(fileBase64, mimeType);
            analysis = `Transcribed audio: ${transcription}\n\nBased on this transcript: ${question || 'Summarize the content'}`;
            const { response } = await callWithFallback([{ role: 'user', content: analysis }], thinkMode);
            analysis = response;
        } else if (mimeType.includes('video/')) {
            // For video, extract metadata or use transcription if available
            analysis = `Video file: ${fileName}. For video analysis, please provide a description or upload a transcript.`;
        } else if (mimeType.includes('text/') || mimeType === 'application/json') {
            // Text files - read directly
            fileContent = req.file.buffer.toString('utf-8');
            analysis = `File content:\n${fileContent.substring(0, 5000)}\n\n${question || 'Analyze this content'}`;
            const { response } = await callWithFallback([{ role: 'user', content: analysis }], thinkMode);
            analysis = response;
        } else if (mimeType.includes('html')) {
            // HTML files
            fileContent = req.file.buffer.toString('utf-8');
            // Strip HTML tags for better analysis
            const textContent = fileContent.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').substring(0, 5000);
            analysis = `HTML file content (text extracted):\n${textContent}\n\n${question || 'Analyze this HTML content'}`;
            const { response } = await callWithFallback([{ role: 'user', content: analysis }], thinkMode);
            analysis = response;
        } else {
            analysis = `File type ${mimeType} received. ${question || 'Please describe what you need help with.'}`;
        }
        
        res.json({ success: true, analysis, fileName, fileType: mimeType });
    } catch (error) {
        console.error('File analysis error:', error);
        res.status(500).json({ error: error.message });
    }
});

// ==================== AUDIO TRANSCRIPTION DIRECT ====================
router.post('/transcribe', protect, upload.single('audio'), async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ error: 'No audio file' });
        
        const audioBase64 = req.file.buffer.toString('base64');
        const mimeType = req.file.mimetype;
        
        const transcription = await transcribeAudio(audioBase64, mimeType);
        res.json({ success: true, transcription });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== WEB SEARCH ENDPOINT ====================
router.post('/search', protect, async (req, res) => {
    try {
        const { query } = req.body;
        if (!query) return res.status(400).json({ error: 'Query required' });
        
        const results = await searchWeb(query);
        res.json({ success: true, results });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== HEALTH CHECK ====================
router.get('/health', (req, res) => {
    res.json({
        status: 'ready',
        features: ['Text Chat', 'Image Analysis', 'PDF Analysis', 'Audio Transcription', 'Web Search', 'File Upload'],
        models: { mistral: Object.keys(MISTRAL_MODELS), groq: Object.keys(GROQ_MODELS) },
        config: { mistral: !!MISTRAL_API_KEY, groq: !!GROQ_API_KEY, tavily: !!TAVILY_API_KEY }
    });
});

module.exports = router;
