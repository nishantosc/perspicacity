// Fact of the moment: one dated history card that changes each day, with a Gemini "why it matters" button.
import { h, icon } from '../util.js';
import { openGeminiSheet } from '../ai.js';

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
  const panelBtn = h('button', { class: 'btn small', onclick: () => openGeminiSheet(topic, 'Why it matters', { auto: 'Why it matters' }) }, 'Why it matters (Gemini)');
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
  try { const text = await ask(prompt); card.lastChild.replaceWith(h('div', { class: 'small pre', html: (await import('../util.js')).md(text) })); }
  catch (e) { card.lastChild.replaceWith(h('p', { class: 'bad small' }, e.message)); }
  return card;
}
