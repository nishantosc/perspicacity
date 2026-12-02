// Toy energy-balance planet. Sunlight in, infrared out, one temperature for the whole
// planet. Sliders for CO2, base albedo (ice and cloud) and solar output; optional
// water-vapour and ice-albedo feedbacks. Clearly a toy: tuned so that, with both
// feedbacks on, doubling CO2 warms it by roughly 3 degrees, close to the mainstream
// estimate of Earth's equilibrium climate sensitivity.
export const meta = { id: 'greenhouse', title: 'A toy greenhouse planet' };

const SIGMA = 5.67e-8;     // Stefan-Boltzmann constant, W/m^2/K^4
const S0 = 1361;           // solar constant today, W/m^2
const EPS0 = 0.7788;       // effective infrared absorptivity of the atmosphere (tuned: 15 C at 280 ppm)
const T0 = 288;            // reference temperature, K (15 C)
const ALB0 = 0.30;         // Earth's average albedo today
const WV_K = 0.0077;       // water-vapour feedback: extra absorptivity per kelvin of warming
const ICE_K = 0.0015;      // ice-albedo feedback: extra albedo per kelvin of cooling
const HEAT_CAP = 4e8;      // J/m^2/K, roughly a 100 m ocean mixed layer
const YEAR = 3.156e7;      // seconds
const PPM_STEPS = [180, 200, 230, 260, 280, 320, 350, 380, 420, 460, 500, 560, 650, 750, 840, 1000, 1120];

function physics(s, T) {
  let eps = EPS0;
  if (s.wv) eps = Math.min(0.95, Math.max(0.55, EPS0 + WV_K * (T - T0)));
  let alb = s.alb;
  if (s.ice) {
    alb += ICE_K * (T0 - T);
    // Below about -7 C global mean, ice sheets race towards the equator: a snowball runaway.
    alb += 0.28 / (1 + Math.exp((T - 266) / 3)) - 0.28 / (1 + Math.exp((T0 - 266) / 3));
    alb = Math.min(0.72, Math.max(0.12, alb));
  }
  const sun = (S0 * s.sol) / 4;
  const absorbed = sun * (1 - alb);
  const co2 = 5.35 * Math.log(s.ppm / 280);        // standard simplified CO2 forcing, W/m^2
  const outgoing = (1 - eps / 2) * SIGMA * T ** 4 - co2;
  return { sun, absorbed, reflected: sun - absorbed, outgoing, net: absorbed - outgoing, alb, eps, co2 };
}

export function mount(el, ctx) {
  const uid = 'gh' + Math.random().toString(36).slice(2, 8);
  const root = document.createElement('div');
  root.className = 'stack ' + uid;
  let alive = true, raf = 0, last = 0, doneCalled = false;
  const listeners = [];
  const on = (n, ev, fn) => { n.addEventListener(ev, fn); listeners.push([n, ev, fn]); };

  const s = { ppm: 280, alb: ALB0, sol: 1, wv: false, ice: false };
  let T = T0, years = 0, history = [], settledFor = 0;
  const goals = [
    { id: 'planck', text: 'Feedbacks off: double CO2 to 560 ppm and let it settle. (A bare doubling gives about 1 degree.)', ok: false },
    { id: 'fb', text: 'Now switch both feedbacks on at 560 ppm. How much does the warming grow?', ok: false },
    { id: 'snow', text: 'Back to 280 ppm with both feedbacks on, then dim the Sun until the planet freezes over.', ok: false },
  ];

  root.innerHTML = `
  <style>
    .${uid} canvas{display:block;width:100%;max-width:560px;margin:0 auto;touch-action:manipulation;border-radius:var(--radius)}
    .${uid} .gh-ctl{display:grid;gap:.5rem}
    .${uid} .gh-ctl label{display:flex;justify-content:space-between;gap:.5rem;font-size:.9rem}
    .${uid} .gh-ctl input[type=range]{width:100%}
    .${uid} .gh-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:.4rem}
    .${uid} .gh-stat{background:var(--surface-2);border-radius:var(--radius);padding:.45rem .6rem}
    .${uid} .gh-stat b{display:block;font-size:1.1rem}
    .${uid} .gh-on{background:var(--accent);color:var(--bg);border-color:var(--accent)}
    .${uid} .gh-goal{display:flex;gap:.5rem;align-items:flex-start;font-size:.9rem}
    .${uid} .gh-goal .tick{flex:none;width:1.3em;text-align:center}
    .${uid} .gh-good{color:var(--good)} .${uid} .gh-bad{color:var(--bad)} .${uid} .gh-warn{color:var(--warn)}
    .${uid} .gh-note{font-size:.8rem;border-left:3px solid var(--warn);padding-left:.5rem}
  </style>
  <p class="gh-note muted" style="margin:0"><b>Toy model.</b> One number for the whole planet, one-layer atmosphere, no oceans, clouds, seasons or weather. It is tuned to behave like Earth on average, not to forecast anything.</p>
  <canvas data-r="planet" width="560" height="300" aria-label="Planet with sunlight arriving and infrared leaving"></canvas>
  <div class="gh-stats">
    <div class="gh-stat"><span class="muted">Temperature</span><b class="mono" data-r="temp"></b></div>
    <div class="gh-stat"><span class="muted">Change vs 15 °C</span><b class="mono" data-r="dt"></b></div>
    <div class="gh-stat"><span class="muted">Imbalance</span><b class="mono" data-r="net"></b></div>
    <div class="gh-stat"><span class="muted">Years run</span><b class="mono" data-r="yrs"></b></div>
  </div>
  <canvas data-r="chart" width="560" height="120" aria-label="Temperature over time"></canvas>
  <div class="gh-ctl card">
    <label><span>CO<sub>2</sub> in the air</span><span class="mono" data-r="ppmv"></span></label>
    <input class="slider" type="range" min="0" max="${PPM_STEPS.length - 1}" step="1" data-r="ppm">
    <div class="row">
      <button class="chip" data-ppm="280">280 pre-industrial</button>
      <button class="chip" data-ppm="420">420 today</button>
      <button class="chip" data-ppm="560">560 doubled</button>
    </div>
    <label><span>Albedo (ice and cloud reflect sunlight)</span><span class="mono" data-r="albv"></span></label>
    <input class="slider" type="range" min="0.20" max="0.45" step="0.01" data-r="alb">
    <label><span>Sun's brightness</span><span class="mono" data-r="solv"></span></label>
    <input class="slider" type="range" min="0.85" max="1.10" step="0.01" data-r="sol">
    <div class="row">
      <button class="chip" data-r="wv">Water-vapour feedback: off</button>
      <button class="chip" data-r="ice">Ice-albedo feedback: off</button>
    </div>
    <div class="row">
      <button class="btn" data-r="reset">Reset to pre-industrial</button>
      <button class="btn" data-r="ff">Skip 50 years</button>
    </div>
  </div>
  <p class="muted" data-r="msg" style="margin:0;min-height:3em"></p>
  <div class="card stack" data-r="goals"><strong>Try this</strong></div>
  `;
  el.appendChild(root);
  const $ = r => root.querySelector(`[data-r="${r}"]`);
  const planet = $('planet'), chart = $('chart');
  const pctx = planet.getContext('2d'), cctx = chart.getContext('2d');
  const goalEls = goals.map(g => {
    const d = document.createElement('div'); d.className = 'gh-goal';
    d.innerHTML = `<span class="tick">○</span><span>${g.text}</span>`;
    $('goals').appendChild(d); return d;
  });

  const css = n => getComputedStyle(el).getPropertyValue(n).trim() || '#888';
  const ppmIdx = p => PPM_STEPS.reduce((b, v, i) => Math.abs(v - p) < Math.abs(PPM_STEPS[b] - p) ? i : b, 0);

  function syncControls() {
    $('ppm').value = ppmIdx(s.ppm);
    $('alb').value = s.alb;
    $('sol').value = s.sol;
    $('ppmv').textContent = s.ppm + ' ppm' + (s.ppm === 560 ? ' (2×)' : '');
    $('albv').textContent = s.alb.toFixed(2);
    $('solv').textContent = Math.round(s.sol * 100) + '%';
    $('wv').textContent = 'Water-vapour feedback: ' + (s.wv ? 'on' : 'off');
    $('ice').textContent = 'Ice-albedo feedback: ' + (s.ice ? 'on' : 'off');
    $('wv').classList.toggle('gh-on', s.wv);
    $('ice').classList.toggle('gh-on', s.ice);
    settledFor = 0;
    if (planet.isConnected) render(performance.now());
  }

  function step(dtYears) {
    // integrate in small sub-steps for stability
    const n = Math.max(1, Math.ceil(dtYears / 0.1));
    const h = (dtYears / n) * YEAR;
    for (let i = 0; i < n; i++) {
      const p = physics(s, T);
      T += (p.net * h) / HEAT_CAP;
      T = Math.min(360, Math.max(180, T));
    }
    years += dtYears;
    history.push(T);
    if (history.length > 200) history.shift();
  }

  function message(p) {
    const dT = T - T0;
    if (Math.abs(p.net) > 0.3) {
      return p.net > 0
        ? 'More energy is arriving than leaving, so the planet is warming. It will keep warming until the extra infrared it gives off balances the books.'
        : 'More energy is leaving than arriving, so the planet is cooling until the books balance again.';
    }
    if (T < 250) return 'Snowball planet. Ice reflects so much sunlight that it stays frozen, even if you brighten the Sun a little: the ice feedback locks it in.';
    if (Math.abs(dT) < 0.15) return 'In balance at about 15 °C. Sunlight absorbed equals infrared escaping. Try changing CO2.';
    return `Settled: energy in equals energy out again, now at ${dT > 0 ? '+' : ''}${dT.toFixed(1)} °C compared with the start. ${s.wv || s.ice ? 'Feedbacks amplified the push.' : 'This is the bare response, with no feedbacks.'}`;
  }

  function checkGoals(p) {
    const settled = Math.abs(p.net) < 0.08;
    settledFor = settled ? settledFor + 1 : 0;
    if (settledFor < 20) return;
    const dT = T - T0;
    if (!goals[0].ok && !s.wv && !s.ice && s.ppm === 560 && Math.abs(s.alb - ALB0) < 0.005 && Math.abs(s.sol - 1) < 0.005) {
      goals[0].ok = true; goals[0].result = `Bare doubling: +${dT.toFixed(1)} °C`;
    }
    if (!goals[1].ok && s.wv && s.ice && s.ppm === 560 && Math.abs(s.alb - ALB0) < 0.005 && Math.abs(s.sol - 1) < 0.005) {
      goals[1].ok = true; goals[1].result = `With feedbacks: +${dT.toFixed(1)} °C, roughly three times the bare effect`;
    }
    if (!goals[2].ok && s.ice && T < 250) { goals[2].ok = true; goals[2].result = 'Frozen. Now try brightening the Sun back to 100%: does it thaw?'; }
    goals.forEach((g, i) => {
      goalEls[i].querySelector('.tick').textContent = g.ok ? '✓' : '○';
      goalEls[i].querySelector('.tick').className = 'tick' + (g.ok ? ' gh-good' : '');
      if (g.ok && g.result && !goalEls[i].dataset.shown) {
        goalEls[i].dataset.shown = '1';
        const r = document.createElement('div'); r.className = 'mono gh-good'; r.style.fontSize = '.85rem';
        r.textContent = g.result; goalEls[i].lastChild.appendChild(r);
      }
    });
    if (!doneCalled && goals[0].ok && goals[1].ok) { doneCalled = true; ctx.done?.(); }
  }

  function arrow(c, x1, y1, x2, y2, col, w) {
    c.strokeStyle = col; c.fillStyle = col; c.lineWidth = w; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
    const a = Math.atan2(y2 - y1, x2 - x1), hl = 6 + w * 1.5;
    c.beginPath(); c.moveTo(x2, y2);
    c.lineTo(x2 - hl * Math.cos(a - 0.45), y2 - hl * Math.sin(a - 0.45));
    c.lineTo(x2 - hl * Math.cos(a + 0.45), y2 - hl * Math.sin(a + 0.45));
    c.closePath(); c.fill();
  }

  function drawPlanet(p, t) {
    const c = pctx, W = planet.width, H = planet.height;
    c.clearRect(0, 0, W, H);
    c.fillStyle = css('--surface-2'); c.fillRect(0, 0, W, H);
    const cx = W * 0.62, cy = H * 0.56, R = 82;
    // Sun on the left
    c.fillStyle = '#f5b301';
    c.beginPath(); c.arc(-30, H * 0.45, 70 * (0.8 + 0.2 * s.sol), 0, Math.PI * 2); c.fill();
    // incoming sunlight: thickness ~ sun strength
    const inW = 2 + (p.sun / 340) * 4;
    for (let i = 0; i < 4; i++) {
      const y = cy - 60 + i * 40, phase = ((t / 900 + i * 0.25) % 1);
      arrow(c, 60, y, cx - R - 12, y + (cy - y) * 0.25, 'rgba(245,179,1,0.85)', inW);
      c.fillStyle = 'rgba(245,179,1,0.9)';
      c.beginPath(); c.arc(60 + (cx - R - 72) * phase, y + (cy - y) * 0.25 * phase, 3, 0, Math.PI * 2); c.fill();
    }
    // reflected sunlight (albedo)
    const refW = 1 + (p.alb / 0.3) * 2.5;
    arrow(c, cx - R + 10, cy - R + 10, cx - R - 50, cy - R - 55, 'rgba(245,179,1,0.5)', refW);
    // atmosphere: thicker/hazier with more CO2 and water vapour
    const haze = Math.min(0.55, 0.12 + 0.08 * Math.log2(s.ppm / 180) + (p.eps - EPS0) * 1.5);
    c.fillStyle = `rgba(120,170,255,${haze.toFixed(3)})`;
    c.beginPath(); c.arc(cx, cy, R + 18, 0, Math.PI * 2); c.fill();
    // planet colour by temperature
    const dT = T - T0;
    const ocean = dT > 0 ? `rgb(${Math.min(255, 40 + dT * 30)},${Math.max(60, 120 - dT * 10)},${Math.max(80, 200 - dT * 25)})` : 'rgb(40,120,200)';
    c.fillStyle = T < 250 ? '#e8f1f8' : ocean;
    c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fill();
    if (T >= 250) {
      c.fillStyle = 'rgb(70,150,80)';
      c.beginPath(); c.ellipse(cx - 20, cy + 5, 28, 36, 0.4, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.ellipse(cx + 32, cy - 10, 20, 26, -0.3, 0, Math.PI * 2); c.fill();
      // ice caps grow with albedo
      const cap = Math.max(0.05, Math.min(0.95, (p.alb - 0.18) / 0.5)) * R;
      c.save(); c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.clip();
      c.fillStyle = '#eef5fb';
      c.fillRect(cx - R, cy - R, 2 * R, cap * 0.9);
      c.fillRect(cx - R, cy + R - cap * 0.9, 2 * R, cap * 0.9);
      c.restore();
    }
    // outgoing infrared: wavy red arrows, partly bounced back by the atmosphere
    const outW = 1.5 + (p.outgoing / 240) * 3.5;
    for (let i = 0; i < 3; i++) {
      const ang = -Math.PI / 2 + (i - 1) * 0.6;
      const x1 = cx + Math.cos(ang) * (R + 4), y1 = cy + Math.sin(ang) * (R + 4);
      const x2 = cx + Math.cos(ang) * (R + 70), y2 = cy + Math.sin(ang) * (R + 70);
      arrow(c, x1, y1, x2, Math.max(12, y2), 'rgba(230,80,60,0.85)', outW);
    }
    // back-radiation from the atmosphere
    const back = 1 + p.eps * 3;
    arrow(c, cx + R + 26, cy - 20, cx + R + 4, cy + 4, 'rgba(230,80,60,0.55)', back);
    c.fillStyle = css('--text'); c.font = '12px system-ui, sans-serif';
    c.fillText(`Sunlight in ${p.sun.toFixed(0)} W/m²`, 8, 18);
    c.fillText(`Reflected ${p.reflected.toFixed(0)}`, 8, 34);
    c.textAlign = 'right';
    c.fillText(`Infrared out ${p.outgoing.toFixed(0)} W/m²`, W - 8, 18);
    c.fillText(`Absorbed ${p.absorbed.toFixed(0)}`, W - 8, 34);
    c.textAlign = 'left';
  }

  function drawChart() {
    const c = cctx, W = chart.width, H = chart.height;
    c.clearRect(0, 0, W, H);
    c.fillStyle = css('--surface-2'); c.fillRect(0, 0, W, H);
    const lo = Math.min(T0 - 3, ...history) - 0.5, hi = Math.max(T0 + 3, ...history) + 0.5;
    const y = v => H - 14 - ((v - lo) / (hi - lo)) * (H - 28);
    c.strokeStyle = css('--border'); c.lineWidth = 1; c.setLineDash([4, 4]);
    c.beginPath(); c.moveTo(0, y(T0)); c.lineTo(W, y(T0)); c.stroke(); c.setLineDash([]);
    c.fillStyle = css('--muted'); c.font = '11px system-ui, sans-serif';
    c.fillText('15 °C start', 4, y(T0) - 3);
    c.fillText('temperature over the last ' + Math.min(Math.round(years), 100) + ' years', 4, H - 3);
    if (history.length > 1) {
      c.strokeStyle = css('--accent'); c.lineWidth = 2; c.beginPath();
      history.forEach((v, i) => { const x = (i / 199) * W; i ? c.lineTo(x, y(v)) : c.moveTo(x, y(v)); });
      c.stroke();
    }
  }

  function render(t) {
    const p = physics(s, T);
    const dT = T - T0;
    $('temp').textContent = (T - 273.15).toFixed(1) + ' °C';
    $('dt').textContent = (dT >= 0 ? '+' : '') + dT.toFixed(2) + ' °C';
    $('dt').className = 'mono ' + (dT > 1.5 ? 'gh-bad' : dT > 0.5 ? 'gh-warn' : dT < -3 ? 'gh-bad' : '');
    $('net').textContent = (p.net >= 0 ? '+' : '') + p.net.toFixed(2) + ' W/m²';
    $('yrs').textContent = Math.round(years);
    $('msg').textContent = message(p);
    drawPlanet(p, t);
    drawChart();
    checkGoals(p);
  }

  function loop(t) {
    if (!alive) return;
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 0;
    last = t;
    step(dt * 2); // two model years per real second
    render(t);
    raf = requestAnimationFrame(loop);
  }

  on($('ppm'), 'input', e => { s.ppm = PPM_STEPS[+e.target.value]; syncControls(); });
  on($('alb'), 'input', e => { s.alb = +e.target.value; syncControls(); });
  on($('sol'), 'input', e => { s.sol = +e.target.value; syncControls(); });
  root.querySelectorAll('[data-ppm]').forEach(b => on(b, 'click', () => { s.ppm = +b.dataset.ppm; syncControls(); }));
  on($('wv'), 'click', () => { s.wv = !s.wv; syncControls(); });
  on($('ice'), 'click', () => { s.ice = !s.ice; syncControls(); });
  on($('reset'), 'click', () => { Object.assign(s, { ppm: 280, alb: ALB0, sol: 1 }); T = T0; history = []; years = 0; syncControls(); });
  on($('ff'), 'click', () => { for (let i = 0; i < 50; i++) step(1); settledFor = Math.max(settledFor, 19); render(performance.now()); });

  syncControls();
  raf = requestAnimationFrame(loop);

  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    listeners.forEach(([n, ev, fn]) => n.removeEventListener(ev, fn));
    root.remove();
  };
}
