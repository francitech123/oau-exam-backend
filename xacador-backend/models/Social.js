const mongoose = require('mongoose');
const { Schema } = mongoose;

// A student's problem report on a question or a course.
const Report = mongoose.model('Report', new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  kind: { type: String, enum: ['question', 'course'], required: true },
  refId: { type: String, required: true, index: true },   // question id or courseKey
  courseKey: String,
  reason: { type: String, required: true, maxlength: 500 },
  status: { type: String, enum: ['open', 'dismissed', 'fixed'], default: 'open', index: true },
  createdAt: { type: Date, default: Date.now }
}));

// Questions hidden from practice until an admin fixes them in the JSON file or restores them.
const HiddenQuestion = mongoose.model('HiddenQuestion', new Schema({
  questionId: { type: String, unique: true },
  courseKey: String,
  reason: String,
  createdAt: { type: Date, default: Date.now }
}));

const Rating = mongoose.model('Rating', new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User' },
  courseKey: { type: String, index: true },
  stars: { type: Number, min: 1, max: 5, required: true },
  comment: { type: String, maxlength: 300 },
  createdAt: { type: Date, default: Date.now }
}));
Rating.schema.index({ user: 1, courseKey: 1 }, { unique: true });

// "This course is not here" and other help requests. Admins answer these.
const SupportTicket = mongoose.model('SupportTicket', new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  type: { type: String, enum: ['missing-course', 'wrong-info', 'bug', 'other'], default: 'other' },
  subject: { type: String, required: true, maxlength: 120 },
  message: { type: String, required: true, maxlength: 1000 },
  status: { type: String, enum: ['open', 'done'], default: 'open', index: true },
  reply: String,
  createdAt: { type: Date, default: Date.now }
}));

module.exports = { Report, HiddenQuestion, Rating, SupportTicket };
