const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
require('dotenv').config();

// Import all routes
const authRoutes = require('./routes/auth');
const examRoutes = require('./routes/exams');
const testRoutes = require('./routes/tests');
const userRoutes = require('./routes/users');
const aiRoutes = require('./routes/ai');
const notificationRoutes = require('./routes/notifications');
const leaderboardRoutes = require('./routes/leaderboard');
const commentRoutes = require('./routes/comments');
const adminRoutes = require('./routes/admin');
const scoresRoutes = require('./routes/scores');
const adminAuthRoutes = require('./routes/adminAuth');
const chatRoutes = require('./routes/chat');
const adminPagesRoutes = require('./routes/adminPages');
const paymentRoutes = require('./routes/payment');
const accessRoutes = require('./routes/access');
const couponRoutes = require('./routes/coupons');


const app = express();

// ==================== TRUST PROXY ====================
app.set('trust proxy', 1);

// ==================== SECURITY ====================
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", "https://cdnjs.cloudflare.com", "https://fonts.googleapis.com"],
            scriptSrc: ["'self'", "'unsafe-inline'", "https://cdnjs.cloudflare.com", "https://cdn.jsdelivr.net", "https://js.paystack.co"],
            fontSrc: ["'self'", "https://cdnjs.cloudflare.com", "https://fonts.gstatic.com"],
            imgSrc: ["'self'", "data:", "https:", "blob:"],
            frameSrc: ["'self'", "https://chat.openai.com", "https://claude.ai", "https://checkout.paystack.com"],
            connectSrc: ["'self'", "https://api.paystack.co"]
        }
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" }
}));

app.use(cors({
    origin: [
        'https://oau-exam-cbt-practice.vercel.app',
        'https://oau-exam-plug.vercel.app',
        'http://localhost:5500',
        'http://127.0.0.1:5500',
        'http://localhost:3000'
    ],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-admin-token', 'x-admin-email', 'x-ceo-password']
}));

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 200 });
app.use('/api/', limiter);

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ==================== ROUTES ====================
app.use('/api/auth', authRoutes);
app.use('/api/exams', examRoutes);
app.use('/api/tests', testRoutes);
app.use('/api/users', userRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/leaderboard', leaderboardRoutes);
app.use('/api/comments', commentRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/scores', scoresRoutes);
app.use('/api/admin-auth', adminAuthRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/admin-pages', adminPagesRoutes);
app.use('/api/payment', paymentRoutes);
app.use('/api/access', accessRoutes);
app.use('/api/coupons', couponRoutes);

// ==================== HEALTH CHECK ====================
app.get('/api/health', (req, res) => {
    res.json({
        status: 'OK',
        timestamp: new Date().toISOString(),
        database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
        version: '2.0.0'
    });
});

// ==================== ROOT ====================
app.get('/', (req, res) => {
    res.json({ name: 'OAU Exam CBT Practice API', version: '2.0.0' });
});

// ==================== 404 ====================
app.use('*', (req, res) => {
    res.status(404).json({ error: 'Route not found' });
});

// ==================== ERROR HANDLER ====================
app.use((err, req, res, next) => {
    console.error('Server Error:', err.message);
    res.status(500).json({ error: 'Internal Server Error' });
});

// ==================== DATABASE ====================
const connectDB = async () => {
    try {
        await mongoose.connect(process.env.MONGODB_URI, {
            maxPoolSize: 10,
            serverSelectionTimeoutMS: 5000,
            socketTimeoutMS: 45000
        });
        console.log('✅ MongoDB connected');
    } catch (error) {
        console.error('❌ MongoDB error:', error.message);
        process.exit(1);
    }
};

// ==================== START ====================
const PORT = process.env.PORT || 5000;

connectDB().then(() => {
    app.listen(PORT, () => {
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log('🚀 OAU Exam CBT Practice API v2.0');
        console.log('📡 Port:', PORT);
        console.log('🔗 Health: /api/health');
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    });
});

// ==================== SHUTDOWN ====================
process.on('SIGTERM', async () => {
    console.log('Closing...');
    await mongoose.connection.close();
    process.exit(0);
});

process.on('SIGINT', async () => {
    console.log('Closing...');
    await mongoose.connection.close();
    process.exit(0);
});

module.exports = app;
