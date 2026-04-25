require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');

async function check() {
    await mongoose.connect(process.env.MONGODB_URI);
    
    const users = await User.find({ 'scores.0': { $exists: true } }).limit(5);
    
    users.forEach(user => {
        console.log('\n👤', user.username);
        console.log('   Exams:', user.examsTaken);
        user.scores.forEach((s, i) => {
            console.log(`   Score ${i+1}:`, {
                course: s.course,
                score: s.score,
                total: s.totalQuestions,
                percentage: s.percentage,
                calculated: s.totalQuestions > 0 ? Math.round((s.score / s.totalQuestions) * 100) : 0
            });
        });
    });
    
    await mongoose.connection.close();
}

check();
