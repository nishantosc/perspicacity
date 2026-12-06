// Gravity slingshot: launch a probe from Earth's orbit. The Sun, Mars and Jupiter all pull on it
// (the probe is integrated step by step; the planets move on fixed circular orbits).
// Swinging behind a moving planet steals some of its orbital speed: a gravity assist.
export const meta = { id: 'gravity-slingshot', title: 'Gravity slingshot' };

// Units: Sun's GM = 1, Earth's orbit radius = 1, Earth's orbital speed = 1 (29.8 km/s).
const KMS = 29.8;
const DT = 0.004, TMAX = 45;
const PLANETS = {
  mars: { r: 1.524, mu: 0.0002, crash: 0.02, size: 5, color: '--bad', label: 'Mars' },
  jupiter: { r: 3.0, mu: 0.01, crash: 0.045, size: 10, color: '--warn', label: 'Jupiter' },
};
export const LEVELS = [
  { name: 'Hit Mars', goal: 'mars', phase: { mars: 0.77, jupiter: 2.6 }, budget: 0.2, view: 2.0,
    text: 'Fly to Mars. It is moving, so aim for where it will be, not where it is. Drag from Earth (or use the sliders) to set direction and launch speed, then Launch.' },
  { name: 'Reach the outer ring', goal: 'ring', ring: 5, phase: { mars: 2.0, jupiter: 1.6 }, budget: 0.26,
    text: 'Reach the dashed ring far beyond Jupiter. Going straight there needs about 8.7 km/s of extra speed, but your budget is only 7.7. Swing close behind Jupiter to borrow some of its speed.' },
  { name: 'Leave the Solar System', goal: 'escape', phase: { mars: 4.0, jupiter: 1.4 }, budget: 0.36,
    text: 'Escape the Sun for good, like Voyager. A direct escape needs about 12.3 km/s; your budget is 10.7. Use Jupiter as a slingshot.' },
];

const CSS = `
.gs [hidden]{display:none!important}
.gs .gs-step{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
.gs .gs-step p{margin:0 0 .4rem}.gs .gs-step p:last-child{margin:0}
.gs .gs-levels{display:flex;flex-wrap:wrap;gap:.4rem}
.gs .gs-lvl[aria-pressed=true]{border-color:var(--accent);box-shadow:0 0 0 2px var(--accent-soft)}
.gs .gs-lvl .st{color:var(--warn);margin-left:.3rem}
.gs canvas{display:block;width:100%;max-width:560px;margin:0 auto;border-radius:var(--radius);touch-action:none;background:var(--surface-2)}
.gs .gs-lab{display:flex;justify-content:space-between;gap:.5rem;font-size:.85rem}
.gs .gs-lab b.over{color:var(--bad)}
.gs .gs-hud{display:grid;grid-template-columns:repeat(3,1fr);gap:.4rem}
.gs .gs-stat{background:var(--surface-2);border-radius:var(--radius);padding:.45rem .55rem;font-size:.75rem;color:var(--muted)}
.gs .gs-stat b{display:block;font-size:1.05rem;color:var(--text);font-variant-numeric:tabular-nums}
.gs .gs-res{border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem;border:1px solid var(--border)}
.gs .gs-res.win{background:var(--accent-soft);border-color:var(--good)}
.gs .gs-res p{margin:0 0 .4rem}.gs .gs-res p:last-child{margin:0}
`;
function h(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function btn(text, cls = 'btn') { const b = h('button', cls, text); b.type = 'button'; return b; }

function planetPos(name, phase, t) {
  const P = PLANETS[name], w = Math.pow(P.r, -1.5), a = phase + w * t;
  return [P.r * Math.cos(a), P.r * Math.sin(a), -P.r * w * Math.sin(a), P.r * w * Math.cos(a)];
}
// A probe in flight. step() advances one leapfrog step and returns an outcome or null.
export function makeFlight(level, angDeg, dv) {
  const L = LEVELS[level], a = angDeg * Math.PI / 180;
  // Earth at (1,0) moving (0,1). Angle 0 = straight along Earth's motion; positive = outward.
  const st = { x: 1, y: 0, vx: dv * Math.sin(a), vy: 1 + dv * Math.cos(a), t: 0, minJ: 99, jSide: 0, vBeforeJ: 0, vAfterJ: 0, nearJ: false };
  function acc(x, y, t) {
    const r2 = x * x + y * y, r = Math.sqrt(r2);
    let ax = -x / (r2 * r), ay = -y / (r2 * r);
    const d = {};
    for (const n in PLANETS) {
      const [px, py] = planetPos(n, L.phase[n], t);
      const dx = x - px, dy = y - py, q2 = dx * dx + dy * dy + 1e-5, q = Math.sqrt(q2);
      ax -= PLANETS[n].mu * dx / (q2 * q); ay -= PLANETS[n].mu * dy / (q2 * q);
      d[n] = q;
    }
    return { ax, ay, r, d };
  }
  let A = acc(st.x, st.y, 0);
  st.step = () => {
    st.vx += A.ax * DT / 2; st.vy += A.ay * DT / 2;
    st.x += st.vx * DT; st.y += st.vy * DT; st.t += DT;
    A = acc(st.x, st.y, st.t);
    st.vx += A.ax * DT / 2; st.vy += A.ay * DT / 2;
    const r = A.r, v = Math.hypot(st.vx, st.vy);
    if (A.d.jupiter < 0.5) { if (!st.nearJ) { st.nearJ = true; st.vBeforeJ = v; } }
    else if (st.nearJ && !st.vAfterJ) st.vAfterJ = v;
    if (A.d.jupiter < st.minJ) st.minJ = A.d.jupiter;
    st.r = r; st.v = v; st.E = v * v / 2 - 1 / r;
    if (A.d.jupiter < PLANETS.jupiter.crash) return 'crash-jupiter';
    if (A.d.mars < PLANETS.mars.crash + (L.goal === 'mars' ? 0.05 : 0)) return L.goal === 'mars' ? 'win' : 'crash-mars';
    if (r < 0.1) return 'sun';
    if (L.goal === 'ring' && r >= L.ring) return 'win';
    if (L.goal === 'escape' && st.E > 0 && r > 4.5) return 'win';
    if (r > 9) return 'lost';
    if (st.t >= TMAX) return 'time';
    return null;
  };
  return st;
}
export function simulate(level, angDeg, dv) {
  const f = makeFlight(level, angDeg, dv);
  let out = null; while (!out) out = f.step();
  return { out, f };
}

export function mount(root, ctx = {}) {
  const style = h('style'); style.textContent = CSS;
  const box = h('div', 'gs stack'); box.append(style); root.append(box);
  let alive = true, raf = 0, doneCalled = false;
  const stars = [0, 0, 0];
  let lvl = 0, flight = null, path = [], trails = [], ang = 0, dv = 0.15, dragging = false, result = null;

  const levels = h('div', 'gs-levels');
  const lvlBtns = LEVELS.map((L, i) => { const b = btn('', 'btn small gs-lvl'); b.addEventListener('click', () => { if (!flight) setLevel(i); }); levels.append(b); return b; });
  const step = h('div', 'gs-step');
  const cv = h('canvas'); cv.setAttribute('aria-label', 'Solar system map. Drag from Earth to aim.');
  const hud = h('div', 'gs-hud');
  function slider(min, max, val, stp) { const x = h('input', 'slider'); x.type = 'range'; x.min = min; x.max = max; x.step = stp; x.value = val; return x; }
  const aS = slider(-90, 90, 0, 1), vS = slider(0.05, 0.45, 0.15, 0.005);
  const aLab = h('div', 'gs-lab'), vLab = h('div', 'gs-lab');
  const aVal = h('b', 'mono'), vVal = h('b', 'mono');
  aLab.append(h('span', '', 'Direction (0 = along Earth\'s motion, + = outward)'), aVal);
  vLab.append(h('span', '', 'Launch speed (fuel)'), vVal);
  const row = h('div', 'row');
  const launch = btn('Launch', 'btn primary'), abort = btn('Abort'), clearB = btn('Clear trails'), hint = btn('Hint');
  row.append(launch, abort, clearB, hint);
  const res = h('div', 'gs-res'); res.hidden = true;
  box.append(levels, step, cv, hud, aLab, aS, vLab, vS, row, res);

  // ---- canvas sizing
  let W = 340, dpr = 1, scale = 1;
  const viewOf = () => LEVELS[lvl].view || 5.6;
  function size() {
    const w = Math.min(560, box.clientWidth || 340);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = w; cv.width = Math.round(w * dpr); cv.height = Math.round(w * dpr); cv.style.height = w + 'px';
    scale = (w / 2) / viewOf();
    draw();
  }
  const toPx = (x, y) => [W / 2 + x * scale, W / 2 - y * scale];
  const css = n => getComputedStyle(box).getPropertyValue(n).trim() || '#888';

  function renderLevels() {
    lvlBtns.forEach((b, i) => {
      b.textContent = `${i + 1}. ${LEVELS[i].name}`;
      if (stars[i]) b.append(h('span', 'st', '★'.repeat(stars[i])));
      b.setAttribute('aria-pressed', String(i === lvl));
    });
  }
  function setLevel(i) {
    lvl = i; trails = []; path = []; result = null; res.hidden = true;
    ang = 0; dv = i === 0 ? 0.15 : 0.22; aS.value = ang; vS.value = dv;
    const L = LEVELS[lvl];
    step.textContent = '';
    step.append(h('p', '', L.text), h('p', 'muted', `Fuel budget: ${(L.budget * KMS).toFixed(1)} km/s. Spend less for more stars. (Distances and masses are squashed to fit the screen.)`));
    renderLevels(); syncLabels(); size();
  }
  function syncLabels() {
    aVal.textContent = `${ang > 0 ? '+' : ''}${ang}°`;
    vVal.textContent = `${(dv * KMS).toFixed(1)} km/s`;
    vVal.classList.toggle('over', dv > LEVELS[lvl].budget + 1e-9);
    hud.textContent = '';
    const f = flight;
    const items = f ? [['time', `${(f.t / (2 * Math.PI)).toFixed(1)} yr`], ['speed', `${(f.v * KMS).toFixed(1)} km/s`], ['from Sun', `${f.r.toFixed(2)} AU`]]
      : [['fuel used', `${(dv * KMS).toFixed(1)} km/s`], ['budget', `${(LEVELS[lvl].budget * KMS).toFixed(1)} km/s`], ['attempts', String(trails.length)]];
    for (const [lab, val] of items) { const d = h('div', 'gs-stat'); d.append(h('b', '', val), document.createTextNode(lab)); hud.append(d); }
  }

  function draw() {
    const g = cv.getContext('2d'); if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, W);
    const C = { text: css('--text'), muted: css('--muted'), border: css('--border'), accent: css('--accent'), warn: css('--warn'), bad: css('--bad'), good: css('--good') };
    const L = LEVELS[lvl];
    const t = flight ? flight.t : 0;
    // orbits
    g.lineWidth = 1; g.strokeStyle = C.border;
    for (const r of [1, PLANETS.mars.r, PLANETS.jupiter.r]) { g.beginPath(); g.arc(W / 2, W / 2, r * scale, 0, 7); g.stroke(); }
    if (L.goal === 'ring') { g.save(); g.setLineDash([6, 5]); g.lineWidth = 2.5; g.strokeStyle = C.good; g.beginPath(); g.arc(W / 2, W / 2, L.ring * scale, 0, 7); g.stroke(); g.restore(); }
    if (L.goal === 'escape') { g.save(); g.fillStyle = C.good; g.font = '600 11px system-ui,sans-serif'; g.textAlign = 'right'; g.fillText('escape: leave with speed to spare →', W - 8, 16); g.restore(); }
    // sun
    g.fillStyle = C.warn; g.beginPath(); g.arc(W / 2, W / 2, 7, 0, 7); g.fill();
    // trails of earlier attempts
    g.lineWidth = 1.2;
    trails.forEach((tr, k) => {
      g.globalAlpha = 0.25 + 0.15 * k / Math.max(1, trails.length);
      g.strokeStyle = tr.win ? C.good : C.muted; g.beginPath();
      tr.pts.forEach(([x, y], i) => { const [px, py] = toPx(x, y); i ? g.lineTo(px, py) : g.moveTo(px, py); }); g.stroke();
    });
    g.globalAlpha = 1;
    // planets
    for (const n in PLANETS) {
      const P = PLANETS[n], [x, y] = planetPos(n, L.phase[n], t), [px, py] = toPx(x, y);
      g.fillStyle = css(P.color); g.beginPath(); g.arc(px, py, P.size, 0, 7); g.fill();
      if ((n === 'mars' && L.goal === 'mars') || (n === 'jupiter' && L.goal !== 'mars')) {
        g.strokeStyle = css(P.color); g.globalAlpha = 0.5; g.beginPath(); g.arc(px, py, P.size + 6, 0, 7); g.stroke(); g.globalAlpha = 1;
        // motion arrow
        const [, , vx, vy] = planetPos(n, L.phase[n], t), k = 34 / Math.hypot(vx, vy);
        g.strokeStyle = css(P.color); g.lineWidth = 2; g.beginPath(); g.moveTo(px, py); g.lineTo(px + vx * k, py - vy * k); g.stroke(); g.lineWidth = 1.2;
      }
      g.fillStyle = C.muted; g.font = '11px system-ui,sans-serif'; g.textAlign = 'center'; g.fillText(P.label, px, py - P.size - 6);
    }
    // earth
    const [ex, ey] = toPx(Math.cos(t), Math.sin(t));
    g.fillStyle = C.accent; g.beginPath(); g.arc(ex, ey, 5, 0, 7); g.fill();
    g.fillStyle = C.muted; g.fillText('Earth', ex + 18, ey + 4);
    if (!flight) {
      // aim arrow from Earth's start position
      const a = ang * Math.PI / 180, [sx, sy] = toPx(1, 0);
      const len = 30 + dv * 260, dx = Math.sin(a) * len, dy = Math.cos(a) * len;
      g.strokeStyle = dv > L.budget + 1e-9 ? C.bad : C.accent; g.lineWidth = 3;
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + dx, sy - dy); g.stroke();
      const hx = sx + dx, hy = sy - dy, ah = Math.atan2(-dy, dx);
      g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx - 10 * Math.cos(ah - 0.4), hy - 10 * Math.sin(ah - 0.4)); g.lineTo(hx - 10 * Math.cos(ah + 0.4), hy - 10 * Math.sin(ah + 0.4)); g.closePath(); g.fillStyle = g.strokeStyle; g.fill();
      // short dotted preview of the first part of the path
      const f = makeFlight(lvl, ang, dv);
      g.setLineDash([2, 5]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(sx, sy);
      for (let i = 0; i < 260; i++) { if (f.step()) break; if (i % 4 === 0) { const [px, py] = toPx(f.x, f.y); g.lineTo(px, py); } }
      g.stroke(); g.setLineDash([]);
    }
    // live path
    if (path.length) {
      g.strokeStyle = result === 'win' ? C.good : C.text; g.lineWidth = 2; g.beginPath();
      path.forEach(([x, y], i) => { const [px, py] = toPx(x, y); i ? g.lineTo(px, py) : g.moveTo(px, py); }); g.stroke();
      const [x, y] = path[path.length - 1], [px, py] = toPx(x, y);
      g.fillStyle = C.text; g.beginPath(); g.arc(px, py, 3.5, 0, 7); g.fill();
    }
  }

  // ---- aiming by drag
  function aimFrom(e) {
    const rect = cv.getBoundingClientRect();
    const mx = (e.clientX - rect.left) * (W / rect.width), my = (e.clientY - rect.top) * (W / rect.width);
    const [sx, sy] = toPx(1, 0);
    const dx = mx - sx, dy = sy - my;
    const len = Math.hypot(dx, dy);
    if (len < 8) return;
    let a = Math.round(Math.atan2(dx, dy) * 180 / Math.PI);
    a = Math.max(-90, Math.min(90, a));
    ang = a; dv = Math.max(0.05, Math.min(0.45, Math.round((len - 30) / 260 / 0.005) * 0.005));
    aS.value = ang; vS.value = dv; syncLabels(); draw();
  }
  const onDown = e => { if (flight) return; dragging = true; try { cv.setPointerCapture(e.pointerId); } catch (_) {} aimFrom(e); };
  const onMove = e => { if (dragging) aimFrom(e); };
  const onUp = () => { dragging = false; };
  cv.addEventListener('pointerdown', onDown); cv.addEventListener('pointermove', onMove);
  cv.addEventListener('pointerup', onUp); cv.addEventListener('pointercancel', onUp);
  aS.addEventListener('input', () => { if (flight) return; ang = +aS.value; syncLabels(); draw(); });
  vS.addEventListener('input', () => { if (flight) return; dv = +vS.value; syncLabels(); draw(); });

  launch.addEventListener('click', () => {
    if (flight) return;
    flight = makeFlight(lvl, ang, dv); path = [[1, 0]]; result = null; res.hidden = true;
    launch.disabled = true; aS.disabled = vS.disabled = true;
    let n = 0;
    const frame = () => {
      raf = 0; if (!alive) return;
      let out = null;
      for (let i = 0; i < 30 && !out; i++) { out = flight.step(); if (++n % 4 === 0) path.push([flight.x, flight.y]); }
      path.push([flight.x, flight.y]);
      syncLabels(); draw();
      if (out) end(out); else raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  });
  abort.addEventListener('click', () => { if (flight) end('abort'); });
  clearB.addEventListener('click', () => { if (!flight) { trails = []; path = []; syncLabels(); draw(); } });
  hint.addEventListener('click', () => {
    const tips = [
      'Mars is slower than Earth but has a head start. The cheapest route is a gentle push straight ahead (direction 0, about 3 km/s): the probe swings out on a half-ellipse and meets Mars on the far side of the Sun, eight or so months later.',
      'Aim nearly straight ahead with around 6 to 7.5 km/s. You want to arrive just behind Jupiter (on the side it is moving away from) so its pull drags you forward. Use the trails to adjust a degree at a time.',
      'Aim a little outward (about +5° to +20°) with around 7.5 to 9.5 km/s, so you cross Jupiter\'s path just after it passes. Passing behind it bends your path forward and adds speed.',
    ];
    res.hidden = false; res.className = 'gs-res'; res.textContent = ''; res.append(h('p', '', 'Hint: ' + tips[lvl]));
  });

  function end(out) {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    const f = flight; flight = null;
    result = out;
    const sub = []; for (let i = 0; i < path.length; i += 2) sub.push(path[i]);
    trails.push({ pts: sub, win: out === 'win' }); if (trails.length > 5) trails.shift();
    launch.disabled = false; aS.disabled = vS.disabled = false;
    const L = LEVELS[lvl];
    const over = dv > L.budget + 1e-9;
    res.hidden = false; res.textContent = ''; res.className = 'gs-res';
    const ps = [];
    const gain = f.vAfterJ && f.vBeforeJ ? (f.vAfterJ - f.vBeforeJ) * KMS : 0;
    if (out === 'win' && !over) {
      const sc = dv <= L.budget * 0.85 ? 3 : dv <= L.budget * 0.93 ? 2 : 1;
      stars[lvl] = Math.max(stars[lvl], sc);
      res.className = 'gs-res win';
      ps.push(`Mission accomplished with ${(dv * KMS).toFixed(1)} km/s of fuel: ${'★'.repeat(sc)}${'☆'.repeat(3 - sc)}.`);
      if (gain > 0.3) ps.push(`Jupiter's flyby added about ${gain.toFixed(1)} km/s of speed for free. Jupiter lost a tiny, unmeasurable amount of orbital energy in return.`);
      if (lvl === 0) ps.push('You aimed at where Mars would be, months ahead. Real missions wait for these launch windows, which for Mars come about every 26 months.');
      if (sc < 3) ps.push('Try again with less fuel for more stars.');
      if (lvl >= 1 && !doneCalled) { doneCalled = true; ctx.done && ctx.done(); }
    } else if (out === 'win') {
      ps.push(`You made it, but used ${(dv * KMS).toFixed(1)} km/s, over the ${(L.budget * KMS).toFixed(1)} km/s budget. ${lvl ? 'Get Jupiter to do some of the work.' : 'Try a gentler launch.'}`);
    } else {
      const why = { 'crash-jupiter': 'The probe flew into Jupiter. Close passes give big boosts, but not that close.', 'crash-mars': 'The probe hit Mars.', sun: 'The probe fell into the Sun.', lost: 'The probe drifted off without reaching the goal.', time: 'Six years passed without reaching the goal.', abort: 'Mission aborted.' }[out];
      ps.push(why);
      if (L.goal !== 'mars' && f.minJ < 0.6 && out !== 'crash-jupiter' && out !== 'abort') {
        ps.push(gain > 0 ? `Your closest pass to Jupiter was ${f.minJ.toFixed(2)} AU and it gained you ${gain.toFixed(1)} km/s. Closer, or more from behind, gives more.` : `Your closest pass to Jupiter was ${f.minJ.toFixed(2)} AU, but you passed in front of it, so it slowed you down. Arrive a little later, behind it.`);
      } else if (L.goal !== 'mars' && out !== 'abort' && out !== 'crash-jupiter') ps.push(`You never got near Jupiter (closest ${f.minJ.toFixed(1)} AU). Adjust speed and direction so your path crosses its orbit when it is there.`);
    }
    ps.forEach(p => res.append(h('p', '', p)));
    if (out === 'win' && !over && lvl < LEVELS.length - 1) { const nx = btn('Next level', 'btn primary'); nx.addEventListener('click', () => setLevel(lvl + 1)); res.append(nx); }
    renderLevels(); syncLabels(); draw();
  }

  const onResize = () => { if (alive) size(); };
  window.addEventListener('resize', onResize);
  setLevel(0);
  size();
  return () => {
    alive = false; if (raf) cancelAnimationFrame(raf); raf = 0;
    window.removeEventListener('resize', onResize);
    box.remove();
  };
}
