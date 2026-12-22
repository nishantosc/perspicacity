// Playing a track: press play once and it carries on by itself, day after day, to the end of the chapter.
// Between days there is a short rest screen: the one thing to remember, one optional question, and what is next.
import { h, icon, md, fmtMins } from './util.js';
import { store } from './store.js';
import * as C from './content.js';
import { ensureCards } from './srs.js';
import { sfx, buzz } from './fx.js';

export const dayMins = d => (d.items || []).reduce((a, it) => a + (it.mins || 0), 0);
export const itemSeen = (d, i) => store.isDone(d.key) || !!store.get().checks[d.key]?.[i];
// The first thing in a day you have not watched yet (0 when all are watched, so a finished day plays from the top).
export const firstUnseen = d => Math.max(0, (d.items || []).findIndex((_, i) => !itemSeen(d, i)));
export const thumb = (it, big) => it?.yt ? `https://i.ytimg.com/vi/${it.yt}/${big ? 'hqdefault' : 'mqdefault'}.jpg` : null;
// Where you are in a track: the next day to watch, how many are done, minutes left.
export function trackPlace(t) {
  const days = C.trackDays(t), done = days.filter(d => store.isDone(d.key)).length, next = days.find(d => !store.isDone(d.key)) || null;
  return { days, done, next, total: days.length, minsLeft: days.filter(d => !store.isDone(d.key)).reduce((a, d) => a + dayMins(d), 0), mins: days.reduce((a, d) => a + dayMins(d), 0) };
}
export const hours = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 >= 5 ? ` ${Math.round((m % 60) / 5) * 5} min` : ''}`.replace(' 60 min', ' 55 min');

// Mark a day finished and put its flashcards in the deck. Returns how many cards were added (or -1 if it was done already).
export function completeDay(d) {
  if (!store.markDone(d.key, 15)) return -1;
  return ensureCards(C.cardsOf(d.key, d.cards || []));
}

export async function playTrack(trackId, dayKey, itemIndex = null, { onClose } = {}) {
  const [{ openPlayer }, t] = await Promise.all([import('./player.js'), C.track(trackId)]);
  const days = C.trackDays(t), flat = [];
  days.forEach((d, di) => (d.items || []).forEach((it, ii) => flat.push({ it, d, di, ii })));
  const day = days.find(d => d.key === dayKey) || days[0], first = itemIndex ?? firstUnseen(day);
  const start = Math.max(0, flat.findIndex(x => x.d.key === day.key && x.ii === first));
  const list = flat.map(x => ({ ...x.it, pos: `Day ${x.d.day} of ${days.length}${x.d.items.length > 1 ? ` · part ${x.ii + 1} of ${x.d.items.length}` : ''}` }));
  openPlayer(list, start, {
    title: t.title, nearEnough: true, onClose,
    onWatched: i => {
      if (store.get().settings.autoMarkWatched === false) return;
      const { d, ii } = flat[i];
      store.update(s => { (s.checks[d.key] ||= [])[ii] = true; });
      if (d.items.every((_, j) => store.get().checks[d.key]?.[j]) && completeDay(d) >= 0) sfx.done();
    },
    between: (i, api) => {
      const { d } = flat[i], nx = flat[i + 1];
      if (nx && nx.d.key === d.key) return null; // same day: the small "Up next" card is enough
      return restScreen(t, d, nx?.d, api);
    },
  });
}

function restScreen(t, d, next, api) {
  const newChapter = next && next.week !== d.week, end = !next;
  const seen = store.isDone(d.key);
  const box = h('div', { class: 'rest', role: 'group', 'aria-label': 'Between days', 'data-secs': end || newChapter ? '0' : '15' },
    h('p', { class: 'rest-k' }, seen ? icon('circle-check') : null, end ? ` ${t.title}: the end` : newChapter ? ` Chapter finished: ${d.weekTitle}` : ` Day ${d.day} done`),
    d.takeaway ? h('p', { class: 'rest-big', html: md(d.takeaway) }) : h('p', { class: 'rest-big' }, d.title));
  const q = d.recall?.[0];
  if (q && store.get().answers[d.key]?.[0] == null) box.append(quickCheck(d, q, api, !end && !newChapter));
  const nextIt = next?.items?.[0];
  box.append(h('div', { class: 'rest-next' },
    next ? h('div', { class: 'rest-up' }, thumb(nextIt) ? h('img', { src: thumb(nextIt), alt: '' }) : h('span', { class: 'rest-ico' }, icon('headphones')),
      h('div', {}, h('small', {}, newChapter ? `Next chapter: ${next.weekTitle}` : 'Up next'), h('b', {}, next.title), h('small', {}, fmtMins(dayMins(next))))) : h('div', { class: 'rest-up' }, h('div', {}, h('b', {}, 'You watched the whole track.'), h('small', {}, 'Its boss is waiting whenever you like.'))),
    h('div', { class: 'rest-btns' },
      next ? h('button', { class: 'btn primary big', onclick: api.next }, icon('player-play'), newChapter ? 'Start the next chapter' : 'Play now') : h('a', { class: 'btn primary big', href: '#/boss/' + t.id }, icon('swords'), 'Meet the boss'),
      h('button', { class: 'btn big', onclick: api.close }, next ? 'Stop here' : 'Close'))));
  return box;
}
// One question, entirely optional. Tapping an answer pauses the countdown, shows why, then carries on.
function quickCheck(d, q, api, counting) {
  const why = h('p', { class: 'rest-why', hidden: true });
  const opts = h('div', { class: 'rest-opts' }, q.options.map((o, i) => h('button', {
    class: 'btn opt', onclick: () => {
      const ok = i === q.answer;
      store.update(s => { (s.answers[d.key] ||= [])[0] = i; if (ok) s.xp += 2; });
      if (ok) { sfx.right(); buzz(8); } else sfx.wrong();
      [...opts.children].forEach((b, j) => { b.disabled = true; b.classList.toggle('right', j === q.answer); b.classList.toggle('wrong', j === i && !ok); });
      opts.classList.add('said'); why.hidden = false; why.innerHTML = `<strong>${ok ? 'Right.' : 'Not quite.'}</strong> ${md(q.why)}`;
      api.hold(); if (counting && store.get().settings.autoplayNext !== false) api.resume(12);
    },
  }, h('span', { html: md(o) }))));
  return h('div', { class: 'rest-q' }, h('p', {}, h('small', {}, 'Quick one, if you like '), h('span', { html: md(q.q) })), opts, why);
}
