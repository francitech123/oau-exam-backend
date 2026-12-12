const express = require('express');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const multer = require('multer');
const Admin = require('../models/Admin');
const User = require('../models/User');
const { Attempt } = require('../models/Practice');
const { Notification } = require('../models/Misc');
const { Report, HiddenQuestion, SupportTicket } = require('../models/Social');
const { adminProtect, superOnly } = require('../middleware/auth');
const { checkBatch } = require('../services/batch');
const store = require('../services/store');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 }, fileFilter: (r, f, cb) => cb(null, /^image\/(png|jpe?g|webp|svg\+xml|gif)$/.test(f.mimetype)) });

router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  const admin = await Admin.findOne({ email: String(email || '').toLowerCase().trim() });
  if (!admin || !admin.active || !(await admin.comparePassword(password || ''))) return res.status(401).json({ error: 'Invalid email or password' });
  const token = jwt.sign({ id: admin._id, role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '12h' });
  res.json({ token, admin: { id: admin._id, name: admin.name, email: admin.email, role: admin.role } });
});

router.use(adminProtect);
router.get('/me', (req, res) => res.json({ admin: { id: req.admin._id, name: req.admin.name, email: req.admin.email, role: req.admin.role } }));

// ---------- Admin accounts (super only) ----------
router.get('/admins', superOnly, async (req, res) => res.json({ admins: await Admin.find().select('-password').lean() }));
router.post('/admins', superOnly, async (req, res) => {
  const { name, email, password, role } = req.body;
  if (!name || !email || !password || String(password).length < 10) return res.status(400).json({ error: 'Name, email and a password of 10+ characters are required' });
  try { const a = await Admin.create({ name, email, password, role: role === 'super' ? 'super' : 'reviewer' }); res.status(201).json({ id: a._id }); }
  catch (e) { res.status(400).json({ error: e.code === 11000 ? 'Email already used' : 'Could not create admin' }); }
});
router.patch('/admins/:id', superOnly, async (req, res) => {
  if (String(req.params.id) === String(req.admin._id)) return res.status(400).json({ error: 'You cannot change your own account here' });
  const upd = {};
  if (typeof req.body.active === 'boolean') upd.active = req.body.active;
  if (['super', 'reviewer'].includes(req.body.role)) upd.role = req.body.role;
  await Admin.updateOne({ _id: req.params.id }, { $set: upd });
  res.json({ success: true });
});

// ---------- Course lookup (read-only; the catalog is a file in the project) ----------
router.get('/courses', (req, res) => {
  const groups = store.search({ q: req.query.q, level: req.query.level, limit: 40 });
  res.json({ courses: groups.flatMap(g => g.options).map(o => ({ ...o, topics: (store.getCourse(o.courseKey).topics || []).map(t => ({ topicId: t.topicId, title: t.title })) })) });
});

// ---------- Question checkpoint (dry run). Nothing is saved: you get clean JSON to add to the course file. ----------
router.post('/questions/check', async (req, res) => {
  try {
    const { courseKey, questions } = req.body;
    if (!Array.isArray(questions) || !questions.length || questions.length > 200) return res.status(400).json({ error: 'Send 1 to 200 questions' });
    const out = await checkBatch(courseKey, questions, req.body.ai !== false);
    res.json(out);
  } catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : 'Check failed' }); }
});

// ---------- Reports from students ----------
router.get('/reports', async (req, res) => {
  const status = ['open', 'dismissed', 'fixed'].includes(req.query.status) ? req.query.status : 'open';
  const reports = await Report.find({ status }).sort({ createdAt: -1 }).limit(100).populate('user', 'username fullName').lean();
  res.json({ reports: reports.map(r => ({ ...r, question: r.kind === 'question' ? (() => { const q = store.getQuestion(r.refId); return q ? { text: q.text, options: q.options, correctIndex: q.correctIndex, explanation: q.explanation } : null; })() : null, hidden: r.kind === 'question' ? store.isHidden(r.refId) : false })) });
});
// action: dismiss | fixed (you corrected the JSON file) ; restore also un-hides the question
router.post('/reports/:id', async (req, res) => {
  const r = await Report.findById(req.params.id);
  if (!r) return res.status(404).json({ error: 'Not found' });
  const action = req.body.action;
  if (!['dismiss', 'fixed', 'hide', 'restore'].includes(action)) return res.status(400).json({ error: 'dismiss, fixed, hide or restore' });
  if (r.kind === 'question') {
    if (action === 'hide') await HiddenQuestion.updateOne({ questionId: r.refId }, { $set: { courseKey: r.courseKey, reason: 'Hidden by admin' } }, { upsert: true });
    if (action === 'restore' || action === 'fixed' || action === 'dismiss') {
      const open = await Report.countDocuments({ kind: 'question', refId: r.refId, status: 'open', _id: { $ne: r._id } });
      if (action !== 'dismiss' || !open) await HiddenQuestion.deleteOne({ questionId: r.refId });
    }
    store.setHidden((await HiddenQuestion.find().select('questionId').lean()).map(h => h.questionId));
  }
  if (action !== 'hide') await Report.updateMany({ kind: r.kind, refId: r.refId, status: 'open' }, { $set: { status: action === 'dismiss' ? 'dismissed' : 'fixed' } });
  res.json({ success: true });
});

// ---------- Support tickets ----------
router.get('/support', async (req, res) => {
  const status = req.query.status === 'done' ? 'done' : 'open';
  res.json({ tickets: await SupportTicket.find({ status }).sort({ createdAt: 1 }).limit(100).populate('user', 'username fullName email').lean() });
});
router.post('/support/:id', async (req, res) => {
  await SupportTicket.updateOne({ _id: req.params.id }, { $set: { status: 'done', reply: String(req.body.reply || '').slice(0, 500) } });
  res.json({ success: true });
});

// ---------- Announcements, stats, image upload ----------
router.post('/notify', superOnly, async (req, res) => {
  const { title, message } = req.body;
  if (!title || !message) return res.status(400).json({ error: 'Title and message required' });
  await Notification.create({ user: null, title, message, type: 'info' });
  res.json({ success: true });
});

router.get('/stats', async (req, res) => {
  const week = new Date(Date.now() - 7 * 24 * 3600 * 1000);
  const [users, newUsers, attempts, openReports, openSupport] = await Promise.all([
    User.estimatedDocumentCount(), User.countDocuments({ createdAt: { $gte: week } }), Attempt.countDocuments({ createdAt: { $gte: week } }),
    Report.countDocuments({ status: 'open' }), SupportTicket.countDocuments({ status: 'open' })
  ]);
  res.json({ users, newUsersThisWeek: newUsers, attemptsThisWeek: attempts, openReports, openSupport, catalogIsDraft: store.isDraft() });
});

// Returns an https link to paste into a question's "images" in the JSON file.
router.post('/upload-image', upload.single('image'), async (req, res) => {
  try {
    const { CLOUDINARY_CLOUD_NAME: cloud, CLOUDINARY_API_KEY: key, CLOUDINARY_API_SECRET: secret } = process.env;
    if (!cloud || !key || !secret) return res.status(503).json({ error: 'Image hosting is not configured' });
    if (!req.file) return res.status(400).json({ error: 'Choose a PNG, JPG, WEBP, GIF or SVG under 5MB' });
    const timestamp = Math.floor(Date.now() / 1000), folder = 'xacador/questions';
    const signature = crypto.createHash('sha1').update(`folder=${folder}&timestamp=${timestamp}${secret}`).digest('hex');
    const form = new FormData();
    form.append('file', new Blob([req.file.buffer], { type: req.file.mimetype }), req.file.originalname);
    form.append('api_key', key); form.append('timestamp', String(timestamp)); form.append('folder', folder); form.append('signature', signature);
    const r = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/upload`, { method: 'POST', body: form });
    const data = await r.json();
    if (!r.ok) return res.status(502).json({ error: 'Image upload failed' });
    res.json({ url: data.secure_url });
  } catch (e) { console.error('upload', e.message); res.status(500).json({ error: 'Image upload failed' }); }
});

module.exports = router;
