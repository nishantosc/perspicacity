// Gemini, redesigned. Your key stays in this browser only (localStorage) and is never synced.
// Flow: paste key -> app lists the models your key can use -> picks one -> tests it -> buttons work.
import { h, md, toast } from './util.js';

const KEY = 'pp.gemini.key', MODEL = 'pp.gemini.model', MODELS = 'pp.gemini.models', CACHE = 'pp.gemini.cache';
const API = 'https://generativelanguage.googleapis.com/v1beta';
const MAX_CONTEXT = 4000;

export const geminiKey = () => localStorage.getItem(KEY) || '';
export const geminiModel = () => localStorage.getItem(MODEL) || '';
export const cachedModels = () => JSON.parse(localStorage.getItem(MODELS) || '[]');
export function setGeminiKey(k) { k && k.trim() ? localStorage.setItem(KEY, k.trim()) : localStorage.removeItem(KEY); }
export function setGeminiModel(m) { m && m.trim() ? localStorage.setItem(MODEL, m.trim()) : localStorage.removeItem(MODEL); }
const cache = () => JSON.parse(localStorage.getItem(CACHE) || '{}');
const clip = s => (s || '').replace(/\s+/g, ' ').trim().slice(0, MAX_CONTEXT);

// Plain-English errors, so a 404 tells you what to do.
function explain(status, msg) {
  if (status === 400 || status === 401 || status === 403) return `Google rejected this key (${status}). Check that it's copied in full and that the Gemini API is enabled for it.`;
  if (status === 404) return `This model isn't available to your key (404). Choose another model below, then test again.`;
  if (status === 429) return `Quota or rate limit reached (429). Wait a minute, or choose a different model.`;
  return `Gemini returned an error (${status}). ${msg || ''}`.trim();
}

async function http(url, init, headers) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 20000);
  let r;
  try { r = await fetch(url, { ...init, signal: ctl.signal, headers: { 'Content-Type': 'application/json', ...headers } }); }
  catch (err) { const e = new Error(err.name === 'AbortError' ? 'Gemini took too long to answer (over 20 seconds).' : 'Could not reach Gemini. Check your connection.'); e.status = 0; throw e; }
  finally { clearTimeout(timer); }
  if (!r.ok) {
    let msg = ''; try { const j = await r.json(); msg = (Array.isArray(j) ? j[0] : j).error?.message || ''; } catch { }
    const e = new Error(explain(r.status, msg) + (msg ? ` Google said: "${msg.slice(0, 140)}"` : '')); e.status = r.status; throw e;
  }
  return r.json();
}
const needKey = () => { if (!geminiKey()) throw new Error('Paste your Gemini key first.'); };
// Same style of endpoint your Chrome side panel uses (OpenAI-compatible), then Google's native one as a fallback.
const viaOpenAI = (path, init) => http(`${API}/openai${path}`, init, { Authorization: 'Bearer ' + geminiKey() });
const viaNative = (path, init) => http(`${API}${path}`, init, { 'x-goog-api-key': geminiKey() });

// Ask Google which models this key can use, so nothing is guessed.
export async function listModels() {
  needKey();
  let ids;
  try { ids = ((await viaOpenAI('/models')).data || []).map(m => m.id); }
  catch (e1) {
    try { const j = await viaNative('/models'); ids = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name); }
    catch { throw e1; }
  }
  const names = ids.map(n => n.replace(/^models\//, '')).filter(n => /^gemini/.test(n) && !/embed|tts|image|aqa/.test(n));
  localStorage.setItem(MODELS, JSON.stringify(names));
  return names;
}

// Newest version first, regular Flash before Flash-Lite. Previews, images, audio and embeddings are skipped.
const usable = n => /^gemini/.test(n) && !/preview|exp|image|tts|live|embed|audio|robotics|aqa/.test(n);
const version = n => parseFloat((n.match(/(\d+(?:\.\d+)?)/) || [0, 0])[1]);
function ranked(names) {
  return names.filter(usable).sort((a, b) => version(b) - version(a) || (/lite/.test(a) - /lite/.test(b)) || a.localeCompare(b));
}
const SEEDS = ['gemini-3.5-flash', 'gemini-3.5-flash-lite'];
// Default = the most reliable choice: the newest Flash-Lite (least often overloaded, and what Google itself recommends),
// then regular Flash. Whatever actually answers is remembered as the default from then on.
function pickModel(names) {
  const r = ranked(names);
  return r.find(n => /flash-lite/.test(n)) || r.find(n => /flash/.test(n)) || r[0] || '';
}
export function activeModel() { return geminiModel() || pickModel(cachedModels()) || SEEDS[1]; }

async function generate(model, prompt) {
  let text = '';
  try {
    const j = await viaOpenAI('/chat/completions', { method: 'POST', body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }] }) });
    text = (j.choices?.[0]?.message?.content || '').trim();
  } catch (e1) {
    try {
      const j = await viaNative(`/models/${model}:generateContent`, { method: 'POST', body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }) });
      text = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
    } catch { throw e1; }
  }
  if (!text) throw new Error('Gemini sent an empty answer. Try again, or choose another model.');
  return text;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const isModelProblem = e => [0, 404, 429, 500, 502, 503, 504].includes(e.status) || /no longer available|not found|not supported|high demand|overloaded/i.test(e.message);

// Keeps going until something answers: every model your key can use, over up to 3 rounds with short waits.
// A bad key stops immediately, since no model can fix that.
export async function ask(prompt, onStatus) {
  needKey();
  const first = activeModel(), c = cache();
  if (c[first + '|' + prompt]) return c[first + '|' + prompt];
  const order = [...new Set([first, ...ranked(cachedModels()), ...SEEDS])];
  const gone = new Set();           // models that are retired for this key (404): not retried
  let firstErr;
  for (let round = 0; round < 3; round++) {
    if (round) { onStatus?.(`All models are busy. Waiting a few seconds, then retrying (round ${round + 1} of 3)…`); await sleep(2500 * round); }
    let anyLeft = false;
    for (const model of order) {
      if (gone.has(model)) continue;
      onStatus?.(`Trying ${model}…`);
      try {
        const text = await generate(model, prompt);
        if (model !== first) { setGeminiModel(model); toast(`Switched to ${model}`); }
        const next = cache(); next[model + '|' + prompt] = text;
        const ks = Object.keys(next); if (ks.length > 400) delete next[ks[0]];
        localStorage.setItem(CACHE, JSON.stringify(next));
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

// Settings block: key, model list, and a connection test. Used in the panel, the sheet and the pop-up.
export function settingsBlock(onChange) {
  const box = h('div', { class: 'gem-settings' });
  const draw = (msg, tone) => {
    const names = cachedModels(), current = geminiModel() || pickModel(names);
    const keyIn = h('input', { type: 'password', placeholder: geminiKey() ? 'Key saved. Paste a new one to replace it' : 'Paste your Gemini API key', autocomplete: 'off', 'aria-label': 'Gemini API key' });
    const status = h('p', { class: 'gem-status small ' + (tone || 'muted') }, msg || (geminiKey() ? `Connected key. Using ${current || 'no model yet'}.` : 'No key saved yet. Your key stays on this device.'));
    const sel = h('select', { 'aria-label': 'Gemini model', onchange: e => { setGeminiModel(e.target.value); draw(`Model set to ${e.target.value}. Press Test to check it.`); } },
      (names.length ? names : [current || 'gemini-3.5-flash-lite']).map(n => h('option', { value: n, selected: n === current }, n)));
    const test = async () => {
      if (keyIn.value.trim()) setGeminiKey(keyIn.value);
      if (!geminiKey()) return draw('Paste a key first.', 'bad');
      draw('Checking your key…');
      try {
        const list = await listModels();
        if (!geminiModel()) setGeminiModel(pickModel(list));
        const reply = await ask('Reply with the single word OK.');
        draw(`Connected. Using ${activeModel()}. Test reply: ${reply.slice(0, 40)}`, 'good');
        toast('Gemini is connected');
        onChange?.();
      } catch (e) { draw(e.message, 'bad'); }
    };
    const forget = () => { setGeminiKey(''); setGeminiModel(''); localStorage.removeItem(MODELS); toast('Key removed from this device'); draw(); onChange?.(); };
    box.replaceChildren(
      h('div', { class: 'gem-field' }, h('label', { class: 'small' }, 'API key'), h('div', { class: 'row' }, keyIn)),
      h('div', { class: 'gem-field' }, h('label', { class: 'small' }, 'Model'), h('div', { class: 'row' }, sel,
        h('button', { class: 'btn small', onclick: async () => { try { await listModels(); draw('Model list refreshed.'); } catch (e) { draw(e.message, 'bad'); } } }, 'Refresh'))),
      status,
      h('div', { class: 'row gem-actions' },
        h('button', { class: 'btn small primary', onclick: test }, 'Save & test'),
        geminiKey() ? h('button', { class: 'btn small ghost', onclick: forget }, 'Remove key') : null));
  };
  draw();
  return box;
}

// Curated buttons. Each one builds a ready-made prompt around the text on screen.
export const BUTTONS = [
  ['Explain simpler', 'Explain this in plain words for a curious adult. One analogy. Under 150 words.'],
  ['Deep dive', 'Go one level deeper: the mechanism, one worked example, and three things to read next. Under 350 words.'],
  ['Latest developments', 'What has changed recently on this topic? Give dated bullet points, and say when your knowledge may be out of date.'],
  ['Quiz me', 'Write three multiple-choice questions (four options each, with the answer marked) that test understanding of this. Plain text, numbered.'],
  ['Why it matters', 'In under 100 words, explain why this matters today and what it changed.'],
];
const withContext = (instruction, text) => `${instruction}\n\nText from the app:\n"""\n${text}\n"""`;
const topicOf = src => clip(typeof src === 'function' ? src() : src);

// Panel: settings until a key works, then curated buttons and a chat box that only see the text on screen.
export function geminiPanel(src) {
  const out = h('div', { class: 'gem-out small pre', 'aria-live': 'polite' });
  const run = async prompt => {
    out.replaceChildren(h('p', { class: 'muted' }, `Thinking with ${activeModel()}… (switches model automatically if busy)`));
    try { out.replaceChildren(h('div', { html: md(await ask(prompt, m => out.replaceChildren(h('p', { class: 'muted' }, m)))) })); }
    catch (e) { out.replaceChildren(h('p', { class: 'bad' }, e.message)); }
  };
  const ready = !!geminiKey() && !!activeModel();
  const settings = settingsBlock(() => { panel.replaceWith(geminiPanel(src)); });
  const settingsWrap = h('details', { class: 'gem-details', open: !ready }, h('summary', { class: 'small' }, ready ? `Gemini settings · ${activeModel()}` : 'Set up Gemini'), settings);

  const buttons = h('div', { class: 'row gem-btns' }, BUTTONS.map(([label, instr]) =>
    h('button', { class: 'btn small', disabled: !ready, onclick: () => { const t = topicOf(src); t ? run(withContext(instr, t)) : out.replaceChildren(h('p', { class: 'muted' }, 'Nothing to send from this part of the page yet.')); } }, label)));

  const input = h('input', { type: 'text', placeholder: 'Ask about this…', disabled: !ready, 'aria-label': 'Ask Gemini a question' });
  const send = () => { const q = input.value.trim(); if (!q) return; const t = topicOf(src); run(`Answer briefly and clearly.${t ? `\n\nText from the app:\n"""\n${t}\n"""` : ''}\n\nQuestion: ${q}`); };
  input.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
  const chat = h('div', { class: 'row gem-chat' }, input, h('button', { class: 'btn small primary', disabled: !ready, onclick: send }, 'Ask'));

  const panel = h('section', { class: 'card gem-panel' },
    h('div', { class: 'row between' }, h('strong', {}, 'Ask Gemini'), h('span', { class: 'muted tiny' }, 'Sees only this text')),
    settingsWrap, buttons, chat, out);
  return panel;
}

// A sheet over any page (floating button, per-item buttons, selections, top bar).
export function openGeminiSheet(src, title = 'Ask Gemini') {
  const close = () => wrap.remove();
  const wrap = h('div', { class: 'overlay gem-sheet', onclick: e => { if (e.target === wrap) close(); } },
    h('div', { class: 'gem-sheet-box', role: 'dialog', 'aria-label': title },
      h('div', { class: 'row between' }, h('strong', {}, title), h('button', { class: 'btn small ghost', onclick: close, 'aria-label': 'Close' }, '✕')),
      geminiPanel(src)));
  document.body.append(wrap);
  return wrap;
}

// Pop-up on open while no key is saved. Later closes it; the settings stay reachable from the sheet and top bar.
export function keyPopup() {
  if (geminiKey()) return;
  const wrap = h('div', { class: 'overlay gem-sheet', onclick: e => { if (e.target === wrap) wrap.remove(); } },
    h('div', { class: 'gem-sheet-box' },
      h('h2', {}, 'Connect Gemini'),
      h('p', { class: 'small' }, 'Paste your key once to unlock the Ask Gemini buttons. It is saved only in this browser.'),
      settingsBlock(() => { if (geminiKey()) setTimeout(() => wrap.remove(), 900); }),
      h('div', { class: 'row between' }, h('button', { class: 'btn', onclick: () => wrap.remove() }, 'Later'))));
  document.body.append(wrap);
}

// Small ✦ button for any single content item (video, fact, spark, paper, case, figure).
export function geminiButton(getText, label = 'Ask Gemini about this') {
  return h('button', { class: 'btn ghost gem-mini', 'aria-label': label, title: label, onclick: e => { e.stopPropagation(); openGeminiSheet(() => clip(typeof getText === 'function' ? getText() : getText), label); } }, '✦ Ask Gemini');
}

// Floating button on every page, the top-bar button, and the pop-up on open.
const selectionText = () => (window.getSelection()?.toString() || '').trim();
const pageText = () => (document.querySelector('main, #app, .view') || document.body).innerText;
export function initGemini() {
  if (document.querySelector('.gem-fab')) return;
  const fab = h('button', { class: 'gem-fab btn primary', 'aria-label': 'Ask Gemini', onclick: () => openGeminiSheet(() => selectionText() || pageText()) }, '✦ Ask Gemini');
  document.body.append(fab);
  document.addEventListener('selectionchange', () => { fab.textContent = selectionText().length > 2 ? '✦ Explain selection' : '✦ Ask Gemini'; });
  document.getElementById('gem-top')?.addEventListener('click', () => openGeminiSheet(() => selectionText() || pageText()));
}
