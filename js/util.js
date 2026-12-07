// Small DOM + text helpers shared by every view.
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') { for (const [p, x] of Object.entries(v)) { if (p.startsWith('--')) el.style.setProperty(p, x); else el.style[p] = x; } }
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);

// Inline formatting allowed in content: **bold**, *italic*, `code`.
export function md(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
}
export const paras = (arr, cls = '') => (arr || []).map(p => h('p', { class: cls, html: md(p) }));

export const icon = (name, label) => h('i', { class: `ti ti-${name}`, 'aria-hidden': label ? null : 'true', 'aria-label': label || null });

export function fmtMins(m) {
  if (!m) return '';
  if (m < 60) return `${Math.round(m)} min`;
  const hr = Math.floor(m / 60), mm = Math.round(m % 60);
  return mm ? `${hr} h ${mm} min` : `${hr} h`;
}
export const fmtTime = s => {
  s = Math.max(0, Math.floor(s)); const hr = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
  return (hr ? hr + ':' + String(m).padStart(2, '0') : m) + ':' + String(sec).padStart(2, '0');
};

export const todayKey = (d = new Date()) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};
export const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000);
export const addDays = (key, n) => { const d = new Date(key + 'T00:00:00'); d.setDate(d.getDate() + n); return todayKey(d); };

export function shuffle(a, seed) {
  a = a.slice();
  let s = seed ?? Math.floor(Math.random() * 1e9);
  const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// A short message at the bottom. With { undo }, it shows an Undo button and stays a little longer.
export function toast(msg, opts = {}) {
  document.querySelectorAll('.toast.has-undo').forEach(x => x.remove());
  const t = h('div', { class: 'toast' + (opts.undo ? ' has-undo' : ''), role: 'status' }, msg);
  let timer = 0;
  const hide = () => { clearTimeout(timer); t.classList.remove('show'); setTimeout(() => t.remove(), 200); };
  if (opts.undo) t.append(h('button', { class: 'toast-undo', onclick: () => { hide(); try { opts.undo(); } catch { } } }, 'Undo'));
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('show'));
  timer = setTimeout(hide, opts.undo ? 6000 : 2200);
}

export const FIELDS = {
  ai:       { name: 'AI', icon: 'brain', hue: 'var(--f-ai)' },
  security: { name: 'Security', icon: 'shield-lock', hue: 'var(--f-security)' },
  systems:  { name: 'Systems', icon: 'cpu', hue: 'var(--f-systems)' },
  cloud:    { name: 'Cloud', icon: 'cloud', hue: 'var(--f-cloud)' },
  finance:  { name: 'Finance', icon: 'chart-candle', hue: 'var(--f-finance)' },
  history:  { name: 'History', icon: 'hourglass', hue: 'var(--f-history)' },
  money:    { name: 'Money', icon: 'coins', hue: 'var(--f-money)' },
  biotech:  { name: 'Biotech', icon: 'dna-2', hue: 'var(--f-biotech)' },
  space:    { name: 'Space', icon: 'rocket', hue: 'var(--f-space)' },
  econ: { name: 'Economics', icon: 'building-bank', hue: 'var(--f-econ)' },
  mind: { name: 'Mind', icon: 'brain', hue: 'var(--f-mind)' },
  energy: { name: 'Energy', icon: 'bolt', hue: 'var(--f-energy)' },
  ideas: { name: 'Ideas', icon: 'bulb', hue: 'var(--f-ideas)' },
  math: { name: 'Maths', icon: 'math-function', hue: 'var(--f-math)' },
  health: { name: 'Health', icon: 'heartbeat', hue: 'var(--f-health)' },
  philosophy: { name: 'Philosophy', icon: 'scale', hue: 'var(--f-philosophy)' },
  design: { name: 'Design', icon: 'palette', hue: 'var(--f-design)' },
  physics: { name: 'Physics', icon: 'atom', hue: 'var(--f-physics)' },
  hardware: { name: 'Hardware', icon: 'cpu-2', hue: 'var(--f-hardware)' },
  startups: { name: 'Startups', icon: 'briefcase', hue: 'var(--f-startups)' },
  robotics: { name: 'Robotics', icon: 'robot', hue: 'var(--f-robotics)' },
};
export const fieldChip = f => h('span', { class: 'chip', style: { background: 'color-mix(in srgb, ' + (FIELDS[f]?.hue || 'var(--accent)') + ' 16%, transparent)', color: 'color-mix(in srgb, ' + (FIELDS[f]?.hue || 'var(--accent)') + ' 55%, var(--text))' } }, icon(FIELDS[f]?.icon || 'point'), FIELDS[f]?.name || f);
