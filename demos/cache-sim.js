// Cache sim: a tiny CPU cache in front of slow memory. Pick an access pattern and beat the target hit rate.
export const meta = { id: 'cache-sim', title: 'Beat the cache' };

const N = 8;          // matrix is N x N numbers, stored row by row in memory
const LINE = 4;       // a cache line holds 4 neighbouring numbers
const HIT_NS = 1, MISS_NS = 100; // rough: L1 cache about 1 ns, main memory about 100 ns

// ---- access-pattern generators (lists of [row, col]) ----
const rowOrder = () => { const o = []; for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) o.push([r, c]); return o; };
const colOrder = () => { const o = []; for (let c = 0; c < N; c++) for (let r = 0; r < N; r++) o.push([r, c]); return o; };
function randomOrder() { const o = rowOrder(); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; }
function tiled(t) { // tiles visited row by row; inside each tile walk down the columns
  const o = [];
  for (let tr = 0; tr < N; tr += t) for (let tc = 0; tc < N; tc += t) for (let c = tc; c < tc + t; c++) for (let r = tr; r < tr + t; r++) o.push([r, c]);
  return o;
}
const twoPass = () => rowOrder().concat(rowOrder());
const fused = () => { const o = []; for (let r = 0; r < N; r++) { for (let p = 0; p < 2; p++) for (let c = 0; c < N; c++) o.push([r, c]); } return o; };
const rowThenCol = () => rowOrder().concat(colOrder());

const LEVELS = [
  {
    name: 'Add them all up', task: 'Add up all 64 numbers. Any order gives the same answer, but not the same speed.', lines: 4, target: 70,
    choices: [
      { id: 'row', label: 'Row by row', gen: rowOrder, code: 'for r: for c: sum += A[r][c]' },
      { id: 'col', label: 'Column by column', gen: colOrder, code: 'for c: for r: sum += A[r][c]' },
      { id: 'rand', label: 'Random order', gen: randomOrder, code: 'for each cell in shuffled order' },
    ],
    lesson: 'Memory arrives a whole line (4 neighbours) at a time. Row order uses all 4 before moving on: 1 miss, then 3 free hits. Column order jumps 8 numbers each step, so every access lands on a different line, and with only 4 lines of cache they are thrown out before you come back for their neighbours.',
  },
  {
    name: 'Column totals, tiny cache', task: 'Compute each column\'s total, so you must walk down columns. The cache now holds only 2 lines.', lines: 2, target: 70,
    choices: [
      { id: 'col', label: 'Straight down each column', gen: colOrder, code: 'for c: for r: total[c] += A[r][c]' },
      { id: 't4', label: 'In 4 x 4 tiles', gen: () => tiled(4), code: 'for each 4x4 tile: walk down its columns' },
      { id: 't2', label: 'In 2 x 2 tiles', gen: () => tiled(2), code: 'for each 2x2 tile: walk down its columns' },
    ],
    lesson: 'Tiling (also called blocking) works on a small square at a time so its data stays in cache while you use all of it. But the tile has to fit: a 4 x 4 tile touches 4 lines and this cache holds 2, so it thrashes. A 2 x 2 tile touches just 2 lines.',
  },
  {
    name: 'Read every row twice', task: 'Normalise each row: one pass to find the row\'s total, a second pass to divide by it. 128 reads, 4 lines of cache.', lines: 4, target: 85,
    choices: [
      { id: 'two', label: 'Whole matrix, then again', gen: twoPass, code: 'pass 1 over all rows; then pass 2 over all rows' },
      { id: 'fused', label: 'Both passes, row by row', gen: fused, code: 'for r: (pass 1 on row r; pass 2 on row r)' },
      { id: 'rc', label: 'Pass 2 by columns', gen: rowThenCol, code: 'pass 1 by rows; pass 2 by columns' },
    ],
    lesson: 'That is temporal locality: reuse data while it is still in cache. Doing both passes on one row while its 2 lines are fresh makes the second pass completely free. Compilers call this loop fusion.',
  },
];

export function simulate(order, lines) {
  const cache = []; // line ids, least recently used first
  return order.map(([r, c]) => {
    const line = Math.floor((r * N + c) / LINE);
    const i = cache.indexOf(line);
    let hit = i >= 0, evicted = null;
    if (hit) cache.splice(i, 1);
    else if (cache.length >= lines) evicted = cache.shift();
    cache.push(line);
    return { r, c, line, hit, evicted, cache: cache.slice() };
  });
}

const CSS = `
.cs{font-variant-numeric:tabular-nums}
.cs .cs-lv{display:grid;grid-template-columns:repeat(4,1fr);gap:.35rem}
.cs .cs-lv .btn{padding:.3rem .2rem;font-size:.8rem;line-height:1.2}
.cs .btn.on{background:var(--accent-soft);border-color:var(--accent);color:var(--accent);font-weight:600}
.cs .btn.won{border-color:var(--good)}
.cs .cs-task{background:var(--surface-2);border-radius:var(--radius);padding:.65rem .85rem;font-size:.92rem}
.cs .cs-task p{margin:0}
.cs .cs-main{display:grid;grid-template-columns:1fr;gap:.75rem;align-items:start}
@media(min-width:620px){.cs .cs-main{grid-template-columns:auto 1fr}}
.cs .cs-grid{display:grid;grid-template-columns:repeat(4,1fr) 6px repeat(4,1fr);gap:3px;width:min(100%,340px);margin:0 auto;touch-action:manipulation}
.cs .cs-cell{all:unset;box-sizing:border-box;aspect-ratio:1/1;border-radius:6px;background:var(--surface-2);display:grid;place-items:center;font-family:var(--mono);font-size:.7rem;color:var(--muted);cursor:pointer;border:2px solid transparent;transition:background .25s,border-color .25s,transform .15s}
.cs .cs-cell.in{border-color:color-mix(in srgb,var(--accent) 60%,transparent);background:var(--accent-soft)}
.cs .cs-cell.hit{background:var(--good);color:#fff;transform:scale(1.12)}
.cs .cs-cell.miss{background:var(--bad);color:#fff;transform:scale(1.12)}
.cs .cs-cell.load{animation:cs-load .45s}
.cs .cs-cell.cur{box-shadow:0 0 0 3px var(--text)}
.cs .cs-gap{width:6px}
.cs .cs-cache{display:flex;flex-direction:column;gap:.3rem}
.cs .cs-slot{display:flex;justify-content:space-between;align-items:center;border:1px dashed var(--border);border-radius:8px;padding:.3rem .55rem;font-family:var(--mono);font-size:.78rem;min-height:2rem}
.cs .cs-slot.full{border-style:solid;border-color:var(--accent);background:var(--accent-soft);color:var(--accent)}
.cs .cs-slot.new{animation:cs-in .35s}
.cs .cs-big{font-size:2rem;font-weight:800;line-height:1}
.cs .cs-big.pass{color:var(--good)}.cs .cs-big.fail{color:var(--bad)}
.cs .cs-meter{display:grid;grid-template-columns:5.6rem 1fr auto;gap:.3rem .5rem;align-items:center;font-size:.8rem}
.cs .cs-track{height:12px;background:var(--surface-2);border-radius:99px;overflow:hidden}
.cs .cs-track>div{height:100%;border-radius:99px;transition:width .15s}
.cs .cs-choice{display:flex;flex-direction:column;gap:.35rem}
.cs .cs-choice .btn{justify-content:space-between;text-align:left;white-space:normal}
.cs .cs-choice .btn small{color:var(--muted);font-family:var(--mono);font-size:.72rem;display:block}
.cs .cs-result{border:2px solid var(--border);border-radius:var(--radius);padding:.65rem .85rem;animation:cs-in .35s}
.cs .cs-result.pass{border-color:var(--good);background:color-mix(in srgb,var(--good) 10%,var(--surface))}
.cs .cs-result.fail{border-color:var(--bad);background:color-mix(in srgb,var(--bad) 8%,var(--surface))}
.cs .cs-stars{color:var(--warn);font-size:1.1rem;letter-spacing:.1em}
@keyframes cs-load{0%{background:color-mix(in srgb,var(--warn) 55%,var(--surface-2))}100%{background:var(--accent-soft)}}
@keyframes cs-in{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
`;

export function mount(el, ctx = {}) {
  const root = document.createElement('div');
  root.className = 'cs stack';
  root.innerHTML = `<style>${CSS}</style>
    <div class="cs-lv" data-k="levels"></div>
    <div class="cs-task" data-k="task"></div>
    <div class="cs-main">
      <div class="stack" style="gap:.35rem">
        <div class="cs-grid" data-k="grid"></div>
        <p class="muted small center" style="margin:0">8 x 8 numbers, stored row by row. The gap marks where one 4-number cache line ends.</p>
      </div>
      <div class="stack" style="gap:.6rem">
        <div class="row" style="justify-content:space-between;align-items:flex-end">
          <div><div class="small muted">hit rate</div><div class="cs-big" data-k="rate">-</div></div>
          <div style="text-align:right" class="small"><div><span class="good">&#9632;</span> hits <b data-k="hits">0</b></div><div><span class="bad">&#9632;</span> misses <b data-k="miss">0</b></div><div class="muted" data-k="target"></div></div>
        </div>
        <div class="cs-meter" data-k="meter"></div>
        <div><div class="small muted" data-k="cachelab">cache</div><div class="cs-cache" data-k="cache"></div></div>
      </div>
    </div>
    <div class="cs-choice" data-k="choices"></div>
    <div class="row"><button class="btn" data-k="speed">Speed: normal</button><button class="btn ghost" data-k="clear">Clear</button></div>
    <div data-k="result"></div>`;
  el.appendChild(root);
  const $ = k => root.querySelector(`[data-k="${k}"]`);
  const rm = () => document.documentElement.classList.contains('reduce-motion');

  let alive = true, timer = 0, finished = false, level = 0, fast = false;
  let run = null; // { steps, i, choice }
  let sandbox = null; // manual pokes in sandbox mode
  const best = LEVELS.map(() => null);
  let stats = { hits: 0, miss: 0 }, cacheNow = [], prevCache = [];

  // grid
  const grid = $('grid');
  const cells = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    if (c === LINE) { const g = document.createElement('span'); g.className = 'cs-gap'; grid.appendChild(g); }
    const b = document.createElement('button');
    b.className = 'cs-cell'; b.dataset.cell = r * N + c; b.textContent = `${r},${c}`;
    b.setAttribute('aria-label', `Read A[${r}][${c}]`);
    grid.appendChild(b); cells.push(b);
  }

  function isSandbox() { return level === LEVELS.length; }
  function linesNow() { return isSandbox() ? 4 : LEVELS[level].lines; }

  function renderLevels() {
    $('levels').innerHTML = LEVELS.map((L, i) => `<button class="btn ${i === level ? 'on' : ''} ${best[i] != null && best[i] >= L.target ? 'won' : ''}" data-level="${i}">${best[i] != null && best[i] >= L.target ? '&#10003; ' : ''}Level ${i + 1}</button>`).join('') +
      `<button class="btn ${isSandbox() ? 'on' : ''}" data-level="${LEVELS.length}">Sandbox</button>`;
    if (isSandbox()) {
      $('task').innerHTML = '<p><strong>Sandbox.</strong> Tap any cells to read them yourself, with a 4-line cache. Try reading four neighbours in a row, then jumping down a column. Can you get a hit rate above 90%?</p>';
      $('choices').innerHTML = '';
      $('target').textContent = '';
    } else {
      const L = LEVELS[level];
      $('task').innerHTML = `<p><strong>Level ${level + 1}: ${L.name}.</strong> ${L.task} Beat a <strong>${L.target}%</strong> hit rate.</p>`;
      $('choices').innerHTML = '<strong class="small">Choose your loop:</strong>' + L.choices.map(ch => `<button class="btn" data-choice="${ch.id}"><span>${ch.label}<small>${ch.code}</small></span><span class="small muted">${run && run.choice === ch.id ? 'running' : 'Run &#9654;'}</span></button>`).join('');
      $('target').textContent = `target ${L.target}%`;
    }
    $('cachelab').textContent = `cache: ${linesNow()} lines of ${LINE} numbers (least recently used gets evicted)`;
  }

  function renderStats(final) {
    const tot = stats.hits + stats.miss;
    const rate = tot ? Math.round(stats.hits / tot * 100) : null;
    const re = $('rate');
    re.textContent = rate == null ? '-' : rate + '%';
    const tgt = isSandbox() ? 90 : LEVELS[level].target;
    re.className = 'cs-big' + (rate == null ? '' : rate >= tgt ? ' pass' : (final ? ' fail' : ''));
    $('hits').textContent = stats.hits; $('miss').textContent = stats.miss;
    const total = run ? run.steps.length : Math.max(tot, 1);
    const ns = stats.hits * HIT_NS + stats.miss * MISS_NS, worst = total * MISS_NS, bestNs = total * HIT_NS;
    const w = v => Math.max(0.5, v / worst * 100);
    $('meter').innerHTML = `
      <span>your time</span><div class="cs-track"><div style="width:${w(ns)}%;background:var(--accent)"></div></div><b>${ns.toLocaleString('en')} ns</b>
      <span class="muted">all from RAM</span><div class="cs-track"><div style="width:100%;background:var(--bad);opacity:.55"></div></div><span class="muted">${worst.toLocaleString('en')} ns</span>
      <span class="muted">all in cache</span><div class="cs-track"><div style="width:${w(bestNs)}%;background:var(--good)"></div></div><span class="muted">${bestNs.toLocaleString('en')} ns</span>
      <span class="muted small" style="grid-column:1/-1">A cache hit costs about ${HIT_NS} ns; a trip to main memory (RAM) about ${MISS_NS} ns.</span>`;
  }

  function renderCache() {
    const L = linesNow();
    const fresh = cacheNow.filter(l => !prevCache.includes(l));
    const slots = [];
    for (let i = L - 1; i >= 0; i--) {
      const line = cacheNow[i];
      if (line == null) { slots.push('<div class="cs-slot"><span class="muted">empty</span></div>'); continue; }
      const r = Math.floor(line * LINE / N), c0 = (line * LINE) % N;
      slots.push(`<div class="cs-slot full ${fresh.includes(line) && !rm() ? 'new' : ''}"><span>row ${r}, cols ${c0}-${c0 + LINE - 1}</span><span class="small">${i === L - 1 ? 'newest' : i === 0 && cacheNow.length >= L ? 'next out' : ''}</span></div>`);
    }
    $('cache').innerHTML = slots.join('');
    const inSet = new Set(cacheNow);
    cells.forEach((b, idx) => b.classList.toggle('in', inSet.has(Math.floor(idx / LINE))));
    prevCache = cacheNow.slice();
  }

  function flashCell(s) {
    const idx = s.r * N + s.c, b = cells[idx];
    cells.forEach(x => x.classList.remove('cur'));
    if (rm()) { b.classList.add('cur'); return; }
    b.classList.remove('hit', 'miss'); void b.offsetWidth;
    b.classList.add(s.hit ? 'hit' : 'miss', 'cur');
    if (!s.hit) for (let k = 0; k < LINE; k++) { const o = cells[s.line * LINE + k]; if (o !== b) { o.classList.remove('load'); void o.offsetWidth; o.classList.add('load'); } }
    const tm = setTimeout(() => { if (alive) b.classList.remove('hit', 'miss'); }, fast ? 120 : 300);
    pending.add(tm);
  }
  const pending = new Set();

  function reset() {
    clearTimeout(timer); timer = 0; run = null; sandbox = null;
    pending.forEach(clearTimeout); pending.clear();
    stats = { hits: 0, miss: 0 }; cacheNow = []; prevCache = [];
    cells.forEach(b => b.classList.remove('hit', 'miss', 'load', 'cur'));
    $('result').innerHTML = '';
    renderLevels(); renderCache(); renderStats(false);
  }

  function startRun(choiceId) {
    reset();
    const L = LEVELS[level], ch = L.choices.find(c => c.id === choiceId);
    run = { steps: simulate(ch.gen(), L.lines), i: 0, choice: choiceId };
    renderLevels();
    if (rm()) {
      for (const s of run.steps) { s.hit ? stats.hits++ : stats.miss++; }
      cacheNow = run.steps[run.steps.length - 1].cache;
      run.i = run.steps.length;
      endRun();
      return;
    }
    stepRun();
  }
  function stepRun() {
    timer = 0;
    if (!alive || !run) return;
    if (document.hidden) { timer = setTimeout(stepRun, 300); return; }
    const per = fast ? 4 : 1;
    for (let k = 0; k < per && run.i < run.steps.length; k++) {
      const s = run.steps[run.i++];
      s.hit ? stats.hits++ : stats.miss++;
      cacheNow = s.cache;
      if (k === per - 1 || run.i === run.steps.length) flashCell(s);
    }
    renderCache(); renderStats(false);
    if (run.i >= run.steps.length) { endRun(); return; }
    timer = setTimeout(stepRun, fast ? 60 : 160);
  }
  function endRun() {
    const L = LEVELS[level], ch = L.choices.find(c => c.id === run.choice);
    const rate = Math.round(stats.hits / (stats.hits + stats.miss) * 100);
    const pass = rate >= L.target;
    if (pass) best[level] = Math.max(best[level] || 0, rate);
    const stars = pass ? 3 : rate >= L.target / 2 ? 1 : 0;
    const allDone = LEVELS.every((l, i) => best[i] != null && best[i] >= l.target);
    const next = LEVELS.findIndex((l, i) => !(best[i] != null && best[i] >= l.target));
    run.choice = null;
    renderLevels(); renderCache(); renderStats(true);
    $('result').innerHTML = `<div class="cs-result ${pass ? 'pass' : 'fail'}">
      <div class="row" style="justify-content:space-between"><strong>${pass ? 'Target beaten!' : 'Too many misses.'} ${ch.label}: ${rate}%</strong><span class="cs-stars" aria-label="${stars} of 3 stars">${'&#9733;'.repeat(stars)}${'&#9734;'.repeat(3 - stars)}</span></div>
      <p class="small" style="margin:.35rem 0 0">${pass ? L.lesson : `Watch the red cells: each miss costs about ${MISS_NS}x a hit. ${level === 1 ? 'Which choice keeps the data you need inside just 2 lines?' : 'Which order uses a line fully before it gets evicted?'}`}</p>
      ${pass && !allDone && next >= 0 ? `<div class="row" style="margin-top:.5rem"><button class="btn primary" data-level="${next}">Next: level ${next + 1}</button></div>` : ''}
      ${allDone ? '<p class="small" style="margin:.4rem 0 0"><strong>All levels cleared.</strong> Real CPUs have several cache levels (L1, L2, L3) and 64-byte lines, but the rule is the same: touch memory in order, and reuse it while it is hot.</p>' : ''}
    </div>`;
    if (allDone && !finished) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } }
  }

  // sandbox: manual pokes
  function poke(idx) {
    if (!isSandbox()) { return; }
    const r = Math.floor(idx / N), c = idx % N;
    sandbox = sandbox || [];
    sandbox.push([r, c]);
    const steps = simulate(sandbox, 4), s = steps[steps.length - 1];
    s.hit ? stats.hits++ : stats.miss++;
    cacheNow = s.cache;
    flashCell(s); renderCache(); renderStats(false);
    const tot = stats.hits + stats.miss;
    if (tot >= 16 && stats.hits / tot > 0.9 && !$('result').innerHTML) $('result').innerHTML = '<div class="cs-result pass"><strong>Over 90% after 16+ reads.</strong> You found locality: stay inside lines you have already loaded.</div>';
  }

  const onClick = e => {
    const lv = e.target.closest('[data-level]');
    if (lv) { level = +lv.dataset.level; reset(); return; }
    const ch = e.target.closest('[data-choice]');
    if (ch) { startRun(ch.dataset.choice); return; }
    const cell = e.target.closest('[data-cell]');
    if (cell) {
      if (isSandbox()) poke(+cell.dataset.cell);
      else if (!run) $('task').innerHTML = `<p><strong>Level ${level + 1}: ${LEVELS[level].name}.</strong> ${LEVELS[level].task} Pick a loop below to run it. (Tap cells freely in the Sandbox.)</p>`;
      return;
    }
    if (e.target.closest('[data-k="speed"]')) { fast = !fast; $('speed').textContent = `Speed: ${fast ? 'fast' : 'normal'}`; return; }
    if (e.target.closest('[data-k="clear"]')) reset();
  };
  root.addEventListener('click', onClick);
  reset();

  return () => {
    alive = false;
    clearTimeout(timer); timer = 0; run = null;
    pending.forEach(clearTimeout); pending.clear();
    root.removeEventListener('click', onClick);
    root.remove();
  };
}
