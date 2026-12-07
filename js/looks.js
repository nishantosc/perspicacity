// Looks: whole-app visual styles. Sky is the default living background; the others are calm, designed alternatives.
import { h, icon, toast } from './util.js';
import { applyTheme } from './theme.js';
import { startSky, sfx } from './fx.js';

export const LOOKS = [
  { id: 'sky', name: 'Sky', note: 'A living sky over a faint star chart' },
  { id: 'obsidian', name: 'Obsidian', note: 'Black lacquer, gold guilloché, slow sheen' },
  { id: 'blueprint', name: 'Blueprint', note: 'Drafting grid, compass and construction lines' },
  { id: 'neon', name: 'Neon grid', note: 'Synthwave sun over a moving grid floor' },
  { id: 'nebula', name: 'Nebula', note: 'Violet star dust and a turning galaxy' },
  { id: 'aurora', name: 'Aurora', note: 'Northern lights over a starfield' },
  { id: 'ocean', name: 'Deep sea', note: 'Sonar rings, caustics and bubbles' },
  { id: 'ember', name: 'Ember', note: 'A honeycomb forge with rising sparks' },
  { id: 'forest', name: 'Forest', note: 'Topographic map and fireflies' },
  { id: 'terminal', name: 'Terminal', note: 'Phosphor dot grid and scanlines' },
  { id: 'mono', name: 'Mono', note: 'Dot matrix and a drifting spotlight' },
  { id: 'studio', name: 'Studio', note: 'Bright, frosted pastel light' },
  { id: 'paper', name: 'Paper', note: 'A dotted journal page for long reading' },
  { id: 'dune', name: 'Dune', note: 'Wind ripples in sand under a low sun' },
];
export const getLook = () => { try { const v = localStorage.getItem('pp.look'); return LOOKS.some(l => l.id === v) ? v : 'sky'; } catch { return 'sky'; } };
export function setLook(id) {
  try { localStorage.setItem('pp.look', id); } catch { }
  applyTheme();
  if (id === 'sky') startSky();
  document.dispatchEvent(new CustomEvent('looks:changed'));
  try { sfx.done(); } catch { }
}

export function lookPicker() {
  const wrap = h('div', { class: 'look-grid', role: 'radiogroup', 'aria-label': 'Look' });
  const draw = () => {
    const cur = getLook();
    wrap.replaceChildren(...LOOKS.map(l => h('button', { class: 'look-opt' + (l.id === cur ? ' on' : ''), role: 'radio', 'aria-checked': String(l.id === cur), onclick: () => { setLook(l.id); draw(); } },
      h('span', { class: 'look-sw', 'data-sw': l.id, 'aria-hidden': 'true' }, h('span', { class: 'look-aa' }, 'Aa')),
      h('span', { class: 'look-name' }, l.name), h('span', { class: 'look-note' }, l.note))));
  };
  draw();
  document.addEventListener('looks:changed', draw);
  const shuffleBtn = h('button', { class: 'btn small look-shuffle', onclick: () => { const others = LOOKS.filter(l => l.id !== getLook()); const l = others[Math.floor(Math.random() * others.length)]; setLook(l.id); toast(l.name + ': ' + l.note); } }, icon('arrows-shuffle'), 'Surprise me with a look');
  return h('div', {}, wrap, shuffleBtn);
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
