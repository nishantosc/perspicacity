// Nightly content factory.
// Asks Gemini for fresh bits, has a second pass fact-check them, drops duplicates, remixes existing papers and cases,
// turns the newest feed articles into bits (with Google Search grounding), and writes one small file per run.
// Needs GEMINI_API_KEY. FACTORY_FAKE=1 runs the whole pipeline offline with canned answers (for testing).
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const data = join(root, 'data'), outDir = join(data, 'generated');
// Keys, tried in order: the GEMINI_API_KEY secret, then GEMINI_API_KEY_2 to _4, then the built-in keys (js/keys.js).
// When one runs out (daily quota) or is rejected, the next takes over.
import { builtinKeys } from '../js/keys.js';
const KEYS = [...new Set([process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_2, process.env.GEMINI_API_KEY_3, process.env.GEMINI_API_KEY_4, ...builtinKeys()].map(k => (k || '').trim()).filter(Boolean))];
let keyAt = 0;
const key = () => KEYS[keyAt];
const nextKey = why => { if (keyAt + 1 >= KEYS.length) return false; keyAt++; models = []; console.log(`Key ${keyAt} of ${KEYS.length - 1} ${why}; trying the next key.`); return true; };
const KEY = KEYS[0], FAKE = process.env.FACTORY_FAKE === '1';
const MAX_CALLS = Number(process.env.FACTORY_MAX_CALLS) || 30;
const FIELDS_PER_RUN = Number(process.env.FACTORY_FIELDS) || 6;
const API = 'https://generativelanguage.googleapis.com/v1beta';
if (!KEY && !FAKE) { console.error('No Gemini key: set GEMINI_API_KEY or add keys to js/keys.js.'); process.exit(1); }

const FIELD_NAMES = { ai: 'AI and machine learning', biotech: 'biology and biotechnology', cloud: 'cloud and software infrastructure', design: 'design and product', econ: 'economics', energy: 'energy and climate', finance: 'finance and markets', health: 'health and the human body', history: 'history', ideas: 'big ideas and how things work', math: 'mathematics', mind: 'psychology and the mind', money: 'personal money', philosophy: 'philosophy and ethics', security: 'security and privacy', space: 'space and astronomy', systems: 'computer systems and the internet', physics: 'physics', hardware: 'computer hardware and chips', startups: 'entrepreneurship and startups', robotics: 'robotics and control' };
const KINDS = ['Myth vs fact', 'Word origin', 'What if', 'Mind-blowing number', 'Tiny story', 'How it works', 'Analogy', 'Predict the outcome', 'Fresh', 'Connection'];
const pick = (arr, n) => [...arr].sort(() => Math.random() - 0.5).slice(0, n);
const norm = s => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 70);
const readJSON = (p, fallback) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return fallback; } };

// ---------- talking to Gemini ----------
let calls = 0, models = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function http(url, body, headers) {
  const r = await fetch(url, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60000) });
  if (!r.ok) { const e = new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 700)}`); e.status = r.status; throw e; }
  return r.json();
}
const version = n => parseFloat((n.match(/(\d+(?:\.\d+)?)/) || [0, 0])[1]);
async function pickModels() {
  const j = await http(`${API}/models?pageSize=200`, null, { 'x-goog-api-key': key() });
  const ok = n => /^gemini/.test(n) && !/preview|exp|image|tts|live|embed|audio|robotics|aqa|vision/.test(n);
  const names = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace(/^models[/]/, '')).filter(ok);
  // Most reliable first: newest Flash-Lite, then Flash, then the rest.
  return names.sort((a, b) => (/flash-lite/.test(b) - /flash-lite/.test(a)) || (/flash/.test(b) - /flash/.test(a)) || version(b) - version(a));
}
async function generate(model, prompt, grounded) {
  if (!grounded) {
    try {
      const j = await http(`${API}/openai/chat/completions`, { model, messages: [{ role: 'user', content: prompt }] }, { Authorization: 'Bearer ' + key() });
      return j.choices?.[0]?.message?.content || '';
    } catch (e) { if (![400, 401, 403, 404].includes(e.status)) throw e; }
  }
  const body = { contents: [{ parts: [{ text: prompt }] }] };
  if (grounded) body.tools = [{ google_search: {} }];
  const j = await http(`${API}/models/${model}:generateContent`, body, { 'x-goog-api-key': key() });
  return (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
}
// Walks the models until one answers. Every attempt counts against the call budget.
const PACE_MS = Number(process.env.FACTORY_PACE_MS) || 4000;
let dailyQuotaHit = false;
async function ask(prompt, { kind, grounded } = {}) {
  if (FAKE) return fake(kind, prompt);
  if (dailyQuotaHit) throw new Error('daily quota used up (budget)');
  if (!models.length) {
    try { models = await pickModels(); }
    catch (e) { if ([400, 401, 403, 429].includes(e.status) && nextKey(`could not list models (${e.status})`)) return ask(prompt, { kind, grounded }); throw e; }
  }
  let lastErr;
  for (const model of models.slice(0, 3)) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (calls >= MAX_CALLS) throw new Error('call budget used up');
      calls++;
      await sleep(PACE_MS); // stay under the free per-minute limit
      try { return await generate(model, prompt, grounded); }
      catch (e) {
        lastErr = e;
        if (e.status === 429 && /PerDay|per day/i.test(e.message)) { if (nextKey('used up its daily quota')) return ask(prompt, { kind, grounded }); dailyQuotaHit = true; throw new Error('daily quota used up (budget)'); }
        if ([401, 403].includes(e.status) || (e.status === 400 && /api key/i.test(e.message))) { if (nextKey(`was rejected (${e.status})`)) return ask(prompt, { kind, grounded }); throw e; }
        if (e.status === 429 && attempt === 0) { await sleep(25000); continue; } // a per-minute limit: wait, then retry this model once
        if (![0, 404, 429, 500, 502, 503, 504].includes(e.status) && !/AbortError|timeout/i.test(String(e))) throw e;
        break; // try the next model
      }
    }
  }
  throw lastErr || new Error('no model answered');
}
const parse = text => { try { return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch { return null; } };

// ---------- what is already there (for duplicates) ----------
const bundle = Object.fromEntries(['sparks', 'stories', 'papers', 'investigations'].map(k => [k, readJSON(join(data, 'parts', k + '.json'), [])]));
const index = readJSON(join(outDir, 'index.json'), { files: [], done: [] });
const seen = new Set();
(bundle.sparks || []).forEach(f => (f.sparks || []).forEach(s => seen.add(norm(s.fact))));
(bundle.stories || []).forEach(f => (f.stories || []).forEach(s => seen.add(norm(s.title))));
(bundle.papers || []).forEach(p => seen.add(norm(p.title)));
for (const f of index.files.slice(-120)) (readJSON(join(outDir, f), { bits: [] }).bits || []).forEach(b => seen.add(norm(b.s?.fact || b.n?.title || b.x?.title || b.c?.title)));
(bundle.investigations || []).forEach(x => seen.add(norm(x.title)));
const sampleTitles = pick([...seen], 25);

// ---------- shapes ----------
const str = (v, a, b) => typeof v === 'string' && v.trim().length >= a && v.trim().length <= b;
function clean(b, field) {
  if (!b) return null;
  if (b.type === 'spark') {
    const o = b.options;
    if (!str(b.fact, 30, 420) || !str(b.q, 8, 200) || !Array.isArray(o) || o.length < 3 || o.length > 4 || !o.every(x => str(x, 1, 140)) || !Number.isInteger(b.answer) || b.answer < 0 || b.answer >= o.length || !str(b.why, 20, 400)) return null;
    return { type: 'spark', field, key: norm(b.fact), s: { fact: b.fact.trim(), q: b.q.trim(), options: o.map(x => x.trim()), answer: b.answer, why: b.why.trim() } };
  }
  if (b.type === 'note') {
    if (!str(b.title, 8, 100) || !str(b.body, 80, 1100)) return null;
    return { type: 'note', field, key: norm(b.title), n: { kind: KINDS.includes(b.kind) ? b.kind : 'Fresh', title: b.title.trim(), body: b.body.trim(), ...(b.source ? { source: b.source } : {}) } };
  }
  if (b.type === 'gstory') {
    const sl = b.slides;
    if (!str(b.title, 8, 100) || !str(b.hook, 60, 500) || !Array.isArray(sl) || sl.length < 4 || sl.length > 7 || !sl.every(x => str(x?.h, 3, 80) && str(x?.text, 60, 600)) || !str(b.why, 30, 500)) return null;
    const x = { kind: b.kind === 'Investigation' ? 'Investigation' : 'Story', title: b.title.trim(), date: str(b.date, 3, 40) ? b.date.trim() : '', hook: b.hook.trim(), slides: sl.map(y => ({ h: y.h.trim(), text: y.text.trim() })), why: b.why.trim() };
    const o = b.options;
    if (str(b.q, 8, 200) && Array.isArray(o) && o.length >= 3 && o.length <= 4 && o.every(z => str(z, 1, 140)) && Number.isInteger(b.answer) && b.answer >= 0 && b.answer < o.length) Object.assign(x, { q: b.q.trim(), options: o.map(z => z.trim()), answer: b.answer });
    return { type: 'gstory', field, key: norm(b.title), x };
  }
  return null;
}
const fresh = list => list.filter(b => b && !seen.has(b.key) && (seen.add(b.key), true));

// ---------- stage 1: new bits per field, each batch fact-checked by a second pass ----------
async function newBits(field) {
  const prompt = `You write short learning bits for a curious adult who loves wow facts. Field: ${FIELD_NAMES[field]}.
Write 10 bits as JSON: {"bits":[...]}. Mix 4 "spark" and 6 "note".
Rules: only well-established facts you are highly confident about. Nothing from recent news. No unverifiable superlatives. Concrete, vivid, a little witty, no filler.
spark = {"type":"spark","fact":"1-2 sentences","q":"a question about the fact","options":["a","b","c"],"answer":<index of the correct option>,"why":"1-2 sentences"}
note = {"type":"note","kind":"Myth vs fact" | "Word origin" | "What if" | "Mind-blowing number" | "Tiny story" | "How it works","title":"max 80 characters","body":"2-3 short paragraphs separated by a blank line, 40-110 words in total"}
Avoid topics like these, which already exist: ${sampleTitles.join('; ')}.`;
  const made = fresh((parse(await ask(prompt, { kind: 'gen' }))?.bits || []).map(b => clean(b, field)));
  if (!made.length) return [];
  const list = made.map((b, i) => `${i}: ${b.s ? b.s.fact + ' (answer: ' + b.s.options[b.s.answer] + ')' : b.n.title + ' - ' + b.n.body}`).join('\n');
  const verdict = parse(await ask(`Fact-check each item. Be strict: ok=false if any claim is wrong, doubtful, outdated or you are not sure.\nReturn JSON only: {"verdicts":[{"i":0,"ok":true}]}\n\n${list}`, { kind: 'verify' }));
  const ok = new Set((verdict?.verdicts || []).filter(v => v.ok === true).map(v => v.i));
  return made.filter((_, i) => ok.has(i));
}

// ---------- stage 2: remix papers and cases into new formats (grounded in the text itself) ----------
async function remix() {
  const pool = [...(bundle.papers || []).map(p => ({ title: p.title, text: p.hook, field: p.field })), ...(bundle.investigations || []).map(x => ({ title: x.title, text: x.hook, field: x.field }))].filter(x => x.text);
  const src = pick(pool, 4);
  if (!src.length) return [];
  const prompt = `Using ONLY the text provided for each source, write 2 bits per source as JSON {"bits":[...]}: one "spark" (a quiz) and one "note" of kind "Analogy" or "Predict the outcome". Add "src": the source number to every bit. Do not add facts that are not in the text.
Shapes: spark = {"type":"spark","src":0,"fact":"...","q":"...","options":["a","b","c"],"answer":0,"why":"..."}  note = {"type":"note","src":0,"kind":"Analogy","title":"...","body":"2 short paragraphs"}
${src.map((x, i) => `Source ${i}: ${x.title}. ${x.text}`).join('\n')}`;
  const out = (parse(await ask(prompt, { kind: 'remix' }))?.bits || []).map(b => { const s = src[b.src]; const c = clean(b, s?.field || 'ideas'); if (c && c.n && s) c.n.source = { title: s.title }; return c; });
  return fresh(out);
}

// ---------- stage 2b: a true story and a real investigation each night, fact-checked by a second pass ----------
async function stories() {
  const picks = pick(Object.keys(FIELD_NAMES), 2);
  const prompt = `Write 2 slideshow stories for a curious adult as JSON {"bits":[...]}: item 0 is a "Story" (a real historical event or discovery) in the field "${FIELD_NAMES[picks[0]]}", item 1 is an "Investigation" (a real failure, outage, accident or mystery; walk through the clues, then the root cause) in the field "${FIELD_NAMES[picks[1]]}".
Rules: only well-documented real events you are highly confident about; exact dates and numbers only if you are sure; no invented quotes; vivid, concrete, a little witty. 5 or 6 slides each, 40-90 words per slide. The final slide of an Investigation reveals the root cause. Add a quiz: for a Story ask about the key idea; for an Investigation ask "what was the root cause?".
Shape: {"type":"gstory","kind":"Story"|"Investigation","field":"${picks[0]}"|"${picks[1]}","title":"max 80 characters","date":"e.g. March 1979","hook":"2 sentences","slides":[{"h":"short heading","text":"..."}],"why":"1-2 sentences on why it matters","q":"...","options":["a","b","c"],"answer":0}
Avoid topics like these, which already exist: ${sampleTitles.join('; ')}.`;
  const made = fresh((parse(await ask(prompt, { kind: 'story' }))?.bits || []).map((b, i) => clean(b, FIELD_NAMES[b?.field] ? b.field : picks[i === 1 ? 1 : 0])));
  if (!made.length) return [];
  const list = made.map((b, i) => `${i}: ${b.x.title}. ${b.x.hook} ${b.x.slides.map(s => s.text).join(' ')}`).join('\n\n');
  const verdict = parse(await ask(`Fact-check each story. Be strict: ok=false if any claim, date, number or name is wrong, doubtful or invented.\nReturn JSON only: {"verdicts":[{"i":0,"ok":true}]}\n\n${list}`, { kind: 'verify' }));
  const ok = new Set((verdict?.verdicts || []).filter(v => v.ok === true).map(v => v.i));
  return made.filter((_, i) => ok.has(i));
}

// ---------- stage 2c: connect two ideas from different fields (the "aha" bits that make 17 fields worth having) ----------
async function connections() {
  const all = (bundle.sparks || []).flatMap(f => (f.sparks || []).map(s => ({ fact: s.fact, field: f.field }))).filter(s => s.fact);
  const pairs = [];
  for (let k = 0; k < 40 && pairs.length < 3; k++) { const [a, b] = pick(all, 2); if (a && b && a.field !== b.field) pairs.push([a, b]); }
  if (!pairs.length) return [];
  const prompt = `For each pair of facts below, write ONE "Connection" bit that reveals a genuine, non-obvious link between them: a shared principle, mechanism, pattern or piece of history. It should give the reader an "aha" and help them remember both ideas.
Rules: only well-established facts; the link must be real, not a pun or a stretch. If there is no honest link for a pair, return {"type":"skip","src":<n>} for it.
Return JSON {"bits":[...]}, one per pair, shape: {"type":"note","src":0,"kind":"Connection","title":"max 80 characters, name both ideas","body":"2-3 short paragraphs separated by a blank line, 50-110 words"}
${pairs.map(([a, b], i) => `Pair ${i}: (${FIELD_NAMES[a.field]}) ${a.fact} || (${FIELD_NAMES[b.field]}) ${b.fact}`).join('\n')}`;
  const made = fresh((parse(await ask(prompt, { kind: 'connect' }))?.bits || []).map(b => { const p = pairs[b?.src]; return p ? clean({ ...b, kind: 'Connection' }, p[0].field) : null; }));
  if (!made.length) return [];
  const list = made.map((b, i) => `${i}: ${b.n.title} - ${b.n.body}`).join('\n');
  const verdict = parse(await ask(`Fact-check each item. Be strict: ok=false if any claim is wrong or doubtful, or if the link it draws is forced or misleading.
Return JSON only: {"verdicts":[{"i":0,"ok":true}]}

${list}`, { kind: 'verify' }));
  const ok = new Set((verdict?.verdicts || []).filter(v => v.ok === true).map(v => v.i));
  return made.filter((_, i) => ok.has(i));
}

// ---------- stage 2d: one full investigation a night (a real detective case), with every source link checked ----------
// Shape matches docs/CONTENT-SPEC.md section 4, so it opens in the Investigations page like the hand-written cases.
const arr = (v, a, b, n = 1) => Array.isArray(v) && v.length >= n && v.every(x => str(x, a, b));
function cleanCase(b, field) {
  if (!b || !str(b.title, 8, 90) || !str(b.date, 3, 40) || !str(b.hook, 40, 300) || !arr(b.setting, 60, 900, 2) || !arr(b.clues, 20, 400, 3) || !str(b.question, 8, 160) || !arr(b.reveal, 60, 1100, 2) || !arr(b.lessons, 10, 240, 3) || !str(b.impact, 10, 300)) return null;
  const tl = b.timeline, o = b.options, rc = b.recall, cd = b.cards;
  if (!Array.isArray(tl) || tl.length < 3 || !tl.every(e => str(e?.t, 1, 40) && str(e?.text, 5, 300))) return null;
  if (!Array.isArray(o) || o.length < 3 || o.length > 4 || !o.every(x => str(x?.text, 3, 200) && str(x?.feedback, 10, 300)) || o.filter(x => x.correct === true).length !== 1) return null;
  if (!Array.isArray(rc) || rc.length < 3 || !rc.every(r => str(r?.q, 8, 200) && Array.isArray(r.options) && r.options.length >= 3 && r.options.length <= 4 && Number.isInteger(r.answer) && r.answer >= 0 && r.answer < r.options.length && str(r.why, 8, 300))) return null;
  if (!Array.isArray(cd) || cd.length < 2 || !cd.every(c => str(c?.front, 4, 200) && str(c?.back, 4, 300))) return null;
  if (!Array.isArray(b.sources) || !b.sources.length) return null;
  const c = {
    title: b.title.trim(), date: b.date.trim(), field, hook: b.hook.trim(), setting: b.setting, timeline: tl.map(e => ({ t: e.t.trim(), text: e.text.trim() })),
    clues: b.clues, question: b.question.trim(), options: o.map(x => ({ text: x.text.trim(), correct: x.correct === true, feedback: x.feedback.trim() })),
    reveal: b.reveal, lessons: b.lessons, impact: b.impact.trim(), sources: b.sources.filter(s => str(s?.title, 3, 160) && /^https:\/\//.test(s?.url || '')),
    recall: rc.map(r => ({ q: r.q, options: r.options, answer: r.answer, why: r.why })), cards: cd.map(x => ({ front: x.front, back: x.back })),
  };
  return { type: 'gcase', field, key: norm(c.title), c };
}
// A source only stays if it actually loads; a case with no working source is dropped.
async function liveLinks(sources) {
  if (FAKE) return sources;
  const ok = [];
  for (const s of sources) {
    try { const r = await fetch(s.url, { redirect: 'follow', signal: AbortSignal.timeout(12000), headers: { 'user-agent': 'perspicacity-factory/1.0 (link check)' } }); if (r.ok) ok.push(s); } catch { }
  }
  return ok;
}
async function caseFiles() {
  const field = pick(Object.keys(FIELD_NAMES), 1)[0];
  const existing = [...(bundle.investigations || []).map(x => x.title), ...sampleTitles].slice(0, 70);
  const prompt = `Write ONE detective case for a learning app, about a real, well-documented failure, outage, accident, scandal or scientific mystery in the field of ${FIELD_NAMES[field]} (or closely related). The player reads the setting, timeline and clues, then guesses the root cause from the options, then reads the reveal.
Rules: only events you are highly confident about, with documented causes. Exact dates, numbers and names only if you are sure. No invented quotes. Plain, vivid, a little witty. The clues must be fair: together they point to the true cause without stating it. Wrong options must be plausible. Exactly one option is correct.
Sources: 2 or 3 real URLs that exist, preferably the English Wikipedia article (https://en.wikipedia.org/wiki/Exact_Title) and an official report.
Do not pick any of these, which already exist: ${existing.join('; ')}.
Return JSON only, this exact shape:
{"title":"max 80 characters","date":"e.g. 4 June 1996","hook":"one gripping sentence","setting":["2-3 short paragraphs"],"timeline":[{"t":"time or date","text":"what happened"}],"clues":["3-5 clues"],"question":"What caused it?","options":[{"text":"...","correct":false,"feedback":"one sentence"}],"reveal":["2-4 paragraphs: what really happened"],"lessons":["3-4 one-line lessons"],"impact":"one line: the cost or consequence","sources":[{"title":"...","url":"https://..."}],"recall":[{"q":"...","options":["a","b","c"],"answer":0,"why":"one sentence"}],"cards":[{"front":"...","back":"..."}]}
recall has 3 questions about the big ideas, cards has 2-3 flashcards.`;
  const made = fresh([cleanCase(parse(await ask(prompt, { kind: 'case' })), field)]);
  if (!made.length) return [];
  const cs = made[0];
  cs.c.sources = await liveLinks(cs.c.sources);
  if (!cs.c.sources.length) { console.warn('case dropped: no source link loads'); return []; }
  const c = cs.c;
  const verdict = parse(await ask(`Fact-check this detective case about a real event. Be strict: ok=false if any claim, date, number, name or the stated root cause is wrong, doubtful or invented, or if the option marked correct is not the documented cause.
Return JSON only: {"verdicts":[{"i":0,"ok":true}]}

0: ${c.title} (${c.date}). ${c.setting.join(' ')} Timeline: ${c.timeline.map(e => e.t + ' ' + e.text).join('; ')}. Clues: ${c.clues.join(' ')} Marked correct: ${c.options.find(o => o.correct).text}. Reveal: ${c.reveal.join(' ')} Impact: ${c.impact}`, { kind: 'verify' }));
  return (verdict?.verdicts || []).some(v => v.i === 0 && v.ok === true) ? [cs] : [];
}

// ---------- stage 3: newest feed articles become bits (grounded with Google Search) ----------
async function fromFeed() {
  const items = (readJSON(join(data, 'feed.json'), { items: [] }).items || []).filter(i => i.type === 'article' && !index.done.includes(i.url)).slice(0, 8);
  const out = [];
  let searched = 0, searchBlocked = false;
  for (const it of items) {
    const source = (it.text || it.summary || '').slice(0, 1500);
    if (!source && (searchBlocked || searched >= 3)) continue; // Google Search lookups are limited on the free tier
    try {
      const prompt = source
        ? `Write ONE short, vivid learning bit about this article, using ONLY the text provided. Return JSON: {"type":"note","kind":"Fresh","title":"max 80 characters","body":"2 short paragraphs, 40-100 words"}. Do not add facts that are not in the text.
Title: ${it.title}
Text: ${source}`
        : `Use Google Search to find what this article reports: "${it.title}" (${it.url}). Write ONE short, vivid learning bit about it as JSON: {"type":"note","kind":"Fresh","title":"max 80 characters","body":"2 short paragraphs, 40-100 words"}. Only include facts you can ground in what you find. If you cannot verify it, return {"skip":true}.`;
      if (!source) searched++;
      const j = parse(await ask(prompt, { kind: 'feed', grounded: !source }));
      if (j && !j.skip) { const c = clean({ ...j, type: 'note' }, it.field || 'ideas'); if (c) { c.n.source = { title: it.source || 'Source', url: it.url }; out.push(c); } }
      index.done.push(it.url);
    } catch (e) {
      console.warn('feed item skipped:', it.title, '-', String(e.message).slice(0, 120));
      if (/budget/.test(e.message)) break;
      if (!source && /429/.test(e.message)) searchBlocked = true;
    }
  }
  return fresh(out);
}

// ---------- offline stand-in for tests ----------
function fake(kind, prompt) {
  const n = Math.random().toString(36).slice(2, 8);
  if (kind === 'verify') return JSON.stringify({ verdicts: [0, 1, 2, 3, 4].map(i => ({ i, ok: i !== 2 })) });
  const spark = t => ({ type: 'spark', fact: `Test fact ${t}: octopuses have three hearts and blue blood.`, q: `How many hearts does an octopus have (${t})?`, options: ['One', 'Two', 'Three'], answer: 2, why: 'Two pump blood through the gills and one through the body.' });
  const note = (t, k) => ({ type: 'note', kind: k, title: `Test note ${t}: the word quarantine`, body: `The word comes from quaranta giorni, forty days, the time ships waited outside Venice.\n\nIt shows how public health left its mark on everyday language ${t}.` });
  if (kind === 'story') return JSON.stringify({ bits: ['Story', 'Investigation'].map((k, i) => ({ type: 'gstory', kind: k, field: 'history', title: `Test ${k} ${n}: the lost ship`, date: 'May 1901', hook: 'A ship left port and was never seen again, and the reason took a century to find. This is a test story for the offline pipeline.', slides: [1, 2, 3, 4, 5].map(j => ({ h: `Part ${j}`, text: `This is slide ${j} of a canned test story used only to exercise the pipeline offline, with no real facts in it at all.` })), why: 'It proves the pipeline end to end without any network calls.', q: 'What is this story for?', options: ['Testing', 'News', 'Sport'], answer: 0 })) });
  if (kind === 'feed') return JSON.stringify(note(n, 'Fresh'));
  if (kind === 'case') return JSON.stringify({ title: 'Test case ' + n + ': the silent cron job', date: 'March 2019', hook: 'A nightly job stopped running and nobody noticed for a month. This is a canned offline test case.', setting: ['A canned setting paragraph used only to exercise the factory pipeline offline, long enough to pass the shape checks.', 'A second canned paragraph so the setting has two parts, again only for offline testing of the pipeline.'], timeline: [{ t: 'Day 1', text: 'The job stops.' }, { t: 'Day 30', text: 'Someone notices.' }, { t: 'Day 31', text: 'It is fixed.' }], clues: ['The logs were empty for a month.', 'A config file was renamed.', 'No alert fired when the job went quiet.'], question: 'What caused it?', options: [{ text: 'A renamed config file', correct: true, feedback: 'Yes, the job could not find its config.' }, { text: 'A hacker', correct: false, feedback: 'No sign of an intrusion.' }, { text: 'A power cut', correct: false, feedback: 'The servers stayed up.' }], reveal: ['A canned reveal paragraph long enough to pass the shape checks for offline testing of the pipeline.', 'A second canned reveal paragraph, again only used to test the factory offline.'], lessons: ['Alert on silence, not just errors.', 'Test config changes.', 'Watch your cron jobs.'], impact: 'A month of missing reports.', sources: [{ title: 'Cron on Wikipedia', url: 'https://en.wikipedia.org/wiki/Cron' }], recall: [0, 1, 2].map(i => ({ q: 'Test question ' + i + '?', options: ['a', 'b', 'c'], answer: 0, why: 'Because it is a test.' })), cards: [{ front: 'Test front', back: 'Test back' }, { front: 'Test front 2', back: 'Test back 2' }] });
  if (kind === 'connect') return JSON.stringify({ bits: [{ ...note('c' + n, 'Connection'), src: 0 }, { type: 'skip', src: 1 }, { ...note('c2' + n, 'Connection'), src: 2 }] });
  if (kind === 'remix') return JSON.stringify({ bits: [{ ...spark('r' + n), src: 0 }, { ...note('r' + n, 'Analogy'), src: 0 }] });
  return JSON.stringify({ bits: [spark(n + 'a'), spark(n + 'b'), note(n + 'a', 'Myth vs fact'), note(n + 'b', 'What if'), spark(n + 'c')] });
}

// ---------- run ----------
const today = new Date().toISOString().slice(0, 10);
const fields = pick(Object.keys(FIELD_NAMES), FIELDS_PER_RUN);
const all = [];
for (const f of fields) { try { const got = await newBits(f); console.log(f, '->', got.length, 'bits kept'); all.push(...got); } catch (e) { console.warn(f, 'failed:', e.message); if (/budget/.test(e.message)) break; } }
for (const [name, stage] of [['remix', remix], ['stories', stories], ['case', caseFiles], ['connections', connections], ['feed', fromFeed]]) { try { const got = await stage(); console.log(name, '->', got.length, 'bits kept'); all.push(...got); } catch (e) { console.warn(name, 'failed:', e.message); } }

const stamp = String(Date.now()).slice(-5), file = `${today}-${stamp}.json`;
if (all.length) {
  mkdirSync(outDir, { recursive: true });
  const bits = all.map((b, i) => ({ id: `${today}-${stamp}-${i}`, field: b.field, type: b.type, ...(b.s ? { s: b.s } : b.x ? { x: b.x } : b.c ? { c: b.c } : { n: b.n }) }));
  writeFileSync(join(outDir, file), JSON.stringify({ date: today, bits }, null, 1) + '\n');
  index.files.push(file);
}
index.done = index.done.slice(-500);
writeFileSync(join(outDir, 'index.json'), JSON.stringify(index) + '\n');
console.log(`factory: ${all.length} new bits in ${all.length ? file : 'no file'}; ${calls} Gemini calls used (budget ${MAX_CALLS})`);
