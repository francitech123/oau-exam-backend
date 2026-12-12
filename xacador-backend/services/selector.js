// Pure question-selection logic (no DB), so it can be unit tested.
// Modes:
//  study: exact topic.
//  test : questions from the first 3-5 curriculum topics, strongly weighted to the first 2.
//  exam : random across all topics.
// Weak topics (accuracy history) get a weight boost in test and exam.

const TEST_WEIGHTS = [4, 4, 2, 1, 1]; // topics 1..5

function topicWeights({ mode, topics, weakness = {} }) {
  const ordered = [...topics].sort((a, b) => a.order - b.order);
  let pool, base;
  if (mode === 'test') {
    const n = Math.min(ordered.length, 5);
    pool = ordered.slice(0, Math.max(n, Math.min(3, ordered.length)));
    base = pool.map((_, i) => TEST_WEIGHTS[i] || 1);
  } else {
    pool = ordered;
    base = pool.map(() => 1);
  }
  return pool.map((t, i) => ({
    topicId: t.topicId,
    weight: base[i] * (1 + 2 * (weakness[t.topicId] || 0)) // weakness 0..1
  }));
}

function shuffle(arr, rng) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * @param candidates  { topicId: [questionId,...] }
 * @param seen        Set of questionIds the user answered recently
 * @returns array of questionIds (length <= count)
 */
function selectQuestions({ mode, topics, candidates, count, seen = new Set(), weakness = {}, topicId, rng = Math.random }) {
  if (mode === 'study') {
    const ids = (candidates[topicId] || []).map(String);
    const unseen = shuffle(ids.filter(i => !seen.has(i)), rng);
    const old = shuffle(ids.filter(i => seen.has(i)), rng);
    return [...unseen, ...old].slice(0, count);
  }

  const weights = topicWeights({ mode, topics, weakness });
  const buckets = {};
  for (const w of weights) {
    const ids = (candidates[w.topicId] || []).map(String);
    buckets[w.topicId] = {
      unseen: shuffle(ids.filter(i => !seen.has(i)), rng),
      seen: shuffle(ids.filter(i => seen.has(i)), rng)
    };
  }

  const picked = [];
  const live = weights.filter(w => buckets[w.topicId].unseen.length + buckets[w.topicId].seen.length > 0);
  while (picked.length < count && live.length) {
    const total = live.reduce((s, w) => s + w.weight, 0);
    let r = rng() * total, idx = 0;
    for (; idx < live.length; idx++) { r -= live[idx].weight; if (r <= 0) break; }
    const w = live[Math.min(idx, live.length - 1)];
    const b = buckets[w.topicId];
    picked.push(b.unseen.length ? b.unseen.pop() : b.seen.pop());
    if (!b.unseen.length && !b.seen.length) live.splice(live.indexOf(w), 1);
  }
  return shuffle(picked, rng);
}

// accuracy -> weakness 0..1. Needs >= 5 answers in a topic before it counts.
function weaknessFromStats(stats) {
  const out = {};
  for (const s of stats) {
    if (s.answered >= 5) out[s.topicId] = Math.max(0, 1 - s.correct / s.answered);
  }
  return out;
}

module.exports = { selectQuestions, topicWeights, weaknessFromStats };
