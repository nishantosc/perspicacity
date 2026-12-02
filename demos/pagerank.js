// PageRank: a tiny web of six pages. Tap to add/remove links, step power iteration, watch a random surfer.
export const meta = { id: 'pagerank', title: 'PageRank on a tiny web' };

const N = 6;
const NAMES = ['A', 'B', 'C', 'D', 'E', 'F'];
const POS = Array.from({ length: N }, (_, i) => {
  const ang = (-90 + i * 60) * Math.PI / 180;
  return [170 + 105 * Math.cos(ang), 150 + 105 * Math.sin(ang)];
});
const START_LINKS = [[0, 1], [0, 2], [1, 2], [2, 0], [3, 2], [4, 2], [4, 3], [5, 0], [5, 4], [1, 3]];
const NS = 'http://www.w3.org/2000/svg';

const CSS = `
.pr .pr-hint{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .9rem;min-height:4.6rem}
.pr .pr-hint p{margin:0}
.pr svg{width:100%;max-width:440px;display:block;margin:0 auto;touch-action:manipulation;user-select:none;-webkit-user-select:none}
.pr .pr-node{cursor:pointer}
.pr .pr-list{display:grid;grid-template-columns:1.4rem 1fr 4.2rem 4.6rem;gap:.3rem .5rem;align-items:center;font-size:.85rem}
.pr .pr-track{height:.9rem;background:var(--surface-2);border-radius:6px;overflow:hidden}
.pr .pr-fill{height:100%;background:var(--accent);border-radius:6px;transition:width .25s}
.pr .pr-on{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}
.pr label{font-size:.88rem}
.pr .pr-small{font-size:.8rem}
`;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function sv(tag, attrs) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  return e;
}

// One power-iteration step. Dangling pages (no out-links) share their rank with everyone.
export function prStep(ranks, links, d) {
  const out = new Array(N).fill(0);
  links.forEach(([i]) => out[i]++);
  let dangling = 0;
  for (let i = 0; i < N; i++) if (!out[i]) dangling += ranks[i];
  const next = new Array(N).fill((1 - d) / N + d * dangling / N);
  links.forEach(([i, j]) => { next[j] += d * ranks[i] / out[i]; });
  return next;
}

export function mount(root, ctx = {}) {
  const box = el('div', 'pr stack');
  const style = el('style'); style.textContent = CSS;
  box.append(style);

  let links = START_LINKS.map(l => l.slice());
  let ranks = new Array(N).fill(1 / N);
  let iter = 0, d = 0.85, selected = -1, changed = false, converged = false;
  let edited = false, finished = false, alive = true;
  let raf = 0, runUntil = 0, lastRunT = 0;
  const surfer = { on: false, fast: false, pos: Math.floor(Math.random() * N), from: 0, to: 0, t0: 0, jump: false, visits: new Array(N).fill(0), total: 0 };

  const hint = el('div', 'pr-hint'); const hintP = el('p'); hint.append(hintP);
  const svg = sv('svg', { viewBox: '0 0 340 300', role: 'img', 'aria-label': 'Six web pages and their links' });
  const defs = sv('defs');
  const marker = sv('marker', { id: 'pr-ar', viewBox: '0 0 10 10', refX: '9', refY: '5', markerWidth: '6', markerHeight: '6', orient: 'auto-start-reverse' });
  marker.append(sv('path', { d: 'M0 0 L10 5 L0 10 z', style: 'fill:var(--muted)' }));
  defs.append(marker);
  const gEdges = sv('g'), gNodes = sv('g'), gSurf = sv('g');
  svg.append(defs, gEdges, gNodes, gSurf);
  const dot = sv('circle', { r: '6', style: 'fill:var(--warn);stroke:var(--surface);stroke-width:2', opacity: '0' });
  gSurf.append(dot);

  const ctrl = el('div', 'row');
  const stepBtn = el('button', 'btn primary', 'Step');
  const runBtn = el('button', 'btn', 'Run to the end');
  const resetBtn = el('button', 'btn', 'Reset ranks');
  ctrl.append(stepBtn, runBtn, resetBtn);
  const iterInfo = el('div', 'muted pr-small');

  const dLab = el('label');
  const dS = el('input', 'slider'); dS.type = 'range'; dS.min = '0.5'; dS.max = '0.95'; dS.step = '0.05'; dS.value = String(d);
  dS.setAttribute('aria-label', 'Damping factor');
  const dNote = el('div', 'muted pr-small');

  const surfRow = el('div', 'row');
  const surfBtn = el('button', 'btn', 'Start random surfer');
  const fastBtn = el('button', 'btn', 'Fast-forward');
  const restoreBtn = el('button', 'btn ghost', 'Restore example');
  surfRow.append(surfBtn, fastBtn, restoreBtn);

  const list = el('div', 'pr-list');
  box.append(hint, svg, ctrl, iterInfo, dLab, dS, dNote, surfRow, list);
  root.append(box);

  const radius = i => 9 + 40 * Math.sqrt(ranks[i]);
  const hasLink = (i, j) => links.some(([a, b]) => a === i && b === j);

  function drawGraph() {
    gEdges.textContent = ''; gNodes.textContent = '';
    for (const [i, j] of links) {
      const [x1, y1] = POS[i], [x2, y2] = POS[j];
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
      const off = hasLink(j, i) ? 5 : 0; // separate two-way links
      const ox = -uy * off, oy = ux * off;
      const r1 = radius(i) + 2, r2 = radius(j) + 4;
      gEdges.append(sv('line', {
        x1: (x1 + ux * r1 + ox).toFixed(1), y1: (y1 + uy * r1 + oy).toFixed(1),
        x2: (x2 - ux * r2 + ox).toFixed(1), y2: (y2 - uy * r2 + oy).toFixed(1),
        style: `stroke:var(--muted);stroke-width:1.6;opacity:${selected === -1 || selected === i ? 0.9 : 0.35}`, 'marker-end': 'url(#pr-ar)'
      }));
    }
    for (let i = 0; i < N; i++) {
      const g = sv('g', { class: 'pr-node', 'data-n': String(i) });
      const [x, y] = POS[i];
      g.append(sv('circle', { cx: x, cy: y, r: 30, style: 'fill:transparent' })); // large touch target
      const isSel = i === selected;
      g.append(sv('circle', {
        cx: x, cy: y, r: radius(i).toFixed(1),
        style: `fill:${isSel ? 'var(--accent)' : 'var(--accent-soft)'};stroke:var(--accent);stroke-width:${isSel ? 3 : 1.5};transition:r .25s`
      }));
      const t = sv('text', { x, y: y + 5, 'text-anchor': 'middle', style: `fill:${isSel ? 'var(--surface)' : 'var(--text)'};font-size:14px;font-weight:600;pointer-events:none` });
      t.textContent = NAMES[i];
      g.append(t);
      gNodes.append(g);
    }
  }

  function drawList() {
    list.textContent = '';
    list.append(el('span', 'muted pr-small', ''), el('span', 'muted pr-small', 'Share'), el('span', 'muted pr-small', 'PageRank'), el('span', 'muted pr-small', 'Surfer visits'));
    const order = [...ranks.keys()].sort((a, b) => ranks[b] - ranks[a]);
    const max = Math.max(...ranks);
    for (const i of order) {
      const t = el('div', 'pr-track'); const f = el('div', 'pr-fill'); f.style.width = (ranks[i] / max * 100) + '%'; t.append(f);
      const sv2 = surfer.total ? (surfer.visits[i] / surfer.total * 100).toFixed(1) + '%' : '-';
      list.append(el('b', '', NAMES[i]), t, el('span', 'mono', (ranks[i] * 100).toFixed(1) + '%'), el('span', 'mono muted', sv2));
    }
  }

  function setHint() {
    let s;
    const order = [...ranks.keys()].sort((a, b) => ranks[b] - ranks[a]);
    const top = order[0];
    const inTop = links.filter(([, j]) => j === top).map(([i]) => NAMES[i]);
    if (selected >= 0) s = `Page ${NAMES[selected]} selected. Tap another page to add (or remove) a link from ${NAMES[selected]} to it. Tap ${NAMES[selected]} again to cancel.`;
    else if (iter === 0) s = 'Six web pages; arrows are links. Every page starts with an equal share of rank (1/6 each). Press Step to let rank flow along the links.';
    else if (changed) s = 'You changed the web. Press Step or Run to let the ranks settle again.';
    else if (!converged) s = `Step ${iter}: each page splits its rank evenly between the pages it links to. A ${Math.round((1 - d) * 100)}% slice is shared out to everyone, as if a bored surfer jumped to a random page. Keep stepping.`;
    else s = `Settled. That is PageRank. ${NAMES[top]} comes first: it gets links from ${inTop.length ? inTop.join(', ') : 'nobody'}, and a link from a highly ranked page is worth more. Now tap a page, then another, to change a link and see what happens.`;
    hintP.textContent = s;
    iterInfo.textContent = `Iterations: ${iter}${converged && !changed ? ' (converged: numbers no longer change)' : ''}`;
  }

  function render() { drawGraph(); drawList(); setHint(); }

  function maybeDone() {
    if (!finished && (converged || iter >= 5) && edited) {
      finished = true;
      try { ctx.done && ctx.done(); } catch (e) { /* ignore */ }
    }
  }

  function doStep() {
    const next = prStep(ranks, links, d);
    const delta = next.reduce((s, v, i) => s + Math.abs(v - ranks[i]), 0);
    ranks = next; iter++; changed = false;
    converged = delta < 1e-4;
    render(); maybeDone();
    return delta;
  }

  function resetSurferStats() { surfer.visits.fill(0); surfer.total = 0; }

  function graphChanged() {
    changed = true; converged = false; edited = true; resetSurferStats();
    render(); maybeDone();
  }

  // --- Tapping pages (pointer events: works with mouse, pen and touch)
  let downNode = -1;
  const nodeOf = e => { const g = e.target.closest && e.target.closest('[data-n]'); return g ? Number(g.dataset.n) : -1; };
  const onDown = e => { downNode = nodeOf(e); };
  const onUp = e => {
    const n = nodeOf(e);
    if (n !== downNode) { downNode = -1; return; }
    downNode = -1;
    if (n < 0) { if (selected >= 0) { selected = -1; render(); } return; }
    if (selected < 0) { selected = n; render(); return; }
    if (selected === n) { selected = -1; render(); return; }
    const k = links.findIndex(([a, b]) => a === selected && b === n);
    if (k >= 0) links.splice(k, 1); else links.push([selected, n]);
    selected = -1;
    graphChanged();
  };
  svg.addEventListener('pointerdown', onDown);
  svg.addEventListener('pointerup', onUp);

  // --- Animation loop: "run" stepping and the random surfer share one requestAnimationFrame.
  function loop(now) {
    raf = 0;
    if (!alive) return;
    if (runUntil && now - lastRunT > 220) {
      lastRunT = now;
      const delta = doStep();
      if (delta < 1e-4 || iter >= runUntil) { runUntil = 0; runBtn.disabled = false; }
    }
    if (surfer.on) {
      if (surfer.fast) {
        for (let k = 0; k < 200; k++) hop(false);
        placeDot(POS[surfer.pos], 1);
        drawList();
      } else {
        const t = (now - surfer.t0) / 420;
        if (t >= 1) { hop(true); surfer.t0 = now; drawList(); }
        else {
          const [x1, y1] = POS[surfer.from], [x2, y2] = POS[surfer.to];
          if (surfer.jump) placeDot(t < 0.5 ? POS[surfer.from] : POS[surfer.to], Math.abs(1 - 2 * t));
          else placeDot([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t], 1);
        }
      }
    }
    if (runUntil || surfer.on) raf = requestAnimationFrame(loop);
  }
  function kick() { if (!raf && alive) raf = requestAnimationFrame(loop); }
  function placeDot([x, y], op) { dot.setAttribute('cx', x.toFixed(1)); dot.setAttribute('cy', y.toFixed(1)); dot.setAttribute('opacity', String(op)); }
  function hop() {
    // arrive at the current target, count the visit, choose the next page
    surfer.pos = surfer.to;
    surfer.visits[surfer.pos]++; surfer.total++;
    const outs = links.filter(([i]) => i === surfer.pos).map(([, j]) => j);
    surfer.from = surfer.pos;
    if (outs.length && Math.random() < d) { surfer.to = outs[Math.floor(Math.random() * outs.length)]; surfer.jump = false; }
    else { surfer.to = Math.floor(Math.random() * N); surfer.jump = true; }
  }

  const onStep = () => { runUntil = 0; runBtn.disabled = false; doStep(); };
  const onRun = () => { runUntil = iter + 100; runBtn.disabled = true; lastRunT = 0; kick(); };
  const onReset = () => { runUntil = 0; runBtn.disabled = false; ranks = new Array(N).fill(1 / N); iter = 0; converged = false; changed = false; render(); };
  const onDamp = () => {
    d = Number(dS.value);
    dLab.textContent = `Damping d = ${d.toFixed(2)} (the surfer follows a link ${Math.round(d * 100)}% of the time)`;
    dNote.textContent = d >= 0.9 ? 'High damping: the surfer rarely gets bored, so links matter more and rank piles up in tightly linked groups.' : d <= 0.6 ? 'Low damping: the surfer often jumps to a random page, so ranks flatten toward equal.' : 'Brin and Page used d = 0.85.';
    if (iter > 0) { changed = true; converged = false; edited = true; }
    resetSurferStats(); render(); maybeDone();
  };
  const onSurf = () => {
    surfer.on = !surfer.on;
    surfBtn.textContent = surfer.on ? 'Stop surfer' : 'Start random surfer';
    surfBtn.classList.toggle('pr-on', surfer.on);
    if (surfer.on) { surfer.from = surfer.to = surfer.pos; surfer.jump = false; surfer.t0 = performance.now(); edited = true; kick(); }
    else dot.setAttribute('opacity', '0');
    maybeDone();
  };
  const onFast = () => {
    surfer.fast = !surfer.fast;
    fastBtn.classList.toggle('pr-on', surfer.fast);
    if (surfer.fast && !surfer.on) onSurf();
  };
  const onRestore = () => { links = START_LINKS.map(l => l.slice()); selected = -1; graphChanged(); };

  stepBtn.addEventListener('click', onStep);
  runBtn.addEventListener('click', onRun);
  resetBtn.addEventListener('click', onReset);
  dS.addEventListener('input', onDamp);
  surfBtn.addEventListener('click', onSurf);
  fastBtn.addEventListener('click', onFast);
  restoreBtn.addEventListener('click', onRestore);

  onDamp();

  return () => {
    alive = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    svg.removeEventListener('pointerdown', onDown);
    svg.removeEventListener('pointerup', onUp);
    stepBtn.removeEventListener('click', onStep);
    runBtn.removeEventListener('click', onRun);
    resetBtn.removeEventListener('click', onReset);
    dS.removeEventListener('input', onDamp);
    surfBtn.removeEventListener('click', onSurf);
    fastBtn.removeEventListener('click', onFast);
    restoreBtn.removeEventListener('click', onRestore);
    box.remove();
  };
}
