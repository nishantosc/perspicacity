// PID drone hover: tune P, I and D to hold a drone at 5 m against gravity, gusts and a noisy altimeter.
// An optional Kalman filter blends a motion model with the noisy altimeter, which calms the D term.
export const meta = { id: 'drone-hover', title: 'Hold the hover: PID and a Kalman filter' };

const G = 9.81, MASS = 1, DRAG = 1.0, TAU = 0.08, TMAX = 25;
const DT = 0.01, CTRL_EVERY = 2, T_END = 15, T_GUST = 7, TARGET = 5;
const GUSTS = [[7.0, 0.6, 3], [9.5, 0.6, -3.5], [12.0, 0.5, 2.5]]; // start, duration, force in newtons (+ up)

const CSS = `
.dh [hidden]{display:none!important}
.dh .dh-step{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
.dh .dh-step p{margin:0 0 .4rem}.dh .dh-step p:last-child{margin:0}
.dh canvas{width:100%;height:auto;display:block;border-radius:var(--radius);background:var(--surface-2);touch-action:manipulation}
.dh .dh-sliders{display:grid;grid-template-columns:1fr;gap:.35rem .9rem}
@media (min-width:600px){.dh .dh-sliders{grid-template-columns:1fr 1fr 1fr}}
.dh .dh-sl label{display:flex;justify-content:space-between;font-size:.86rem;gap:.5rem}
.dh .dh-sl input{width:100%}
.dh .dh-check{display:flex;gap:.4rem;align-items:center;font-size:.86rem;min-height:36px}
.dh .dh-check input{width:1.15rem;height:1.15rem;accent-color:var(--accent)}
.dh .dh-score{display:grid;grid-template-columns:repeat(2,1fr);gap:.5rem}
@media (min-width:600px){.dh .dh-score{grid-template-columns:repeat(4,1fr)}}
.dh .dh-m{background:var(--surface-2);border-radius:var(--radius);padding:.5rem .65rem;font-size:.8rem}
.dh .dh-m b{display:block;font-size:1.15rem;font-variant-numeric:tabular-nums}
.dh .dh-goal{border:1px dashed var(--border);border-radius:var(--radius);padding:.6rem .8rem;font-size:.88rem}
.dh .dh-goal ul{margin:.3rem 0 0;padding-left:1.1rem}
.dh .dh-goal li.ok{color:var(--good)}
.dh .dh-big{font-size:1.6rem;font-weight:700;font-variant-numeric:tabular-nums}
.dh .dh-win{background:var(--accent-soft);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
`;

function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function gauss(rnd) { let u = 0, v = 0; while (u === 0) u = rnd(); v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

// Runs one 15-second flight. Pure function, so it can be tested outside the browser.
export function simulate(gains, opts = {}, seed = 1) {
  const { kp, ki, kd } = gains;
  const gusts = opts.gusts !== false, noisy = opts.noise !== false, useKf = !!opts.kalman;
  const sigma = noisy ? 0.04 : 0.002;
  const rnd = mulberry32(seed);
  let h = 0, v = 0, T = 0, cmd = 0, integ = 0, prevMeas = 0, turb = 0;
  // Kalman filter state: height, vertical speed, and their covariance.
  let xh = 0, xv = 0, P00 = 1, P01 = 0, P11 = 1;
  const q = 6, R = sigma * sigma;
  let meas = 0, crashed = false, flewAway = false, sumDcmd = 0, nCtrl = 0, lastCmd = 0;
  const out = { t: [], h: [], z: [], est: [], cmd: [] };
  const steps = Math.round(T_END / DT), dtc = DT * CTRL_EVERY;
  for (let i = 0; i <= steps; i++) {
    const t = i * DT;
    if (i % CTRL_EVERY === 0) {
      meas = h + gauss(rnd) * sigma;
      let hHat, vHat;
      if (useKf) {
        const a = cmd / MASS - G;
        xh += xv * dtc + 0.5 * a * dtc * dtc; xv += a * dtc;
        const d2 = dtc * dtc, d3 = d2 * dtc, d4 = d3 * dtc;
        const n00 = P00 + 2 * dtc * P01 + d2 * P11 + q * d4 / 4;
        const n01 = P01 + dtc * P11 + q * d3 / 2;
        const n11 = P11 + q * d2;
        P00 = n00; P01 = n01; P11 = n11;
        const S = P00 + R, k0 = P00 / S, k1 = P01 / S, y = meas - xh;
        xh += k0 * y; xv += k1 * y;
        P11 = P11 - k1 * P01; P01 = P01 - k0 * P01; P00 = P00 - k0 * P00;
        hHat = xh; vHat = xv;
      } else {
        hHat = meas; vHat = i === 0 ? 0 : (meas - prevMeas) / dtc;
      }
      prevMeas = meas;
      const e = TARGET - hHat;
      integ += e * dtc;
      if (ki > 0) { const lim = 15 / ki; integ = Math.max(-lim, Math.min(lim, integ)); } else integ = 0;
      cmd = Math.max(0, Math.min(TMAX, kp * e + ki * integ - kd * vHat));
      if (i > 0) { sumDcmd += Math.abs(cmd - lastCmd); nCtrl++; }
      lastCmd = cmd;
      if (i % 4 === 0) { out.t.push(t); out.h.push(h); out.z.push(meas); out.est.push(hHat); out.cmd.push(cmd); }
    }
    T += (cmd - T) * DT / TAU;
    let F = T - MASS * G - DRAG * v;
    if (gusts) {
      for (const [s, d, f] of GUSTS) if (t >= s && t < s + d) F += f;
      turb += (gauss(rnd) * 0.8 - turb) * 0.05; if (t > 1) F += turb;
    }
    v += F / MASS * DT; h += v * DT;
    if (h <= 0) { if (v < -4 && t > 0.5) crashed = true; h = 0; if (v < 0) v = 0; }
    if (h > 14) flewAway = true;
    if (crashed || flewAway) { out.t.push(t); out.h.push(h); out.z.push(meas); out.est.push(h); out.cmd.push(cmd); break; }
  }
  return { ...out, ...score(out, crashed, flewAway, nCtrl ? sumDcmd / nCtrl : 0) };
}

function score(o, crashed, flewAway, chatter) {
  if (crashed || flewAway) return { crashed, flewAway, settle: null, overshoot: null, wobble: null, sag: null, chatter, score: 0 };
  let settle = T_GUST, overshoot = 0, se = 0, n = 0, sag = 0, nb = 0;
  for (let i = o.t.length - 1; i >= 0; i--) {
    if (o.t[i] >= T_GUST) continue;
    if (Math.abs(o.h[i] - TARGET) > 0.25) break;
    settle = o.t[i];
  }
  for (let i = 0; i < o.t.length; i++) {
    const t = o.t[i], e = o.h[i] - TARGET;
    if (t < T_GUST) { overshoot = Math.max(overshoot, e); if (t > 5) { sag += e; nb++; } }
    else { se += e * e; n++; }
  }
  const wobble = n ? Math.sqrt(se / n) : 1;
  sag = nb ? sag / nb : 0;
  let s = 100 - 5 * settle - 25 * Math.max(0, overshoot - 0.15) - 40 * Math.max(0, wobble - 0.05) - Math.min(30, Math.max(0, chatter - 0.5) * 6);
  s = Math.max(0, Math.min(100, Math.round(s)));
  return { crashed, flewAway, settle, overshoot, wobble, sag, chatter, score: s };
}

function h(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

export function mount(root, ctx = {}) {
  const style = h('style'); style.textContent = CSS;
  const box = h('div', 'dh stack'); box.append(style); root.append(box);
  let alive = true, raf = 0, doneCalled = false, result = null, playIdx = 0, playStart = 0;
  const goals = { flew: false, sixty: false, eighty: false };
  const gains = { kp: 4, ki: 0, kd: 0 };
  const opts = { gusts: true, noise: true, kalman: false };

  const step = h('div', 'dh-step');
  step.append(h('p', '', 'Your drone must climb from the ground and hold 5 m. The flight computer reads a noisy altimeter and sets the motor thrust with a PID controller. After 7 seconds the gusts arrive.'));
  step.append(h('p', '', 'Start with P only and press Fly. Then add I and D, and try the Kalman filter.'));
  const cv = h('canvas'); cv.width = 720; cv.height = 340; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Drone height over time compared with the 5 metre target');
  const sliders = h('div', 'dh-sliders');
  const defs = [['kp', 'P (react to the error now)', 0, 20, 0.5], ['ki', 'I (fix the error that lingers)', 0, 10, 0.25], ['kd', 'D (brake on fast changes)', 0, 10, 0.25]];
  const inputs = {};
  for (const [k, label, min, max, st] of defs) {
    const w = h('div', 'dh-sl'); const lab = h('label'); const val = h('span', 'mono', String(gains[k]));
    lab.append(h('span', '', label), val);
    const inp = h('input', 'slider'); inp.type = 'range'; inp.min = min; inp.max = max; inp.step = st; inp.value = gains[k];
    inp.setAttribute('aria-label', label);
    inp.addEventListener('input', () => { gains[k] = +inp.value; val.textContent = (+inp.value).toFixed(st < 1 ? 2 : 1).replace(/\.?0+$/, '') || '0'; });
    w.append(lab, inp); sliders.append(w); inputs[k] = [inp, val];
  }
  const checks = h('div', 'row');
  for (const [k, label] of [['gusts', 'Gusts'], ['noise', 'Noisy altimeter'], ['kalman', 'Kalman filter']]) {
    const l = h('label', 'dh-check'); const c = h('input'); c.type = 'checkbox'; c.checked = opts[k];
    c.addEventListener('change', () => { opts[k] = c.checked; });
    l.append(c, h('span', '', label)); checks.append(l);
  }
  const row = h('div', 'row');
  const fly = h('button', 'btn primary', 'Fly'); fly.type = 'button';
  const skip = h('button', 'btn', 'Skip to result'); skip.type = 'button'; skip.disabled = true;
  const presets = [['P only', { kp: 4, ki: 0, kd: 0 }], ['PI', { kp: 4, ki: 2, kd: 0 }], ['PID', { kp: 6, ki: 2, kd: 3 }]];
  row.append(fly, skip);
  const prow = h('div', 'row');
  prow.append(h('span', 'muted', 'Presets:'));
  for (const [name, g] of presets) {
    const b = h('button', 'btn', name); b.type = 'button';
    b.addEventListener('click', () => { for (const k in g) { gains[k] = g[k]; inputs[k][0].value = g[k]; inputs[k][1].textContent = String(g[k]); } });
    prow.append(b);
  }
  const scoreBox = h('div', 'dh-score');
  const verdict = h('div', 'dh-step'); verdict.hidden = true;
  const goal = h('div', 'dh-goal');
  const win = h('div', 'dh-win'); win.hidden = true;
  box.append(step, cv, sliders, checks, row, prow, verdict, scoreBox, goal, win);

  const css = n => getComputedStyle(box).getPropertyValue(n).trim() || '#888';
  const g2d = cv.getContext('2d');

  function draw(upto) {
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.max(280, Math.round(cv.clientWidth || 480)), H = Math.round(Math.min(340, Math.max(240, W * 0.6))), c = g2d;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    const colW = Math.round(Math.min(150, W * 0.3)), top = 16, bot = H - 30, hMax = 10;
    const y = m => bot - (bot - top) * Math.min(hMax, Math.max(0, m)) / hMax;
    const text = css('--text'), muted = css('--muted'), border = css('--border'), accent = css('--accent'), good = css('--good'), warn = css('--warn'), bad = css('--bad');
    c.font = '12px system-ui,sans-serif'; c.lineWidth = 1;
    // grid lines
    for (let m = 0; m <= hMax; m += 2) {
      c.strokeStyle = border; c.globalAlpha = .7; c.beginPath(); c.moveTo(34, y(m)); c.lineTo(W - 8, y(m)); c.stroke(); c.globalAlpha = 1;
      c.fillStyle = muted; c.textAlign = 'right'; c.fillText(m + ' m', 30, y(m) + 4);
    }
    // target band
    c.fillStyle = good; c.globalAlpha = .15; c.fillRect(34, y(TARGET + 0.25), W - 42, y(TARGET - 0.25) - y(TARGET + 0.25)); c.globalAlpha = 1;
    c.strokeStyle = good; c.setLineDash([6, 5]); c.beginPath(); c.moveTo(34, y(TARGET)); c.lineTo(W - 8, y(TARGET)); c.stroke(); c.setLineDash([]);
    // plot area
    const x0 = colW + 20, x1 = W - 12, xs = t => x0 + (x1 - x0) * t / T_END;
    c.fillStyle = muted; c.textAlign = 'center';
    for (let t = 0; t <= T_END; t += 5) c.fillText(t + ' s', xs(t), H - 10);
    c.strokeStyle = warn; c.setLineDash([3, 4]); c.beginPath(); c.moveTo(xs(T_GUST), top); c.lineTo(xs(T_GUST), bot); c.stroke(); c.setLineDash([]);
    c.fillStyle = warn; c.textAlign = 'left'; c.fillText('gusts', xs(T_GUST) + 4, top + 12);
    let hNow = 0, tNow = 0, cmdNow = 0;
    if (result) {
      const n = Math.min(upto, result.t.length);
      if (opts.noise || result.noise) {
        c.fillStyle = muted; c.globalAlpha = .5;
        for (let i = 0; i < n; i += 2) c.fillRect(xs(result.t[i]) - 1, y(result.z[i]) - 1, 2, 2);
        c.globalAlpha = 1;
      }
      c.strokeStyle = accent; c.lineWidth = 2.5; c.beginPath();
      for (let i = 0; i < n; i++) { const X = xs(result.t[i]), Y = y(result.h[i]); i ? c.lineTo(X, Y) : c.moveTo(X, Y); }
      c.stroke(); c.lineWidth = 1;
      if (n) { hNow = result.h[n - 1]; tNow = result.t[n - 1]; cmdNow = result.cmd[n - 1]; }
    }
    // drone column
    const cx = 34 + (colW - 34) / 2 + 10, dy = y(hNow);
    c.fillStyle = css('--surface'); c.globalAlpha = .6; c.fillRect(40, top, colW - 10, bot - top); c.globalAlpha = 1;
    // thrust flame proportional to command
    const fl = 6 + 26 * cmdNow / TMAX;
    c.fillStyle = warn; c.globalAlpha = .7;
    for (const dx of [-26, 26]) { c.beginPath(); c.moveTo(cx + dx - 5, dy + 6); c.lineTo(cx + dx + 5, dy + 6); c.lineTo(cx + dx, dy + 6 + fl); c.closePath(); c.fill(); }
    c.globalAlpha = 1;
    c.fillStyle = result && (result.crashed || result.flewAway) && tNow >= result.t[result.t.length - 1] ? bad : text;
    c.fillRect(cx - 30, dy - 4, 60, 8); c.fillRect(cx - 10, dy - 10, 20, 8);
    c.strokeStyle = text; c.lineWidth = 3;
    for (const dx of [-26, 26]) { c.beginPath(); c.moveTo(cx + dx - 14, dy - 8); c.lineTo(cx + dx + 14, dy - 8); c.stroke(); }
    c.lineWidth = 1;
    c.fillStyle = text; c.textAlign = 'center'; c.fillText(hNow.toFixed(2) + ' m', cx, bot + 18);
  }

  function metric(label, value, note) { const m = h('div', 'dh-m'); m.append(h('span', 'muted', label), h('b', '', value)); if (note) m.append(h('span', 'muted', note)); return m; }
  function showResult() {
    const r = result; scoreBox.textContent = '';
    verdict.hidden = false; verdict.textContent = '';
    if (r.crashed || r.flewAway) {
      verdict.append(h('p', '', r.crashed ? 'Crash! The drone hit the ground hard. With too little P or I the motors never make enough thrust to beat gravity, and big swings can slam it down.' : 'Fly-away! The drone shot off the top of the screen. Big gains with no D overshoot wildly and can make the loop unstable.'));
      scoreBox.append(metric('Score', '0'));
    } else {
      scoreBox.append(metric('Score', String(r.score), 'out of 100'), metric('Settled after', r.settle >= T_GUST ? 'never' : r.settle.toFixed(1) + ' s'), metric('Overshoot', r.overshoot.toFixed(2) + ' m'), metric('Wobble in gusts', r.wobble.toFixed(2) + ' m'));
      const tips = [];
      if (r.sag < -0.15) tips.push(`The drone hangs about ${(-r.sag).toFixed(1)} m below the target. P only makes thrust when there is an error, and holding up against gravity needs thrust, so some error always remains. The I term adds up that lingering error until it is gone.`);
      if (r.overshoot > 0.5) tips.push('It overshoots and swings. Add D: it reacts to how fast the height is changing and brakes before the target.');
      if (r.chatter > 1.5) tips.push(opts.kalman ? 'The motors are still chattering. Try a little less D.' : `The motors are chattering (average jump ${r.chatter.toFixed(1)} N per update). The D term takes the slope of a noisy altimeter, which turns small noise into big thrust jumps. Switch on the Kalman filter: it blends a physics prediction with the measurements and gives a much smoother speed estimate.`);
      if (r.settle >= T_GUST && r.sag >= -0.15 && r.overshoot <= 0.5) tips.push('It never stays within 25 cm of the target before the gusts. More P makes it respond faster.');
      if (!tips.length) tips.push(r.score >= 80 ? 'Beautiful hover: quick to settle, little overshoot, steady in the gusts, calm motors.' : 'Close. Nudge the gains to settle faster and wobble less.');
      for (const t of tips) verdict.append(h('p', '', t));
      if (opts.noise) scoreBox.append(metric('Motor chatter', r.chatter.toFixed(1) + ' N', 'per update'));
    }
    goals.flew = true;
    if (!r.crashed && !r.flewAway && r.score >= 60) goals.sixty = true;
    if (!r.crashed && !r.flewAway && r.score >= 80 && opts.gusts && opts.noise) goals.eighty = true;
    renderGoals();
  }
  function renderGoals() {
    goal.textContent = ''; goal.append(h('strong', '', 'Goals'));
    const ul = h('ul');
    [[goals.flew, 'Make a flight'], [goals.sixty, 'Score 60 or more'], [goals.eighty, 'Score 80 or more with gusts and the noisy altimeter on']]
      .forEach(([ok, t]) => ul.append(h('li', ok ? 'ok' : '', (ok ? 'Done: ' : '') + t)));
    goal.append(ul);
    if (goals.eighty && !doneCalled) {
      doneCalled = true; win.hidden = false;
      win.textContent = 'Nicely tuned. Real flight controllers do exactly this, hundreds of times a second: P to react, I to cancel steady forces like gravity, D to damp, and a state estimator such as a Kalman filter so the controller acts on a clean estimate instead of raw sensor noise.';
      try { ctx.done && ctx.done(); } catch (e) { /* ignore */ }
    }
  }

  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; skip.disabled = true; fly.disabled = false; }
  function tick(now) {
    if (!alive) return;
    const t = (now - playStart) / 1000 * 2; // play back at double speed
    while (playIdx < result.t.length && result.t[playIdx] <= t) playIdx++;
    draw(playIdx);
    if (playIdx >= result.t.length) { stop(); showResult(); return; }
    raf = requestAnimationFrame(tick);
  }
  fly.addEventListener('click', () => {
    stop();
    result = simulate({ ...gains }, { ...opts }, (Math.random() * 1e9) | 0);
    result.noise = opts.noise;
    verdict.hidden = true; scoreBox.textContent = '';
    playIdx = 0; playStart = performance.now(); fly.disabled = true; skip.disabled = false;
    if (document.documentElement.classList.contains('reduce-motion')) { playIdx = result.t.length; draw(playIdx); stop(); showResult(); return; }
    raf = requestAnimationFrame(tick);
  });
  skip.addEventListener('click', () => { if (!result) return; stop(); playIdx = result.t.length; draw(playIdx); showResult(); });

  draw(0); renderGoals();
  return () => { alive = false; if (raf) cancelAnimationFrame(raf); raf = 0; box.remove(); };
}
