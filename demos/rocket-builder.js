// Rocket builder: stack 1-3 stages, set fuel and engine efficiency (Isp), and see the
// rocket equation decide whether you reach orbit, the Moon or Mars. Plus an orbit
// mini-view where adding sideways speed changes the shape of the orbit.
export const meta = { id: 'rocket-builder', title: 'Build a rocket: the rocket equation in your hands' };

const G0 = 9.80665;          // m/s^2, converts Isp (seconds) into exhaust speed
const PAYLOAD = 2;           // tonnes: a small spacecraft
const ENGINE_T = 0.6;        // tonnes of engines per stage
// Approximate delta-v needed from the launch pad (km/s), including gravity and drag losses.
const TARGETS = [
  { id: 'orbit', label: 'Orbit', dv: 9.4 },
  { id: 'moon', label: 'Moon orbit', dv: 13.4 },
  { id: 'mars', label: 'Mars orbit', dv: 15.1 },
];
const BAR_MAX = 16;

// Higher-efficiency propellants (like liquid hydrogen) are less dense, so tanks are bigger and heavier.
const dryFraction = isp => 0.04 + ((isp - 250) / 200) * 0.10;
const ispName = isp => isp < 285 ? 'solid-motor class' : isp < 335 ? 'kerosene class' : isp < 400 ? 'methane class' : 'hydrogen class';

function compute(stages) {
  let above = PAYLOAD;
  const parts = new Array(stages.length);
  for (let i = stages.length - 1; i >= 0; i--) {
    const s = stages[i];
    const dry = s.fuel * dryFraction(s.isp) + ENGINE_T;
    const m0 = above + s.fuel + dry, m1 = above + dry;
    parts[i] = { dv: (s.isp * G0 * Math.log(m0 / m1)) / 1000, m0, m1, dry };
    above = m0;
  }
  const total = parts.reduce((a, p) => a + p.dv, 0);
  let reached = null;
  for (const t of TARGETS) if (total >= t.dv) reached = t;
  return { parts, total, liftoff: above, reached };
}

export function mount(el, ctx) {
  const uid = 'rb' + Math.random().toString(36).slice(2, 8);
  const root = document.createElement('div');
  root.className = 'stack ' + uid;
  let alive = true, raf = 0, doneCalled = false, best = null, launching = false;
  let stages = [{ fuel: 150, isp: 300 }, { fuel: 30, isp: 340 }];
  const listeners = [];
  const on = (node, ev, fn) => { node.addEventListener(ev, fn); listeners.push([node, ev, fn]); };

  root.innerHTML = `
  <style>
    .${uid} .rb-stage{background:var(--surface-2);border:1px solid var(--border);border-radius:var(--radius);padding:.6rem .7rem;display:flex;flex-direction:column;gap:.35rem}
    .${uid} .rb-stage label{display:flex;justify-content:space-between;gap:.5rem;font-size:.85rem}
    .${uid} .rb-stage input{width:100%}
    .${uid} .rb-head{display:flex;justify-content:space-between;align-items:baseline;gap:.5rem;font-weight:600}
    .${uid} .rb-chip-on{background:var(--accent);color:var(--bg);border-color:var(--accent)}
    .${uid} .rb-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:.4rem}
    .${uid} .rb-stat{background:var(--surface-2);border-radius:var(--radius);padding:.45rem .6rem}
    .${uid} .rb-stat b{display:block;font-size:1.15rem}
    .${uid} svg{display:block;width:100%;max-width:560px;margin:0 auto;height:auto;touch-action:manipulation}
    .${uid} .rb-msg{min-height:2.6em}
    .${uid} .rb-good{color:var(--good)} .${uid} .rb-bad{color:var(--bad)} .${uid} .rb-warn{color:var(--warn)}
    .${uid} .rb-tabs{display:flex;gap:.4rem;flex-wrap:wrap}
    .${uid} [hidden]{display:none !important}
  </style>
  <div class="rb-tabs">
    <button class="btn primary" data-tab="build">Build and launch</button>
    <button class="btn" data-tab="orbit">Orbit shapes</button>
  </div>

  <section data-pane="build" class="stack">
    <p class="muted" style="margin:0">Payload: a ${PAYLOAD}-tonne spacecraft. Pick how many stages, how much fuel each carries and how efficient its engine is. The bar shows your total delta-v, the speed change your rocket can deliver.</p>
    <div class="row" data-role="count"><span class="muted">Stages:</span>
      <button class="chip" data-n="1">1</button><button class="chip" data-n="2">2</button><button class="chip" data-n="3">3</button>
    </div>
    <div class="stack" data-role="stages"></div>
    <svg data-role="bar" viewBox="0 0 360 86" role="img" aria-label="Delta-v budget bar"></svg>
    <div class="rb-stats">
      <div class="rb-stat"><span class="muted">Liftoff mass</span><b class="mono" data-role="mass"></b></div>
      <div class="rb-stat"><span class="muted">Total delta-v</span><b class="mono" data-role="dv"></b></div>
      <div class="rb-stat"><span class="muted">Fuel share</span><b class="mono" data-role="frac"></b></div>
    </div>
    <div class="row">
      <button class="btn primary" data-role="launch">Launch</button>
      <span class="chip" data-role="best">Moon challenge: reach Moon orbit with the lightest rocket</span>
    </div>
    <svg data-role="sky" viewBox="0 0 360 220" role="img" aria-label="Launch view"></svg>
    <p class="rb-msg" data-role="msg">Press Launch to fly your design.</p>
  </section>

  <section data-pane="orbit" class="stack" hidden>
    <p class="muted" style="margin:0">A spacecraft 400 km up is moving sideways. Change its speed and watch the path. Too slow and it falls in; faster stretches the orbit; fast enough and it escapes Earth for good.</p>
    <label class="row" style="justify-content:space-between"><span>Sideways speed</span><b class="mono" data-role="vlab"></b></label>
    <input type="range" class="slider" data-role="v" min="5" max="12" step="0.05" value="7.0">
    <div class="row">
      <button class="btn" data-role="vminus">Slower</button>
      <button class="btn" data-role="vplus">Faster</button>
      <button class="btn" data-role="vcirc">Circular</button>
    </div>
    <svg data-role="orb" viewBox="-180 -180 360 360" role="img" aria-label="Orbit view"></svg>
    <p class="rb-msg" data-role="omsg"></p>
  </section>`;
  el.appendChild(root);

  const $ = s => root.querySelector(s);
  const stagesBox = $('[data-role=stages]'), bar = $('[data-role=bar]'), sky = $('[data-role=sky]');
  const msg = $('[data-role=msg]'), bestChip = $('[data-role=best]'), launchBtn = $('[data-role=launch]');

  // ---------- Tabs ----------
  root.querySelectorAll('[data-tab]').forEach(b => on(b, 'click', () => {
    root.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('primary', x === b));
    root.querySelectorAll('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== b.dataset.tab; });
    if (b.dataset.tab === 'orbit') drawOrbit();
  }));

  // ---------- Stage editor ----------
  function renderCount() {
    root.querySelectorAll('[data-n]').forEach(c => c.classList.toggle('rb-chip-on', +c.dataset.n === stages.length));
  }
  function renderStages() {
    stagesBox.innerHTML = '';
    stages.forEach((s, i) => {
      const box = document.createElement('div');
      box.className = 'rb-stage';
      box.innerHTML = `
        <div class="rb-head"><span>Stage ${i + 1}${i === 0 ? ' (bottom)' : i === stages.length - 1 ? ' (top)' : ''}</span><span class="mono muted" data-k="dv"></span></div>
        <label><span>Fuel</span><span class="mono" data-k="fl"></span></label>
        <input type="range" class="slider" data-k="fuel" min="1" max="300" step="1" value="${s.fuel}" aria-label="Stage ${i + 1} fuel in tonnes">
        <label><span>Engine efficiency (Isp)</span><span class="mono" data-k="il"></span></label>
        <input type="range" class="slider" data-k="isp" min="250" max="450" step="5" value="${s.isp}" aria-label="Stage ${i + 1} specific impulse in seconds">
        <span class="muted" style="font-size:.78rem" data-k="note"></span>`;
      const f = box.querySelector('[data-k=fuel]'), p = box.querySelector('[data-k=isp]');
      on(f, 'input', () => { s.fuel = +f.value; update(); });
      on(p, 'input', () => { s.isp = +p.value; update(); });
      stagesBox.appendChild(box);
    });
  }
  root.querySelectorAll('[data-n]').forEach(c => on(c, 'click', () => {
    if (launching) return;
    const n = +c.dataset.n;
    const presets = { 1: [{ fuel: 200, isp: 330 }], 2: [{ fuel: 150, isp: 300 }, { fuel: 30, isp: 340 }], 3: [{ fuel: 150, isp: 300 }, { fuel: 40, isp: 340 }, { fuel: 10, isp: 380 }] };
    stages = stages.length === n ? stages : (stages.length > n ? stages.slice(0, n) : stages.concat(presets[n].slice(stages.length)));
    renderCount(); renderStages(); update(); resetSky();
  }));

  // ---------- Delta-v bar ----------
  function drawBar(r) {
    const W = 340, x0 = 10, sc = W / BAR_MAX;
    let svg = `<rect x="${x0}" y="22" width="${W}" height="22" rx="5" style="fill:var(--surface-2);stroke:var(--border)"/>`;
    let x = x0;
    r.parts.forEach((p, i) => {
      const w = Math.min(p.dv * sc, x0 + W - x);
      if (w > 0) svg += `<rect x="${x.toFixed(1)}" y="22" width="${w.toFixed(1)}" height="22" style="fill:var(--accent);opacity:${(1 - i * 0.25).toFixed(2)}"/>`;
      if (w > 22) svg += `<text x="${(x + w / 2).toFixed(1)}" y="37.5" text-anchor="middle" font-size="10" style="fill:var(--bg)">S${i + 1}</text>`;
      x += Math.max(0, w);
    });
    TARGETS.forEach((t, i) => {
      const tx = x0 + t.dv * sc, ok = r.total >= t.dv;
      svg += `<line x1="${tx}" y1="14" x2="${tx}" y2="52" style="stroke:${ok ? 'var(--good)' : 'var(--text)'};stroke-width:2"/>`;
      const ly = i % 2 ? 66 : 10;
      svg += `<text x="${tx}" y="${ly}" text-anchor="${i === TARGETS.length - 1 ? 'end' : 'middle'}" font-size="10" style="fill:${ok ? 'var(--good)' : 'var(--muted)'}">${t.label} ${t.dv}</text>`;
    });
    for (let k = 0; k <= BAR_MAX; k += 4) svg += `<text x="${x0 + k * sc}" y="82" text-anchor="middle" font-size="9" style="fill:var(--muted)">${k}</text>`;
    bar.innerHTML = svg;
  }

  function update() {
    const r = compute(stages);
    stagesBox.querySelectorAll('.rb-stage').forEach((box, i) => {
      const s = stages[i], p = r.parts[i];
      box.querySelector('[data-k=fl]').textContent = `${s.fuel} t`;
      box.querySelector('[data-k=il]').textContent = `${s.isp} s`;
      box.querySelector('[data-k=dv]').textContent = `+${p.dv.toFixed(2)} km/s`;
      box.querySelector('[data-k=note]').textContent = `${ispName(s.isp)}: exhaust about ${(s.isp * G0 / 1000).toFixed(1)} km/s, tanks and engines ${p.dry.toFixed(1)} t`;
    });
    $('[data-role=mass]').textContent = `${r.liftoff.toFixed(1)} t`;
    $('[data-role=dv]').textContent = `${r.total.toFixed(2)} km/s`;
    const fuel = stages.reduce((a, s) => a + s.fuel, 0);
    $('[data-role=frac]').textContent = `${Math.round((fuel / r.liftoff) * 100)}%`;
    drawBar(r);
    return r;
  }

  // ---------- Launch view ----------
  const EARTH_R = 520, EC = { x: 180, y: 200 + EARTH_R - 30 }; // big Earth arc at the bottom
  function baseSky(extra = '') {
    sky.innerHTML = `
      <rect x="0" y="0" width="360" height="220" style="fill:var(--surface-2)"/>
      <circle cx="${EC.x}" cy="${EC.y}" r="${EARTH_R}" style="fill:var(--accent-soft);stroke:var(--accent)"/>
      <circle cx="330" cy="38" r="12" style="fill:var(--surface);stroke:var(--muted)"/><text x="330" y="62" font-size="9" text-anchor="middle" style="fill:var(--muted)">Moon</text>
      <circle cx="40" cy="30" r="6" style="fill:var(--bad);opacity:.8"/><text x="40" y="48" font-size="9" text-anchor="middle" style="fill:var(--muted)">Mars</text>
      ${extra}
      <path data-role="trail" d="" style="fill:none;stroke:var(--warn);stroke-width:2;stroke-dasharray:4 3"/>
      <g data-role="rocket"><path d="M0,-9 L4,3 L4,7 L-4,7 L-4,3 Z" style="fill:var(--text)"/><path data-role="flame" d="M-3,7 L0,14 L3,7 Z" style="fill:var(--warn)"/></g>`;
  }
  function resetSky() { cancelAnimationFrame(raf); launching = false; launchBtn.disabled = false; baseSky(); placeRocket(180, 170, 0, false); }
  function placeRocket(x, y, angDeg, flame) {
    const g = sky.querySelector('[data-role=rocket]'); if (!g) return;
    g.setAttribute('transform', `translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${angDeg.toFixed(1)})`);
    g.querySelector('[data-role=flame]').style.display = flame ? '' : 'none';
  }
  // Build a trajectory (list of points) for the outcome.
  function trajectory(r) {
    const pts = [], start = { x: 180, y: 170 };
    const frac = Math.min(r.total / TARGETS[0].dv, 1);
    if (!r.reached) {
      // Up and over, then back down: higher and further with more delta-v.
      const peak = 30 + 110 * frac, range = 40 + 120 * frac;
      for (let t = 0; t <= 1.0001; t += 0.02) {
        const x = start.x + range * t, ground = EC.y - Math.sqrt(EARTH_R * EARTH_R - (x - EC.x) ** 2);
        pts.push({ x, y: ground - 4 * peak * t * (1 - t) });
      }
      return pts;
    }
    // Gravity turn: climb while the path bends over, measured as an angle around Earth's centre.
    const orbitR = EARTH_R + 115;
    for (let t = 0; t <= 1.0001; t += 0.025) {
      const rr = EARTH_R + 115 * Math.sin(t * Math.PI / 2), ang = -Math.PI / 2 + 0.15 * t * t;
      pts.push({ x: EC.x + rr * Math.cos(ang), y: EC.y + rr * Math.sin(ang) });
    }
    let a = -Math.PI / 2 + 0.15;
    const target = r.reached.id;
    if (target === 'orbit') {
      const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      ring.setAttribute('cx', EC.x); ring.setAttribute('cy', EC.y); ring.setAttribute('r', orbitR);
      ring.setAttribute('style', 'fill:none;stroke:var(--good);stroke-width:1;stroke-dasharray:2 4;opacity:.8');
      sky.insertBefore(ring, sky.querySelector('[data-role=trail]'));
      for (let k = 0; k < 40; k++) { a += 0.003; pts.push({ x: EC.x + orbitR * Math.cos(a), y: EC.y + orbitR * Math.sin(a) }); }
    } else {
      const last = pts[pts.length - 1];
      const dest = target === 'moon' ? { x: 330, y: 38 } : { x: 40, y: 30 };
      const c = target === 'moon' ? { x: 330, y: 95 } : { x: 210, y: -40 };
      for (let t = 0.04; t <= 1.0001; t += 0.04) {
        const u = 1 - t;
        pts.push({ x: u * u * last.x + 2 * u * t * c.x + t * t * dest.x, y: u * u * last.y + 2 * u * t * c.y + t * t * dest.y });
      }
    }
    return pts;
  }

  function outcomeText(r) {
    const need = TARGETS[0].dv;
    if (!r.reached) {
      const short = (need - r.total).toFixed(2);
      return { cls: 'rb-bad', text: `Fell back to Earth. You were ${short} km/s short of orbit. ${stages.length === 1 ? 'One stage drags its empty tanks all the way up: try adding a stage.' : 'Try more fuel in the lower stage, or a more efficient engine on top.'}` };
    }
    if (r.reached.id === 'orbit') return { cls: 'rb-warn', text: `Orbit! You are circling Earth with ${(r.total - need).toFixed(2)} km/s to spare. The Moon needs ${(TARGETS[1].dv - r.total).toFixed(2)} km/s more.` };
    if (r.reached.id === 'moon') return { cls: 'rb-good', text: `Moon orbit reached with a ${r.liftoff.toFixed(1)}-tonne rocket. Can you do it lighter? Mars orbit needs ${(TARGETS[2].dv - r.total).toFixed(2)} km/s more.` };
    return { cls: 'rb-good', text: `Mars orbit! A ${r.liftoff.toFixed(1)}-tonne rocket sent your ${PAYLOAD}-tonne craft to another planet.` };
  }

  on(launchBtn, 'click', () => {
    if (launching) return;
    const r = update();
    resetSky();
    launching = true; launchBtn.disabled = true;
    msg.className = 'rb-msg'; msg.textContent = 'Liftoff...';
    const pts = trajectory(r);
    // Stage separations happen at points proportional to each stage's share of delta-v.
    const burnEnd = r.reached ? Math.round(pts.length * 0.62) : Math.round(pts.length * 0.45);
    const sepIdx = []; let acc = 0;
    r.parts.forEach((p, i) => { acc += p.dv; if (i < r.parts.length - 1) sepIdx.push(Math.max(1, Math.round(burnEnd * acc / r.total))); });
    const trail = sky.querySelector('[data-role=trail]');
    const t0 = performance.now(), dur = 3800;
    let lastIdx = -1, d = '';
    const step = now => {
      if (!alive) return;
      const k = Math.max(0, Math.min(1, (now - t0) / dur)); // rAF time can be slightly before t0
      const idx = Math.min(pts.length - 1, Math.floor(k * (pts.length - 1)));
      for (let j = lastIdx + 1; j <= idx; j++) {
        d += (j === 0 ? 'M' : 'L') + pts[j].x.toFixed(1) + ',' + pts[j].y.toFixed(1);
        if (sepIdx.includes(j)) {
          const s = document.createElementNS('http://www.w3.org/2000/svg', 'g');
          s.innerHTML = `<rect x="-3" y="-4" width="6" height="8" style="fill:var(--muted)"/><text x="6" y="3" font-size="8" style="fill:var(--muted)">stage drop</text>`;
          s.setAttribute('transform', `translate(${pts[j].x.toFixed(1)},${(pts[j].y + 8).toFixed(1)})`);
          sky.insertBefore(s, trail);
        }
      }
      lastIdx = idx;
      trail.setAttribute('d', d);
      const p = pts[idx], q = pts[Math.min(pts.length - 1, idx + 1)], pr = pts[Math.max(0, idx - 1)];
      const dx = q.x - pr.x, dy = q.y - pr.y;
      const ang = (dx === 0 && dy === 0) ? 0 : Math.atan2(dy, dx) * 180 / Math.PI + 90;
      placeRocket(p.x, p.y, ang, idx < burnEnd);
      if (k < 1) { raf = requestAnimationFrame(step); return; }
      launching = false; launchBtn.disabled = false;
      const o = outcomeText(r);
      msg.className = 'rb-msg ' + o.cls; msg.textContent = o.text;
      if (r.reached && r.reached.dv >= TARGETS[1].dv) {
        if (!best || r.liftoff < best) best = r.liftoff;
        const grade = best < 160 ? 'Superb: close to the best possible.' : best < 250 ? 'Good. Lighter is possible with three stages.' : 'Now trim the mass.';
        bestChip.textContent = `Lightest Moon rocket: ${best.toFixed(1)} t. ${grade}`;
        if (!doneCalled) { doneCalled = true; ctx && typeof ctx.done === 'function' && ctx.done(); }
      }
    };
    raf = requestAnimationFrame(step);
  });

  // ---------- Orbit mini-view ----------
  const MU = 398600.4418, RE = 6371, R0 = RE + 400; // km^3/s^2, km
  const vCirc = Math.sqrt(MU / R0), vEsc = Math.sqrt(2 * MU / R0);
  const vIn = $('[data-role=v]'), orb = $('[data-role=orb]'), omsg = $('[data-role=omsg]');
  function drawOrbit() {
    const v = +vIn.value;
    $('[data-role=vlab]').textContent = `${v.toFixed(2)} km/s`;
    // Scale so a far apogee still fits: show up to about 5 Earth radii.
    const S = 40 / RE; // px per km (Earth radius drawn as 40 px)
    const eps = v * v / 2 - MU / R0;
    let path = '', text = '', cls = '', ell = null;
    if (v >= vEsc) {
      // Hyperbola or parabola: draw the escape branch from periapsis outwards.
      const h = R0 * v, e = Math.abs(h * h / (MU * R0) - 1);
      const p = h * h / MU; const pts = [];
      const nuMax = e > 1 ? Math.acos(-1 / e) - 0.05 : Math.PI - 0.05;
      for (let nu = 0; nu <= nuMax; nu += 0.02) {
        const r = p / (1 + e * Math.cos(nu)); if (r * S > 400) break;
        pts.push([r * Math.sin(nu) * S, -r * Math.cos(nu) * S]);
      }
      path = 'M' + pts.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join('L');
      text = `Escape! At ${vEsc.toFixed(2)} km/s or more, the craft leaves Earth forever. Trips to the Moon leave at just under this speed; the planets need a little more.`; cls = 'rb-good';
    } else {
      const a = -MU / (2 * eps);
      const e = Math.abs(1 - R0 * v * v / MU);
      const fast = v >= vCirc; // start point is perigee if fast, apogee if slow
      const rp = a * (1 - e), ra = a * (1 + e);
      // Ellipse with the start point at the top of the picture (0, -R0).
      // Focus (Earth) at origin; major axis vertical.
      const cy = fast ? (a - rp) : -(a - rp); // centre offset along y (screen y grows downwards)
      const b = a * Math.sqrt(1 - e * e);
      if (!fast && rp < RE) {
        // Draw the fall: from the start point until it meets Earth's surface.
        const h = R0 * v, p = h * h / MU; const pts = [];
        for (let nu = Math.PI; nu <= 2 * Math.PI; nu += 0.01) {
          const r = p / (1 + e * Math.cos(nu)); if (r < RE) break;
          // nu = pi is apogee (start point, top). Move clockwise.
          pts.push([r * Math.sin(nu - Math.PI) * S, -r * Math.cos(nu - Math.PI) * S]);
        }
        path = 'M' + pts.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join('L');
        text = `Falls back and hits the ground. At this height you need about ${vCirc.toFixed(2)} km/s sideways just to keep missing Earth.`; cls = 'rb-bad';
      } else {
        path = '';
        ell = { cy: cy * S, rx: b * S, ry: a * S };
        const near = Math.abs(v - vCirc) < 0.06;
        if (near) { text = `A circular orbit: ${vCirc.toFixed(2)} km/s at 400 km, one lap in about ${Math.round(2 * Math.PI * R0 / vCirc / 60)} minutes. This is roughly where the ISS lives.`; cls = 'rb-good'; }
        else if (fast) { text = `Faster stretches the orbit into an ellipse. The far point (apogee) is now ${Math.round(ra - RE).toLocaleString('en-IN')} km up; the near point stays at 400 km. One lap takes ${(2 * Math.PI * Math.sqrt(a ** 3 / MU) / 3600).toFixed(1)} hours.`; cls = 'rb-warn'; }
        else { text = `Slower than circular, but still an orbit: the low point dips to ${Math.round(rp - RE)} km. Much lower and the air would drag it down.`; cls = 'rb-warn'; }
      }
    }
        orb.innerHTML = `
      <rect x="-180" y="-180" width="360" height="360" style="fill:var(--surface-2)"/>
      <circle cx="0" cy="0" r="${(RE * S).toFixed(1)}" style="fill:var(--accent-soft);stroke:var(--accent)"/>
      <text x="0" y="4" font-size="10" text-anchor="middle" style="fill:var(--text)">Earth</text>
      ${ell ? `<ellipse cx="0" cy="${ell.cy.toFixed(1)}" rx="${ell.rx.toFixed(1)}" ry="${ell.ry.toFixed(1)}" style="fill:none;stroke:var(--warn);stroke-width:2"/>` : ''}
      ${path ? `<path d="${path}" style="fill:none;stroke:var(--warn);stroke-width:2;stroke-dasharray:5 3"/>` : ''}
      <circle cx="0" cy="${(-R0 * S).toFixed(1)}" r="4" style="fill:var(--text)"/>
      <line x1="0" y1="${(-R0 * S).toFixed(1)}" x2="${(8 + v * 3).toFixed(1)}" y2="${(-R0 * S).toFixed(1)}" style="stroke:var(--text);stroke-width:2"/>
      <text x="${(12 + v * 3).toFixed(1)}" y="${(-R0 * S + 4).toFixed(1)}" font-size="10" style="fill:var(--muted)">speed</text>`;
    omsg.className = 'rb-msg ' + cls; omsg.textContent = text;
  }
  on(vIn, 'input', drawOrbit);
  on($('[data-role=vminus]'), 'click', () => { vIn.value = (+vIn.value - 0.25).toFixed(2); drawOrbit(); });
  on($('[data-role=vplus]'), 'click', () => { vIn.value = (+vIn.value + 0.25).toFixed(2); drawOrbit(); });
  on($('[data-role=vcirc]'), 'click', () => { vIn.value = vCirc.toFixed(2); drawOrbit(); });

  renderCount(); renderStages(); update(); resetSky(); drawOrbit();

  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    listeners.forEach(([n, ev, fn]) => n.removeEventListener(ev, fn));
    root.remove();
  };
}
