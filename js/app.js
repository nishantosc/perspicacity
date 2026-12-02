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

const routes = [
  [/^\/?$/, todayView, 'today'],
  [/^\/papers$/, papersView, 'papers'],
  [/^\/paper\/([\w-]+)$/, paperView, 'papers'],
  [/^\/cases$/, casesView, 'cases'],
  [/^\/case\/([\w-]+)$/, caseView, 'cases'],
  [/^\/recall$/, recallView, 'recall'],
  [/^\/you$/, youView, 'you'],
  [/^\/tracks$/, tracksView, 'you'],
  [/^\/tracks\/([\w-]+)$/, tracksView, 'you'],
  [/^\/library$/, libraryView, 'you'],
  [/^\/timeline$/, timelineView, 'you'],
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
  const n = dueIds().length, b = document.querySelector('.tabbar [data-tab=recall] .badge');
  if (b) { b.textContent = n > 99 ? '99+' : String(n); b.hidden = !n; }
}

main.addEventListener('rerender', () => render());
window.addEventListener('hashchange', render);
applyTheme();
render();

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
