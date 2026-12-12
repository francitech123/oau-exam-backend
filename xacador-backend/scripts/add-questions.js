// Adds a batch of questions to a course's JSON file, after checking them.
// Usage: node scripts/add-questions.js batch.json [--ai] [--accept-warnings] [--dry]
//   batch.json = { "courseKey": "GST111", "questions": [ { topicId, text, options[], answer, explanation, images? } ] }
// Writes data/questions/<courseKey>.json (ids like GST111.0001) and updates data/questions/_index.json.
try { require('dotenv').config(); } catch (e) { /* optional */ }
const fs = require('fs'), path = require('path');
const store = require('../services/store');
const { checkBatch } = require('../services/batch');
const { normalise } = require('../services/similarity');

(async () => {
  const [file, ...flags] = process.argv.slice(2);
  if (!file) { console.error('Usage: node scripts/add-questions.js batch.json [--ai] [--accept-warnings] [--dry]'); process.exit(1); }
  store.load();
  const batch = JSON.parse(fs.readFileSync(file, 'utf8'));
  const items = Array.isArray(batch) ? null : batch.questions;
  if (!batch.courseKey || !Array.isArray(items)) { console.error('The file needs "courseKey" and a "questions" list'); process.exit(1); }

  const out = await checkBatch(batch.courseKey, items, flags.includes('--ai'));
  const keepWarn = flags.includes('--accept-warnings');
  console.log(`Checked ${out.summary.total}: ${out.summary.pass} pass, ${out.summary.warn} warnings, ${out.summary.reject} rejected`);
  const rejected = [];
  out.results.forEach(r => {
    if (r.status !== 'pass') console.log(`  #${r.index + 1} ${r.status.toUpperCase()}: ${[...r.errors, ...r.warnings].join(' | ')}`);
    if (r.status === 'reject') rejected.push({ ...items[r.index], _why: r.errors });
  });

  const keepIdx = new Set(out.results.filter(r => r.status === 'pass' || (keepWarn && r.status === 'warn')).map(r => r.index));
  const accept = out.results.filter(r => keepIdx.has(r.index)).map(r => items[r.index]);
  const { normaliseIncoming } = require('../services/validator');
  const topics = new Set(store.getCourse(batch.courseKey).topics.map(t => t.topicId));
  const cleaned = accept.map(raw => normaliseIncoming(raw, topics).question);

  const qfile = path.join(store.DATA(), 'questions', batch.courseKey + '.json');
  const existing = fs.existsSync(qfile) ? JSON.parse(fs.readFileSync(qfile, 'utf8')) : { courseKey: batch.courseKey, questions: [] };
  let n = existing.questions.reduce((m, q) => Math.max(m, parseInt(String(q.id).split('.').pop(), 10) || 0), 0);
  const added = cleaned.map(q => ({ id: `${batch.courseKey}.${String(++n).padStart(4, '0')}`, ...q, addedAt: new Date().toISOString().slice(0, 10) }));
  if (flags.includes('--dry')) { console.log(`Dry run: would add ${added.length} questions`); return; }
  if (!added.length) { console.log('Nothing to add.'); } else {
    existing.questions.push(...added);
    fs.mkdirSync(path.dirname(qfile), { recursive: true });
    fs.writeFileSync(qfile, JSON.stringify(existing, null, 1));
    const ip = path.join(store.DATA(), 'questions', '_index.json');
    const idx = fs.existsSync(ip) ? JSON.parse(fs.readFileSync(ip, 'utf8')) : {};
    const byTopic = {}; existing.questions.forEach(q => { byTopic[q.topicId] = (byTopic[q.topicId] || 0) + 1; });
    idx[batch.courseKey] = { total: existing.questions.length, byTopic };
    fs.writeFileSync(ip, JSON.stringify(idx));
    console.log(`Added ${added.length} questions to ${path.relative(process.cwd(), qfile)} (now ${existing.questions.length}).`);
  }
  if (rejected.length) { const rp = file.replace(/\.json$/, '') + '.rejected.json'; fs.writeFileSync(rp, JSON.stringify({ courseKey: batch.courseKey, questions: rejected }, null, 1)); console.log(`Rejected questions saved to ${rp}`); }
})().catch(e => { console.error(e.message); process.exit(1); });
