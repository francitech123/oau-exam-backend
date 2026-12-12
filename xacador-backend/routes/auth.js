const express = require('express');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const User = require('../models/User');
const { Notification } = require('../models/Misc');
const { protect } = require('../middleware/auth');
const store = require('../services/store');

const router = express.Router();
const sign = (id, sessionToken) => jwt.sign({ id, sessionToken }, process.env.JWT_SECRET, { expiresIn: '365d' });
const LEVELS = ['100', '200', '300', '400', '500', '600', 'ND1', 'ND2', 'HND1', 'HND2', 'NCE1', 'NCE2', 'NCE3'];
const frontend = () => (process.env.FRONTEND_URL || '').replace(/\/+$/, '');
const referralUrl = code => (code ? `${frontend()}/auth.html?ref=${encodeURIComponent(code)}` : '');
const institutions = () => { try { return JSON.parse(fs.readFileSync(path.join(store.DATA(), 'institutions.json'), 'utf8')).institutions; } catch (e) { return []; } };

const publicUser = u => ({ ...u.toPublic(), referralUrl: referralUrl(u.referralLink) });

// first 3 letters of the name + random letters/digits, e.g. "fra-k7m2xq"
async function makeReferralCode(name) {
  const base = (String(name || '').toLowerCase().replace(/[^a-z]/g, '') + 'xxx').slice(0, 3);
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  for (let i = 0; i < 10; i++) {
    const rnd = Array.from(crypto.randomBytes(6), b => chars[b % chars.length]).join('');
    const code = `${base}-${rnd}`;
    if (!(await User.exists({ referralLink: code }))) return code;
  }
  return `${base}-${crypto.randomBytes(5).toString('hex')}`;
}

async function uniqueUsername(email) {
  const base = (email.split('@')[0].toLowerCase().replace(/[^a-z0-9_.]/g, '') || 'student').slice(0, 20);
  for (let i = 0; i < 8; i++) {
    const name = i === 0 ? base : base + Math.floor(100 + Math.random() * 900);
    if (!(await User.exists({ username: name }))) return name;
  }
  return base + crypto.randomBytes(3).toString('hex');
}

async function attachReferrer(user, ref) {
  if (!ref) return;
  const referrer = await User.findOne({ referralLink: String(ref).toLowerCase().slice(0, 40) }).select('_id');
  if (referrer && String(referrer._id) !== String(user._id)) user.referredBy = referrer._id;
}

async function finishAuth(res, user, status = 200) {
  const sessionToken = await user.createSession();
  res.status(status).json({ success: true, token: sign(user._id, sessionToken), user: publicUser(user), needsOnboarding: user.needsOnboarding() });
}

const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 120;

router.post('/register', async (req, res) => {
  try {
    const email = String(req.body.email || '').toLowerCase().trim(), password = String(req.body.password || '');
    if (!validEmail(email)) return res.status(400).json({ error: 'Enter a valid email address' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    if (await User.exists({ email })) return res.status(400).json({ error: 'This email is already registered. Try signing in.' });
    const user = new User({ email, username: await uniqueUsername(email), password, authProvider: 'password' });
    await attachReferrer(user, req.body.ref);
    await finishAuth(res, user, 201);
  } catch (e) {
    if (e.code === 11000) return res.status(400).json({ error: 'This email is already registered.' });
    console.error('register', e); res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

// Accepts email (new users) or username (existing users from the old app).
router.post('/login', async (req, res) => {
  try {
    const login = req.body.email || req.body.username || req.body.login, password = req.body.password;
    if (!login || !password) return res.status(400).json({ error: 'Enter your email and password' });
    const user = await User.findByLogin(login);
    if (!user || user.authProvider === 'google' && !user.password || !(await user.comparePassword(password))) return res.status(401).json({ error: 'Invalid email or password' });
    await finishAuth(res, user);
  } catch (e) { console.error('login', e); res.status(500).json({ error: 'Login failed. Please try again.' }); }
});

// Google sign-in. The browser sends the Google ID token ("credential"); we verify it with Google.
router.post('/google', async (req, res) => {
  try {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) return res.status(503).json({ error: 'Google sign-in is not set up yet' });
    let OAuth2Client;
    try { ({ OAuth2Client } = require('google-auth-library')); } catch (e) { return res.status(503).json({ error: 'Google sign-in is unavailable' }); }
    const ticket = await new OAuth2Client(clientId).verifyIdToken({ idToken: String(req.body.credential || ''), audience: clientId });
    const p = ticket.getPayload();
    if (!p || !p.email || p.email_verified === false) return res.status(401).json({ error: 'Google account could not be verified' });
    const email = p.email.toLowerCase();
    let user = await User.findOne({ $or: [{ googleId: p.sub }, { email }] });
    let created = false;
    if (!user) {
      user = new User({ email, username: await uniqueUsername(email), password: crypto.randomBytes(24).toString('hex'), googleId: p.sub, authProvider: 'google', fullName: p.name || '', profilePicture: p.picture || '', hasProfilePicture: !!p.picture });
      await attachReferrer(user, req.body.ref); created = true;
    } else if (!user.googleId) { user.googleId = p.sub; }
    await finishAuth(res, user, created ? 201 : 200);
  } catch (e) { console.error('google', e.message); res.status(401).json({ error: 'Google sign-in failed. Please try again.' }); }
});

router.get('/me', protect, (req, res) => res.json({ user: publicUser(req.user) }));

router.post('/logout', protect, async (req, res) => { req.user.sessionToken = ''; await req.user.save(); res.json({ success: true }); });

// Onboarding (first time) and later profile edits.
async function saveProfile(req, res) {
  try {
    const u = req.user, b = req.body;
    const wasOnboarded = !u.needsOnboarding();
    const name = String(b.fullName !== undefined ? b.fullName : u.fullName).trim();
    if (name.length < 2) return res.status(400).json({ error: 'Enter your full name' });

    const instId = b.universityId !== undefined ? String(b.universityId) : u.universityId;
    if (!instId) return res.status(400).json({ error: 'Choose your institution' });
    if (instId === 'other') {
      const typed = String(b.institutionOther !== undefined ? b.institutionOther : u.institutionOther).trim();
      if (typed.length < 3) return res.status(400).json({ error: 'Type the name of your institution' });
      u.institutionOther = typed.slice(0, 120);
    } else {
      if (!institutions().some(i => i.institutionId === instId)) return res.status(400).json({ error: 'Unknown institution' });
      u.institutionOther = '';
    }
    u.universityId = instId;

    const level = String(b.level !== undefined ? b.level : u.level);
    if (!LEVELS.includes(level)) return res.status(400).json({ error: 'Choose your level' });
    const dept = String(b.department !== undefined ? b.department : u.department).trim();
    if (dept.length < 2) return res.status(400).json({ error: 'Choose your department, or type it under Other' });

    u.fullName = name.slice(0, 80); u.level = level; u.department = dept.slice(0, 100);
    if (b.faculty !== undefined) u.faculty = String(b.faculty).trim().slice(0, 100);

    // Password sign-ups set a security question for password reset (Google users do not need one)
    if (u.authProvider !== 'google' && b.securityQuestion && b.securityAnswer) {
      u.securityQuestion = String(b.securityQuestion).slice(0, 150); u.securityAnswer = String(b.securityAnswer).toLowerCase().trim();
    }
    if (b.preferences && typeof b.preferences === 'object') {
      for (const k of ['darkMode', 'emailNotifications', 'pushNotifications']) if (typeof b.preferences[k] === 'boolean') u.preferences[k] = b.preferences[k];
    }
    if (!u.referralLink) u.referralLink = await makeReferralCode(u.fullName);

    // Credit whoever referred this student once their profile is complete (only once)
    if (!wasOnboarded && u.referredBy && !u.referralCredited) {
      u.referralCredited = true;
      await User.updateOne({ _id: u.referredBy }, { $inc: { referralCount: 1 } });
    }
    await u.save();
    if (!wasOnboarded) Notification.create({ user: u._id, title: 'Welcome to Xacador', message: `Welcome ${u.fullName.split(' ')[0]}! Pick a level, search a course and start practising. It is all free.`, type: 'success' }).catch(() => {});
    res.json({ success: true, user: publicUser(u) });
  } catch (e) { console.error('profile', e); res.status(500).json({ error: 'Could not save your details' }); }
}
router.put('/onboarding', protect, saveProfile);
router.put('/profile', protect, saveProfile);

router.put('/password', protect, async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!newPassword || String(newPassword).length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters' });
  if (req.user.authProvider !== 'google' && !(await req.user.comparePassword(currentPassword || ''))) return res.status(400).json({ error: 'Current password is incorrect' });
  req.user.password = newPassword; await req.user.save(); res.json({ success: true });
});

router.post('/forgot/question', async (req, res) => {
  const user = await User.findByLogin(req.body.login);
  res.json({ securityQuestion: user && user.securityQuestion ? user.securityQuestion : 'What is your answer to your security question?' });
});
router.post('/forgot/reset', async (req, res) => {
  const { login, securityAnswer, newPassword } = req.body;
  if (!newPassword || String(newPassword).length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters' });
  const user = await User.findByLogin(login);
  const ok = user && user.securityAnswer && String(securityAnswer || '').toLowerCase().trim() === user.securityAnswer;
  if (!ok) return res.status(400).json({ error: 'Details do not match' });
  user.password = newPassword; user.sessionToken = ''; await user.save(); res.json({ success: true });
});

// Permanently delete the account and personal data.
router.delete('/account', protect, async (req, res) => {
  try {
    if (req.user.authProvider !== 'google' && !(await req.user.comparePassword(req.body.password || ''))) return res.status(400).json({ error: 'Password is incorrect' });
    const id = req.user._id;
    const { Attempt, TopicStat, PracticeSession } = require('../models/Practice');
    const { Report, Rating, SupportTicket } = require('../models/Social');
    await Promise.all([Attempt.deleteMany({ user: id }), TopicStat.deleteMany({ user: id }), PracticeSession.deleteMany({ user: id }), Notification.deleteMany({ user: id }), Report.deleteMany({ user: id }), Rating.deleteMany({ user: id }), SupportTicket.deleteMany({ user: id })]);
    await User.deleteOne({ _id: id });
    res.json({ success: true });
  } catch (e) { console.error('delete account', e); res.status(500).json({ error: 'Could not delete account' }); }
});

module.exports = router;
