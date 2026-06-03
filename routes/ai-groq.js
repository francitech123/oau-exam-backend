const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const https = require('https');

// In-memory storage for conversations (replace with database in production)
const conversations = new Map();

// Helper: Generate a unique ID
function generateId() {
    return Date.now().toString() + '_' + Math.random().toString(36).substring(2, 8);
}

// Helper: Make HTTPS request to Groq API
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
            
            res.on('data', (chunk) => {
                responseData += chunk;
            });
            
            res.on('end', () => {
                try {
                    const jsonResponse = JSON.parse(responseData);
                    if (jsonResponse.error) {
                        reject(new Error(jsonResponse.error.message));
                    } else if (jsonResponse.choices && jsonResponse.choices[0]) {
                        resolve(jsonResponse.choices[0].message.content);
                    } else {
                        reject(new Error('Invalid response from Groq API'));
                    }
                } catch (e) {
                    reject(e);
                }
            });
        });

        req.on('error', (error) => {
            reject(error);
        });

        req.write(data);
        req.end();
    });
}

// ==================== CHAT ENDPOINT ====================
router.post('/chat', protect, async (req, res) => {
    try {
        const { message, conversationId, thinkMode, searchMode } = req.body;
        
        if (!message) {
            return res.status(400).json({ error: 'Message is required' });
        }
        
        const apiKey = process.env.GROQ_API_KEY;
        if (!apiKey) {
            console.error('GROQ_API_KEY not set in environment variables');
            return res.status(500).json({ error: 'API configuration error' });
        }
        
        // Build system prompt based on mode
        let systemPrompt = `You are a helpful AI study assistant for university students.
        
Your responsibilities:
- Help students understand course concepts (Mathematics, Sciences, Arts, Engineering, Computer Science, etc.)
- Provide step-by-step solutions to problems
- Explain complex topics in simple terms
- Give examples and practice questions
- Be encouraging and supportive

Guidelines:
- For math problems, show all steps clearly
- For code, provide well-commented examples
- For definitions, give clear explanations with examples
- Be concise but thorough
- Use markdown for formatting (bold, lists, code blocks)
- Never mention that you are an AI or language model
- Just be a helpful study assistant`;

        if (thinkMode) {
            systemPrompt += `\n\nIMPORTANT: The user wants DEEP REASONING. Provide EXTREMELY detailed step-by-step analysis. Break down every concept thoroughly. Show all intermediate steps. Think through the problem carefully.`;
        }
        
        if (searchMode) {
            systemPrompt += `\n\nIMPORTANT: The user wants ACCURATE FACTUAL INFORMATION. Provide well-researched, accurate responses. Cite relevant information.`;
        }
        
        // Build messages array with history
        let messages = [{ role: "system", content: systemPrompt }];
        
        if (conversationId && conversations.has(conversationId)) {
            const history = conversations.get(conversationId);
            const recentHistory = history.slice(-10);
            messages.push(...recentHistory);
        }
        
        // Add current user message
        messages.push({ role: "user", content: message });
        
        console.log(`🤖 Sending request to Groq API... Mode: ${thinkMode ? 'Deep Think' : 'Normal'}`);
        
        // Call Groq API
        const response = await callGroqAPI(messages, apiKey);
        
        // Save to conversation history
        if (!conversationId) {
            const newId = generateId();
            conversations.set(newId, [
                { role: "user", content: message },
                { role: "assistant", content: response }
            ]);
            console.log(`✅ New conversation created: ${newId}`);
            res.json({ success: true, response, conversationId: newId });
        } else {
            const history = conversations.get(conversationId) || [];
            history.push({ role: "user", content: message });
            history.push({ role: "assistant", content: response });
            conversations.set(conversationId, history);
            console.log(`✅ Conversation updated: ${conversationId}`);
            res.json({ success: true, response, conversationId });
        }
        
    } catch (error) {
        console.error('❌ Groq API error:', error.message);
        
        if (error.message.includes('rate limit') || error.message.includes('429')) {
            res.status(429).json({ error: 'Rate limit reached. Please wait a moment before sending another message.' });
        } else {
            res.status(500).json({ error: 'Failed to generate response. Please try again.' });
        }
    }
});

// ==================== GET CONVERSATION HISTORY ====================
router.get('/conversation/:id', protect, async (req, res) => {
    try {
        const { id } = req.params;
        const conversation = conversations.get(id);
        
        if (!conversation) {
            return res.status(404).json({ error: 'Conversation not found' });
        }
        
        const messages = conversation.map(msg => ({
            role: msg.role,
            content: msg.content
        }));
        
        res.json({ success: true, messages });
    } catch (error) {
        console.error('Error fetching conversation:', error);
        res.status(500).json({ error: 'Failed to fetch conversation' });
    }
});

// ==================== GET ALL CONVERSATIONS ====================
router.get('/conversations', protect, async (req, res) => {
    try {
        const userConvs = [];
        
        for (const [id, messages] of conversations.entries()) {
            if (messages && messages.length > 0) {
                const firstUserMessage = messages.find(m => m.role === 'user');
                const title = firstUserMessage?.content?.substring(0, 30) || 'New Chat';
                userConvs.push({
                    id,
                    title: title + (title.length >= 30 ? '...' : ''),
                    createdAt: parseInt(id.split('_')[0])
                });
            }
        }
        
        userConvs.sort((a, b) => b.createdAt - a.createdAt);
        
        res.json({ success: true, conversations: userConvs.slice(0, 50) });
    } catch (error) {
        console.error('Error fetching conversations:', error);
        res.json({ success: true, conversations: [] });
    }
});

// ==================== DELETE CONVERSATION ====================
router.delete('/conversation/:id', protect, async (req, res) => {
    try {
        const { id } = req.params;
        
        if (conversations.has(id)) {
            conversations.delete(id);
            res.json({ success: true });
        } else {
            res.status(404).json({ error: 'Conversation not found' });
        }
    } catch (error) {
        console.error('Error deleting conversation:', error);
        res.status(500).json({ error: 'Failed to delete conversation' });
    }
});

// ==================== CREATE NEW CONVERSATION ====================
router.post('/new-conversation', protect, async (req, res) => {
    try {
        const newId = generateId();
        conversations.set(newId, []);
        res.json({ success: true, conversationId: newId });
    } catch (error) {
        console.error('Error creating conversation:', error);
        res.status(500).json({ error: 'Failed to create conversation' });
    }
});

// ==================== HEALTH CHECK ====================
router.get('/health', async (req, res) => {
    const apiKey = process.env.GROQ_API_KEY;
    res.json({ 
        status: 'OK', 
        provider: 'Groq',
        model: 'llama3-70b-8192',
        activeConversations: conversations.size,
        apiKeyConfigured: !!apiKey
    });
});

module.exports = router;
