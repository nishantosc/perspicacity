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

// ---------- Sound (tiny synthesized cues; each look has its own quiet palette) ----------
// One shared AudioContext and one shared noise buffer, created lazily. Nothing here ever throws.
let ac = null, noiseBuf = null;
function audio() {
  if (S().sound === false) return null;
  try {
    if (!ac) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ac = new C(); }
    if (ac.state === 'suspended') ac.resume().catch(() => { });
    return ac;
  } catch { return null; }
}
// The classic chime (unchanged).
function tone(freq, dur = .12, type = 'sine', vol = .06, when = 0) {
  const c = audio(); if (!c) return;
  try {
    const o = c.createOscillator(), g = c.createGain(), t0 = c.currentTime + when;
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + .01); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
    o.connect(g).connect(c.destination); o.start(t0); o.stop(t0 + dur + .02);
  } catch { }
}
// A shaped oscillator voice: attack, exponential decay, optional pitch glide and lowpass.
function voice(freq, { dur = .12, type = 'sine', vol = .04, when = 0, attack = .006, glide = 0, lp = 0 } = {}) {
  const c = audio(); if (!c) return;
  try {
    const t0 = c.currentTime + when, o = c.createOscillator(), g = c.createGain(), end = t0 + Math.max(dur, attack + .02);
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (glide) o.frequency.exponentialRampToValueAtTime(glide, end);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(Math.min(vol, .06), t0 + attack); g.gain.exponentialRampToValueAtTime(.0001, end);
    let n = o;
    if (lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = .5; n.connect(f); n = f; }
    n.connect(g).connect(c.destination); o.start(t0); o.stop(end + .03);
  } catch { }
}
// A filtered noise burst or swell.
function noise({ dur = .04, vol = .03, when = 0, attack = .002, filter = 'bandpass', freq = 3000, to = 0, q = 1 } = {}) {
  const c = audio(); if (!c) return;
  try {
    if (!noiseBuf || noiseBuf.sampleRate !== c.sampleRate) {
      const len = Math.floor(c.sampleRate * 2); noiseBuf = c.createBuffer(1, len, c.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    const t0 = c.currentTime + when, end = t0 + Math.max(dur, attack + .02);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noiseBuf;
    f.type = filter; f.Q.value = q; f.frequency.setValueAtTime(freq, t0); if (to) f.frequency.exponentialRampToValueAtTime(to, end);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(Math.min(vol, .06), t0 + attack); g.gain.exponentialRampToValueAtTime(.0001, end);
    s.connect(f).connect(g).connect(c.destination); s.start(t0, Math.random() * Math.max(0, 1.9 - dur)); s.stop(end + .03);
  } catch { }
}
const seq = (fs, step, fn) => fs.forEach((f, i) => fn(f, i * step));

// Instruments built from the voices above.
const bleep = (f, when = 0, vol = .014, dur = .05) => voice(f, { type: 'square', dur, vol, when, attack: .002, lp: 2600 });
const marimba = (f, when = 0, vol = .042) => { voice(f, { dur: .38, vol, when, attack: .003 }); voice(f * 4, { dur: .07, vol: vol * .3, when, attack: .002 }); voice(f * 10, { dur: .025, vol: vol * .1, when, attack: .001 }); };
const wood = (f, when = 0, vol = .03) => { voice(f, { dur: .07, vol, when, attack: .002, glide: f * .82 }); noise({ dur: .02, vol: vol * .5, when, freq: f * 2.5, q: 3 }); };
const bell = (f, when = 0, vol = .035, dur = .8) => { voice(f, { dur, vol, when, attack: .004 }); voice(f * 2.76, { dur: dur * .45, vol: vol * .28, when, attack: .003 }); voice(f * 5.4, { dur: dur * .2, vol: vol * .1, when, attack: .002 }); };
const pad = (f, when = 0, vol = .026, dur = 1, attack = .14) => { voice(f, { dur, vol, when, attack }); voice(f * 1.004, { dur, vol: vol * .6, when, attack: attack * 1.2 }); voice(f * 2, { dur: dur * .7, vol: vol * .12, when, attack }); };
const tick = (f, when = 0, vol = .022) => voice(f, { dur: .02, vol, when, attack: .001 });
const ping = (f, when = 0, vol = .032, dur = .2) => { voice(f, { dur, vol, when, attack: .002 }); voice(f * 2, { dur: dur * .35, vol: vol * .14, when, attack: .002 }); };
const ep = (f, when = 0, vol = .03, dur = .9) => { voice(f, { dur, vol, when, attack: .004, lp: 2600 }); voice(f * 1.003, { type: 'triangle', dur: dur * .8, vol: vol * .35, when, attack: .006 }); voice(f * 2, { dur: dur * .3, vol: vol * .22, when, attack: .002 }); };
const synth = (f, when = 0, vol = .018, dur = .16, lp = 2200) => { voice(f, { type: 'sawtooth', dur, vol, when, attack: .004, lp }); voice(f * 1.007, { type: 'sawtooth', dur, vol: vol * .7, when, attack: .004, lp }); };
const swell = (when = 0, vol = .03, dur = .6, lo = 500, hi = 1300) => noise({ dur, vol, when, attack: dur * .4, filter: 'lowpass', freq: lo, to: hi, q: .4 });
const pencilSet = k => {
  const tapp = (when = 0, vol = .03, f = 3200) => noise({ dur: .03, vol, when, freq: f * k, q: 1.3 });
  const swish = (when = 0, vol = .02, dur = .18) => noise({ dur, vol, when, attack: dur * .3, freq: 2400 * k, to: 4800 * k, q: .8 });
  return {
    tap: () => tapp(0, .028),
    right: () => { tapp(0, .032, 2800); tapp(.08, .03, 4200); },
    wrong: () => noise({ dur: .14, vol: .028, attack: .02, freq: 1500 * k, to: 900 * k, q: 1.5 }),
    done: () => { seq([2800, 3400, 4000], .07, (f, t) => tapp(t, .03, f)); swish(.22); },
    level: () => { seq([2400, 2800, 3200, 3700, 4300], .065, (f, t) => tapp(t, .03, f)); swish(.34, .024, .26); },
    badge: () => { swish(0, .022, .16); tapp(.17, .032, 3600); tapp(.25, .03, 4400); },
  };
};

const PALETTES = {
  sky: {
    tap: () => tone(660, .05, 'triangle', .03),
    right: () => { tone(880, .09, 'sine', .05); tone(1320, .12, 'sine', .04, .07); },
    wrong: () => tone(220, .16, 'sawtooth', .025),
    done: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, .14, 'triangle', .05, i * .07)),
    level: () => [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, .2, 'sine', .06, i * .08)),
    badge: () => [784, 988, 1175].forEach((f, i) => tone(f, .18, 'triangle', .05, i * .09)),
  },
  terminal: {
    tap: () => bleep(1400, 0, .01, .022),
    right: () => { bleep(880, 0); bleep(1320, .06); },
    wrong: () => { bleep(196, 0, .016, .09); bleep(147, .1, .016, .12); },
    done: () => seq([880, 1175, 1760], .06, (f, t) => bleep(f, t)),
    level: () => seq([523, 659, 784, 1047, 1319, 1568], .055, (f, t) => bleep(f, t, .015)),
    badge: () => seq([1047, 1568, 1047, 2093], .07, (f, t) => bleep(f, t, .013)),
  },
  ocean: {
    tap: () => noise({ dur: .12, vol: .022, attack: .03, filter: 'lowpass', freq: 900, q: .4 }),
    right: () => { swell(0, .028, .45); voice(392, { dur: .5, vol: .034, attack: .05 }); voice(587, { dur: .55, vol: .026, attack: .05, when: .12 }); },
    wrong: () => { swell(0, .018, .3, 300, 500); voice(147, { dur: .4, vol: .034, attack: .03, glide: 131 }); },
    done: () => { swell(0, .03, .8); seq([294, 392, 440, 587], .12, (f, t) => voice(f, { dur: .6, vol: .03, attack: .04, when: t })); },
    level: () => { swell(0, .032, 1.2, 400, 1600); seq([196, 294, 392, 440, 587, 784], .14, (f, t) => voice(f, { dur: .9, vol: .03, attack: .05, when: t })); },
    badge: () => { swell(0, .028, .6); seq([440, 587, 740], .13, (f, t) => voice(f, { dur: .7, vol: .03, attack: .04, when: t })); },
  },
  forest: {
    tap: () => wood(800, 0, .026),
    right: () => { marimba(523); marimba(784, .09, .038); },
    wrong: () => { wood(330, 0, .034); wood(262, .1, .03); },
    done: () => seq([523, 659, 784, 1047], .08, (f, t) => marimba(f, t, .04)),
    level: () => seq([392, 523, 659, 784, 1047, 1319], .09, (f, t) => marimba(f, t, .042)),
    badge: () => { wood(1000, 0, .024); seq([659, 988, 1319], .1, (f, t) => marimba(f, .06 + t, .04)); },
  },
  ember: {
    tap: () => bell(587, 0, .018, .25),
    right: () => { bell(523, 0, .038, .7); bell(784, .1, .033, .8); },
    wrong: () => bell(233, 0, .032, .6),
    done: () => seq([392, 494, 587, 784], .1, (f, t) => bell(f, t, .034, .8)),
    level: () => seq([262, 330, 392, 523, 659, 784], .11, (f, t) => bell(f, t, .036, 1.1)),
    badge: () => seq([587, 740, 880], .12, (f, t) => bell(f, t, .034, .9)),
  },
  aurora: {
    tap: () => pad(880, 0, .014, .2, .03),
    right: () => { pad(659, 0, .028, .8, .12); pad(988, .1, .024, .9, .15); },
    wrong: () => pad(233, 0, .028, .7, .1),
    done: () => seq([523, 659, 784, 988], .12, (f, t) => pad(f, t, .024, 1, .15)),
    level: () => seq([392, 523, 659, 784, 988, 1175], .14, (f, t) => pad(f, t, .024, 1.3, .2)),
    badge: () => seq([784, 988, 1175], .15, (f, t) => pad(f, t, .024, 1.1, .15)),
  },
  mono: {
    tap: () => tick(2400, 0, .018),
    right: () => { tick(1800, 0, .024); tick(2700, .06, .02); },
    wrong: () => voice(400, { dur: .06, vol: .024, attack: .002 }),
    done: () => seq([1600, 2000, 2400], .07, (f, t) => tick(f, t)),
    level: () => { seq([1200, 1500, 1800, 2100, 2400], .08, (f, t) => tick(f, t)); voice(2400, { dur: .16, vol: .016, attack: .002, when: .42 }); },
    badge: () => seq([2000, 2000, 2700], .09, (f, t) => tick(f, t)),
  },
  paper: pencilSet(1),
  dune: pencilSet(.82),
  blueprint: {
    tap: () => ping(1760, 0, .016, .06),
    right: () => { ping(1319, 0, .034, .18); ping(1976, .07, .03, .22); },
    wrong: () => { ping(330, 0, .03, .18); ping(247, .1, .026, .22); },
    done: () => seq([1047, 1319, 1568, 2093], .06, (f, t) => ping(f, t, .03, .16)),
    level: () => seq([784, 1047, 1319, 1568, 2093, 2637], .065, (f, t) => ping(f, t, .03, .2)),
    badge: () => seq([1568, 2093, 2637], .08, (f, t) => ping(f, t, .03, .2)),
  },
  // Obsidian: a warm electric piano, major-seventh voicings.
  obsidian: {
    tap: () => ep(1175, 0, .014, .25),
    right: () => { ep(587, 0, .034); ep(880, .08, .028); ep(1109, .16, .024); },
    wrong: () => { ep(277, 0, .03, .7); ep(262, .12, .026, .8); },
    done: () => seq([294, 370, 440, 554, 740], .08, (f, t) => ep(f, t, .028)),
    level: () => seq([220, 277, 330, 415, 554, 659, 831], .085, (f, t) => ep(f, t, .028, 1.3)),
    badge: () => seq([554, 740, 880, 1109], .09, (f, t) => ep(f, t, .026)),
  },
  // Neon grid: detuned saw synth through a lowpass, arpeggios in A minor.
  neon: {
    tap: () => synth(880, 0, .008, .05),
    right: () => { synth(659, 0); synth(988, .07); },
    wrong: () => { synth(165, 0, .02, .2, 700); synth(147, .1, .02, .26, 600); },
    done: () => seq([440, 523, 659, 880], .07, (f, t) => synth(f, t)),
    level: () => seq([220, 330, 440, 523, 659, 880, 1047], .065, (f, t) => synth(f, t, .016, .22)),
    badge: () => seq([659, 880, 1319, 880, 1319], .06, (f, t) => synth(f, t, .014)),
  },
  // Nebula: slow lydian pads with a shimmer a fifth above.
  nebula: {
    tap: () => pad(1397, 0, .01, .18, .02),
    right: () => { pad(698, 0, .024, .9, .1); pad(1047, .12, .018, 1, .14); pad(988, .24, .014, 1, .15); },
    wrong: () => pad(196, 0, .028, .9, .1),
    done: () => seq([349, 440, 494, 659, 880], .13, (f, t) => { pad(f, t, .02, 1.2, .16); pad(f * 1.5, t + .05, .008, 1, .2); }),
    level: () => seq([175, 262, 349, 440, 494, 659, 880], .15, (f, t) => pad(f, t, .022, 1.5, .2)),
    badge: () => seq([698, 988, 1319], .16, (f, t) => pad(f, t, .02, 1.2, .16)),
  },
  // Studio: a bright marimba and glass taps, C major pentatonic.
  studio: {
    tap: () => ping(2093, 0, .012, .05),
    right: () => { marimba(1047, 0, .034); marimba(1568, .08, .03); },
    wrong: () => { marimba(330, 0, .036); marimba(294, .11, .03); },
    done: () => seq([784, 880, 1047, 1319, 1568], .065, (f, t) => marimba(f, t, .032)),
    level: () => seq([523, 659, 784, 1047, 1319, 1568, 2093], .07, (f, t) => marimba(f, t, .032)),
    badge: () => { ping(2637, 0, .02, .2); seq([1047, 1319, 1568], .08, (f, t) => marimba(f, .05 + t, .032)); },
  },
};
// The palette is read at call time, so switching looks takes effect immediately.
function palette() {
  if (S().lookSounds === false) return PALETTES.sky;
  let id = 'sky'; try { id = localStorage.getItem('pp.look') || 'sky'; } catch { }
  return PALETTES[id] || PALETTES.sky;
}
// Each cue has a matching tap on the phone (when haptics are on): a light tick, a double for right, a heavier one for wrong.
const HAPTIC = { right: [10, 40, 14], wrong: [24], done: [12, 50, 18], level: [14, 40, 14, 40, 26], badge: [10, 30, 10, 30, 20] };
const play = name => { if (HAPTIC[name]) buzz(HAPTIC[name]); if (S().sound === false) return; try { palette()[name](); } catch { } };
export const sfx = {
  tap: () => play('tap'),
  right: () => play('right'),
  wrong: () => play('wrong'),
  done: () => play('done'),
  level: () => play('level'),
  badge: () => play('badge'),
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
// The XP float rises from the button you just pressed (an answer, Got it) when there is one, else mid-screen.
let xpOrigin = null, xpOriginAt = 0;
export function xpFrom(el) { xpOrigin = el; xpOriginAt = performance.now(); }
export function xpPop(amount) {
  if (amount <= 0) return;
  const el = h('div', { class: 'xp-pop' }, `+${amount} XP`);
  if (xpOrigin?.isConnected && performance.now() - xpOriginAt < 1500) {
    const r = xpOrigin.getBoundingClientRect();
    if (r.width && r.bottom > 0 && r.top < innerHeight) {
      el.classList.add('xp-at');
      el.style.left = `${Math.min(innerWidth - 50, Math.max(50, r.right - 60))}px`; el.style.top = `${r.top + r.height / 2 - 16}px`;
    }
  }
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
