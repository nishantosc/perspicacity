// Build a chip: scatter defects on a 300 mm wafer, cut it into dies, and discover why
// giant chips are expensive and why the industry split them into chiplets.
export const meta = { id: 'wafer-yield', title: 'Build a chip' };

const CSS = `
.wy [hidden]{display:none!important}
.wy .wy-step{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
.wy .wy-step p{margin:0 0 .4rem}.wy .wy-step p:last-child{margin:0}
.wy .wy-missions{display:flex;flex-wrap:wrap;gap:.4rem}
.wy .wy-m[aria-pressed=true]{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}
.wy .wy-m.ok::after{content:' \\2713';color:var(--good)}
.wy .wy-wrap{display:flex;justify-content:center}
.wy canvas{width:100%;max-width:420px;aspect-ratio:1/1;display:block;touch-action:manipulation}
.wy .wy-opts{display:flex;flex-wrap:wrap;gap:.4rem;align-items:center}
.wy .wy-opt[aria-pressed=true]{background:var(--accent);border-color:var(--accent);color:var(--bg)}
.wy .wy-stats{display:grid;grid-template-columns:repeat(2,1fr);gap:.5rem}
.wy .wy-t{background:var(--surface-2);border-radius:var(--radius);padding:.5rem .7rem;font-size:.8rem}
.wy .wy-t .big{font-size:1.15rem;font-weight:700;font-variant-numeric:tabular-nums}
.wy .wy-fb{border-radius:var(--radius);padding:.6rem .8rem;font-size:.9rem;border:1px solid var(--border)}
.wy .wy-fb.good{border-color:var(--good)}.wy .wy-fb.bad{border-color:var(--warn)}
.wy .wy-legend{display:flex;flex-wrap:wrap;gap:.8rem;font-size:.78rem;color:var(--muted)}
.wy .wy-sw{display:inline-block;width:.8rem;height:.8rem;border-radius:2px;vertical-align:-1px;margin-right:.25rem}
.wy .wy-win{background:var(--accent-soft);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
.wy table{border-collapse:collapse;font-size:.82rem;width:100%}
.wy td,.wy th{padding:.25rem .4rem;border-bottom:1px solid var(--border);text-align:right}
.wy td:first-child,.wy th:first-child{text-align:left}
`;

const WAFER_MM = 300;          // wafer diameter
const WAFER_COST = 10000;      // coins per processed wafer (toy number)
const PACKAGE_COST = 20;       // coins to package one product
const PER_EXTRA_CHIPLET = 10;  // assembly and testing per extra chiplet
const LINK_OVERHEAD = 0.08;    // each chiplet spends 8% extra area on die-to-die links

// A product needs `area` mm² of logic split into `n` chiplets.
export function dieArea(area, n) { return n === 1 ? area : (area / n) * (1 + LINK_OVERHEAD); }
// Expected values (used to judge the best choice): gross dies by the classic formula, Poisson yield.
export function expected(area, n, defectsPerCm2) {
  const a = dieArea(area, n), d = WAFER_MM;
  const gross = Math.max(0, Math.PI * (d / 2) ** 2 / a - Math.PI * d / Math.sqrt(2 * a));
  const y = Math.exp(-(a / 100) * defectsPerCm2);
  const good = gross * y;
  const cost = n * (WAFER_COST / good) + PACKAGE_COST + PER_EXTRA_CHIPLET * (n - 1);
  return { a, gross, y, good, cost };
}

const MISSIONS = [
  { key: 'm1', name: '1. First wafer', area: 100, D: 0.1, fixedN: 1,
    text: '<p><strong>Mission 1: a phone chip.</strong> Your design needs 100 mm² of silicon. Run a wafer. Red dots are dust and crystal flaws; any die (chip) with a defect on it is dead.</p><p>Count what survives and what one working chip really costs.</p>' },
  { key: 'm2', name: '2. Monster chip', area: 800, D: 0.1, fixedN: 1,
    text: '<p><strong>Mission 2: a giant AI chip.</strong> Same factory, same defect rate, but the design needs 800 mm², about as big as a lithography machine can print in one shot.</p><p>Run a wafer and watch what happens to the yield.</p>' },
  { key: 'm3', name: '3. Divide and conquer', area: 800, D: 0.1, fixedN: 0,
    text: '<p><strong>Mission 3: split it.</strong> Cut the 800 mm² design into chiplets. Each small die is tested on its own, and only good ones are packaged together. Links between chiplets cost a little extra area and assembly.</p><p>Goal: build a processor at least 25 percent cheaper than the monster chip.</p>' },
  { key: 'm4', name: '4. Young fab', area: 800, D: 0.25, fixedN: 0,
    text: '<p><strong>Mission 4: a brand-new process.</strong> Your fab just moved to a smaller node and makes two and a half times as many defects. Choose how many chiplets gives the lowest cost per processor.</p><p>Goal: pick the best split. You can run as many wafers as you like.</p>' },
];

function h(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function btn(text, cls = 'btn') { const b = h('button', cls, text); b.type = 'button'; return b; }
const money = c => Math.round(c).toLocaleString('en-US');

export function mount(root, ctx = {}) {
  const style = h('style'); style.textContent = CSS;
  const box = h('div', 'wy stack'); box.append(style); root.append(box);
  let alive = true, raf = 0, doneCalled = false;
  let mi = 0, nChip = 1, last = null;
  const done = {}; const monoCost = { v: null };

  const missionsRow = h('div', 'wy-missions');
  const mBtns = MISSIONS.map((m, i) => { const b = btn(m.name, 'btn wy-m'); b.addEventListener('click', () => { mi = i; nChip = m.fixedN || nChip; last = null; render(); }); missionsRow.append(b); return b; });
  const step = h('div', 'wy-step');
  const opts = h('div', 'wy-opts');
  const optLabel = h('span', 'muted', 'Chiplets:');
  const optBtns = [1, 2, 4, 8].map(n => { const b = btn(String(n), 'btn wy-opt'); b.addEventListener('click', () => { nChip = n; last = null; render(); }); return b; });
  opts.append(optLabel, ...optBtns);
  const runBtn = btn('Run a wafer', 'btn primary');
  const wrap = h('div', 'wy-wrap');
  const canvas = h('canvas'); canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'A silicon wafer cut into dies, with defects');
  wrap.append(canvas);
  const legend = h('div', 'wy-legend');
  const stats = h('div', 'wy-stats');
  const fb = h('div', 'wy-fb'); fb.hidden = true;
  const table = h('div'); table.hidden = true;
  const win = h('div', 'wy-win'); win.hidden = true;
  const runRow = h('div', 'row'); runRow.append(runBtn);
  box.append(missionsRow, step, opts, runRow, wrap, legend, stats, fb, table, win);

  const col = name => getComputedStyle(box).getPropertyValue(name).trim() || '#888';
  legend.innerHTML = '';
  [['--good', 'working die'], ['--bad', 'dead die'], ['--surface-2', 'partial die at the edge (wasted)'], ['--warn', 'defect']].forEach(([v, t]) => {
    const sp = h('span'); const sw = h('span', 'wy-sw'); sw.style.background = `var(${v})`; sw.style.border = '1px solid var(--border)'; sp.append(sw, t); legend.append(sp);
  });

  function simulate(m, n) {
    const a = dieArea(m.area, n), side = Math.sqrt(a), r = WAFER_MM / 2;
    // defects: Poisson count over the wafer area, uniform positions
    const waferCm2 = Math.PI * (r / 10) ** 2;
    const lambda = waferCm2 * m.D;
    let k = 0; { let L = Math.exp(-Math.min(lambda, 600)), p = 1; if (lambda < 600) { do { k++; p *= Math.random(); } while (p > L); k--; } else k = Math.round(lambda + Math.sqrt(lambda) * (Math.random() * 2 - 1)); }
    const defects = [];
    while (defects.length < k) { const x = (Math.random() * 2 - 1) * r, y = (Math.random() * 2 - 1) * r; if (x * x + y * y <= r * r) defects.push([x, y]); }
    // die grid, offset so it is centred
    const cols = Math.ceil(WAFER_MM / side) + 1, off = -cols * side / 2 + (Math.random() - 0.5) * side * 0.2;
    const dies = [];
    for (let i = 0; i < cols; i++) for (let j = 0; j < cols; j++) {
      const x0 = off + i * side, y0 = off + j * side, x1 = x0 + side, y1 = y0 + side;
      const corners = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]];
      const inside = corners.every(([x, y]) => x * x + y * y <= r * r);
      const touches = corners.some(([x, y]) => x * x + y * y <= r * r) || (x0 < 0 && x1 > 0 && Math.abs(y0) < r) || (y0 < 0 && y1 > 0 && Math.abs(x0) < r);
      if (!touches) continue;
      let bad = false;
      if (inside) for (const [dx, dy] of defects) if (dx >= x0 && dx < x1 && dy >= y0 && dy < y1) { bad = true; break; }
      dies.push({ x0, y0, side, inside, bad });
    }
    const whole = dies.filter(d => d.inside).length, good = dies.filter(d => d.inside && !d.bad).length;
    const products = Math.floor(good / n);
    const cost = good ? n * (WAFER_COST / good) + PACKAGE_COST + PER_EXTRA_CHIPLET * (n - 1) : Infinity;
    return { m, n, a, defects, dies, whole, good, products, cost };
  }

  function drawWafer(sim, progress = 1) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = canvas.clientWidth || 320;
    canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssW * dpr);
    const g = canvas.getContext('2d'); if (!g) return;
    const S = canvas.width, sc = (S * 0.92) / WAFER_MM, cx = S / 2, cy = S / 2;
    g.clearRect(0, 0, S, S);
    g.fillStyle = col('--surface'); g.strokeStyle = col('--border'); g.lineWidth = 2 * dpr;
    g.beginPath(); g.arc(cx, cy, (WAFER_MM / 2) * sc, 0, Math.PI * 2); g.fill(); g.stroke();
    if (!sim) return;
    g.save(); g.beginPath(); g.arc(cx, cy, (WAFER_MM / 2) * sc, 0, Math.PI * 2); g.clip();
    const shown = Math.ceil(sim.dies.length * progress);
    const good = col('--good'), bad = col('--bad'), edge = col('--surface-2'), line = col('--bg');
    for (let i = 0; i < shown; i++) {
      const d = sim.dies[i];
      g.fillStyle = !d.inside ? edge : d.bad ? bad : good;
      g.globalAlpha = d.inside ? 0.85 : 1;
      g.fillRect(cx + d.x0 * sc, cy + d.y0 * sc, d.side * sc, d.side * sc);
      g.globalAlpha = 1; g.strokeStyle = line; g.lineWidth = 1 * dpr;
      g.strokeRect(cx + d.x0 * sc, cy + d.y0 * sc, d.side * sc, d.side * sc);
    }
    g.fillStyle = col('--warn');
    const rad = Math.max(1.6 * dpr, S / 220);
    for (const [x, y] of sim.defects) { g.beginPath(); g.arc(cx + x * sc, cy + y * sc, rad, 0, Math.PI * 2); g.fill(); }
    g.restore();
  }

  function statBox(label, val) { const t = h('div', 'wy-t'); t.innerHTML = `${label}<div class="big">${val}</div>`; return t; }

  function render() {
    const m = MISSIONS[mi];
    mBtns.forEach((b, i) => { b.setAttribute('aria-pressed', String(i === mi)); b.classList.toggle('ok', !!done[MISSIONS[i].key]); });
    step.innerHTML = m.text;
    if (m.fixedN) nChip = m.fixedN;
    opts.hidden = !!m.fixedN;
    optBtns.forEach((b, i) => b.setAttribute('aria-pressed', String([1, 2, 4, 8][i] === nChip)));
    stats.textContent = '';
    const e = expected(m.area, nChip, m.D);
    if (!last) {
      stats.append(statBox('Die size', `${Math.round(e.a)} mm²`), statBox('Defects per cm²', String(m.D)), statBox('Wafer cost', `${money(WAFER_COST)} coins`), statBox('Cost per processor', '?'));
      fb.hidden = true; table.hidden = true;
    } else {
      const s = last;
      stats.append(
        statBox('Whole dies on wafer', String(s.whole)),
        statBox('Working dies (yield)', `${s.good} (${s.whole ? Math.round(100 * s.good / s.whole) : 0}%)`),
        statBox('Processors you can build', String(s.products)),
        statBox('Cost per processor', s.cost === Infinity ? 'no working chips' : `${money(s.cost)} coins`));
    }
    drawWafer(last, 1);
  }

  function judge(s) {
    const m = s.m; fb.hidden = false;
    const yieldPct = s.whole ? Math.round(100 * s.good / s.whole) : 0;
    if (m.key === 'm1') {
      done.m1 = true; fb.className = 'wy-fb good';
      fb.textContent = `${yieldPct}% of the whole dies work. Notice the grey slivers at the edge too: a round wafer cut into square chips always wastes its rim, and bigger chips waste more of it.`;
    } else if (m.key === 'm2') {
      done.m2 = true; monoCost.v = Math.min(monoCost.v ?? Infinity, s.cost);
      fb.className = 'wy-fb bad';
      fb.textContent = `Only ${yieldPct}% survive. A defect anywhere kills the whole 800 mm² die, so a big chip is far more likely to catch one, and fewer fit on the wafer in the first place. Each good one costs ${money(s.cost)} coins.`;
    } else if (m.key === 'm3') {
      const ref = monoCost.v ?? expected(800, 1, 0.1).cost;
      if (s.n === 1) { fb.className = 'wy-fb bad'; fb.textContent = 'That is still one monster die. Pick 2, 4 or 8 chiplets and run again.'; return; }
      if (s.cost <= ref * 0.75) {
        done.m3 = true; fb.className = 'wy-fb good';
        fb.textContent = `${money(s.cost)} coins per processor against about ${money(ref)} for the monster chip. Small dies dodge most defects, and a bad one wastes only a small piece of silicon. This is exactly why AMD, Apple and Nvidia now build their biggest products from several dies.`;
      } else { fb.className = 'wy-fb bad'; fb.textContent = `${money(s.cost)} coins: better, but not 25 percent cheaper than ${money(ref)}. Try a different split.`; }
    } else if (m.key === 'm4') {
      const all = [1, 2, 4, 8].map(n => ({ n, ...expected(800, n, m.D) }));
      const best = all.reduce((a, b) => b.cost < a.cost ? b : a);
      table.hidden = false;
      table.innerHTML = '<table><tr><th>Chiplets</th><th>Die</th><th>Yield</th><th>Expected cost</th></tr>' +
        all.map(r => `<tr${r.n === best.n ? ' style="color:var(--good);font-weight:700"' : ''}><td>${r.n}</td><td>${Math.round(r.a)} mm²</td><td>${Math.round(r.y * 100)}%</td><td>${money(r.cost)}</td></tr>`).join('') + '</table>';
      if (s.n === best.n) {
        done.m4 = true; fb.className = 'wy-fb good';
        fb.textContent = `Best split. With a young, dirty process, smaller dies win big. But splitting is not free: every chiplet needs link circuitry and assembly, so past a point more pieces cost more than they save.`;
      } else { fb.className = 'wy-fb bad'; fb.textContent = `Not the cheapest on average. The table shows the expected cost of every split; try the one in green.`; }
    }
    if (done.m1 && done.m2 && done.m3 && done.m4 && !doneCalled) {
      doneCalled = true; win.hidden = false;
      win.textContent = 'Fab engineer certified. Big chips cost more than their size suggests because one speck of dust ruins the whole thing. That is why yield is the number fabs guard most closely, why new processes start with small chips, and why the biggest processors are now made of chiplets.';
      ctx.done && ctx.done();
    }
    render();
  }

  runBtn.addEventListener('click', () => {
    if (!alive) return;
    const sim = simulate(MISSIONS[mi], nChip);
    clearTimeout(raf);
    last = null; render(); runBtn.disabled = true;
    const t0 = Date.now();
    const tick = () => {
      if (!alive) return;
      const p = Math.min(1, (Date.now() - t0) / 700);
      drawWafer(sim, p);
      if (p < 1) raf = setTimeout(tick, 30);
      else { runBtn.disabled = false; last = sim; judge(sim); }
    };
    raf = setTimeout(tick, 30);
  });

  const onResize = () => { if (alive) drawWafer(last, 1); };
  window.addEventListener('resize', onResize);
  render();
  return () => { alive = false; clearTimeout(raf); window.removeEventListener('resize', onResize); box.remove(); };
}
