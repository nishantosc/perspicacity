// Gemini helpers. The API key stays on this device only (localStorage, never synced).
// Answers are cached per prompt, and a daily cap protects your free quota.
import { h, md, toast } from './util.js';

const KEY = 'pp.gemini.key', MODEL = 'pp.gemini.model', CACHE = 'pp.gemini.cache', DAY = 'pp.gemini.day';
const DEFAULT_MODEL = 'gemini-2.5-flash'; // change in localStorage 'pp.gemini.model' if you use a newer one
const DAILY_CAP = 40;

export const geminiKey = () => localStorage.getItem(KEY) || '';
export function setGeminiKey(k) { k && k.trim() ? localStorage.setItem(KEY, k.trim()) : localStorage.removeItem(KEY); }
const model = () => localStorage.getItem(MODEL) || DEFAULT_MODEL;
const today = () => new Date().toISOString().slice(0, 10);
const cache = () => JSON.parse(localStorage.getItem(CACHE) || '{}');
function usedToday() { const o = JSON.parse(localStorage.getItem(DAY) || '{}'); return o.d === today() ? o.n : 0; }

export async function ask(prompt) {
  const c = cache();
  if (c[prompt]) return c[prompt];
  const key = geminiKey();
  if (!key) throw new Error('Add your Gemini key below first.');
  if (usedToday() >= DAILY_CAP) throw new Error(`Daily limit of ${DAILY_CAP} Gemini calls reached. Cached answers still work.`);
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model()}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
  });
  if (!r.ok) throw new Error(`Gemini returned an error (${r.status}). Check the key in this panel.`);
  const j = await r.json();
  const text = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
  if (!text) throw new Error('Gemini sent an empty answer. Try again.');
  localStorage.setItem(DAY, JSON.stringify({ d: today(), n: usedToday() + 1 }));
  const next = cache(); next[prompt] = text; localStorage.setItem(CACHE, JSON.stringify(next));
  return text;
}

// Curated buttons: each one builds a ready-made prompt for the topic on screen.
const BUTTONS = [
  ['Explain simpler', t => `Explain this in plain words for a curious adult. Use one analogy. Under 150 words.\n\nTopic: ${t}`],
  ['Deep dive', t => `Go one level deeper on this: the mechanism, one worked example, and three things to read next. Under 350 words.\n\nTopic: ${t}`],
  ['Latest developments', t => `What has changed recently on this topic? Give dated bullet points, and say when your knowledge may be out of date.\n\nTopic: ${t}`],
];

// Panel with curated buttons, a chat box and a key field when no key is set.
export function geminiPanel(topic) {
  const out = h('div', { class: 'gem-out small pre', 'aria-live': 'polite' });
  const show = (node) => out.replaceChildren(node);
  const run = async prompt => {
    show(h('p', { class: 'muted' }, 'Thinking…'));
    try { const text = await ask(prompt); show(h('div', { html: md(text) })); }
    catch (e) { show(h('p', { class: 'bad' }, e.message)); }
  };
  const buttons = h('div', { class: 'row gem-btns' }, BUTTONS.map(([label, make]) =>
    h('button', { class: 'btn small', onclick: () => run(make(topic)) }, label)));

  const input = h('input', { type: 'text', placeholder: 'Ask about this topic…', 'aria-label': 'Ask Gemini a question' });
  const send = () => { const q = input.value.trim(); if (q) run(`Answer briefly and clearly. Topic: ${topic}\nQuestion: ${q}`); };
  input.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
  const chat = h('div', { class: 'row gem-chat' }, input, h('button', { class: 'btn small primary', onclick: send }, 'Ask'));

  const keyInput = h('input', { type: 'password', placeholder: 'Gemini API key (stored on this device only)', 'aria-label': 'Gemini API key' });
  const keyBox = h('div', { class: 'row gem-key' }, keyInput, h('button', { class: 'btn small', onclick: () => {
    setGeminiKey(keyInput.value); keyInput.value = ''; keyBox.hidden = !!geminiKey(); toast('Gemini key saved on this device');
  } }, 'Save key'));
  keyBox.hidden = !!geminiKey();

  return h('section', { class: 'card gem-panel' },
    h('div', { class: 'row between' }, h('strong', {}, 'Ask Gemini'), h('span', { class: 'muted tiny' }, 'Answers cached on this device')),
    buttons, chat, out, keyBox);
}
