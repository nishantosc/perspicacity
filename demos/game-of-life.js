// Conway's Game of Life. Every cell looks at its 8 neighbours: a live cell with 2 or 3 live
// neighbours survives, a dead cell with exactly 3 comes alive, everything else dies or stays dead.
// Cells that fly off the visible board are lost (there is a hidden margin that eats them).
export const meta = { id: 'game-of-life', title: 'Game of Life' };

const COLS = 48, ROWS = 36, M = 12;            // visible size and hidden margin
const W = COLS + 2 * M, H = ROWS + 2 * M;
const PRESETS = {
  glider: { name: 'Glider', rows: ['.O.', '..O', 'OOO'], at: [4, 4] },
  blinker: { name: 'Blinker', rows: ['OOO'] },
  beacon: { name: 'Beacon', rows: ['OO..', 'OO..', '..OO', '..OO'] },
  pulsar: { name: 'Pulsar', rows: ['..OOO...OOO..', '.............', 'O....O.O....O', 'O....O.O....O', 'O....O.O....O', '..OOO...OOO..', '.............', '..OOO...OOO..', 'O....O.O....O', 'O....O.O....O', 'O....O.O....O', '.............', '..OOO...OOO..'] },
  lwss: { name: 'Spaceship', rows: ['.O..O', 'O....', 'O...O', 'OOOO.'], at: [3, 16] },
  rpent: { name: 'R-pentomino', rows: ['.OO', 'OO.', '.O.'] },
  gun: { name: 'Glider gun', rows: [
    '........................O...........', '......................O.O...........', '............OO......OO............OO', '...........O...O....OO............OO',
    'OO........O.....O...OO..............', 'OO........O...O.OO....O.O...........', '..........O.....O.......O...........', '...........O...O....................', '............OO......................'], at: [2, 2] },
};
const CHALLENGES = [
  { name: 'Still life', text: 'Draw a pattern of at least 3 cells that never changes at all.', hint: 'Try a 2 by 2 square, or a hexagon-ish ring of 6 cells.' },
  { name: 'Oscillator', text: 'Draw a pattern that changes, then comes back to exactly how it started.', hint: 'Three cells in a straight line flip between flat and upright.' },
  { name: 'Grower', text: 'Start with at most 6 cells, and have MORE live cells after 100 generations than you started with.', hint: 'Most tiny shapes fizzle out. Try 5 cells shaped like a lopsided letter r.' },
  { name: 'Traveller', text: 'Draw something that moves: after some generations, the same shape reappears somewhere else.', hint: 'Five cells: a diagonal step with a row of three under it. It walks one cell diagonally every 4 generations.' },
];

const CSS = `
.gl [hidden]{display:none!important}
.gl .gl-step{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
.gl .gl-step p{margin:0 0 .4rem}.gl .gl-step p:last-child{margin:0}
.gl canvas{display:block;width:100%;max-width:720px;margin:0 auto;border-radius:var(--radius);touch-action:none;cursor:crosshair}
.gl .gl-hud{display:flex;flex-wrap:wrap;gap:.3rem 1rem;font-size:.85rem;color:var(--muted);font-variant-numeric:tabular-nums}
.gl .gl-hud b{color:var(--text)}
.gl .btn[aria-pressed=true]{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}
.gl .gl-presets{display:flex;flex-wrap:wrap;gap:.3rem}
.gl .gl-ch{display:flex;flex-wrap:wrap;gap:.3rem}
.gl .gl-ch .won::after{content:' \\2713';color:var(--good)}
.gl .gl-res{border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem;border:1px solid var(--border)}
.gl .gl-res.win{background:var(--accent-soft);border-color:var(--good)}
.gl .gl-res p{margin:0 0 .4rem}.gl .gl-res p:last-child{margin:0}
.gl .gl-lab{display:flex;align-items:center;gap:.5rem;flex:1 1 10rem}
`;
function h(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function btn(text, cls = 'btn') { const b = h('button', cls, text); b.type = 'button'; return b; }

// One generation on the full (visible + margin) world. The outermost ring is always cleared.
export function next(g) {
  const out = new Uint8Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    const n = g[i - W - 1] + g[i - W] + g[i - W + 1] + g[i - 1] + g[i + 1] + g[i + W - 1] + g[i + W] + g[i + W + 1];
    out[i] = n === 3 || (n === 2 && g[i]) ? 1 : 0;
  }
  for (let x = 0; x < W; x++) { out[W + x] = 0; out[(H - 2) * W + x] = 0; }
  for (let y = 0; y < H; y++) { out[y * W + 1] = 0; out[y * W + W - 2] = 0; }
  return out;
}
const pop = g => { let n = 0; for (let i = 0; i < g.length; i++) n += g[i]; return n; };
const same = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
// Shape signature with position removed, plus its top-left corner.
function shape(g) {
  let minx = W, miny = H; const cells = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y * W + x]) { cells.push([x, y]); if (x < minx) minx = x; if (y < miny) miny = y; }
  return { key: cells.map(([x, y]) => `${x - minx},${y - miny}`).join(';'), x: minx, y: miny, n: cells.length };
}
export function judge(k, start) {
  const n0 = pop(start);
  if (k === 0) { if (n0 < 3) return [false, 'Draw at least 3 cells first.']; const ok = same(next(start), start); return [ok, ok ? `A still life of ${n0} cells: every live cell has 2 or 3 neighbours and no dead cell has exactly 3.` : 'It changed after one generation. In a still life, every live cell needs 2 or 3 live neighbours, and no empty cell may have exactly 3.']; }
  if (k === 1) {
    if (!n0) return [false, 'Draw something first.'];
    let g = start;
    for (let p = 1; p <= 30; p++) { g = next(g); if (same(g, start)) return p === 1 ? [false, 'That one never changes: it is a still life, not an oscillator.'] : [true, `It returns to its starting shape every ${p} generations: an oscillator with period ${p}.`]; }
    return [false, 'It did not come back to its starting shape within 30 generations.'];
  }
  if (k === 2) {
    if (!n0) return [false, 'Draw something first.'];
    if (n0 > 6) return [false, `You have ${n0} cells; the limit is 6. Clear and try a smaller seed.`];
    let g = start; for (let i = 0; i < 100; i++) g = next(g);
    const n = pop(g);
    return n > n0 ? [true, `From ${n0} cells to ${n} after 100 generations. ${n0 === 5 && n > 60 ? 'You may have found the R-pentomino, which keeps churning for 1,103 generations.' : 'Tiny seeds that grow like this are called methuselahs when they last a long time.'}`] : [false, n ? `After 100 generations there are ${n} cells, not more than your ${n0}.` : 'Everything died out before generation 100.'];
  }
  if (k === 3) {
    if (!n0) return [false, 'Draw something first.'];
    const s0 = shape(start);
    let g = start;
    for (let p = 1; p <= 40; p++) {
      g = next(g); const s = shape(g);
      if (s.n === s0.n && s.key === s0.key && (s.x !== s0.x || s.y !== s0.y)) return [true, `The same shape reappeared after ${p} generations, moved ${Math.abs(s.x - s0.x)} cells across and ${Math.abs(s.y - s0.y)} up or down. A spaceship! Nothing moved, yet the pattern travels.`];
      if (!s.n) break;
    }
    return [false, 'No copy of your shape turned up somewhere else within 40 generations.'];
  }
  return [false, ''];
}

export function mount(root, ctx = {}) {
  const style = h('style'); style.textContent = CSS;
  const box = h('div', 'gl stack'); box.append(style); root.append(box);
  let alive = true, timer = 0, running = false, doneCalled = false;
  let grid = new Uint8Array(W * H), gen = 0, speed = 8, pen = 'auto', painting = null, usedPreset = false, lastI = -1;
  const won = CHALLENGES.map(() => false);
  let ch = 0;

  const step = h('div', 'gl-step');
  const cv = h('canvas'); cv.setAttribute('aria-label', 'Game of Life board. Tap or drag to draw cells.');
  const hud = h('div', 'gl-hud');
  const ctrl = h('div', 'row');
  const playB = btn('Play', 'btn primary'), stepB = btn('Step'), clearB = btn('Clear'), randB = btn('Random');
  ctrl.append(playB, stepB, clearB, randB);
  const ctrl2 = h('div', 'row');
  const penB = btn('Pen: tap toggles', 'btn small');
  const spLab = h('label', 'gl-lab'); const spS = h('input', 'slider'); spS.type = 'range'; spS.min = 1; spS.max = 30; spS.value = speed; spLab.append(h('span', 'muted', 'Speed'), spS);
  ctrl2.append(penB, spLab);
  const presets = h('div', 'gl-presets');
  presets.append(h('span', 'muted', 'Presets:'));
  for (const k in PRESETS) { const b = btn(PRESETS[k].name, 'btn small'); b.addEventListener('click', () => place(k)); presets.append(b); }
  const chRow = h('div', 'gl-ch');
  const chBtns = CHALLENGES.map((c, i) => { const b = btn(`${i + 1}. ${c.name}`, 'btn small'); b.addEventListener('click', () => setChallenge(i)); chRow.append(b); return b; });
  const chText = h('div', 'gl-step');
  const chActs = h('div', 'row');
  const testB = btn('Test my pattern', 'btn primary'), hintB = btn('Hint', 'btn small');
  chActs.append(testB, hintB);
  const res = h('div', 'gl-res'); res.hidden = true;
  box.append(step, cv, hud, ctrl, ctrl2, presets, h('strong', '', 'Challenges'), chRow, chText, chActs, res);

  // ---- drawing
  let cell = 8, dpr = 1, cw = 384;
  function size() {
    cw = Math.min(720, box.clientWidth || 384);
    cell = cw / COLS; dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(cw * dpr); cv.height = Math.round(cell * ROWS * dpr); cv.style.height = (cell * ROWS) + 'px';
    draw();
  }
  const css = n => getComputedStyle(box).getPropertyValue(n).trim() || '#888';
  function draw() {
    const g = cv.getContext('2d'); if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = css('--surface-2'); g.fillRect(0, 0, cw, cell * ROWS);
    if (cell >= 6) {
      g.strokeStyle = css('--border'); g.lineWidth = 0.5; g.beginPath();
      for (let x = 0; x <= COLS; x++) { g.moveTo(x * cell, 0); g.lineTo(x * cell, ROWS * cell); }
      for (let y = 0; y <= ROWS; y++) { g.moveTo(0, y * cell); g.lineTo(cw, y * cell); }
      g.stroke();
    }
    g.fillStyle = css('--accent');
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (grid[(y + M) * W + x + M]) g.fillRect(x * cell + 0.5, y * cell + 0.5, cell - 1, cell - 1);
    hud.textContent = '';
    hud.append(h('span', '', 'Generation '), h('b', '', String(gen)), h('span', '', '  Live cells '), h('b', '', String(pop(grid))));
  }
  function cellAt(e) {
    const r = cv.getBoundingClientRect();
    const x = Math.floor((e.clientX - r.left) / r.width * COLS), y = Math.floor((e.clientY - r.top) / r.height * ROWS);
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return -1;
    return (y + M) * W + x + M;
  }
  function paint(i) { if (i < 0 || i === lastI) return; lastI = i; grid[i] = painting; gen = 0; draw(); }
  const onDown = e => {
    const i = cellAt(e); if (i < 0) return;
    try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    painting = pen === 'draw' ? 1 : pen === 'erase' ? 0 : grid[i] ? 0 : 1;
    lastI = -1; paint(i); res.hidden = true;
  };
  const onMove = e => { if (painting != null) paint(cellAt(e)); };
  const onUp = () => { painting = null; lastI = -1; };
  cv.addEventListener('pointerdown', onDown); cv.addEventListener('pointermove', onMove);
  cv.addEventListener('pointerup', onUp); cv.addEventListener('pointercancel', onUp);

  // ---- running
  function tick() { grid = next(grid); gen++; draw(); }
  function loop() { timer = 0; if (!alive || !running) return; tick(); if (!pop(grid)) { stop(); say('Everything died. Life is fragile: most random shapes burn out or settle into small still lifes and blinkers.'); return; } timer = setTimeout(loop, 1000 / speed); }
  function play() { if (running) return; running = true; playB.textContent = 'Pause'; loop(); }
  function stop() { running = false; playB.textContent = 'Play'; if (timer) { clearTimeout(timer); timer = 0; } }
  playB.addEventListener('click', () => running ? stop() : play());
  stepB.addEventListener('click', () => { stop(); tick(); });
  clearB.addEventListener('click', () => { stop(); grid = new Uint8Array(W * H); gen = 0; usedPreset = false; res.hidden = true; draw(); say('Empty board. Tap cells to bring them to life, or drag to draw.'); });
  randB.addEventListener('click', () => { stop(); grid = new Uint8Array(W * H); for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) grid[(y + M) * W + x + M] = Math.random() < 0.28 ? 1 : 0; gen = 0; usedPreset = true; draw(); say('A random soup. Press Play: watch it boil, then settle into a scatter of still lifes, blinkers and the odd glider escaping.'); });
  penB.addEventListener('click', () => { pen = pen === 'auto' ? 'draw' : pen === 'draw' ? 'erase' : 'auto'; penB.textContent = { auto: 'Pen: tap toggles', draw: 'Pen: draw', erase: 'Pen: erase' }[pen]; penB.setAttribute('aria-pressed', String(pen !== 'auto')); });
  spS.addEventListener('input', () => { speed = +spS.value; });
  function place(k) {
    stop();
    const P = PRESETS[k];
    grid = new Uint8Array(W * H); gen = 0; usedPreset = true; res.hidden = true;
    const ph = P.rows.length, pw = P.rows[0].length;
    const [oy, ox] = P.at || [Math.floor((ROWS - ph) / 2), Math.floor((COLS - pw) / 2)];
    P.rows.forEach((r, y) => [...r].forEach((c, x) => { if (c === 'O') grid[(oy + y + M) * W + ox + x + M] = 1; }));
    draw();
    say({
      glider: 'The glider: five cells that walk diagonally, one cell every four generations. It was the first spaceship found, in 1970.',
      blinker: 'The blinker: the smallest oscillator, flipping between flat and upright every generation.',
      beacon: 'The beacon: two blocks that flash their inner corners on and off, period 2.',
      pulsar: 'The pulsar: a big, symmetric oscillator with period 3.',
      lwss: 'The lightweight spaceship travels straight across, two cells every four generations.',
      rpent: 'The R-pentomino: just 5 cells, but it churns for 1,103 generations before settling down, throwing off gliders as it goes.',
      gun: 'The Gosper glider gun (Bill Gosper, 1970) fires a new glider every 30 generations, forever. It proved that a finite pattern can grow without limit. Gliders vanish off the edge here.',
    }[k], 'Press Play.');
  }
  function say(...ps) { step.textContent = ''; ps.forEach(p => step.append(h('p', '', p))); }

  // ---- challenges
  function setChallenge(i) {
    ch = i;
    chBtns.forEach((b, j) => { b.setAttribute('aria-pressed', String(j === ch)); b.classList.toggle('won', won[j]); });
    chText.textContent = '';
    chText.append(h('p', '', CHALLENGES[ch].text), h('p', 'muted', 'Draw it by hand (presets and Random do not count), then tap Test. Testing starts from generation 0 of what is on the board.'));
    res.hidden = true;
  }
  testB.addEventListener('click', () => {
    stop();
    res.hidden = false; res.textContent = ''; res.className = 'gl-res';
    if (usedPreset) { res.append(h('p', '', 'The board has a preset or random cells on it. Clear it and draw your own pattern for the challenge.')); return; }
    if (gen) { res.append(h('p', '', `The board is at generation ${gen}. Tests start from a freshly drawn pattern: tweak a cell, or clear and redraw.`)); return; }
    const [ok, msg] = judge(ch, grid);
    res.append(h('p', '', (ok ? 'Challenge cleared! ' : '') + msg));
    if (ok) {
      res.className = 'gl-res win'; won[ch] = true; chBtns[ch].classList.add('won');
      if (won.every(Boolean)) {
        res.append(h('p', '', 'All four done: still lifes, oscillators, growth and travel, all from one rule about counting neighbours. The Game of Life is even Turing complete: in principle it can compute anything a computer can.'));
        if (!doneCalled) { doneCalled = true; ctx.done && ctx.done(); }
      } else {
        const nx = won.findIndex(w => !w);
        const b = btn('Next challenge', 'btn primary'); b.addEventListener('click', () => setChallenge(nx)); res.append(b);
      }
      play();
    }
  });
  hintB.addEventListener('click', () => { res.hidden = false; res.className = 'gl-res'; res.textContent = ''; res.append(h('p', '', 'Hint: ' + CHALLENGES[ch].hint)); });

  const onResize = () => { if (alive) size(); };
  window.addEventListener('resize', onResize);
  say('Each square is a cell, alive (coloured) or dead. Every generation, a live cell with 2 or 3 live neighbours survives, a dead cell with exactly 3 is born, and every other cell dies or stays dead. Try a preset, or draw and press Play.');
  setChallenge(0);
  size();
  return () => { alive = false; stop(); window.removeEventListener('resize', onResize); box.remove(); };
}
