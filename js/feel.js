// Feel: the things that make the app respond instantly.
// - Loading placeholders while a slow page builds
// - Prefetch: the code and content a page needs start loading the moment a finger lands on its link
// - Idle warm-up: the main tabs' code (and Bits content) load quietly after the first page is up
// - Command palette: Ctrl+K or / jumps to any page, game, look, field, paper or case
// - Phones: swipe sideways between the main tabs, pull down on Bits for fresh picks
import { h, icon, FIELDS } from './util.js';
import { store } from './store.js';
import { buzz, sfx } from './fx.js';
import { warm } from './content.js';

// ---------- Placeholders ----------
export function skeleton() {
  const card = (lines = 3) => h('div', { class: 'skel-card' }, h('div', { class: 'skel-row' }, h('div', { class: 'skel chip' }), h('div', { class: 'skel chip' })), h('div', { class: 'skel t1' }), ...Array.from({ length: lines }, (_, i) => h('div', { class: 'skel l' + (i === lines - 1 ? ' s' : '') })));
  return h('div', { class: 'view skel-view', 'aria-busy': 'true', 'aria-label': 'Loading' }, h('div', { class: 'skel t2' }), h('div', { class: 'skel t1' }), card(3), card(2), card(3));
}

// ---------- Prefetch ----------
const BITS_PARTS = ['sparks', 'stories', 'shorts', 'wiki', 'tracks', 'papers', 'investigations', 'playground', 'timeline'];
const WARM = [
  [/^\/?$/, () => import('./views/today.js'), ['tracks', 'sparks']],
  [/^\/bits$/, () => import('./views/bits.js'), BITS_PARTS],
  [/^\/reels$/, () => import('./views/reels.js'), BITS_PARTS],
  [/^\/(learn|play)$/, () => import('./views/play.js'), ['tracks', 'papers', 'investigations', 'playground', 'sparks', 'timeline']],
  [/^\/(you|settings|journal|library|timeline)/, () => import('./views/you.js'), ['tracks', 'papers', 'investigations', 'library', 'timeline']],
  [/^\/(tracks|day\/)/, () => import('./views/tracks.js'), ['tracks']],
  [/^\/papers?/, () => import('./views/papers.js'), ['papers']],
  [/^\/cases?/, () => import('./views/cases.js'), ['investigations']],
];
const warmed = new Set();
export function prefetch(path) {
  path = (path || '/').replace(/^#/, '').split('?')[0];
  if (warmed.has(path)) return;
  warmed.add(path);
  const w = WARM.find(([re]) => re.test(path));
  if (!w) return;
  w[1]().catch(() => { });
  warm(...w[2]);
}
function initPrefetch() {
  const go = e => { const a = e.target.closest?.('a[href^="#/"]'); if (a) prefetch(a.getAttribute('href')); };
  addEventListener('pointerdown', go, { passive: true, capture: true });
  addEventListener('pointerover', e => { if (e.pointerType === 'mouse') go(e); }, { passive: true });
  addEventListener('focusin', go);
  // After the first page is up and the browser is idle: the main tabs' code, then Bits' content.
  const idle = window.requestIdleCallback || (fn => setTimeout(fn, 1200));
  setTimeout(() => idle(() => {
    ['/bits', '/reels', '/learn', '/you'].forEach(p => WARM.find(([re]) => re.test(p))[1]().catch(() => { }));
    if (!navigator.connection?.saveData) idle(() => prefetch('/bits'));
  }, { timeout: 4000 }), 1500);
}

// ---------- Command palette ----------
const PAGES = [
  ['Today', '#/', 'sun'], ['Bits', '#/bits', 'bolt'], ['Reels', '#/reels', 'player-play'], ['Watch', '#/watch', 'device-tv'], ['Learn', '#/learn', 'compass'], ['Play', '#/play', 'device-gamepad-2'], ['You', '#/you', 'stars'],
  ['Settings', '#/settings', 'settings'], ['Papers', '#/papers', 'file-text'], ['Cases', '#/cases', 'search'], ['Tracks', '#/tracks', 'route'], ['Library', '#/library', 'books'],
  ['Timeline', '#/timeline', 'timeline'], ['Journal', '#/journal', 'notebook'], ['Glossary', '#/glossary', 'vocabulary'], ['Desk', '#/desk', 'layout-dashboard'], ['Review cards', '#/recall', 'cards'],
];
const GAMES = [
  ['Boss fights', '#/boss', 'sword'], ['Spot the scam', '#/scam', 'fish-hook'], ['Logic rush', '#/logicrush', 'bolt'], ['Connections', '#/connections', 'grid-dots'],
  ['Timeline drop', '#/timeline-drop', 'arrows-sort'], ['Incident room', '#/incident', 'alert-triangle'], ['Crossword', '#/crossword', 'puzzle'], ['Brain games', '#/brain', 'brain'],
];
let paletteOpen = null;
export async function openPalette() {
  if (paletteOpen) return paletteOpen();
  const { LOOKS, setLook } = await import('./looks.js');
  let extra = [];
  const back = h('div', { class: 'cmdk-back', role: 'presentation' });
  const input = h('input', { type: 'search', placeholder: 'Jump to a page, game, look, field, paper or case…', 'aria-label': 'Search', autocomplete: 'off', spellcheck: 'false', 'aria-controls': 'cmdk-list', 'aria-autocomplete': 'list' });
  const list = h('div', { class: 'cmdk-list', id: 'cmdk-list', role: 'listbox', 'aria-label': 'Results' });
  const box = h('div', { class: 'cmdk', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Go to' },
    h('div', { class: 'cmdk-in' }, icon('search'), input, h('kbd', {}, 'Esc')), list,
    h('div', { class: 'cmdk-foot' }, h('span', {}, '↑ ↓ to move'), h('span', {}, 'Enter to open'), h('span', {}, 'Ctrl K anytime')));
  back.append(box);
  const prevFocus = document.activeElement;
  const close = () => { back.remove(); paletteOpen = null; removeEventListener('keydown', keys, true); prevFocus?.focus?.({ preventScroll: true }); };
  paletteOpen = close;
  back.addEventListener('pointerdown', e => { if (e.target === back) close(); });
  const nav = href => () => { location.hash = href; };
  const base = () => [
    ...PAGES.map(([t, href, ic]) => ({ g: 'Pages', t, ic, run: nav(href), href })),
    ...GAMES.map(([t, href, ic]) => ({ g: 'Games', t, ic, run: nav(href), href })),
    ...Object.entries(FIELDS).map(([id, f]) => ({ g: 'Fields', t: f.name, sub: 'Track', ic: f.icon, run: nav('#/tracks/' + id), href: '#/tracks/' + id })),
    ...LOOKS.map(l => ({ g: 'Looks', t: l.name, sub: l.note, ic: 'palette', run: () => setLook(l.id) })),
    { g: 'Actions', t: 'Surprise me', sub: 'Open something random', ic: 'dice-5', run: nav('#/random') },
    { g: 'Actions', t: 'Music on or off', ic: 'music', run: () => document.getElementById('music')?.click() },
  ];
  let items = [], sel = 0;
  const score = (q, it) => {
    const t = it.t.toLowerCase(), s = (it.sub || '').toLowerCase();
    if (!q) return it.g === 'Pages' || it.g === 'Games' ? 1 : 0;
    if (t.startsWith(q)) return 4; if (t.split(/\s+/).some(w => w.startsWith(q))) return 3; if (t.includes(q)) return 2; if (s.includes(q)) return 1;
    // Letters in order (e.g. "lgr" finds Logic rush)
    let i = 0; for (const c of t) if (c === q[i]) i++; return i === q.length && q.length > 2 ? .5 : 0;
  };
  const draw = () => {
    const q = input.value.trim().toLowerCase();
    items = [...base(), ...extra].map(it => [score(q, it), it]).filter(([s]) => s > 0).sort((a, b) => b[0] - a[0]).slice(0, 40).map(([, it]) => it);
    sel = Math.min(sel, Math.max(0, items.length - 1));
    const out = []; let g = null;
    items.forEach((it, i) => {
      if (!q && it.g !== g) { g = it.g; out.push(h('div', { class: 'cmdk-group', role: 'presentation' }, g)); }
      const b = h('button', { class: 'cmdk-item', role: 'option', id: 'cmdk-' + i, 'aria-selected': String(i === sel), onclick: () => pick(i), onpointermove: () => { if (sel !== i) { sel = i; mark(); } } }, icon(it.ic || 'point'), h('span', {}, it.t), it.sub || q ? h('span', { class: 'cmdk-sub' }, it.sub || it.g) : null);
      out.push(b);
      if (it.href) b.addEventListener('pointerdown', () => prefetch(it.href), { passive: true });
    });
    list.replaceChildren(...(out.length ? out : [h('div', { class: 'cmdk-empty' }, 'Nothing matches “' + input.value + '”')]));
    mark();
  };
  const mark = () => { list.querySelectorAll('.cmdk-item').forEach((b, i) => b.setAttribute('aria-selected', String(i === sel))); const cur = list.querySelector('#cmdk-' + sel); cur?.scrollIntoView({ block: 'nearest' }); input.setAttribute('aria-activedescendant', cur ? cur.id : ''); };
  const pick = i => { const it = items[i]; if (!it) return; close(); sfx.tap(); buzz(6); it.run(); };
  const keys = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); mark(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); mark(); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(sel); }
    else if (e.key === 'Tab') { e.preventDefault(); input.focus(); }
  };
  addEventListener('keydown', keys, true);
  input.addEventListener('input', () => { sel = 0; draw(); });
  document.body.append(back);
  draw(); input.focus();
  // Papers and cases join the list once their content is loaded.
  try {
    const C = await import('./content.js');
    const [papers, cases] = await Promise.all([C.papers(), C.investigations()]);
    extra = [...papers.map(p => ({ g: 'Papers', t: p.title, sub: 'Paper', ic: 'file-text', run: nav('#/paper/' + p.id), href: '#/paper/' + p.id })),
      ...cases.map(x => ({ g: 'Cases', t: x.title, sub: 'Case', ic: 'search', run: nav('#/case/' + x.id), href: '#/case/' + x.id }))];
    if (paletteOpen === close) draw();
  } catch { }
}
function initPalette() {
  addEventListener('keydown', e => {
    const typing = e.target.closest?.('input, textarea, select, [contenteditable=true]');
    if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey) && !e.altKey) { e.preventDefault(); openPalette(); }
    else if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && !document.body.classList.contains('reels-on')) { e.preventDefault(); openPalette(); }
  });
}

// ---------- Phones: swipe between tabs, pull to refresh on Bits ----------
const TABS = ['#/', '#/bits', '#/reels', '#/watch', '#/learn', '#/play', '#/you'];
// Swipes only start on pages that don't use sideways gestures themselves.
const SWIPE_FROM = /^#\/(|learn|play|you)$/;
// A sideways swipe never starts on something that scrolls or drags sideways, or on a form control.
function sidewaysOwner(el) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.matches?.('input, textarea, select, button, [draggable=true], canvas, iframe, video, .theatre, [data-noswipe], .cw-grid, .tabbar')) return true;
    if (n.scrollWidth > n.clientWidth + 4) { const ox = getComputedStyle(n).overflowX; if (ox === 'auto' || ox === 'scroll') return true; }
  }
  return false;
}
function initGestures() {
  let sx = 0, sy = 0, st = 0, ok = false, pull = false, pullY = 0, ind = null;
  const touchOnly = () => matchMedia('(pointer: coarse)').matches;
  addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || !touchOnly()) { ok = pull = false; return; }
    const t = e.touches[0]; sx = t.clientX; sy = t.clientY; st = performance.now();
    const hash = location.hash || '#/';
    ok = SWIPE_FROM.test(hash) && !sidewaysOwner(e.target) && sx > 24 && sx < innerWidth - 24;
    pull = hash === '#/bits' && scrollY <= 0 && !document.querySelector('.reader, .overlay, .browse') && !e.target.closest?.('input, textarea, .bits-view[data-layout=focus] .bit');
    pullY = 0;
  }, { passive: true });
  addEventListener('touchmove', e => {
    if (!pull) return;
    const dy = e.touches[0].clientY - sy, dx = e.touches[0].clientX - sx;
    if (dy < 0 || Math.abs(dx) > dy || scrollY > 0) { if (ind) { ind.remove(); ind = null; } if (dy < -6 || scrollY > 0) pull = false; return; }
    pullY = dy;
    if (!ind) { ind = h('div', { class: 'ptr', 'aria-hidden': 'true' }, icon('refresh')); document.body.append(ind); }
    const p = Math.min(1, dy / 90);
    ind.style.opacity = String(p); ind.style.transform = `translateY(${Math.min(70, dy * .6) - 20}px)`;
    ind.firstChild.style.transform = `rotate(${dy * 2.4}deg)`;
    const ready = dy > 90; if (ready !== ind.classList.contains('ready')) { ind.classList.toggle('ready', ready); if (ready) buzz(8); }
  }, { passive: true });
  addEventListener('touchend', e => {
    if (pull && ind) {
      const el = ind; ind = null; pull = false;
      if (pullY > 90) { el.classList.add('spin'); sfx.tap(); document.getElementById('main')?.dispatchEvent(new Event('rerender')); setTimeout(() => el.remove(), 650); }
      else el.remove();
      return;
    }
    if (!ok) return; ok = false;
    const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy, dt = performance.now() - st;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2.2 || dt > 450) return;
    if (getSelection?.()?.toString()) return;
    const i = TABS.indexOf(location.hash || '#/'); if (i < 0) return;
    const to = TABS[i + (dx < 0 ? 1 : -1)]; if (!to) return;
    buzz(6); prefetch(to); location.hash = to;
  }, { passive: true });
}

export function initFeel() {
  initPrefetch();
  initPalette();
  initGestures();
}
