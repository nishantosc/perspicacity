import { h, icon, toast } from './util.js';
import { store } from './store.js';
import { stopAllVideos } from './components.js';
import { initGemini } from './ai.js';
import { decorate, watchReadAloud } from './readaloud.js';
import { initReadBar } from './readbar.js';
import { initSync } from './sync.js';
import { applyTheme } from './theme.js';
import { initLooks } from './looks.js';
import { dueIds } from './srs.js';
import { stopSpeaking } from './listen.js';
const surprise = async () => (await import('./views/random.js')).surprise();
import { showSplash } from './splash.js';
import { migrationDue, migrateTracks, keepBosses } from './oldtracks.js';
import { startMusic, stopMusic, musicPlaying } from './music.js';
import { period } from './fx.js';
import { startSky, xpPop, levelUp, badgeToast, confetti, sfx } from './fx.js';
import { initAnswerFx } from './answerfx.js';
import { initTitleHandoff, titleHandoffIn, initHeaderProgress } from './polish.js';
import { initTabs } from './tabs.js';
import { initEdgeDock } from './edgedock.js';
import { checkBadges, noteTimeOfDay } from './game.js';
import { initSelection } from './selection.js';
import { initNotify } from './notify.js';
import { initFeel, skeleton, prefetch } from './feel.js';
import { runTips } from './tips.js';

const routes = [
  [/^\/?$/, (...a) => import('./views/today.js').then(m => m.todayView(...a)), 'today'],
  [/^\/learn$/, (...a) => import('./views/play.js').then(m => m.learnView(...a)), 'learn'],
  [/^\/bits$/, (...a) => import('./views/bits.js').then(m => m.bitsView(...a)), 'bits'],
  [/^\/boss$/, (...a) => import('./views/boss.js').then(m => m.bossView(...a)), 'learn'],
  [/^\/boss\/([\w-]+)$/, (...a) => import('./views/boss.js').then(m => m.bossView(...a)), 'learn'],
  [/^\/scam$/, (...a) => import('./views/scam.js').then(m => m.scamView(...a)), 'play'],
  [/^\/logicrush$/, (...a) => import('./views/logicrush.js').then(m => m.logicRushView(...a)), 'play'],
  [/^\/connections$/, (...a) => import('./views/connections.js').then(m => m.connectionsView(...a)), 'play'],
  [/^\/timeline-drop$/, (...a) => import('./views/timelinedrop.js').then(m => m.timelineDropView(...a)), 'play'],
  [/^\/incident$/, (...a) => import('./views/incident.js').then(m => m.incidentView(...a)), 'play'],
  [/^\/incident\/([\w-]+)$/, (...a) => import('./views/incident.js').then(m => m.incidentView(...a)), 'play'],
  [/^\/watch$/, (...a) => import('./views/watch.js').then(m => m.watchView(...a)), 'watch'],
  [/^\/reels$/, (...a) => import('./views/reels.js').then(m => m.reelsView(...a)), 'reels'],
  [/^\/day\/([\w-]+)\/(\d+)$/, (...a) => import('./views/random.js').then(m => m.dayView(...a)), 'learn'],
  [/^\/talk\/([\w-]+)\/(\d+)$/, (...a) => import('./views/random.js').then(m => m.talkView(...a)), 'learn'],
  [/^\/random$/, async root => { root.append(h('p', { class: 'muted center' }, 'Rolling the dice…')); setTimeout(surprise, 50); }, ''],
  [/^\/play$/, (...a) => import('./views/play.js').then(m => m.playView(...a)), 'play'],
  [/^\/toy\/([\w-]+)$/, (...a) => import('./views/play.js').then(m => m.toyView(...a)), 'play'],
  [/^\/brain$/, (...a) => import('./views/brain.js').then(m => m.brainView(...a)), 'play'],
  [/^\/brain\/([\w-]+)$/, (...a) => import('./views/brain.js').then(m => m.brainView(...a)), 'play'],
  [/^\/arcade\/([\w-]+)$/, (...a) => import('./views/play.js').then(m => m.arcadeView(...a)), 'play'],
  [/^\/papers$/, (...a) => import('./views/papers.js').then(m => m.papersView(...a)), 'learn'],
  [/^\/paper\/([\w-]+)$/, (...a) => import('./views/papers.js').then(m => m.paperView(...a)), 'learn'],
  [/^\/cases$/, (...a) => import('./views/cases.js').then(m => m.casesView(...a)), 'learn'],
  [/^\/case\/([\w-]+)$/, (...a) => import('./views/cases.js').then(m => m.caseView(...a)), 'learn'],
  [/^\/recall$/, (...a) => import('./views/recall.js').then(m => m.recallView(...a)), 'play'],
  [/^\/you$/, (...a) => import('./views/you.js').then(m => m.youView(...a)), 'you'],
  [/^\/voice$/, (...a) => import('./views/voicetest.js').then(m => m.voiceTestView(...a)), 'you'],
  [/^\/tracks$/, (...a) => import('./views/tracks.js').then(m => m.tracksView(...a)), 'learn'],
  [/^\/tracks\/([\w-]+)$/, (...a) => import('./views/tracks.js').then(m => m.trackView(...a)), 'learn'],
  [/^\/library$/, (...a) => import('./views/you.js').then(m => m.libraryView(...a)), 'learn'],
  [/^\/timeline$/, (...a) => import('./views/you.js').then(m => m.timelineView(...a)), 'learn'],
  [/^\/journal$/, (...a) => import('./views/you.js').then(m => m.journalView(...a)), 'you'],
  [/^\/glossary$/, (...a) => import('./glossary.js').then(m => m.glossaryView(...a)), 'you'],
  [/^\/desk$/, (...a) => import('./views/desk.js').then(m => m.deskView(...a)), 'you'],
  [/^\/crossword$/, (...a) => import('./views/crossword.js').then(m => m.crosswordView(...a)), 'play'],
  [/^\/crossword\/([\w-]+)$/, (...a) => import('./views/crossword.js').then(m => m.crosswordView(...a)), 'play'],
  [/^\/settings$/, (...a) => import('./views/you.js').then(m => m.settingsView(...a)), 'you'],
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
  // A slow page shows its shape straight away instead of leaving the old page up.
  const skelT = setTimeout(() => { if (id === renderId && main.firstElementChild && !main.querySelector('.skel-view')) main.replaceChildren(skeleton()); }, 140);
  prefetch(path);
  if (moving) await Promise.race([moving, new Promise(r => setTimeout(r, 5000))]); // first open after the tracks were rebuilt
  try {
    if (!match) root.append(h('p', {}, 'Page not found. ', h('a', { href: '#/' }, 'Go to today')));
    else cleanup = await match[1](root, ...match[0].slice(1));
  } catch (e) {
    console.error(e);
    root.append(h('div', { class: 'card' }, h('p', { class: 'bad' }, 'Something went wrong loading this page.'), h('p', { class: 'muted small mono' }, String(e.message || e)), h('button', { class: 'btn', onclick: () => location.reload() }, 'Reload')));
  }
  clearTimeout(skelT);
  if (id !== renderId) { if (typeof cleanup === 'function') cleanup(); return; }
  // Smooth page changes: a short fade and 6px slide (View Transitions where supported), instant with Reduce motion.
  const show = () => {
    main.replaceChildren(root);
    titleHandoffIn(root);
    decorate(main);
    main.focus({ preventScroll: true });
    if (!path.includes('/paper/') && !path.includes('/case/')) window.scrollTo(0, 0);
    try { root._afterShow?.(); } catch { }
    updateBadge();
    runTips(path);
  };
  const still = store.get().settings.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still || id === 1 || !main.querySelector(".view") || main.querySelector('.skel-view')) { if (!still && id !== 1) root.classList.add('view-in'); show(); }
  else if (document.startViewTransition && document.visibilityState === 'visible') {
    // If the browser never runs the transition (a tab that isn't being painted), show the page anyway.
    let shown = false; const once = () => { if (shown) return; shown = true; show(); };
    try { const t = document.startViewTransition(once); [t.ready, t.finished, t.updateCallbackDone].forEach(p => p?.catch(() => { })); setTimeout(once, 500); } catch { once(); }
  }
  else { root.classList.add('view-in'); show(); }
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
{ const used = store.applyFreezes(); if (used) setTimeout(() => toast(`A streak freeze saved your ${store.streak()}-day streak.`), 2500); }
// The tracks were rebuilt: carry over what you had already watched before anything reads your place in them.
let moving = null;
const moveTracks = () => (moving = migrateTracks().then(async m => { await keepBosses(); return m; }).catch(e => { console.warn(e); return false; }).finally(() => { moving = null; }));
if (migrationDue()) moveTracks();
addEventListener('syncstate', () => { if (!moving && migrationDue()) moveTracks().then(m => { if (m && !document.querySelector('.theatre')) render(); }); });
if (moving) moving.then(() => showSplash()); else showSplash();
const musicBtn = document.getElementById('music');
const drawMusic = () => { musicBtn?.replaceChildren(Object.assign(document.createElement('i'), { className: 'ti ti-' + (musicPlaying() ? 'music' : 'music-off') })); };
musicBtn?.addEventListener('click', () => { if (musicPlaying()) stopMusic(); else { store.update(s => { s.settings.music = true; }); startMusic(() => period()); } setTimeout(drawMusic, 50); });
setInterval(drawMusic, 3000);
document.getElementById('dice')?.addEventListener('click', surprise);
addEventListener('keydown', e => { if (e.key === 'r' && !e.target.closest?.('input, textarea, select') && !e.ctrlKey && !e.metaKey && !e.altKey) surprise(); });
// A little secret: the classic up-up-down-down code starts a party for a few seconds.
{
  const code = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
  let at = 0;
  addEventListener('keydown', e => {
    if (e.target.closest?.('input, textarea, select')) return;
    at = e.key === code[at] ? at + 1 : e.key === code[0] ? 1 : 0;
    if (at < code.length) return;
    at = 0; sfx.level(); toast('Party mode! You found the secret.');
    document.body.classList.add('party');
    [0, 400, 800, 1200].forEach((t, i) => setTimeout(() => confetti(120, innerWidth * (0.2 + 0.2 * i), innerHeight * 0.3), t));
    setTimeout(() => document.body.classList.remove('party'), 6000);
    if (!store.get().secretFound) store.update(s => { s.secretFound = true; s.xp += 25; });
  });
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.__installPrompt = e; });
startSky();
setInterval(() => { applyTheme(); }, 5 * 60 * 1000); // follow the sky as the day moves on
window.addEventListener('hashchange', render);
applyTheme();
// "Start the app in": only on launch with no page in the address, so leaving Reels for Today never bounces back.
{ const si = store.get().settings.startIn; if (!location.hash.replace(/^#\/?/, '') && (si === 'bits' || si === 'reels')) { history.replaceState(null, '', '#/'); history.pushState(null, '', '#/' + si); } }
render();
initGemini(); initLooks();
// Mouse users with an auto-hiding OS taskbar: keep the bottom edge completely clear, so nothing of ours sits where the pointer pushes to reveal it.
if (matchMedia('(hover:hover) and (pointer:fine)').matches) {
  let edge = false;
  addEventListener('mousemove', e => { const on = e.clientY > innerHeight - 6 && !e.target.closest?.('.tabbar, .gem-fab, .rbar, .gdrawer, .reader-dock'); if (on !== edge) { edge = on; document.body.classList.toggle('edge-bottom', on); } }, { passive: true });
  document.documentElement.addEventListener('mouseleave', () => { edge = false; document.body.classList.remove('edge-bottom'); });
}
watchReadAloud(main);
// Scrolling down hides the dock and the Gemini button so they never cover what you are reading; scrolling up brings them back.
{
  let last = scrollY, hidden = false;
  addEventListener('scroll', () => {
    const y = scrollY;
    if (!hidden && y > last + 8 && y > 140) { document.body.classList.add('chrome-hidden'); hidden = true; }
    else if (hidden && (y < last - 8 || y < 90)) { document.body.classList.remove('chrome-hidden'); hidden = false; }
    last = y;
  }, { passive: true });
}
initReadBar();
initSync();
initSelection();
try { initNotify(); } catch (e) { console.warn(e); }
try { initFeel(); } catch (e) { console.warn(e); }
try { initAnswerFx(); } catch (e) { console.warn(e); }
try { initTitleHandoff(); initHeaderProgress(); } catch (e) { console.warn(e); }
try { initTabs(); } catch (e) { console.warn(e); }
try { initEdgeDock(); } catch (e) { console.warn(e); }
let warnedFull = false;
addEventListener('storagefull', () => { if (warnedFull) return; warnedFull = true; toast('Your browser storage is full, so progress may not save. Export a backup in Settings.'); });

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').then(reg => {
  const offer = () => {
    if (document.querySelector('.update-toast')) return;
    const t = h('div', { class: 'update-toast', role: 'status' }, icon('refresh'), ' A new version is ready ', h('button', { class: 'btn small primary', onclick: () => location.reload() }, 'Reload'));
    document.body.append(t);
  };
  reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(); }); });
  setInterval(() => reg.update().catch(() => { }), 30 * 60 * 1000);
}).catch(() => { });
