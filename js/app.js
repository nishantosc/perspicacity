import { h, icon } from './util.js';
import { store } from './store.js';
import { stopAllVideos } from './components.js';
import { todayView } from './views/today.js';
import { papersView, paperView } from './views/papers.js';
import { casesView, caseView } from './views/cases.js';
import { recallView } from './views/recall.js';
import { youView, tracksView, libraryView, timelineView, journalView, settingsView, applyTheme } from './views/you.js';
import { dueIds } from './srs.js';
import { stopSpeaking } from './listen.js';
import { playView, toyView, arcadeView, learnView } from './views/play.js';
import { dayView, talkView, surprise } from './views/random.js';
import { bitsView } from './views/bits.js';
import { showSplash } from './splash.js';
import { startMusic, stopMusic, musicPlaying } from './music.js';
import { period } from './fx.js';
import { startSky, xpPop, levelUp, badgeToast } from './fx.js';
import { checkBadges, noteTimeOfDay } from './game.js';

const routes = [
  [/^\/?$/, todayView, 'today'],
  [/^\/learn$/, learnView, 'learn'],
  [/^\/bits$/, bitsView, 'bits'],
  [/^\/day\/([\w-]+)\/(\d+)$/, dayView, 'learn'],
  [/^\/talk\/([\w-]+)\/(\d+)$/, talkView, 'learn'],
  [/^\/random$/, async root => { root.append(h('p', { class: 'muted center' }, 'Rolling the dice…')); setTimeout(surprise, 50); }, ''],
  [/^\/play$/, playView, 'play'],
  [/^\/toy\/([\w-]+)$/, toyView, 'play'],
  [/^\/arcade\/([\w-]+)$/, arcadeView, 'play'],
  [/^\/papers$/, papersView, 'learn'],
  [/^\/paper\/([\w-]+)$/, paperView, 'learn'],
  [/^\/cases$/, casesView, 'learn'],
  [/^\/case\/([\w-]+)$/, caseView, 'learn'],
  [/^\/recall$/, recallView, 'play'],
  [/^\/you$/, youView, 'you'],
  [/^\/tracks$/, tracksView, 'learn'],
  [/^\/tracks\/([\w-]+)$/, tracksView, 'learn'],
  [/^\/library$/, libraryView, 'learn'],
  [/^\/timeline$/, timelineView, 'learn'],
  [/^\/journal$/, journalView, 'you'],
  [/^\/settings$/, settingsView, 'you'],
];

const main = document.getElementById('main');
let cleanup = null, renderId = 0;

async function render() {
  const id = ++renderId;
  const path = location.hash.replace(/^#/, '') || '/';
  if (typeof cleanup === 'function') { try { cleanup(); } catch { } }
  cleanup = null;
  stopAllVideos();
  stopSpeaking();
  const match = routes.map(([re, view, tab]) => [path.match(re), view, tab]).find(([m]) => m);
  const root = h('div', { class: 'view' });
  document.querySelectorAll('.tabbar a').forEach(a => a.classList.toggle('active', a.dataset.tab === (match?.[2] || '')));
  try {
    if (!match) root.append(h('p', {}, 'Page not found. ', h('a', { href: '#/' }, 'Go to today')));
    else cleanup = await match[1](root, ...match[0].slice(1));
  } catch (e) {
    console.error(e);
    root.append(h('div', { class: 'card' }, h('p', { class: 'bad' }, 'Something went wrong loading this page.'), h('p', { class: 'muted small mono' }, String(e.message || e)), h('button', { class: 'btn', onclick: () => location.reload() }, 'Reload')));
  }
  if (id !== renderId) { if (typeof cleanup === 'function') cleanup(); return; }
  main.replaceChildren(root);
  main.focus({ preventScroll: true });
  if (!path.includes('/paper/') && !path.includes('/case/')) window.scrollTo(0, 0);
  updateBadge();
}

function updateBadge() {
  const n = dueIds().length, b = document.querySelector('.tabbar [data-tab=play] .badge');
  if (b) { b.textContent = n > 99 ? '99+' : String(n); b.hidden = !n; }
}

main.addEventListener('rerender', () => render());

// Juice: react to XP, levels and achievements wherever they happen.
let lastXP = store.get().xp, lastLvl = store.level().lvl, badgeTimer = null;
store.onChange(s => {
  if (s.xp > lastXP) xpPop(s.xp - lastXP);
  lastXP = s.xp;
  const lvl = store.level().lvl;
  if (lvl > lastLvl) setTimeout(() => levelUp(lvl), 400);
  lastLvl = lvl;
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(() => { checkBadges().forEach((b, i) => setTimeout(() => badgeToast(b), 900 + i * 1600)); updateBadge(); }, 300);
});
noteTimeOfDay();
showSplash();
const musicBtn = document.getElementById('music');
const drawMusic = () => { musicBtn?.replaceChildren(Object.assign(document.createElement('i'), { className: 'ti ti-' + (musicPlaying() ? 'music' : 'music-off') })); };
musicBtn?.addEventListener('click', () => { if (musicPlaying()) stopMusic(); else { store.update(s => { s.settings.music = true; }); startMusic(() => period()); } setTimeout(drawMusic, 50); });
setInterval(drawMusic, 3000);
document.getElementById('dice')?.addEventListener('click', surprise);
addEventListener('keydown', e => { if (e.key === 'r' && !e.target.closest?.('input, textarea, select') && !e.ctrlKey && !e.metaKey && !e.altKey) surprise(); });
addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.__installPrompt = e; });
startSky();
setInterval(() => { applyTheme(); }, 5 * 60 * 1000); // follow the sky as the day moves on
window.addEventListener('hashchange', render);
applyTheme();
render();

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
