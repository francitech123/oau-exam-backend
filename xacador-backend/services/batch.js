// Shared by the admin "check" endpoint and scripts/add-questions.js.
const store = require('./store');
const { normaliseIncoming } = require('./validator');
const { findDuplicate } = require('./similarity');

// Returns { summary, results[], accepted[] } where accepted are clean question objects (no ids yet).
async function checkBatch(courseKey, items, useAi) {
  const course = store.getCourse(courseKey);
  if (!course) { const e = new Error('Unknown courseKey'); e.status = 404; throw e; }
  const topics = new Set(course.topics.map(t => t.topicId));
  const existing = store.questionsFor(courseKey).map(q => ({ id: q.id, text: q.text }));
  const accepted = [];
  const results = items.map((raw, index) => {
    const { question, errors, warnings } = normaliseIncoming(raw, topics);
    const r = { index, question, errors: [...errors], warnings: [...warnings], duplicate: null, ai: null, status: 'pass' };
    if (!errors.length) {
      const dup = findDuplicate(question.text, [...existing, ...accepted.map((q, i) => ({ id: 'batch' + i, text: q.text }))]);
      if (dup) { r.duplicate = { text: dup.text, similarity: Math.round(dup.score * 100) }; r.errors.push(`Duplicate: ${r.duplicate.similarity}% similar to an existing question`); }
    }
    if (r.errors.length) r.status = 'reject'; else { if (r.warnings.length) r.status = 'warn'; accepted.push(question); }
    return r;
  });

  if (useAi && process.env.GROQ_API_KEY) {
    const nox = require('./nox');
    const todo = results.filter(r => r.status !== 'reject').slice(0, 80);
    let i = 0;
    await Promise.all(Array.from({ length: 3 }, async () => {
      while (i < todo.length) {
        const r = todo[i++];
        try { r.ai = await nox.verifyQuestion(r.question); } catch (e) { r.ai = { verdict: 'warn', issues: ['AI check unavailable for this question'] }; }
        if (r.ai.verdict === 'fail') { r.status = 'reject'; r.errors.push('AI: the marked answer looks wrong. ' + r.ai.issues.join('; ')); }
        else if (r.ai.verdict === 'warn') { r.warnings.push(...r.ai.issues.map(x => 'AI: ' + x)); if (r.status === 'pass') r.status = 'warn'; }
      }
    }));
  }
  const clean = results.filter(r => r.status !== 'reject').map(r => r.question);
  const count = s => results.filter(r => r.status === s).length;
  return {
    summary: { total: results.length, pass: count('pass'), warn: count('warn'), reject: count('reject') },
    results: results.map(r => ({ index: r.index, status: r.status, errors: r.errors, warnings: r.warnings, duplicate: r.duplicate, ai: r.ai })),
    json: { courseKey, questions: clean } // paste into scripts/add-questions.js or the course file
  };
}
module.exports = { checkBatch };
