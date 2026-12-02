// Neural playground: a tiny network (2 inputs -> hidden tanh layer(s) -> 1 sigmoid output) trained live on 2D points.
export const meta = { id: 'neural-playground', title: 'Train a tiny brain' };

// ---------- data ----------
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function gauss(r) { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
const TURNS = 1.9;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function makeData(kind, seed = 7) {
  const r = rng(seed), pts = [];
  if (kind === 'blobs') {
    for (let i = 0; i < 60; i++) pts.push({ x: -0.45 + gauss(r) * 0.2, y: -0.35 + gauss(r) * 0.2, c: 0 });
    for (let i = 0; i < 60; i++) pts.push({ x: 0.45 + gauss(r) * 0.2, y: 0.4 + gauss(r) * 0.2, c: 1 });
  } else if (kind === 'xor') {
    while (pts.length < 140) {
      const x = r() * 1.8 - 0.9, y = r() * 1.8 - 0.9;
      if (Math.abs(x) < 0.1 || Math.abs(y) < 0.1) continue;
      pts.push({ x, y, c: x * y > 0 ? 0 : 1 });
    }
  } else if (kind === 'circle') {
    for (let i = 0; i < 140; i++) {
      const inner = i % 2 === 0, a = r() * Math.PI * 2;
      const rad = inner ? Math.sqrt(r()) * 0.42 : 0.62 + r() * 0.3;
      pts.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad, c: inner ? 1 : 0 });
    }
  } else if (kind === 'spiral') {
    const n = 80;
    for (let arm = 0; arm < 2; arm++) for (let i = 0; i < n; i++) {
      const t = i / n, rad = 0.08 + 0.82 * t, a = t * TURNS * Math.PI * 2 + arm * Math.PI;
      pts.push({ x: Math.cos(a) * rad + gauss(r) * 0.025, y: Math.sin(a) * rad + gauss(r) * 0.025, c: arm });
    }
  }
  pts.forEach(p => { p.x = clamp(p.x, -0.98, 0.98); p.y = clamp(p.y, -0.98, 0.98); });
  return pts;
}

// ---------- network ----------
export function makeNet(sizes, seed = 1) {
  const r = rng(seed);
  const layers = [];
  for (let l = 1; l < sizes.length; l++) {
    const nin = sizes[l - 1], nout = sizes[l], lim = Math.sqrt(6 / (nin + nout));
    const L = { nin, nout, W: new Float64Array(nin * nout), b: new Float64Array(nout) };
    for (let i = 0; i < L.W.length; i++) L.W[i] = (r() * 2 - 1) * lim;
    for (const k of ['gW', 'mW', 'vW']) L[k] = new Float64Array(nin * nout);
    for (const k of ['gb', 'mb', 'vb']) L[k] = new Float64Array(nout);
    L.a = new Float64Array(nout); L.d = new Float64Array(nout);
    layers.push(L);
  }
  return { sizes, layers, t: 0, inp: new Float64Array(2) };
}
export function predict(net, x, y) {
  let prev = net.inp; prev[0] = x; prev[1] = y;
  const n = net.layers.length;
  for (let l = 0; l < n; l++) {
    const L = net.layers[l], last = l === n - 1;
    for (let o = 0; o < L.nout; o++) {
      let s = L.b[o];
      const off = o * L.nin;
      for (let i = 0; i < L.nin; i++) s += L.W[off + i] * prev[i];
      L.a[o] = last ? 1 / (1 + Math.exp(-s)) : Math.tanh(s);
    }
    prev = L.a;
  }
  return net.layers[n - 1].a[0];
}
// One full-batch epoch with Adam. Returns mean binary cross-entropy before the update.
export function trainEpoch(net, data, lr) {
  const Ls = net.layers, n = Ls.length;
  for (const L of Ls) { L.gW.fill(0); L.gb.fill(0); }
  let loss = 0;
  for (const p of data) {
    const out = predict(net, p.x, p.y);
    const q = clamp(out, 1e-7, 1 - 1e-7);
    loss -= p.c ? Math.log(q) : Math.log(1 - q);
    Ls[n - 1].d[0] = out - p.c; // dLoss/dz for sigmoid + cross-entropy
    for (let l = n - 1; l >= 0; l--) {
      const L = Ls[l], prev = l ? Ls[l - 1].a : net.inp;
      for (let o = 0; o < L.nout; o++) {
        const d = L.d[o], off = o * L.nin;
        L.gb[o] += d;
        for (let i = 0; i < L.nin; i++) L.gW[off + i] += d * prev[i];
      }
      if (l) {
        const P = Ls[l - 1];
        for (let i = 0; i < L.nin; i++) {
          let s = 0;
          for (let o = 0; o < L.nout; o++) s += L.W[o * L.nin + i] * L.d[o];
          P.d[i] = s * (1 - P.a[i] * P.a[i]);
        }
      }
    }
  }
  const m = data.length || 1;
  net.t++;
  const b1 = 0.9, b2 = 0.999, c1 = 1 - Math.pow(b1, net.t), c2 = 1 - Math.pow(b2, net.t);
  const upd = (w, g, mm, vv) => {
    for (let i = 0; i < w.length; i++) {
      const gi = g[i] / m;
      mm[i] = b1 * mm[i] + (1 - b1) * gi;
      vv[i] = b2 * vv[i] + (1 - b2) * gi * gi;
      w[i] -= lr * (mm[i] / c1) / (Math.sqrt(vv[i] / c2) + 1e-8);
    }
  };
  for (const L of Ls) { upd(L.W, L.gW, L.mW, L.vW); upd(L.b, L.gb, L.mb, L.vb); }
  return loss / m;
}

// ---------- UI ----------
const CHALLENGES = [
  { id: 'blobs', label: 'Blobs', target: 0.05 },
  { id: 'xor', label: 'XOR', target: 0.1 },
  { id: 'circle', label: 'Circle', target: 0.1 },
  { id: 'spiral', label: 'Spiral', target: 0.1 },
];
const LRS = [0.003, 0.01, 0.03, 0.1, 0.3, 1];

const CSS = `
.np canvas{display:block;touch-action:none;user-select:none;-webkit-user-select:none}
.np .np-board{position:relative;width:100%;max-width:420px;margin:0 auto}
.np .np-board canvas{width:100%;aspect-ratio:1/1;border-radius:var(--radius);border:1px solid var(--border);cursor:crosshair}
.np .np-hud{position:absolute;top:.4rem;left:.4rem;right:.4rem;display:flex;justify-content:space-between;pointer-events:none;font-size:.8rem}
.np .np-hud span{background:color-mix(in srgb,var(--surface) 85%,transparent);border-radius:8px;padding:.1rem .45rem}
.np .np-loss{font-size:1.6rem;font-weight:700;font-variant-numeric:tabular-nums;line-height:1.1}
.np .np-loss.win{color:var(--good)}
.np .np-chart{width:100%;height:64px}
.np .np-seg{display:flex;flex-wrap:wrap;gap:.3rem}
.np .np-seg .btn{min-width:40px;padding:.3rem .55rem}
.np .btn.on{background:var(--accent-soft);border-color:var(--accent);color:var(--accent);font-weight:600}
.np .np-dot{display:inline-block;width:.85rem;height:.85rem;border-radius:50%}
.np .np-lab{font-size:.8rem;color:var(--muted);min-width:5.5rem}
.np .np-ch{display:inline-flex;align-items:center;gap:.3rem;padding:.25rem .65rem;border-radius:999px;border:1px solid var(--border);font-size:.82rem;background:var(--surface)}
.np .np-ch.won{border-color:var(--good);color:var(--good);background:color-mix(in srgb,var(--good) 12%,var(--surface));animation:np-pop .45s ease}
.np .np-hint{background:var(--surface-2);border-radius:var(--radius);padding:.65rem .85rem;font-size:.9rem;min-height:3.2rem}
.np .np-hint p{margin:0}
.np .np-banner{border:2px solid var(--good);border-radius:var(--radius);padding:.6rem .8rem;background:color-mix(in srgb,var(--good) 12%,var(--surface));animation:np-pop .5s ease}
@keyframes np-pop{0%{transform:scale(.9);opacity:.3}60%{transform:scale(1.05)}100%{transform:none;opacity:1}}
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
const rgb = a => `rgb(${a[0] | 0},${a[1] | 0},${a[2] | 0})`;

export function mount(el, ctx = {}) {
  const root = document.createElement('div');
  root.className = 'np stack';
  root.innerHTML = `<style>${CSS}</style>
    <div class="np-hint" data-k="hint"></div>
    <div class="np-board">
      <canvas data-k="board" aria-label="Training board: tap to add points"></canvas>
      <div class="np-hud"><span data-k="epoch">epoch 0</span><span data-k="acc">accuracy -</span></div>
    </div>
    <div class="row" style="justify-content:space-between;align-items:flex-end">
      <div><div class="muted small">loss (lower is better)</div><div class="np-loss" data-k="loss">-</div></div>
      <div class="row">
        <button class="btn primary" data-k="play" style="min-width:6.5rem">Train</button>
        <button class="btn" data-k="reset" title="New random weights">Reset</button>
      </div>
    </div>
    <canvas class="np-chart" data-k="chart" aria-hidden="true"></canvas>
    <div class="row" data-k="chs" aria-label="Challenges"></div>
    <div data-k="banner"></div>
    <div class="stack" style="gap:.55rem">
      <div class="row"><span class="np-lab">Data</span><div class="np-seg" data-k="presets"></div></div>
      <div class="row"><span class="np-lab">Tap adds</span><div class="np-seg" data-k="paint"></div></div>
      <div class="row"><span class="np-lab">Hidden units</span><div class="np-seg" data-k="units"></div></div>
      <div class="row"><span class="np-lab">Layers</span><div class="np-seg" data-k="layers"></div></div>
      <div class="row"><span class="np-lab">Learning rate</span><div class="np-seg" data-k="lrs"></div></div>
    </div>`;
  el.appendChild(root);
  const $ = k => root.querySelector(`[data-k="${k}"]`);
  const col = colorReader(root);
  const rm = () => document.documentElement.classList.contains('reduce-motion');

  let alive = true, raf = 0, running = false, finished = false;
  let preset = 'spiral', data = makeData('spiral'), units = 4, nLayers = 1, lr = 0.03, paint = 0;
  let net, epoch = 0, loss = NaN, hist = [], seed = 1, frame = 0, best = Infinity, lastT = 0;
  const won = new Set();

  function newNet() {
    const sizes = [2]; for (let i = 0; i < nLayers; i++) sizes.push(units); sizes.push(1);
    net = makeNet(sizes, seed++); epoch = 0; hist = []; loss = NaN; best = Infinity;
  }
  newNet();

  function seg(container, items, isOn, onPick) {
    container.innerHTML = '';
    items.forEach(it => {
      const b = document.createElement('button');
      b.className = 'btn small' + (isOn(it.v) ? ' on' : '');
      b.innerHTML = it.html; b.setAttribute('aria-pressed', isOn(it.v));
      b.onclick = () => { onPick(it.v); renderControls(); draw(); };
      container.appendChild(b);
    });
  }
  function renderControls() {
    seg($('presets'), ['blobs', 'xor', 'circle', 'spiral'].map(v => ({ v, html: v === 'xor' ? 'XOR' : v[0].toUpperCase() + v.slice(1) })).concat([{ v: 'clear', html: 'Empty' }]),
      v => v === preset, v => { preset = v === 'clear' ? 'custom' : v; data = v === 'clear' ? [] : makeData(v, 7); newNet(); });
    seg($('paint'), [{ v: 0, html: '<span class="np-dot" style="background:var(--accent)"></span> blue' }, { v: 1, html: '<span class="np-dot" style="background:var(--warn)"></span> orange' }],
      v => v === paint, v => { paint = v; });
    seg($('units'), [1, 2, 3, 4, 5, 6, 7, 8].map(v => ({ v, html: String(v) })), v => v === units, v => { units = v; newNet(); });
    seg($('layers'), [{ v: 1, html: '1 layer' }, { v: 2, html: '2 layers' }], v => v === nLayers, v => { nLayers = v; newNet(); });
    seg($('lrs'), LRS.map(v => ({ v, html: String(v) })), v => v === lr, v => { lr = v; });
    $('chs').innerHTML = CHALLENGES.map(c => `<span class="np-ch ${won.has(c.id) ? 'won' : ''}">${won.has(c.id) ? '&#10003;' : '&#9675;'} ${c.label} &lt; ${c.target}</span>`).join('');
    $('play').textContent = running ? 'Pause' : (epoch ? 'Resume' : 'Train');
  }

  function hint() {
    if (preset !== 'custom' && !data.length) return '';
    if (!data.length) return '<p><strong>Empty board.</strong> Tap to drop blue points, switch colour, tap some orange ones, then press <strong>Train</strong>.</p>';
    if (epoch > 50 && hist.length > 20 && lr >= 0.3) {
      const recent = hist.slice(-20), jump = Math.max(...recent) - Math.min(...recent);
      if (jump > 0.05) return '<p><strong>The loss is jumping around.</strong> A learning rate this big makes each step overshoot the valley. Try 0.03.</p>';
    }
    if (units === 1 && nLayers === 1 && preset !== 'blobs' && epoch > 100) return '<p><strong>One hidden unit = one straight cut.</strong> Its boundary is a single line, so it cannot wrap around a circle or untangle XOR. Add units.</p>';
    if (preset === 'spiral' && epoch > 1500 && loss > 0.3) return '<p><strong>Stuck?</strong> Spirals need lots of bends. Try <strong>8 units</strong> and <strong>2 layers</strong>: the second layer combines the first layer\'s straight cuts into curves.</p>';
    if (!epoch) {
      const intro = { blobs: 'Two clouds of points. One straight line should split them.', xor: 'XOR: opposite corners share a colour. No single straight line can separate them.', circle: 'One colour inside, one outside. The network has to learn a closed curve.', spiral: 'Two interlocking spirals: the classic hard case.', custom: 'Your own points.' }[preset];
      return `<p><strong>${intro}</strong> Press <strong>Train</strong>. Each epoch, the network nudges its weights downhill on the loss. Tap the board any time to add points.</p>`;
    }
    if (loss < 0.1) return '<p><strong>Nailed it.</strong> The coloured background is what the network believes about every spot on the board. Try fewer units: what is the smallest network that still works?</p>';
    return '<p>The background shows the network\'s guess for every spot; points with a dark ring are still wrong. Watch the boundary bend as the loss drops.</p>';
  }

  // ---- canvases ----
  const board = $('board'), bctx = board.getContext('2d');
  const chart = $('chart'), cctx = chart.getContext('2d');
  const G = 56, field = document.createElement('canvas'); field.width = G; field.height = G;
  const fctx = field.getContext('2d'), img = fctx.createImageData(G, G);

  function size() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = board.clientWidth || 320;
    if (board.width !== Math.round(w * dpr)) { board.width = board.height = Math.round(w * dpr); }
    const cw = chart.clientWidth || 320;
    if (chart.width !== Math.round(cw * dpr)) { chart.width = Math.round(cw * dpr); chart.height = Math.round(64 * dpr); }
  }

  function draw() {
    if (!alive) return;
    size();
    const A = col('--accent'), B = col('--warn'), S = col('--surface'), T = col('--text'), bad = col('--bad');
    // decision field
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const p = data.length || epoch ? predict(net, (i + 0.5) / G * 2 - 1, 1 - (j + 0.5) / G * 2) : 0.5;
      const C = p > 0.5 ? B : A, k = Math.min(1, Math.abs(p - 0.5) * 2) * 0.55;
      const o = (j * G + i) * 4;
      img.data[o] = S[0] + (C[0] - S[0]) * k; img.data[o + 1] = S[1] + (C[1] - S[1]) * k; img.data[o + 2] = S[2] + (C[2] - S[2]) * k; img.data[o + 3] = 255;
    }
    fctx.putImageData(img, 0, 0);
    const W = board.width;
    bctx.imageSmoothingEnabled = true;
    bctx.drawImage(field, 0, 0, W, W);
    const r = Math.max(3.5, W / 70);
    for (const p of data) {
      const x = (p.x + 1) / 2 * W, y = (1 - p.y) / 2 * W;
      const wrong = epoch > 0 && (predict(net, p.x, p.y) > 0.5 ? 1 : 0) !== p.c;
      bctx.beginPath(); bctx.arc(x, y, r, 0, Math.PI * 2);
      bctx.fillStyle = rgb(p.c ? B : A); bctx.fill();
      bctx.lineWidth = wrong ? r * 0.55 : r * 0.3;
      bctx.strokeStyle = wrong ? rgb(T) : rgb(S); bctx.stroke();
    }
    // loss chart (log scale 0.01 .. 1)
    const cw = chart.width, ch = chart.height;
    cctx.clearRect(0, 0, cw, ch);
    const yOf = v => { const l = Math.log10(clamp(v, 0.01, 1)); return (-l / 2) * (ch - 8) + 4; };
    cctx.fillStyle = rgb(col('--surface-2')); cctx.fillRect(0, 0, cw, ch);
    cctx.setLineDash([4, 4]); cctx.strokeStyle = rgb(col('--good')); cctx.lineWidth = 1.5;
    cctx.beginPath(); cctx.moveTo(0, yOf(0.1)); cctx.lineTo(cw, yOf(0.1)); cctx.stroke(); cctx.setLineDash([]);
    cctx.fillStyle = rgb(col('--muted')); cctx.font = `${Math.round(ch / 6)}px system-ui,sans-serif`;
    cctx.fillText('0.1 target', 4, yOf(0.1) - 4);
    if (hist.length > 1) {
      cctx.strokeStyle = rgb(col('--accent')); cctx.lineWidth = 2;
      cctx.beginPath();
      hist.forEach((v, i) => { const x = i / (hist.length - 1) * cw; i ? cctx.lineTo(x, yOf(v)) : cctx.moveTo(x, yOf(v)); });
      cctx.stroke();
    }
    // stats
    let ok = 0; for (const p of data) if ((predict(net, p.x, p.y) > 0.5 ? 1 : 0) === p.c) ok++;
    $('epoch').textContent = `epoch ${epoch}`;
    $('acc').textContent = data.length && epoch ? `accuracy ${Math.round(ok / data.length * 100)}%` : 'accuracy -';
    const le = $('loss');
    le.textContent = isFinite(loss) ? loss.toFixed(3) : '-';
    le.classList.toggle('win', loss < 0.1);
    $('hint').innerHTML = hint();
  }

  function checkWins() {
    const c = CHALLENGES.find(c => c.id === preset);
    if (c && !won.has(c.id) && loss < c.target) {
      won.add(c.id);
      renderControls();
      const all3 = ['blobs', 'xor', 'circle'].every(k => won.has(k));
      if (c.id === 'spiral' || all3) {
        $('banner').innerHTML = `<div class="np-banner"><strong>${c.id === 'spiral' ? 'Spiral tamed!' : 'Three for three!'}</strong> ${c.id === 'spiral' ? `Loss ${loss.toFixed(3)} with ${nLayers} layer${nLayers > 1 ? 's' : ''} of ${units} units.` : 'Now try the spiral.'}</div>`;
        if (!finished) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } }
      }
    }
  }

  function loop() {
    raf = 0;
    if (!alive || !running) return;
    frame++;
    if (data.length) {
      // About 360 epochs per second, whatever the frame rate (capped so a slow device never freezes).
      const now = performance.now();
      const due = Math.min(120, Math.max(1, Math.round((now - (lastT || now - 16)) * 0.36)));
      lastT = now;
      for (let k = 0; k < due; k++) { loss = trainEpoch(net, data, lr); epoch++; }
      if (frame % 2 === 0) { hist.push(loss); if (hist.length > 400) hist = hist.filter((_, i) => i % 2 === 0); }
      checkWins();
    }
    if (!rm() || frame % 15 === 0) draw();
    if (running && frame % 30 === 0) $('play').textContent = 'Pause';
    raf = requestAnimationFrame(loop);
  }
  function setRunning(on) {
    running = on; lastT = 0;
    if (on && !raf) raf = requestAnimationFrame(loop);
    if (!on && raf) { cancelAnimationFrame(raf); raf = 0; draw(); }
    $('play').textContent = running ? 'Pause' : (epoch ? 'Resume' : 'Train');
  }

  $('play').onclick = () => setRunning(!running);
  $('reset').onclick = () => { newNet(); $('banner').innerHTML = ''; draw(); renderControls(); };

  // tap / drag to paint points
  let painting = false, lastPt = null;
  function addAt(e) {
    const rect = board.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 2 - 1, y = 1 - ((e.clientY - rect.top) / rect.height) * 2;
    if (Math.abs(x) > 1 || Math.abs(y) > 1) return;
    if (lastPt && Math.hypot(x - lastPt.x, y - lastPt.y) < 0.07) return;
    lastPt = { x, y };
    data.push({ x: clamp(x, -0.98, 0.98), y: clamp(y, -0.98, 0.98), c: paint });
    if (!running) draw();
  }
  const onDown = e => { painting = true; lastPt = null; try { board.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } addAt(e); };
  const onMove = e => { if (painting) addAt(e); };
  const onUp = () => { painting = false; };
  board.addEventListener('pointerdown', onDown);
  board.addEventListener('pointermove', onMove);
  board.addEventListener('pointerup', onUp);
  board.addEventListener('pointercancel', onUp);

  const onVis = () => { if (document.hidden && running) setRunning(false); };
  document.addEventListener('visibilitychange', onVis);
  let ro = null;
  if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(() => { if (!running) draw(); }); ro.observe(board); }
  // Redraw on theme change (paused state).
  let mo = null;
  if (typeof MutationObserver !== 'undefined') { mo = new MutationObserver(() => { if (!running) draw(); }); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] }); }

  renderControls();
  draw();

  return () => {
    alive = false; running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    document.removeEventListener('visibilitychange', onVis);
    if (ro) ro.disconnect();
    if (mo) mo.disconnect();
    root.remove();
  };
}
