// Welcome screen: greeting for the time of day, your name, a quote, your streak and today's mission.
import { h, icon, todayKey, daysBetween } from './util.js';
import { store } from './store.js';
import { period, sfx, rankTitle } from './fx.js';
import { startMusic } from './music.js';
import * as P from './plan.js';
import { LOOKS, getLook, setLook } from './looks.js';

const GREET = { dawn: 'Good morning', day: 'Good afternoon', dusk: 'Good evening', night: 'Good night' };
function greeting() {
  const hr = new Date().getHours();
  if (hr >= 4 && hr < 12) return 'Good morning';
  if (hr >= 12 && hr < 17) return 'Good afternoon';
  if (hr >= 17 && hr < 22) return 'Good evening';
  return hr >= 22 ? 'Burning the midnight oil' : 'Up before the sun';
}

export async function showSplash(force = false) {
  const s = store.get().settings;
  if (!force && (s.splash === false || sessionStorage.getItem('pp.splash'))) return;
  sessionStorage.setItem('pp.splash', '1');
  let quotes = [];
  try { quotes = await (await fetch('data/quotes.json')).json(); } catch { }
  const q = quotes.length ? quotes[daysBetween('2026-01-01', todayKey()) % quotes.length] : null;
  const name = s.name?.trim();
  const { day } = await P.nextDay().catch(() => ({}));
  const lv = store.level(), streak = store.streak();

  const nameInput = h('input', { class: 'splash-name', placeholder: 'What should I call you?', 'aria-label': 'Your name', maxlength: 30 });
  const begin = h('button', { class: 'btn primary big splash-go' }, icon('sparkles'), 'Begin');
  const musicTgl = h('label', { class: 'tick splash-music' }, h('input', { type: 'checkbox', checked: s.music !== false, onchange: e => store.update(st => { st.settings.music = e.target.checked; }) }), 'Calm music');
  // A taste of the looks: tap one to see the whole app change behind the welcome card.
  const PICKS = ['sky', 'obsidian', 'neon', 'paper'];
  const looks = h('div', { class: 'splash-looks', role: 'radiogroup', 'aria-label': 'Pick a look' });
  const drawLooks = () => {
    const cur = getLook();
    looks.replaceChildren(...PICKS.map(id => LOOKS.find(l => l.id === id)).filter(Boolean).map(l => h('button', { class: 'splash-look' + (l.id === cur ? ' on' : ''), role: 'radio', 'aria-checked': String(l.id === cur), title: l.note,
      onclick: e => { e.stopPropagation(); setLook(l.id); drawLooks(); } }, h('span', { class: 'look-sw', 'data-sw': l.id, 'aria-hidden': 'true' }), h('span', {}, l.name))));
  };
  drawLooks();
  const wrap = h('div', { class: 'splash', role: 'dialog', 'aria-label': 'Welcome' },
    h('div', { class: 'splash-orbs', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
    h('div', { class: 'splash-inner' },
      h('p', { class: 'splash-date' }, new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })),
      h('h1', { class: 'splash-hello' }, greeting() + (name ? `, ${name}` : '')),
      name ? null : nameInput,
      q ? h('blockquote', { class: 'splash-quote' }, h('p', {}, `“${q.q}”`), h('cite', {}, q.by)) : null,
      h('div', { class: 'splash-stats' },
        h('span', {}, icon('flame'), ` ${streak} day${streak === 1 ? '' : 's'}`),
        h('span', {}, icon('star'), ` Level ${lv.lvl} · ${rankTitle(lv.lvl)}`)),
      day ? h('p', { class: 'splash-next' }, 'Today: ', h('strong', {}, day.title)) : null,
      h('p', { class: 'splash-looks-t muted tiny' }, '14 looks, each with its own music. Try one:'), looks,
      begin, musicTgl,
      h('p', { class: 'splash-skip muted tiny' }, 'Tap anywhere to start')));
  document.body.append(wrap);
  const go = () => {
    const nm = nameInput.value.trim();
    if (nm) store.update(st => { st.settings.name = nm; });
    if (store.get().settings.music !== false) startMusic(() => period());
    sfx.done();
    wrap.classList.add('out');
    setTimeout(() => wrap.remove(), 650);
  };
  begin.onclick = e => { e.stopPropagation(); go(); };
  wrap.addEventListener('click', e => { if (!e.target.closest('input, label, button')) go(); });
  nameInput.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
}
