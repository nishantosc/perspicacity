// Hidden, never gone: when a page steps the side dock or the top bar aside to give the text room (Reels, the Bits
// reader, a Gemini pane beside a paper or a case), a thin strip on the screen's edge brings it back while the
// pointer is there. Left edge: the dock. Top edge (Bits reader): the Perspicacity bar. Laptops with a mouse only.
import { h } from './util.js';

export function initEdgeDock() {
  if (document.querySelector('.edge-hot')) return;
  const body = document.body;
  const dock = document.querySelector('.tabbar'), bar = document.querySelector('.topbar');
  const timers = {};
  const show = cls => { clearTimeout(timers[cls]); body.classList.add(cls); };
  const hide = (cls, ms = 380) => { clearTimeout(timers[cls]); timers[cls] = setTimeout(() => body.classList.remove(cls), ms); };
  const wire = (strip, target, cls) => {
    strip.addEventListener('pointerenter', () => show(cls));
    strip.addEventListener('pointerleave', () => hide(cls, 600));
    strip.addEventListener('click', () => body.classList.contains(cls) ? hide(cls, 0) : show(cls));
    if (!target) return;
    target.addEventListener('pointerenter', () => { if (body.classList.contains(cls)) show(cls); });
    target.addEventListener('pointerleave', () => hide(cls));
    target.addEventListener('focusin', () => show(cls));
    target.addEventListener('focusout', () => hide(cls));
    target.addEventListener('click', e => { if (e.target.closest('a')) hide(cls, 0); });
  };
  const left = h('div', { class: 'edge-hot edge-left', title: 'Sections', 'aria-hidden': 'true' }, h('i'));
  const top = h('div', { class: 'edge-hot edge-top', title: 'Menu bar', 'aria-hidden': 'true' }, h('i'));
  body.append(left, top);
  wire(left, dock, 'peek-dock');
  wire(top, bar, 'peek-top');
  addEventListener('hashchange', () => { body.classList.remove('peek-dock', 'peek-top'); });
}
