// File-based course catalog and question store.
//   data/catalog.json              all courses (light)
//   data/questions/<courseKey>.json   questions for one course (loaded only when needed)
//   data/questions/_index.json     counts per course/topic (kept up to date by scripts/add-questions.js)
//   data/textbooks.json            optional reading links per course/topic
// Question ids look like "GST111.0007" (courseKey + "." + number) and never change.
const fs = require('fs');
const path = require('path');

const DATA = () => process.env.XAC_DATA || path.join(__dirname, '../data');
const SAFE = /^[A-Za-z0-9~_-]+$/;
const MAX_CACHED = 40;

const S = { courses: [], byKey: new Map(), idx: {}, cache: new Map(), hidden: new Set(), books: {} };

function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; } }

function load() {
  const cat = readJson(path.join(DATA(), 'catalog.json'), { courses: [] });
  S.courses = cat.courses || [];
  S.draft = !!cat.draft;
  S.byKey = new Map(S.courses.map(c => [c.courseKey, c]));
  S.idx = readJson(path.join(DATA(), 'questions', '_index.json'), {});
  S.books = readJson(path.join(DATA(), 'textbooks.json'), {});
  S.cache.clear();
  return S.courses.length;
}

const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

// Group matches by course code so duplicated codes (e.g. ARC 101) show up together.
function search({ level, q, limit = 60 } = {}) {
  const nq = norm(q), words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const groups = new Map();
  for (const c of S.courses) {
    if (level && c.level !== Number(level)) continue;
    if (nq) {
      const hay = String(c.title).toLowerCase();
      const hit = norm(c.code).includes(nq) || words.every(w => hay.includes(w));
      if (!hit) continue;
    }
    if (!groups.has(c.code)) groups.set(c.code, { code: c.code, level: c.level, options: [] });
    groups.get(c.code).options.push(summary(c));
  }
  return [...groups.values()].slice(0, limit);
}

function summary(c) {
  const ix = S.idx[c.courseKey] || { total: 0 };
  return { courseKey: c.courseKey, code: c.code, title: c.title, level: c.level, semester: c.semester, units: c.units, status: c.status, topicCount: c.topics.length, questionCount: ix.total || 0 };
}

const getCourse = key => S.byKey.get(key) || null;

function questionsFor(courseKey) {
  if (!SAFE.test(courseKey)) return [];
  if (S.cache.has(courseKey)) { const v = S.cache.get(courseKey); S.cache.delete(courseKey); S.cache.set(courseKey, v); return v; }
  const file = path.join(DATA(), 'questions', courseKey + '.json');
  const data = readJson(file, { questions: [] });
  const qs = Array.isArray(data.questions) ? data.questions : [];
  S.cache.set(courseKey, qs);
  if (S.cache.size > MAX_CACHED) S.cache.delete(S.cache.keys().next().value); // drop least recently used
  return qs;
}

const isHidden = id => S.hidden.has(id);
const liveQuestions = key => questionsFor(key).filter(q => !S.hidden.has(q.id));
const keyOfId = id => String(id).slice(0, String(id).lastIndexOf('.'));
function getQuestion(id) { const key = keyOfId(id); return questionsFor(key).find(q => q.id === id) || null; }
const setHidden = ids => { S.hidden = new Set(ids); };
const textbooks = (key, topicId) => ((S.books[key] || {})[topicId]) || [];
const counts = key => (S.idx[key] || { total: 0, byTopic: {} });
const isDraft = () => S.draft;

module.exports = { load, search, getCourse, questionsFor, liveQuestions, getQuestion, setHidden, isHidden, textbooks, counts, summary, keyOfId, isDraft, DATA };
