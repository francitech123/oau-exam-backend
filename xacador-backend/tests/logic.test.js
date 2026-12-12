const assert = require('assert');
const { similarity, findDuplicate } = require('../services/similarity');
const { selectQuestions, topicWeights, weaknessFromStats } = require('../services/selector');
const { normaliseIncoming, answerToIndex } = require('../services/validator');

let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };

// ---- duplicates ----
t('identical text = 1', () => assert.strictEqual(similarity('What is the capital of Nigeria?', 'What is the capital of Nigeria?'), 1));
t('near-identical flagged >= 0.7', () => assert(similarity('Which of the following is the capital city of Nigeria?', 'Which of the following is the capital of Nigeria?') >= 0.7));
t('different questions not flagged', () => assert(similarity('Define osmosis in plants', 'Solve the integral of x squared') < 0.4));
t('findDuplicate returns best match', () => {
  const d = findDuplicate('Which of the following is the capital of Nigeria?', [{ _id: 1, text: 'Photosynthesis occurs in the chloroplast' }, { _id: 2, text: 'Which of the following is the capital city of Nigeria?' }]);
  assert.strictEqual(d.id, 2);
});

// ---- selection ----
const topics = [1, 2, 3, 4, 5, 6, 7].map(i => ({ topicId: 'T' + i, order: i, title: 'Topic ' + i }));
const cand = {}; for (const tp of topics) cand[tp.topicId] = Array.from({ length: 40 }, (_, i) => `${tp.topicId}q${i}`);
const topicOf = id => id.split('q')[0];
const seededRng = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(42);

t('test mode only uses first 5 topics', () => {
  const ids = selectQuestions({ mode: 'test', topics, candidates: cand, count: 60, rng: seededRng });
  assert(ids.every(i => ['T1', 'T2', 'T3', 'T4', 'T5'].includes(topicOf(i))));
});
t('test mode favours the first 2 topics', () => {
  const ids = selectQuestions({ mode: 'test', topics, candidates: Object.fromEntries(Object.entries(cand).map(([k, v]) => [k, [...v, ...v.map(x => x + 'b'), ...v.map(x => x + 'c')]])), count: 100, rng: seededRng });
  const c = ids.reduce((m, i) => (m[topicOf(i)] = (m[topicOf(i)] || 0) + 1, m), {});
  assert((c.T1 + c.T2) > (c.T3 + c.T4 + c.T5), JSON.stringify(c));
});
t('exam mode spreads over all topics', () => {
  const ids = selectQuestions({ mode: 'exam', topics, candidates: cand, count: 70, rng: seededRng });
  assert.strictEqual(new Set(ids.map(topicOf)).size, 7);
});
t('study mode returns only the chosen topic', () => {
  const ids = selectQuestions({ mode: 'study', topics, candidates: cand, count: 20, topicId: 'T3', rng: seededRng });
  assert(ids.length === 20 && ids.every(i => topicOf(i) === 'T3'));
});
t('prefers unseen questions', () => {
  const seen = new Set(cand.T3.slice(0, 30));
  const ids = selectQuestions({ mode: 'study', topics, candidates: cand, count: 10, topicId: 'T3', seen, rng: seededRng });
  assert(ids.every(i => !seen.has(i)));
});
t('no duplicates and respects small banks', () => {
  const ids = selectQuestions({ mode: 'exam', topics: topics.slice(0, 2), candidates: { T1: ['a', 'b'], T2: ['c'] }, count: 50, rng: seededRng });
  assert.strictEqual(ids.length, 3); assert.strictEqual(new Set(ids).size, 3);
});
t('weak topics get a higher weight', () => {
  const w = Object.fromEntries(topicWeights({ mode: 'exam', topics, weakness: { T6: 1 } }).map(x => [x.topicId, x.weight]));
  assert(w.T6 > w.T2);
});
t('weakness needs >= 5 answers', () => {
  const w = weaknessFromStats([{ topicId: 'A', answered: 4, correct: 0 }, { topicId: 'B', answered: 10, correct: 2 }]);
  assert(!('A' in w)); assert.strictEqual(w.B, 0.8);
});

// ---- validator ----
const good = { topicId: 'T1', text: 'What is 2 + 2 in base ten arithmetic?', options: ['3', '4', '5', '6'], answer: 'B', explanation: 'Two plus two equals four.' };
t('valid question passes', () => assert.strictEqual(normaliseIncoming(good, new Set(['T1'])).errors.length, 0));
t('answer letters map to index', () => { assert.strictEqual(answerToIndex('B', 4), 1); assert.strictEqual(answerToIndex(2, 4), 2); });
t('catches bad topic, dup options, bad answer', () => {
  const r = normaliseIncoming({ ...good, topicId: 'NOPE', options: ['3', '3', '5', '6'], answer: 'Z' }, new Set(['T1']));
  assert(r.errors.length >= 3);
});
t('catches broken math and chemistry', () => {
  const m = normaliseIncoming({ ...good, text: 'Evaluate $x^2 now please' }, new Set(['T1']));
  assert(m.errors.some(e => /unmatched/.test(e)));
  let hasKatex = true; try { require('katex'); } catch (e) { hasKatex = false; }
  if (hasKatex) assert(normaliseIncoming({ ...good, text: 'Evaluate $\\frac{1}{$ now please' }, new Set(['T1'])).errors.length >= 1);
  else console.log('   (katex not installed here: render check skipped)');
  const c = normaliseIncoming({ ...good, text: 'Name this: [[smiles:CC(C]] compound please' }, new Set(['T1']));
  assert(c.errors.some(e => /chemistry/.test(e)));
});
t('http images rejected', () => assert(normaliseIncoming({ ...good, images: ['http://x.com/a.png'] }, new Set(['T1'])).errors.some(e => /https/.test(e))));

console.log(`\n${n} checks passed`);
