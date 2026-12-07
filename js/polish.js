// Polish: small pieces of feel shared by several pages.
// - readingProgress: a thin line along the top of long reads, with the minutes left.
// - pullQuote: lifts a quoted line from a story into a large pull quote.
// - title hand-off: tapping a card's title carries it into the page it opens (View Transitions).
// - the XP ring around the logo and the streak flame in the top bar.
import { h, icon } from './util.js';
import { store } from './store.js';

const still = () => store.get().settings.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Reading progress ----------
// The line follows how far down `root` you are; the pill says roughly how many minutes are left at 230 words a minute.
export function readingProgress(root) {
  const fill = h('i'), left = h('span', { class: 'rp-left' });
  const bar = h('div', { class: 'read-progress', 'aria-hidden': 'true' }, fill, left);
  document.body.append(bar);
  let words = 0, raf = 0;
  const count = () => { words = (root.innerText || '').trim().split(/\s+/).length; };
  const draw = () => {
    raf = 0;
    if (!root.isConnected) return;
    const r = root.getBoundingClientRect(), total = Math.max(1, r.height - innerHeight * 0.6);
    const f = Math.max(0, Math.min(1, -r.top / total));
    fill.style.transform = `scaleX(${f})`;
    const mins = Math.ceil(words * (1 - f) / 230);
    left.textContent = f > 0.97 ? 'Done' : mins <= 1 ? 'Under a minute left' : `${mins} min left`;
    bar.classList.toggle('on', -r.top > 160);
  };
  const onScroll = () => { if (!raf) raf = requestAnimationFrame(draw); };
  setTimeout(() => { count(); draw(); }, 300);
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  return () => { removeEventListener('scroll', onScroll); removeEventListener('resize', onScroll); cancelAnimationFrame(raf); bar.remove(); };
}

// ---------- Pull quote ----------
// Finds the first quoted phrase of a good length in the paragraphs and repeats it as a pull quote after its paragraph.
export function pullQuote(paraEls) {
  for (const p of paraEls) {
    const m = (p.textContent || '').match(/["“]([^"”]{28,140})["”]/);
    if (m) { p.after(h('blockquote', { class: 'pull-quote', 'aria-hidden': 'true' }, m[1].replace(/[.,;]$/, ''))); return; }
  }
}

// ---------- Title hand-off between a card and its page ----------
// When a card link is tapped, its title is named for the View Transition; the new page's h1 takes the same name,
// so the title grows into place instead of the page simply fading. Names are cleared once the change is done.
let handing = false;
export function initTitleHandoff() {
  document.addEventListener('click', e => {
    const a = e.target.closest('a.card[href^="#/"], a.tile[href^="#/"]');
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || still() || !document.startViewTransition) return;
    const t = a.querySelector('h3'); if (!t) return;
    document.querySelectorAll('[style*="view-transition-name: vt-title"]').forEach(x => { x.style.viewTransitionName = ''; });
    t.style.viewTransitionName = 'vt-title'; handing = true;
    setTimeout(() => { handing = false; t.style.viewTransitionName = ''; }, 900);
  }, true);
}
// Called by the router while it swaps in the new page.
export function titleHandoffIn(root) {
  if (!handing) return;
  handing = false;
  const t = root.querySelector('h1'); if (!t) return;
  t.style.viewTransitionName = 'vt-title';
  setTimeout(() => { t.style.viewTransitionName = ''; }, 900);
}

// ---------- XP ring and streak flame in the top bar ----------
// The logo sits inside a ring that fills with XP towards the next level; a flame beside it grows with the streak.
// Both give a little bounce when they go up.
export function initHeaderProgress() {
  const brand = document.querySelector('.topbar .brand'), img = brand?.querySelector('img');
  if (!brand || !img) return;
  const R = 16, L = 2 * Math.PI * R;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 36 36'); svg.setAttribute('class', 'xp-ring'); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<circle cx="18" cy="18" r="${R}" class="xp-ring-bg"/><circle cx="18" cy="18" r="${R}" class="xp-ring-fg" stroke-dasharray="${L}" stroke-dashoffset="${L}"/>`;
  const wrap = h('span', { class: 'brand-mark' });
  img.replaceWith(wrap); wrap.append(svg, img);
  [...brand.childNodes].forEach(n => { if (n.nodeType === 3 && n.textContent.trim()) n.replaceWith(h('span', { class: 'brand-name' }, n.textContent.trim())); });
  const lvl = h('span', { class: 'brand-lvl' });
  wrap.append(lvl);
  const flame = h('span', { class: 'brand-flame', hidden: true }, icon('flame'), h('b'));
  brand.after(flame);
  let last = null;
  const draw = () => {
    const lv = store.level(), streak = store.streak(), f = lv.into / lv.need;
    svg.querySelector('.xp-ring-fg').setAttribute('stroke-dashoffset', String(L * (1 - f)));
    lvl.textContent = String(lv.lvl);
    brand.title = `Level ${lv.lvl} · ${lv.into} / ${lv.need} XP to the next level`;
    flame.hidden = streak < 1;
    flame.lastChild.textContent = String(streak);
    flame.title = `${streak}-day streak`;
    flame.style.setProperty('--heat', String(Math.min(1, streak / 30)));
    if (last && !still()) {
      if (lv.xp > last.xp) { wrap.classList.remove('bump'); void wrap.offsetWidth; wrap.classList.add('bump'); }
      if (streak > last.streak) { flame.classList.remove('bump'); void flame.offsetWidth; flame.classList.add('bump'); }
    }
    last = { xp: lv.xp, streak };
  };
  draw();
  store.onChange(draw);
}
