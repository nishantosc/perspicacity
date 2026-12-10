// Tabs in the top bar (wide screens): keep several pages open and switch between them, like a browser.
// Each tab remembers its page and where you had scrolled to. New tab (+) offers the main sections; a tab can be
// pinned (it moves to the front, shows only its icon and cannot be closed by accident) or closed. Kept on this device.
import { h, icon } from './util.js';

const KEY = 'pp.tabs';
const WIDE = '(min-width: 900px)';
const PAGES = [
  [/^\/?$/, 'Today', 'sun'], [/^\/bits/, 'Bits', 'bolt'], [/^\/reels/, 'Reels', 'player-play'], [/^\/learn/, 'Learn', 'compass'],
  [/^\/play$/, 'Play', 'device-gamepad-2'], [/^\/you/, 'You', 'stars'], [/^\/settings/, 'Settings', 'settings'],
  [/^\/papers$/, 'Landmark papers', 'file-text'], [/^\/paper\//, null, 'file-text'], [/^\/cases$/, 'Investigations', 'fingerprint'], [/^\/case\//, null, 'fingerprint'],
  [/^\/brain/, 'Brain gym', 'brain'], [/^\/tracks/, 'Tracks', 'route'], [/^\/library/, 'Library', 'books'], [/^\/timeline$/, 'Timeline', 'timeline'],
  [/^\/journal/, 'Journal', 'notebook'], [/^\/glossary/, 'Glossary', 'vocabulary'], [/^\/desk/, 'Desk', 'layout-dashboard'], [/^\/crossword/, 'Crossword', 'grid-pattern'],
  [/^\/boss/, 'Boss fights', 'sword'], [/^\/day\//, null, 'calendar'], [/^\/talk\//, null, 'microphone-2'], [/^\/toy\//, null, 'flask'], [/^\/recall/, 'Recall', 'repeat'],
];
const NEW = [['#/', 'sun', 'Today'], ['#/bits', 'bolt', 'Bits'], ['#/reels', 'player-play', 'Reels'], ['#/watch', 'device-tv', 'Watch'], ['#/learn', 'compass', 'Learn'], ['#/play', 'device-gamepad-2', 'Play'], ['#/papers', 'file-text', 'Landmark papers'], ['#/cases', 'fingerprint', 'Investigations'], ['#/brain', 'brain', 'Brain gym'], ['#/you', 'stars', 'You']];
const pathOf = hash => (hash || '#/').replace(/^#/, '') || '/';
const guess = hash => { const p = pathOf(hash); const m = PAGES.find(([re]) => re.test(p)); return { title: m?.[1] || null, icon: m?.[2] || 'file' }; };
const uid = () => Math.random().toString(36).slice(2, 9);

function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s?.tabs?.length) return s; } catch { }
  const g = guess(location.hash);
  const t = { id: uid(), hash: location.hash || '#/', title: g.title || 'Today', icon: g.icon, pinned: false };
  return { tabs: [t], active: t.id };
}

export function initTabs() {
  const bar = document.querySelector('.topbar'); if (!bar || bar.querySelector('.tabs')) return;
  let st = load();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { } };
  const active = () => st.tabs.find(t => t.id === st.active) || st.tabs[0];
  const strip = h('div', { class: 'tabs-strip', role: 'tablist', 'aria-label': 'Open pages' });
  const addB = h('button', { class: 'tab-add', 'aria-label': 'New tab', title: 'New tab', 'aria-haspopup': 'menu', onclick: e => { e.stopPropagation(); newMenu(); } }, icon('plus'));
  const box = h('div', { class: 'tabs' }, strip, addB);
  (bar.querySelector('.brand-flame') || bar.querySelector('.brand')).after(box);
  bar.classList.add('has-tabs');

  let going = null; // the hash we are switching to ourselves, so the hashchange does not rename the tab
  function go(t) {
    const a = active();
    if (a && a.id !== t.id) a.y = scrollY;
    st.active = t.id; save(); draw();
    if (location.hash !== t.hash && !(t.hash === '#/' && !location.hash)) { going = t.hash; location.hash = t.hash; }
    const y = t.y || 0; // back to where you were on that page once it has drawn
    setTimeout(() => { if (st.active === t.id) scrollTo(0, y); }, 380);
  }
  function add(hash = '#/', after = active()) {
    const g = guess(hash);
    const t = { id: uid(), hash, title: g.title || 'New tab', icon: g.icon, pinned: false };
    const i = after ? st.tabs.indexOf(after) + 1 : st.tabs.length;
    st.tabs.splice(i, 0, t);
    go(t);
  }
  function close(t) {
    if (st.tabs.length === 1) { Object.assign(t, { hash: '#/', title: 'Today', icon: 'sun', y: 0 }); go(t); return; }
    const i = st.tabs.indexOf(t);
    st.tabs.splice(i, 1);
    if (st.active === t.id) go(st.tabs[Math.min(i, st.tabs.length - 1)]);
    else { save(); draw(); }
  }
  function pin(t) {
    t.pinned = !t.pinned;
    st.tabs = [...st.tabs.filter(x => x.pinned), ...st.tabs.filter(x => !x.pinned)];
    save(); draw();
  }
  function draw() {
    strip.replaceChildren(...st.tabs.map(t => {
      const on = t.id === st.active;
      const el = h('div', { class: 'tab' + (on ? ' on' : '') + (t.pinned ? ' pinned' : ''), role: 'tab', 'aria-selected': String(on), tabindex: on ? '0' : '-1', title: t.title + (t.pinned ? ' (pinned)' : ''),
        onclick: () => go(t), onauxclick: e => { if (e.button === 1 && !t.pinned) { e.preventDefault(); close(t); } },
        oncontextmenu: e => { e.preventDefault(); menu(t, e.clientX, e.clientY); },
        onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(t); } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const n = st.tabs[(st.tabs.indexOf(t) + (e.key === 'ArrowRight' ? 1 : -1) + st.tabs.length) % st.tabs.length]; go(n); requestAnimationFrame(() => strip.querySelector('.tab.on')?.focus()); } } },
        icon(t.icon || 'file'), h('span', { class: 'tab-t' }, t.title || 'Page'),
        h('button', { class: 'tab-pin', 'aria-label': t.pinned ? 'Unpin tab' : 'Pin tab', title: t.pinned ? 'Unpin' : 'Pin', tabindex: '-1', onclick: e => { e.stopPropagation(); pin(t); } }, icon(t.pinned ? 'pinned-off' : 'pin')),
        t.pinned ? null : h('button', { class: 'tab-x', 'aria-label': 'Close tab', title: 'Close tab', tabindex: '-1', onclick: e => { e.stopPropagation(); close(t); } }, icon('x')));
      return el;
    }));
    requestAnimationFrame(() => strip.querySelector('.tab.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  }
  // A small menu: under + it offers places to open; on a tab (right-click) it pins, duplicates or closes.
  function popMenu(items, x, y) {
    document.querySelector('.tab-menu')?.remove();
    const m = h('div', { class: 'tab-menu', role: 'menu', style: { left: Math.min(x, innerWidth - 240) + 'px', top: y + 'px' } },
      ...items.map(([ic, label, fn]) => h('button', { class: 'menu-item', role: 'menuitem', onclick: () => { m.remove(); fn(); } }, icon(ic), h('span', {}, label))));
    document.body.append(m);
    const away = e => { if (!m.contains(e.target)) { m.remove(); removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc, true); } };
    const esc = e => { if (e.key === 'Escape') { e.stopPropagation(); m.remove(); removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc, true); } };
    setTimeout(() => { addEventListener('pointerdown', away, true); addEventListener('keydown', esc, true); }, 0);
    m.querySelector('button')?.focus({ preventScroll: true });
  }
  function newMenu() { const r = addB.getBoundingClientRect(); popMenu(NEW.map(([hash, ic, label]) => [ic, label, () => add(hash)]), r.left, r.bottom + 6); }
  function menu(t, x, y) {
    popMenu([[t.pinned ? 'pinned-off' : 'pin', t.pinned ? 'Unpin tab' : 'Pin tab', () => pin(t)], ['copy', 'Duplicate tab', () => add(t.hash, t)],
      ...(st.tabs.length > 1 ? [['x', 'Close tab', () => close(t)], ['layout-sidebar-left-collapse', 'Close other tabs', () => { st.tabs = st.tabs.filter(x => x === t || x.pinned); go(t); }]] : [])], x, y + 4);
  }
  // Moving around the app changes the page in the current tab, and its name follows the page's heading.
  let nameT = 0;
  addEventListener('hashchange', () => {
    const t = active(); if (!t) return;
    const hash = location.hash || '#/';
    if (going === hash) { going = null; return; }
    going = null;
    const g = guess(hash);
    Object.assign(t, { hash, icon: g.icon, title: g.title || t.title, y: 0 }); save(); draw();
    clearTimeout(nameT); nameT = setTimeout(() => nameFromPage(t, hash), 600);
  });
  function nameFromPage(t, hash) {
    if (location.hash !== hash || guess(hash).title) return;
    const h1 = document.querySelector('#main h1')?.textContent?.trim();
    if (h1) { t.title = h1.length > 40 ? h1.slice(0, 38) + '…' : h1; save(); draw(); }
  }
  // Start where the address says: the open page belongs to the active tab.
  { const t = active(), hash = location.hash || '#/'; if (t.hash !== hash) { const g = guess(hash); Object.assign(t, { hash, icon: g.icon, title: g.title || t.title }); save(); } setTimeout(() => nameFromPage(t, hash), 900); }
  const fit = () => box.hidden = !matchMedia(WIDE).matches;
  matchMedia(WIDE).addEventListener?.('change', fit); fit();
  draw();
}
