const express = require('express');
const User = require('../models/User');
const store = require('../services/store');
const { PracticeSession, TopicStat } = require('../models/Practice');
const { AiCache } = require('../models/Misc');
const nox = require('../services/nox');
const { protect } = require('../middleware/auth');

const router = express.Router();
const DAILY = () => parseInt(process.env.AI_DAILY_LIMIT || '30', 10);

// Per-student daily cap; cache hits do not use it.
async function useQuota(userId) {
  const today = new Date().toISOString().slice(0, 10);
  const u = await User.findOneAndUpdate({ _id: userId }, [
    { $set: { aiUsage: { day: today, count: { $cond: [{ $eq: ['$aiUsage.day', today] }, { $add: [{ $ifNull: ['$aiUsage.count', 0] }, 1] }, 1] } } } }
  ], { new: true, projection: { aiUsage: 1 } });
  return u.aiUsage.count <= DAILY();
}

function aiError(res, e) {
  if (e.status === 503) return res.status(503).json({ error: 'Nox is not available right now.' });
  if (e.status === 429) return res.status(429).json({ error: 'Nox is busy. Please try again in a minute.' });
  console.error('nox', e.message);
  return res.status(502).json({ error: 'Nox could not answer. Please try again.' });
}

// A student may only ask Nox about questions whose answer they have already seen
// (submitted attempt, or checked in study mode). Prevents using AI to read exam answers early.
async function canSee(userId, questionId) {
  return !!(await PracticeSession.exists({ user: userId, questionIds: String(questionId), $or: [{ submitted: true }, { checkedIds: String(questionId) }] }));
}

router.post('/explain', protect, async (req, res) => {
  try {
    const { questionId } = req.body;
    const q = store.getQuestion(String(questionId));
    if (!q) return res.status(404).json({ error: 'Question not found' });
    if (!(await canSee(req.user._id, q.id))) return res.status(403).json({ error: 'Finish the question first, then ask Nox.' });
    const choice = Number.isInteger(req.body.choice) ? req.body.choice : null;
    const variant = choice === null || choice === q.correctIndex ? 'c' : String(choice);
    const key = `explain:${q.id}:${variant}`;
    const hit = await AiCache.findOne({ key }).lean();
    if (hit) return res.json({ text: hit.text, cached: true });
    if (!(await useQuota(req.user._id))) return res.status(429).json({ error: `You have used your ${DAILY()} Nox answers for today. They reset tomorrow.`, limitReached: true });
    const text = await nox.explain(q, choice);
    await AiCache.updateOne({ key }, { $set: { text, createdAt: new Date() } }, { upsert: true });
    res.json({ text, cached: false });
  } catch (e) { aiError(res, e); }
});

router.post('/chat', protect, async (req, res) => {
  try {
    const { questionId, message, history } = req.body;
    if (!message || !String(message).trim()) return res.status(400).json({ error: 'Type a message' });
    if (!(await useQuota(req.user._id))) return res.status(429).json({ error: `You have used your ${DAILY()} Nox answers for today.`, limitReached: true });
    let text;
    if (questionId) {
      const q = store.getQuestion(String(questionId));
      if (!q) return res.status(404).json({ error: 'Question not found' });
      if (!(await canSee(req.user._id, q.id))) return res.status(403).json({ error: 'Finish the question first, then ask Nox.' });
      text = await nox.followUp(q, history, message);
    } else {
      text = await nox.ask(history, message);
    }
    res.json({ text });
  } catch (e) { aiError(res, e); }
});

// Short study plan from the student's weakest topics (counting is free; one AI call)
router.post('/study-plan', protect, async (req, res) => {
  try {
    const { courseKey } = req.body;
    const stats = await TopicStat.find({ user: req.user._id, courseKey, answered: { $gte: 5 } }).lean();
    const course = store.getCourse(courseKey);
    if (!course) return res.status(404).json({ error: 'Course not found' });
    const titles = Object.fromEntries(course.topics.map(t => [t.topicId, t.title]));
    const weak = stats.map(s => ({ title: titles[s.topicId] || s.topicId, answered: s.answered, accuracy: s.correct / s.answered })).sort((a, b) => a.accuracy - b.accuracy).slice(0, 4);
    if (!weak.length) return res.json({ text: 'Take a few more tests in this course and Nox will point out the topics to work on.', weak: [] });
    if (!(await useQuota(req.user._id))) return res.status(429).json({ error: 'Daily Nox limit reached.', limitReached: true });
    res.json({ text: await nox.studyNote(weak), weak });
  } catch (e) { aiError(res, e); }
});

module.exports = router;
