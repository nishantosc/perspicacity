// Ambient desk mode: a slow, full-screen slideshow for a laptop or spare tablet.
// Facts, timeline moments, images of the day, saved quotes and glossary words over a calm time-of-day sky.
import { h, icon, md, shuffle } from '../util.js';
import { store } from '../store.js';
import { period } from '../fx.js';
import * as C from '../content.js';

const DESK_DEFAULTS = { speed: 25, facts: true, images: true, quotes: true, glossary: true, clock: true };
export const deskCfg = () => ({ ...DESK_DEFAULTS, ...(store.get().settings.desk || {}) });
const setDesk = (k, v) => store.update(s => { s.settings.desk = { ...DESK_DEFAULTS, ...(s.settings.desk || {}), [k]: v }; });
const reduced = () => store.get().settings.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;

// Calm sky colours per period (top, middle, bottom) and whether text should be light.
const SKY = {
  dawn: { c: ['#f6b39f', '#fbd6bb', '#bcaee6'], dark: false },
  day: { c: ['#a9cdf5', '#e4edfb', '#f8f3e8'], dark: false },
  dusk: { c: ['#3e2e78', '#b65f80', '#f4a76f'], dark: true },
  night: { c: ['#05071a', '#101433', '#221a44'], dark: true },
};

// ---------- Slides ----------
async function gather(cfg) {
  const lists = [];
  const st = store.get();
  if (cfg.facts) {
    const [sp, tl] = await Promise.all([C.sparks().catch(() => []), C.timeline().catch(() => [])]);
    lists.push(shuffle((sp || []).filter(x => x.fact).map(x => ({ kind: 'fact', label: 'Did you know', text: x.fact, field: x.field }))));
    lists.push(shuffle((tl || []).filter(x => x.title).map(x => ({ kind: 'moment', label: String(x.year ?? 'On this path'), title: x.title, text: x.text }))));
  }
  if (cfg.images) {
    const f = await C.feed().catch(() => null);
    const imgs = (f?.items || []).filter(x => /(image|picture) of the day/i.test(x.kind || '') && x.image)
      .map(x => ({ kind: 'image', label: x.source || x.kind, title: x.title, text: x.summary, image: x.image }));
    lists.push(shuffle(imgs));
  }
  if (cfg.quotes) {
    const qs = (st.journal || []).filter(j => j && j.type === 'quote' && j.text).map(j => ({ kind: 'quote', label: 'Saved quote', text: j.text, source: j.source }));
    lists.push(shuffle(qs));
  }
  if (cfg.glossary) {
    const g = st.glossary;
    const arr = Array.isArray(g) ? g : g && typeof g === 'object' ? Object.entries(g).map(([k, v]) => (typeof v === 'string' ? { word: k, def: v } : { word: k, ...v })) : [];
    lists.push(shuffle(arr.filter(x => x && !(x.del && !(x.at && x.at > x.del))).map(x => ({ word: x.word || x.term, def: x.def || x.definition || x.meaning })).filter(x => x.word && x.def)
      .map(x => ({ kind: 'word', label: 'From your glossary', title: x.word, text: x.def }))));
  }
  // Interleave the sources so the show keeps changing character.
  const out = [], live = lists.filter(l => l.length);
  for (let i = 0; live.some(l => i < l.length); i++) live.forEach(l => { if (i < l.length) out.push(l[i]); });
  return out;
}

const trim = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, s.lastIndexOf(' ', n) > n * .6 ? s.lastIndexOf(' ', n) : n) + '…' : s; };

function slideEl(s) {
  const kids = [h('div', { class: 'desk-label' }, icon({ fact: 'bulb', moment: 'hourglass', image: 'photo', quote: 'quote', word: 'vocabulary' }[s.kind] || 'point'), ' ', s.label)];
  if (s.kind === 'quote') {
    kids.push(h('blockquote', { class: 'desk-quote', html: md(trim(s.text, 420)) }));
    if (s.source) kids.push(h('div', { class: 'desk-source' }, '— ', s.source));
  } else {
    if (s.title) kids.push(h('h2', { class: 'desk-title' + (s.kind === 'word' ? ' desk-word' : '') }, s.title));
    if (s.text) kids.push(h('p', { class: 'desk-text' + (s.kind === 'fact' ? ' big' : ''), html: md(trim(s.text, s.kind === 'image' ? 260 : 420)) }));
  }
  const card = h('div', { class: 'desk-card' }, kids);
  return h('div', { class: 'desk-slide' + (s.kind === 'image' ? ' has-image' : '') },
    s.kind === 'image' ? h('div', { class: 'desk-img', style: { backgroundImage: `url("${String(s.image).replace(/["\\]/g, '')}")` } }) : null, card);
}

const loadImage = url => new Promise(res => { const i = new Image(); i.onload = () => res(true); i.onerror = () => res(false); i.src = url; setTimeout(() => res(false), 15000); });

// ---------- Sky ----------
function drawSky(cvs) {
  const W = innerWidth, H = innerHeight, dpr = Math.min(devicePixelRatio || 1, 1.5), p = period(), sky = SKY[p];
  cvs.width = W * dpr; cvs.height = H * dpr;
  const g = cvs.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const lg = g.createLinearGradient(0, 0, 0, H); lg.addColorStop(0, sky.c[0]); lg.addColorStop(.55, sky.c[1]); lg.addColorStop(1, sky.c[2]);
  g.fillStyle = lg; g.fillRect(0, 0, W, H);
  const gx = W * (p === 'dawn' ? .15 : p === 'dusk' ? .85 : .78), gy = H * (p === 'day' ? .08 : p === 'night' ? .12 : .32);
  const rg = g.createRadialGradient(gx, gy, 0, gx, gy, Math.max(W, H) * .5);
  rg.addColorStop(0, sky.dark ? 'rgba(45,212,191,.12)' : 'rgba(255,240,200,.5)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg; g.fillRect(0, 0, W, H);
  if (sky.dark) { // a few still stars
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    g.fillStyle = '#fff';
    for (let i = 0, n = Math.round(W * H / 14000); i < n; i++) { g.globalAlpha = .25 + rnd() * .5; g.beginPath(); g.arc(rnd() * W, rnd() * H * .75, rnd() * 1.2 + .2, 0, 6.283); g.fill(); }
    g.globalAlpha = 1;
  }
  return p;
}

// ---------- View ----------
export async function deskView(root) {
  const cfg = deskCfg();
  const ms = Math.min(30, Math.max(20, +cfg.speed || 25)) * 1000;
  const sky = h('canvas', { class: 'desk-sky', 'aria-hidden': 'true' });
  const stage = h('div', { class: 'desk-stage', 'aria-live': 'polite' });
  const time = h('div', { class: 'desk-time' }), date = h('div', { class: 'desk-date' });
  const clock = h('div', { class: 'desk-clock', hidden: !cfg.clock }, time, date);
  const hint = h('div', { class: 'desk-hint' }, 'Tap or press Esc to leave');
  const wrap = h('div', { class: 'desk' + (reduced() ? ' still' : ''), role: 'dialog', 'aria-label': 'Desk mode', tabindex: '-1' }, sky, stage, clock, hint);
  root.append(h('p', { class: 'muted center' }, 'Desk mode is on.'));
  document.body.append(wrap);
  document.body.classList.add('desk-on');
  wrap.focus({ preventScroll: true });
  setTimeout(() => hint.classList.add('gone'), 4000);

  let closed = false, timer = 0, tick = 0, lock = null, wasFull = false, curP = '';
  const paint = () => { curP = drawSky(sky); wrap.dataset.sky = curP; wrap.classList.toggle('dark', SKY[curP].dark); };
  paint();
  const updClock = () => {
    const d = new Date();
    time.textContent = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    date.textContent = d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
    if (period(d) !== curP) paint();
  };
  updClock(); tick = setInterval(updClock, 10000);
  const onResize = () => paint();
  addEventListener('resize', onResize);

  // Keep the screen awake while the show is on.
  const wake = async () => { try { if ('wakeLock' in navigator && !document.hidden && !closed) { lock = await navigator.wakeLock.request('screen'); } } catch { lock = null; } };
  const onVis = () => { if (!document.hidden && !lock) wake(); };
  wake();
  document.addEventListener('visibilitychange', onVis);
  // Full screen if the browser allows it (navigating here by a tap counts as a user gesture).
  try { const el = document.documentElement; if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen({ navigationUI: 'hide' }).then(() => { wasFull = true; }).catch(() => { }); } catch { }

  const leave = () => {
    if (closed) return;
    const back = window.navigation?.currentEntry ? navigation.currentEntry.index > 0 : history.length > 1;
    if (back) history.back(); else location.hash = '#/';
  };
  const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); leave(); } };
  const onFs = () => { if (wasFull && !document.fullscreenElement) leave(); }; // Esc in full screen only reaches us as a fullscreen change
  addEventListener('keydown', onKey);
  document.addEventListener('fullscreenchange', onFs);
  wrap.addEventListener('click', leave);

  // Slides
  const slides = await gather(cfg);
  if (closed) return cleanup;
  if (!slides.length) slides.push({ kind: 'fact', label: 'Desk mode', text: 'Nothing to show yet. Turn on more sources in Settings, or save a few quotes and words.' });
  let i = 0, shown = null;
  async function next() {
    if (closed) return;
    let s = null;
    for (let tries = 0; tries < slides.length && !s; tries++) {
      const c = slides[i++ % slides.length];
      if (c.dead) continue;
      if (c.kind === 'image' && !(await loadImage(c.image))) { c.dead = true; continue; } // skip images that fail, for the rest of the show
      s = c;
    }
    if (closed) return;
    s ||= { kind: 'fact', label: 'Desk mode', text: 'Nothing is loading right now. Check your connection.' };
    const el = slideEl(s);
    stage.append(el);
    void el.offsetWidth; // commit the hidden state first so the fade runs
    el.classList.add('on');
    const old = shown; shown = el;
    if (old) { old.classList.remove('on'); setTimeout(() => old.remove(), reduced() ? 50 : 2600); }
    timer = setTimeout(next, ms);
  }
  next();

  function cleanup() {
    closed = true;
    clearTimeout(timer); clearInterval(tick);
    removeEventListener('resize', onResize); removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVis);
    document.removeEventListener('fullscreenchange', onFs);
    try { lock?.release(); } catch { } lock = null;
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => { });
    wrap.remove(); document.body.classList.remove('desk-on');
  }
  return cleanup;
}

// ---------- Settings block ----------
export function deskSettings() {
  const cfg = deskCfg();
  const row = (label, hint, ctl) => h('label', { class: 'set-row' }, h('div', {}, h('div', {}, label), hint ? h('div', { class: 'muted small' }, hint) : null), ctl);
  const check = (k, label, hint) => row(label, hint, h('input', { type: 'checkbox', role: 'switch', checked: cfg[k] !== false, onchange: e => setDesk(k, e.target.checked) }));
  const speed = h('select', { 'aria-label': 'Slide speed', onchange: e => setDesk('speed', +e.target.value) },
    [20, 25, 30].map(n => h('option', { value: n, selected: +cfg.speed === n }, `${n} seconds`)));
  return h('section', { class: 'card stack settings' },
    h('h2', {}, 'Desk mode'),
    h('p', { class: 'muted small' }, 'A quiet full-screen slideshow for a laptop or spare tablet: facts, images of the day, your saved quotes and glossary words over the time-of-day sky. The screen stays on while it runs. Tap or press Esc to leave.'),
    row('Slide speed', 'How long each slide stays.', speed),
    check('facts', 'Facts and timeline moments'),
    check('images', 'Images of the day'),
    check('quotes', 'Saved quotes'),
    check('glossary', 'Glossary words'),
    check('clock', 'Show the clock and date'),
    h('div', { class: 'row' }, h('a', { class: 'btn primary', href: '#/desk' }, icon('device-desktop'), 'Start desk mode')));
}
