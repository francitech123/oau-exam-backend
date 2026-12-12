const express = require('express');
const User = require('../models/User');
const { PracticeSession, Attempt, TopicStat } = require('../models/Practice');
const { selectQuestions, weaknessFromStats } = require('../services/selector');
const store = require('../services/store');
const { protect } = require('../middleware/auth');

const router = express.Router();
const DAY = 24 * 3600 * 1000;

// Students TYPE these values, so accept "25", "25 min", " 40 " etc.
function parsePositiveInt(v) {
  const m = String(v === undefined || v === null ? '' : v).match(/\d+/);
  return m ? parseInt(m[0], 10) : NaN;
}

// Question as shown during practice: NO answer, NO explanation.
const hide = q => ({ id: q.id, topicId: q.topicId, text: q.text, images: q.images || [], options: (q.options || []).map(o => ({ text: o.text, image: o.image || '' })), difficulty: q.difficulty || 'medium' });
const reveal = (q, choice) => ({ ...hide(q), correctIndex: q.correctIndex, explanation: q.explanation || '', yourChoice: choice === undefined ? null : choice, isCorrect: choice === q.correctIndex });

async function recordStats(userId, courseKey, byTopic) {
  const ops = Object.entries(byTopic).map(([topicId, v]) => ({
    updateOne: { filter: { user: userId, courseKey, topicId }, update: { $inc: { answered: v.total, correct: v.correct }, $set: { updatedAt: new Date() } }, upsert: true }
  }));
  if (ops.length) await TopicStat.bulkWrite(ops);
}

async function buildSession(user, { mode, course, count, timeLimitSec, topicId, onlyIds }) {
  let ids;
  if (onlyIds) {
    ids = onlyIds.filter(id => store.getQuestion(id) && !store.isHidden(id)).sort(() => Math.random() - 0.5);
  } else {
    const topics = course.topics || [];
    const poolIds = new Set((mode === 'study' ? topics.filter(t => t.topicId === topicId) : topics).map(t => t.topicId));
    const candidates = {};
    for (const q of store.liveQuestions(course.courseKey)) if (poolIds.has(q.topicId)) (candidates[q.topicId] = candidates[q.topicId] || []).push(q.id);

    const since = new Date(Date.now() - 30 * DAY);
    const recent = await Attempt.find({ user: user._id, courseKey: course.courseKey, createdAt: { $gte: since } }).select('questionIds').lean();
    const seen = new Set(recent.flatMap(a => a.questionIds));
    const stats = await TopicStat.find({ user: user._id, courseKey: course.courseKey }).lean();
    ids = selectQuestions({ mode, topics, candidates, count, seen, weakness: weaknessFromStats(stats), topicId });
  }
  ids = ids.slice(0, count);
  if (!ids.length) return null;
  const session = await PracticeSession.create({
    user: user._id, mode, courseKey: course.courseKey, courseTitle: `${course.code} ${course.title}`, topicId: topicId || '',
    questionIds: ids, timeLimitSec: timeLimitSec || 0
  });
  return { session, questions: ids.map(i => store.getQuestion(i)).filter(Boolean).map(hide) };
}

router.post('/start', protect, async (req, res) => {
  try {
    const { mode, courseKey, topicId } = req.body;
    if (!['study', 'test', 'exam'].includes(mode)) return res.status(400).json({ error: 'Choose study, test or exam' });
    const course = store.getCourse(courseKey);
    if (!course) return res.status(404).json({ error: 'Course not found' });

    let count = parsePositiveInt(req.body.count), timeLimitSec = 0;
    if (mode === 'study') {
      if (!topicId || !(course.topics || []).some(t => t.topicId === topicId)) return res.status(400).json({ error: 'Choose a topic to study' });
      if (!Number.isFinite(count)) count = 20;
      count = Math.min(count, 100);
    } else {
      const minutes = parsePositiveInt(req.body.minutes);
      if (!Number.isFinite(count) || count < 1 || count > 200) return res.status(400).json({ error: 'Type the number of questions (1 to 200)' });
      if (!Number.isFinite(minutes) || minutes < 1 || minutes > 360) return res.status(400).json({ error: 'Type the time in minutes (1 to 360)' });
      timeLimitSec = minutes * 60;
    }

    const built = await buildSession(req.user, { mode, course, count, timeLimitSec, topicId });
    if (!built) return res.status(404).json({ error: 'No questions for this course yet. You can ask for it under Support.' });
    res.json({
      sessionId: built.session._id, mode, course: { courseKey: course.courseKey, code: course.code, title: course.title },
      requested: count, available: built.questions.length, timeLimitSec, startedAt: built.session.startedAt, questions: built.questions
    });
  } catch (e) { console.error('start', e); res.status(500).json({ error: 'Could not start. Please try again.' }); }
});

// Study mode: reveal the answer for ONE question right after the student picks an option.
router.post('/check', protect, async (req, res) => {
  try {
    const { sessionId, questionId, choice } = req.body;
    const session = await PracticeSession.findOne({ _id: sessionId, user: req.user._id, mode: 'study' });
    if (!session || !session.questionIds.includes(String(questionId))) return res.status(404).json({ error: 'Study session not found' });
    const q = store.getQuestion(String(questionId));
    if (!q) return res.status(404).json({ error: 'Question not found' });
    const correct = Number(choice) === q.correctIndex;
    const first = await PracticeSession.updateOne({ _id: session._id, checkedIds: { $ne: q.id } }, { $addToSet: { checkedIds: q.id } });
    if (first.modifiedCount) await recordStats(req.user._id, session.courseKey, { [q.topicId]: { total: 1, correct: correct ? 1 : 0 } });
    res.json({ correct, correctIndex: q.correctIndex, explanation: q.explanation || '' });
  } catch (e) { console.error('check', e); res.status(500).json({ error: 'Could not check answer' }); }
});

async function finish(user, session, answers) {
  const review = [], byTopic = {}, wrong = [];
  let correct = 0;
  for (const id of session.questionIds) {
    const q = store.getQuestion(id);
    if (!q) continue;
    const raw = answers[id];
    const choice = raw === undefined || raw === null || raw === '' ? undefined : Number(raw);
    const ok = choice === q.correctIndex;
    if (ok) correct++; else wrong.push(q.id);
    const t = (byTopic[q.topicId] = byTopic[q.topicId] || { total: 0, correct: 0 });
    t.total++; if (ok) t.correct++;
    review.push(reveal(q, Number.isInteger(choice) ? choice : undefined));
  }
  const total = review.length;
  const percentage = total ? Math.round((correct / total) * 1000) / 10 : 0;
  const elapsed = Math.max(0, Math.round((Date.now() - session.startedAt.getTime()) / 1000));
  const timeSpentSec = session.timeLimitSec ? Math.min(elapsed, session.timeLimitSec) : elapsed;
  const timedOut = !!session.timeLimitSec && elapsed > session.timeLimitSec + 20;

  const attempt = await Attempt.create({
    user: user._id, mode: session.mode, courseKey: session.courseKey, courseTitle: session.courseTitle,
    total, correct, percentage, timeSpentSec, timeLimitSec: session.timeLimitSec, timedOut,
    questionIds: session.questionIds, wrongQuestionIds: wrong,
    topicBreakdown: Object.entries(byTopic).map(([topicId, v]) => ({ topicId, ...v }))
  });
  if (session.mode !== 'study') await recordStats(user._id, session.courseKey, byTopic);

  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - DAY).toISOString().slice(0, 10);
  const fresh = await User.findById(user._id).select('lastStreakDay currentStreak longestStreak examsTaken testsTaken studySessions averageScore').lean();
  let streak = fresh.currentStreak || 0;
  if (fresh.lastStreakDay !== today) streak = fresh.lastStreakDay === yesterday ? streak + 1 : 1;
  const modeKey = session.mode === 'exam' ? 'examsTaken' : session.mode === 'test' ? 'testsTaken' : 'studySessions';
  const prevN = (fresh.examsTaken || 0) + (fresh.testsTaken || 0);
  const newAvg = session.mode === 'study' ? fresh.averageScore || 0 : Math.round((((fresh.averageScore || 0) * prevN) + percentage) / (prevN + 1) * 10) / 10;
  await User.updateOne({ _id: user._id }, {
    $inc: { [modeKey]: 1, totalCorrect: correct, totalAnswered: total, totalStudyTime: Math.round(timeSpentSec / 60) },
    $set: { currentStreak: streak, longestStreak: Math.max(fresh.longestStreak || 0, streak), lastStreakDay: today, averageScore: newAvg, lastActive: new Date() },
    $push: { scores: { $each: [{ course: session.courseTitle, courseCode: session.courseKey, score: correct, percentage, totalQuestions: total, correctAnswers: correct, mode: session.mode, timeSpent: timeSpentSec, date: new Date() }], $slice: -300 } }
  });

  return { attemptId: attempt._id, mode: session.mode, courseKey: session.courseKey, courseTitle: session.courseTitle, total, correct, percentage, timeSpentSec, timeLimitSec: session.timeLimitSec, timedOut, topicBreakdown: attempt.topicBreakdown, review, finishedAt: attempt.createdAt, expiresInDays: 30 };
}

router.post('/submit', protect, async (req, res) => {
  try {
    const { sessionId, answers } = req.body;
    const session = await PracticeSession.findOne({ _id: sessionId, user: req.user._id });
    if (!session) return res.status(404).json({ error: 'Session expired or not found' });
    if (session.submitted && session.result) return res.json(session.result);
    const claimed = await PracticeSession.findOneAndUpdate({ _id: session._id, submitted: false }, { $set: { submitted: true, answers: answers || {} } });
    if (!claimed) return res.status(409).json({ error: 'Already submitting. Reload to see your result.' });
    const result = await finish(req.user, session, answers || {});
    await PracticeSession.updateOne({ _id: session._id }, { $set: { result } });
    res.json(result);
  } catch (e) { console.error('submit', e); res.status(500).json({ error: 'Could not submit. Your answers are safe, please try again.' }); }
});

router.post('/retry-mistakes', protect, async (req, res) => {
  try {
    const attempt = await Attempt.findOne({ _id: req.body.attemptId, user: req.user._id }).lean();
    if (!attempt || !attempt.wrongQuestionIds.length) return res.status(404).json({ error: 'No mistakes to retry' });
    const course = store.getCourse(attempt.courseKey);
    if (!course) return res.status(404).json({ error: 'Course not found' });
    const minutes = parsePositiveInt(req.body.minutes);
    const timeLimitSec = Number.isFinite(minutes) ? Math.min(minutes, 360) * 60 : Math.max(60, attempt.wrongQuestionIds.length * 60);
    const built = await buildSession(req.user, { mode: 'test', course, count: attempt.wrongQuestionIds.length, timeLimitSec, onlyIds: attempt.wrongQuestionIds });
    if (!built) return res.status(404).json({ error: 'Those questions are no longer available' });
    res.json({ sessionId: built.session._id, mode: 'test', course: { courseKey: course.courseKey, code: course.code, title: course.title }, timeLimitSec, startedAt: built.session.startedAt, available: built.questions.length, questions: built.questions });
  } catch (e) { console.error('retry', e); res.status(500).json({ error: 'Could not start retry' }); }
});

module.exports = router;
