const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const adminSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  role: { type: String, enum: ['super', 'reviewer'], default: 'reviewer' },
  active: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now }
});

adminSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});
adminSchema.methods.comparePassword = function (c) { return bcrypt.compare(c, this.password); };

// Reuses the old `admins` collection name only if you point it there; new accounts use `xadmins`.
module.exports = mongoose.model('Admin', adminSchema, 'xadmins');
