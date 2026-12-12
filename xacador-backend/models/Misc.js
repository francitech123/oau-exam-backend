const mongoose = require('mongoose');
const { Schema } = mongoose;

// Cache of Nox AI explanations so popular questions cost one Groq call, not hundreds.
const AiCache = mongoose.model('AiCache', new Schema({
  key: { type: String, unique: true },
  text: String,
  createdAt: { type: Date, default: Date.now, index: { expires: 60 * 60 * 24 * 90 } }
}));

// user = null means broadcast to everyone.
const Notification = mongoose.model('Notification', new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  title: String,
  message: String,
  type: { type: String, default: 'info' },
  read: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now }
}, { collection: 'notifications' }));

module.exports = { AiCache, Notification };
