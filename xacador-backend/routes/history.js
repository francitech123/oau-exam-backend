const express = require('express');
const { Attempt, TopicStat } = require('../models/Practice');
const store = require('../services/store');
const { protect } = require('../middleware/auth');
const { weaknessFromStats } = require('../services/selector');

const router = express.Router();

// Small permanent summaries. Full review data is kept in the browser for 30 days.
router.get('/attempts', protect, async (req, res) => {
  const q = { user: req.user._id };
  if (req.query.courseKey) q.courseKey = req.query.courseKey;
  if (['test', 'exam', 'study'].includes(req.query.mode)) q.mode = req.query.mode;
  const list = await Attempt.find(q).sort({ createdAt: -1 }).limit(Math.min(parseInt(req.query.limit, 10) || 50, 200))
    .select('-questionIds').lean();
  res.json({ attempts: list });
});

// Re-fetch questions (with answers) for attempts whose local copy is gone: only wrong ones, from the cloud.
router.get('/attempts/:id/mistakes', protect, async (req, res) => {
  const a = await Attempt.findOne({ _id: req.params.id, user: req.user._id }).lean();
  if (!a) return res.status(404).json({ error: 'Attempt not found' });
  const qs = a.wrongQuestionIds.map(id => store.getQuestion(id)).filter(Boolean);
  res.json({ questions: qs.map(q => ({ id: q.id, topicId: q.topicId, text: q.text, images: q.images || [], options: q.options, correctIndex: q.correctIndex, explanation: q.explanation || '' })) });
});

router.get('/weak-topics', protect, async (req, res) => {
  const { courseKey } = req.query;
  if (!courseKey) return res.status(400).json({ error: 'courseKey required' });
  const stats = await TopicStat.find({ user: req.user._id, courseKey }).lean();
  const course = store.getCourse(courseKey);
  const titles = Object.fromEntries(((course && course.topics) || []).map(t => [t.topicId, t.title]));
  const weakness = weaknessFromStats(stats);
  const topics = stats.map(s => ({ topicId: s.topicId, title: titles[s.topicId] || s.topicId, answered: s.answered, correct: s.correct, accuracy: s.answered ? s.correct / s.answered : 0, weak: weakness[s.topicId] > 0.4 }))
    .sort((a, b) => a.accuracy - b.accuracy);
  res.json({ topics });
});

router.get('/overview', protect, async (req, res) => {
  const u = req.user;
  res.json({
    examsTaken: u.examsTaken, testsTaken: u.testsTaken, studySessions: u.studySessions,
    totalAnswered: u.totalAnswered, totalCorrect: u.totalCorrect,
    accuracy: u.totalAnswered ? Math.round((u.totalCorrect / u.totalAnswered) * 1000) / 10 : 0,
    averageScore: u.averageScore, currentStreak: u.currentStreak, longestStreak: u.longestStreak, totalStudyMinutes: u.totalStudyTime
  });
});

module.exports = router;
