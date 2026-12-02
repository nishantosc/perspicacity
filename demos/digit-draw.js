// Draw a digit on a 28 by 28 grid. A deliberately simple toy (template matching, not LeNet) guesses it,
// and a second panel shows how convolution filters and pooling shrink the picture the way LeNet's first layers do.
export const meta = { id: 'digit-draw', title: 'Draw a digit for a toy classifier' };

const N = 28;
const CSS = `
.dd .dd-hint{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .9rem}
.dd .dd-hint p{margin:0}
.dd .dd-top{display:flex;flex-wrap:wrap;gap:1rem;align-items:flex-start;justify-content:center}
.dd .dd-pad{width:min(100%,280px);aspect-ratio:1;touch-action:none;border-radius:10px;border:2px solid var(--border);display:block;cursor:crosshair}
.dd .dd-bars{flex:1 1 220px;min-width:200px;display:grid;grid-template-columns:1.2rem 1fr 2.8rem;gap:.25rem .5rem;align-items:center;font-size:.85rem}
.dd .dd-track{height:.85rem;background:var(--surface-2);border-radius:6px;overflow:hidden}
.dd .dd-fill{height:100%;background:var(--muted);border-radius:6px;transition:width .2s}
.dd .dd-fill.top{background:var(--accent)}
.dd .dd-guess{font-size:1.1rem;font-weight:700}
.dd .dd-target{font-size:1rem}
.dd .dd-target b{font-size:1.4rem;color:var(--accent)}
.dd .dd-score{display:flex;flex-wrap:wrap;gap:.3rem}
.dd .dd-s{width:2rem;height:2rem;border-radius:8px;border:1px solid var(--border);display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-family:var(--mono)}
.dd .dd-s.ok{background:var(--good);color:#fff;border-color:var(--good)}
.dd .dd-s.no{background:var(--bad);color:#fff;border-color:var(--bad)}
.dd .dd-fb{min-height:1.4rem;font-size:.9rem}
.dd .dd-pipe{display:flex;flex-wrap:wrap;gap:.6rem;align-items:flex-end;justify-content:center}
.dd .dd-col{display:flex;flex-direction:column;align-items:center;gap:.25rem;font-size:.72rem;color:var(--muted);text-align:center}
.dd .dd-col canvas{border-radius:4px;border:1px solid var(--border);image-rendering:pixelated}
.dd .dd-maps{display:grid;grid-template-columns:repeat(4,auto);gap:.35rem;justify-content:center}
.dd .dd-small{font-size:.8rem}
.dd .dd-arrow{color:var(--muted);font-size:1.1rem;align-self:center}
.reduce-motion .dd .dd-fill{transition:none}
@media (max-width:520px){.dd .dd-arrow{display:none}}
`;

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

// ---------- template strokes in a unit box (x right, y down) ----------
function arc(cx, cy, rx, ry, a0, a1, n = 24) {
  const pts = [];
  for (let i = 0; i <= n; i++) { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]); }
  return pts;
}
const TEMPLATES = [
  [0, [arc(.5, .5, .32, .46, 0, 360)]],
  [0, [arc(.5, .5, .22, .46, 0, 360)]],
  [1, [[[.5, .04], [.5, .96]]]],
  [1, [[[.32, .22], [.52, .04], [.52, .96]]]],
  [1, [[[.62, .04], [.4, .96]]]],
  [2, [[...arc(.5, .3, .32, .26, 195, 380), [.14, .95], [.88, .95]]]],
  [2, [[...arc(.5, .32, .3, .28, 200, 400), [.4, .72], [.16, .95], [.88, .93]]]],
  [3, [arc(.5, .28, .28, .23, 200, 450), arc(.5, .73, .32, .23, 270, 520)]],
  [3, [[[.18, .06], [.8, .06], [.45, .42]], arc(.5, .7, .32, .26, 270, 520)]],
  [4, [[[.66, .96], [.66, .04], [.12, .68], [.9, .68]]]],
  [4, [[[.22, .04], [.16, .6], [.86, .6]], [[.66, .28], [.66, .96]]]],
  [5, [[[.82, .05], [.26, .05], [.22, .46]], arc(.5, .68, .3, .27, 225, 500)]],
  [5, [[[.8, .05], [.3, .05], [.26, .42], ...arc(.5, .66, .32, .29, 230, 490)]]],
  [6, [[[.72, .04], [.5, .14], [.33, .34], [.24, .6], [.26, .75]], arc(.5, .71, .27, .25, 0, 360)]],
  [6, [[[.62, .04], [.38, .3], [.25, .62]], arc(.48, .72, .24, .24, 0, 360)]],
  [7, [[[.14, .05], [.86, .05], [.4, .96]]]],
  [7, [[[.14, .05], [.86, .05], [.5, .96]], [[.32, .5], [.78, .5]]]],
  [8, [arc(.5, .27, .22, .22, 0, 360), arc(.5, .72, .28, .24, 0, 360)]],
  [8, [arc(.5, .26, .26, .21, 0, 360), arc(.5, .72, .24, .24, 0, 360)]],
  [9, [arc(.5, .29, .28, .25, 0, 360), [[.78, .3], [.76, .62], [.6, .96]]]],
  [9, [arc(.48, .29, .27, .25, 0, 360), [[.75, .3], [.75, .96]]]]
];

// ---------- image helpers on Float32Array(N*N) ----------
function stamp(img, x, y, r) {
  const x0 = Math.max(0, Math.floor(x - r - 1)), x1 = Math.min(N - 1, Math.ceil(x + r + 1));
  const y0 = Math.max(0, Math.floor(y - r - 1)), y1 = Math.min(N - 1, Math.ceil(y + r + 1));
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
    const d = Math.hypot(i + .5 - x, j + .5 - y);
    const v = d <= r * .55 ? 1 : Math.max(0, 1 - (d - r * .55) / (r * .75));
    if (v > img[j * N + i]) img[j * N + i] = v;
  }
}
function line(img, ax, ay, bx, by, r) {
  const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 3));
  for (let s = 0; s <= steps; s++) stamp(img, ax + (bx - ax) * s / steps, ay + (by - ay) * s / steps, r);
}
function renderStrokes(strokes, r = 1.5) {
  const img = new Float32Array(N * N);
  for (const st of strokes) for (let k = 1; k < st.length; k++) line(img, 4 + st[k - 1][0] * 20, 4 + st[k - 1][1] * 20, 4 + st[k][0] * 20, 4 + st[k][1] * 20, r);
  return img;
}
const at = (img, x, y) => (x < 0 || y < 0 || x >= N || y >= N) ? 0 : img[y * N + x];
function bilinear(img, x, y) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  return at(img, x0, y0) * (1 - fx) * (1 - fy) + at(img, x0 + 1, y0) * fx * (1 - fy) + at(img, x0, y0 + 1) * (1 - fx) * fy + at(img, x0 + 1, y0 + 1) * fx * fy;
}
// MNIST-style: crop to the ink, scale to fit 20 by 20 (keeping shape), centre by centre of mass.
export function normalise(img) {
  let x0 = N, y0 = N, x1 = -1, y1 = -1;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (img[y * N + x] > 0.15) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < 0) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1, s = 20 / Math.max(w, h);
  const tmp = new Float32Array(N * N);
  const ow = w * s, oh = h * s, ox = (N - ow) / 2, oy = (N - oh) / 2;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const sx = x0 + (x + .5 - ox) / s - .5, sy = y0 + (y + .5 - oy) / s - .5;
    if (sx < x0 - 1 || sy < y0 - 1 || sx > x1 + 1 || sy > y1 + 1) continue;
    tmp[y * N + x] = bilinear(img, sx, sy);
  }
  let m = 0, cx = 0, cy = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const v = tmp[y * N + x]; m += v; cx += v * x; cy += v * y; }
  if (!m) return null;
  const dx = Math.round(13.5 - cx / m), dy = Math.round(13.5 - cy / m);
  const out = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const v = at(tmp, x - dx, y - dy); out[y * N + x] = Math.min(1, v); }
  return out;
}
function blur(img, passes = 2) {
  let a = img;
  for (let p = 0; p < passes; p++) {
    const b = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let s = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += at(a, x + i, y + j) * ((i ? 1 : 2) * (j ? 1 : 2));
      b[y * N + x] = s / 16;
    }
    a = b;
  }
  return a;
}
function unit(v) { let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s) || 1; return v.map(x => x / s); }
function cos(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }

let TPL = null;
function templates() {
  if (!TPL) TPL = TEMPLATES.map(([d, st]) => ({ d, v: unit(blur(normalise(renderStrokes(st)))) }));
  return TPL;
}
export function classify(raw) {
  const n = normalise(raw);
  if (!n) return null;
  const v = unit(blur(n));
  const best = new Array(10).fill(0);
  for (const t of templates()) best[t.d] = Math.max(best[t.d], cos(v, t.v));
  const ex = best.map(s => Math.exp(15 * s)), tot = ex.reduce((a, b) => a + b, 0);
  return { sim: best, p: ex.map(e => e / tot), norm: n };
}

// ---------- convolution panel ----------
const K5 = (f) => { const k = []; for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) k.push(f(i, j)); return k; };
const FILTERS = [
  { name: 'upright strokes', k: K5((i) => [-1, 0, 2, 0, -1][i]) },
  { name: 'flat strokes', k: K5((i, j) => [-1, 0, 2, 0, -1][j]) },
  { name: 'rising diagonals', k: K5((i, j) => i + j === 4 ? 2 : Math.abs(i + j - 4) === 2 ? -1 : 0) },
  { name: 'falling diagonals', k: K5((i, j) => i === j ? 2 : Math.abs(i - j) === 2 ? -1 : 0) }
];
function conv(img) {
  const M = N - 4;
  return FILTERS.map(f => {
    const o = new Float32Array(M * M); let mx = 0;
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
      let s = 0;
      for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) s += img[(y + j) * N + x + i] * f.k[j * 5 + i];
      s = Math.max(0, s); o[y * M + x] = s; if (s > mx) mx = s;
    }
    if (mx) for (let i = 0; i < o.length; i++) o[i] /= mx;
    return o;
  });
}
function pool(m, size) {
  const h = size / 2, o = new Float32Array(h * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) o[y * h + x] = Math.max(m[2 * y * size + 2 * x], m[2 * y * size + 2 * x + 1], m[(2 * y + 1) * size + 2 * x], m[(2 * y + 1) * size + 2 * x + 1]);
  return o;
}

export function mount(root, ctx = {}) {
  const box = el('div', 'dd stack');
  const style = el('style'); style.textContent = CSS; box.append(style);
  const css = n => getComputedStyle(box).getPropertyValue(n).trim() || '#888';

  let raw = new Float32Array(N * N);
  let drawing = false, last = null, alive = true, finished = false;
  let target = Math.floor(Math.random() * 10);
  const result = new Array(10).fill(0); // 0 untested, 1 got it, -1 missed
  let attempts = 0, current = null;

  const hint = el('div', 'dd-hint');
  hint.append(el('p', '', 'Draw the digit below with your finger or mouse, big and centred, then press Check. This is an honest toy: it compares your drawing with twenty-one hand-drawn template digits and picks the closest. It learned nothing. LeNet learned its own filters from sixty thousand examples, and gets about 99 in 100 right.'));

  const tRow = el('div', 'row');
  const tText = el('div', 'dd-target');
  tRow.append(tText);

  const top = el('div', 'dd-top');
  const pad = el('canvas', 'dd-pad'); pad.width = 280; pad.height = 280;
  pad.setAttribute('aria-label', 'Drawing pad, 28 by 28 cells');
  const bars = el('div', 'dd-bars');
  top.append(pad, bars);

  const ctrl = el('div', 'row');
  const checkBtn = el('button', 'btn primary', 'Check');
  const clearBtn = el('button', 'btn', 'Clear');
  const nextBtn = el('button', 'btn ghost', 'Skip digit');
  ctrl.append(checkBtn, clearBtn, nextBtn);
  const fb = el('div', 'dd-fb');
  const score = el('div', 'dd-score');

  const pipeCard = el('div', 'stack');
  pipeCard.append(el('strong', '', 'How a convolutional network shrinks your drawing'));
  const pipe = el('div', 'dd-pipe');
  const pipeNote = el('p', 'muted dd-small', 'Each 5 by 5 filter slides over the picture and lights up where its pattern appears: here four hand-made filters for upright, flat and diagonal strokes. Pooling keeps the strongest value in each 2 by 2 patch, halving the size but keeping roughly where each stroke is. LeNet learns its filters and adds a second round of them before pooling again, then a few ordinary layers turn the small maps into ten scores.');
  pipeCard.append(pipe, pipeNote);

  box.append(hint, tRow, top, ctrl, fb, score, pipeCard);
  root.append(box);

  // ----- drawing
  function paintPad() {
    const g = pad.getContext('2d');
    const cell = pad.width / N;
    g.fillStyle = css('--surface'); g.fillRect(0, 0, pad.width, pad.height);
    g.strokeStyle = css('--border'); g.lineWidth = 1;
    g.globalAlpha = .5;
    for (let i = 1; i < N; i++) { g.beginPath(); g.moveTo(i * cell, 0); g.lineTo(i * cell, pad.height); g.moveTo(0, i * cell); g.lineTo(pad.width, i * cell); g.stroke(); }
    g.globalAlpha = 1;
    g.fillStyle = css('--text');
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const v = raw[y * N + x];
      if (v > 0.02) { g.globalAlpha = v; g.fillRect(x * cell, y * cell, cell + .5, cell + .5); }
    }
    g.globalAlpha = 1;
  }
  function toCell(e) {
    const r = pad.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width * N, (e.clientY - r.top) / r.height * N];
  }
  const onDown = e => { drawing = true; last = toCell(e); try { pad.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } stamp(raw, last[0], last[1], 1.5); paintPad(); e.preventDefault(); };
  const onMove = e => {
    if (!drawing) return;
    const p = toCell(e); line(raw, last[0], last[1], p[0], p[1], 1.5); last = p; paintPad();
  };
  const onUp = () => { if (!drawing) return; drawing = false; update(); };
  pad.addEventListener('pointerdown', onDown);
  pad.addEventListener('pointermove', onMove);
  pad.addEventListener('pointerup', onUp);
  pad.addEventListener('pointercancel', onUp);

  // ----- scores
  function renderBars() {
    bars.textContent = '';
    const head = el('div', 'dd-guess', current ? `Toy's guess: ${current.p.indexOf(Math.max(...current.p))}` : 'Toy\'s guess: draw something');
    head.style.gridColumn = '1 / -1';
    bars.append(head);
    const best = current ? current.p.indexOf(Math.max(...current.p)) : -1;
    for (let d = 0; d < 10; d++) {
      const p = current ? current.p[d] : 0;
      const t = el('div', 'dd-track'); const f = el('div', 'dd-fill' + (d === best ? ' top' : '')); f.style.width = (p * 100).toFixed(1) + '%'; t.append(f);
      bars.append(el('b', 'mono', String(d)), t, el('span', 'mono muted', current ? Math.round(p * 100) + '%' : ''));
    }
    const note = el('div', 'muted dd-small', 'Bars: how strongly the toy leans to each digit.');
    note.style.gridColumn = '1 / -1';
    bars.append(note);
  }
  function renderTarget() {
    tText.innerHTML = '';
    tText.append(document.createTextNode('Challenge: draw a '), el('b', '', String(target)));
  }
  function renderScore() {
    score.textContent = '';
    for (let d = 0; d < 10; d++) score.append(el('span', 'dd-s' + (result[d] === 1 ? ' ok' : result[d] === -1 ? ' no' : ''), String(d)));
  }

  function mini(values, size, scale) {
    const c = el('canvas'); c.width = size * scale; c.height = size * scale;
    c.style.width = (size * scale) + 'px'; c.style.height = (size * scale) + 'px';
    const g = c.getContext('2d');
    g.fillStyle = css('--surface'); g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = css('--accent');
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const v = values[y * size + x];
      if (v > 0.03) { g.globalAlpha = Math.min(1, v); g.fillRect(x * scale, y * scale, scale, scale); }
    }
    g.globalAlpha = 1;
    return c;
  }
  function col(label, ...nodes) { const c = el('div', 'dd-col'); nodes.forEach(n => c.append(n)); c.append(el('span', '', label)); return c; }
  function renderPipe() {
    pipe.textContent = '';
    const img = current ? current.norm : new Float32Array(N * N);
    const maps = conv(img);
    const pooled = maps.map(m => pool(m, 24));
    const pooled2 = pooled.map(m => pool(m, 12));
    const g1 = el('div', 'dd-maps'), g2 = el('div', 'dd-maps'), g3 = el('div', 'dd-maps');
    maps.forEach(m => g1.append(mini(m, 24, 2)));
    pooled.forEach(m => g2.append(mini(m, 12, 3)));
    pooled2.forEach(m => g3.append(mini(m, 6, 5)));
    const fk = el('div', 'dd-maps');
    FILTERS.forEach(f => fk.append(mini(f.k.map(v => v > 0 ? 1 : v < 0 ? .25 : 0), 5, 6)));
    pipe.append(
      col('your digit, centred: 28 by 28', mini(img, N, 3)),
      el('span', 'dd-arrow', '>'),
      col('4 filters', fk),
      el('span', 'dd-arrow', '>'),
      col('4 maps, 24 by 24', g1),
      el('span', 'dd-arrow', '>'),
      col('pooled, 12 by 12', g2),
      el('span', 'dd-arrow', '>'),
      col('pooled again, 6 by 6', g3)
    );
  }

  function update() { current = classify(raw); renderBars(); renderPipe(); }

  function check() {
    if (!current) { fb.textContent = 'Draw a digit first.'; return; }
    const guess = current.p.indexOf(Math.max(...current.p));
    attempts++;
    if (guess === target) {
      result[target] = 1;
      fb.style.color = 'var(--good)';
      fb.textContent = `It read your ${target} correctly. Next digit!`;
    } else {
      if (result[target] !== 1) result[target] = -1;
      fb.style.color = 'var(--bad)';
      fb.textContent = `The toy thought your ${target} was a ${guess}. Templates are rigid: a different slant or loop throws them off. That brittleness is exactly why LeNet learns from examples instead.`;
    }
    renderScore();
    if (!finished && attempts >= 5) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } }
    if (guess === target) nextDigit(false);
  }
  function clear() { raw = new Float32Array(N * N); current = null; paintPad(); renderBars(); renderPipe(); }
  function nextDigit(resetFb = true) {
    const untested = [...Array(10).keys()].filter(d => result[d] !== 1 && d !== target);
    target = untested.length ? untested[Math.floor(Math.random() * untested.length)] : Math.floor(Math.random() * 10);
    renderTarget(); clear();
    if (resetFb) fb.textContent = '';
  }
  const onNext = () => nextDigit(true);
  checkBtn.addEventListener('click', check);
  clearBtn.addEventListener('click', clear);
  nextBtn.addEventListener('click', onNext);

  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const repaint = () => { if (alive) { paintPad(); renderPipe(); } };
  const mo = new MutationObserver(repaint);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
  if (mq && mq.addEventListener) mq.addEventListener('change', repaint);

  renderTarget(); renderScore(); paintPad(); renderBars(); renderPipe();

  return () => {
    alive = false;
    mo.disconnect();
    if (mq && mq.removeEventListener) mq.removeEventListener('change', repaint);
    pad.removeEventListener('pointerdown', onDown);
    pad.removeEventListener('pointermove', onMove);
    pad.removeEventListener('pointerup', onUp);
    pad.removeEventListener('pointercancel', onUp);
    checkBtn.removeEventListener('click', check);
    clearBtn.removeEventListener('click', clear);
    nextBtn.removeEventListener('click', onNext);
    box.remove();
  };
}
