// Convolution: draw a tiny image, pick a 3x3 filter, slide it across and see the feature map.
export const meta = { id: 'convolution', title: 'Convolution: a 3x3 filter sliding over pixels' };

const N = 12;          // input is N x N
const M = N - 2;       // output ("valid" convolution) is M x M

const PRESETS = {
  'Digit 7': [
    '............', '.########...', '........#...', '.......#....', '......#.....', '.....#......',
    '.....#......', '....#.......', '....#.......', '...#........', '...#........', '............'],
  'Cross': Array.from({ length: N }, (_, r) => Array.from({ length: N }, (_, c) =>
    ((r === 5 || r === 6) && c > 0 && c < 11) || ((c === 5 || c === 6) && r > 0 && r < 11) ? '#' : '.').join('')),
  'Diagonal': Array.from({ length: N }, (_, r) => Array.from({ length: N }, (_, c) => (c === r || c === r + 1 ? '#' : '.')).join('')),
  'Square': Array.from({ length: N }, (_, r) => Array.from({ length: N }, (_, c) =>
    (r >= 2 && r <= 9 && c >= 2 && c <= 9 && (r === 2 || r === 9 || c === 2 || c === 9)) ? '#' : '.').join('')),
};

const FILTERS = {
  'Horizontal edge': { k: [-1, -1, -1, 0, 0, 0, 1, 1, 1], say: 'Fires where dark sits above light or light above dark: horizontal edges. Green = top edge of a stroke (ink below), red = bottom edge (ink above).' },
  'Vertical edge': { k: [-1, 0, 1, -1, 0, 1, -1, 0, 1], say: 'Fires at left and right edges of strokes: vertical edges. Flat areas (all ink or all blank) give zero.' },
  'Blur': { k: [1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9], say: 'Averages each 3x3 patch: the image gets soft and smudged.' },
  'Sharpen': { k: [0, -1, 0, -1, 5, -1, 0, -1, 0], say: 'Boosts the centre and subtracts the neighbours: edges get crisper, with halos around strokes.' },
  'Custom': { k: [0, 0, 0, 0, 1, 0, 0, 0, 0], say: 'Your own filter. Try a diagonal line detector: 2 on one diagonal, -1 everywhere else.' },
};

const fmtNum = v => (Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : v.toFixed(2));

export function mount(el, ctx) {
  const root = document.createElement('div');
  root.className = 'stack';
  const uid = 'cv' + Math.random().toString(36).slice(2, 8);
  let img = PRESETS['Digit 7'].map(r => [...r].map(ch => (ch === '#' ? 1 : 0)));
  let filterName = 'Vertical edge';
  let kernel = FILTERS[filterName].k.slice();
  let pos = 0, playTimer = 0, alive = true, finished = false, painting = false, paintVal = 1;
  const tried = new Set([filterName]);
  let stepped = 0;

  root.innerHTML = `
    <style>
      .${uid}-cv{width:100%;aspect-ratio:1;display:block;border-radius:8px;touch-action:none}
      .${uid}-k{display:grid;grid-template-columns:repeat(3,3.4rem);gap:.25rem}
      .${uid}-k input{width:3.4rem;text-align:center;padding:.35rem .2rem;font-family:var(--mono);font-size:.85rem}
      .${uid}-calc{display:grid;grid-template-columns:repeat(3,auto);gap:.15rem .6rem;font-family:var(--mono);font-size:.75rem;justify-content:start}
      .${uid}-pane{flex:1 1 150px;min-width:140px;max-width:280px}
    </style>
    <div class="row" data-k="presets"><span class="muted" style="font-size:.85rem">Image:</span></div>
    <div class="row" style="align-items:flex-start;gap:.75rem">
      <div class="${uid}-pane"><div style="font-size:.8rem" class="muted">Input (tap or drag to draw)</div><canvas class="${uid}-cv" data-k="in"></canvas></div>
      <div class="${uid}-pane"><div style="font-size:.8rem" class="muted">Feature map (filter output)</div><canvas class="${uid}-cv" data-k="out"></canvas></div>
    </div>
    <div class="row" data-k="filters"><span class="muted" style="font-size:.85rem">Filter:</span></div>
    <div class="row" style="align-items:flex-start;gap:1rem">
      <div><div class="muted" style="font-size:.8rem">3x3 filter weights (editable)</div><div class="${uid}-k" data-k="kernel"></div></div>
      <div style="flex:1 1 180px"><div class="muted" style="font-size:.8rem">At the highlighted window: pixel x weight</div><div class="${uid}-calc" data-k="calc"></div><div data-k="sum" style="font-size:.9rem;margin-top:.25rem"></div></div>
    </div>
    <div class="row">
      <button class="btn" data-k="prev">Prev</button>
      <button class="btn primary" data-k="next">Next position</button>
      <button class="btn" data-k="play">Play</button>
      <span class="muted mono" data-k="posl" style="font-size:.8rem"></span>
    </div>
    <p data-k="say" style="margin:0"></p>
    <p class="muted" style="font-size:.85rem;margin:0">Legend: green = positive output, red = negative, blank = zero. In a real CNN nobody hand-picks these numbers: the network <strong>learns</strong> thousands of filters from examples. AlexNet's first layer learned 96 filters (many look like edge and colour detectors); later layers filter the earlier feature maps, building up from edges to textures to parts to whole objects.</p>`;
  el.appendChild(root);
  const $ = k => root.querySelector(`[data-k="${k}"]`);
  const cin = $('in'), cout = $('out');

  $('presets').insertAdjacentHTML('beforeend', [...Object.keys(PRESETS), 'Clear'].map(n => `<button class="btn" data-preset="${n}">${n}</button>`).join(''));
  $('filters').insertAdjacentHTML('beforeend', Object.keys(FILTERS).map(n => `<button class="btn" data-filter="${n}">${n}</button>`).join(''));
  $('kernel').innerHTML = Array.from({ length: 9 }, (_, i) => `<input inputmode="decimal" data-ki="${i}" aria-label="Filter weight ${i + 1}">`).join('');

  const conv = () => {
    const out = [];
    for (let y = 0; y < M; y++) {
      const row = [];
      for (let x = 0; x < M; x++) {
        let s = 0;
        for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) s += img[y + dy][x + dx] * kernel[dy * 3 + dx];
        row.push(s);
      }
      out.push(row);
    }
    return out;
  };

  function colors() {
    const cs = getComputedStyle(root);
    const g = n => cs.getPropertyValue(n).trim() || '#888';
    return { text: g('--text'), surface: g('--surface'), s2: g('--surface-2'), border: g('--border'), accent: g('--accent'), good: g('--good'), bad: g('--bad'), muted: g('--muted') };
  }

  function prep(c) {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const size = 240;
    if (c.width !== size * dpr) { c.width = size * dpr; c.height = size * dpr; }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return [g, size];
  }

  function draw() {
    const C = colors();
    // input
    let [g, S] = prep(cin);
    let cs = S / N;
    g.fillStyle = C.surface; g.fillRect(0, 0, S, S);
    g.fillStyle = C.text;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (img[y][x]) g.fillRect(x * cs, y * cs, cs, cs);
    g.strokeStyle = C.border; g.lineWidth = 1;
    for (let i = 0; i <= N; i++) { g.beginPath(); g.moveTo(i * cs, 0); g.lineTo(i * cs, S); g.moveTo(0, i * cs); g.lineTo(S, i * cs); g.stroke(); }
    const px = pos % M, py = Math.floor(pos / M);
    g.strokeStyle = C.accent; g.lineWidth = 3;
    g.strokeRect(px * cs + 1.5, py * cs + 1.5, cs * 3 - 3, cs * 3 - 3);

    // output
    const out = conv();
    let max = 0;
    out.forEach(r => r.forEach(v => { max = Math.max(max, Math.abs(v)); }));
    if (max < 1e-9) max = 1;
    [g, S] = prep(cout);
    cs = S / M;
    g.fillStyle = C.surface; g.fillRect(0, 0, S, S);
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
      const v = out[y][x];
      if (Math.abs(v) < 1e-9) continue;
      g.globalAlpha = Math.min(1, Math.abs(v) / max);
      g.fillStyle = v > 0 ? C.good : C.bad;
      g.fillRect(x * cs, y * cs, cs, cs);
    }
    g.globalAlpha = 1;
    g.strokeStyle = C.border; g.lineWidth = 1;
    for (let i = 0; i <= M; i++) { g.beginPath(); g.moveTo(i * cs, 0); g.lineTo(i * cs, S); g.moveTo(0, i * cs); g.lineTo(S, i * cs); g.stroke(); }
    g.strokeStyle = C.accent; g.lineWidth = 3;
    g.strokeRect(px * cs + 1.5, py * cs + 1.5, cs - 3, cs - 3);

    // calculation
    let calc = '';
    for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) {
      const p = img[py + dy][px + dx], w = kernel[dy * 3 + dx];
      calc += `<span${p ? '' : ' class="muted"'}>${p}&times;${fmtNum(w)}</span>`;
    }
    $('calc').innerHTML = calc;
    $('sum').innerHTML = `Sum = <strong class="mono">${fmtNum(out[py][px])}</strong> &rarr; one cell of the feature map`;
    $('posl').textContent = `window ${pos + 1} / ${M * M}`;
  }

  function syncUI() {
    root.querySelectorAll('[data-filter]').forEach(b => b.classList.toggle('primary', b.dataset.filter === filterName));
    root.querySelectorAll('[data-ki]').forEach(inp => {
      if (document.activeElement !== inp) inp.value = fmtNum(kernel[+inp.dataset.ki]);
    });
    $('say').textContent = FILTERS[filterName].say;
    $('play').textContent = playTimer ? 'Pause' : 'Play';
  }

  function maybeDone() {
    if (!finished && tried.size >= 2 && stepped >= 3) {
      finished = true;
      try { ctx && ctx.done && ctx.done(); } catch (e) { /* ignore */ }
    }
  }

  function stopPlay() { clearInterval(playTimer); playTimer = 0; }
  function move(d) { pos = (pos + d + M * M) % (M * M); stepped++; draw(); maybeDone(); }

  const onClick = e => {
    const t = e.target.closest('button');
    if (!t || !root.contains(t)) return;
    if (t.dataset.preset) {
      const p = PRESETS[t.dataset.preset];
      img = p ? p.map(r => [...r].map(ch => (ch === '#' ? 1 : 0))) : Array.from({ length: N }, () => Array(N).fill(0));
      draw();
    } else if (t.dataset.filter) {
      filterName = t.dataset.filter;
      if (filterName !== 'Custom') kernel = FILTERS[filterName].k.slice();
      tried.add(filterName);
      syncUI(); draw(); maybeDone();
    } else if (t.dataset.k === 'next') { stopPlay(); move(1); syncUI(); }
    else if (t.dataset.k === 'prev') { stopPlay(); move(-1); syncUI(); }
    else if (t.dataset.k === 'play') {
      if (playTimer) stopPlay();
      else playTimer = setInterval(() => { if (alive) move(1); }, 220);
      syncUI();
    }
  };
  const onInput = e => {
    const i = e.target.dataset.ki;
    if (i === undefined) return;
    const v = parseFloat(e.target.value);
    kernel[+i] = Number.isFinite(v) ? v : 0;
    if (filterName !== 'Custom') { filterName = 'Custom'; tried.add('Custom'); }
    syncUI(); draw(); maybeDone();
  };
  const onBlur = e => { if (e.target.dataset && e.target.dataset.ki !== undefined) syncUI(); };

  function cellAt(e) {
    const r = cin.getBoundingClientRect();
    if (!r.width) return null;
    const x = Math.floor(((e.clientX - r.left) / r.width) * N), y = Math.floor(((e.clientY - r.top) / r.height) * N);
    return x >= 0 && y >= 0 && x < N && y < N ? [x, y] : null;
  }
  const onDown = e => {
    const c = cellAt(e);
    if (!c) return;
    painting = true;
    paintVal = img[c[1]][c[0]] ? 0 : 1;
    img[c[1]][c[0]] = paintVal;
    try { cin.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault();
    draw();
  };
  const onMove = e => {
    if (!painting) return;
    const c = cellAt(e);
    if (c && img[c[1]][c[0]] !== paintVal) { img[c[1]][c[0]] = paintVal; draw(); }
  };
  const onUp = () => { painting = false; };

  // Redraw on theme changes (colours are read at draw time).
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const onTheme = () => { if (alive) draw(); };
  const mo = new MutationObserver(onTheme);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
  if (mq && mq.addEventListener) mq.addEventListener('change', onTheme);

  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('focusout', onBlur);
  cin.addEventListener('pointerdown', onDown);
  cin.addEventListener('pointermove', onMove);
  cin.addEventListener('pointerup', onUp);
  cin.addEventListener('pointercancel', onUp);

  { // start on the strongest response so the first view is interesting
    let bv = -1;
    conv().forEach((r, y) => r.forEach((v, x) => { if (Math.abs(v) > bv) { bv = Math.abs(v); pos = y * M + x; } }));
  }
  syncUI();
  draw();

  return () => {
    alive = false;
    stopPlay();
    mo.disconnect();
    if (mq && mq.removeEventListener) mq.removeEventListener('change', onTheme);
    root.removeEventListener('click', onClick);
    root.removeEventListener('input', onInput);
    root.removeEventListener('focusout', onBlur);
    cin.removeEventListener('pointerdown', onDown);
    cin.removeEventListener('pointermove', onMove);
    cin.removeEventListener('pointerup', onUp);
    cin.removeEventListener('pointercancel', onUp);
    root.remove();
  };
}
