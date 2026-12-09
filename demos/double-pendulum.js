// Double pendulum chaos: two identical double pendulums ("twins") start a hair apart.
// The learner sets the start, picks how tiny the nudge is, releases, and watches when
// the twins split. Three challenges turn the butterfly effect into a game.
export const meta = { id: 'double-pendulum', title: 'Chaos twins: the double pendulum' };

const G = 9.81;            // m/s^2; both arms are 1 m long, both bobs the same mass
const H = 1 / 600;         // s, integration step
const SPLIT = 0.5;         // m: twins count as "split" when their lower bobs are this far apart
const NUDGES = [1, 0.1, 0.01, 0.001, 0.0001];
const D = Math.PI / 180;

// State s = [theta1, theta2, omega1, omega2], angles from straight down.
function deriv([a, b, wa, wb]) {
  const d = a - b, den = 3 - Math.cos(2 * d);
  return [wa, wb,
    (-3 * G * Math.sin(a) - G * Math.sin(a - 2 * b) - 2 * Math.sin(d) * (wb * wb + wa * wa * Math.cos(d))) / den,
    (2 * Math.sin(d) * (2 * wa * wa + 2 * G * Math.cos(a) + wb * wb * Math.cos(d))) / den];
}
export function rk4(s, h) {
  const ad = (x, k, c) => x.map((v, i) => v + k[i] * c);
  const k1 = deriv(s), k2 = deriv(ad(s, k1, h / 2)), k3 = deriv(ad(s, k2, h / 2)), k4 = deriv(ad(s, k3, h));
  return s.map((v, i) => v + h / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
}
const tip = ([a, b]) => [Math.sin(a) + Math.sin(b), Math.cos(a) + Math.cos(b)];
const gapOf = (A, B) => { const p = tip(A), q = tip(B); return Math.hypot(p[0] - q[0], p[1] - q[1]); };
const fmtGap = m => m < 0.001 ? (m * 1e6).toFixed(m < 1e-5 ? 1 : 0) + ' µm' : m < 0.01 ? (m * 1000).toFixed(2) + ' mm' : m < 1 ? (m * 100).toFixed(1) + ' cm' : m.toFixed(2) + ' m';
const fmtNudge = n => n >= 1 ? '1°' : n + '°';

export function mount(el, ctx = {}) {
  const uid = 'dp' + Math.random().toString(36).slice(2, 8);
  const root = document.createElement('div');
  root.className = 'stack ' + uid;
  root.innerHTML = `
  <style>
    .${uid} canvas{display:block;width:100%;max-width:440px;margin:0 auto;border-radius:var(--radius);background:var(--surface-2);touch-action:none;cursor:grab}
    .${uid} .dp-step{background:var(--surface-2);border-radius:var(--radius);padding:.65rem .8rem;font-size:.92rem;min-height:3.2em}
    .${uid} .dp-ctrl{display:grid;grid-template-columns:1fr;gap:.35rem}
    .${uid} .dp-ctrl label{display:flex;justify-content:space-between;gap:.5rem;font-size:.88rem}
    .${uid} .dp-ctrl input{width:100%}
    .${uid} .dp-nudge{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center;font-size:.88rem}
    .${uid} .dp-nudge .chip{cursor:pointer;font:inherit;border:1px solid var(--border)}
    .${uid} .dp-nudge .chip[aria-pressed=true]{background:var(--accent);color:var(--bg);border-color:var(--accent)}
    .${uid} .dp-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:.4rem}
    .${uid} .dp-stat{background:var(--surface-2);border-radius:var(--radius);padding:.4rem .55rem;font-size:.8rem}
    .${uid} .dp-stat b{display:block;font-size:1.05rem;font-variant-numeric:tabular-nums}
    .${uid} svg{display:block;width:100%;height:auto;background:var(--surface-2);border-radius:var(--radius)}
    .${uid} .dp-goal{border:1px dashed var(--border);border-radius:var(--radius);padding:.6rem .8rem;font-size:.88rem}
    .${uid} .dp-goal ul{margin:.3rem 0 0;padding-left:1.1rem}
    .${uid} .dp-goal li.ok{color:var(--good)}
    .${uid} .dp-table{font-size:.85rem;border-collapse:collapse;width:100%}
    .${uid} .dp-table td,.${uid} .dp-table th{padding:.2rem .4rem;border-bottom:1px solid var(--border);text-align:left}
    .${uid} .dp-win{background:var(--accent-soft);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
    .${uid} [hidden]{display:none!important}
  </style>
  <canvas aria-label="Two double pendulums drawn on top of each other"></canvas>
  <div class="dp-step"></div>
  <div class="dp-stats">
    <div class="dp-stat">Time<b class="dp-t">0.0 s</b></div>
    <div class="dp-stat">Gap between twins<b class="dp-g">-</b></div>
    <div class="dp-stat">Status<b class="dp-s">ready</b></div>
  </div>
  <div class="row"><button type="button" class="btn primary dp-go">Release</button><button type="button" class="btn dp-reset">Reset to start</button></div>
  <div class="dp-ctrl">
    <label><span>Upper arm start angle</span><b class="mono dp-a1v"></b></label>
    <input class="slider dp-a1" type="range" min="-180" max="180" step="1" value="120">
    <label><span>Lower arm start angle</span><b class="mono dp-a2v"></b></label>
    <input class="slider dp-a2" type="range" min="-180" max="180" step="1" value="120">
  </div>
  <div class="dp-nudge"><span>Twin B's nudge:</span></div>
  <svg viewBox="0 0 360 150" role="img" aria-label="Gap between the twins over time, on a log scale"></svg>
  <div class="dp-goal"></div>
  <div class="dp-res" hidden></div>
  <div class="dp-win" hidden></div>`;
  el.append(root);

  const $ = s => root.querySelector(s);
  const cv = $('canvas'), g = cv.getContext('2d'), svg = $('svg');
  const stepEl = $('.dp-step'), tEl = $('.dp-t'), gEl = $('.dp-g'), sEl = $('.dp-s');
  const go = $('.dp-go'), reset = $('.dp-reset'), a1 = $('.dp-a1'), a2 = $('.dp-a2');
  const goalEl = $('.dp-goal'), resEl = $('.dp-res'), win = $('.dp-win'), nudgeBox = $('.dp-nudge');
  const css = n => getComputedStyle(root).getPropertyValue(n).trim() || '#888';
  const SVGNS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs) => { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };

  let alive = true, raf = 0, last = 0, doneCalled = false, W = 360, dpr = 1;
  let nudge = 0.01, phase = 'setup';        // setup | running | paused | over
  let A, B, t = 0, split = null, trailA = [], trailB = [], gaps = [];
  const goals = { calm: false, chaos: false, butterfly: false };
  const results = [];                       // { a1, a2, nudge, time }

  const nudgeBtns = NUDGES.map(n => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = fmtNudge(n);
    b.addEventListener('click', () => { if (phase === 'running') return; nudge = n; setStart(); paintNudges(); });
    nudgeBox.append(b); return b;
  });
  const paintNudges = () => nudgeBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(NUDGES[i] === nudge)));

  function setStart() {
    const th1 = +a1.value * D, th2 = +a2.value * D;
    A = [th1, th2, 0, 0]; B = [th1, th2 + nudge * D, 0, 0];
    t = 0; split = null; trailA = []; trailB = []; gaps = [];
    phase = 'setup'; go.textContent = 'Release';
    $('.dp-a1v').textContent = a1.value + '°'; $('.dp-a2v').textContent = a2.value + '°';
    stepEl.textContent = `Twin A (solid) and twin B (outline) start almost exactly together: B's lower arm is tilted an extra ${fmtNudge(nudge)}. Drag the bobs or use the sliders to choose a start, then release.`;
    readouts(); draw(); chart();
  }

  function size() {
    W = Math.max(260, Math.min(440, root.clientWidth || 360));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = W * dpr; cv.height = W * dpr; cv.style.height = W + 'px';
    draw();
  }
  const S = () => W / 4.6;                 // pixels per metre
  const pos = s => { const k = S(), ox = W / 2, oy = W / 2; const x1 = ox + Math.sin(s[0]) * k, y1 = oy + Math.cos(s[0]) * k; return [ox, oy, x1, y1, x1 + Math.sin(s[1]) * k, y1 + Math.cos(s[1]) * k]; };

  function draw() {
    if (!g || !A) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, W);
    const cA = css('--accent'), cB = css('--warn');
    const trail = (pts, c) => { if (pts.length < 2) return; g.strokeStyle = c; g.lineWidth = 1.5; g.globalAlpha = 0.45; g.beginPath(); pts.forEach(([x, y], i) => { const px = W / 2 + x * S(), py = W / 2 + y * S(); i ? g.lineTo(px, py) : g.moveTo(px, py); }); g.stroke(); g.globalAlpha = 1; };
    trail(trailA, cA); trail(trailB, cB);
    const arm = (s, c, solid) => {
      const [ox, oy, x1, y1, x2, y2] = pos(s);
      g.strokeStyle = c; g.lineWidth = 3; g.beginPath(); g.moveTo(ox, oy); g.lineTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      for (const [x, y] of [[x1, y1], [x2, y2]]) { g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); if (solid) { g.fillStyle = c; g.fill(); } else { g.lineWidth = 3; g.stroke(); } }
    };
    arm(B, cB, false); arm(A, cA, true);
    g.fillStyle = css('--text'); g.beginPath(); g.arc(W / 2, W / 2, 4, 0, Math.PI * 2); g.fill();
    g.fillStyle = css('--muted'); g.font = '12px system-ui,sans-serif';
    g.fillText('A', 10, 18); g.fillStyle = cA; g.fillRect(22, 9, 14, 8);
    g.fillStyle = css('--muted'); g.fillText('B', 44, 18); g.strokeStyle = cB; g.lineWidth = 2; g.strokeRect(56, 9, 14, 8);
  }

  // Log-scale chart of the gap: a straight rising line means exponential growth.
  const CX0 = 40, CX1 = 350, CY0 = 128, CY1 = 10, TMAX = 30, LMIN = -7, LMAX = 1;
  const cx = s => CX0 + (CX1 - CX0) * Math.min(s, TMAX) / TMAX;
  const cy = m => CY0 - (CY0 - CY1) * (Math.max(LMIN, Math.min(LMAX, Math.log10(Math.max(m, 1e-9)))) - LMIN) / (LMAX - LMIN);
  function chart() {
    svg.textContent = '';
    const txt = (x, y, s, anchor = 'end') => { const e = sv('text', { x, y, 'text-anchor': anchor, style: 'font:10px system-ui,sans-serif;fill:var(--muted)' }); e.textContent = s; svg.append(e); };
    for (const [m, lab] of [[1e-6, '1 µm'], [1e-3, '1 mm'], [1, '1 m']]) { svg.append(sv('line', { x1: CX0, x2: CX1, y1: cy(m), y2: cy(m), style: 'stroke:var(--border);stroke-dasharray:3 4' })); txt(CX0 - 4, cy(m) + 3, lab); }
    svg.append(sv('line', { x1: CX0, x2: CX1, y1: cy(SPLIT), y2: cy(SPLIT), style: 'stroke:var(--bad);stroke-width:1' }));
    txt(CX1, cy(SPLIT) - 4, 'split line');
    for (const s of [0, 10, 20, 30]) txt(cx(s), 144, s + ' s', 'middle');
    if (gaps.length > 1) svg.append(sv('polyline', { fill: 'none', points: gaps.map(([s, m]) => `${cx(s).toFixed(1)},${cy(m).toFixed(1)}`).join(' '), style: 'stroke:var(--accent);stroke-width:2' }));
  }

  function readouts() {
    tEl.textContent = t.toFixed(1) + ' s';
    gEl.textContent = A ? fmtGap(gapOf(A, B)) : '-';
    sEl.textContent = split != null ? `split at ${split.toFixed(1)} s` : phase === 'running' ? 'together' : phase === 'paused' ? 'paused' : phase === 'over' ? 'together' : 'ready';
    sEl.style.color = split != null ? css('--bad') : phase === 'over' ? css('--good') : '';
  }

  function tick(now) {
    raf = 0;
    if (!alive || phase !== 'running') return;
    const dtReal = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    const n = Math.max(1, Math.round(dtReal / H));
    for (let i = 0; i < n; i++) {
      A = rk4(A, H); B = rk4(B, H); t += H;
      const gp = gapOf(A, B);
      if (split == null && gp > SPLIT) onSplit();
      if (split == null && t >= 20 && !goals.calm) { goals.calm = true; renderGoals(); stepEl.textContent = 'Twenty seconds and the twins are still together. Gentle swings are regular and predictable: a tiny difference stays tiny. Now try a wild start.'; }
    }
    const pA = tip(A), pB = tip(B);
    trailA.push(pA); trailB.push(pB);
    if (trailA.length > 160) { trailA.shift(); trailB.shift(); }
    if (!gaps.length || t - gaps[gaps.length - 1][0] > 0.1) gaps.push([t, gapOf(A, B)]);
    readouts(); draw(); chart();
    if (split != null && t >= split + 4) { phase = 'over'; go.textContent = 'Release again'; readouts(); return; }
    if (t >= TMAX) { phase = 'over'; go.textContent = 'Release again'; if (split == null) stepEl.textContent = `Thirty seconds and the twins never split. ${goals.calm ? '' : 'That counts for the calm challenge.'} Small, gentle starts behave; big swings with the arms flung high are where chaos lives.`; readouts(); return; }
    raf = requestAnimationFrame(tick);
  }

  function onSplit() {
    split = t;
    const r = { a1: +a1.value, a2: +a2.value, nudge, time: t };
    results.push(r);
    if (nudge <= 0.001 && t < 10) goals.chaos = true;
    const same = results.filter(x => x.a1 === r.a1 && x.a2 === r.a2);
    if (new Set(same.map(x => x.nudge)).size >= 3) goals.butterfly = true;
    stepEl.textContent = `Split after ${t.toFixed(1)} s! A difference of ${fmtNudge(nudge)} grew until the twins no longer look related. ${same.length < 3 ? 'Keep this start and try a smaller nudge: how much longer do you think it buys?' : 'Look at the table: each 10x smaller nudge buys only a couple of extra seconds.'}`;
    renderGoals(); renderResults();
  }

  function renderResults() {
    const rows = results.filter(x => x.a1 === +a1.value && x.a2 === +a2.value).sort((p, q) => q.nudge - p.nudge);
    resEl.hidden = !rows.length; resEl.textContent = '';
    if (!rows.length) return;
    const tb = document.createElement('table'); tb.className = 'dp-table';
    tb.innerHTML = `<tr><th>Nudge</th><th>Split after</th></tr>`;
    rows.forEach(x => { const tr = document.createElement('tr'); tr.innerHTML = `<td class="mono">${fmtNudge(x.nudge)}</td><td class="mono">${x.time.toFixed(1)} s</td>`; tb.append(tr); });
    const cap = document.createElement('div'); cap.className = 'muted'; cap.textContent = `Your runs from this start (${a1.value}°, ${a2.value}°)`;
    resEl.append(cap, tb);
  }

  function renderGoals() {
    goalEl.textContent = '';
    const b = document.createElement('strong'); b.textContent = 'Challenges'; goalEl.append(b);
    const ul = document.createElement('ul');
    [[goals.calm, 'Calm twins: keep them together for 20 seconds'], [goals.chaos, 'Instant chaos: make them split in under 10 seconds with a nudge of 0.001° or smaller'], [goals.butterfly, 'Butterfly test: from one start, make them split with three different nudges']]
      .forEach(([ok, s]) => { const li = document.createElement('li'); if (ok) li.className = 'ok'; li.textContent = (ok ? 'Done: ' : '') + s; ul.append(li); });
    goalEl.append(ul);
    if (goals.calm && goals.chaos && goals.butterfly && !doneCalled) {
      doneCalled = true; win.hidden = false;
      win.textContent = 'All three. Same laws, same start to within a ten-thousandth of a degree, yet the future comes apart within seconds. Making the nudge 10 times smaller only buys a fixed few seconds more, which is why weather forecasts run out after a week or two, however good the computers get.';
      ctx.done && ctx.done();
    }
  }

  function onGo() {
    if (phase === 'running') { phase = 'paused'; go.textContent = 'Resume'; readouts(); return; }
    if (phase === 'over') setStart();
    phase = 'running'; go.textContent = 'Pause'; last = 0;
    if (t === 0) stepEl.textContent = 'Released. Watch the gap counter and the chart: on a log scale, steady exponential growth looks like a straight rising line.';
    if (!raf) raf = requestAnimationFrame(tick);
  }
  const onSlide = () => { setStart(); renderResults(); };

  // Drag the bobs to set the start (only before release).
  let drag = 0;
  function local(e) { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * W / r.height]; }
  function onDown(e) {
    if (phase === 'running' || !A) return;
    const [x, y] = local(e), [, , x1, y1, x2, y2] = pos(A);
    const d1 = Math.hypot(x - x1, y - y1), d2 = Math.hypot(x - x2, y - y2);
    drag = d2 < 40 && d2 <= d1 ? 2 : d1 < 40 ? 1 : 0;
    if (drag) { cv.setPointerCapture?.(e.pointerId); e.preventDefault(); }
  }
  function onMove(e) {
    if (!drag) return;
    const [x, y] = local(e), [ox, oy, x1, y1] = pos(A);
    const deg = drag === 1 ? Math.atan2(x - ox, y - oy) / D : Math.atan2(x - x1, y - y1) / D;
    (drag === 1 ? a1 : a2).value = String(Math.round(deg));
    setStart();
  }
  function onUp() { if (drag) { drag = 0; renderResults(); } }

  go.addEventListener('click', onGo);
  reset.addEventListener('click', setStart);
  a1.addEventListener('input', onSlide); a2.addEventListener('input', onSlide);
  cv.addEventListener('pointerdown', onDown); cv.addEventListener('pointermove', onMove);
  cv.addEventListener('pointerup', onUp); cv.addEventListener('pointercancel', onUp);
  let ro = null;
  if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(() => { if (alive) size(); }); ro.observe(root); }

  paintNudges(); setStart(); renderGoals(); size();

  return () => {
    alive = false;
    if (raf) cancelAnimationFrame(raf); raf = 0;
    if (ro) ro.disconnect();
    go.removeEventListener('click', onGo); reset.removeEventListener('click', setStart);
    a1.removeEventListener('input', onSlide); a2.removeEventListener('input', onSlide);
    cv.removeEventListener('pointerdown', onDown); cv.removeEventListener('pointermove', onMove);
    cv.removeEventListener('pointerup', onUp); cv.removeEventListener('pointercancel', onUp);
    root.remove();
  };
}
