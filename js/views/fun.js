// Fact of the moment: one dated history card that changes each day, with a Gemini "why it matters" button.
import { h, icon } from '../util.js';
import { toggleInline } from '../ai.js';

let timeline = null;
async function loadTimeline() {
  if (!timeline) {
    try { const r = await fetch('data/timeline.json'); timeline = r.ok ? await r.json() : []; }
    catch { timeline = []; }
  }
  return timeline;
}

// The same card all day, a new one each day (no network needed to pick it).
export async function factOfTheMoment() {
  const list = await loadTimeline();
  if (!list.length) return null;
  const day = Math.floor(Date.now() / 86400000);
  return list[day % list.length];
}

export async function factCard() {
  const f = await factOfTheMoment();
  if (!f) return h('span');
  const topic = `${f.year}: ${f.title}. ${f.text}`;
  const wrap = h('section', { class: 'card fact-card' },
    h('div', { class: 'row between' }, h('span', { class: 'chip' }, icon('clock'), 'Fact of the moment'), h('span', { class: 'muted tiny' }, String(f.year))),
    h('h2', { class: 'fact-title' }, f.title),
    h('p', { class: 'small' }, f.text));
  const panelBtn = h('button', { class: 'btn small', onclick: () => toggleInline(wrap, topic, { auto: 'Why it matters', inside: true }) }, 'Why it matters (Gemini)');
  wrap.append(panelBtn);
  return wrap;
}

// Morning brief: one Gemini call per day (the prompt includes today's date, so the cache keeps it to one).
export async function briefCard() {
  const { ask, geminiKey } = await import('../ai.js');
  const card = h('section', { class: 'card brief-card' }, h('span', { class: 'chip' }, icon('sun'), 'Morning brief'));
  if (!geminiKey()) { card.append(h('p', { class: 'muted small' }, 'Add your Gemini key in any lesson or on the Bits page to get a daily brief.')); return card; }
  const date = new Date().toISOString().slice(0, 10);
  const prompt = `Today is ${date}. Write a five-minute morning brief for a curious adult learning computing, science and history. Give: (1) a short, lively summary of one important idea from computing or history; (2) one surprising, accurate fact; (3) one question to think about. Under 180 words. Plain text, short paragraphs, no headings.`;
  card.append(h('p', { class: 'muted small' }, 'Writing today’s brief…'));
  try {
    const text = await ask(prompt), { md } = await import('../util.js');
    card.lastChild.replaceWith(h('div', { class: 'small pre', html: md(text) }));
    // Tap the brief to read it in the full-screen reader (bigger type, read aloud, Ask Gemini).
    card.classList.add('brief-open'); card.tabIndex = 0; card.setAttribute('role', 'button'); card.setAttribute('aria-label', 'Open the morning brief in the reader');
    const open = () => openBrief(text, md);
    card.addEventListener('click', e => { if (!e.target.closest('button, a, input, textarea, .gem-inline') && getSelection().isCollapsed) open(); });
    card.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === card) { e.preventDefault(); open(); } });
  }
  catch (e) { card.lastChild.replaceWith(h('p', { class: 'bad small' }, e.message)); }
  return card;
}

// The brief as a reader card: the same reader Bits uses, with read aloud and Ask Gemini in its dock.
async function openBrief(text, md) {
  const [{ openReader }, { readAloudButton, contentText }] = await Promise.all([import('./bits.js'), import('../readaloud.js')]);
  document.querySelector('.brief-holder')?.remove();
  const body = h('div', { class: 'bit-body stack' }, ...text.split(/\n{2,}/).map(t => t.trim()).filter(Boolean).map(t => h('p', { html: md(t) })));
  const say = readAloudButton(() => contentText(body), 'Read aloud'); say.classList.add('bit-act');
  const askB = h('button', { class: 'btn ghost bit-act', 'aria-label': 'Ask Gemini about this brief', onclick: e => toggleInline(e.currentTarget.closest('.bit'), () => body.innerText, { inside: true }) }, icon('sparkles'));
  const art = h('article', { class: 'bit bit-text open', style: { '--hue': 'var(--accent)' } },
    h('div', { class: 'bit-top' }, h('span', { class: 'bit-kind' }, icon('sun'), 'Morning brief'), h('div', { class: 'bit-side' }, say, askB)),
    h('div', { class: 'bit-meta' }, h('span', { class: 'bit-field' }, new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }))),
    body);
  document.body.append(h('div', { class: 'brief-holder', hidden: true }, art));
  openReader(art);
}
