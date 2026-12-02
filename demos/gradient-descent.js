// Gradient descent: drop a ball on a bumpy loss landscape, pick learning rate and momentum, race to the deepest valley.
export const meta = { id: 'gradient-descent', title: 'Roll the ball downhill' };

// Landscape: a gentle bowl minus four Gaussian valleys. The bottom-right one is the deepest (global minimum).
const WELLS = [[0.5, -0.45, 1.0, 0.26], [-0.5, 0.45, 0.75, 0.24], [-0.55, -0.5, 0.55, 0.2], [0.45, 0.5, 0.6, 0.18]];
export function loss(x, y) {
  let v = 0.35 * (x * x + y * y);
  for (const [a, b, A, s] of WELLS) v -= A * Math.exp(-((x - a) ** 2 + (y - b) ** 2) / (2 * s * s));
  return v;
}
export function grad(x, y) {
  let gx = 0.7 * x, gy = 0.7 * y;
  for (const [a, b, A, s] of WELLS) {
    const e = A * Math.exp(-((x - a) ** 2 + (y - b) ** 2) / (2 * s * s));
    gx += e * (x - a) / (s * s); gy += e * (y - b) / (s * s);
  }
  return [gx, gy];
}
// Locate the true global minimum numerically once.
const GMIN = (() => {
  let x = 0.5, y = -0.45;
  for (let k = 0; k < 5000; k++) { const [a, b] = grad(x, y); x -= 0.01 * a; y -= 0.01 * b; }
  return { x, y, v: loss(x, y) };
})();
const LOCALS = WELLS.slice(1).map(([a, b]) => {
  let x = a, y = b;
  for (let k = 0; k < 5000; k++) { const [p, q] = grad(x, y); x -= 0.01 * p; y -= 0.01 * q; }
  return { x, y };
});

const ROUNDS = [
  { name: 'Warm-up', zone: [0.75, 1, -1, 1], where: 'the right-hand strip', par: 8, tip: 'Plain gradient descent works here. Find a learning rate that gets there fast without bouncing.' },
  { name: 'Over the ridge', zone: [-1, 1, 0.78, 1], where: 'the top strip', par: 60, tip: 'Plain descent from up here falls into a shallower valley and stops. Momentum lets the ball keep rolling over a ridge.' },
  { name: 'Long way round', zone: [-1, -0.78, -1, 1], where: 'the left-hand strip', par: 60, tip: 'Two traps on this side. You will need momentum, and a learning rate that does not fling the ball off the map.' },
];
const LRS = [0.02, 0.05, 0.1, 0.2, 0.3, 0.6, 1];
const MOMS = [0, 0.5, 0.8, 0.9, 0.95];
const MAX_STEPS = 300;

const CSS = `
.gd .gd-board{position:relative;width:100%;max-width:440px;margin:0 auto}
.gd .gd-board canvas{display:block;width:100%;aspect-ratio:1/1;border-radius:var(--radius);border:1px solid var(--border);touch-action:none;user-select:none;-webkit-user-select:none;cursor:crosshair}
.gd .gd-board.shake{animation:gd-shake .45s}
.gd .gd-flash{position:absolute;left:50%;top:42%;transform:translate(-50%,-50%);padding:.45rem .9rem;border-radius:12px;font-weight:700;font-size:1.1rem;pointer-events:none;background:var(--surface);border:2px solid var(--border);box-shadow:0 6px 24px rgba(0,0,0,.18);animation:gd-pop .5s ease both;white-space:nowrap}
.gd .gd-flash.good{border-color:var(--good);color:var(--good)}.gd .gd-flash.bad{border-color:var(--bad);color:var(--bad)}.gd .gd-flash.warn{border-color:var(--warn);color:var(--warn)}
.gd .gd-hud{position:absolute;top:.4rem;left:.4rem;right:.4rem;display:flex;justify-content:space-between;pointer-events:none;font-size:.8rem}
.gd .gd-hud span{background:color-mix(in srgb,var(--surface) 85%,transparent);border-radius:8px;padding:.1rem .45rem;font-variant-numeric:tabular-nums}
.gd .gd-seg{display:flex;flex-wrap:wrap;gap:.3rem}
.gd .gd-seg .btn{min-width:44px;padding:.3rem .5rem}
.gd .btn.on{background:var(--accent-soft);border-color:var(--accent);color:var(--accent);font-weight:600}
.gd .gd-lab{font-size:.8rem;color:var(--muted);min-width:6.5rem}
.gd .gd-hint{background:var(--surface-2);border-radius:var(--radius);padding:.65rem .85rem;font-size:.9rem;min-height:3.2rem}
.gd .gd-hint p{margin:0}
.gd .gd-chart{display:block;width:100%;height:60px}
.gd .gd-medals{display:flex;gap:.4rem;flex-wrap:wrap}
.gd .gd-medal{display:inline-flex;align-items:center;gap:.3rem;padding:.25rem .65rem;border-radius:999px;border:1px solid var(--border);font-size:.82rem;background:var(--surface)}
.gd .gd-medal.cur{border-color:var(--accent)}
.gd .gd-medal.got{border-color:var(--good);color:var(--good);background:color-mix(in srgb,var(--good) 12%,var(--surface));animation:gd-pop .45s ease}
@keyframes gd-pop{0%{transform:translate(-50%,-50%) scale(.6);opacity:0}60%{transform:translate(-50%,-50%) scale(1.08);opacity:1}100%{transform:translate(-50%,-50%) scale(1)}}
.gd .gd-medal.got{animation-name:gd-pop2}
@keyframes gd-pop2{0%{transform:scale(.8)}60%{transform:scale(1.1)}100%{transform:none}}
@keyframes gd-shake{0%,100%{transform:none}20%{transform:translateX(-6px)}40%{transform:translateX(6px)}60%{transform:translateX(-4px)}80%{transform:translateX(3px)}}
`;

function colorReader(el) {
  const c = document.createElement('canvas').getContext('2d');
  return name => {
    const v = getComputedStyle(el).getPropertyValue(name).trim() || '#888';
    c.fillStyle = '#000'; c.fillStyle = v;
    const s = c.fillStyle;
    if (s[0] === '#') return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
    const m = s.match(/[\d.]+/g) || [128, 128, 128];
    return m.slice(0, 3).map(Number);
  };
}
const rgb = (a, al = 1) => `rgba(${a[0] | 0},${a[1] | 0},${a[2] | 0},${al})`;

export function mount(el, ctx = {}) {
  const root = document.createElement('div');
  root.className = 'gd stack';
  root.innerHTML = `<style>${CSS}</style>
    <div class="gd-medals" data-k="medals"></div>
    <div class="gd-hint" data-k="hint"></div>
    <div class="gd-board" data-k="wrap">
      <canvas data-k="board" aria-label="Loss landscape: tap to drop the ball"></canvas>
      <div class="gd-hud"><span data-k="steps">steps 0</span><span data-k="lossv">loss -</span></div>
      <div data-k="flash"></div>
    </div>
    <canvas class="gd-chart" data-k="chart" aria-hidden="true"></canvas>
    <div class="stack" style="gap:.55rem">
      <div class="row"><span class="gd-lab">Learning rate</span><div class="gd-seg" data-k="lrs"></div></div>
      <div class="row"><span class="gd-lab">Momentum</span><div class="gd-seg" data-k="moms"></div></div>
      <div class="row"><span class="gd-lab">Mode</span><div class="gd-seg" data-k="mode"></div></div>
    </div>
    <p class="muted small" style="margin:0">Darker = lower loss. The star marks the deepest valley. Each step moves the ball by <span class="mono">learning rate x slope</span>, plus <span class="mono">momentum x last step</span>.</p>`;
  el.appendChild(root);
  const $ = k => root.querySelector(`[data-k="${k}"]`);
  const col = colorReader(root);
  const rm = () => document.documentElement.classList.contains('reduce-motion');

  let alive = true, timer = 0, raf = 0, finished = false;
  let lr = 0.05, mom = 0, mode = 'rounds', round = 0;
  const results = ROUNDS.map(() => null); // best steps per round
  let ball = null; // {x,y,vx,vy,path:[[x,y]],losses:[],steps,state}
  let flashT = 0;

  const board = $('board'), bctx = board.getContext('2d');
  const chart = $('chart'), cctx = chart.getContext('2d');
  let bg = null, bgKey = '';

  function seg(container, items, isOn, onPick) {
    container.innerHTML = '';
    items.forEach(it => {
      const b = document.createElement('button');
      b.className = 'btn small' + (isOn(it.v) ? ' on' : '');
      b.textContent = it.label; b.setAttribute('aria-pressed', isOn(it.v));
      b.onclick = () => { onPick(it.v); renderControls(); draw(); };
      container.appendChild(b);
    });
  }
  function medalFor(i, steps) { const p = ROUNDS[i].par; return steps <= p ? 'gold' : steps <= p * 2 ? 'silver' : 'bronze'; }
  function renderControls() {
    seg($('lrs'), LRS.map(v => ({ v, label: String(v) })), v => v === lr, v => { lr = v; });
    seg($('moms'), MOMS.map(v => ({ v, label: String(v) })), v => v === mom, v => { mom = v; });
    seg($('mode'), [{ v: 'rounds', label: 'Challenge' }, { v: 'free', label: 'Free play' }], v => v === mode, v => { mode = v; stop(); ball = null; });
    $('medals').innerHTML = ROUNDS.map((r, i) => {
      const res = results[i];
      const cls = res != null ? 'got' : (mode === 'rounds' && i === round ? 'cur' : '');
      const txt = res != null ? `${medalFor(i, res)} &middot; ${res} steps` : `par ${r.par}`;
      return `<button class="gd-medal btn small ${cls}" data-round="${i}" style="min-height:36px">${i + 1}. ${r.name}: ${txt}</button>`;
    }).join('');
  }
  function hint() {
    const R = ROUNDS[round];
    if (ball && ball.state === 'running') return `<p>Rolling... learning rate <strong>${lr}</strong>, momentum <strong>${mom}</strong>. Watch the loss chart below the board.</p>`;
    if (ball && ball.state === 'diverged') return '<p><strong>Diverged!</strong> The learning rate was so big that each step jumped past the valley onto the far wall, higher than before, until the ball flew off the map. Try a smaller learning rate.</p>';
    if (ball && ball.state === 'bouncing') return '<p><strong>Still bouncing after 300 steps.</strong> The steps are too big to settle into the valley floor: the ball keeps overshooting from wall to wall. Lower the learning rate (or the momentum).</p>';
    if (ball && ball.state === 'local') return `<p><strong>Stuck in a local minimum.</strong> Every direction is uphill here, so plain gradient descent stops, even though a deeper valley exists. ${mom < 0.8 ? 'Try more momentum.' : 'Try a different drop spot or learning rate.'}</p>`;
    if (ball && ball.state === 'global') {
      if (mode === 'rounds' && results.every(r => r != null) && round === ROUNDS.length - 1) return '<p><strong>All three rounds cleared!</strong> Replay any round for gold, or switch to free play and try to make the ball diverge on purpose.</p>';
      return `<p><strong>Global minimum in ${ball.steps} steps!</strong> ${mode === 'rounds' ? (ball.steps <= R.par ? 'Gold. ' : `Par is ${R.par}. Can you beat it? `) : ''}Tap the board to try again.</p>`;
    }
    if (mode === 'free') return '<p><strong>Free play.</strong> Tap anywhere to drop the ball. Try learning rate 1 to watch it diverge, or 0.02 to watch it crawl.</p>';
    return `<p><strong>Round ${round + 1}: ${R.name}.</strong> Tap inside the glowing zone (${R.where}) to drop the ball and reach the star in as few steps as you can. ${R.tip}</p>`;
  }

  function size() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round((board.clientWidth || 320) * dpr);
    if (board.width !== w) { board.width = board.height = w; }
    const cw = Math.round((chart.clientWidth || 320) * dpr);
    if (chart.width !== cw) { chart.width = cw; chart.height = Math.round(60 * dpr); }
  }
  const toPx = (x, y, W) => [(x + 1) / 2 * W, (1 - y) / 2 * W];

  function buildBg() {
    const W = board.width;
    const A = col('--accent'), S = col('--surface'), T = col('--text');
    const key = W + '|' + A + S;
    if (bg && bgKey === key) return;
    bgKey = key;
    const R = Math.min(W, 420);
    const c = document.createElement('canvas'); c.width = c.height = R;
    const g = c.getContext('2d'), im = g.createImageData(R, R);
    const vals = new Float32Array(R * R);
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
      const v = loss((i + 0.5) / R * 2 - 1, 1 - (j + 0.5) / R * 2);
      vals[j * R + i] = v; if (v < lo) lo = v; if (v > hi) hi = v;
    }
    const BANDS = 16;
    const band = v => Math.floor(Math.pow((v - lo) / (hi - lo), 0.7) * BANDS);
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
      const v = vals[j * R + i], t = Math.pow((v - lo) / (hi - lo), 0.7);
      const b = band(v);
      const edge = (i + 1 < R && band(vals[j * R + i + 1]) !== b) || (j + 1 < R && band(vals[(j + 1) * R + i]) !== b);
      let k = 0.85 * (1 - t);
      const o = (j * R + i) * 4;
      for (let ch = 0; ch < 3; ch++) {
        let c0 = S[ch] + (A[ch] - S[ch]) * k;
        if (edge) c0 = c0 + (T[ch] - c0) * 0.18;
        im.data[o + ch] = c0;
      }
      im.data[o + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    bg = c;
  }

  function star(g, x, y, r, fill, stroke) {
    g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    g.closePath(); g.fillStyle = fill; g.fill(); g.lineWidth = r * 0.18; g.strokeStyle = stroke; g.stroke();
  }

  function draw() {
    if (!alive) return;
    size(); buildBg();
    const W = board.width, u = W / 100;
    bctx.imageSmoothingEnabled = true;
    bctx.drawImage(bg, 0, 0, W, W);
    const T = col('--text'), warn = col('--warn'), S = col('--surface'), good = col('--good'), bad = col('--bad'), acc = col('--accent');
    // drop zone
    if (mode === 'rounds' && (!ball || ball.state !== 'running')) {
      const [x0, x1, y0, y1] = ROUNDS[round].zone;
      const [px0, py0] = toPx(x0, y1, W), [px1, py1] = toPx(x1, y0, W);
      const pulse = rm() ? 0.5 : 0.5 + 0.5 * Math.sin(performance.now() / 300);
      bctx.fillStyle = rgb(warn, 0.12 + 0.12 * pulse); bctx.fillRect(px0, py0, px1 - px0, py1 - py0);
      bctx.setLineDash([u * 1.5, u]); bctx.lineWidth = u * 0.5; bctx.strokeStyle = rgb(warn, 0.9);
      bctx.strokeRect(px0 + u * 0.3, py0 + u * 0.3, px1 - px0 - u * 0.6, py1 - py0 - u * 0.6); bctx.setLineDash([]);
    }
    // minima markers
    for (const m of LOCALS) { const [x, y] = toPx(m.x, m.y, W); bctx.beginPath(); bctx.arc(x, y, u * 0.9, 0, Math.PI * 2); bctx.fillStyle = rgb(T, 0.35); bctx.fill(); }
    const [gx, gy] = toPx(GMIN.x, GMIN.y, W);
    star(bctx, gx, gy, u * 3.2, rgb(warn), rgb(S));
    // path
    if (ball) {
      const ok = ball.state === 'global', pathCol = ball.state === 'diverged' ? bad : ok ? good : T;
      bctx.lineWidth = u * 0.6; bctx.strokeStyle = rgb(pathCol, 0.85); bctx.lineJoin = 'round';
      bctx.beginPath();
      ball.path.forEach(([x, y], i) => { const [px, py] = toPx(x, y, W); i ? bctx.lineTo(px, py) : bctx.moveTo(px, py); });
      bctx.stroke();
      bctx.fillStyle = rgb(pathCol, 0.9);
      ball.path.forEach(([x, y]) => { const [px, py] = toPx(x, y, W); bctx.beginPath(); bctx.arc(px, py, u * 0.6, 0, Math.PI * 2); bctx.fill(); });
      const [bx, by] = toPx(ball.x, ball.y, W);
      if (Math.abs(ball.x) <= 1.1 && Math.abs(ball.y) <= 1.1) {
        bctx.beginPath(); bctx.arc(bx, by, u * 2.6, 0, Math.PI * 2);
        bctx.fillStyle = rgb(acc); bctx.fill(); bctx.lineWidth = u * 0.8; bctx.strokeStyle = rgb(S); bctx.stroke();
        bctx.beginPath(); bctx.arc(bx - u * 0.8, by - u * 0.8, u * 0.8, 0, Math.PI * 2); bctx.fillStyle = rgb(S, 0.7); bctx.fill();
      }
    }
    // chart of loss per step
    const cw = chart.width, ch = chart.height;
    cctx.fillStyle = rgb(col('--surface-2')); cctx.fillRect(0, 0, cw, ch);
    cctx.fillStyle = rgb(col('--muted')); cctx.font = `${Math.round(ch / 5)}px system-ui,sans-serif`;
    cctx.fillText('loss per step', 6, ch / 5 + 2);
    if (ball && ball.losses.length > 1) {
      const L = ball.losses, n = Math.max(L.length, 20);
      const lo = GMIN.v - 0.05, hi = Math.max(0.6, ...L.filter(isFinite).map(v => Math.min(v, 3)));
      const yOf = v => ch - 4 - (Math.min(v, hi) - lo) / (hi - lo) * (ch - 8);
      cctx.setLineDash([4, 4]); cctx.strokeStyle = rgb(warn); cctx.lineWidth = 1.5;
      cctx.beginPath(); cctx.moveTo(0, yOf(GMIN.v)); cctx.lineTo(cw, yOf(GMIN.v)); cctx.stroke(); cctx.setLineDash([]);
      cctx.strokeStyle = rgb(acc); cctx.lineWidth = 2; cctx.beginPath();
      L.forEach((v, i) => { const x = i / (n - 1) * cw; i ? cctx.lineTo(x, yOf(v)) : cctx.moveTo(x, yOf(v)); });
      cctx.stroke();
    }
    $('steps').textContent = `steps ${ball ? ball.steps : 0}`;
    $('lossv').textContent = ball ? `loss ${isFinite(ball.losses[ball.losses.length - 1]) ? ball.losses[ball.losses.length - 1].toFixed(3) : 'huge'}` : 'loss -';
  }

  function flash(text, kind) {
    $('flash').innerHTML = `<div class="gd-flash ${kind}">${text}</div>`;
    clearTimeout(flashT);
    flashT = setTimeout(() => { if (alive) $('flash').innerHTML = ''; }, 1600);
    if (kind === 'bad' && !rm()) { const w = $('wrap'); w.classList.remove('shake'); void w.offsetWidth; w.classList.add('shake'); }
  }

  // one physics step; returns new state
  function stepBall() {
    const [gx, gy] = grad(ball.x, ball.y);
    ball.vx = mom * ball.vx - lr * gx; ball.vy = mom * ball.vy - lr * gy;
    ball.x += ball.vx; ball.y += ball.vy; ball.steps++;
    ball.path.push([ball.x, ball.y]);
    ball.losses.push(loss(ball.x, ball.y));
    if (!isFinite(ball.x) || Math.abs(ball.x) > 1.5 || Math.abs(ball.y) > 1.5) return 'diverged';
    const [cx, cy] = grad(ball.x, ball.y);
    if (Math.hypot(cx, cy) < 0.02 && Math.hypot(ball.vx, ball.vy) < 0.003) return Math.hypot(ball.x - GMIN.x, ball.y - GMIN.y) < 0.06 ? 'global' : 'local';
    if (ball.steps >= MAX_STEPS) return 'bouncing';
    return 'running';
  }

  function finish(state) {
    ball.state = state;
    stop();
    if (state === 'global') {
      flash(`Deepest valley! ${ball.steps} steps`, 'good');
      if (mode === 'rounds') {
        const prev = results[round];
        if (prev == null || ball.steps < prev) results[round] = ball.steps;
        if (results.every(r => r != null) && !finished) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } }
        const next = results.findIndex(r => r == null);
        if (prev == null && next >= 0) {
          const nr = next;
          setTimeout(() => { if (alive && mode === 'rounds' && (!ball || ball.state !== 'running')) { round = nr; ball = null; renderControls(); draw(); $('hint').innerHTML = hint(); } }, 2200);
        }
      }
    } else if (state === 'diverged') flash('Diverged!', 'bad');
    else if (state === 'local') flash('Stuck in a local valley', 'warn');
    else if (state === 'bouncing') flash('Still bouncing', 'warn');
    renderControls(); draw();
    $('hint').innerHTML = hint();
  }

  function stop() { clearTimeout(timer); timer = 0; }
  function tick() {
    timer = 0;
    if (!alive || !ball || ball.state !== 'running') return;
    const n = ball.steps > 60 ? 3 : 1; // speed up long runs
    let s = 'running';
    for (let i = 0; i < n && s === 'running'; i++) s = stepBall();
    if (s !== 'running') { finish(s); return; }
    draw();
    timer = setTimeout(tick, 90);
  }
  function drop(x, y) {
    stop();
    ball = { x, y, vx: 0, vy: 0, path: [[x, y]], losses: [loss(x, y)], steps: 0, state: 'running' };
    $('flash').innerHTML = '';
    $('hint').innerHTML = hint();
    if (rm()) {
      let s = 'running';
      while (s === 'running') s = stepBall();
      finish(s);
    } else { draw(); timer = setTimeout(tick, 120); }
  }

  const onDown = e => {
    const r = board.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 2 - 1, y = 1 - ((e.clientY - r.top) / r.height) * 2;
    if (mode === 'rounds') {
      const [x0, x1, y0, y1] = ROUNDS[round].zone;
      if (x < x0 || x > x1 || y < y0 || y > y1) { flash('Drop inside the zone', 'warn'); return; }
    }
    drop(Math.max(-0.99, Math.min(0.99, x)), Math.max(-0.99, Math.min(0.99, y)));
  };
  board.addEventListener('pointerdown', onDown);
  const onMedal = e => {
    const b = e.target.closest('[data-round]');
    if (!b) return;
    mode = 'rounds'; round = +b.dataset.round; stop(); ball = null;
    renderControls(); draw(); $('hint').innerHTML = hint();
  };
  $('medals').addEventListener('click', onMedal);

  // gentle pulse of the drop zone while idle
  let idleN = 0;
  function idle() {
    raf = 0;
    if (!alive) return;
    if (++idleN % 3 === 0 && !document.hidden && !rm() && mode === 'rounds' && (!ball || ball.state !== 'running')) draw();
    raf = requestAnimationFrame(idle);
  }
  if (!rm()) raf = requestAnimationFrame(idle);

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(() => draw()); ro.observe(board); }
  let mo = null;
  if (typeof MutationObserver !== 'undefined') { mo = new MutationObserver(() => { bg = null; draw(); }); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); }

  renderControls(); draw(); $('hint').innerHTML = hint();

  return () => {
    alive = false; stop(); clearTimeout(flashT);
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (ro) ro.disconnect();
    if (mo) mo.disconnect();
    board.removeEventListener('pointerdown', onDown);
    root.remove();
  };
}
