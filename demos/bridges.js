// The bridges of Königsberg: try to cross every bridge exactly once, count odd lands, then fix the city.
export const meta = { id: 'bridges', title: 'The seven bridges of Königsberg' };

const CSS = `
.kb [hidden]{display:none!important}
.kb .kb-tabs{display:flex;flex-wrap:wrap;gap:.4rem}
.kb .kb-tab[aria-pressed=true]{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}
.kb .kb-svg{width:100%;height:auto;display:block;touch-action:manipulation;user-select:none;-webkit-user-select:none;background:var(--surface-2);border-radius:var(--radius)}
.kb .kb-step{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
.kb .kb-step p{margin:0 0 .4rem}.kb .kb-step p:last-child{margin:0}
.kb .kb-stat{display:flex;flex-wrap:wrap;gap:.4rem;font-size:.85rem}
.kb .kb-odd{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .85rem;font-size:.9rem;border-left:4px solid var(--accent)}
.kb .kb-odd.bad{border-left-color:var(--bad)}
.kb .kb-odd.good{border-left-color:var(--good)}
.kb .kb-win{background:var(--accent-soft);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
.kb .kb-goal{border:1px dashed var(--border);border-radius:var(--radius);padding:.6rem .8rem;font-size:.88rem}
.kb .kb-goal ul{margin:.3rem 0 0;padding-left:1.1rem}
.kb .kb-goal li.ok{color:var(--good)}
`;

const SVGNS = 'http://www.w3.org/2000/svg';
const W = 360, H = 270;

// Each graph: nodes with positions and labels, edges as pairs of node indices (repeats allowed).
const GRAPHS = {
  konigsberg: {
    name: 'Königsberg',
    river: true,
    nodes: [
      { x: 180, y: 32, label: 'North bank' },
      { x: 180, y: 240, label: 'South bank' },
      { x: 120, y: 136, label: 'Kneiphof' },
      { x: 284, y: 136, label: 'Lomse' }
    ],
    edges: [[0, 2], [0, 2], [1, 2], [1, 2], [0, 3], [1, 3], [2, 3]],
    intro: 'Königsberg in 1736: two river banks, two islands and seven bridges. Tap a piece of land to start, then tap bridges (or the land across them) to walk. Can you cross every bridge exactly once?'
  },
  envelope: {
    name: 'Envelope',
    nodes: [
      { x: 95, y: 230, label: 'A' }, { x: 265, y: 230, label: 'B' },
      { x: 265, y: 120, label: 'C' }, { x: 95, y: 120, label: 'D' },
      { x: 180, y: 34, label: 'E' }
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3], [3, 4], [2, 4]],
    intro: 'The old "draw this house without lifting your pen" puzzle. Eight lines, five corners. Try starting from different corners: some starts work, some never do.'
  },
  loop: {
    name: 'Ring of islands',
    nodes: [
      { x: 180, y: 34, label: 'P' }, { x: 300, y: 110, label: 'Q' },
      { x: 255, y: 235, label: 'R' }, { x: 105, y: 235, label: 'S' },
      { x: 60, y: 110, label: 'T' }
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0], [0, 2], [0, 3]],
    intro: 'Five islands in a ring plus two long bridges. Before you walk it, look at how many bridges touch each island and predict: can you do it, and where must you start?'
  }
};

function h(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function s(tag, attrs) { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }

export function degrees(nodeCount, edges) {
  const d = new Array(nodeCount).fill(0);
  for (const [a, b] of edges) { d[a]++; d[b]++; }
  return d;
}
export function oddNodes(nodeCount, edges) {
  return degrees(nodeCount, edges).map((v, i) => [v, i]).filter(([v]) => v % 2 === 1).map(([, i]) => i);
}

export function mount(root, ctx = {}) {
  const style = h('style'); style.textContent = CSS;
  const box = h('div', 'kb stack'); box.append(style); root.append(box);

  let alive = true, raf = 0, guard = 0, animating = false, doneCalled = false;
  let key = 'konigsberg';
  let edges = [], extra = null;      // extra = index of the added bridge (fix mode)
  let fixMode = false, addPick = null; // when adding a bridge: first land chosen
  let path = [], used = [], current = -1, showDeg = false;
  const goals = { stuck: false, count: false, fixed: false };

  // Tabs
  const tabs = h('div', 'kb-tabs');
  const tabBtns = {};
  for (const k of Object.keys(GRAPHS)) {
    const b = h('button', 'btn kb-tab', GRAPHS[k].name); b.type = 'button';
    b.addEventListener('click', () => { if (!animating) load(k); });
    tabBtns[k] = b; tabs.append(b);
  }
  const step = h('div', 'kb-step');
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'kb-svg', role: 'img', 'aria-label': 'Map of lands and bridges' });
  const stat = h('div', 'kb-stat');
  const ctrls = h('div', 'row');
  const resetBtn = h('button', 'btn', 'Restart walk'); resetBtn.type = 'button';
  const undoBtn = h('button', 'btn', 'Undo step'); undoBtn.type = 'button';
  const degBtn = h('button', 'btn', 'Count bridges per land'); degBtn.type = 'button';
  ctrls.append(resetBtn, undoBtn, degBtn);
  const odd = h('div', 'kb-odd');
  const fixRow = h('div', 'row');
  const fixBtn = h('button', 'btn primary', 'Challenge: fix Königsberg with one new bridge'); fixBtn.type = 'button';
  fixRow.append(fixBtn);
  const win = h('div', 'kb-win'); win.hidden = true;
  const goal = h('div', 'kb-goal');
  box.append(tabs, step, svg, stat, ctrls, odd, fixRow, win, goal);

  resetBtn.addEventListener('click', () => { if (!animating) { clearWalk(); render(); } });
  undoBtn.addEventListener('click', () => {
    if (animating || !path.length) return;
    if (used.length) { used.pop(); path.pop(); current = path[path.length - 1]; }
    else { path = []; current = -1; }
    win.hidden = true; render();
  });
  degBtn.addEventListener('click', () => { showDeg = !showDeg; if (showDeg) goals.count = true; render(); });
  fixBtn.addEventListener('click', () => {
    if (animating) return;
    if (key !== 'konigsberg') load('konigsberg');
    if (extra != null) { edges.splice(extra, 1); extra = null; }
    fixMode = true; addPick = null; clearWalk(); render();
  });

  function load(k) {
    key = k; edges = GRAPHS[k].edges.map(e => e.slice()); extra = null; fixMode = false; addPick = null;
    clearWalk(); render();
  }
  function clearWalk() { path = []; used = []; current = -1; win.hidden = true; }

  function edgeGeom(i) {
    const G = GRAPHS[key], [a, b] = edges[i], A = G.nodes[a], B = G.nodes[b];
    // spread parallel edges between the same pair
    const same = edges.map((e, j) => [e, j]).filter(([e]) => (e[0] === a && e[1] === b) || (e[0] === b && e[1] === a)).map(([, j]) => j);
    const n = same.length, idx = same.indexOf(i);
    const off = (idx - (n - 1) / 2) * 46;
    const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
    const dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy) || 1;
    const sign = a < b ? 1 : -1; // keep orientation consistent for reversed pairs
    const cx = mx + (-dy / len) * off * sign, cy = my + (dx / len) * off * sign;
    return { d: `M${A.x},${A.y} Q${cx},${cy} ${B.x},${B.y}`, a, b };
  }

  function render() {
    const G = GRAPHS[key];
    for (const k in tabBtns) tabBtns[k].setAttribute('aria-pressed', String(k === key));
    svg.textContent = '';
    if (G.river) {
      // river band with a fork around the islands
      svg.append(s('rect', { x: 0, y: 70, width: W, height: 132, style: 'fill:var(--accent-soft)' }));
      svg.append(s('rect', { x: 0, y: 0, width: W, height: 70, style: 'fill:var(--surface);opacity:.6' }));
      svg.append(s('rect', { x: 0, y: 202, width: W, height: 68, style: 'fill:var(--surface);opacity:.6' }));
      svg.append(s('ellipse', { cx: 120, cy: 136, rx: 46, ry: 26, style: 'fill:var(--surface);opacity:.85' }));
      svg.append(s('ellipse', { cx: 284, cy: 136, rx: 46, ry: 34, style: 'fill:var(--surface);opacity:.85' }));
    }
    const deg = degrees(G.nodes.length, edges);
    // edges
    edges.forEach((_, i) => {
      const g = edgeGeom(i);
      const isUsed = used.includes(i);
      const touches = current >= 0 && (g.a === current || g.b === current) && !isUsed;
      const isExtra = i === extra;
      const col = isUsed ? 'var(--good)' : touches ? 'var(--accent)' : 'var(--muted)';
      const vis = s('path', { d: g.d, fill: 'none', style: `stroke:${col};stroke-width:${isUsed ? 7 : 5};stroke-linecap:round;${isExtra ? 'stroke-dasharray:10 6;' : ''}opacity:${isUsed || touches || current < 0 ? 1 : .55}` });
      const hit = s('path', { d: g.d, fill: 'none', style: 'stroke:transparent;stroke-width:26;cursor:pointer;pointer-events:stroke', 'data-edge': i });
      hit.addEventListener('pointerdown', ev => { ev.preventDefault(); tapEdge(i); });
      svg.append(vis, hit);
    });
    // nodes
    G.nodes.forEach((N, i) => {
      const isOdd = deg[i] % 2 === 1;
      const isCur = i === current, isPick = i === addPick;
      const g = s('g', { style: 'cursor:pointer' });
      const ring = showDeg ? (isOdd ? 'var(--bad)' : 'var(--good)') : 'var(--accent)';
      g.append(s('circle', { cx: N.x, cy: N.y, r: 17, style: `fill:${isCur ? 'var(--accent)' : isPick ? 'var(--warn)' : 'var(--surface)'};stroke:${ring};stroke-width:${showDeg || isCur ? 4 : 2.5}` }));
      const t = s('text', { x: N.x, y: N.y + 5, 'text-anchor': 'middle', style: `font:700 14px system-ui,sans-serif;fill:${isCur || isPick ? '#fff' : 'var(--text)'};pointer-events:none` });
      t.textContent = showDeg ? String(deg[i]) : (N.label.length <= 2 ? N.label : N.label[0]);
      g.append(t);
      if (N.label.length > 2) {
        const below = N.y < H / 2 && N.y > 60 ? -24 : N.y < 60 ? 33 : -24;
        const lt = s('text', { x: N.x, y: N.y + below, 'text-anchor': 'middle', style: 'font:600 11px system-ui,sans-serif;fill:var(--text);pointer-events:none' });
        lt.textContent = N.label; g.append(lt);
      }
      g.addEventListener('pointerdown', ev => { ev.preventDefault(); tapNode(i); });
      svg.append(g);
    });
    if (raf === 0 && walker) svg.append(walker);

    // texts
    const total = edges.length;
    step.textContent = '';
    if (fixMode && extra == null) {
      step.append(h('p', '', addPick == null
        ? 'Fix mode: tap two pieces of land to build one new bridge between them. Which pair would make a full walk possible?'
        : `New bridge starts at ${G.nodes[addPick].label}. Now tap the land at the other end.`));
    } else if (current < 0) {
      step.append(h('p', '', fixMode ? 'Your new bridge is the dashed one. Now prove it: tap a land to start and cross all eight bridges exactly once.' : G.intro));
    } else {
      const left = unusedFrom(current).length;
      if (used.length === total) step.append(h('p', '', `You crossed all ${total} bridges, each exactly once.`));
      else if (left === 0) {
        step.append(h('p', '', `Stuck on ${G.nodes[current].label}: every bridge from here is used, with ${total - used.length} bridge${total - used.length === 1 ? '' : 's'} left uncrossed.`));
        goals.stuck = true;
      } else step.append(h('p', '', `You are on ${G.nodes[current].label}. ${left} unused bridge${left === 1 ? '' : 's'} lead${left === 1 ? 's' : ''} away. Bridges you have crossed turn green.`));
    }
    stat.textContent = '';
    stat.append(h('span', 'chip', `Crossed ${used.length} of ${total}`));
    if (path.length) stat.append(h('span', 'chip', 'Route: ' + path.map(i => G.nodes[i].label.length <= 2 ? G.nodes[i].label : G.nodes[i].label.split(' ')[0]).join(' → ')));

    // odd-degree analysis
    const odds = deg.map((v, i) => [v, i]).filter(([v]) => v % 2);
    odd.className = 'kb-odd ' + (odds.length > 2 ? 'bad' : 'good');
    odd.textContent = '';
    if (!showDeg) {
      odd.className = 'kb-odd';
      odd.append(h('p', '', 'Euler\'s trick: forget the exact route and just count how many bridges touch each piece of land. Tap "Count bridges per land".'));
    } else {
      const names = odds.map(([, i]) => G.nodes[i].label).join(', ');
      const p1 = h('p', '', `Lands with an odd number of bridges: ${odds.length}${odds.length ? ' (' + names + ')' : ''}.`);
      let p2;
      if (odds.length === 0) p2 = 'Zero odd lands: a walk over every bridge exactly once is possible from anywhere, and it ends where it began.';
      else if (odds.length === 2) p2 = `Two odd lands: a walk is possible, but it must start at one odd land and finish at the other. Every time you pass through a land you use one bridge in and one bridge out, so only the start and the end can have a leftover bridge.`;
      else p2 = `${odds.length} odd lands: impossible. Each time you pass through a land you use bridges in pairs, one in and one out. Only the start and the finish can be odd, so a walk can have at most two odd lands. No clever route can fix that.`;
      odd.append(p1, h('p', '', p2));
    }
    fixBtn.hidden = fixMode && extra == null;
    if (fixMode && extra != null) fixBtn.textContent = 'Try a different new bridge';
    else fixBtn.textContent = 'Challenge: fix Königsberg with one new bridge';

    goal.textContent = '';
    goal.append(h('strong', '', 'Goals'));
    const ul = h('ul');
    const items = [[goals.stuck, 'Get stuck trying to walk a map'], [goals.count, 'Count the bridges touching each land'], [goals.fixed, 'Add one bridge to Königsberg and walk all eight']];
    for (const [ok, txt] of items) { const li = h('li', ok ? 'ok' : '', (ok ? 'Done: ' : '') + txt); ul.append(li); }
    goal.append(ul);
  }

  function unusedFrom(n) {
    const out = [];
    edges.forEach((e, i) => { if (!used.includes(i) && (e[0] === n || e[1] === n)) out.push(i); });
    return out;
  }

  function tapNode(i) {
    if (animating) return;
    if (fixMode && extra == null) {
      if (addPick == null) { addPick = i; render(); return; }
      if (addPick === i) { addPick = null; render(); return; }
      edges.push([Math.min(addPick, i), Math.max(addPick, i)]); extra = edges.length - 1; addPick = null;
      showDeg = true; goals.count = true; clearWalk(); render(); return;
    }
    if (current < 0) { current = i; path = [i]; render(); return; }
    // cross the first unused bridge to that land, if any
    const e = unusedFrom(current).find(j => edges[j][0] === i || edges[j][1] === i);
    if (e != null) cross(e);
  }
  function tapEdge(i) {
    if (animating) return;
    if (fixMode && extra == null) return;
    if (used.includes(i)) return;
    const [a, b] = edges[i];
    if (current < 0) { current = a; path = [a]; }
    if (a !== current && b !== current) return;
    cross(i);
  }

  let walker = null;
  function cross(i) {
    const [a, b] = edges[i];
    const to = a === current ? b : a;
    const g = edgeGeom(i);
    const p = s('path', { d: g.d });
    svg.append(p);
    const L = p.getTotalLength ? p.getTotalLength() : 0;
    const reverse = current !== g.a;
    walker = s('circle', { r: 8, style: 'fill:var(--warn);stroke:var(--surface);stroke-width:2;pointer-events:none' });
    svg.append(walker);
    animating = true;
    const t0 = performance.now(), dur = 380;
    let finished = false;
    const finish = () => {
      if (finished || !alive) return;
      finished = true;
      if (raf) cancelAnimationFrame(raf);
      if (guard) clearTimeout(guard);
      raf = 0; guard = 0; animating = false; walker = null; p.remove();
      used.push(i); path.push(to); current = to;
      finishCheck(); render();
    };
    const tick = now => {
      if (!alive || finished) return;
      const k = Math.min(1, (now - t0) / dur);
      if (L) {
        const pt = p.getPointAtLength((reverse ? 1 - k : k) * L);
        walker.setAttribute('cx', pt.x); walker.setAttribute('cy', pt.y);
      }
      if (k < 1) raf = requestAnimationFrame(tick);
      else finish();
    };
    raf = requestAnimationFrame(tick);
    // rAF pauses in hidden tabs; make sure the step still completes
    guard = setTimeout(finish, dur + 120);
  }

  function finishCheck() {
    if (used.length !== edges.length) return;
    win.hidden = false; win.textContent = '';
    if (fixMode && extra != null) {
      goals.fixed = true;
      win.append(h('strong', '', 'City fixed. '), document.createTextNode('One new bridge between two odd lands made both of them even, leaving exactly two odd lands, so a walk exists. Euler showed in 1736 that this odd-and-even count is all that matters, and in doing so started graph theory.'));
      if (!doneCalled) { doneCalled = true; ctx.done && ctx.done(); }
    } else {
      win.append(h('strong', '', 'You did it. '), document.createTextNode('Check the start and the finish: if the map had two odd lands, those were your two ends. Now try Königsberg again, or take on the fix challenge.'));
    }
  }

  load('konigsberg');

  return () => { alive = false; if (raf) cancelAnimationFrame(raf); if (guard) clearTimeout(guard); raf = 0; guard = 0; box.remove(); };
}
