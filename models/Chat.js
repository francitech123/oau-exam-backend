const mongoose = require('mongoose');

const chatSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    userName: { type: String, required: true },
    userEmail: { type: String, default: '' },
    message: { type: String, required: true },
    reply: { type: String, default: '' },
    repliedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    repliedByName: { type: String, default: '' },
    status: { type: String, enum: ['pending', 'replied', 'closed'], default: 'pending' },
    category: { type: String, enum: ['general', 'complaint', 'question', 'suggestion', 'bug'], default: 'general' },
    createdAt: { type: Date, default: Date.now },
    repliedAt: { type: Date }
});

chatSchema.index({ user: 1, status: 1 });
chatSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Chat', chatSchema);
