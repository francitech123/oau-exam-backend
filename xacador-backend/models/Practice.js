const mongoose = require('mongoose');
const { Schema } = mongoose;

// Active practice session (answers are NEVER sent to the browser before submit). Auto-deleted after 12h.
const PracticeSession = mongoose.model('PracticeSession', new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  mode: { type: String, enum: ['test', 'exam', 'study'], required: true },
  courseKey: String,
  courseTitle: String,
  topicId: String,
  questionIds: [String],
  timeLimitSec: { type: Number, default: 0 }, // 0 = no timer (study)
  submitted: { type: Boolean, default: false },
  checkedIds: [String],
  answers: { type: Schema.Types.Mixed, default: null },
  result: { type: Schema.Types.Mixed, default: null },
  startedAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, default: () => new Date(Date.now() + 12 * 3600 * 1000), index: { expires: 0 } }
}));

// Cloud summary of every attempt (small, kept permanently). Full review data lives in the
// student's browser (IndexedDB) for 30 days. questionIds lets the app re-fetch questions for "retry mistakes".
const Attempt = mongoose.model('Attempt', new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  mode: { type: String, enum: ['test', 'exam', 'study'] },
  courseKey: String,
  courseTitle: String,
  total: Number,
  correct: Number,
  percentage: Number,
  timeSpentSec: Number,
  timeLimitSec: Number,
  timedOut: { type: Boolean, default: false },
  questionIds: [String],
  wrongQuestionIds: [String],
  topicBreakdown: [{ _id: false, topicId: String, correct: Number, total: Number }],
  createdAt: { type: Date, default: Date.now }
}));
Attempt.schema.index({ user: 1, createdAt: -1 });

// Per-student, per-course, per-topic accuracy (plain counting, no AI cost). Drives weak-topic weighting.
const TopicStat = mongoose.model('TopicStat', new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User' },
  courseKey: String,
  topicId: String,
  answered: { type: Number, default: 0 },
  correct: { type: Number, default: 0 },
  updatedAt: { type: Date, default: Date.now }
}));
TopicStat.schema.index({ user: 1, courseKey: 1, topicId: 1 }, { unique: true });

module.exports = { PracticeSession, Attempt, TopicStat };
