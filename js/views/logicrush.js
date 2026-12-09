// Logic rush: logic gates fall down a lane. Flip a gate's inputs so its output lights up (= 1) before it lands.
// It speeds up over time. Three lives. Clean solves (fewest flips) build a combo that multiplies the score.
// Personal best lives in store.stats.logicRush, like the other arcade games in play.js.
import { h, icon, todayKey } from '../util.js';
import { store } from '../store.js';
import { sfx, buzz, confetti } from '../fx.js';
import * as G from '../game.js';
import { howToPlay } from '../terms.js';

const GATES = {
  OR:   { f: (a, b) => a | b,        tip: 'OR lights when at least one input is 1.' },
  AND:  { f: (a, b) => a & b,        tip: 'AND lights only when both inputs are 1.' },
  NOT:  { f: a => a ^ 1, one: true,  tip: 'NOT flips its single input. It lights when the input is 0.' },
  XOR:  { f: (a, b) => a ^ b,        tip: 'XOR lights when the two inputs differ.' },
  NAND: { f: (a, b) => (a & b) ^ 1,  tip: 'NAND is AND, then NOT. It lights unless both inputs are 1.' },
  NOR:  { f: (a, b) => (a | b) ^ 1,  tip: 'NOR is OR, then NOT. It lights only when both inputs are 0.' },
};
const ORDER = ['OR', 'AND', 'NOT', 'XOR', 'NAND', 'NOR'];
const UNLOCK_EVERY = 5;   // a new gate type joins after every 5 solves
const LIVES = 3;

const reduced = () => store.get().settings?.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
const out = (g) => GATES[g.type].one ? GATES[g.type].f(g.a) : GATES[g.type].f(g.a, g.b);

// Fewest flips that make the output 1.
function minFlips(type, a, b) {
  const G1 = GATES[type];
  if (G1.one) return G1.f(a) ? 0 : 1;
  let best = 9;
  for (const x of [0, 1]) for (const y of [0, 1]) if (G1.f(x, y)) best = Math.min(best, (x !== a) + (y !== b));
  return best;
}
// A random starting state whose output is 0.
function startBits(type) {
  const opts = [];
  if (GATES[type].one) opts.push([1, 0]);
  else for (const a of [0, 1]) for (const b of [0, 1]) if (!GATES[type].f(a, b)) opts.push([a, b]);
  return opts[Math.floor(Math.random() * opts.length)];
}

// Gate shapes, drawn in a 36 x 28 box.
const NS = 'http://www.w3.org/2000/svg';
const SHAPES = {
  AND: ['M4 4H17a10 10 0 0 1 0 20H4Z'],
  OR: ['M4 4Q16 4 28 14Q16 24 4 24Q10 14 4 4Z'],
  XOR: ['M8 4Q19 4 30 14Q19 24 8 24Q14 14 8 4Z', 'M3 4Q9 14 3 24'],
  NOT: ['M5 4L25 14L5 24Z'],
  NAND: ['M3 4H15a10 10 0 0 1 0 20H3Z'],
  NOR: ['M2 4Q13 4 24 14Q13 24 2 24Q8 14 2 4Z'],
};
const BUBBLE = { NOT: 29, NAND: 29, NOR: 28 };
function shape(type) {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 36 28'); s.setAttribute('class', 'lr-shape'); s.setAttribute('aria-hidden', 'true');
  for (const d of SHAPES[type]) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.append(p); }
  if (BUBBLE[type]) { const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', BUBBLE[type]); c.setAttribute('cy', 14); c.setAttribute('r', 3.2); s.append(c); }
  return s;
}
function truthTable(type) {
  const rows = GATES[type].one ? [[0], [1]] : [[0, 0], [0, 1], [1, 0], [1, 1]];
  return h('div', { class: 'lr-tt', role: 'table', 'aria-label': `${type} truth table` }, rows.map(r => {
    const o = GATES[type].one ? GATES[type].f(r[0]) : GATES[type].f(r[0], r[1]);
    return h('span', { class: 'lr-tt-row' + (o ? ' on' : ''), role: 'row' }, h('span', { role: 'cell' }, r.join(' ')), h('span', { 'aria-hidden': 'true' }, '→'), h('b', { role: 'cell' }, String(o)));
  }));
}

export function logicRushStatus() {
  const st = store.get().stats || {};
  return { best: st.logicRush || 0, done: st.logicRushLast === todayKey(), label: st.logicRush ? `Best ${st.logicRush}` : 'New' };
}

// ---------- View ----------
export function logicRushView(root) {
  root.append(h('a', { class: 'back', href: '#/play' }, icon('arrow-left'), 'Play'), howToPlay('logicrush'));
  const stage = h('div', { class: 'arcade card lrush' });
  root.append(stage);
  let stop = () => { };
  const start = () => { stop(); stop = () => { }; startScreen(stage, () => { stop = run(stage, start); }); };
  start();
  return () => stop();
}

function startScreen(stage, go) {
  const best = store.get().stats?.logicRush || 0;
  const btn = h('button', { class: 'btn primary big', onclick: go }, icon('player-play'), 'Start');
  stage.replaceChildren(h('div', { class: 'center stack arcade-start' },
    h('div', { class: 'game-ico big' }, icon('circuit-switch-open')),
    h('h1', {}, 'Logic rush'),
    h('p', { class: 'muted' }, 'Logic gates fall down the lane. Flip their inputs so the output lights up before they land. It gets faster. You have three lives.'),
    h('ul', { class: 'lr-how' },
      h('li', {}, icon('hand-finger'), h('span', {}, 'Tap an input bit to flip it, or use the two big buttons.')),
      h('li', {}, icon('keyboard'), h('span', {}, 'Keys: ', h('kbd', {}, '1'), ' / ', h('kbd', {}, '2'), ', ', h('kbd', {}, 'A'), ' / ', h('kbd', {}, 'S'), ' or ', h('kbd', {}, '←'), ' / ', h('kbd', {}, '→'), ' flip the lowest gate. ', h('kbd', {}, 'P'), ' pauses.')),
      h('li', {}, icon('flame'), h('span', {}, 'Solve with the fewest flips to build a combo.'))),
    h('span', { class: 'chip' }, icon('trophy'), `Best: ${best}`),
    btn));
  setTimeout(() => btn.focus({ preventScroll: true }), 30);
}

function run(stage, again) {
  const slow = reduced() ? 1.35 : 1;  // Reduce motion: a gentler pace and no shake
  let score = 0, lives = LIVES, combo = 0, solved = 0, t = 0, last = 0, raf = 0, paused = false, over = false;
  let laneH = 400, gateH = 72, sinceSpawn = 99, ease = 1, tipAt = -99; // ease < 1 slows the whole lane while a new gate type is explained
  const gates = [], seenTypes = new Set();

  const scoreEl = h('span', { class: 'hud-num' }, '0');
  const livesEl = h('span', { class: 'hud-num lr-lives', 'aria-label': `${LIVES} lives` });
  const comboEl = h('div', { class: 'hud-combo', 'aria-live': 'polite' });
  const lane = h('div', { class: 'lr-lane', role: 'application', 'aria-label': 'Falling logic gates' }, h('div', { class: 'lr-ground', 'aria-hidden': 'true' }));
  const tip = h('div', { class: 'lr-tip', 'aria-live': 'polite' });
  const flipA = h('button', { class: 'btn lr-flip', onclick: () => flipActive(0) }, h('kbd', {}, '1'), 'Flip A');
  const flipB = h('button', { class: 'btn lr-flip', onclick: () => flipActive(1) }, h('kbd', {}, '2'), 'Flip B');
  const pauseBtn = h('button', { class: 'btn lr-pause', 'aria-label': 'Pause', onclick: () => setPaused(!paused) }, icon('player-pause'));
  const overlay = h('div', { class: 'lr-overlay', hidden: true }, h('div', { class: 'stack center' }, h('h2', {}, 'Paused'),
    h('button', { class: 'btn primary big', onclick: () => setPaused(false) }, icon('player-play'), 'Resume')));
  lane.append(tip, overlay);
  stage.replaceChildren(
    h('div', { class: 'hud' }, h('div', {}, h('div', { class: 'muted tiny' }, 'Score'), scoreEl), h('h2', {}, 'Logic rush'), h('div', { class: 'right' }, h('div', { class: 'muted tiny' }, 'Lives'), livesEl)),
    comboEl, lane, h('div', { class: 'lr-controls' }, flipA, pauseBtn, flipB));

  const drawLives = () => { livesEl.replaceChildren(...Array.from({ length: LIVES }, (_, i) => icon(i < lives ? 'heart-filled' : 'heart'))); livesEl.setAttribute('aria-label', `${lives} lives`); };
  const drawCombo = () => { const m = mult(); comboEl.textContent = combo >= 2 ? `Combo ${combo}${m > 1 ? `  ·  ×${m}` : ''}` : ''; };
  const mult = () => Math.min(5, 1 + Math.floor(combo / 4));
  drawLives();

  const measure = () => { laneH = lane.clientHeight || 400; const g = gates.find(x => x.el.isConnected); if (g) gateH = g.el.offsetHeight || gateH; };
  const ro = new ResizeObserver(measure); ro.observe(lane);

  // Difficulty
  const fallTime = () => Math.max(2.4, 7.5 - t * 0.045 - solved * 0.03) * slow;   // seconds from top to ground
  const gap = () => Math.max(0.55, 2.1 - t * 0.012) * slow;                         // seconds between spawns, at least
  const unlocked = () => ORDER.slice(0, Math.min(ORDER.length, 2 + Math.floor(solved / UNLOCK_EVERY)));

  function showTip(type) {
    tip.replaceChildren(h('div', { class: 'lr-tip-card' }, h('span', { class: 'lr-tip-name' }, shape(type), type), h('span', { class: 'lr-tip-text' }, GATES[type].tip), truthTable(type)));
    tip.classList.add('show');
    clearTimeout(tip._t); tip._t = setTimeout(() => tip.classList.remove('show'), 6000);
  }

  function spawn() {
    const pool = unlocked();
    // Newly unlocked types turn up sooner.
    const fresh = pool.filter(x => !seenTypes.has(x));
    // One new type at a time, so each tip has a few seconds on screen.
    const known = pool.filter(x => seenTypes.has(x));
    const type = fresh.length && (t - tipAt > 5 || !known.length) ? fresh[0] : (known.length ? known : pool)[Math.floor(Math.random() * (known.length || pool.length))];
    const [a, b] = startBits(type);
    const first = !seenTypes.has(type);
    if (first) { seenTypes.add(type); showTip(type); ease = .55; tipAt = t; }
    const g = { type, a, b, y: -gateH, flips: 0, min: minFlips(type, a, b), solved: false, dead: false };
    const bit = i => {
      const b_ = h('button', { class: 'lr-bit', 'aria-label': `Input ${i ? 'B' : 'A'}`, tabindex: '-1', onpointerdown: e => { e.preventDefault(); flip(g, i); } });
      b_.addEventListener('click', e => { if (e.detail === 0) flip(g, i); }); // keyboard activation only; pointer handled on down
      return b_;
    };
    g.bits = GATES[type].one ? [bit(0)] : [bit(0), bit(1)];
    g.lamp = h('span', { class: 'lr-lamp', 'aria-hidden': 'true' });
    g.el = h('div', { class: 'lr-gate' + (GATES[type].one ? ' lr-one' : ''), 'data-type': type },
      h('div', { class: 'lr-ins' }, g.bits), h('div', { class: 'lr-body' }, shape(type), h('span', { class: 'lr-name' }, type)), h('span', { class: 'lr-wire', 'aria-hidden': 'true' }), g.lamp);
    lane.insertBefore(g.el, overlay);
    gates.push(g);
    paint(g);
    if (gates.length === 1) measure();
    g.y = -(g.el.offsetHeight || gateH);
  }

  function paint(g) {
    g.bits[0].textContent = g.a; g.bits[0].classList.toggle('on', !!g.a); g.bits[0].setAttribute('aria-pressed', String(!!g.a));
    if (g.bits[1]) { g.bits[1].textContent = g.b; g.bits[1].classList.toggle('on', !!g.b); g.bits[1].setAttribute('aria-pressed', String(!!g.b)); }
    g.lamp.classList.toggle('on', !!out(g));
  }

  const active = () => { let best = null; for (const g of gates) if (!g.solved && !g.dead && (!best || g.y > best.y)) best = g; return best; };
  function flipActive(i) { const g = active(); if (g) flip(g, GATES[g.type].one ? 0 : i); }

  function flip(g, i) {
    if (over || paused || g.solved || g.dead) return;
    if (i === 0 || GATES[g.type].one) g.a ^= 1; else g.b ^= 1;
    g.flips++; sfx.tap(); paint(g);
    if (out(g)) solve(g);
  }

  function solve(g) {
    g.solved = true; solved++;
    const clean = g.flips <= g.min;
    combo = clean ? combo + 1 : 0;
    const height = Math.max(0, Math.round((1 - (g.y + gateH) / laneH) * 10));
    const pts = (10 + height) * mult();
    score += pts; scoreEl.textContent = String(score);
    drawCombo();
    sfx.right(); buzz(8);
    g.el.classList.add('lr-solved');
    g.el.append(h('span', { class: 'lr-pts', 'aria-hidden': 'true' }, `+${pts}`));
    setTimeout(() => { g.el.remove(); }, reduced() ? 200 : 420);
    const before = ORDER.slice(0, Math.min(ORDER.length, 2 + Math.floor((solved - 1) / UNLOCK_EVERY))).length;
    if (unlocked().length > before) { comboEl.textContent = `New gate: ${unlocked().at(-1)}`; }
  }

  function crash(g) {
    g.dead = true; lives--; combo = 0; drawCombo(); drawLives();
    sfx.wrong(); buzz([30, 50, 30]);
    g.el.classList.add('lr-crash');
    setTimeout(() => g.el.remove(), 380);
    if (!reduced()) { lane.classList.remove('lr-shake'); void lane.offsetWidth; lane.classList.add('lr-shake'); }
    if (lives <= 0) { over = true; setTimeout(finish, 650); }
  }

  function frame(now) {
    if (over) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
    if (!paused) {
      t += dt; sinceSpawn += dt;
      ease = Math.min(1, ease + dt * .1);
      const speed = (laneH + gateH) / fallTime();
      const live = gates.filter(g => !g.solved && !g.dead);
      const top = gates.reduce((m, g) => g.dead || g.solved ? m : Math.min(m, g.y), Infinity);
      if (sinceSpawn >= gap() && (top === Infinity || top > gateH * 0.35) && live.length < 6) { spawn(); sinceSpawn = 0; }
      const act = active();
      for (const g of gates) {
        if (g.solved || g.dead) continue;
        g.y += speed * ease * dt;
        g.el.style.transform = `translate3d(0,${g.y.toFixed(1)}px,0)`;
        g.el.classList.toggle('lr-active', g === act);
        if (g.y + gateH >= laneH) crash(g);
      }
      for (let i = gates.length - 1; i >= 0; i--) if ((gates[i].solved || gates[i].dead) && !gates[i].el.isConnected) gates.splice(i, 1);
    }
    raf = requestAnimationFrame(frame);
  }

  function setPaused(p) {
    if (over) return;
    paused = p; overlay.hidden = !p; last = 0;
    pauseBtn.replaceChildren(icon(p ? 'player-play' : 'player-pause')); pauseBtn.setAttribute('aria-label', p ? 'Resume' : 'Pause');
    if (p) overlay.querySelector('button')?.focus({ preventScroll: true });
  }
  const onVis = () => { if (document.hidden && !over) setPaused(true); };
  const onKey = e => {
    if (over || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest?.('input, textarea, select')) return;
    const k = e.key.toLowerCase();
    if (k === 'p' || k === 'escape') { e.preventDefault(); setPaused(!paused); return; }
    if (paused) return;
    if (['1', 'a', 'arrowleft', 'j'].includes(k)) { e.preventDefault(); flipActive(0); }
    else if (['2', 's', 'arrowright', 'k'].includes(k)) { e.preventDefault(); flipActive(1); }
  };
  document.addEventListener('visibilitychange', onVis);
  document.addEventListener('keydown', onKey);
  const cleanup = () => { over = true; cancelAnimationFrame(raf); ro.disconnect(); clearTimeout(tip._t); document.removeEventListener('visibilitychange', onVis); document.removeEventListener('keydown', onKey); };

  function finish() {
    cleanup();
    const isBest = G.bestStat('logicRush', score);
    const xp = Math.min(25, Math.floor(score / 20));
    store.update(s => { s.stats ||= {}; s.stats.logicRushLast = todayKey(); s.xp += xp; });
    G.noteArcade();
    if (isBest && score > 0) { sfx.level(); confetti(140); } else sfx.done();
    const btn = h('button', { class: 'btn primary', onclick: again }, icon('refresh'), 'Play again');
    stage.replaceChildren(h('div', { class: 'center stack arcade-start' },
      h('div', { class: 'game-ico big' }, icon(isBest && score > 0 ? 'trophy' : 'flag')),
      h('h1', {}, `${score} points`),
      h('p', { class: 'muted' }, isBest && score > 0 ? 'New personal best!' : `Best: ${store.get().stats?.logicRush || 0}`),
      h('p', { class: 'muted small' }, `${solved} gates solved · ${Math.round(t)} seconds${xp ? ` · +${xp} XP` : ''}`),
      h('div', { class: 'row center' }, btn, h('a', { class: 'btn', href: '#/play' }, 'Back to Play'))));
    setTimeout(() => btn.focus({ preventScroll: true }), 30);
  }

  measure();
  raf = requestAnimationFrame(frame);
  return cleanup;
}
