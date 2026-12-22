// Tracks: the shelf of all tracks, one track's page, and the day card (also used by Today).
import { h, icon, md, toast, fmtMins, fmtTime, FIELDS, fieldChip } from '../util.js';
import { store } from '../store.js';
import * as C from '../content.js';
import * as P from '../plan.js';
import { recallQuiz, quizComplete, journalBox } from '../components.js';
import { playTrack, trackPlace, dayMins, itemSeen, firstUnseen, thumb, hours, completeDay } from '../trackplay.js';
import { sfx, confetti } from '../fx.js';

const rerender = root => root.dispatchEvent(new CustomEvent('rerender', { bubbles: true }));
const hueOf = f => ({ '--hue': FIELDS[f]?.hue || 'var(--accent)' });
const SHELVES = [
  ['Computing', ['ai', 'systems', 'hardware', 'cloud', 'security', 'robotics', 'history']],
  ['Science', ['physics', 'space', 'math', 'biotech', 'energy']],
  ['Money and the world', ['money', 'finance', 'econ', 'startups']],
  ['Mind and ideas', ['mind', 'health', 'philosophy', 'ideas', 'design']],
];
const picture = (it, big, extra) => h('span', { class: 'tk-pic' }, thumb(it, big) ? h('img', { src: thumb(it, big), alt: '', loading: big ? 'eager' : 'lazy' }) : h('span', { class: 'tk-read' }, icon('headphones')), extra);
const bar = (done, total) => h('div', { class: 'bar thin', role: 'img', 'aria-label': `${done} of ${total} days watched` }, h('div', { style: { width: `${total ? Math.round(100 * done / total) : 0}%` } }));

// ---------- The big play card: one tap and the track carries on by itself ----------
function playCard(root, t, d, label) {
  const i = firstUnseen(d), it = d.items[i], at = store.get().video[it.yt] || 0, part = at > 30 && !store.isDone(d.key);
  return h('button', { class: 'tk-play', style: hueOf(t.field), 'aria-label': `${label}: ${d.title}`, onclick: () => playTrack(t.id, d.key, null, { onClose: () => rerender(root) }) },
    picture(it, true, h('span', { class: 'tk-go' }, icon('player-play'))),
    h('span', { class: 'tk-play-txt' }, h('small', {}, label), h('b', {}, d.title), d.hook ? h('span', { html: md(d.hook) }) : null,
      h('small', {}, [`Day ${d.day}`, fmtMins(dayMins(d)), part ? `resumes at ${fmtTime(at)}` : ''].filter(Boolean).join(' · '))));
}

// ---------- All tracks ----------
export async function tracksView(root) {
  const ts = await C.tracks(), skip = store.get().settings.skipFields || [];
  root.classList.add('tk');
  root.append(h('h1', {}, 'Tracks'), h('p', { class: 'muted' }, 'Short series of the best explainers. Press play, sit back, and it carries on by itself.'));
  const place = new Map(ts.map(t => [t.id, trackPlace(t)])), mineId = P.pickedTrack();
  const lastTouched = t => place.get(t.id).days.map(d => store.get().done[d.key]).filter(Boolean).sort().pop() || '';
  const current = ts.find(t => t.id === mineId && place.get(t.id).next) || [...ts].filter(t => place.get(t.id).done && place.get(t.id).next).sort((a, b) => lastTouched(b).localeCompare(lastTouched(a)))[0];
  if (current) root.append(playCard(root, current, place.get(current.id).next, `${place.get(current.id).done ? 'Continue' : 'Start'} · ${current.title}`));
  const known = new Set(SHELVES.flatMap(s => s[1])), rest = ts.filter(t => !known.has(t.id)).map(t => t.id);
  for (const [name, ids] of [...SHELVES, ...(rest.length ? [['More', rest]] : [])]) {
    const mine = ids.map(id => ts.find(t => t.id === id)).filter(Boolean); if (!mine.length) continue;
    root.append(h('h2', { class: 'tk-shelf' }, name), h('div', { class: 'tk-grid' }, mine.map(t => {
      const p = place.get(t.id), show = (p.next || p.days[0]).items[0];
      return h('a', { class: 'tk-card' + (skip.includes(t.field) ? ' off' : ''), href: '#/tracks/' + t.id, style: hueOf(t.field) },
        picture(show, false, p.done && !p.next ? h('span', { class: 'tk-flag' }, icon('check'), 'Watched') : null),
        h('span', { class: 'tk-card-txt' }, h('b', {}, t.title), h('small', {}, p.done ? `${p.done} of ${p.total} days` : `${p.total} days · ${hours(p.mins)}`), p.done ? bar(p.done, p.total) : null));
    })));
  }
}

// ---------- One track ----------
export async function trackView(root, id) {
  const t = await C.track(id);
  root.classList.add('tk');
  if (!t) { root.append(h('p', {}, 'Track not found. ', h('a', { href: '#/tracks' }, 'All tracks'))); return; }
  const p = trackPlace(t), mine = P.pickedTrack() === t.id;
  root.append(h('a', { class: 'back', href: '#/tracks' }, icon('arrow-left'), 'Tracks'),
    h('div', { class: 'tk-head', style: hueOf(t.field) }, h('h1', {}, t.title), h('p', { class: 'muted' }, t.blurb),
      h('div', { class: 'tk-prog' }, bar(p.done, p.total), h('small', {}, p.next ? (p.done ? `${p.done} of ${p.total} days · ${hours(p.minsLeft)} left` : `${p.total} days · ${hours(p.mins)} in all`) : `All ${p.total} days watched`)),
      p.next ? playCard(root, t, p.next, p.done ? 'Continue' : 'Start here')
        : h('div', { class: 'row' }, h('button', { class: 'btn primary big', onclick: () => playTrack(t.id, p.days[0].key, 0, { onClose: () => rerender(root) }) }, icon('refresh'), 'Watch it again'))));
  t.weeks.forEach(w => {
    const ds = p.days.filter(d => d.week === w.week), done = ds.filter(d => store.isDone(d.key)).length;
    root.append(h('section', { class: 'tk-chapter' },
      h('div', { class: 'tk-ch-head' }, h('h2', {}, w.title), h('small', {}, done === ds.length ? 'Done' : `${ds.length} days · ${hours(ds.reduce((a, d) => a + dayMins(d), 0))}`)),
      w.about ? h('p', { class: 'muted tk-about' }, w.about) : null,
      h('div', { class: 'tk-list' }, ds.map(d => dayRow(root, t, d, d === p.next)))));
  });
  const { bossStatus } = await import('./boss.js'), bs = bossStatus(t.id, t);
  root.append(h('div', { class: 'tk-foot' },
    h('a', { class: 'btn', href: '#/boss/' + t.id }, icon(bs.won ? 'trophy' : 'swords'), bs.won ? 'Boss beaten. Rematch?' : bs.unlocked ? 'Face the boss' : 'Practise the boss'),
    mine ? h('span', { class: 'muted small' }, icon('circle-check'), ' Today’s mission comes from this track')
      : h('button', { class: 'btn', onclick: () => { P.chooseTrack(t.id); toast('Today’s mission now comes from ' + t.title); rerender(root); } }, icon('sun'), 'Use this track for Today')));
  // Anyone who followed the earlier version of this track sees that nothing went missing.
  const { oldDays } = await import('../oldtracks.js'), was = (await oldDays()).filter(d => d.track === t.id && store.get().done[d.key]).length;
  if (was) root.append(h('p', { class: 'muted small' }, `This track was rebuilt. The ${was} day${was > 1 ? 's' : ''} you finished in the earlier version still count: your XP, notes and flashcards are all here, and days you had already watched are ticked.`));
}
function dayRow(root, t, d, next) {
  const done = store.isDone(d.key), it = d.items[0];
  return h('div', { class: 'tk-row' + (done ? ' done' : '') + (next ? ' next' : '') },
    h('button', { class: 'tk-row-play', 'aria-label': `Play day ${d.day}: ${d.title}`, onclick: () => playTrack(t.id, d.key, null, { onClose: () => rerender(root) }) },
      picture(it, false, done ? h('span', { class: 'tk-tick' }, icon('check')) : h('span', { class: 'tk-len' }, fmtMins(dayMins(d))))),
    h('a', { class: 'tk-row-txt', href: `#/day/${t.id}/${d.day}` }, h('b', {}, `${d.day}. ${d.title}`), d.hook ? h('span', { html: md(d.hook) }) : null));
}

// ---------- One day (its own page, and Today's mission) ----------
export function dayCard(root, day, { total, today = false } = {}) {
  const key = day.key, card = h('section', { class: 'card mission tk-day', style: hueOf(day.field) });
  const done = store.isDone(key), i0 = firstUnseen(day), play = i => playTrack(day.track, key, i, { onClose: () => rerender(root) });
  const at = store.get().video[day.items[i0]?.yt] || 0;
  card.append(h('div', { class: 'row' }, fieldChip(day.field), h('span', { class: 'muted small' }, `Day ${day.day}${total ? ` of ${total}` : ''} · ${day.weekTitle}`),
    today ? h('button', { class: 'btn ghost small mission-switch', onclick: async () => { const { openTrackSheet } = await import('../onboard.js'); openTrackSheet(() => rerender(root)); } }, icon('arrows-exchange'), 'Change track') : null),
    h('button', { class: 'tk-screen', 'aria-label': `Play ${day.title}`, onclick: () => play(null) }, picture(day.items[i0], true, h('span', { class: 'tk-go' }, icon('player-play')))),
    h('h2', {}, day.title), day.hook ? h('p', { class: 'tk-hook', html: md(day.hook) }) : null,
    h('button', { class: 'btn primary big tk-start', onclick: () => play(null) }, icon('player-play'), done ? 'Watch again' : at > 30 ? `Resume at ${fmtTime(at)}` : `Play · ${fmtMins(dayMins(day))}`));
  const list = h('div', { class: 'tk-items' });
  day.items.forEach((it, i) => {
    const cb = h('input', { type: 'checkbox', checked: itemSeen(day, i), 'aria-label': 'Watched', onchange: e => { store.update(s => { (s.checks[key] ||= [])[i] = e.target.checked; }); } });
    list.append(h('div', { class: 'tk-item' }, h('button', { class: 'tk-item-play', onclick: () => play(i) }, icon(it.type === 'read' ? 'headphones' : 'player-play'), h('span', {}, h('b', {}, it.title), h('small', {}, [it.type === 'read' ? 'Read aloud, by Perspicacity' : it.by, fmtMins(it.mins), it.year].filter(Boolean).join(' · ')))),
      it.yt ? h('a', { class: 'btn ghost small', href: `https://www.youtube.com/watch?v=${it.yt}`, target: '_blank', rel: 'noopener', 'aria-label': 'Open on YouTube', title: 'Open on YouTube' }, icon('brand-youtube')) : null,
      h('label', { class: 'tick' }, cb, 'Watched')));
  });
  card.append(list);
  if (done && day.takeaway) card.append(h('p', { class: 'tk-keep' }, icon('bookmark'), h('span', { html: md(day.takeaway) })));
  // Optional extras, tucked away: watching is enough to finish a day.
  const nQ = day.recall.length, answered = quizComplete(key, nQ);
  card.append(h('details', { class: 'tk-more' }, h('summary', {}, icon(answered ? 'circle-check' : 'help-circle'), answered ? 'Quick check done' : `Quick check · ${nQ} questions, optional`), recallQuiz(key, day.recall)));
  if (store.get().settings.showJournal !== false) card.append(h('details', { class: 'tk-more' }, h('summary', {}, icon('pencil'), store.get().journal.some(j => j.ref === key) ? 'Your note' : 'Write one line, optional'), journalBox(key, day.prompt)));
  card.append(h('div', { class: 'row tk-end' }, done ? h('span', { class: 'good' }, icon('circle-check'), ' Day done')
    : h('button', { class: 'btn', onclick: () => { const n = completeDay(day); sfx.done(); confetti(); toast(n > 0 ? `Day done. ${n} cards added to your deck.` : 'Day done.'); window.scrollTo({ top: 0, behavior: 'smooth' }); rerender(root); } }, icon('check'), 'Mark day done')));
  return card;
}
