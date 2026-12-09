// Timeline drop (#/timeline-drop): put five moments from data/timeline.json in order, earliest first.
// Drag with mouse or touch, or use the keyboard (Space to pick up, arrows to move) or the up and down buttons.
// The daily set is seeded by the date, so it is the same on every device. Practice rounds are random.
// Scoring is by how far each event lands from its true place, so near misses still score.
// State: store.tdrop[date] = { score, done, order } where order lists the daily events (sorted index) as you placed them.
import { h, icon, toast, todayKey } from '../util.js';
import { store } from '../store.js';
import * as C from '../content.js';
import { sfx, buzz, confetti } from '../fx.js';
import { howToPlay } from '../terms.js';

function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hashStr = s => { let x = 2166136261; for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 16777619); return x >>> 0; };
const sshuffle = (arr, r) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const EPOCH = '2026-01-01';
const dayNo = d => Math.round((Date.parse(d + 'T00:00:00Z') - Date.parse(EPOCH + 'T00:00:00Z')) / 86400000) + 1;
const N = 5, XP = 10, PTS = [20, 12, 6, 2, 0];
const reduced = () => store.get().settings.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
const TD = () => store.get().tdrop || {};

// ---------- Picking ----------
// Five events with different years, at least two years apart, shown in an order that is not already right.
export function pickSet(events, r) {
  const out = [];
  for (const e of sshuffle(events.filter(e => Number.isFinite(e?.year) && e.title), r)) {
    if (out.every(x => Math.abs(x.year - e.year) >= 2)) out.push(e);
    if (out.length === N) break;
  }
  const sorted = [...out].sort((a, b) => a.year - b.year);
  let shown = sshuffle(sorted, r), tries = 0;
  while (tries++ < 20 && shown.filter((e, i) => e === sorted[i]).length > 1) shown = sshuffle(sorted, r);
  return { sorted, shown };
}
export const dailySet = (events, date = todayKey()) => pickSet(events, rng(hashStr('tdrop:' + date)));

export function scoreOrder(order, sorted) {
  const offs = order.map((e, i) => Math.abs(sorted.indexOf(e) - i));
  return { offs, score: offs.reduce((s, o) => s + PTS[Math.min(o, PTS.length - 1)], 0) };
}
const verdict = s => s === 100 ? 'Perfect order' : s >= 80 ? 'Sharp' : s >= 56 ? 'Close' : s >= 30 ? 'Getting there' : 'Time is tricky';
const offLabel = o => o === 0 ? 'Spot on' : o === 1 ? 'One off' : `${o} off`;
const offClass = o => o === 0 ? 'td-ok' : o === 1 ? 'td-near' : 'td-miss';
// Hide years inside the description until the reveal.
const mask = t => String(t || '').replace(/\b(1[0-9]\d\d|20\d\d)(s?)\b/g, (m, y, s) => s ? 'that decade' : 'that year');
const SQ = o => o === 0 ? '🟩' : o === 1 ? '🟨' : '🟥';

// ---------- Status ----------
export function timelineDropStatus() {
  const cur = TD()[todayKey()];
  const done = !!cur?.done;
  return { done, score: cur?.score ?? null, label: done ? `${cur.score} of 100 today` : 'Five events, one minute' };
}

// ---------- One round ----------
// Returns { el } and calls onFinish({ score, order, offs }) once the reveal is done.
function round({ set, compact = false, initialOrder = null, revealed = false, onFinish }) {
  const { sorted } = set;
  let order = initialOrder ? [...initialOrder] : [...set.shown];
  let locked = revealed, grabbed = null, alive = true;
  const list = h('ol', { class: 'td-list', 'aria-label': 'Events, earliest at the top' });
  const items = new Map();
  const mk = e => {
    const up = h('button', { class: 'td-mv', type: 'button', 'aria-label': `Move ${e.title} earlier`, onclick: ev => { ev.stopPropagation(); move(e, -1); } }, icon('chevron-up'));
    const dn = h('button', { class: 'td-mv', type: 'button', 'aria-label': `Move ${e.title} later`, onclick: ev => { ev.stopPropagation(); move(e, 1); } }, icon('chevron-down'));
    const year = h('span', { class: 'td-year', 'aria-hidden': 'true' });
    const badge = h('span', { class: 'td-badge' });
    const li = h('li', { class: 'td-item', tabindex: '0' },
      h('span', { class: 'td-grip', 'aria-hidden': 'true' }, icon('grip-vertical')),
      h('div', { class: 'td-body' }, h('strong', { class: 'td-title' }, e.title), compact ? null : h('span', { class: 'td-text' }, mask(e.text)), badge),
      year, h('span', { class: 'td-btns' }, up, dn));
    li._e = e; li._text = li.querySelector('.td-text'); li._year = year; li._badge = badge; li._up = up; li._dn = dn;
    items.set(e, li);
    return li;
  };
  sorted.forEach(mk);
  const label = () => order.forEach((e, i) => {
    const li = items.get(e);
    li.setAttribute('aria-label', `${e.title}. Position ${i + 1} of ${N}.${grabbed === e ? ' Picked up: use the arrow keys to move, Space to drop.' : locked ? '' : ' Space to pick up.'}`);
    li._up.disabled = locked || i === 0; li._dn.disabled = locked || i === N - 1;
  });
  const flip = (fn, ms = 220) => {
    const before = new Map([...items].map(([e, li]) => [e, li.getBoundingClientRect().top]));
    fn();
    if (reduced()) return;
    items.forEach((li, e) => {
      if (li.classList.contains('td-dragging')) return;
      const d = before.get(e) - li.getBoundingClientRect().top;
      if (!d) return;
      li.style.transition = 'none'; li.style.transform = `translateY(${d}px)`;
      requestAnimationFrame(() => { li.style.transition = `transform ${ms}ms cubic-bezier(.2,.8,.2,1)`; li.style.transform = ''; });
    });
  };
  const place = () => { list.append(...order.map(e => items.get(e))); label(); };
  const move = (e, dir) => {
    if (locked) return;
    const i = order.indexOf(e), j = i + dir;
    if (j < 0 || j >= N) return;
    flip(() => { [order[i], order[j]] = [order[j], order[i]]; place(); });
    sfx.tap(); buzz(5);
    items.get(e).focus({ preventScroll: true });
    say(`${e.title}, now ${j + 1} of ${N}.`);
  };
  const live = h('div', { class: 'td-live', 'aria-live': 'polite' });
  const say = t => { live.textContent = t; };

  // Keyboard
  list.addEventListener('keydown', ev => {
    const li = ev.target.closest?.('.td-item'); if (!li || locked || ev.target !== li) return;
    const e = li._e, i = order.indexOf(e);
    if (ev.key === ' ' || ev.key === 'Enter') {
      ev.preventDefault(); ev.stopPropagation();
      grabbed = grabbed === e ? null : e;
      items.forEach((x, k) => x.classList.toggle('td-grabbed', k === grabbed));
      label(); say(grabbed ? `Picked up ${e.title}. Use up and down arrows, then Space to drop.` : `Dropped ${e.title} at ${i + 1} of ${N}.`);
    } else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      ev.preventDefault(); ev.stopPropagation();
      const dir = ev.key === 'ArrowUp' ? -1 : 1;
      if (grabbed === e || ev.altKey) move(e, dir);
      else items.get(order[Math.max(0, Math.min(N - 1, i + dir))]).focus();
    } else if (ev.key === 'Escape' && grabbed) {
      ev.preventDefault(); ev.stopPropagation(); grabbed = null; items.forEach(x => x.classList.remove('td-grabbed')); label();
    }
  });

  // Pointer drag (mouse, pen and touch). Stopping propagation keeps Reels from treating it as a swipe.
  let drag = null;
  list.addEventListener('pointerdown', ev => {
    const li = ev.target.closest?.('.td-item');
    if (!li || locked || ev.target.closest('button') || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    ev.stopPropagation();
    drag = { li, id: ev.pointerId, y0: ev.clientY, top0: li.offsetTop, on: false };
    try { li.setPointerCapture(ev.pointerId); } catch { }
  });
  list.addEventListener('pointermove', ev => {
    if (!drag || ev.pointerId !== drag.id) return;
    ev.stopPropagation();
    const dy = ev.clientY - drag.y0;
    if (!drag.on) { if (Math.abs(dy) < 5) return; drag.on = true; drag.li.classList.add('td-dragging'); sfx.tap(); }
    ev.preventDefault();
    const li = drag.li, maxTop = list.scrollHeight - li.offsetHeight;
    const want = Math.max(0, Math.min(maxTop, drag.top0 + dy));
    const mid = want + li.offsetHeight / 2;
    // A fast flick can pass several rows in one move, so keep swapping until the row sits in the right slot.
    let moved = false;
    flip(() => {
      for (let guard = 0; guard < N; guard++) {
        const prev = li.previousElementSibling, next = li.nextElementSibling, i = order.indexOf(li._e);
        if (prev && mid <= prev.offsetTop + prev.offsetHeight / 2) { [order[i - 1], order[i]] = [order[i], order[i - 1]]; list.insertBefore(prev, li.nextSibling); moved = true; } // move the neighbour, never the captured row
        else if (next && mid >= next.offsetTop + next.offsetHeight / 2) { [order[i + 1], order[i]] = [order[i], order[i + 1]]; list.insertBefore(next, li); moved = true; }
        else break;
      }
    }, 160);
    if (moved) buzz(4);
    li.style.transition = 'none';
    li.style.transform = `translateY(${want - li.offsetTop}px)`;
  });
  const endDrag = ev => {
    if (!drag || ev.pointerId !== drag.id) return;
    ev.stopPropagation();
    const li = drag.li, was = drag.on; drag = null;
    if (!was) return;
    li.classList.remove('td-dragging');
    li.style.transition = reduced() ? 'none' : 'transform .18s ease-out'; li.style.transform = '';
    label(); say(`${li._e.title}, now ${order.indexOf(li._e) + 1} of ${N}.`);
  };
  list.addEventListener('pointerup', endDrag);
  list.addEventListener('pointercancel', endDrag);
  list.addEventListener('lostpointercapture', endDrag);

  // Lock in and reveal
  const scoreEl = h('div', { class: 'td-score', hidden: true });
  const lockB = h('button', { class: 'btn primary td-lock', type: 'button', onclick: () => lock() }, icon('lock'), 'Lock in');
  const lock = async () => {
    if (locked) return;
    locked = true; grabbed = null; lockB.disabled = true; lockB.hidden = true;
    items.forEach(li => { li.classList.remove('td-grabbed'); li.classList.add('td-locked'); });
    label();
    const placed = [...order], res = scoreOrder(placed, sorted);
    await reveal(res, true);
    if (alive) onFinish?.({ score: res.score, order: placed, offs: res.offs });
  };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  // Tween with requestAnimationFrame, but always finish on a timer too (rAF pauses in hidden tabs).
  const tween = (ms, fn) => new Promise(res => {
    const t0 = performance.now(); let done = false;
    const end = () => { if (done) return; done = true; fn(1); res(); };
    const step = t => { if (done) return; const k = Math.min(1, (t - t0) / ms); fn(k); if (k < 1 && alive) requestAnimationFrame(step); else end(); };
    requestAnimationFrame(step); setTimeout(end, ms + 80);
  });
  const countUp = (el, to, ms) => {
    if (reduced()) { el.textContent = to; return Promise.resolve(); }
    const from = to - 25;
    return tween(ms, k => { el.textContent = Math.round(from + (to - from) * (1 - (1 - k) ** 3)); });
  };
  const reveal = async (res, animate) => {
    const slow = animate && !reduced();
    list.classList.add('td-revealing');
    for (let i = 0; i < N; i++) {
      const e = order[i], li = items.get(e), o = res.offs[i];
      li.classList.add('td-shown');
      if (li._text) li._text.textContent = e.text || '';
      if (slow) { await countUp(li._year, e.year, 420); if (!alive) return; }
      else li._year.textContent = e.year;
      li.classList.add(offClass(o)); li._badge.textContent = offLabel(o);
      if (slow) { o === 0 ? sfx.right() : o === 1 ? sfx.tap() : sfx.wrong(); buzz(o === 0 ? 12 : 6); await wait(160); }
    }
    if (slow) await wait(350);
    if (!alive) return;
    flip(() => { order = [...sorted]; place(); }, slow ? 650 : 0);
    // after sorting, keep the colour of how far each one was
    if (slow) await wait(650);
    scoreEl.hidden = false;
    const v = h('strong', { class: 'td-points' }, '0');
    scoreEl.replaceChildren(v, h('span', { class: 'td-of' }, ' / 100'), h('span', { class: 'td-verdict' }, verdict(res.score)));
    if (slow) await tween(600, k => { v.textContent = Math.round(res.score * k); });
    else v.textContent = res.score;
    if (animate && res.score === 100) { confetti(120); sfx.level(); }
    else if (animate && res.score >= 80) sfx.done();
  };

  const el = h('div', { class: 'td-round' + (compact ? ' td-compact' : '') },
    h('div', { class: 'td-axis' }, h('span', {}, icon('arrow-up'), ' Earliest'), h('span', { class: 'muted' }, compact ? 'Drag or use the arrows' : 'Drag, or use the arrow buttons')),
    list, h('div', { class: 'td-axis td-axis-end' }, h('span', {}, icon('arrow-down'), ' Latest')),
    scoreEl, h('div', { class: 'td-actions' }, revealed ? null : lockB), live);
  place();
  if (revealed) {
    locked = true; lockB.hidden = true;
    items.forEach(li => li.classList.add('td-locked'));
    reveal(scoreOrder(order, sorted), false);
  }
  return { el, stop: () => { alive = false; }, actions: el.querySelector('.td-actions') };
}

function shareText(date, score, offs) {
  return `Perspicacity Timeline drop #${dayNo(date)}\n${offs.map(SQ).join('')} ${score}/100`;
}
const saveDaily = (date, score, order, sorted) => {
  let gained = 0;
  store.update(s => {
    const t = (s.tdrop ||= {});
    if (t[date]?.done) return;
    t[date] = { score, done: true, order: order.map(e => sorted.indexOf(e)) };
    s.xp += XP; gained = XP;
  });
  return gained;
};

// ---------- Full view ----------
export async function timelineDropView(root) {
  root.classList.add('td-view');
  root.append(h('a', { class: 'back', href: '#/play' }, icon('arrow-left'), 'Play'), h('h1', {}, 'Timeline drop'),
    h('p', { class: 'muted' }, 'Put five moments in order, earliest at the top. Near misses still score. A new set every day, and practice rounds whenever you like.'), howToPlay('timeline-drop'));
  const stage = h('div', { class: 'card td-root td-stage' }, h('p', { class: 'muted' }, 'Loading the timeline…'));
  root.append(stage);
  let events = [];
  try { events = await C.timeline(); } catch { }
  if (events.length < 10) { stage.replaceChildren(h('p', {}, 'The timeline could not be loaded. Check your connection and try again.')); return; }
  let cur = null;
  const date = todayKey(), set = dailySet(events, date);

  const head = (txt, ic) => h('div', { class: 'td-head' }, h('span', { class: 'chip' }, icon(ic), txt));
  const practiceB = () => h('button', { class: 'btn', type: 'button', onclick: practice }, icon('refresh'), 'Practice round');

  function daily() {
    cur?.stop();
    const saved = TD()[date];
    const doneOrder = saved?.done && Array.isArray(saved.order) && saved.order.length === N ? saved.order.map(i => set.sorted[i]).filter(Boolean) : null;
    cur = round({ set, initialOrder: doneOrder?.length === N ? doneOrder : null, revealed: !!doneOrder && doneOrder.length === N,
      onFinish: ({ score, order, offs }) => { const xp = saveDaily(date, score, order, set.sorted); after(score, offs, xp); } });
    stage.replaceChildren(head(`Daily #${dayNo(date)}`, 'calendar-star'), cur.el);
    if (doneOrder?.length === N) after(saved.score, scoreOrder(doneOrder, set.sorted).offs, 0);
  }
  function after(score, offs, xp) {
    const text = shareText(date, score, offs);
    cur.actions.replaceChildren(
      xp ? h('span', { class: 'muted small' }, `+${xp} XP · a new set tomorrow`) : h('span', { class: 'muted small' }, 'Done for today. A new set tomorrow.'),
      h('button', { class: 'btn primary', type: 'button', onclick: async () => { try { if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast('Copied your result'); } } catch { } } }, icon('share'), 'Share'),
      practiceB());
  }
  function practice() {
    cur?.stop();
    const s = pickSet(events, rng(Math.floor(Math.random() * 1e9)));
    cur = round({ set: s, onFinish: () => {
      cur.actions.replaceChildren(h('button', { class: 'btn primary', type: 'button', onclick: practice }, icon('refresh'), 'Another round'),
        h('button', { class: 'btn', type: 'button', onclick: daily }, icon('calendar-star'), 'Today’s set'));
    } });
    stage.replaceChildren(head('Practice', 'barbell'), cur.el);
    stage.scrollIntoView?.({ block: 'nearest' });
  }
  daily();
  return () => cur?.stop();
}

// ---------- Compact card (for Reels, Today or Play) ----------
// Plays today's set if it is not done yet, otherwise a random practice round. onDone({ score, daily }).
export function timelineDropCard(onDone) {
  const el = h('div', { class: 'td-root td-card' },
    h('div', { class: 'td-card-head' }, h('span', { class: 'td-kind' }, icon('timeline-event'), ' Timeline drop'), h('h2', {}, 'Earliest at the top')),
    h('p', { class: 'muted' }, 'Loading…'));
  let cur = null;
  C.timeline().then(events => {
    if (!el.isConnected && !el.parentNode) { /* not mounted yet; build anyway */ }
    if (!events || events.length < 10) { el.lastChild.textContent = 'The timeline is not available offline yet.'; return; }
    const date = todayKey(), isDaily = !TD()[date]?.done;
    const set = isDaily ? dailySet(events, date) : pickSet(events, rng(Math.floor(Math.random() * 1e9)));
    cur = round({ set, compact: true, onFinish: ({ score, order, offs }) => {
      const xp = isDaily ? saveDaily(date, score, order, set.sorted) : 0;
      cur.actions.replaceChildren(h('span', { class: 'muted small' }, isDaily ? `Today’s set${xp ? ` · +${xp} XP` : ''}` : 'Practice round'));
      onDone?.({ score, daily: isDaily, offs });
    } });
    el.lastChild.replaceWith(cur.el);
    el.querySelector('.td-card-head .td-kind').append(isDaily ? ` · daily #${dayNo(date)}` : ' · practice');
  }).catch(() => { el.lastChild.textContent = 'The timeline could not be loaded.'; });
  el.stop = () => cur?.stop();
  return el;
}
