// Structural + render checks for admin and student question uploads.
let katex = null;
try { katex = require('katex'); } catch (e) { /* optional: render check skipped if not installed */ }

const MATH_RE = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
const SMILES_RE = /\[\[smiles:([^\]]+)\]\]/g;
const SMILES_ALLOWED = /^[A-Za-z0-9@+\-\[\]\(\)\\\/=#$%.:*]+$/;

function balanced(s) {
  const pairs = { ')': '(', ']': '[' };
  const st = [];
  for (const c of s) {
    if (c === '(' || c === '[') st.push(c);
    else if (c === ')' || c === ']') { if (st.pop() !== pairs[c]) return false; }
  }
  return st.length === 0;
}

function checkRichText(text, label, errors) {
  if (!text) return;
  if (katex) {
    for (const m of text.matchAll(MATH_RE)) {
      const src = m[1] || m[2];
      try { katex.renderToString(src, { throwOnError: true }); }
      catch (e) { errors.push(`${label}: math error in "${src.slice(0, 40)}" (${String(e.message).slice(0, 80)})`); }
    }
  }
  for (const m of text.matchAll(SMILES_RE)) {
    const s = m[1].trim();
    if (!SMILES_ALLOWED.test(s) || !balanced(s)) errors.push(`${label}: invalid chemistry notation "${s.slice(0, 40)}"`);
  }
  if ((text.match(/\$/g) || []).length % 2 !== 0) errors.push(`${label}: unmatched $ in math`);
}

// Convert answer letter or index to 0-based index
function answerToIndex(answer, optionCount) {
  if (typeof answer === 'number') return answer;
  const s = String(answer || '').trim().toUpperCase();
  if (/^[A-E]$/.test(s)) return s.charCodeAt(0) - 65;
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  return -1;
}

// Normalise incoming JSON to the internal shape; returns { question, errors, warnings }
function normaliseIncoming(raw, validTopicIds) {
  const errors = [], warnings = [];
  const text = String(raw.text || raw.question || '').trim();
  const optsRaw = Array.isArray(raw.options) ? raw.options : [];
  const options = optsRaw.map(o => typeof o === 'string' ? { text: o.trim(), image: '' } : { text: String(o.text || '').trim(), image: String(o.image || '').trim() });
  const correctIndex = answerToIndex(raw.answer !== undefined ? raw.answer : raw.correctIndex, options.length);
  const topicId = String(raw.topicId || '').trim();

  if (text.length < 8) errors.push('Question text is too short');
  if (options.length < 4 || options.length > 5) errors.push('Needs 4 or 5 options');
  if (options.some(o => !o.text && !o.image)) errors.push('An option is empty');
  const texts = options.map(o => o.text.toLowerCase()).filter(Boolean);
  if (new Set(texts).size !== texts.length) errors.push('Two options are identical');
  if (correctIndex < 0 || correctIndex >= options.length) errors.push('Correct answer is missing or out of range');
  if (!topicId) errors.push('topicId is required');
  else if (validTopicIds && !validTopicIds.has(topicId)) errors.push(`Unknown topicId "${topicId}" for this course`);
  if (!raw.explanation || String(raw.explanation).trim().length < 10) warnings.push('No explanation (Nox AI will have less to work with)');

  checkRichText(text, 'Question', errors);
  options.forEach((o, i) => checkRichText(o.text, `Option ${String.fromCharCode(65 + i)}`, errors));
  checkRichText(raw.explanation || '', 'Explanation', errors);

  const images = (Array.isArray(raw.images) ? raw.images : []).map(i => typeof i === 'string' ? { url: i, alt: '' } : { url: String(i.url || ''), alt: String(i.alt || '') }).filter(i => i.url);
  for (const im of images) if (!/^https:\/\//.test(im.url)) errors.push('Image URLs must be https');

  return {
    question: { topicId, text, images, options, correctIndex, explanation: String(raw.explanation || '').trim(), difficulty: ['easy', 'medium', 'hard'].includes(raw.difficulty) ? raw.difficulty : 'medium' },
    errors, warnings
  };
}

module.exports = { normaliseIncoming, checkRichText, answerToIndex };
