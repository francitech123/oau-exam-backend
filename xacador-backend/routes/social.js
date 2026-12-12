const express = require('express');
const fs = require('fs');
const path = require('path');
const User = require('../models/User');
const { Notification } = require('../models/Misc');
const store = require('../services/store');
const { protect } = require('../middleware/auth');

const router = express.Router();
const instMap = () => { try { return Object.fromEntries(JSON.parse(fs.readFileSync(path.join(store.DATA(), 'institutions.json'), 'utf8')).institutions.map(i => [i.institutionId, i])); } catch (e) { return {}; } };

// Leaderboard shows each student's institution and rank. scope: national (default) or institution.
router.get('/leaderboard', protect, async (req, res) => {
  const me = req.user, inst = instMap();
  const q = { totalAnswered: { $gte: 10 } };
  if (req.query.scope === 'institution' && me.universityId && me.universityId !== 'other') q.universityId = me.universityId;
  const [list, mine] = await Promise.all([
    User.find(q).sort({ totalCorrect: -1, averageScore: -1 }).limit(50).select('fullName username universityId institutionOther totalCorrect averageScore currentStreak profilePicture').lean(),
    me.totalAnswered >= 10 ? User.countDocuments({ ...q, $or: [{ totalCorrect: { $gt: me.totalCorrect } }, { totalCorrect: me.totalCorrect, averageScore: { $gt: me.averageScore } }] }) : Promise.resolve(null)
  ]);
  const place = u => u.universityId === 'other' ? (u.institutionOther || 'Other') : ((inst[u.universityId] || {}).shortName || (inst[u.universityId] || {}).name || '');
  res.json({
    leaderboard: list.map((x, i) => ({ rank: i + 1, name: (x.fullName || x.username).split(' ').slice(0, 2).map((w, k) => (k ? w.charAt(0) + '.' : w)).join(' '), institution: place(x), institutionName: x.universityId === 'other' ? x.institutionOther : (inst[x.universityId] || {}).name || '', totalCorrect: x.totalCorrect, averageScore: x.averageScore, streak: x.currentStreak, you: String(x._id) === String(me._id) })),
    myRank: mine === null ? null : mine + 1
  });
});

router.get('/notifications', protect, async (req, res) => {
  const since = new Date(Date.now() - 60 * 24 * 3600 * 1000);
  const list = await Notification.find({ $or: [{ user: req.user._id }, { user: null }], createdAt: { $gte: since } }).sort({ createdAt: -1 }).limit(50).lean();
  res.json({ notifications: list });
});

router.post('/notifications/read', protect, async (req, res) => {
  await Notification.updateMany({ user: req.user._id, read: false }, { $set: { read: true } });
  res.json({ success: true });
});

module.exports = router;
