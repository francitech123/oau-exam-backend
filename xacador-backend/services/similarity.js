// Duplicate detection: "word for word" similarity between two question texts.
function normalise(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/\$\$?[^$]*\$\$?/g, m => ' ' + m.replace(/[^a-z0-9]+/g, ' ') + ' ')
    .replace(/\[\[smiles:[^\]]*\]\]/g, ' smiles ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
const tokens = s => (s ? s.split(' ') : []);

function lcsLen(a, b) {
  if (!a.length || !b.length) return 0;
  let prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const cur = [0];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    }
    prev = cur;
  }
  return prev[b.length];
}

function jaccard(a, b) {
  const A = new Set(a), B = new Set(b);
  if (!A.size && !B.size) return 1;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / (A.size + B.size - inter);
}

// Returns 0..1. Order-aware (LCS) so it measures "word for word", not just shared vocabulary.
function similarity(textA, textB) {
  const a = tokens(normalise(textA)), b = tokens(normalise(textB));
  if (!a.length || !b.length) return 0;
  if (jaccard(a, b) < 0.45) return Math.max(0, jaccard(a, b) * 0.5); // cheap early exit
  return (2 * lcsLen(a, b)) / (a.length + b.length);
}

const DUPLICATE_THRESHOLD = 0.7;

// Find the closest existing question at or above the threshold.
function findDuplicate(text, existing, threshold = DUPLICATE_THRESHOLD) {
  let best = null;
  for (const q of existing) {
    const s = similarity(text, q.text);
    if (s >= threshold && (!best || s > best.score)) best = { id: q._id || q.id, text: q.text, score: s };
  }
  return best;
}

module.exports = { normalise, similarity, findDuplicate, DUPLICATE_THRESHOLD };
