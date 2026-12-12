const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xac-'));
fs.mkdirSync(path.join(tmp, 'questions'));
const topic = (k, n, t) => ({ topicId: `${k}-T0${n}`, order: n, title: t });
const course = (key, code, title, level, topics) => ({ courseKey: key, code, title, level, semester: 1, units: 2, status: 'C', topics });
fs.writeFileSync(path.join(tmp, 'catalog.json'), JSON.stringify({ courses: [
  course('GST111', 'GST111', 'Communication in English', 100, [topic('GST111', 1, 'Sounds'), topic('GST111', 2, 'Grammar')]),
  course('ARC101~archaeology', 'ARC101', 'Introduction to Archaeology', 100, [topic('ARC101~archaeology', 1, 'Aims')]),
  course('ARC101~architecture', 'ARC101', 'Introduction to Architecture I', 100, [topic('ARC101~architecture', 1, 'Concepts')]),
  course('MTH201', 'MTH201', 'Mathematical Methods I', 200, [topic('MTH201', 1, 'Series')])
] }));
fs.writeFileSync(path.join(tmp, 'questions', '_index.json'), '{}');
process.env.XAC_DATA = tmp;
const store = require('../services/store');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };

t('loads catalog', () => assert.strictEqual(store.load(), 4));
t('search by level hides other levels', () => assert.deepStrictEqual(store.search({ level: 200 }).map(g => g.code), ['MTH201']));
t('duplicate code returns one group with both courses', () => {
  const g = store.search({ level: 100, q: 'arc 101' });
  assert.strictEqual(g.length, 1); assert.strictEqual(g[0].options.length, 2);
  assert(g[0].options.some(o => /Archaeology/.test(o.title)) && g[0].options.some(o => /Architecture/.test(o.title)));
});
t('search by title words and code with spaces', () => { assert.strictEqual(store.search({ q: 'communication english' })[0].code, 'GST111'); assert.strictEqual(store.search({ q: 'GST 111' })[0].code, 'GST111'); });

// add questions through the real script
const good = (txt, extra = {}) => ({ topicId: 'GST111-T01', text: txt, options: ['one', 'two', 'three', 'four'], answer: 'B', explanation: 'Because two is the second option here.', ...extra });
const batch = path.join(tmp, 'batch.json');
fs.writeFileSync(batch, JSON.stringify({ courseKey: 'GST111', questions: [
  good('Which vowel sound is found in the word "ship" in English phonetics?'),
  good('Which vowel sound is found in the word "ship" in English phonetics?'),   // duplicate
  good('Pick the correct word class for the word quickly in a sentence.', { topicId: 'WRONG' }) // bad topic
] }));
const run = f => execFileSync('node', [path.join(__dirname, '../scripts/add-questions.js'), batch, ...f], { env: { ...process.env, XAC_DATA: tmp }, encoding: 'utf8' });
t('add-questions keeps 1 and rejects duplicate and bad topic', () => {
  const out = run([]); assert(/1 pass/.test(out) && /2 rejected/.test(out), out);
  assert(fs.existsSync(batch.replace('.json', '.rejected.json')));
});
t('question file has stable ids and index is updated', () => {
  const f = JSON.parse(fs.readFileSync(path.join(tmp, 'questions', 'GST111.json'), 'utf8'));
  assert.strictEqual(f.questions.length, 1); assert.strictEqual(f.questions[0].id, 'GST111.0001'); assert.strictEqual(f.questions[0].correctIndex, 1);
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'questions', '_index.json'), 'utf8')).GST111.total, 1);
});
t('running the same batch again adds nothing (duplicate)', () => { const out = run([]); assert(/0 pass/.test(out), out); });
t('store reads question by id and counts', () => {
  store.load(); const q = store.getQuestion('GST111.0001'); assert.strictEqual(q.correctIndex, 1);
  assert.strictEqual(store.search({ q: 'GST111' })[0].options[0].questionCount, 1);
});
t('hidden questions are filtered from live list', () => {
  assert.strictEqual(store.liveQuestions('GST111').length, 1); store.setHidden(['GST111.0001']);
  assert.strictEqual(store.liveQuestions('GST111').length, 0); assert(store.isHidden('GST111.0001'));
});
t('unsafe course keys are not read from disk', () => assert.deepStrictEqual(store.questionsFor('../catalog'), []));
console.log(`\n${n} store checks passed`);
