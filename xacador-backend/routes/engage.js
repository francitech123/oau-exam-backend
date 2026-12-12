const express = require('express');
const User = require('../models/User');
const { Report, HiddenQuestion, Rating, SupportTicket } = require('../models/Social');
const store = require('../services/store');
const { protect } = require('../middleware/auth');

const router = express.Router();
const DAY = 24 * 3600 * 1000;

// Report a bad question or course, and say what is wrong. 3 different students hide a question.
router.post('/report', protect, async (req, res) => {
  try {
    const kind = req.body.kind === 'course' ? 'course' : 'question';
    const reason = String(req.body.reason || '').trim().slice(0, 500);
    if (reason.length < 5) return res.status(400).json({ error: 'Please say what is wrong (at least a few words)' });
    let refId, courseKey;
    if (kind === 'question') {
      const q = store.getQuestion(String(req.body.questionId || ''));
      if (!q) return res.status(404).json({ error: 'Question not found' });
      refId = q.id; courseKey = store.keyOfId(q.id);
    } else {
      const c = store.getCourse(String(req.body.courseKey || ''));
      if (!c) return res.status(404).json({ error: 'Course not found' });
      refId = courseKey = c.courseKey;
    }
    if (await Report.exists({ user: req.user._id, kind, refId, status: 'open' })) return res.json({ success: true });
    if (await Report.countDocuments({ user: req.user._id, createdAt: { $gte: new Date(Date.now() - DAY) } }) >= 30) return res.status(429).json({ error: 'Daily report limit reached' });
    await Report.create({ user: req.user._id, kind, refId, courseKey, reason });
    if (kind === 'question') {
      const distinct = (await Report.distinct('user', { kind: 'question', refId, status: 'open' })).length;
      if (distinct >= 3) { await HiddenQuestion.updateOne({ questionId: refId }, { $set: { courseKey, reason: 'Reported by several students' } }, { upsert: true }); store.setHidden((await HiddenQuestion.find().select('questionId').lean()).map(h => h.questionId)); }
    }
    res.json({ success: true });
  } catch (e) { console.error('report', e); res.status(500).json({ error: 'Could not send the report' }); }
});

router.post('/rate', protect, async (req, res) => {
  const stars = parseInt(req.body.stars, 10);
  if (!(stars >= 1 && stars <= 5)) return res.status(400).json({ error: 'Choose 1 to 5 stars' });
  if (!store.getCourse(String(req.body.courseKey || ''))) return res.status(404).json({ error: 'Course not found' });
  await Rating.updateOne({ user: req.user._id, courseKey: req.body.courseKey }, { $set: { stars, comment: String(req.body.comment || '').slice(0, 300), createdAt: new Date() } }, { upsert: true });
  res.json({ success: true });
});

// Support: "this course is not here", wrong information, bugs. Only admins add courses and questions.
router.post('/support', protect, async (req, res) => {
  const subject = String(req.body.subject || '').trim().slice(0, 120), message = String(req.body.message || '').trim().slice(0, 1000);
  if (subject.length < 3 || message.length < 5) return res.status(400).json({ error: 'Add a short subject and a few words of detail' });
  if (await SupportTicket.countDocuments({ user: req.user._id, createdAt: { $gte: new Date(Date.now() - DAY) } }) >= 5) return res.status(429).json({ error: 'Daily limit reached. Try again tomorrow.' });
  const type = ['missing-course', 'wrong-info', 'bug', 'other'].includes(req.body.type) ? req.body.type : 'other';
  await SupportTicket.create({ user: req.user._id, type, subject, message });
  res.status(201).json({ success: true, message: 'Sent. An admin will look at it.' });
});
router.get('/support/mine', protect, async (req, res) => res.json({ tickets: await SupportTicket.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(30).select('type subject status reply createdAt').lean() }));

router.get('/referral', protect, async (req, res) => {
  const code = req.user.referralLink || '';
  const base = (process.env.FRONTEND_URL || '').replace(/\/+$/, '');
  res.json({ code, url: code ? `${base}/auth.html?ref=${encodeURIComponent(code)}` : '', referred: req.user.referralCount || 0 });
});

module.exports = router;
