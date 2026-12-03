// Gemini helpers. The API key stays on this device only (localStorage, never synced).
// Answers are cached per prompt. Every button sends only the text you are looking at, not the whole app.
import { h, md, toast } from './util.js';

const KEY = 'pp.gemini.key', MODEL = 'pp.gemini.model', CACHE = 'pp.gemini.cache';
const DEFAULT_MODEL = 'gemini-2.5-flash'; // change with localStorage 'pp.gemini.model'
const MAX_CONTEXT = 4000;

export const geminiKey = () => localStorage.getItem(KEY) || '';
export function setGeminiKey(k) { k && k.trim() ? localStorage.setItem(KEY, k.trim()) : localStorage.removeItem(KEY); }
const model = () => localStorage.getItem(MODEL) || DEFAULT_MODEL;
const cache = () => JSON.parse(localStorage.getItem(CACHE) || '{}');
const clip = s => (s || '').replace(/\s+/g, ' ').trim().slice(0, MAX_CONTEXT);

export async function ask(prompt) {
  const c = cache();
  if (c[prompt]) return c[prompt];
  const key = geminiKey();
  if (!key) throw new Error('Add your Gemini key first (pop-up or the key field).');
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model()}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
  });
  if (!r.ok) throw new Error(`Gemini returned an error (${r.status}). Check the key and model.`);
  const j = await r.json();
  const text = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
  if (!text) throw new Error('Gemini sent an empty answer. Try again.');
  const next = cache(); next[prompt] = text;
  const keys = Object.keys(next); if (keys.length > 400) delete next[keys[0]];
  localStorage.setItem(CACHE, JSON.stringify(next));
  return text;
}

// Curated buttons. Each one builds a ready-made prompt around the text on screen.
export const BUTTONS = [
  ['Explain simpler', t => `Explain this in plain words for a curious adult. One analogy. Under 150 words.`],
  ['Deep dive', t => `Go one level deeper: the mechanism, one worked example, and three things to read next. Under 350 words.`],
  ['Latest developments', t => `What has changed recently on this topic? Give dated bullet points, and say when your knowledge may be out of date.`],
  ['Quiz me', t => `Write three multiple-choice questions (four options each, with the answer marked) that test understanding of this. Plain text, numbered.`],
  ['Why it matters', t => `In under 100 words, explain why this matters today and what it changed.`],
];

const withContext = (instruction, text) => `${instruction}\n\nText from the app:\n"""\n${text}\n"""`;
const topicOf = src => clip(typeof src === 'function' ? src() : src);

// Key and model fields. Shown inside the panel until a key is saved, and the model can always be changed here.
export function keyBlock() {
  const keyIn = h('input', { type: 'password', placeholder: 'Gemini API key', 'aria-label': 'Gemini API key' });
  const modelIn = h('input', { type: 'text', value: model(), placeholder: 'Model name', 'aria-label': 'Gemini model' });
  const box = h('div', { class: 'gem-key' },
    h('div', { class: 'row' }, keyIn, h('button', { class: 'btn small primary', onclick: () => {
      if (keyIn.value.trim()) setGeminiKey(keyIn.value);
      localStorage.setItem(MODEL, modelIn.value.trim() || DEFAULT_MODEL);
      keyIn.value = ''; toast(geminiKey() ? 'Saved on this device' : 'Model saved. Paste a key to start.'); box.replaceWith(keyBlock());
    } }, 'Save')),
    h('div', { class: 'row' }, modelIn, h('span', { class: 'muted tiny' }, geminiKey() ? 'Key saved on this device' : 'No key saved yet')));
  return box;
}

// Panel: curated buttons, a chat box, and the key field when no key is saved.
// `src` is the text to send, or a function that returns it at click time (so it is always the current content).
export function geminiPanel(src) {
  const out = h('div', { class: 'gem-out small pre', 'aria-live': 'polite' });
  const run = async prompt => {
    out.replaceChildren(h('p', { class: 'muted' }, 'Thinking…'));
    try { out.replaceChildren(h('div', { html: md(await ask(prompt)) })); }
    catch (e) { out.replaceChildren(h('p', { class: 'bad' }, e.message)); }
  };
  const buttons = h('div', { class: 'row gem-btns' }, BUTTONS.map(([label, instr]) =>
    h('button', { class: 'btn small', onclick: () => { const t = topicOf(src); t ? run(withContext(instr(t), t)) : out.replaceChildren(h('p', { class: 'muted' }, 'Nothing to send from this part of the page yet.')); } }, label)));

  const input = h('input', { type: 'text', placeholder: 'Ask about this…', 'aria-label': 'Ask Gemini a question' });
  const send = () => { const q = input.value.trim(); if (!q) return; const t = topicOf(src); run(`Answer briefly and clearly.${t ? `\n\nText from the app:\n"""\n${t}\n"""` : ''}\n\nQuestion: ${q}`); };
  input.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
  const chat = h('div', { class: 'row gem-chat' }, input, h('button', { class: 'btn small primary', onclick: send }, 'Ask'));

  return h('section', { class: 'card gem-panel' },
    h('div', { class: 'row between' }, h('strong', {}, 'Ask Gemini'), h('span', { class: 'muted tiny' }, 'Uses only this text')),
    keyBlock(), buttons, chat, out);
}

// A sheet that opens over any page (used by the floating button, bit buttons and selections).
export function openGeminiSheet(src, title = 'Ask Gemini') {
  const close = () => wrap.remove();
  const panel = geminiPanel(src);
  const wrap = h('div', { class: 'overlay gem-sheet', onclick: e => { if (e.target === wrap) close(); } },
    h('div', { class: 'gem-sheet-box', role: 'dialog', 'aria-label': title },
      h('div', { class: 'row between' }, h('strong', {}, title), h('button', { class: 'btn small ghost', onclick: close, 'aria-label': 'Close' }, '✕')),
      panel));
  document.body.append(wrap);
  return wrap;
}

// Key pop-up: shown on open whenever no key is saved.
export function keyPopup() {
  if (geminiKey()) return;
  const input = h('input', { type: 'password', placeholder: 'Paste your Gemini API key', 'aria-label': 'Gemini API key' });
  const wrap = h('div', { class: 'overlay gem-sheet', onclick: e => { if (e.target === wrap) wrap.remove(); } },
    h('div', { class: 'gem-sheet-box' },
      h('h2', {}, 'Add your Gemini key'),
      h('p', { class: 'small' }, 'This unlocks the Ask Gemini buttons. The key is saved only in this browser and is never synced or shared.'),
      h('div', { class: 'row' }, input),
      h('div', { class: 'row between' },
        h('button', { class: 'btn', onclick: () => wrap.remove() }, 'Later'),
        h('button', { class: 'btn primary', onclick: () => { if (!input.value.trim()) return; setGeminiKey(input.value); wrap.remove(); toast('Gemini key saved on this device'); } }, 'Save key'))));
  document.body.append(wrap);
  setTimeout(() => input.focus(), 50);
}

// Floating button on every page, plus the key pop-up on open.
const selectionText = () => (window.getSelection()?.toString() || '').trim();
const pageText = () => (document.querySelector('main, #app, .view') || document.body).innerText;
export function initGemini() {
  if (document.querySelector('.gem-fab')) return;
  const fab = h('button', { class: 'gem-fab btn primary', 'aria-label': 'Ask Gemini', onclick: () => openGeminiSheet(() => selectionText() || pageText()) }, '✦ Ask Gemini');
  document.body.append(fab);
  document.getElementById('gem-top')?.addEventListener('click', () => openGeminiSheet(() => selectionText() || pageText()));
  document.addEventListener('selectionchange', () => { fab.textContent = selectionText().length > 2 ? '✦ Explain selection' : '✦ Ask Gemini'; });
  setTimeout(keyPopup, 1200);
}

// A small ✦ Ask Gemini button for any single content item (video, fact, spark, paper, case, figure).
// `getText` returns only that item's text, read at click time.
export function geminiButton(getText, label = 'Ask Gemini about this') {
  return h('button', { class: 'btn ghost gem-mini', 'aria-label': label, title: label, onclick: e => { e.stopPropagation(); openGeminiSheet(() => clip(typeof getText === 'function' ? getText() : getText), label); } }, '✦ Ask Gemini');
}
