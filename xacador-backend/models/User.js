const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

/*
 * DATA-SAFETY NOTE
 * This schema reads the SAME `users` collection as the old OAU app.
 * Premium / coupon / plan fields were removed from the code, NOT from the database:
 * MongoDB keeps them untouched on existing documents and Mongoose never strips
 * unknown stored fields on save(). Never run $unset / replaceOne on this collection.
 */
const userSchema = new mongoose.Schema({
  fullName: { type: String, default: '' },
  username: { type: String, required: true, unique: true },
  email: { type: String, unique: true, sparse: true },
  password: { type: String, required: true },

  // Legacy free-text fields (kept for existing users)
  faculty: { type: String, default: '' },
  department: { type: String, default: '' },
  level: { type: String, default: '100' },

  // New structured academic profile (empty for legacy users until they complete setup)
  universityId: { type: String, default: '' },     // institution id (university, polytechnic or college of education), or 'other'
  institutionOther: { type: String, default: '' }, // typed when the institution is not in the list
  programmeId: { type: String, default: '' },     // legacy, unused
  googleId: { type: String, default: undefined, index: { unique: true, sparse: true } },
  authProvider: { type: String, default: 'password' },
  referredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: undefined },
  referralCredited: { type: Boolean, default: false },

  profilePicture: { type: String, default: '' },
  hasProfilePicture: { type: Boolean, default: false },
  isAdmin: { type: Boolean, default: false }, // legacy flag, ignored by new auth

  sessionToken: { type: String, default: '' },
  sessionExpiry: { type: Date, default: null },
  lastActive: { type: Date, default: null },
  lastLogin: { type: Date, default: null },

  // Stats
  examsTaken: { type: Number, default: 0 },
  testsTaken: { type: Number, default: 0 },
  studySessions: { type: Number, default: 0 },
  totalCorrect: { type: Number, default: 0 },
  totalAnswered: { type: Number, default: 0 },
  currentStreak: { type: Number, default: 0 },
  longestStreak: { type: Number, default: 0 },
  lastStreakDay: { type: String, default: '' },
  totalStudyTime: { type: Number, default: 0 },
  leaderboardRank: { type: Number, default: 0 },
  averageScore: { type: Number, default: 0 },

  referralCount: { type: Number, default: 0 },
  referralLink: { type: String, default: '' },

  securityQuestion: { type: String, default: '' },
  securityAnswer: { type: String, default: '' },

  // Legacy score history (kept; new detail lives in Attempt + browser IndexedDB)
  scores: [{
    course: String,
    courseCode: String,
    score: Number,
    percentage: Number,
    totalQuestions: Number,
    correctAnswers: Number,
    mode: { type: String, enum: ['exam', 'test', 'study'] },
    timeSpent: Number,
    date: { type: Date, default: Date.now }
  }],

  achievements: [{
    title: String,
    description: String,
    icon: String,
    dateEarned: { type: Date, default: Date.now }
  }],

  preferences: {
    darkMode: { type: Boolean, default: false },
    emailNotifications: { type: Boolean, default: true },
    pushNotifications: { type: Boolean, default: true },
    studyReminderTime: { type: String, default: '' }
  },

  studyGoals: {
    dailyQuestions: { type: Number, default: 0 },
    weeklyExams: { type: Number, default: 0 },
    targetScore: { type: Number, default: 70 }
  },

  // Nox AI usage (per-day cap)
  aiUsage: { day: { type: String, default: '' }, count: { type: Number, default: 0 } },

  createdAt: { type: Date, default: Date.now }
});

userSchema.index({ universityId: 1, programmeId: 1 });

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  try {
    this.password = await bcrypt.hash(this.password, await bcrypt.genSalt(12));
    next();
  } catch (e) { next(e); }
});

userSchema.methods.comparePassword = function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

userSchema.methods.isSessionValid = function (tokenFromJWT) {
  if (!this.sessionToken) return true;
  return this.sessionToken === tokenFromJWT;
};

userSchema.methods.createSession = async function () {
  this.sessionToken = crypto.randomBytes(32).toString('hex');
  this.sessionExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  this.lastLogin = new Date();
  this.lastActive = new Date();
  await this.save();
  return this.sessionToken;
};

// Onboarding is needed until name, institution, level and department are all filled in.
userSchema.methods.needsOnboarding = function () {
  return !this.fullName || !this.universityId || !this.department || !this.level;
};

userSchema.statics.findByLogin = function (login) {
  const v = String(login || '').toLowerCase().trim();
  return this.findOne({ $or: [{ username: v }, { email: v }] });
};

userSchema.methods.toPublic = function () {
  return {
    id: this._id,
    fullName: this.fullName,
    username: this.username,
    email: this.email,
    faculty: this.faculty,
    department: this.department,
    level: this.level,
    universityId: this.universityId,
    programmeId: this.programmeId,
    needsOnboarding: this.needsOnboarding(),
    institutionOther: this.institutionOther,
    referralCode: this.referralLink,
    referralCount: this.referralCount,
    profilePicture: this.profilePicture,
    examsTaken: this.examsTaken,
    testsTaken: this.testsTaken,
    studySessions: this.studySessions,
    currentStreak: this.currentStreak,
    longestStreak: this.longestStreak,
    averageScore: this.averageScore,
    preferences: this.preferences,
    studyGoals: this.studyGoals,
    achievements: this.achievements,
    createdAt: this.createdAt
  };
};

module.exports = mongoose.model('User', userSchema);
