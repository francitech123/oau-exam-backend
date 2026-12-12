// Builds data/catalog.json (one searchable list of courses) from the parsed CCMAS data.
// Usage: node scripts/build-catalog.js
// - One entry per course code. If a code is used for genuinely different courses
//   (e.g. ARC 101 Archaeology vs Architecture) each gets its own entry and the app asks the student to choose.
const fs = require('fs'), path = require('path');
const src = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/source/ccmas-parsed.json'), 'utf8'));

const clean = t => String(t || '').replace(/\s+/g, ' ').replace(/[,;:\s]+$/, '').trim();
const tok = t => new Set(clean(t).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(w => w.length > 1 && !['and', 'the', 'of', 'in', 'to', 'for'].includes(w)));
const jac = (a, b) => { let i = 0; for (const x of a) if (b.has(x)) i++; return i / (a.size + b.size - i || 1); };
const slug = s => clean(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const tri = t => { const s = ' ' + clean(t).toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' '; const o = new Set(); for (let i = 0; i < s.length - 2; i++) o.add(s.slice(i, i + 3)); return o; };
const dice = (a, b) => { let i = 0; for (const x of a) if (b.has(x)) i++; return (2 * i) / (a.size + b.size || 1); };
const mode = arr => { const m = new Map(); for (const x of arr) m.set(x, (m.get(x) || 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1])[0][0]; };
const rule = code => (parseInt(code.match(/(\d{3})/)[1], 10) % 2 ? 1 : 2);

const byCode = new Map();
for (const p of src) for (const c of p.courses) {
  if (!c.code || clean(c.title).length < 4) continue; // skip empty/garbled titles
  if (!byCode.has(c.code)) byCode.set(c.code, []);
  byCode.get(c.code).push({ ...c, programme: p.programme, faculty: p.faculty });
}

const catalog = [], conflicts = [];
for (const [code, list] of byCode) {
  // cluster by title similarity
  const clusters = [];
  for (const c of list) {
    const t = tok(c.title);
    const tg = tri(c.title);
    const hit = clusters.find(cl => jac(cl.tokens, t) >= 0.5 || dice(cl.tri, tg) >= 0.8 || clean(c.title).toLowerCase().includes(cl.key) || cl.key.includes(clean(c.title).toLowerCase()));
    if (hit) hit.items.push(c); else clusters.push({ key: clean(c.title).toLowerCase(), tokens: t, tri: tg, items: [c] });
  }
  // tiny clusters next to a dominant one are parsing noise or typos, not a different course
  clusters.sort((a, b) => b.items.length - a.items.length);
  const big = clusters[0].items.length;
  if (big > 3) for (let k = clusters.length - 1; k > 0; k--) {
    const small = clusters[k], dom = clusters[0];
    const tiny = small.items.length < Math.max(2, 0.2 * big);
    // a tiny cluster from a DIFFERENT faculty document with a clearly different title is a real clash (e.g. ARC 101); otherwise it is a typo or parse glitch
    const domFac = new Set(dom.items.map(i => i.faculty));
    const otherFaculty = small.items.every(i => !domFac.has(i.faculty)) && dice(small.tri, dom.tri) < 0.4;
    if (tiny && !otherFaculty) { dom.items.push(...small.items); clusters.splice(k, 1); }
  }
  for (const cl of clusters) {
    const items = cl.items;
    const title = mode(items.map(i => clean(i.title)));
    const withOutline = items.filter(i => i.topics && i.topics.length);
    // use the most common outline, tie-break by longest
    const outline = withOutline.length ? (() => { const m = new Map(); for (const i of withOutline) { const k = i.topics.join('|'); m.set(k, (m.get(k) || [0, i])); m.get(k)[0]++; } return [...m.values()].sort((a, b) => b[0] - a[0] || b[1].topics.length - a[1].topics.length)[0][1].topics; })() : [];
    const key = clusters.length === 1 ? code : `${code}~${slug(title)}`;
    const special = items.some(i => i.semBasis === 'special');
    catalog.push({
      courseKey: key, code, title, level: mode(items.map(i => i.level)),
      semester: special ? 0 : rule(code), semesterBasis: special ? 'special' : 'rule',
      units: mode(items.map(i => i.units)), status: mode(items.map(i => i.status)),
      topicsPlaceholder: !outline.length,
      topics: (outline.length ? outline : ['General']).map((t, i) => ({ topicId: `${key}-T${String(i + 1).padStart(2, '0')}`, order: i + 1, title: t })),
      programmes: [...new Set(items.map(i => i.programme))].length
    });
  }
  if (clusters.length > 1) conflicts.push(code + ': ' + clusters.map(c => mode(c.items.map(i => clean(i.title)))).join(' | '));
}
catalog.sort((a, b) => a.code.localeCompare(b.code) || a.title.localeCompare(b.title));
fs.writeFileSync(path.join(__dirname, '../data/catalog.json'), JSON.stringify({ draft: true, builtAt: new Date().toISOString(), note: 'DRAFT built from the parsed CCMAS PDFs. Replace after review.', courses: catalog }));
fs.writeFileSync(path.join(__dirname, '../data/source/code-conflicts.txt'), conflicts.join('\n'));
const idx = path.join(__dirname, '../data/questions/_index.json');
if (!fs.existsSync(idx)) fs.writeFileSync(idx, '{}');
console.log(`${catalog.length} catalog entries from ${byCode.size} course codes; ${conflicts.length} codes with different courses`);
