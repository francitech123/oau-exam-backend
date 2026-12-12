const { chat } = require('./groq');

const SYSTEM = `You are Nox, the study assistant inside Xacador, a free exam-practice app for Nigerian university students.
Be accurate, clear and concise. Use simple language and short steps. Use $...$ for inline math and $$...$$ for block math.
If you are not sure about something, say so rather than guessing. Never invent facts, references or sources.`;

const fmtOptions = q => q.options.map((o, i) => `${String.fromCharCode(65 + i)}. ${o.text}`).join('\n');

function explainPrompt(q, userChoice) {
  const correct = String.fromCharCode(65 + q.correctIndex);
  let p = `Question:\n${q.text}\n\nOptions:\n${fmtOptions(q)}\n\nCorrect answer: ${correct}.`;
  if (q.explanation) p += `\nExisting explanation from the question setter: ${q.explanation}`;
  if (userChoice !== undefined && userChoice !== null && userChoice !== q.correctIndex) {
    p += `\n\nThe student chose ${String.fromCharCode(65 + userChoice)}. Explain why that is wrong and why ${correct} is right.`;
  } else {
    p += `\n\nBreak the explanation down step by step so a first-year student can follow. Do not change the correct answer.`;
  }
  p += `\nKeep it under 200 words.`;
  return p;
}

async function explain(q, userChoice) {
  return chat([{ role: 'system', content: SYSTEM }, { role: 'user', content: explainPrompt(q, userChoice) }]);
}

async function followUp(q, history, message) {
  const ctx = `Context question:\n${q.text}\nOptions:\n${fmtOptions(q)}\nCorrect answer: ${String.fromCharCode(65 + q.correctIndex)}.`;
  const msgs = [{ role: 'system', content: SYSTEM + '\n' + ctx }];
  for (const h of (history || []).slice(-6)) msgs.push({ role: h.role === 'assistant' ? 'assistant' : 'user', content: String(h.content || '').slice(0, 800) });
  msgs.push({ role: 'user', content: String(message).slice(0, 800) });
  return chat(msgs, { maxTokens: 700 });
}

async function studyNote(weak) {
  const lines = weak.map(w => `- ${w.title}: ${Math.round(w.accuracy * 100)}% correct over ${w.answered} questions`).join('\n');
  return chat([{ role: 'system', content: SYSTEM }, { role: 'user', content: `A student's weakest topics:\n${lines}\n\nWrite a short, encouraging study plan (max 120 words, 3-4 bullet points). Refer only to the topics listed.` }], { maxTokens: 400 });
}

// Advisory check used at admin upload. Returns { verdict: 'pass'|'warn'|'fail', issues: [] }
async function verifyQuestion(q) {
  const prompt = `Review this multiple-choice exam question for a Nigerian university course.
Question: ${q.text}
Options:\n${fmtOptions(q)}
Marked correct answer: ${String.fromCharCode(65 + q.correctIndex)}
Explanation: ${q.explanation || '(none)'}

Check: (1) Is the marked answer actually correct? (2) Is more than one option defensible? (3) Is the wording ambiguous? (4) Does the explanation contradict the answer?
Reply with ONLY JSON: {"verdict":"pass"|"warn"|"fail","issues":["short issue", ...]}.
Use "fail" only if the marked answer is clearly wrong. Use "warn" for ambiguity or multiple defensible answers.`;
  const out = await chat([{ role: 'system', content: 'You are a strict exam-question reviewer. Output JSON only.' }, { role: 'user', content: prompt }], { json: true, temperature: 0, maxTokens: 300 });
  try {
    const j = JSON.parse(out);
    const verdict = ['pass', 'warn', 'fail'].includes(j.verdict) ? j.verdict : 'warn';
    return { verdict, issues: Array.isArray(j.issues) ? j.issues.slice(0, 5).map(String) : [] };
  } catch (e) {
    return { verdict: 'warn', issues: ['AI review returned an unreadable result'] };
  }
}

module.exports = { explain, followUp, studyNote, verifyQuestion };

async function ask(history, message) {
  const msgs = [{ role: 'system', content: SYSTEM }];
  for (const h of (history || []).slice(-6)) msgs.push({ role: h.role === 'assistant' ? 'assistant' : 'user', content: String(h.content || '').slice(0, 800) });
  msgs.push({ role: 'user', content: String(message).slice(0, 800) });
  return chat(msgs, { maxTokens: 700 });
}
module.exports.ask = ask;
