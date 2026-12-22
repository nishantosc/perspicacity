import { h, icon, md, toast, fmtMins, FIELDS, fieldChip } from '../util.js';
import { store } from '../store.js';
import * as P from '../plan.js';
import * as C from '../content.js';
import { journalBox } from '../components.js';
import { deckStats } from '../srs.js';
import { dayCard } from './tracks.js';
import * as G from '../game.js';

// Streak and level as things you can see grow: a flame that gets bigger and warmer with the streak,
// and a ring that fills with XP towards the next level.
function heroPulse(lv, streak) {
  const R = 22, L = 2 * Math.PI * R, f = lv.into / lv.need;
  const ring = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  ring.setAttribute('viewBox', '0 0 52 52'); ring.setAttribute('class', 'hp-ring'); ring.setAttribute('aria-hidden', 'true');
  ring.innerHTML = `<circle cx="26" cy="26" r="${R}" class="hp-ring-bg"/><circle cx="26" cy="26" r="${R}" class="hp-ring-fg" stroke-dasharray="${L}" stroke-dashoffset="${L}" style="--to:${L * (1 - f)}"/>`;
  return h('div', { class: 'hero-pulse' },
    h('div', { class: 'hp-item hp-streak' + (streak ? '' : ' cold'), title: 'Days in a row', style: { '--heat': String(Math.min(1, streak / 30)) } },
      h('span', { class: 'hp-flame' }, icon('flame')), h('span', { class: 'hp-txt' }, h('b', {}, String(streak)), h('small', {}, 'day streak'))),
    h('div', { class: 'hp-item hp-level', title: `${lv.into} / ${lv.need} XP to the next level` },
      h('span', { class: 'hp-ring-wrap' }, ring, h('b', {}, String(lv.lvl))),
      h('span', { class: 'hp-txt' }, h('b', {}, `Level ${lv.lvl}`), h('small', {}, `${lv.need - lv.into} XP to level ${lv.lvl + 1}`))));
}

export async function todayView(root) {
  const s = store.get();
  const lv = store.level();
  const streak = store.streak();
  const hour = new Date().getHours();
  const greet = hour < 5 ? 'Up late' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  // Two columns on laptops: the mission on the left; greeting, streak and this week's extras on the right.
  // On phones both columns flow into one (CSS), greeting first.
  root.classList.add('today-view');
  const main = h('div', { class: 'today-main' }), aside = h('aside', { class: 'today-aside', 'aria-label': 'Your day' });
  root.append(main, aside);
  aside.append(h('section', { class: 'hero' },
    h('div', {}, h('p', { class: 'muted small' }, new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })), h('h1', {}, greet)),
    heroPulse(lv, streak)));

  try { // Recap cards: daily, 3-day and weekly, one at a time, dismissible
    const R = await import('../recap.js');
    const [rc] = R.pendingRecaps();
    if (rc) main.append(R.recapCard(rc, { onDismiss: () => root.dispatchEvent(new CustomEvent('rerender', { bubbles: true })) }));
  } catch (e) { console.warn(e); }
  const { day, total, doneToday, limitReached } = await P.nextDay();
  const rerender = () => root.dispatchEvent(new CustomEvent('rerender', { bubbles: true }));
  // A new learner chooses their first track here instead of being handed one.
  if (P.needsTrack() && total) {
    const { trackPicker } = await import('../onboard.js');
    main.append(h('section', { class: 'card track-pick', 'data-nolisten': '' },
      h('div', { class: 'row' }, h('span', { class: 'chip' }, icon('route'), 'Start here')),
      h('h2', {}, 'Pick your first track'),
      h('p', { class: 'muted' }, 'Each track is a day-by-day path: one short sitting a day of hand-picked videos. Press play and it carries on by itself. Switch any time.'),
      await trackPicker({ onPick: id => { P.chooseTrack(id); setTimeout(rerender, 250); } })));
  }
  else if (day && limitReached) main.append(h('section', { class: 'card mission center' },
    h('h2', {}, icon('confetti'), " Today's mission is done"),
    h('p', { class: 'muted' }, `You finished ${doneToday} day${doneToday > 1 ? 's' : ''} today. Next: ${day.title}.`),
    h('div', { class: 'row center' },
      h('button', { class: 'btn', onclick: () => { P.allowMoreToday(); root.dispatchEvent(new CustomEvent('rerender', { bubbles: true })); } }, icon('player-track-next'), 'Keep watching'),
      h('a', { class: 'btn', href: '#/recall' }, icon('cards'), 'Review cards')),
    h('p', { class: 'muted small' }, 'Change how many missions you get per day in Settings.')));
  else if (day) main.append(dayCard(root, day, { today: true, total: C.trackDays(await C.track(day.track)).length }));
  else if (!total) main.append(h('section', { class: 'card mission' }, h('h2', {}, 'Welcome'), h('p', { class: 'muted' }, 'Your daily missions will appear here as soon as the first track is published.')));
  else main.append(await rotationCard());

  import('./fun.js').then(m => m.briefCard()).then(c => main.insertBefore(c, main.querySelector('.today-balance') || null)).catch(() => { });
  const bal = await balanceCard(); bal.classList.add('today-balance'); main.append(bal);
  main.append(h('div', { class: 'row center' }, h('button', { class: 'btn surprise-btn', onclick: async () => (await import('./random.js')).surprise() }, icon('dice-5'), 'Surprise me: open something random')));
  if (s.settings.showSide !== false) {
    const side = h('div', { class: 'grid2' });
    const sp = G.sparkOfDay(await C.sparks());
    if (sp && !store.isDone('spark:' + sp.id)) side.append(h('a', { class: 'card tile spark', href: '#/play' }, h('div', { class: 'row' }, h('span', { class: 'chip spark-chip' }, icon('bolt'), 'Today’s spark')), h('p', { class: 'small', html: md(sp.fact) }), h('p', { class: 'small accent' }, 'Answer it in Play →')));
    const qs = G.quests(), done = qs.filter(q => q.complete).length;
    side.append(h('a', { class: 'card tile', href: '#/play' }, h('div', { class: 'row' }, h('span', { class: 'chip' }, icon('target-arrow'), 'Weekly quests')), h('h3', {}, `${done} of ${qs.length} complete`), h('div', { class: 'bar thin' }, h('div', { style: { width: `${Math.round(100 * done / qs.length)}%` } })), h('p', { class: 'muted small' }, qs.find(q => !q.complete)?.title || 'All done. Claim your rewards!')));
    if ((s.settings.papersPerWeek ?? 1) >= 0) side.append(await paperCard());
    side.append(await invCard(), recallCard());
    aside.append(h('h2', { class: 'section-title' }, 'Also this week'), side);
  }
}

async function rotationCard() {
  const field = P.rotationToday();
  if (field === 'rest') return h('section', { class: 'card mission' }, h('h2', {}, icon('coffee'), ' Rest day'),
    h('p', { class: 'muted' }, 'Nothing scheduled today. Review a few cards, or browse the library if you feel like it.'),
    h('div', { class: 'row' }, h('a', { class: 'btn', href: '#/recall' }, icon('cards'), 'Recall'), h('a', { class: 'btn', href: '#/library' }, icon('books'), 'Library')));
  const feed = await C.feed();
  const picks = (feed.items || []).filter(x => field === 'paper' || x.field === field).filter(x => !store.isDone('feed:' + x.id)).slice(0, 3);
  const card = h('section', { class: 'card mission' },
    h('div', { class: 'row' }, h('span', { class: 'chip' }, icon('rotate'), 'Stay-current mode')),
    h('h2', {}, field === 'paper' ? 'Paper day' : `${FIELDS[field]?.name || field} day`),
    h('p', { class: 'muted' }, 'You finished the catch-up. Each weekday now rotates through the fields so your wide view stays fresh.'));
  if (field === 'paper') card.append(h('a', { class: 'btn primary', href: '#/papers' }, icon('file-text'), 'Open this week’s paper'));
  else if (picks.length) picks.forEach(x => card.append(h('div', { class: 'card linkitem' },
    h('a', { href: x.url, target: '_blank', rel: 'noopener' }, icon('player-play'), ' ', x.title),
    h('div', { class: 'muted small' }, `${x.source} · ${x.published?.slice(0, 10) || ''}`),
    h('button', { class: 'btn small', onclick: e => { store.markDone('feed:' + x.id, 5); e.target.textContent = 'Done ✓'; } }, 'Mark watched'))));
  else card.append(h('p', {}, 'Nothing new in the feed for this field yet. Browse the ', h('a', { href: '#/library' }, 'library'), ' instead.'));
  card.append(journalBox('rot:' + new Date().toISOString().slice(0, 10), 'What did you learn today?'));
  return card;
}

// Never miss a field: point at the one you've neglected longest.
async function balanceCard() {
  const s = store.get(), today = new Date().toISOString().slice(0, 10);
  const ts = (await C.tracks()).filter(t => !(s.settings.skipFields || []).includes(t.field));
  let pick = null;
  for (const t of ts) {
    const days = C.trackDays(t), next = days.find(d => !store.isDone(d.key) && !d.catchup);
    if (!next) continue;
    const last = Object.keys(s.done).filter(k => k.startsWith(`day:${t.id}:`)).map(k => s.done[k]).sort().pop(); // old and new days alike
    const gap = last ? Math.round((new Date(today) - new Date(last)) / 864e5) : 999;
    if (!pick || gap > pick.gap) pick = { t, next, gap, last };
  }
  if (!pick) return h('span');
  const f = FIELDS[pick.t.field];
  const msg = pick.last ? `You haven't visited ${f?.name || pick.t.title} in ${pick.gap} day${pick.gap === 1 ? '' : 's'}.` : `You haven't started ${pick.t.title} yet.`;
  return h('a', { class: 'card tile balance', href: `#/day/${pick.t.id}/${pick.next.day}`, style: { '--hue': f?.hue } },
    h('div', { class: 'row' }, h('span', { class: 'chip' }, icon('scale'), 'Keep it balanced'), fieldChip(pick.t.field)),
    h('h3', {}, msg), h('p', { class: 'muted small' }, `Next up: ${pick.next.title}`));
}

async function paperCard() {
  const { next, wait, done, total, perWeek } = await P.paperOfWeek();
  if (!next) return h('div', { class: 'card' }, h('h3', {}, 'Papers'), h('p', { class: 'muted' }, total ? 'All papers read. Impressive.' : 'Papers are on the way.'));
  return h('a', { class: 'card tile', href: `#/paper/${next.id}` },
    h('div', { class: 'row' }, h('span', { class: 'chip' }, icon('file-text'), `Paper ${next.n}`), h('span', { class: 'muted small' }, String(next.year))),
    h('h3', {}, next.title), h('p', { class: 'muted small', html: md(next.hook) }),
    h('p', { class: 'small' }, wait ? `Your pace is ${perWeek} a week: next one in ${wait} day${wait > 1 ? 's' : ''} (you can open it anyway)` : next.demo ? 'Includes a playable demo' : 'Story and big idea'),
    h('p', { class: 'muted small' }, `${done} of ${total} read`));
}
async function invCard() {
  const { next, wait, done, total, perWeek } = await P.investigationOfWeek();
  if (!next) return h('div', { class: 'card' }, h('h3', {}, 'Investigations'), h('p', { class: 'muted' }, total ? 'All cases solved.' : 'Cases are on the way.'));
  return h('a', { class: 'card tile', href: `#/case/${next.id}` },
    h('div', { class: 'row' }, h('span', { class: 'chip' }, icon('search'), `Case ${next.n}`), h('span', { class: 'muted small' }, next.date)),
    h('h3', {}, next.title), h('p', { class: 'muted small', html: md(next.hook) }),
    h('p', { class: 'small' }, wait ? `Your pace is ${perWeek} a week: next case in ${wait} day${wait > 1 ? 's' : ''} (open it anyway if you like)` : 'Can you find the root cause?'),
    h('p', { class: 'muted small' }, `${done} of ${total} solved`));
}
function recallCard() {
  const st = deckStats();
  return h('a', { class: 'card tile', href: '#/recall' },
    h('div', { class: 'row' }, h('span', { class: 'chip' }, icon('cards'), 'Recall')),
    h('h3', {}, st.due ? `${st.due} card${st.due > 1 ? 's' : ''} due` : 'Nothing due'),
    h('p', { class: 'muted small' }, st.total ? `${st.total} in your deck · ${st.mastered} mastered` : 'Finish a day, paper or case to start your deck.'));
}
