// "Surprise me": jump to something random from anywhere, and a page for any single track day.
import { geminiButton } from '../ai.js';
import { h, icon, toast } from '../util.js';
import { store } from '../store.js';
import * as C from '../content.js';
import { missionCard } from './today.js';
import { sfx } from '../fx.js';
import { geminiPanel } from '../ai.js';

// Builds the pool lazily; unfinished things are twice as likely, so surprises stay fresh.
export async function surprise() {
  const [tracks, papers, cases, toys, libs] = await Promise.all([C.tracks(), C.papers(), C.investigations(), C.playground(), C.library()]);
  const pool = [];
  const add = (href, key, w = 1) => { const n = (key && store.isDone(key)) ? w : w * 2; for (let i = 0; i < n; i++) pool.push(href); };
  for (const t of tracks) for (const d of C.trackDays(t)) if (!d.catchup) add(`#/day/${t.id}/${d.day}`, d.key);
  papers.forEach(p => add(`#/paper/${p.id}`, 'paper:' + p.id, 3));
  cases.forEach(x => add(`#/case/${x.id}`, 'inv:' + x.id, 3));
  toys.forEach(t => add(`#/toy/${t.id}`, 'toy:' + t.id, 4));
  libs.forEach(l => (l.talks || []).forEach((t, i) => add(`#/talk/${l.field}/${i}`, `lib:${l.field}:talks:${i}`)));
  if (!pool.length) { toast('Nothing to pick from yet'); return; }
  let pick = pool[Math.floor(Math.random() * pool.length)];
  if (pick === location.hash && pool.length > 1) pick = pool[(pool.indexOf(pick) + 7) % pool.length];
  sfx.tap();
  location.hash = pick;
}

export const surpriseButton = (label = 'Surprise me') => h('button', { class: 'btn surprise-btn', onclick: surprise }, icon('dice-5'), label);

export async function dayView(root, trackId, n) {
  const t = await C.track(trackId);
  const days = t ? C.trackDays(t) : [];
  const d = days.find(x => String(x.day) === String(n));
  if (!d) { root.append(h('p', {}, 'Day not found. ', h('a', { href: '#/tracks' }, 'Tracks'))); return; }
  const idx = days.indexOf(d);
  root.append(h('div', { class: 'row between' }, h('a', { class: 'back', href: `#/tracks/${t.id}` }, icon('arrow-left'), t.title), surpriseButton('Another')));
  root.append(await missionCard(d, idx, days.length, days.filter(x => store.isDone(x.key)).length, root));
  const nav = h('div', { class: 'row between' },
    idx > 0 ? h('a', { class: 'btn', href: `#/day/${t.id}/${days[idx - 1].day}` }, icon('chevron-left'), 'Previous day') : h('span'),
    idx < days.length - 1 ? h('a', { class: 'btn', href: `#/day/${t.id}/${days[idx + 1].day}` }, 'Next day', icon('chevron-right')) : h('span'));
  root.append(nav);
  root.append(h('div', { class: 'card' }, geminiPanel(() => lessonText(root, t, d))));
}

export async function talkView(root, field, i) {
  const lib = (await C.library()).find(l => l.field === field);
  const talk = lib?.talks?.[+i];
  if (!talk) { root.append(h('p', {}, 'Talk not found.')); return; }
  const { videoBlock } = await import('../components.js');
  const key = `lib:${field}:talks:${i}`;
  root.append(h('div', { class: 'row between' }, h('a', { class: 'back', href: '#/library' }, icon('arrow-left'), 'Library'), surpriseButton('Another')),
    h('div', { class: 'row between' }, h('h1', {}, talk.title), geminiButton(() => talk.title + '. ' + (talk.why || ''), 'Ask Gemini about this video')), talk.why ? h('p', { class: 'lead' }, talk.why) : null,
    videoBlock(talk, { onWatched: () => store.markDone(key, 5) }),
    h('label', { class: 'tick' }, h('input', { type: 'checkbox', checked: store.isDone(key), onchange: e => e.target.checked ? store.markDone(key, 5) : store.undo(key) }), 'Watched'));
}

// Only the lesson on screen, never the rest of the app.
function lessonText(root, t, d) {
  const parts = [...root.querySelectorAll('.card, p, li, h1, h2, h3')].filter(x => !x.closest('.gem-panel')).map(x => x.innerText);
  return t.title + ', day ' + d.day + ': ' + parts.join(' ');
}
