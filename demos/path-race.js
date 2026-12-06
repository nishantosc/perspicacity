// Path-planning lab: draw walls on a grid, then race breadth-first search, greedy best-first and A*.
// Shows how many squares each search had to explore and whether it found the shortest route.
export const meta = { id: 'path-race', title: 'Race the path planners' };

const COLS = 21, ROWS = 15;
const WALL_BUDGET = 40, LONG_TARGET = 50;
const ALGOS = {
  bfs: { name: 'Breadth-first', short: 'BFS' },
  greedy: { name: 'Greedy best-first', short: 'Greedy' },
  astar: { name: 'A*', short: 'A*' }
};
const STARTER = [
  '.....................',
  '.....................',
  '.........#...........',
  '.........#...........',
  '.........#...........',
  '.........#...........',
  '.........#...........',
  '.........#...........',
  '.........#...........',
  '.........#...........',
  '.........#...........',
  '.........#...........',
  '.....................',
  '.....................',
  '.....................'
];

const CSS = `
.pr [hidden]{display:none!important}
.pr .pr-step{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
.pr .pr-step p{margin:0 0 .4rem}.pr .pr-step p:last-child{margin:0}
.pr .pr-tabs,.pr .pr-tools{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.pr .pr-tab[aria-pressed=true],.pr .pr-tool[aria-pressed=true]{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}
.pr svg{width:100%;height:auto;display:block;touch-action:none;user-select:none;-webkit-user-select:none;border-radius:var(--radius);background:var(--surface-2)}
.pr .pr-table{width:100%;border-collapse:collapse;font-size:.86rem}
.pr .pr-table th,.pr .pr-table td{text-align:left;padding:.3rem .4rem;border-bottom:1px solid var(--border)}
.pr .pr-table td.num{font-variant-numeric:tabular-nums}
.pr .pr-goal{border:1px dashed var(--border);border-radius:var(--radius);padding:.6rem .8rem;font-size:.88rem}
.pr .pr-goal ul{margin:.3rem 0 0;padding-left:1.1rem}
.pr .pr-goal li.ok{color:var(--good)}
.pr .pr-win{background:var(--accent-soft);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
.pr .pr-legend{display:flex;flex-wrap:wrap;gap:.3rem .9rem;font-size:.78rem;color:var(--muted)}
.pr .pr-legend i{display:inline-block;width:.8rem;height:.8rem;border-radius:3px;vertical-align:-1px;margin-right:.25rem}
`;
const SVGNS = 'http://www.w3.org/2000/svg';
function h(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function s(tag, attrs) { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }
const idx = (x, y) => y * COLS + x;

// Binary heap keyed on [f, h, order] for stable, deterministic tie-breaking.
class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  less(i, j) { const A = this.a[i].k, B = this.a[j].k; for (let n = 0; n < A.length; n++) if (A[n] !== B[n]) return A[n] < B[n]; return false; }
  push(v, k) { const a = this.a; a.push({ v, k }); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (!this.less(i, p)) break; [a[i], a[p]] = [a[p], a[i]]; i = p; } }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && this.less(l, m)) m = l; if (r < a.length && this.less(r, m)) m = r; if (m === i) break; [a[i], a[m]] = [a[m], a[i]]; i = m; } }
    return top.v;
  }
}

// Runs one search on a wall grid. Returns the order squares were explored and the path found (or null).
export function search(walls, start, goal, algo) {
  const N = COLS * ROWS, prev = new Int32Array(N).fill(-1), g = new Float64Array(N).fill(Infinity), closed = new Uint8Array(N);
  const [gx, gy] = goal, hf = i => Math.abs((i % COLS) - gx) + Math.abs(((i / COLS) | 0) - gy);
  const s0 = idx(...start), g0 = idx(...goal), order = [];
  g[s0] = 0; let counter = 0;
  const frontier = algo === 'bfs' ? { q: [s0], head: 0, get size() { return this.q.length - this.head; }, push(v) { this.q.push(v); }, pop() { return this.q[this.head++]; } } : new Heap();
  if (algo !== 'bfs') frontier.push(s0, [algo === 'astar' ? hf(s0) : hf(s0), hf(s0), counter++]);
  const seen = new Uint8Array(N); seen[s0] = 1;
  while (frontier.size) {
    const cur = frontier.pop();
    if (closed[cur]) continue;
    closed[cur] = 1; order.push(cur);
    if (cur === g0) break;
    const x = cur % COLS, y = (cur / COLS) | 0;
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
      const n = idx(nx, ny); if (walls[n] || closed[n]) continue;
      if (algo === 'bfs') { if (seen[n]) continue; seen[n] = 1; prev[n] = cur; g[n] = g[cur] + 1; frontier.push(n); continue; }
      const ng = g[cur] + 1;
      if (algo === 'greedy') { if (seen[n]) continue; seen[n] = 1; prev[n] = cur; g[n] = ng; frontier.push(n, [hf(n), 0, counter++]); continue; }
      if (ng < g[n]) { g[n] = ng; prev[n] = cur; frontier.push(n, [ng + hf(n), hf(n), counter++]); }
    }
  }
  if (!closed[g0]) return { order, path: null };
  const path = []; for (let c = g0; c !== -1; c = prev[c]) path.push(c);
  return { order, path: path.reverse() };
}

export function mount(root, ctx = {}) {
  const style = h('style'); style.textContent = CSS;
  const box = h('div', 'pr stack'); box.append(style); root.append(box);
  let alive = true, timer = 0, doneCalled = false;
  let walls = new Uint8Array(COLS * ROWS), start = [2, 7], goal = [18, 7];
  let tool = 'wall', algo = 'astar', mode = 'race';
  const results = {};
  const goals = { race: false, trap: false, long: false };
  let bestLong = 0;

  function loadStarter() { walls = new Uint8Array(COLS * ROWS); STARTER.forEach((r, y) => [...r].forEach((c, x) => { if (c === '#') walls[idx(x, y)] = 1; })); start = [2, 7]; goal = [18, 7]; }
  loadStarter();

  const tabs = h('div', 'pr-tabs');
  const modeDefs = [['race', '1. Race'], ['trap', '2. Trap the greedy'], ['long', '3. Longest detour']];
  const modeBtns = {};
  for (const [k, label] of modeDefs) { const b = h('button', 'btn pr-tab', label); b.type = 'button'; b.addEventListener('click', () => setMode(k)); modeBtns[k] = b; tabs.append(b); }
  const step = h('div', 'pr-step');
  const tools = h('div', 'pr-tools');
  const toolBtns = {};
  for (const [k, label] of [['wall', 'Draw walls'], ['erase', 'Erase'], ['start', 'Move robot'], ['goal', 'Move goal']]) {
    const b = h('button', 'btn pr-tool', label); b.type = 'button'; b.addEventListener('click', () => { tool = k; paintTools(); }); toolBtns[k] = b; tools.append(b);
  }
  const svg = s('svg', { viewBox: `0 0 ${COLS * 20} ${ROWS * 20}`, role: 'img', 'aria-label': 'Grid map: tap or drag to draw walls' });
  const legend = h('div', 'pr-legend');
  for (const [v, t] of [['--text', 'wall'], ['--accent-soft', 'explored'], ['--accent', 'path'], ['--good', 'robot'], ['--warn', 'goal']]) { const sp = h('span'); const i = h('i'); i.style.background = `var(${v})`; sp.append(i, t); legend.append(sp); }
  const runRow = h('div', 'row');
  const table = h('table', 'pr-table');
  const status = h('div', 'pr-step'); status.hidden = true;
  const goalBox = h('div', 'pr-goal');
  const win = h('div', 'pr-win'); win.hidden = true;
  box.append(tabs, step, tools, svg, legend, runRow, status, table, goalBox, win);

  // Build grid cells once.
  const cells = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const r = s('rect', { x: x * 20 + 1, y: y * 20 + 1, width: 18, height: 18, rx: 3 });
    svg.append(r); cells.push(r);
  }
  const pathLine = s('polyline', { fill: 'none', 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', style: 'stroke:var(--accent)' });
  const robot = s('circle', { r: 7, style: 'fill:var(--good)' });
  const flag = s('rect', { width: 14, height: 14, rx: 2, style: 'fill:var(--warn)' });
  svg.append(pathLine, robot, flag);
  let shown = { order: [], upto: 0, path: null };

  const wallCount = () => walls.reduce((a, b) => a + b, 0);
  function paintGrid() {
    const explored = new Uint8Array(COLS * ROWS);
    for (let i = 0; i < shown.upto && i < shown.order.length; i++) explored[shown.order[i]] = 1;
    for (let i = 0; i < cells.length; i++) {
      cells[i].setAttribute('style', walls[i] ? 'fill:var(--text)' : explored[i] ? 'fill:var(--accent-soft);stroke:var(--accent);stroke-opacity:.35' : 'fill:var(--surface);stroke:var(--border);stroke-opacity:.6');
    }
    robot.setAttribute('cx', start[0] * 20 + 10); robot.setAttribute('cy', start[1] * 20 + 10);
    flag.setAttribute('x', goal[0] * 20 + 3); flag.setAttribute('y', goal[1] * 20 + 3);
    const p = shown.path && shown.upto >= shown.order.length ? shown.path : null;
    pathLine.setAttribute('points', p ? p.map(i => `${(i % COLS) * 20 + 10},${((i / COLS) | 0) * 20 + 10}`).join(' ') : '');
  }
  function paintTools() { for (const k in toolBtns) toolBtns[k].setAttribute('aria-pressed', String(k === tool)); }

  function clearResults() { for (const k in results) delete results[k]; shown = { order: [], upto: 0, path: null }; renderTable(); status.hidden = true; }

  // Pointer drawing.
  let drawing = false, drawVal = 1;
  function cellFromEvent(e) {
    const r = svg.getBoundingClientRect();
    const x = Math.floor((e.clientX - r.left) / r.width * COLS), y = Math.floor((e.clientY - r.top) / r.height * ROWS);
    return (x < 0 || y < 0 || x >= COLS || y >= ROWS) ? null : [x, y];
  }
  const isEnd = (x, y) => (x === start[0] && y === start[1]) || (x === goal[0] && y === goal[1]);
  function applyAt(c) {
    if (!c) return;
    const [x, y] = c, i = idx(x, y);
    if (tool === 'start' || tool === 'goal') {
      if (walls[i] || isEnd(x, y)) return;
      if (tool === 'start') start = [x, y]; else goal = [x, y];
    } else {
      if (isEnd(x, y)) return;
      const v = tool === 'wall' ? drawVal : 0;
      if (v && mode === 'long' && !walls[i] && wallCount() >= WALL_BUDGET) { say(`Wall budget used up (${WALL_BUDGET}). Erase some walls to move them.`); return; }
      if (walls[i] === v) return;
      walls[i] = v;
    }
    stopAnim(); clearResults(); paintGrid(); updateStep();
  }
  function onDown(e) { e.preventDefault(); const c = cellFromEvent(e); if (!c) return; drawing = true; try { svg.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } drawVal = tool === 'wall' ? (walls[idx(...c)] ? 0 : 1) : 0; applyAt(c); }
  function onMove(e) { if (!drawing) return; if (tool === 'start' || tool === 'goal' || tool === 'wall' || tool === 'erase') applyAt(cellFromEvent(e)); }
  function onUp() { drawing = false; }
  svg.addEventListener('pointerdown', onDown); svg.addEventListener('pointermove', onMove);
  svg.addEventListener('pointerup', onUp); svg.addEventListener('pointercancel', onUp);

  function say(t) { status.hidden = false; status.textContent = t; }
  function stopAnim() { if (timer) clearTimeout(timer); timer = 0; }
  const reduce = () => document.documentElement.classList.contains('reduce-motion');
  function animate(res, done) {
    stopAnim(); shown = { order: res.order, upto: 0, path: res.path };
    if (reduce()) { shown.upto = res.order.length; paintGrid(); done(); return; }
    const per = Math.max(2, Math.ceil(res.order.length / 60));
    const tickA = () => {
      if (!alive) return;
      shown.upto += per; paintGrid();
      if (shown.upto < res.order.length) timer = setTimeout(tickA, 25); else { timer = 0; done(); }
    };
    tickA();
  }
  function run(list) {
    stopAnim();
    const queue = list.slice();
    const next = () => {
      if (!alive) return;
      if (!queue.length) { afterRun(); return; }
      const a = queue.shift();
      const r = search(walls, start, goal, a);
      results[a] = { explored: r.order.length, len: r.path ? r.path.length - 1 : null };
      renderTable();
      animate(r, () => { timer = setTimeout(next, queue.length ? 500 : 0); });
    };
    next();
  }
  function renderTable() {
    table.textContent = '';
    const keys = Object.keys(results); if (!keys.length) return;
    const tr = h('tr'); ['Planner', 'Squares explored', 'Path length'].forEach(t => tr.append(h('th', '', t))); table.append(tr);
    for (const k of keys) { const r = results[k], row = h('tr'); row.append(h('td', '', ALGOS[k].name), h('td', 'num', String(r.explored)), h('td', 'num', r.len == null ? 'no path' : r.len + ' steps')); table.append(row); }
  }
  function afterRun() {
    const R = results;
    if (mode === 'race' && R.bfs && R.astar) {
      if (R.astar.len == null) { say('No route exists: the goal is walled off. Open a gap and race again.'); return; }
      goals.race = true;
      const ratio = R.bfs.explored / Math.max(1, R.astar.explored);
      say(`Both found a ${R.astar.len}-step route, but breadth-first explored ${R.bfs.explored} squares and A* only ${R.astar.explored} (${ratio.toFixed(1)} times fewer). A* ranks each square by steps taken so far plus a guess of steps still to go (the grid distance, ignoring walls), so it heads for the goal instead of spreading out in every direction.`);
    } else if (mode === 'trap' && R.greedy && R.astar) {
      if (R.astar.len == null) { say('No route exists. Leave a way through.'); return; }
      if (R.greedy.len > R.astar.len) { goals.trap = true; say(`Trapped! Greedy best-first only looks at the distance still to go, so it charged in and took a ${R.greedy.len}-step route. A* also counts the steps already taken, and found the true shortest route of ${R.astar.len} steps. That is why A* uses g + h, not just h.`); }
      else say(`Greedy and A* both took ${R.astar.len} steps (greedy explored ${R.greedy.explored} squares, A* ${R.astar.explored}). Try a tall wall just in front of the robot with a gap at one end, then block the other way round with a long side wall, so the way that looks closer to the goal is really a detour. Or tap Show an example.`);
    } else if (mode === 'long' && R.astar) {
      if (R.astar.len == null) { say('The goal must stay reachable: a robot with no route scores nothing. Open a gap.'); return; }
      bestLong = Math.max(bestLong, R.astar.len);
      if (R.astar.len >= LONG_TARGET) { goals.long = true; say(`Detour of ${R.astar.len} steps with ${wallCount()} walls. You beat the target of ${LONG_TARGET}. Long corridors that zig-zag waste the most steps per wall.`); }
      else say(`Shortest route is ${R.astar.len} steps (best so far ${bestLong}). Target: ${LONG_TARGET} or more, using at most ${WALL_BUDGET} walls. Hint: a wall only matters if the route has to go around it.`);
    }
    renderGoals();
  }
  function renderGoals() {
    goalBox.textContent = ''; goalBox.append(h('strong', '', 'Goals'));
    const ul = h('ul');
    [[goals.race, 'Race: run breadth-first and A* on the same map'], [goals.trap, 'Trap: build a map where greedy best-first finds a longer route than A*'], [goals.long, `Detour: with at most ${WALL_BUDGET} walls, make the robot's shortest route ${LONG_TARGET}+ steps`]]
      .forEach(([ok, t]) => ul.append(h('li', ok ? 'ok' : '', (ok ? 'Done: ' : '') + t)));
    goalBox.append(ul);
    if (goals.race && goals.trap && goals.long && !doneCalled) {
      doneCalled = true; win.hidden = false;
      win.textContent = 'All three planners understood. Breadth-first is thorough but blind, greedy is fast but can be fooled, and A* gets the best of both: it is guaranteed to find a shortest route as long as its guess never overestimates the distance left. Robots, sat-navs and game characters plan this way every day.';
      try { ctx.done && ctx.done(); } catch (e) { /* ignore */ }
    }
  }
  function updateStep() {
    step.textContent = ''; runRow.textContent = '';
    const add = (label, list, primary) => { const b = h('button', primary ? 'btn primary' : 'btn', label); b.type = 'button'; b.addEventListener('click', () => run(list)); runRow.append(b); };
    if (mode === 'race') {
      step.append(h('p', '', 'The green robot must reach the orange goal. Each planner explores squares (shaded) until it reaches the goal, then the route is drawn. Race them on the same map, then draw your own walls and race again.'));
      add('Race BFS vs A*', ['bfs', 'astar'], true); add('Run all three', ['bfs', 'greedy', 'astar']);
    } else if (mode === 'trap') {
      step.append(h('p', '', 'Greedy best-first always steps toward whichever square looks closest to the goal. It is often fast, but it can be fooled. Draw walls that lure it into a long route, then race it against A*.'));
      add('Race greedy vs A*', ['greedy', 'astar'], true);
      const ex = h('button', 'btn', 'Show an example'); ex.type = 'button';
      ex.addEventListener('click', () => { stopAnim(); walls = new Uint8Array(COLS * ROWS); for (let y = 1; y <= 9; y++) walls[idx(6, y)] = 1; for (let x = 1; x <= 6; x++) walls[idx(x, 9)] = 1; start = [2, 7]; goal = [18, 7]; clearResults(); paintGrid(); updateStep(); });
      runRow.append(ex);
    } else {
      step.append(h('p', '', `Now think like a level designer. You have ${WALL_BUDGET} walls (${WALL_BUDGET - wallCount()} left). Make the robot's shortest route as long as possible, but never block it completely. A* measures the result.`));
      add('Measure with A*', ['astar'], true);
    }
    const reset = h('button', 'btn', mode === 'race' ? 'Starter map' : 'Clear walls'); reset.type = 'button';
    reset.addEventListener('click', () => { stopAnim(); if (mode === 'race') loadStarter(); else { walls = new Uint8Array(COLS * ROWS); } clearResults(); paintGrid(); updateStep(); });
    runRow.append(reset);
  }
  function setMode(k) {
    mode = k; for (const key in modeBtns) modeBtns[key].setAttribute('aria-pressed', String(key === k));
    stopAnim(); clearResults();
    if (k === 'long') { walls = new Uint8Array(COLS * ROWS); start = [1, 7]; goal = [19, 7]; }
    else if (k === 'trap') { walls = new Uint8Array(COLS * ROWS); start = [2, 7]; goal = [18, 7]; }
    else loadStarter();
    tool = 'wall'; paintTools(); paintGrid(); updateStep();
  }

  setMode('race'); renderGoals();
  return () => { alive = false; stopAnim(); svg.removeEventListener('pointerdown', onDown); svg.removeEventListener('pointermove', onMove); svg.removeEventListener('pointerup', onUp); svg.removeEventListener('pointercancel', onUp); box.remove(); };
}
