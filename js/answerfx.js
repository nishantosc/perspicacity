// Answer feedback: one shared piece that makes every quiz in the app (Today, sparks, Bits, cases, Play, Reels)
// feel the same. When you pick an option and it turns right or wrong, the right one pulses and draws a check,
// the XP you earned floats up from it (fx.js xpPop), and a wrong pick shakes while the right answer lights up.
// It only reacts to answers you just made, never to answers shown again when a page reloads.
// Sounds and haptics stay where each quiz already plays them.
import { xpFrom } from './fx.js';

const RIGHT = ['right', 'rl-ok'], WRONG = ['wrong', 'rl-no'];
const OPT = 'button, label, [role=button], .opt, .rl-opt';
let picked = null, pickedAt = 0;

const reduced = () => document.documentElement.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;

function check() {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'afx-check'); svg.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', 'M5 12.5l4.2 4.2L19 7'); svg.append(p);
  return svg;
}
function burst(el) {
  const r = el.getBoundingClientRect(), x = r.right - 26, y = r.top + r.height / 2;
  for (let i = 0; i < 8; i++) {
    const d = document.createElement('i'), a = (i / 8) * Math.PI * 2;
    d.className = 'afx-dot'; d.style.left = `${x}px`; d.style.top = `${y}px`;
    d.style.setProperty('--dx', `${Math.cos(a) * 26}px`); d.style.setProperty('--dy', `${Math.sin(a) * 26}px`);
    document.body.append(d); setTimeout(() => d.remove(), 650);
  }
}
const replay = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), 900); };

function onClass(el) {
  if (!picked || performance.now() - pickedAt > 1500) return;
  const box = picked.parentElement;
  if (!box || !box.contains(el) && el !== picked) return;
  if (el.dataset.afx) return;
  const isRight = RIGHT.some(c => el.classList.contains(c)), isWrong = WRONG.some(c => el.classList.contains(c));
  if (!isRight && !isWrong) return;
  el.dataset.afx = '1';
  if (reduced()) return;
  if (isRight) {
    if (!el.querySelector('.afx-check')) el.append(check());
    if (el === picked) {
      replay(el, 'afx-win'); burst(el);
    } else replay(el, 'afx-reveal');
  } else replay(el, 'afx-miss');
}

export function initAnswerFx() {
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest?.(OPT);
    if (!b || b.disabled) return;
    picked = b; pickedAt = performance.now(); xpFrom(b);
  }, true);
  document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest?.(OPT)) { picked = e.target.closest(OPT); pickedAt = performance.now(); xpFrom(picked); } }, true);
  new MutationObserver(ms => {
    if (!picked || performance.now() - pickedAt > 1500) return;
    for (const m of ms) if (m.target.nodeType === 1) onClass(m.target);
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
}
