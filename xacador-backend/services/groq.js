// Groq is the only AI provider. Uses Node 18+ global fetch.
const URL = 'https://api.groq.com/openai/v1/chat/completions';

async function once(model, messages, { json = false, temperature = 0.3, maxTokens = 900 } = {}) {
  const res = await fetch(URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: JSON.stringify({
      model, messages, temperature, max_tokens: maxTokens,
      ...(json ? { response_format: { type: 'json_object' } } : {})
    })
  });
  if (!res.ok) {
    const err = new Error(`Groq ${res.status}`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  return (data.choices && data.choices[0] && data.choices[0].message.content || '').trim();
}

async function chat(messages, opts = {}) {
  if (!process.env.GROQ_API_KEY) { const e = new Error('AI not configured'); e.status = 503; throw e; }
  const models = [process.env.GROQ_MODEL || 'llama-3.3-70b-versatile', process.env.GROQ_FALLBACK_MODEL || 'llama-3.1-8b-instant'];
  let lastErr;
  for (const m of models) {
    try { return await once(m, messages, opts); }
    catch (e) { lastErr = e; if (e.status && e.status < 429 && e.status !== 408) break; }
  }
  throw lastErr;
}

module.exports = { chat };
