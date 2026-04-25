require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');

async function fix() {
    await mongoose.connect(process.env.MONGODB_URI);
    
    const users = await User.find({ 'scores.0': { $exists: true } });
    let fixed = 0;
    
    for (const user of users) {
        let changed = false;
        
        user.scores.forEach(s => {
            if (s.percentage === undefined || s.percentage === null) {
                s.percentage = s.totalQuestions > 0 ? Math.round((s.score / s.totalQuestions) * 100) : 0;
                changed = true;
            }
        });
        
        if (changed) {
            await user.save();
            fixed++;
            console.log('Fixed:', user.username);
        }
    }
    
    console.log(`\nFixed ${fixed} users`);
    await mongoose.connection.close();
}

fix();
