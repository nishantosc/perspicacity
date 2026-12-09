// Gemini. Your key stays in this browser only (localStorage) and is never synced.
// Flow: paste key -> app lists the models your key can use -> picks the most reliable -> keeps trying others if busy.
import { h, md, toast, icon } from './util.js';
import { readAloudButton } from './readaloud.js';
import { voiceChip } from './voicepick.js';
import { builtinKeys } from './keys.js';

const KEY = 'pp.gemini.key', MODEL = 'pp.gemini.model', MODELS = 'pp.gemini.models', CACHE = 'pp.gemini.cache', LENGTH = 'pp.gemini.length';
const API = 'https://generativelanguage.googleapis.com/v1beta';
const MAX_CONTEXT = 4000;

// Keys, in order: your own, your backups (Settings), then the built-in ones (js/keys.js). A key that hits its limit
// rests for a while (pp.gemini.cool) and the next one answers; a key Google rejects rests for hours.
const BACKUPS = 'pp.gemini.backups', COOL = 'pp.gemini.cool';
export const ownKey = () => localStorage.getItem(KEY) || '';
export const backupKeys = () => (localStorage.getItem(BACKUPS) || '').split(/[\s,]+/).filter(Boolean);
export function setBackupKeys(text) { const ks = String(text || '').split(/[\s,]+/).filter(Boolean); ks.length ? localStorage.setItem(BACKUPS, ks.join(' ')) : localStorage.removeItem(BACKUPS); }
export const usingBuiltin = () => !ownKey() && !backupKeys().length;
const allKeys = () => [...new Set([ownKey(), ...backupKeys(), ...builtinKeys()].filter(Boolean))];
const tagOf = k => k.slice(-8);
const cools = () => { try { return JSON.parse(localStorage.getItem(COOL) || '{}'); } catch { return {}; } };
export function restKey(k, ms) { if (!k) return; const c = cools(), now = Date.now(); for (const t in c) if (c[t] < now) delete c[t]; c[tagOf(k)] = now + ms; localStorage.setItem(COOL, JSON.stringify(c)); }
// Keys that are not resting, best first (all of them, if every one is resting).
export const geminiKeys = () => { const ks = allKeys(), c = cools(), now = Date.now(), ok = ks.filter(k => !(c[tagOf(k)] > now)); return ok.length ? ok : ks; };
export const geminiKey = () => geminiKeys()[0] || '';
// How long a key rests after an error: a rate limit for a few minutes, a rejected key for hours. 0 means not the key's fault.
export const restFor = (status, msg = '') => status === 429 ? (/per ?day|PerDay/i.test(msg) ? 3 * 3600e3 : 3 * 60e3)
  : (status === 401 || status === 403 || (status === 400 && /api key/i.test(msg))) ? 6 * 3600e3 : 0;
export const geminiModel = () => localStorage.getItem(MODEL) || '';
export const cachedModels = () => JSON.parse(localStorage.getItem(MODELS) || '[]');
export const ttsModels = () => JSON.parse(localStorage.getItem('pp.gemini.tts') || '[]');
export const callsToday = () => { try { const u = JSON.parse(localStorage.getItem('pp.gemini.usage') || '{}'); return u.d === new Date().toISOString().slice(0, 10) ? u.n : 0; } catch { return 0; } };
export function setGeminiKey(k) { k && k.trim() ? localStorage.setItem(KEY, k.trim()) : localStorage.removeItem(KEY); }
export function setGeminiModel(m) { m && m.trim() ? localStorage.setItem(MODEL, m.trim()) : localStorage.removeItem(MODEL); }
const cache = () => JSON.parse(localStorage.getItem(CACHE) || '{}');
const clip = (s, n = MAX_CONTEXT) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
// A source is text, a function returning text, or a function returning a promise (a video's transcript).
const resolveSrc = async (src, max = MAX_CONTEXT) => clip(typeof src === 'function' ? await src() : await src, max);

// ---- Reply length (applies to every button, the chat box and the full chat) ----
const LENGTHS = { short: ['Short', 'Keep the reply under 60 words.'], medium: ['Medium', 'Keep the reply under 150 words.'], long: ['Long', 'Give a thorough reply of up to 350 words.'] };
export const replyLength = () => (LENGTHS[localStorage.getItem(LENGTH)] ? localStorage.getItem(LENGTH) : 'medium');
const lengthHint = () => LENGTHS[replyLength()][1];
function lengthPicker() {
  const box = h('div', { class: 'gem-length row', role: 'group', 'aria-label': 'Reply length' }, h('span', { class: 'muted tiny' }, 'Reply length'));
  const draw = () => box.replaceChildren(h('span', { class: 'muted tiny' }, 'Reply length'),
    ...Object.entries(LENGTHS).map(([k, [label]]) => h('button', { class: 'btn small' + (replyLength() === k ? ' primary' : ''), onclick: () => { localStorage.setItem(LENGTH, k); draw(); } }, label)));
  draw();
  return box;
}

// ---- Networking ----
function explain(status, msg) {
  if (status === 400 || status === 401 || status === 403) return `Google rejected this key (${status}). Check that it's copied in full and that the Gemini API is enabled for it.`;
  if (status === 404) return `This model isn't available to your key (404).`;
  if (status === 429) return `Quota or rate limit reached (429). Wait a minute, or choose a different model.`;
  return `Gemini returned an error (${status}). ${msg || ''}`.trim();
}
// Sends with the best key; if that key is rate-limited or rejected, it rests and the next key tries.
async function http(url, init = {}, headersFor) {
  if (typeof headersFor !== 'function') return send(url, init, headersFor);
  let last;
  for (const k of geminiKeys().slice(0, 4)) {
    try { return await send(url, init, headersFor(k)); }
    catch (e) { last = e; const rest = restFor(e.status, e.raw); if (!rest) throw e; restKey(k, rest); }
  }
  throw last;
}
async function send(url, init = {}, headers) {
  const ms = init.timeout || 20000, ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms);
  let r;
  try { r = await fetch(url, { ...init, signal: ctl.signal, headers: { 'Content-Type': 'application/json', ...headers } }); }
  catch (err) { const e = new Error(err.name === 'AbortError' ? `Gemini took too long to answer (over ${Math.round(ms / 1000)} seconds).` : 'Could not reach Gemini. Check your connection.'); e.status = 0; throw e; }
  finally { clearTimeout(timer); }
  if (!r.ok) {
    let msg = ''; try { const j = await r.json(); msg = (Array.isArray(j) ? j[0] : j).error?.message || ''; } catch { }
    const e = new Error(explain(r.status, msg) + (msg ? ` Google said: "${msg.slice(0, 140)}"` : '')); e.status = r.status; e.raw = msg; throw e;
  }
  return r.json();
}
const needKey = () => { if (!geminiKey()) throw new Error('Paste your Gemini key first.'); };
// Same style of endpoint as the Chrome side panel (OpenAI-compatible), then Google's native one as a fallback.
const viaOpenAI = (path, init) => http(`${API}/openai${path}`, init, k => ({ Authorization: 'Bearer ' + k }));
const viaNative = (path, init) => http(`${API}${path}`, init, k => ({ 'x-goog-api-key': k }));

export async function listModels() {
  needKey();
  let ids;
  try { ids = ((await viaOpenAI('/models')).data || []).map(m => m.id); }
  catch (e1) {
    try { const j = await viaNative('/models'); ids = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name); }
    catch { throw e1; }
  }
  const names = ids.map(n => n.replace(/^models\//, '')).filter(n => /^gemini/.test(n) && !/embed|tts|image|aqa/.test(n));
  localStorage.setItem('pp.gemini.tts', JSON.stringify(ids.map(n => n.split('/').pop()).filter(n => /tts/.test(n))));
  localStorage.setItem(MODELS, JSON.stringify(names));
  return names;
}

// ---- Choosing a model ----
const usable = n => /^gemini/.test(n) && !/preview|exp|image|tts|live|embed|audio|robotics|aqa/.test(n);
const version = n => parseFloat((n.match(/(\d+(?:\.\d+)?)/) || [0, 0])[1]);
function ranked(names) {
  return names.filter(usable).sort((a, b) => version(b) - version(a) || (/lite/.test(a) - /lite/.test(b)) || a.localeCompare(b));
}
const SEEDS = ['gemini-3.5-flash', 'gemini-3.5-flash-lite'];
// Default = most reliable: newest Flash-Lite (least often overloaded), then regular Flash. Whatever answers is remembered.
function pickModel(names) {
  const r = ranked(names);
  return r.find(n => /flash-lite/.test(n)) || r.find(n => /flash/.test(n)) || r[0] || '';
}
export function activeModel() { return geminiModel() || pickModel(cachedModels()) || SEEDS[1]; }

// ---- Asking ----
// `input` is a prompt string, or a list of {role, content} messages for a conversation.
async function generate(model, input) {
  const messages = typeof input === 'string' ? [{ role: 'user', content: input }] : input;
  let text = '';
  try {
    const j = await viaOpenAI('/chat/completions', { method: 'POST', body: JSON.stringify({ model, messages }) });
    text = (j.choices?.[0]?.message?.content || '').trim();
  } catch (e1) {
    try {
      const sys = messages.filter(m => m.role === 'system').map(m => m.content).join('\n');
      const contents = messages.filter(m => m.role !== 'system').map((m, i) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: (i === 0 && sys ? sys + '\n\n' : '') + m.content }] }));
      const j = await viaNative(`/models/${model}:generateContent`, { method: 'POST', body: JSON.stringify({ contents }) });
      text = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
    } catch { throw e1; }
  }
  if (!text) throw new Error('Gemini sent an empty answer. Try again, or choose another model.');
  try { const d = new Date().toISOString().slice(0, 10), u = JSON.parse(localStorage.getItem('pp.gemini.usage') || '{}'); localStorage.setItem('pp.gemini.usage', JSON.stringify({ d, n: (u.d === d ? u.n : 0) + 1 })); } catch { }
  return text;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const isModelProblem = e => [0, 404, 429, 500, 502, 503, 504].includes(e.status) || /no longer available|not found|not supported|high demand|overloaded/i.test(e.message);

// Keeps going until something answers: every model the key can use, up to 3 rounds. A bad key stops at once.
export async function ask(input, onStatus) {
  needKey();
  const first = activeModel(), c = cache(), cacheable = typeof input === 'string';
  if (cacheable && c[first + '|' + input]) return c[first + '|' + input];
  const order = [...new Set([first, ...ranked(cachedModels()), ...SEEDS])];
  const gone = new Set();
  let firstErr;
  for (let round = 0; round < 3; round++) {
    if (round) { onStatus?.(`All models are busy. Waiting a few seconds, then retrying (round ${round + 1} of 3)…`); await sleep(2500 * round); }
    let anyLeft = false;
    for (const model of order) {
      if (gone.has(model)) continue;
      onStatus?.(`Trying ${model}…`);
      try {
        const text = await generate(model, input);
        if (model !== first) { setGeminiModel(model); toast(`Switched to ${model}`); }
        if (cacheable) {
          const next = cache(); next[model + '|' + input] = text;
          const ks = Object.keys(next); if (ks.length > 400) delete next[ks[0]];
          localStorage.setItem(CACHE, JSON.stringify(next));
        }
        return text;
      } catch (e) {
        firstErr = firstErr || e;
        if (!isModelProblem(e)) throw e;
        if (e.status === 404) gone.add(model); else anyLeft = true;
      }
    }
    if (!anyLeft) break;
  }
  throw firstErr || new Error('No Gemini model answered.');
}

// ---- Videos: Gemini watches a public YouTube video and writes down what is said. Kept on this device. ----
const TX = 'pp.gemini.tx.';
export const cachedTranscript = v => (v?.yt && localStorage.getItem(TX + v.yt)) || '';
export async function videoTranscript(v) {
  if (!v?.yt) return '';
  const hit = cachedTranscript(v); if (hit) return hit;
  needKey();
  const part = { fileData: { fileUri: `https://www.youtube.com/watch?v=${v.yt}` } };
  if (v.start || v.end) part.videoMetadata = { ...(v.start ? { startOffset: v.start + 's' } : {}), ...(v.end ? { endOffset: v.end + 's' } : {}) };
  const body = JSON.stringify({ contents: [{ parts: [part, { text: 'Write a plain transcript of what is said in this video, in order, as short paragraphs. No timestamps and no commentary. If nobody speaks, describe what happens in a few sentences instead.' }] }], generationConfig: { mediaResolution: 'MEDIA_RESOLUTION_LOW' } });
  const order = [...new Set([activeModel(), ...ranked(cachedModels()).filter(n => /flash/.test(n)), ...SEEDS])].slice(0, 4);
  let err;
  for (const m of order) {
    try {
      const j = await viaNative(`/models/${m}:generateContent`, { method: 'POST', body, timeout: 120000 });
      const t = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
      if (!t) continue;
      try { // keep the last 12 transcripts
        const ids = JSON.parse(localStorage.getItem('pp.gemini.txs') || '[]').filter(x => x !== v.yt);
        ids.push(v.yt); while (ids.length > 12) localStorage.removeItem(TX + ids.shift());
        localStorage.setItem('pp.gemini.txs', JSON.stringify(ids)); localStorage.setItem(TX + v.yt, t.slice(0, 30000));
      } catch { }
      return t;
    } catch (e) { err = e; if (!isModelProblem(e)) break; }
  }
  throw err || new Error('Gemini could not read this video.');
}

// ---- Settings: key, model list, connection test ----
export function settingsBlock(onChange) {
  const box = h('div', { class: 'gem-settings' });
  const draw = (msg, tone) => {
    const names = cachedModels(), current = geminiModel() || pickModel(names);
    const keyIn = h('input', { type: 'password', placeholder: ownKey() ? 'Key saved. Paste a new one to replace it' : 'Optional: paste your own Gemini API key', autocomplete: 'off', 'aria-label': 'Gemini API key' });
    const status = h('p', { class: 'gem-status small ' + (tone || 'muted') }, msg || (usingBuiltin() ? `Using the built-in key, so it works without setup. Using ${current || 'the default model'} · ${callsToday()} calls today.` : `Connected key. Using ${current || 'no model yet'} · ${callsToday()} calls today.`));
    const backIn = h('textarea', { class: 'gem-backups', rows: 2, placeholder: 'Backup keys, one per line (used when a key hits its limit)', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Backup Gemini keys' });
    backIn.value = backupKeys().join(String.fromCharCode(10));
    const sel = h('select', { 'aria-label': 'Gemini model', onchange: e => { setGeminiModel(e.target.value); draw(`Model set to ${e.target.value}.`); } },
      (names.length ? names : [current || 'gemini-3.5-flash-lite']).map(n => h('option', { value: n, selected: n === current }, n)));
    const test = async () => {
      if (keyIn.value.trim()) setGeminiKey(keyIn.value);
      setBackupKeys(backIn.value);
      if (!geminiKey()) return draw('Paste a key first.', 'bad');
      draw('Checking your key…');
      try {
        const list = await listModels();
        if (!geminiModel()) setGeminiModel(pickModel(list));
        const reply = await ask('Reply with the single word OK.', m => draw(m));
        draw(`Connected. Using ${activeModel()}. Test reply: ${reply.slice(0, 40)}`, 'good');
        toast('Gemini is connected');
        onChange?.();
      } catch (e) { draw(e.message, 'bad'); }
    };
    const forget = () => { setGeminiKey(''); setGeminiModel(''); localStorage.removeItem(MODELS); toast('Key removed from this device'); draw(); onChange?.(); };
    box.replaceChildren(
      h('div', { class: 'gem-field' }, h('label', { class: 'small' }, 'API key'), h('div', { class: 'row' }, keyIn)),
      h('div', { class: 'gem-field' }, h('label', { class: 'small' }, 'Backup keys'), backIn),
      h('div', { class: 'gem-field' }, h('label', { class: 'small' }, 'Model'), h('div', { class: 'row' }, sel,
        h('button', { class: 'btn small', onclick: async () => { try { await listModels(); draw('Model list refreshed.'); } catch (e) { draw(e.message, 'bad'); } } }, 'Refresh'))),
      status,
      h('div', { class: 'row gem-actions' },
        h('button', { class: 'btn small primary', onclick: test }, 'Save & test'),
        ownKey() ? h('button', { class: 'btn small ghost', onclick: forget }, 'Remove my key') : null));
  };
  draw();
  return box;
}

// ---- Buttons and panel ----
// Each button builds a ready-made prompt around the text on screen. Length comes from the Reply length setting.
export const BUTTONS = [
  ['Explain simpler', 'Explain this in plain words for a curious adult, with one analogy.', true],
  ['Deep dive', 'Write a proper deep dive on this, as a short article of about 700 to 900 words. Use short bold section titles and cover, in this order: what it really is; how it works, step by step; where it came from and the key people or moments; the best real-world examples with concrete numbers; the common misconceptions; the open debates or limits; and why it matters. Be specific and concrete, never vague. End with 3 things worth learning next.', false],
  ['Latest developments', 'What has changed recently on this topic? Give dated bullet points, and say when your knowledge may be out of date.', true],
  ['Quiz me', 'Write three multiple-choice questions (four options each, with the answer marked) that test understanding of this. Plain text, numbered.', false],
  ['Why it matters', 'Explain why this matters today and what it changed.', true],
  ['Go deeper', 'Write a fresh mini-bit that goes one level deeper into the most interesting idea here: a catchy title, then 3 short sentences, then one question to wonder about.', false],
  ['Go sideways', 'Write a fresh mini-bit about a surprising, well-established topic that is related to this but different: a catchy title, then 3 short sentences, then one question to wonder about.', false],
];
const withContext = (instruction, text) => `${instruction}\n\nText from the app:\n"""\n${text}\n"""`;
const topicOf = (src, max) => resolveSrc(src, max).catch(() => '');
const systemFor = text => `You are a clear, friendly tutor helping a curious learner. ${text ? `The learner is looking at this text from the app:\n"""\n${text}\n"""\n` : ''}Answer follow-up questions about it. Use plain language. ${lengthHint()}`;

function answerNode(text) {
  const box = h('div', { class: 'gem-answer' }, text.split(new RegExp('(?:'+String.fromCharCode(13)+'?'+String.fromCharCode(10)+'){2,}')).map(par => h('p', { class: 'pre', html: md(par) })));
  [...box.children].forEach((p, i) => { p.style.animationDelay = `${i * 90}ms`; });
  return box;
}

// ---- Readable answers: a small Markdown subset (headings, lists, quotes, code, bold titles) as real elements ----
export function richAnswer(text) {
  const NL = String.fromCharCode(10);
  const lines = String(text || '').replace(new RegExp(String.fromCharCode(13), 'g'), '').split(NL);
  const out = h('div', { class: 'air-prose' });
  let list = null, para = [], code = null;
  const flushPara = () => { if (para.length) { out.append(h('p', { html: md(para.join(' ')) })); para = []; } };
  const endList = () => { list = null; };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (code) { if (/^```/.test(line.trim())) { out.append(h('pre', {}, h('code', {}, code.join(NL)))); code = null; } else code.push(raw); continue; }
    if (/^```/.test(line.trim())) { flushPara(); endList(); code = []; continue; }
    if (!line.trim()) { flushPara(); endList(); continue; }
    let m;
    if ((m = line.match(/^\s{0,3}(#{1,4})\s+(.*)$/))) { flushPara(); endList(); out.append(h(m[1].length <= 2 ? 'h3' : 'h4', { html: md(m[2].replace(/[*#]+$/g, '').trim()) })); continue; }
    if ((m = line.match(/^\s*\*\*([^*]{2,80})\*\*:?\s*$/))) { flushPara(); endList(); out.append(h('h4', { html: md(m[1]) })); continue; }
    if (/^\s*\(?[A-E][).:]\s+\S/.test(line)) { flushPara(); endList(); out.append(h('p', { class: 'air-opt', html: md(line.trim()) })); continue; } // quiz options, one per line
    if ((m = line.match(/^\s*>\s?(.*)$/))) { flushPara(); endList(); out.append(h('blockquote', { html: md(m[1]) })); continue; }
    if ((m = line.match(/^(\s*)([-*•]|\d{1,2}[.)])\s+(.*)$/))) {
      flushPara();
      const ordered = /\d/.test(m[2]), tag = ordered ? 'ol' : 'ul';
      if (!list || list.tagName.toLowerCase() !== tag) { list = h(tag, {}); out.append(list); }
      list.append(h('li', { html: md(m[3]) }));
      continue;
    }
    if (list && /^\s{2,}\S/.test(raw)) { list.lastElementChild?.insertAdjacentHTML('beforeend', ' ' + md(line.trim())); continue; }
    endList(); para.push(line.trim());
  }
  if (code) out.append(h('pre', {}, h('code', {}, code.join(NL))));
  flushPara();
  return out;
}

// ---- The answer reader: one calm, full-attention place for every Gemini answer ----
// Opens over everything (Bits, Reels, the reader), blurs what is behind, and always has a close button.
let openReader = null;
export function openAnswerReader({ label = 'Gemini', src = '', prompt = null, answer = null, pending = null } = {}) {
  openReader?.close(true);
  const history = [{ role: 'system', content: systemFor('') }];
  topicOf(src).then(t => { history[0].content = systemFor(t); });
  const body = h('div', { class: 'air-body', tabindex: '-1' });
  const scroller = h('div', { class: 'air-scroll' }, body);
  const bar = h('div', { class: 'air-progress' }, h('i', {}));
  let lastAnswer = '';
  const listen = readAloudButton(() => lastAnswer, 'Read this answer aloud');
  const copy = h('button', { class: 'btn small ghost', 'aria-label': 'Copy answer', title: 'Copy', onclick: () => navigator.clipboard?.writeText(lastAnswer).then(() => toast('Copied')) }, icon('copy'));
  const chat = h('button', { class: 'btn small ghost', 'aria-label': 'Continue in full chat', title: 'Continue in chat', onclick: () => { const seed = { prompt: history[1]?.content, answer: lastAnswer }; close(); openGeminiChat(src, seed); } }, icon('messages'));
  const x = h('button', { class: 'btn air-close', 'aria-label': 'Close answer', title: 'Close (Esc)', onclick: () => close() }, icon('x'));
  const input = h('textarea', { rows: 1, placeholder: 'Ask a follow-up…', 'aria-label': 'Ask a follow-up question' });
  const sendBtn = h('button', { class: 'btn primary', 'aria-label': 'Send', onclick: () => follow() }, icon('arrow-up'));
  const panel = h('div', { class: 'air-panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Gemini answer' },
    h('div', { class: 'air-head' }, h('span', { class: 'air-title' }, h('span', { class: 'gem-spark' }, '✦'), ' ', label), h('div', { class: 'air-tools' }, listen, copy, chat, x)),
    bar, scroller,
    h('div', { class: 'air-foot' }, input, sendBtn));
  const wrap = h('div', { class: 'air', onclick: e => { if (e.target === wrap) close(); } }, panel);
  const block = (q, a) => {
    const sec = h('section', { class: 'air-turn' });
    if (q) sec.append(h('p', { class: 'air-q' }, q));
    const ans = h('div', { class: 'air-a' }, h('p', { class: 'muted air-thinking' }, h('span', { class: 'air-dots' }, h('i'), h('i'), h('i')), ' Thinking…'));
    sec.append(ans); body.append(sec);
    return ans;
  };
  const fill = (ans, text) => { lastAnswer = text; ans.replaceChildren(richAnswer(text)); onScroll(); };
  const fail = (ans, e) => ans.replaceChildren(h('p', { class: 'bad' }, e.message || String(e)));
  async function follow() {
    const q = input.value.trim(); if (!q) return;
    input.value = ''; sendBtn.disabled = true;
    history.push({ role: 'user', content: q });
    const ans = block(q);
    ans.scrollIntoView({ block: 'start', behavior: 'smooth' });
    try { const a = await ask(history); history.push({ role: 'assistant', content: a }); fill(ans, a); } catch (e) { history.pop(); fail(ans, e); }
    sendBtn.disabled = false;
  }
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); follow(); } });
  input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = Math.min(140, input.scrollHeight) + 'px'; });
  const onScroll = () => { const max = scroller.scrollHeight - scroller.clientHeight; bar.firstChild.style.width = max > 4 ? `${Math.round(100 * scroller.scrollTop / max)}%` : '100%'; };
  scroller.addEventListener('scroll', onScroll, { passive: true });
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); } };
  // Phone back gesture closes the answer instead of leaving the page.
  try { window.history.pushState({ air: 1 }, ''); } catch { }
  const onPop = () => close(true);
  let closed = false;
  function close(fromPop) {
    if (closed) return; closed = true;
    removeEventListener('keydown', onKey, true); removeEventListener('popstate', onPop);
    if (!fromPop && window.history.state?.air) try { window.history.back(); } catch { }
    wrap.classList.add('out'); setTimeout(() => wrap.remove(), 200);
    document.documentElement.classList.remove('air-open');
    if (openReader === api) openReader = null;
  }
  addEventListener('keydown', onKey, true); addEventListener('popstate', onPop);
  document.body.append(wrap); document.documentElement.classList.add('air-open');
  setTimeout(() => x.focus({ preventScroll: true }), 30);
  // Swipe down on the header closes it on phones.
  { const head = panel.querySelector('.air-head'); let y0 = null;
    head.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; y0 = e.clientY; try { head.setPointerCapture(e.pointerId); } catch { } });
    head.addEventListener('pointermove', e => { if (y0 != null && e.pointerType !== 'mouse') panel.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; });
    head.addEventListener('pointerup', e => { const d = y0 == null ? 0 : e.clientY - y0; y0 = null; panel.style.transform = ''; if (d > 90) close(); });
    head.addEventListener('pointercancel', () => { y0 = null; panel.style.transform = ''; }); }
  const first = block(null);
  if (prompt) history.push({ role: 'user', content: prompt });
  if (answer != null) { history.push({ role: 'assistant', content: answer }); fill(first, answer); }
  else if (pending) pending.then(a => { if (prompt) history.push({ role: 'assistant', content: a }); fill(first, a); }, e => fail(first, e));
  const api = { close, el: wrap };
  openReader = api;
  return api;
}

// `opts.auto` runs one button as soon as the panel opens, so a specific button gives its answer straight away.
// `opts.inline` shows answers in the panel itself instead of the answer reader (the reader beside a reel uses it);
// `opts.onChat(last)` replaces the full-screen chat (Reels opens its chat in a pane instead); `opts.max` is the context size.
export function geminiPanel(src, opts = {}) {
  const out = h('div', { class: 'gem-out small pre' + (opts.inline ? ' gem-out-inline' : ''), 'aria-live': 'polite' });
  let last = null; // { prompt, answer } so the full chat can continue from here
  const toChat = () => opts.onChat ? opts.onChat(last) : openGeminiChat(src, last);
  const fullBtn = h('button', { class: 'btn small', onclick: toChat }, icon('messages'), 'Continue in chat');
  const copyBtn = h('button', { class: 'btn small ghost', onclick: () => { navigator.clipboard?.writeText(last?.answer || '').then(() => toast('Copied')); } }, 'Copy');
  const actions = h('div', { class: 'row gem-actions-row', hidden: true }, readAloudButton(() => last?.answer || '', 'Read this answer aloud'), voiceChip({ cls: 'btn ghost small', compact: true }), fullBtn, copyBtn);
  const thinking = msg => h('p', { class: 'muted gem-thinking' }, h('span', { class: 'air-dots' }, h('i'), h('i'), h('i')), ' ' + msg);
  // Answers open in the answer reader (or right here, inline); the panel keeps a one-line way back to the last one.
  const run = async (prompt, label = 'Your question') => {
    actions.hidden = true;
    const pending = ask(prompt, m => { const t = out.querySelector('.gem-thinking'); if (t) t.lastChild.textContent = ' ' + m; });
    out.replaceChildren(thinking('Thinking…'));
    if (!opts.inline) openAnswerReader({ label, src, prompt, pending });
    try {
      const answer = await pending;
      last = { prompt, answer, label };
      if (opts.inline) out.replaceChildren(h('p', { class: 'gem-q' }, label), richAnswer(answer));
      else out.replaceChildren(h('button', { class: 'btn small gem-reopen', onclick: () => openAnswerReader({ label, src, prompt, answer }) }, icon('book-2'), ` Open answer: ${label}`));
      actions.hidden = false;
    } catch (e) { out.replaceChildren(h('p', { class: 'bad' }, e.message)); }
  };
  const context = async () => { out.replaceChildren(thinking(opts.loading || 'Reading…')); return topicOf(src, opts.max); };
  const fire = async (instr, useLength, label) => {
    const t = await context();
    if (!t) return out.replaceChildren(h('p', { class: 'muted' }, 'Nothing to send from this part of the page yet.'));
    run(withContext(useLength ? `${instr} ${lengthHint()}` : instr, t), label);
  };
  const ready = !!geminiKey() && !!activeModel();
  const settings = settingsBlock(() => { panel.replaceWith(geminiPanel(src, opts)); });

  const buttons = h('div', { class: 'row gem-btns' }, BUTTONS.map(([label, instr, useLength]) =>
    h('button', { class: 'btn small', disabled: !ready, onclick: () => fire(instr, useLength, label) }, label)));

  const input = h('input', { type: 'text', placeholder: 'Ask about this…', disabled: !ready, 'aria-label': 'Ask Gemini a question' });
  const send = async () => {
    const q = input.value.trim(); if (!q) return;
    input.value = '';
    const t = await context();
    run(`Answer clearly. ${lengthHint()}${t ? `\n\nText from the app:\n"""\n${t}\n"""` : ''}\n\nQuestion: ${q}`, q.length > 60 ? q.slice(0, 57) + '…' : q);
  };
  input.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
  const mic = dictation(input);
  const chat = h('div', { class: 'row gem-chat' }, input, mic?.btn, h('button', { class: 'btn small primary', disabled: !ready, onclick: send }, 'Ask'),
    h('button', { class: 'btn small', disabled: !ready, onclick: toChat }, icon('messages'), 'Full chat'));

  const more = h('details', { class: 'gem-details' }, h('summary', { class: 'small' }, `Reply length and settings · ${activeModel()}`), lengthPicker(), settings);
  const panel = h('section', { class: 'gem-panel gem-compact' },
    ready ? null : h('details', { class: 'gem-details', open: true }, h('summary', { class: 'small' }, 'Set up Gemini'), settingsBlock(() => { panel.replaceWith(geminiPanel(src, opts)); })),
    buttons, chat, out, actions, ready ? more : null);
  if (opts.auto && ready) { const b = BUTTONS.find(x => x[0] === opts.auto); if (b) setTimeout(() => fire(b[1], b[2], b[0]), 0); }
  return panel;
}

// ---- Voice dictation: speak instead of typing (where the browser offers speech recognition) ----
// `opts.handsFree()`: when true, one phrase is heard and `opts.onPhrase(text)` gets it as soon as you stop talking.
export function dictation(input, opts = {}) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  let rec = null, base = '', manual = false;
  const btn = h('button', { class: 'btn ghost gp-mic', type: 'button', 'aria-label': 'Dictate: speak your question', title: 'Speak instead of typing', 'aria-pressed': 'false', onclick: () => rec ? stop() : start() }, icon('microphone'));
  const draw = on => { btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', String(on)); btn.replaceChildren(icon(on ? 'player-stop-filled' : 'microphone')); input.classList.toggle('listening', on); input.placeholder = on ? 'Listening… speak now' : (input.dataset.ph || input.placeholder); };
  function start() {
    try { rec = new SR(); } catch { return; }
    input.dataset.ph ||= input.placeholder;
    const free = !!opts.handsFree?.();
    rec.lang = navigator.language || 'en-US'; rec.interimResults = true; rec.continuous = !free; manual = false;
    base = input.value.trim() ? input.value.trim() + ' ' : '';
    rec.onresult = e => { let t = ''; for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript; input.value = base + t.trimStart(); input.dispatchEvent(new Event('input')); };
    rec.onerror = e => { if (/not-allowed/.test(e.error)) toast('Microphone access is blocked. Allow it in your browser to dictate.'); else if (!['no-speech', 'aborted'].includes(e.error)) toast('Dictation stopped (' + e.error + ')'); };
    rec.onend = () => { rec = null; draw(false); if (free && !manual && input.value.trim()) opts.onPhrase?.(input.value); };
    try { rec.start(); draw(true); input.focus({ preventScroll: true }); } catch { rec = null; }
  }
  function stop() { manual = true; try { rec?.stop(); } catch { } }
  return { btn, stop, start, get on() { return !!rec; } };
}

// ---- Ready-made prompts: most of a learning session is predictable, so most of it is one tap ----
// Four groups of four (well, fifteen), always at the top of the chat. Each sends a full prompt about what you are reading.
export const PROMPT_GROUPS = [
  ['understand', 'bulb', 'Understand', [
    ['Explain simply', 'Explain this in plain words for a curious adult, with one everyday analogy.', true],
    ['Key points', 'Give me the 4 or 5 key points of this as short bullets, then one sentence that ties them together.', false],
    ['Jargon buster', 'List the technical terms, names and abbreviations in this, and explain each in one plain sentence.', false],
    ['How it works', 'Walk me through how this works, step by step, as a short numbered list.', true]]],
  ['deeper', 'zoom-in', 'Deeper', [
    ['Deep dive', BUTTONS[1][1], false],
    ['Why it matters', 'Explain why this matters today and what it changed.', true],
    ['Backstory', 'Tell the backstory: where this came from, the key people and the turning points, as a short story.', true],
    ['What’s new', 'What has changed recently on this topic? Give dated bullet points, and say when your knowledge may be out of date.', true]]],
  ['test', 'checklist', 'Test me', [
    ['Quiz me', 'Quiz me on this, one multiple-choice question at a time. Put each option on its own line as A), B), C) and D). Wait for my answer, tell me if I was right and why, then ask the next question. Ask question 1 now.', false],
    ['Teach me', 'Teach me this like a patient tutor, one small idea at a time, in two or three sentences each. After each idea ask one quick check question with options A), B) and C) on their own lines, and wait for my answer before going on. Start with the first idea now.', false],
    ['Explain it back', 'Ask me to explain the main idea in my own words (I may speak my answer). When I answer, grade it kindly: what I got right, what I missed, and one tip. Ask now, in one sentence.', false]]],
  ['connect', 'route', 'Connect', [
    ['Real examples', 'Give 3 concrete real-world examples of this, with names or numbers where possible.', true],
    ['Other side', 'What is the strongest criticism or counter-argument to this? Then say how a defender would reply.', true],
    ['Go sideways', BUTTONS[6][1], false],
    ['What next', 'Suggest a short learning path from here: 3 things to learn next, in order, with one line each on why.', false]]],
];
// After every reply: the follow-ups people reach for most, one tap each.
const FOLLOW = [['Simpler', 'Say that more simply, in two or three sentences.'], ['Example', 'Give me one concrete example of that.'], ['Go on', 'Go on, tell me more.'], ['Why?', 'Why is that? Explain the reasoning.'], ['Quiz me', 'Ask me one multiple-choice question about what you just said, with options A), B), C) and D) on their own lines.']];
// A reply that asks a multiple-choice question gets its options as buttons, so answering needs no typing.
function choicesIn(text) {
  const seen = new Map();
  for (const m of String(text).matchAll(/^\s*(?:[-*]\s*)?(?:\*\*)?\(?([A-E])[).:](?:\*\*)?\s+(.{1,160})$/gm)) if (!seen.has(m[1])) seen.set(m[1], m[2].replace(/\*\*/g, '').trim());
  const keys = [...seen.keys()];
  return keys.length >= 2 && keys[0] === 'A' && /\?/.test(text) ? [...seen] : [];
}

// ---- The chat pane: a conversation with memory, the context already loaded, settings at hand, dictation ----
// Used full screen (openGeminiChat), beside a reel and its reader, beside a bit in the Bits reader, and beside a paper or a case.
export function chatPane({ src = '', seed = null, title = 'Chat with Gemini', about = '', onClose = null, max = MAX_CONTEXT, loading = 'Reading what you’re looking at…', chips = true } = {}) {
  let context = '';
  const history = [{ role: 'system', content: systemFor('') }];
  const status = h('span', { class: 'gp-status muted' }, h('span', { class: 'air-dots' }, h('i'), h('i'), h('i')), ' ' + loading);
  const ready = (async () => {
    try { context = await resolveSrc(src, max); } catch { context = ''; }
    history[0].content = systemFor(context);
    status.replaceChildren(icon(context ? 'circle-check' : 'info-circle'), ' ' + (context ? (about ? `Knows: ${about.length > 48 ? about.slice(0, 46) + '…' : about}` : 'Knows what you were looking at') : 'No page context. Ask anything.'));
    status.classList.add('ok');
  })();
  const flag = (k, d = '0') => (localStorage.getItem(k) ?? d) === '1';
  const autoRead = () => flag('pp.gemini.autoread');
  const handsFree = () => flag('pp.gemini.handsfree');
  const log = h('div', { class: 'gchat-log gp-log', 'aria-live': 'polite' });
  const bubble = (role, ...kids) => { const b = h('div', { class: 'gchat-msg ' + role }, ...kids); log.append(b); log.scrollTop = log.scrollHeight; return b; };
  // Quick replies under the newest answer only: its options as buttons when it asks a question, otherwise the usual follow-ups.
  const nextRow = text => {
    log.querySelectorAll('.gp-next').forEach(x => x.remove());
    const ch = choicesIn(text);
    const row = h('div', { class: 'gp-next' + (ch.length ? ' gp-choices' : ''), role: 'group', 'aria-label': ch.length ? 'Your answer' : 'Follow-ups' },
      ...(ch.length ? ch.map(([k, t]) => h('button', { class: 'btn small gp-choice', title: t, onclick: () => send(`My answer: ${k}) ${t}`, `${k}) ${t.length > 60 ? t.slice(0, 58) + '…' : t}`) }, h('b', {}, k), h('span', {}, t.length > 44 ? t.slice(0, 42) + '…' : t)))
        : FOLLOW.map(([label, q]) => h('button', { class: 'btn small ghost', onclick: () => send(q, label) }, label))),
      ch.length ? h('button', { class: 'btn small ghost', onclick: () => send('Give me a hint, without the answer.', 'Hint') }, icon('bulb'), 'Hint') : null,
      ch.length ? h('button', { class: 'btn small ghost', onclick: () => send('Tell me the answer and explain it, then ask the next question.', 'Show answer') }, 'Show answer') : null);
    return row;
  };
  const reply = (b, text, speak) => {
    const ra = readAloudButton(() => text, 'Read this reply aloud');
    b.replaceChildren(richAnswer(text), h('div', { class: 'gp-acts' }, ra, h('button', { class: 'btn ghost small', 'aria-label': 'Copy reply', title: 'Copy', onclick: () => navigator.clipboard?.writeText(text).then(() => toast('Copied')) }, icon('copy'))));
    b.after(nextRow(text));
    if (speak && autoRead()) setTimeout(() => ra.click(), 50);
  };
  if (!geminiKey()) bubble('assistant', h('p', {}, 'Connect Gemini to start. Your key stays on this device.'), settingsBlock());
  if (seed?.prompt && seed?.answer) { history.push({ role: 'user', content: seed.prompt }, { role: 'assistant', content: seed.answer }); bubble('user', h('div', {}, seed.label || 'Earlier question')); reply(bubble('assistant'), seed.answer); }
  else bubble('assistant', h('p', {}, about ? `I’ve read “${about}”. Tap a prompt above, or just talk to me.` : 'Tap a prompt above, or ask me anything.'));

  // The prompt deck: four tabs, each with its own few prompts. The last tab used is remembered.
  let group = localStorage.getItem('pp.gemini.deck') || 'understand';
  if (!PROMPT_GROUPS.some(g => g[0] === group)) group = 'understand';
  const tabs = h('div', { class: 'gp-tabs', role: 'tablist', 'aria-label': 'Prompt groups' });
  const deckChips = h('div', { class: 'gp-chips', role: 'group' });
  const drawDeck = () => {
    tabs.replaceChildren(...PROMPT_GROUPS.map(([k, ic, label]) => h('button', { class: 'gp-tab' + (k === group ? ' on' : ''), role: 'tab', 'aria-selected': String(k === group), onclick: () => { group = k; localStorage.setItem('pp.gemini.deck', k); drawDeck(); } }, icon(ic), h('span', {}, label))));
    const g = PROMPT_GROUPS.find(x => x[0] === group);
    deckChips.setAttribute('aria-label', g[2] + ' prompts');
    deckChips.replaceChildren(...g[3].map(([label, instr, useLength], i) => h('button', { class: 'btn small gp-chip', title: `${label} (Alt+${i + 1})`, onclick: () => send(useLength ? `${instr} ${lengthHint()}` : instr, label) }, label)));
  };
  drawDeck();
  const deck = chips ? h('div', { class: 'gp-deck' }, tabs, deckChips) : null;

  const input = h('textarea', { rows: 1, placeholder: 'Message Gemini, or tap the mic…', 'aria-label': 'Message Gemini' });
  const sendBtn = h('button', { class: 'btn primary gp-send', 'aria-label': 'Send', title: 'Send (Enter)', onclick: () => send() }, icon('arrow-up'));
  const mic = dictation(input, { handsFree, onPhrase: () => send() });
  let busy = false;
  async function send(text, label) {
    const q = String(text ?? input.value).trim(); if (!q || busy) return;
    if (text == null) { input.value = ''; input.style.height = ''; }
    mic?.stop(); busy = true; sendBtn.disabled = true;
    log.querySelectorAll('.gp-next').forEach(x => x.remove());
    bubble('user', h('div', {}, label || q));
    const pending = bubble('assistant', h('p', { class: 'muted air-thinking' }, h('span', { class: 'air-dots' }, h('i'), h('i'), h('i')), ' Thinking…'));
    await ready;
    history[0].content = systemFor(context); // picks up a changed reply length
    history.push({ role: 'user', content: q });
    try {
      const a = await ask(history, m => { const t = pending.querySelector('.air-thinking'); if (t) t.lastChild.textContent = ' ' + m; });
      history.push({ role: 'assistant', content: a }); reply(pending, a, true);
      // Hands-free: after the reply (and its reading, if Auto-read is on), listen again.
      if (handsFree() && mic) setTimeout(() => { if (el.isConnected && !mic.on) waitQuiet(() => mic.start()); }, 400);
    } catch (e) { history.pop(); pending.replaceChildren(h('p', { class: 'bad' }, e.message)); }
    busy = false; sendBtn.disabled = false; log.scrollTop = log.scrollHeight;
  }
  // Wait until nothing is being read aloud before the mic opens again (so it does not hear itself).
  const waitQuiet = fn => { let n = 0; const t = setInterval(() => { const talking = window.speechSynthesis?.speaking || document.querySelector('.listen-bar.on, .rbar.on.playing'); if (!talking || ++n > 240) { clearInterval(t); if (el.isConnected) fn(); } }, 250); };
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
  input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = Math.min(160, input.scrollHeight) + 'px'; });

  // Settings, behind the gear: reply length, voice, read replies aloud, and hands-free talk.
  const toggle = (k, ic, label, tip) => { const b = h('button', { class: 'btn ghost small gp-toggle' + (flag(k) ? ' on' : ''), 'aria-pressed': String(flag(k)), title: tip, onclick: () => { const on = !flag(k); localStorage.setItem(k, on ? '1' : '0'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } }, icon(ic), h('span', {}, label)); return b; };
  const set = h('div', { class: 'gp-set', hidden: localStorage.getItem('pp.gemini.setOpen') !== '1' },
    lengthPicker(), voiceChip({ cls: 'btn ghost small', compact: true }),
    toggle('pp.gemini.autoread', 'volume', 'Read replies aloud', 'Read every reply aloud as it arrives'),
    mic ? toggle('pp.gemini.handsfree', 'microphone', 'Hands-free', 'Sends when you stop talking, then listens again after each reply') : null);
  const gear = h('button', { class: 'btn ghost small gp-gear', 'aria-label': 'Chat settings', title: 'Reply length, voice, read aloud, hands-free', 'aria-expanded': String(!set.hidden), onclick: () => { set.hidden = !set.hidden; gear.setAttribute('aria-expanded', String(!set.hidden)); localStorage.setItem('pp.gemini.setOpen', set.hidden ? '0' : '1'); } }, icon('adjustments-horizontal'));
  const el = h('section', { class: 'gpane', role: 'region', 'aria-label': title },
    h('div', { class: 'gp-head' },
      h('div', { class: 'gp-title' }, h('span', { class: 'gem-spark' }, '✦'), h('strong', {}, title)),
      status, gear,
      onClose ? h('button', { class: 'btn ghost small gp-x', 'aria-label': 'Close chat', title: 'Close chat', onclick: () => onClose() }, icon('x')) : null),
    set, deck, log,
    h('div', { class: 'gchat-input gp-input' }, input, mic?.btn, sendBtn));
  // Alt+1…4 fire the prompts in the open group; Alt+M starts or stops the mic.
  el.addEventListener('keydown', e => {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    if (/^[1-9]$/.test(e.key)) { const b = deckChips.children[+e.key - 1]; if (b) { e.preventDefault(); b.click(); } }
    else if (e.key.toLowerCase() === 'm' && mic) { e.preventDefault(); mic.btn.click(); }
  });
  return { el, send, ready, focus: () => setTimeout(() => input.focus({ preventScroll: true }), 60) };
}

// ---- Full-screen chat with memory of the conversation ----
export function openGeminiChat(src, seed) {
  const pane = chatPane({ src, seed, onClose: () => close() });
  const close = () => { removeEventListener('keydown', esc, true); wrap.remove(); };
  const esc = e => { if (e.key === 'Escape' && !document.querySelector('.air')) { e.stopPropagation(); close(); } };
  const wrap = h('div', { class: 'gchat', role: 'dialog', 'aria-label': 'Gemini chat' }, pane.el);
  document.body.append(wrap); addEventListener('keydown', esc, true);
  pane.focus();
  return wrap;
}

// ---- A Gemini pane on the right of a page (papers, investigations) on wide screens ----
// The page stays as it is, only narrower; the dock and the floating button step aside while the pane is open.
let pagePane = null;
export function openGeminiPane(src, { title = 'Ask Gemini', about = '', max = 12000 } = {}) {
  if (pagePane) { const same = pagePane.about === about; pagePane.close(); if (same) return null; }
  const pane = chatPane({ src, title, about, max, onClose: () => close() });
  const wrap = h('aside', { class: 'page-pane', 'aria-label': title }, pane.el);
  const onKey = e => { if (e.key === 'Escape' && !document.querySelector('.air, .reader, .lightbox, .gchat') && !e.target.closest?.('input, textarea')) close(); };
  const onSize = () => { if (innerWidth < 1100) close(); };
  function close() {
    if (pagePane !== api) return;
    removeEventListener('keydown', onKey); removeEventListener('hashchange', close); removeEventListener('resize', onSize);
    wrap.classList.add('out'); setTimeout(() => wrap.remove(), 220);
    document.body.classList.remove('pane-on'); pagePane = null;
  }
  const api = { close, about };
  pagePane = api;
  document.body.append(wrap); document.body.classList.add('pane-on');
  addEventListener('keydown', onKey); addEventListener('hashchange', close); addEventListener('resize', onSize);
  pane.focus();
  return api;
}
export const paneFits = () => innerWidth >= 1100;

// ---- Delivery: inline under an item, or a slim drawer. Nothing dims or locks the page. ----
// Toggles an answer card directly under `host` (a bit, a paper title row, a fact card...).
export function toggleInline(host, src, opts = {}) {
  const existing = host.querySelector(':scope > .gem-inline') || (host.nextElementSibling?.classList.contains('gem-inline') && host.nextElementSibling);
  if (existing) { existing.classList.add('out'); setTimeout(() => existing.remove(), 160); return; }
  const card = h('div', { class: 'gem-inline' },
    h('div', { class: 'gem-inline-head' }, h('span', { class: 'gem-spark' }, '✦ Gemini'), h('button', { class: 'btn small ghost', 'aria-label': 'Close', onclick: () => { card.classList.add('out'); setTimeout(() => card.remove(), 160); } }, '✕')),
    geminiPanel(src, opts));
  if (opts.inside) host.append(card); else host.after(card);
  card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  return card;
}

// A drawer above the dock for the floating button. The page behind stays readable and scrollable.
export function openGeminiSheet(src, title = 'Ask Gemini', opts = {}) {
  document.querySelector('.gdrawer')?.remove();
  const close = () => { removeEventListener('pointerdown', outside, true); removeEventListener('keydown', esc, true); drawer.classList.add('out'); setTimeout(() => drawer.remove(), 180); };
  // Tapping anywhere else, or Esc, closes it, so it never lingers behind a card.
  const outside = e => { if (!drawer.isConnected) return close(); if (!drawer.contains(e.target) && !e.target.closest?.('.gem-fab, .air, .gchat')) close(); };
  const esc = e => { if (e.key === 'Escape' && !document.querySelector('.air')) { e.stopPropagation(); close(); } };
  setTimeout(() => { addEventListener('pointerdown', outside, true); addEventListener('keydown', esc, true); }, 0);
  const drawer = h('div', { class: 'gdrawer', role: 'region', 'aria-label': title },
    h('div', { class: 'gdrawer-grip' }),
    h('div', { class: 'row between gdrawer-head' }, h('span', { class: 'gem-spark' }, '✦ ' + title), h('button', { class: 'btn small ghost', onclick: close, 'aria-label': 'Close' }, '✕')),
    geminiPanel(src, opts));
  document.body.append(drawer);
  return drawer;
}
export function keyPopup() { if (!geminiKey()) openGeminiSheet('', 'Connect Gemini'); }
// ✦ button for a single item: expands the answer right under it.
// With `opts.pane` ({ about, src }) a wide screen opens the Gemini pane on the right instead, with the whole page as context.
export function geminiButton(getText, label = 'Ask Gemini about this', opts = {}) {
  return h('button', { class: 'btn ghost gem-mini', 'aria-label': label, title: label, onclick: e => {
    e.stopPropagation();
    if (opts.pane && paneFits()) { openGeminiPane(opts.pane.src || getText, { about: opts.pane.about, title: 'Ask Gemini' }); return; }
    const btn = e.currentTarget, host = btn.closest('.row') || btn.parentElement;
    toggleInline(host, getText, opts);
  } }, '✦ Ask Gemini');
}
const selectionText = () => (window.getSelection()?.toString() || '').trim();
const pageText = () => (document.querySelector('main, #app, .view') || document.body).innerText;
export function initGemini() {
  if (document.querySelector('.gem-fab')) return;
  if (geminiKey() && !ttsModels().length) listModels().catch(() => { }); // learn which speech models the key can use
  // A small round button; it opens into a labelled pill only when text is selected ("Explain selection").
  const lbl = h('span', { class: 'gem-fab-label' }, 'Ask Gemini');
  const fab = h('button', { class: 'gem-fab btn primary', 'aria-label': 'Ask Gemini', title: 'Ask Gemini about this page', onclick: () => openGeminiSheet(() => selectionText() || pageText()) }, icon('sparkles'), lbl);
  document.body.append(fab);
  document.addEventListener('selectionchange', () => {
    const sel = selectionText().length > 2;
    fab.classList.toggle('has-sel', sel); lbl.textContent = sel ? 'Explain selection' : 'Ask Gemini';
    fab.setAttribute('aria-label', sel ? 'Explain selection with Gemini' : 'Ask Gemini');
  });
  document.getElementById('gem-top')?.addEventListener('click', () => openGeminiSheet(() => selectionText() || pageText()));
}
