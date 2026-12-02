// Tabular Q-learning in a gridworld: a mouse learns by trial and error to reach the cheese and avoid traps.
// Arrows show the best move it has learned in each square; colour shows how good it thinks the square is.
export const meta = { id: 'q-learning', title: 'Teach a mouse by trial and error' };

const NS = 'http://www.w3.org/2000/svg';
const C = 6, Rw = 6, CELL = 52;
const START = [0, 5], CHEESE = [5, 0];
const MAP0 = [
  '.....C',
  '.W.W..',
  '.W..T.',
  '...W..',
  'W.T...',
  '......'
];
const ACT = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // up, right, down, left
const ALPHA = 0.5, GAMMA = 0.9, R_STEP = -0.1, R_BUMP = -0.5, R_GOAL = 10, R_TRAP = -10, MAX_STEPS = 100;
const SPEEDS = [
  { label: 'slow', ms: 300, per: 1 }, { label: 'walk', ms: 110, per: 1 }, { label: 'trot', ms: 40, per: 1 },
  { label: 'fast', ms: 0, per: 6 }, { label: 'very fast', ms: 0, per: 60 }, { label: 'blur', ms: 0, per: 600 }
];

const CSS = `
.ql .ql-hint{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .9rem}
.ql .ql-hint p{margin:0}
.ql svg.ql-grid{width:100%;max-width:400px;display:block;margin:0 auto;touch-action:manipulation;user-select:none;-webkit-user-select:none}
.ql .ql-ctrl{display:grid;grid-template-columns:1fr;gap:.4rem .9rem}
@media (min-width:600px){.ql .ql-ctrl{grid-template-columns:1fr 1fr}}
.ql label{font-size:.86rem;display:flex;justify-content:space-between;gap:.5rem}
.ql .ql-stats{font-size:.82rem;display:flex;flex-wrap:wrap;gap:.3rem 1rem}
.ql .ql-tools{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center;font-size:.85rem}
.ql .ql-tools .chip{cursor:pointer;border:1px solid transparent;font:inherit;font-size:.82rem;min-height:36px;background:var(--surface-2);color:var(--text)}
.ql .ql-tools .chip.on{background:var(--accent-soft);color:var(--accent);border-color:var(--accent)}
.ql .ql-mission{display:flex;gap:.5rem;align-items:flex-start;font-size:.86rem;padding:.2rem 0}
.ql .ql-tick{flex:0 0 1.3rem;height:1.3rem;border-radius:50%;border:2px solid var(--border);display:inline-flex;align-items:center;justify-content:center;font-size:.7rem;font-weight:700}
.ql .ql-tick.on{background:var(--good);border-color:var(--good);color:#fff;font-size:.55rem}
.ql .ql-small{font-size:.8rem}
.ql .ql-check{display:flex;gap:.4rem;align-items:center;font-size:.86rem}
.ql .ql-check input{width:1.1rem;height:1.1rem;accent-color:var(--accent)}
`;
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function sv(tag, attrs) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }

export function mount(root, ctx = {}) {
  const box = el('div', 'ql stack');
  const style = el('style'); style.textContent = CSS; box.append(style);
  const rm = () => document.documentElement.classList.contains('reduce-motion');

  let grid = MAP0.map(r => r.split(''));
  grid[CHEESE[1]][CHEESE[0]] = 'C';
  let Q = new Float64Array(C * Rw * 4);
  let pos = START.slice(), steps = 0, episodes = 0, history = [], running = false, testing = null;
  let eps = 0.2, speed = 2, tool = 'W', showNums = false;
  let raf = 0, timer = 0, lastT = 0, alive = true, finished = false;
  const missions = [false, false, false];
  let blocked = false;
  let lastOutcome = '';

  const cellAt = (x, y) => (x < 0 || y < 0 || x >= C || y >= Rw) ? '#' : grid[y][x];
  const si = (x, y) => (y * C + x) * 4;
  const maxQ = (x, y) => { const i = si(x, y); return Math.max(Q[i], Q[i + 1], Q[i + 2], Q[i + 3]); };
  const visited = (x, y) => { const i = si(x, y); return Q[i] || Q[i + 1] || Q[i + 2] || Q[i + 3]; };
  function bestA(x, y) {
    const i = si(x, y), m = maxQ(x, y), opts = [];
    for (let a = 0; a < 4; a++) if (Q[i + a] === m) opts.push(a);
    return opts[Math.floor(Math.random() * opts.length)];
  }
  function bestADet(x, y) { const i = si(x, y); let b = 0; for (let a = 1; a < 4; a++) if (Q[i + a] > Q[i + b]) b = a; return b; }

  function envStep(x, y, a) {
    const nx = x + ACT[a][0], ny = y + ACT[a][1], c = cellAt(nx, ny);
    if (c === '#' || c === 'W') return { x, y, r: R_BUMP, done: false };
    if (c === 'C') return { x: nx, y: ny, r: R_GOAL, done: 'goal' };
    if (c === 'T') return { x: nx, y: ny, r: R_TRAP, done: 'trap' };
    return { x: nx, y: ny, r: R_STEP, done: false };
  }
  function learnStep() {
    const [x, y] = pos;
    const a = Math.random() < eps ? Math.floor(Math.random() * 4) : bestA(x, y);
    const s = envStep(x, y, a);
    const target = s.r + (s.done ? 0 : GAMMA * maxQ(s.x, s.y));
    Q[si(x, y) + a] += ALPHA * (target - Q[si(x, y) + a]);
    steps++;
    if (s.done || steps >= MAX_STEPS) {
      episodes++;
      history.push({ ok: s.done === 'goal', steps });
      if (history.length > 80) history.shift();
      lastOutcome = s.done === 'goal' ? 'cheese' : s.done === 'trap' ? 'trap' : 'timeout';
      pos = START.slice(); steps = 0;
      afterEpisode();
    } else pos = [s.x, s.y];
  }

  function reachable() {
    const seen = new Set([START.join()]), q = [START.slice()];
    while (q.length) {
      const [x, y] = q.shift();
      if (x === CHEESE[0] && y === CHEESE[1]) return true;
      for (const [dx, dy] of ACT) {
        const nx = x + dx, ny = y + dy, c = cellAt(nx, ny), k = nx + ',' + ny;
        if (c === '#' || c === 'W' || c === 'T' || seen.has(k)) continue;
        seen.add(k); q.push([nx, ny]);
      }
    }
    return false;
  }
  function greedyPath() {
    const path = [START.slice()], seen = new Set([START.join()]);
    let [x, y] = START;
    for (let k = 0; k < 40; k++) {
      if (!visited(x, y)) return { path, ok: false };
      const s = envStep(x, y, bestADet(x, y));
      if (s.x === x && s.y === y) return { path, ok: false };
      x = s.x; y = s.y; path.push([x, y]);
      if (s.done === 'goal') return { path, ok: true };
      if (s.done) return { path, ok: false };
      if (seen.has(x + ',' + y)) return { path, ok: false };
      seen.add(x + ',' + y);
    }
    return { path, ok: false };
  }

  // ---------- DOM
  const hint = el('div', 'ql-hint'); const hintP = el('p'); hint.append(hintP);
  const svg = sv('svg', { class: 'ql-grid', viewBox: `0 0 ${C * CELL} ${Rw * CELL}`, role: 'img', 'aria-label': 'Gridworld with a mouse, cheese, traps and walls' });
  const gCells = sv('g'), gPath = sv('g'), gAgent = sv('g');
  svg.append(gCells, gPath, gAgent);

  const row = el('div', 'row');
  const playBtn = el('button', 'btn primary', 'Start learning');
  const testBtn = el('button', 'btn', 'Test run');
  const resetBtn = el('button', 'btn ghost', 'Wipe its memory');
  row.append(playBtn, testBtn, resetBtn);

  const ctrl = el('div', 'ql-ctrl');
  const spW = el('div'); const spL = el('label'); const spT = el('span', '', 'Speed'); const spV = el('span', 'mono', ''); spL.append(spT, spV);
  const spS = el('input', 'slider'); spS.type = 'range'; spS.min = '0'; spS.max = String(SPEEDS.length - 1); spS.step = '1'; spS.value = String(speed); spS.setAttribute('aria-label', 'Speed');
  spW.append(spL, spS);
  const epW = el('div'); const epL = el('label'); const epT = el('span', '', 'Curiosity (random moves)'); const epV = el('span', 'mono', ''); epL.append(epT, epV);
  const epS = el('input', 'slider'); epS.type = 'range'; epS.min = '0'; epS.max = '0.6'; epS.step = '0.05'; epS.value = String(eps); epS.setAttribute('aria-label', 'Exploration rate epsilon');
  epW.append(epL, epS);
  ctrl.append(spW, epW);

  const tools = el('div', 'ql-tools');
  tools.append(el('span', 'muted', 'Tap a square to add or remove a:'));
  const tW = el('button', 'chip on', 'Wall'), tT = el('button', 'chip', 'Trap');
  const numsL = el('label', 'ql-check'); const numsC = el('input'); numsC.type = 'checkbox'; numsL.append(numsC, document.createTextNode('Show values'));
  tools.append(tW, tT, numsL);

  const stats = el('div', 'ql-stats');
  const spark = sv('svg', { viewBox: '0 0 300 50', role: 'img', 'aria-label': 'Steps per episode, recent episodes' });
  spark.style.width = '100%'; spark.style.maxWidth = '400px'; spark.style.display = 'block'; spark.style.margin = '0 auto';

  const mCard = el('div', 'stack');
  mCard.append(el('strong', '', 'Missions'));
  const mList = el('div'); mCard.append(mList);
  const M = [
    'Let it learn until its best route (the dashed line) reaches the cheese.',
    'Block that route with a wall and let it relearn a new one.',
    'Press Test run to watch it follow what it learned, with no random moves.'
  ];
  const foot = el('p', 'muted ql-small', `Rules the mouse feels: cheese +10, trap -10, each step -0.1, bumping a wall -0.5. Each square stores four numbers, one per move, called Q-values. After every move it nudges one of them halfway towards "what I just got, plus 0.9 times the best I expect from where I landed". DQN used a neural network instead of this table so it could cope with screens of pixels.`);

  box.append(hint, svg, row, ctrl, tools, stats, spark, mCard, foot);
  root.append(box);

  // ---------- drawing
  function drawCells() {
    gCells.textContent = '';
    for (let y = 0; y < Rw; y++) for (let x = 0; x < C; x++) {
      const c = grid[y][x], X = x * CELL, Y = y * CELL;
      const g = sv('g', { 'data-c': `${x},${y}`, style: 'cursor:pointer' });
      g.append(sv('rect', { x: X + 1, y: Y + 1, width: CELL - 2, height: CELL - 2, rx: 6, style: 'fill:var(--surface-2)' }));
      if (c === 'W') {
        g.append(sv('rect', { x: X + 1, y: Y + 1, width: CELL - 2, height: CELL - 2, rx: 6, style: 'fill:var(--text);fill-opacity:.7' }));
      } else if (c === 'T') {
        g.append(sv('rect', { x: X + 1, y: Y + 1, width: CELL - 2, height: CELL - 2, rx: 6, style: 'fill:var(--bad);fill-opacity:.22' }));
        g.append(sv('path', { d: `M${X + 15} ${Y + 15} L${X + CELL - 15} ${Y + CELL - 15} M${X + CELL - 15} ${Y + 15} L${X + 15} ${Y + CELL - 15}`, style: 'stroke:var(--bad);stroke-width:4;stroke-linecap:round' }));
      } else if (c === 'C') {
        g.append(sv('rect', { x: X + 1, y: Y + 1, width: CELL - 2, height: CELL - 2, rx: 6, style: 'fill:var(--good);fill-opacity:.22' }));
        g.append(sv('path', { d: `M${X + 12} ${Y + 36} L${X + 40} ${Y + 36} L${X + 40} ${Y + 18} Z`, style: 'fill:var(--warn);stroke:var(--warn);stroke-width:2;stroke-linejoin:round' }));
        g.append(sv('circle', { cx: X + 33, cy: Y + 30, r: 2.5, style: 'fill:var(--surface)' }));
      } else if (visited(x, y)) {
        const m = maxQ(x, y);
        const op = Math.min(.55, Math.abs(m) / 10 * .55 + .04);
        g.append(sv('rect', { x: X + 1, y: Y + 1, width: CELL - 2, height: CELL - 2, rx: 6, style: `fill:${m >= 0 ? 'var(--good)' : 'var(--bad)'};fill-opacity:${op.toFixed(2)}` }));
        const a = bestADet(x, y), cx = X + CELL / 2, cy = Y + CELL / 2;
        const L = 15, ex = cx + ACT[a][0] * L, ey = cy + ACT[a][1] * L;
        const px = -ACT[a][1] * 6, py = ACT[a][0] * 6;
        g.append(sv('line', { x1: cx - ACT[a][0] * 10, y1: cy - ACT[a][1] * 10, x2: ex, y2: ey, style: 'stroke:var(--text);stroke-width:2.5;stroke-linecap:round;stroke-opacity:.75' }));
        g.append(sv('path', { d: `M${ex + ACT[a][0] * 5} ${ey + ACT[a][1] * 5} L${ex + px} ${ey + py} L${ex - px} ${ey - py} Z`, style: 'fill:var(--text);fill-opacity:.75' }));
        if (showNums) {
          const t = sv('text', { x: X + 4, y: Y + CELL - 5, style: 'fill:var(--text);font-size:10px;font-family:var(--mono)' });
          t.textContent = m.toFixed(1); g.append(t);
        }
      }
      if (x === START[0] && y === START[1]) {
        const t = sv('text', { x: X + 4, y: Y + 12, style: 'fill:var(--muted);font-size:9px' }); t.textContent = 'start'; g.append(t);
      }
      gCells.append(g);
    }
  }
  function drawPath() {
    gPath.textContent = '';
    const { path, ok } = greedyPath();
    if (path.length < 2) return ok;
    gPath.append(sv('polyline', {
      points: path.map(([x, y]) => `${x * CELL + CELL / 2},${y * CELL + CELL / 2}`).join(' '),
      style: `fill:none;stroke:${ok ? 'var(--accent)' : 'var(--muted)'};stroke-width:3;stroke-dasharray:6 5;stroke-linecap:round;stroke-linejoin:round;opacity:.85`
    }));
    return ok;
  }
  function drawAgent() {
    gAgent.textContent = '';
    const [x, y] = testing ? testing.pos : pos;
    const cx = x * CELL + CELL / 2, cy = y * CELL + CELL / 2;
    gAgent.append(sv('circle', { cx: cx - 8, cy: cy - 9, r: 6, style: 'fill:var(--muted);stroke:var(--surface);stroke-width:1.5' }));
    gAgent.append(sv('circle', { cx: cx + 8, cy: cy - 9, r: 6, style: 'fill:var(--muted);stroke:var(--surface);stroke-width:1.5' }));
    gAgent.append(sv('circle', { cx, cy: cy + 2, r: 12, style: 'fill:var(--muted);stroke:var(--surface);stroke-width:2' }));
    gAgent.append(sv('circle', { cx: cx - 4, cy: cy - 1, r: 1.8, style: 'fill:var(--surface)' }));
    gAgent.append(sv('circle', { cx: cx + 4, cy: cy - 1, r: 1.8, style: 'fill:var(--surface)' }));
    gAgent.append(sv('circle', { cx, cy: cy + 5, r: 2.2, style: 'fill:var(--bad)' }));
  }
  function drawStats() {
    const recent = history.slice(-20);
    const ok = recent.filter(h => h.ok).length;
    stats.textContent = '';
    stats.append(el('span', '', `Episodes: ${episodes}`), el('span', '', recent.length ? `Cheese found in last ${recent.length}: ${ok}` : 'No episodes yet'),
      el('span', 'muted', lastOutcome ? `Last episode: ${lastOutcome === 'cheese' ? 'found the cheese' : lastOutcome === 'trap' ? 'fell in a trap' : 'gave up after 100 steps'}` : ''));
    spark.textContent = '';
    spark.append(sv('line', { x1: 0, y1: 49, x2: 300, y2: 49, style: 'stroke:var(--border)' }));
    const hs = history.slice(-60);
    hs.forEach((h, i) => {
      const bh = Math.max(2, h.steps / MAX_STEPS * 44);
      spark.append(sv('rect', { x: i * 5, y: 49 - bh, width: 4, height: bh, style: `fill:${h.ok ? 'var(--good)' : 'var(--bad)'};fill-opacity:.8` }));
    });
    const t = sv('text', { x: 300, y: 10, 'text-anchor': 'end', style: 'fill:var(--muted);font-size:9px' }); t.textContent = 'steps per episode (green = cheese)'; spark.append(t);
  }
  function renderMissions() {
    mList.textContent = '';
    M.forEach((t, i) => {
      const r = el('div', 'ql-mission');
      r.append(el('span', 'ql-tick' + (missions[i] ? ' on' : ''), missions[i] ? 'OK' : String(i + 1)), el('span', missions[i] ? 'muted' : '', t));
      mList.append(r);
    });
    if (!finished && missions[0] && missions[1]) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } }
  }
  function setHint(ok) {
    let s;
    if (testing) s = 'Test run: no random moves, the mouse simply follows its arrows.';
    else if (!episodes && !running) s = 'The mouse knows nothing: no map, no idea what cheese is. Press Start learning and it will wander at random, slowly attaching values to moves. Arrows show its best guess for each square; green squares feel promising, red ones dangerous.';
    else if (!missions[0]) s = ok ? 'There it is: the dashed line now runs all the way to the cheese.' : 'Early on it bumbles about. Each time it stumbles on the cheese or a trap, that reward seeps backwards into the squares that led there. Try a faster speed.';
    else if (!missions[1]) s = blocked ? 'Route blocked. Watch the values near the wall turn and a new route form. Raising curiosity can help it find one.' : 'It learned a route. Now tap a square on the dashed line to drop a wall in its way.';
    else s = `Relearned. Try curiosity at 0: with nothing new to try, it can get stuck with a bad habit. At 0.6 it keeps wandering even after it knows the way. That trade-off is called exploration versus exploitation.`;
    hintP.textContent = s;
  }
  function render() {
    drawCells();
    const ok = drawPath();
    drawAgent(); drawStats(); setHint(ok);
    return ok;
  }

  function afterEpisode() {
    const { ok } = greedyPath();
    if (ok && !missions[0]) { missions[0] = true; renderMissions(); }
    if (ok && missions[0] && blocked && !missions[1]) { missions[1] = true; renderMissions(); }
  }

  // ---------- loop
  function tick(now) {
    raf = 0;
    if (!alive || !running) return;
    const sp = SPEEDS[speed];
    if (sp.ms) {
      if (now - lastT >= sp.ms) { lastT = now; learnStep(); render(); }
    } else {
      for (let k = 0; k < sp.per; k++) learnStep();
      render();
    }
    raf = requestAnimationFrame(tick);
  }
  function setRunning(on) {
    running = on;
    playBtn.textContent = on ? 'Pause' : (episodes ? 'Keep learning' : 'Start learning');
    if (on && !raf) { lastT = 0; raf = requestAnimationFrame(tick); }
    if (!on && raf) { cancelAnimationFrame(raf); raf = 0; }
    render();
  }

  function testRun() {
    setRunning(false);
    clearTimeout(timer);
    testing = { pos: START.slice(), n: 0 };
    const stepT = () => {
      if (!alive || !testing) return;
      const [x, y] = testing.pos;
      const s = envStep(x, y, bestADet(x, y));
      testing.pos = [s.x, s.y]; testing.n++;
      const end = s.done || testing.n >= 30 || (s.x === x && s.y === y);
      drawAgent();
      if (end) {
        const msg = s.done === 'goal' ? `Test run: cheese in ${testing.n} steps.` : s.done === 'trap' ? 'Test run: straight into a trap. It needs more practice.' : 'Test run: it got stuck. Its arrows do not yet lead anywhere useful; keep it learning.';
        if (s.done === 'goal' && !missions[2]) { missions[2] = true; renderMissions(); }
        timer = setTimeout(() => { if (!alive) return; testing = null; render(); hintP.textContent = msg; }, rm() ? 0 : 600);
        hintP.textContent = msg;
        return;
      }
      timer = setTimeout(stepT, rm() ? 0 : 180);
    };
    setHint(false);
    drawAgent();
    timer = setTimeout(stepT, rm() ? 0 : 180);
  }

  // ---------- events
  const onPlay = () => { testing = null; clearTimeout(timer); setRunning(!running); };
  const onTest = () => testRun();
  const onReset = () => { Q = new Float64Array(C * Rw * 4); episodes = 0; history = []; pos = START.slice(); steps = 0; lastOutcome = ''; setRunning(false); };
  const onSpeed = () => { speed = Number(spS.value); spV.textContent = SPEEDS[speed].label; };
  const onEps = () => { eps = Number(epS.value); epV.textContent = eps === 0 ? 'none' : `${Math.round(eps * 100)} per cent of moves`; };
  const onTool = t => () => { tool = t; tW.classList.toggle('on', t === 'W'); tT.classList.toggle('on', t === 'T'); };
  const onW = onTool('W'), onT = onTool('T');
  const onNums = () => { showNums = numsC.checked; render(); };
  const onTap = e => {
    const g = e.target.closest && e.target.closest('[data-c]');
    if (!g) return;
    const [x, y] = g.getAttribute('data-c').split(',').map(Number);
    if ((x === START[0] && y === START[1]) || grid[y][x] === 'C') return;
    const onRoute = missions[0] && greedyPath().path.some(([px, py]) => px === x && py === y);
    const prev = grid[y][x];
    grid[y][x] = prev === tool ? '.' : tool;
    if (!reachable()) {
      grid[y][x] = prev;
      render();
      hintP.textContent = 'That would wall the cheese off completely, so it was not placed. Leave the mouse at least one way through.';
      return;
    }
    if (onRoute && grid[y][x] === 'W') blocked = true;
    if (pos[0] === x && pos[1] === y) { pos = START.slice(); steps = 0; }
    render();
  };
  playBtn.addEventListener('click', onPlay);
  testBtn.addEventListener('click', onTest);
  resetBtn.addEventListener('click', onReset);
  spS.addEventListener('input', onSpeed);
  epS.addEventListener('input', onEps);
  tW.addEventListener('click', onW); tT.addEventListener('click', onT);
  numsC.addEventListener('change', onNums);
  svg.addEventListener('click', onTap);

  onSpeed(); onEps(); renderMissions(); render();

  return () => {
    alive = false; running = false;
    if (raf) cancelAnimationFrame(raf); raf = 0;
    clearTimeout(timer);
    playBtn.removeEventListener('click', onPlay);
    testBtn.removeEventListener('click', onTest);
    resetBtn.removeEventListener('click', onReset);
    spS.removeEventListener('input', onSpeed);
    epS.removeEventListener('input', onEps);
    tW.removeEventListener('click', onW); tT.removeEventListener('click', onT);
    numsC.removeEventListener('change', onNums);
    svg.removeEventListener('click', onTap);
    box.remove();
  };
}
