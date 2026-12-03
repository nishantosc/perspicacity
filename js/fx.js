// Atmosphere and juice: a living time-of-day sky, XP pops, confetti, level-ups, sounds, haptics.
import { h, icon } from './util.js';
import { store } from './store.js';

const S = () => store.get().settings;
const reduced = () => S().reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Time of day ----------
export function period(d = new Date()) {
  const t = d.getHours() + d.getMinutes() / 60;
  if (t >= 5 && t < 7.5) return 'dawn';
  if (t >= 7.5 && t < 17) return 'day';
  if (t >= 17 && t < 19.5) return 'dusk';
  return 'night';
}
const SKIES = {
  dawn:  { top: [255, 183, 160], mid: [255, 214, 186], bot: [190, 170, 230], dark: false, label: 'Dawn' },
  day:   { top: [190, 220, 255], mid: [232, 240, 255], bot: [250, 246, 236], dark: false, label: 'Day' },
  dusk:  { top: [64, 46, 122], mid: [196, 96, 128], bot: [255, 170, 110], dark: true, label: 'Dusk' },
  night: { top: [6, 8, 26], mid: [16, 20, 52], bot: [34, 26, 70], dark: true, label: 'Night' },
};
export const skyLabel = () => SKIES[period()].label;
export function resolvedDark() {
  const t = S().theme;
  if (t === 'dark') return true;
  if (t === 'light') return false;
  if (t === 'auto') return matchMedia('(prefers-color-scheme: dark)').matches;
  return SKIES[period()].dark; // 'time' (default): follow the sky
}

// ---------- Living background ----------
let cvs, ctx, raf = 0, stars = [], motes = [], shooting = null, lastT = 0, ptr = { x: -999, y: -999 }, sparkles = [];
addEventListener('pointermove', e => { ptr = { x: e.clientX, y: e.clientY }; }, { passive: true });
addEventListener('pointerdown', e => {
  if (e.target.closest?.('button, a, input, textarea, select, iframe, .theatre, canvas:not(.sky)')) return;
  if (reduced()) return;
  for (let i = 0; i < 14; i++) { const a = Math.random() * 6.283, v = 1 + Math.random() * 2.5; sparkles.push({ x: e.clientX, y: e.clientY, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, hue: 150 + Math.floor(Math.random() * 60) }); }
}, { passive: true });
export function startSky() {
  if (!cvs) {
    cvs = h('canvas', { class: 'sky', 'aria-hidden': 'true' });
    document.body.prepend(cvs);
    addEventListener('resize', size);
    document.addEventListener('visibilitychange', () => { if (document.hidden) cancelAnimationFrame(raf); else loop(); });
  }
  size(); seed(); cancelAnimationFrame(raf); loop();
}
let bgCache = null, bgKey = '';
function size() { if (!cvs) return; bgCache = null; const dpr = Math.min(devicePixelRatio || 1, innerWidth < 700 ? 1.25 : 1.5); cvs.width = innerWidth * dpr; cvs.height = innerHeight * dpr; ctx = cvs.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
function seed() {
  const n = Math.round(innerWidth * innerHeight / (innerWidth < 700 ? 14000 : 9000));
  stars = Array.from({ length: n }, () => ({ x: Math.random() * innerWidth, y: Math.random() * innerHeight * .8, r: Math.random() * 1.3 + .2, p: Math.random() * 6.28, s: .5 + Math.random() * 1.5 }));
  motes = Array.from({ length: innerWidth < 700 ? 16 : 26 }, () => ({ x: Math.random() * innerWidth, y: Math.random() * innerHeight, r: 1 + Math.random() * 2.6, vx: (Math.random() - .5) * .15, vy: -.05 - Math.random() * .2, a: .15 + Math.random() * .3 }));
}
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgb = c => `rgb(${c.join(',')})`;
function loop(t = 0) {
  if (!ctx) return;
  const level = S().ambience || 'full';
  if (level === 'off' || document.documentElement.dataset.look) { cvs.style.display = 'none'; return; }
  cvs.style.display = '';
  const still = reduced() || level === 'still';
  if (document.body.classList.contains('no-scroll') && document.querySelector('.theatre')) { raf = requestAnimationFrame(loop); return; } // paused under the video player
  if (!still && t - lastT < (innerWidth < 700 ? 50 : 33)) { raf = requestAnimationFrame(loop); return; } // ~20-30 fps
  lastT = t;
  const W = innerWidth, H = innerHeight, p = period(), sky = SKIES[p], dark = resolvedDark();
  let top = sky.top, mid = sky.mid, bot = sky.bot;
  if (dark && !sky.dark) { top = mix(top, [10, 12, 30], .82); mid = mix(mid, [18, 20, 44], .85); bot = mix(bot, [26, 24, 52], .85); }
  if (!dark && sky.dark) { top = mix(top, [236, 232, 255], .8); mid = mix(mid, [248, 240, 246], .82); bot = mix(bot, [255, 244, 232], .85); }
  // The sky gradient and glow are drawn once into a cache and reused every frame.
  const key = [W, H, p, dark].join('|');
  if (!bgCache || bgKey !== key) {
    bgKey = key; bgCache = document.createElement('canvas'); bgCache.width = cvs.width; bgCache.height = cvs.height;
    const b = bgCache.getContext('2d'); b.scale(cvs.width / W, cvs.height / H);
    const g = b.createLinearGradient(0, 0, 0, H); g.addColorStop(0, rgb(top)); g.addColorStop(.55, rgb(mid)); g.addColorStop(1, rgb(bot));
    b.fillStyle = g; b.fillRect(0, 0, W, H);
    const gx = W * (p === 'dawn' ? .15 : p === 'dusk' ? .85 : .78), gy = H * (p === 'day' ? .08 : p === 'night' ? .12 : .32);
    const rg0 = b.createRadialGradient(gx, gy, 0, gx, gy, Math.max(W, H) * .45);
    rg0.addColorStop(0, dark ? 'rgba(45,212,191,.14)' : 'rgba(255,240,200,.55)'); rg0.addColorStop(1, 'rgba(255,255,255,0)');
    b.fillStyle = rg0; b.fillRect(0, 0, W, H);
  }
  ctx.drawImage(bgCache, 0, 0, W, H);
  const time = t / 1000;
  if (dark) {
    for (const s of stars) {
      const a = still ? .6 : .35 + .45 * Math.sin(time * s.s + s.p);
      ctx.globalAlpha = Math.max(0, a); ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.283); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (!still) {
      if (!shooting && Math.random() < .004) shooting = { x: Math.random() * W * .7, y: Math.random() * H * .3, vx: 7 + Math.random() * 4, vy: 2.5 + Math.random() * 2, life: 1 };
      if (shooting) {
        const s = shooting; const grd = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * 12, s.y - s.vy * 12);
        grd.addColorStop(0, `rgba(255,255,255,${s.life})`); grd.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.strokeStyle = grd; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * 12, s.y - s.vy * 12); ctx.stroke();
        s.x += s.vx; s.y += s.vy; s.life -= .02; if (s.life <= 0 || s.x > W) shooting = null;
      }
    }
  }
  // Floating motes (dust in light, fireflies at night)
  for (const m of motes) {
    if (!still) { const dx = m.x - ptr.x, dy = m.y - ptr.y, d2 = dx * dx + dy * dy; if (d2 < 12000) { const f = (12000 - d2) / 12000 * 1.6; m.x += dx / Math.sqrt(d2 + 1) * f; m.y += dy / Math.sqrt(d2 + 1) * f; } m.x += m.vx; m.y += m.vy; if (m.y < -10) { m.y = H + 10; m.x = Math.random() * W; } if (m.x < -10) m.x = W + 10; if (m.x > W + 10) m.x = -10; }
    const tw = still ? 1 : .6 + .4 * Math.sin(time * 1.3 + m.x);
    ctx.globalAlpha = m.a * tw; ctx.fillStyle = dark ? '#c9f5a8' : '#ffffff';
    ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, 6.283); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const p of sparkles) { p.x += p.vx; p.y += p.vy; p.vy += .03; p.life -= .025; ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = `hsl(${p.hue},90%,70%)`; ctx.beginPath(); ctx.arc(p.x, p.y, 2.2, 0, 6.283); ctx.fill(); }
  sparkles = sparkles.filter(p => p.life > 0); ctx.globalAlpha = 1;
  if (!still) raf = requestAnimationFrame(loop);
}

// ---------- Sound (tiny synthesized chimes, off by default on first run is avoided: user can toggle) ----------
let ac = null;
function tone(freq, dur = .12, type = 'sine', vol = .06, when = 0) {
  if (S().sound === false) return;
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)();
    const o = ac.createOscillator(), g = ac.createGain(), t0 = ac.currentTime + when;
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + .01); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
    o.connect(g).connect(ac.destination); o.start(t0); o.stop(t0 + dur + .02);
  } catch { }
}
export const sfx = {
  tap: () => tone(660, .05, 'triangle', .03),
  right: () => { tone(880, .09, 'sine', .05); tone(1320, .12, 'sine', .04, .07); },
  wrong: () => tone(220, .16, 'sawtooth', .025),
  done: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, .14, 'triangle', .05, i * .07)),
  level: () => [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, .2, 'sine', .06, i * .08)),
  badge: () => [784, 988, 1175].forEach((f, i) => tone(f, .18, 'triangle', .05, i * .09)),
};
export const buzz = (p = 12) => { if (S().haptics !== false && navigator.vibrate && navigator.userActivation?.hasBeenActive) try { navigator.vibrate(p); } catch { } };

// ---------- Confetti ----------
export function confetti(n = 90, x = innerWidth / 2, y = innerHeight / 3) {
  if (reduced()) return;
  const c = h('canvas', { class: 'confetti', 'aria-hidden': 'true' }); document.body.append(c);
  const dpr = Math.min(devicePixelRatio || 1, 2); c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  const g = c.getContext('2d'); g.scale(dpr, dpr);
  const cols = ['#2dd4bf', '#38bdf8', '#ffc94d', '#3ddc97', '#4cc9f0', '#ff9f43'];
  const ps = Array.from({ length: n }, () => ({ x, y, vx: (Math.random() - .5) * 12, vy: -Math.random() * 11 - 3, r: 3 + Math.random() * 4, a: Math.random() * 6, va: (Math.random() - .5) * .4, c: cols[Math.floor(Math.random() * cols.length)] }));
  let f = 0;
  (function step() {
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of ps) { p.vy += .32; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.a += p.va; g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c; g.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); g.restore(); }
    if (++f < 110) requestAnimationFrame(step); else c.remove();
  })();
}

// ---------- XP float + level up ----------
export function xpPop(amount) {
  if (amount <= 0) return;
  const el = h('div', { class: 'xp-pop' }, `+${amount} XP`);
  document.body.append(el);
  setTimeout(() => el.remove(), 1300);
}
export function levelUp(lvl) {
  sfx.level(); buzz([20, 40, 20]); confetti(160);
  const close = () => wrap.remove();
  const wrap = h('div', { class: 'overlay', role: 'dialog', 'aria-label': 'Level up', onclick: e => { if (e.target === wrap) close(); } },
    h('div', { class: 'overlay-card center' },
      h('div', { class: 'level-badge' }, String(lvl)),
      h('h2', {}, 'Level up!'), h('p', { class: 'muted' }, `You reached level ${lvl}. ${TITLES[Math.min(lvl - 1, TITLES.length - 1)]}.`),
      h('button', { class: 'btn primary', onclick: close }, 'Keep going')));
  document.body.append(wrap);
}
export const TITLES = ['Curious newcomer', 'Explorer', 'Tinkerer', 'Bit wrangler', 'Packet surfer', 'Signal seeker', 'Root-cause detective', 'Systems thinker', 'Architect', 'Polymath', 'Perspicacious', 'Oracle of the stack'];
export const rankTitle = lvl => TITLES[Math.min(lvl - 1, TITLES.length - 1)];

export function badgeToast(b) {
  sfx.badge(); buzz([10, 30, 10]);
  const t = h('div', { class: 'badge-toast', role: 'status' }, h('span', { class: 'badge-ico' }, icon(b.icon)), h('div', {}, h('strong', {}, 'Achievement unlocked'), h('div', { class: 'small' }, b.title)));
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 400); }, 3200);
}
