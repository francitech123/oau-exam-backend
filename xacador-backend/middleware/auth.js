const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Admin = require('../models/Admin');

function bearer(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}

// Student auth. One active session per account (new login signs out the old device).
async function protect(req, res, next) {
  try {
    const token = bearer(req);
    if (!token) return res.status(401).json({ error: 'Not authorised' });
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role === 'admin') return res.status(401).json({ error: 'Not authorised' });
    const user = await User.findById(decoded.id);
    if (!user) return res.status(401).json({ error: 'Account not found' });
    if (!user.isSessionValid(decoded.sessionToken)) {
      return res.status(401).json({ error: 'You were signed out because this account was opened on another device.', sessionExpired: true });
    }
    req.user = user;
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
}

// Admin auth: real admin accounts with roles (super | reviewer).
async function adminProtect(req, res, next) {
  try {
    const token = bearer(req);
    if (!token) return res.status(401).json({ error: 'Not authorised' });
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'admin') return res.status(401).json({ error: 'Not authorised' });
    const admin = await Admin.findById(decoded.id);
    if (!admin || !admin.active) return res.status(401).json({ error: 'Admin account unavailable' });
    req.admin = admin;
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Admin session expired' });
  }
}

function superOnly(req, res, next) {
  if (req.admin && req.admin.role === 'super') return next();
  return res.status(403).json({ error: 'Super admin only' });
}

module.exports = { protect, adminProtect, superOnly };
