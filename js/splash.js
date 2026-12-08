// Welcome screen. A first visit gets the full welcome (what this is, pick a track, make it yours: see onboard.js).
// After that, each new session opens on a short greeting card: your name, a quote, today's mission with how far
// along the track you are, and your streak and level.
import { h, icon, todayKey, daysBetween, FIELDS } from './util.js';
import { store } from './store.js';
import { period, sfx, rankTitle } from './fx.js';
import { startMusic } from './music.js';
import * as P from './plan.js';
import * as C from './content.js';

function greeting() {
  const hr = new Date().getHours();
  if (hr >= 4 && hr < 12) return 'Good morning';
  if (hr >= 12 && hr < 17) return 'Good afternoon';
  if (hr >= 17 && hr < 22) return 'Good evening';
  return hr >= 22 ? 'Burning the midnight oil' : 'Up before the sun';
}
// Someone who has never been here: no name, nothing finished, never saw the welcome.
const firstVisit = () => { const st = store.get(); return !st.settings.onboarded && !st.settings.name && !Object.keys(st.done || {}).length; };

export async function showSplash(force = false) {
  const s = store.get().settings;
  if (firstVisit()) { sessionStorage.setItem('pp.splash', '1'); const { showWelcome } = await import('./onboard.js'); return showWelcome(); }
  if (!force && (s.splash === false || sessionStorage.getItem('pp.splash'))) return;
  sessionStorage.setItem('pp.splash', '1');
  let quotes = [];
  try { quotes = await (await fetch('data/quotes.json')).json(); } catch { }
  const q = quotes.length ? quotes[daysBetween('2026-01-01', todayKey()) % quotes.length] : null;
  const name = s.name?.trim();
  const needsTrack = P.needsTrack();
  const { day, limitReached } = needsTrack ? {} : await P.nextDay().catch(() => ({}));
  const lv = store.level(), streak = store.streak();

  // Today's mission, with the track's colour and a bar for how much of the track is done.
  let mission = null;
  if (needsTrack) mission = h('div', { class: 'sp-mission sp-pick' }, h('span', { class: 'sp-m-ico' }, icon('route')), h('div', { class: 'sp-m-txt' }, h('small', {}, 'First step'), h('b', {}, 'Pick the track you want to learn')));
  else if (day) {
    const t = await C.track(day.track).catch(() => null), ds = t ? C.trackDays(t) : [], done = ds.filter(d => store.isDone(d.key)).length;
    const f = FIELDS[day.field] || {};
    mission = h('div', { class: 'sp-mission', style: { '--hue': f.hue || 'var(--accent)' } },
      h('span', { class: 'sp-m-ico' }, icon(f.icon || 'player-play')),
      h('div', { class: 'sp-m-txt' }, h('small', {}, limitReached ? 'Today’s mission is done · up next' : `Today · ${f.name || ''} · week ${day.week}, day ${day.day}`), h('b', {}, day.title),
        ds.length ? h('div', { class: 'sp-m-bar', title: `${done} of ${ds.length} days done` }, h('i', { style: { width: `${Math.round(100 * done / ds.length)}%` } })) : null));
  }

  const nameInput = h('input', { class: 'splash-name', placeholder: 'What should I call you?', 'aria-label': 'Your name', maxlength: 30 });
  const begin = h('button', { class: 'btn primary big splash-go' }, icon(needsTrack ? 'route' : 'player-play'), needsTrack ? 'Choose a track' : day && !limitReached ? 'Start today’s mission' : 'Let’s go');
  const later = h('button', { class: 'btn ghost small splash-later' }, 'Just browse');
  const musicTgl = h('label', { class: 'tick splash-music' }, h('input', { type: 'checkbox', checked: s.music !== false, onchange: e => store.update(st => { st.settings.music = e.target.checked; }) }), 'Calm music');
  const wrap = h('div', { class: 'splash sp2', role: 'dialog', 'aria-label': 'Welcome back' },
    h('div', { class: 'splash-orbs', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
    h('div', { class: 'splash-inner sp-card' },
      h('p', { class: 'splash-date' }, new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })),
      h('h1', { class: 'splash-hello' }, greeting() + (name ? `, ${name}` : '')),
      name ? null : nameInput,
      h('div', { class: 'sp-stats' },
        h('span', { class: 'sp-stat' + (streak ? '' : ' cold') }, icon('flame'), h('b', {}, String(streak)), streak === 1 ? ' day' : ' days'),
        h('span', { class: 'sp-stat', title: rankTitle(lv.lvl) }, icon('star'), h('b', {}, `Level ${lv.lvl}`), ` · ${lv.need - lv.into} XP to go`)),
      mission,
      q ? h('blockquote', { class: 'splash-quote' }, h('p', {}, `“${q.q}”`), h('cite', {}, q.by)) : null,
      h('div', { class: 'sp-actions' }, begin, later),
      musicTgl));
  document.body.append(wrap);
  const go = to => {
    const nm = nameInput.value.trim();
    if (nm) store.update(st => { st.settings.name = nm; });
    if (store.get().settings.music !== false) startMusic(() => period());
    sfx.done();
    wrap.classList.add('out');
    setTimeout(() => wrap.remove(), 650);
    if (to === 'mission') {
      if (location.hash !== '' && location.hash !== '#/') location.hash = '#/';
      setTimeout(() => document.querySelector('.track-pick, .mission')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 700);
    }
  };
  begin.onclick = e => { e.stopPropagation(); go('mission'); };
  later.onclick = e => { e.stopPropagation(); go(); };
  wrap.addEventListener('click', e => { if (!e.target.closest('input, label, button')) go(); });
  nameInput.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
}
