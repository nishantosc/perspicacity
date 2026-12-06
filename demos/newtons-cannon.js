// Newton's cannon: fire a cannonball sideways from a very tall mountain, faster and
// faster, until it falls all the way round the Earth (an orbit) or escapes for good.
// Real numbers: Earth's radius and gravity, no air. The view zooms out for big orbits.
export const meta = { id: 'newtons-cannon', title: "Newton's cannon: falling round the world" };

const R = 6371;          // km, Earth's radius
const GM = 398600;       // km^3/s^2, Earth's gravity
const H = 200;           // km, height of the (imaginary) mountain top, above the air
const R0 = R + H;
const V_CIRC = Math.sqrt(GM / R0);      // about 7.79 km/s
const V_ESC = Math.sqrt(2 * GM / R0);   // about 11.0 km/s
const MAX_SHOTS = 6;

// One RK4 step of plain inverse-square gravity. s = [x, y, vx, vy] in km and km/s.
export function step(s, dt) {
  const f = ([x, y, vx, vy]) => { const r3 = Math.pow(x * x + y * y, 1.5); return [vx, vy, -GM * x / r3, -GM * y / r3]; };
  const add = (a, b, k) => a.map((v, i) => v + b[i] * k);
  const k1 = f(s), k2 = f(add(s, k1, dt / 2)), k3 = f(add(s, k2, dt / 2)), k4 = f(add(s, k3, dt));
  return s.map((v, i) => v + dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
}

export function mount(el, ctx = {}) {
  const uid = 'nc' + Math.random().toString(36).slice(2, 8);
  const root = document.createElement('div');
  root.className = 'stack ' + uid;
  root.innerHTML = `
  <style>
    .${uid} canvas{display:block;width:100%;max-width:640px;margin:0 auto;border-radius:var(--radius);background:var(--surface-2);touch-action:manipulation}
    .${uid} .nc-step{background:var(--surface-2);border-radius:var(--radius);padding:.65rem .8rem;font-size:.92rem;min-height:3.2em}
    .${uid} .nc-ctrl{display:flex;flex-direction:column;gap:.3rem}
    .${uid} .nc-ctrl label{display:flex;justify-content:space-between;gap:.5rem;font-size:.9rem}
    .${uid} .nc-ctrl input{width:100%}
    .${uid} .nc-goal{border:1px dashed var(--border);border-radius:var(--radius);padding:.6rem .8rem;font-size:.88rem}
    .${uid} .nc-goal ul{margin:.3rem 0 0;padding-left:1.1rem}
    .${uid} .nc-goal li.ok{color:var(--good)}
    .${uid} .nc-log{display:flex;flex-wrap:wrap;gap:.35rem}
    .${uid} .nc-win{background:var(--accent-soft);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
    .${uid} [hidden]{display:none!important}
  </style>
  <canvas aria-label="Earth with a tall mountain and the paths of cannonballs"></canvas>
  <div class="nc-step"></div>
  <div class="nc-ctrl">
    <label><span>Launch speed (sideways)</span><b class="mono nc-v"></b></label>
    <input class="slider nc-speed" type="range" min="0.5" max="12" step="0.1" value="3">
  </div>
  <div class="row"><button type="button" class="btn primary nc-fire">Fire</button><button type="button" class="btn nc-clear">Clear paths</button></div>
  <div class="nc-log"></div>
  <div class="nc-goal"></div>
  <div class="nc-win" hidden></div>`;
  el.append(root);

  const cv = root.querySelector('canvas'), g = cv.getContext('2d');
  const stepEl = root.querySelector('.nc-step'), vEl = root.querySelector('.nc-v');
  const speed = root.querySelector('.nc-speed'), fire = root.querySelector('.nc-fire'), clear = root.querySelector('.nc-clear');
  const logEl = root.querySelector('.nc-log'), goalEl = root.querySelector('.nc-goal'), win = root.querySelector('.nc-win');
  const css = n => getComputedStyle(root).getPropertyValue(n).trim() || '#888';

  let alive = true, raf = 0, doneCalled = false, W = 360, Hh = 330, dpr = 1;
  let shots = [];       // { pts: [[x,y]], s, v, angle, lastAng, state, msg }
  let live = null;      // shot currently flying
  let zoom = 1, zoomTarget = 1;
  const goals = { far: false, orbit: false, escape: false };

  function size() {
    W = Math.max(280, Math.min(640, root.clientWidth || 360));
    Hh = Math.round(W * 0.92);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = W * dpr; cv.height = Hh * dpr; cv.style.height = Hh + 'px';
    draw();
  }

  // km -> pixels. Earth centre sits a little below the middle so the mountain is visible.
  const scale = () => (Math.min(W, Hh) * 0.3) / R / zoom;
  const cx = () => W / 2, cy = () => Hh * 0.56;
  const px = ([x, y]) => [cx() + x * scale(), cy() - y * scale()];

  function draw() {
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, Hh);
    const k = scale();
    // stars for flavour: fixed grid of faint dots
    g.fillStyle = css('--border');
    for (let i = 0; i < 40; i++) g.fillRect((i * 97) % W, (i * 53 + 17) % Hh, 1.5, 1.5);
    // Earth
    g.beginPath(); g.arc(cx(), cy(), R * k, 0, Math.PI * 2);
    g.fillStyle = css('--accent-soft'); g.fill();
    g.lineWidth = 2; g.strokeStyle = css('--accent'); g.stroke();
    // circular-orbit guide (faint)
    g.beginPath(); g.setLineDash([4, 6]); g.arc(cx(), cy(), R0 * k, 0, Math.PI * 2);
    g.strokeStyle = css('--border'); g.lineWidth = 1; g.stroke(); g.setLineDash([]);
    // mountain (drawn exaggerated so it is visible) with Newton's cannon on top
    const topY = cy() - R0 * k, baseY = cy() - R * k + 2, mw = Math.max(18, R * k * 0.22);
    g.beginPath(); g.moveTo(cx() - mw, baseY + 6); g.lineTo(cx(), topY); g.lineTo(cx() + mw, baseY + 6); g.closePath();
    g.fillStyle = css('--muted'); g.fill();
    g.fillStyle = css('--text'); g.fillRect(cx() - 2, topY - 5, 12, 4);
    // paths, oldest faintest
    shots.forEach((s, i) => {
      if (s.pts.length < 2) return;
      g.globalAlpha = s === live ? 1 : 0.35 + 0.65 * (i + 1) / shots.length;
      g.strokeStyle = s.state === 'orbit' ? css('--good') : s.state === 'escape' ? css('--warn') : s.state === 'crash' ? css('--bad') : css('--accent');
      g.lineWidth = s === live ? 2.5 : 1.8;
      g.beginPath();
      s.pts.forEach((p, j) => { const [a, b] = px(p); j ? g.lineTo(a, b) : g.moveTo(a, b); });
      g.stroke();
      const [a, b] = px(s.pts[s.pts.length - 1]);
      g.globalAlpha = 1; g.fillStyle = g.strokeStyle; g.beginPath(); g.arc(a, b, s === live ? 4.5 : 3, 0, Math.PI * 2); g.fill();
    });
    g.globalAlpha = 1;
    g.fillStyle = css('--muted'); g.font = '12px system-ui,sans-serif';
    g.fillText(zoom > 1.05 ? `zoomed out ${zoom.toFixed(1)}x` : 'mountain not to scale; no air', 8, Hh - 10);
  }

  function launch() {
    if (live) return;
    const v = +speed.value;
    const s = { pts: [[0, R0]], s: [0, R0, v, 0], v, angle: 0, lastAng: Math.atan2(R0, 0), state: 'flying', maxR: R0, t: 0 };
    shots.push(s); if (shots.length > MAX_SHOTS) shots.shift();
    live = s; fire.disabled = true;
    stepEl.textContent = `Fired at ${v.toFixed(1)} km/s. Gravity pulls it down the whole time; the question is whether the ground curves away fast enough.`;
    if (!raf) raf = requestAnimationFrame(tick);
  }

  function finish(s, state) {
    s.state = state; live = null; fire.disabled = false;
    const ground = (s.angle * R).toFixed(0);
    let chip = '', msg = '';
    if (state === 'crash') {
      chip = `${s.v.toFixed(1)} km/s: landed ${Number(ground).toLocaleString()} km away`;
      msg = s.angle * R < 1000
        ? 'It curved down and hit the ground. Faster means it lands further away, try more speed.'
        : s.v < V_CIRC * 0.9
          ? `It landed ${Number(ground).toLocaleString()} km away. At this speed the Earth's curve starts to matter: the ground drops away beneath the ball as it falls.`
          : 'It dipped below the mountain top on its way round and clipped the surface. Nearly there!';
      if (s.angle * R >= 1000) goals.far = true;
    } else if (state === 'orbit') {
      const ecc = (s.maxR - R0) / (s.maxR + R0);
      chip = `${s.v.toFixed(1)} km/s: orbit (${s.period} min a lap)`;
      msg = `Orbit! It fell all the way round and came back to the mountain in ${s.period} minutes. It never stopped falling; it just kept missing the Earth. ${ecc < 0.03 ? 'Almost a perfect circle: about 7.8 km/s at this height, like the International Space Station.' : 'Notice the stretched ellipse: extra speed lifts the far side of the orbit.'}`;
      goals.orbit = true;
    } else {
      chip = `${s.v.toFixed(1)} km/s: ${s.far ? 'past the Moon' : 'escaped'}`;
      msg = s.far ? `It sailed out past the Moon's distance before gravity could turn it round. A touch faster, above about ${V_ESC.toFixed(1)} km/s, and it would never come back at all.` : `Escape! Above about ${V_ESC.toFixed(1)} km/s gravity can slow the ball but never turn it round. It leaves Earth for good. That is roughly the speed spacecraft need to head for the Moon or planets.`;
      goals.escape = true;
    }
    s.msg = msg; stepEl.textContent = msg;
    const c = document.createElement('span'); c.className = 'chip'; c.textContent = chip; logEl.prepend(c);
    while (logEl.children.length > MAX_SHOTS) logEl.lastChild.remove();
    renderGoals();
  }

  function tick() {
    raf = 0;
    if (!alive) return;
    const s = live;
    if (s) {
      // More simulated time per frame when the ball is far away, so big orbits don't take forever.
      for (let n = 0; n < 8 && s.state === 'flying'; n++) {
        const r = Math.hypot(s.s[0], s.s[1]);
        const dt = 2.5 * Math.pow(r / R, 1.5);
        s.s = step(s.s, dt); s.t += dt;
        const [x, y] = s.s, rr = Math.hypot(x, y);
        const ang = Math.atan2(y, x);
        let d = s.lastAng - ang; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
        s.angle += d; s.lastAng = ang; s.maxR = Math.max(s.maxR, rr);
        s.pts.push([x, y]);
        if (rr <= R) { s.pts.push([x, y]); finish(s, 'crash'); break; }
        const energy = (s.s[2] ** 2 + s.s[3] ** 2) / 2 - GM / rr;
        if ((energy >= 0 && rr > 6 * R) || rr > 60 * R) { s.far = energy < 0; finish(s, 'escape'); break; }
        if (s.angle >= 2 * Math.PI) { s.pts.push([0, R0]); s.period = Math.round(s.t / 60); finish(s, 'orbit'); break; }
        if (s.t > 2e6) { s.far = true; finish(s, 'escape'); break; }
      }
      if (s.pts.length > 3000) s.pts = s.pts.filter((_, i) => i % 2 === 0);
    }
    // Zoom to keep the active (or largest recent) path in view.
    const need = Math.max(R0, ...shots.map(x => x.state === 'escape' ? Math.min(x.maxR, 6 * R) : x.maxR)) / R;
    zoomTarget = Math.max(1, Math.min(12, need) / 1.45);
    zoom += (zoomTarget - zoom) * 0.08;
    draw();
    if (live || Math.abs(zoomTarget - zoom) > 0.01) raf = requestAnimationFrame(tick);
  }

  function renderGoals() {
    goalEl.textContent = '';
    const b = document.createElement('strong'); b.textContent = 'Goals'; goalEl.append(b);
    const ul = document.createElement('ul');
    [[goals.far, 'Land a cannonball more than 1,000 km away'], [goals.orbit, 'Make it fall all the way round: an orbit'], [goals.escape, 'Fire so fast it never comes back']]
      .forEach(([ok, t]) => { const li = document.createElement('li'); if (ok) li.className = 'ok'; li.textContent = (ok ? 'Done: ' : '') + t; ul.append(li); });
    goalEl.append(ul);
    if (goals.far && goals.orbit && goals.escape && !doneCalled) {
      doneCalled = true; win.hidden = false;
      win.textContent = "That is Newton's own thought experiment from the 1680s. The Moon is doing exactly what your orbiting cannonball did: falling towards Earth forever while moving sideways fast enough to keep missing. One law of gravity explains the falling apple, the cannonball and the Moon.";
      ctx.done && ctx.done();
    }
  }

  const showV = () => { const v = +speed.value; vEl.textContent = `${v.toFixed(1)} km/s (${Math.round(v * 3600).toLocaleString()} km/h)`; };
  const onInput = () => showV();
  const onClear = () => { if (live) return; shots = []; logEl.textContent = ''; zoom = zoomTarget = 1; draw(); stepEl.textContent = 'Paths cleared. Pick a speed and fire again.'; };
  speed.addEventListener('input', onInput);
  fire.addEventListener('click', launch);
  clear.addEventListener('click', onClear);

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(() => { if (alive) size(); }); ro.observe(root); }
  stepEl.textContent = 'Newton imagined a mountain so tall it pokes above the air, with a cannon on top. Fire a ball sideways. Slow shots fall nearby. What happens if you keep firing faster?';
  showV(); renderGoals(); size();

  return () => {
    alive = false;
    if (raf) cancelAnimationFrame(raf); raf = 0;
    if (ro) ro.disconnect();
    speed.removeEventListener('input', onInput);
    fire.removeEventListener('click', launch);
    clear.removeEventListener('click', onClear);
    root.remove();
  };
}
