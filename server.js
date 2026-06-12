// Clear Mongoose model cache to force schema reload
delete mongoose.connection.models['User'];
delete mongoose.models['User'];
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
const notificationRoutes = require('./routes/notifications');
const leaderboardRoutes = require('./routes/leaderboard');
const commentRoutes = require('./routes/comments');
const adminRoutes = require('./routes/admin');
const scoresRoutes = require('./routes/scores');
const aiRoutes = require('./routes/ai');
const adminAuthRoutes = require('./routes/adminAuth');
const chatRoutes = require('./routes/chat');
const adminPagesRoutes = require('./routes/adminPages');
const paymentRoutes = require('./routes/payment');
const accessRoutes = require('./routes/access');
const couponRoutes = require('./routes/coupons');
const aiGroqRoutes = require('./routes/ai-groq');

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
        'http://localhost:3000',
        'http://localhost:5000'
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
app.use('/api/ai', aiGroqRoutes);

// ==================== HEALTH CHECK ====================
app.get('/api/health', (req, res) => {
    res.json({
        status: 'OK',
        timestamp: new Date().toISOString(),
        database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
        version: '2.0.0',
        routes: {
            auth: '/api/auth',
            exams: '/api/exams',
            tests: '/api/tests',
            users: '/api/users',
            ai: '/api/ai',
            notifications: '/api/notifications',
            leaderboard: '/api/leaderboard',
            comments: '/api/comments',
            admin: '/api/admin',
            scores: '/api/scores',
            adminAuth: '/api/admin-auth',
            chat: '/api/chat',
            adminPages: '/api/admin-pages',
            payment: '/api/payment',
            access: '/api/access',
            coupons: '/api/coupons',
        }
    });
});

// ==================== ROOT ====================
app.get('/', (req, res) => {
    res.json({ 
        name: 'OAU Exam CBT Practice API', 
        version: '2.0.0',
        status: 'running',
        endpoints: '/api/health for status'
    });
});

// ==================== 404 ====================
app.use('*', (req, res) => {
    res.status(404).json({ error: 'Route not found', path: req.originalUrl });
});

// ==================== ERROR HANDLER ====================
app.use((err, req, res, next) => {
    console.error('Server Error:', err.message);
    console.error('Stack:', err.stack);
    res.status(500).json({ error: 'Internal Server Error', message: err.message });
});

// ==================== DATABASE ====================
const connectDB = async () => {
    try {
        if (!process.env.MONGODB_URI) {
            throw new Error('MONGODB_URI is not defined in environment variables');
        }
        
        await mongoose.connect(process.env.MONGODB_URI, {
            maxPoolSize: 10,
            serverSelectionTimeoutMS: 5000,
            socketTimeoutMS: 45000,
            family: 4 // Use IPv4, skip trying IPv6
        });
        console.log('✅ MongoDB connected successfully');
        
        mongoose.connection.on('error', (err) => {
            console.error('❌ MongoDB connection error:', err.message);
        });
        
        mongoose.connection.on('disconnected', () => {
            console.log('⚠️ MongoDB disconnected');
        });
        
    } catch (error) {
        console.error('❌ MongoDB connection failed:', error.message);
        console.log('Retrying in 5 seconds...');
        setTimeout(connectDB, 5000);
    }
};
const connectDB = async () => {
    try {
        await mongoose.connect(process.env.MONGODB_URI, {
            maxPoolSize: 10,
            serverSelectionTimeoutMS: 5000,
            socketTimeoutMS: 45000
        });
        console.log('✅ MongoDB connected');
        
        // ==================== ONE-TIME SCHEMA MIGRATION ====================
    
        const usersCollection = db.collection('users');
        
        // Add missing fields to documents that don't have them
        const result = await usersCollection.updateMany(
            { verificationCode: { $exists: false } },
            { 
                $set: { 
                    verificationCode: '', 
                    verificationCodeExpiry: null, 
                    pendingSessionToken: '' 
                } 
            }
        );
        
        if (result.modifiedCount > 0) {
            console.log(`✅ Migrated ${result.modifiedCount} users with verification fields`);
        }
        
        // Also clear all sessions so everyone can login directly
        const clearResult = await usersCollection.updateMany(
            { sessionToken: { $ne: '' } },
            { 
                $set: { 
                    sessionToken: '', 
                    sessionExpiry: null,
                    verificationCode: '',
                    verificationCodeExpiry: null,
                    pendingSessionToken: ''
                } 
            }
        );
        
        if (clearResult.modifiedCount > 0) {
            console.log(`✅ Cleared ${clearResult.modifiedCount} active sessions`);
        }
        // ==================== END MIGRATION ====================
        
    } catch (error) {
        console.error('❌ MongoDB error:', error.message);
        process.exit(1);
    }
};

// ==================== START ====================
const PORT = process.env.PORT || 5000;

const startServer = async () => {
    await connectDB();
    
    app.listen(PORT, () => {
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log('🚀 OAU Exam CBT Practice API v2.0');
        console.log(`📡 Port: ${PORT}`);
        console.log(`🔗 Health: http://localhost:${PORT}/api/health`);
        console.log(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    });
};

startServer();

// ==================== SHUTDOWN ====================
const gracefulShutdown = async (signal) => {
    console.log(`\n⚠️ Received ${signal}, closing gracefully...`);
    
    try {
        await mongoose.connection.close();
        console.log('✅ MongoDB connection closed');
        process.exit(0);
    } catch (error) {
        console.error('❌ Error during shutdown:', error.message);
        process.exit(1);
    }
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
    console.error('❌ Uncaught Exception:', error);
    gracefulShutdown('uncaughtException');
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
    console.error('❌ Unhandled Rejection at:', promise, 'reason:', reason);
});

module.exports = app;
