// Looks: whole-app visual styles. Sky is the default living background; the others are calm, designed alternatives.
import { h, icon } from './util.js';
import { applyTheme } from './theme.js';
import { startSky } from './fx.js';

export const LOOKS = [
  { id: 'sky', name: 'Sky', note: 'Time-of-day sky, stars and fireflies', sw: ['#0b1b2e', '#2dd4bf'] },
  { id: 'mono', name: 'Mono', note: 'Black and white, minimal, slow drifting light', sw: ['#000', '#fff'] },
  { id: 'paper', name: 'Paper', note: 'Warm paper for long reading', sw: ['#f3eee2', '#0f5f58'] },
  { id: 'ember', name: 'Ember', note: 'Warm dark with rising embers', sw: ['#140d0a', '#fb923c'] },
  { id: 'ocean', name: 'Deep sea', note: 'Deep blue with slow waves of light', sw: ['#04121f', '#38bdf8'] },
];
export const getLook = () => { try { const v = localStorage.getItem('pp.look'); return LOOKS.some(l => l.id === v) ? v : 'sky'; } catch { return 'sky'; } };
export function setLook(id) {
  try { localStorage.setItem('pp.look', id); } catch { }
  applyTheme();
  if (id === 'sky') startSky();
  document.dispatchEvent(new CustomEvent('looks:changed'));
}

export function lookPicker() {
  const wrap = h('div', { class: 'look-grid', role: 'radiogroup', 'aria-label': 'Look' });
  const draw = () => {
    const cur = getLook();
    wrap.replaceChildren(...LOOKS.map(l => h('button', { class: 'look-opt' + (l.id === cur ? ' on' : ''), role: 'radio', 'aria-checked': String(l.id === cur), onclick: () => { setLook(l.id); draw(); } },
      h('span', { class: 'look-sw', style: { background: `linear-gradient(135deg, ${l.sw[0]} 55%, ${l.sw[1]} 55%)` } }),
      h('span', { class: 'look-name' }, l.name), h('span', { class: 'look-note' }, l.note))));
  };
  draw();
  document.addEventListener('looks:changed', draw);
  return wrap;
}

export function initLooks() {
  const btn = document.getElementById('look-top');
  if (!btn) return;
  let pop = null;
  const close = () => { pop?.remove(); pop = null; document.removeEventListener('click', away, true); document.removeEventListener('keydown', esc); };
  const away = e => { if (pop && !pop.contains(e.target) && !btn.contains(e.target)) close(); };
  const esc = e => { if (e.key === 'Escape') close(); };
  btn.addEventListener('click', () => {
    if (pop) return close();
    pop = h('div', { class: 'look-pop', role: 'dialog', 'aria-label': 'Choose a look' }, h('div', { class: 'look-pop-title' }, icon('palette'), 'Look'), lookPicker());
    document.body.append(pop);
    setTimeout(() => { document.addEventListener('click', away, true); document.addEventListener('keydown', esc); }, 0);
  });
}
