const express = require('express');
const fs = require('fs');
const path = require('path');
const store = require('../services/store');
const { Rating } = require('../models/Social');
const { protect } = require('../middleware/auth');

const router = express.Router();
const file = n => { try { return JSON.parse(fs.readFileSync(path.join(store.DATA(), n), 'utf8')); } catch (e) { return {}; } };

// Public lists used by sign-up and onboarding.
router.get('/institutions', (req, res) => res.json({ institutions: file('institutions.json').institutions || [] }));
router.get('/faculties', (req, res) => res.json({ faculties: file('faculties.json').faculties || [] }));
router.get('/departments', (req, res) => res.json({ departments: file('departments.json').departments || [] }));

// Search all courses. level is 100..600. Results are grouped by course code; a group with
// more than one option means the code is used by different courses and the student must choose.
router.get('/search', protect, (req, res) => {
  const level = parseInt(req.query.level, 10);
  const q = String(req.query.q || '').slice(0, 60);
  res.json({ groups: store.search({ level: [100, 200, 300, 400, 500, 600].includes(level) ? level : undefined, q }) });
});

router.get('/course', protect, async (req, res) => {
  const c = store.getCourse(req.query.courseKey);
  if (!c) return res.status(404).json({ error: 'Course not found' });
  const counts = store.counts(c.courseKey);
  const [agg] = await Rating.aggregate([{ $match: { courseKey: c.courseKey } }, { $group: { _id: null, avg: { $avg: '$stars' }, n: { $sum: 1 } } }]);
  res.json({ course: {
    ...store.summary(c), topicsPlaceholder: !!c.topicsPlaceholder,
    rating: agg ? { average: Math.round(agg.avg * 10) / 10, count: agg.n } : null,
    topics: [...c.topics].sort((a, b) => a.order - b.order).map(t => ({ ...t, questionCount: (counts.byTopic || {})[t.topicId] || 0, textbooks: store.textbooks(c.courseKey, t.topicId) }))
  } });
});

module.exports = router;
