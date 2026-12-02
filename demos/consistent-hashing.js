// Consistent hashing: a hash ring versus naive hash % n. Add/remove servers, count moved keys, add virtual nodes.
export const meta = { id: 'consistent-hashing', title: 'Consistent hashing ring' };

const NS = 'http://www.w3.org/2000/svg';
const RM = () => document.documentElement.classList.contains('reduce-motion');
const NKEYS = 120, MAXS = 6, MINS = 2;
const PALETTE = ['var(--accent)', 'var(--good)', 'var(--warn)', 'var(--bad)', 'color-mix(in srgb,var(--accent) 45%,var(--good))', 'var(--muted)'];
const NAMES = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const MOVE_GOAL = 25, BALANCE_GOAL = 1.35;

// FNV-1a with a final avalanche mix, mapped to [0, 1)
export function hash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const KEYS = Array.from({ length: NKEYS }, (_, i) => { const name = 'user:' + (1000 + i * 7); return { name, h: hash(name), n: Math.floor(hash('n' + name) * 4294967296) }; });

export function ringOwners(servers, v) {
  const vn = [];
  for (const s of servers) for (let k = 0; k < v; k++) vn.push({ s: s.id, p: hash(`${s.name}#${k}`) });
  vn.sort((a, b) => a.p - b.p);
  const own = KEYS.map(key => { const f = vn.find(x => x.p >= key.h) || vn[0]; return f.s; });
  return { own, vn };
}
export function naiveOwners(servers) { return KEYS.map(key => servers[key.n % servers.length].id); }

const CSS = `
.ch .ch-goal{background:var(--surface-2);border-radius:var(--radius);padding:.6rem .85rem;font-size:.9rem;border-left:4px solid var(--accent)}
.ch .ch-goal p{margin:0}.ch .ch-goal b{color:var(--accent)}
.ch .ch-dots{display:flex;gap:.35rem;align-items:center;margin-bottom:.25rem;font-size:.75rem;color:var(--muted)}
.ch .ch-dots i{width:.7rem;height:.7rem;border-radius:50%;background:var(--border);display:inline-block}
.ch .ch-dots i.on{background:var(--good)}.ch .ch-dots i.cur{background:var(--accent)}
.ch .ch-say{font-size:.9rem;min-height:2.8rem;padding:.5rem .75rem;border-radius:10px;border:1px solid var(--border)}
.ch .ch-say.good{border-color:var(--good);background:color-mix(in srgb,var(--good) 10%,var(--surface))}
.ch .ch-say.bad{border-color:var(--bad);background:color-mix(in srgb,var(--bad) 8%,var(--surface))}
.ch .ch-say p{margin:0}
.ch .ch-panels{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:.75rem}
.ch .ch-panel{border:1px solid var(--border);border-radius:var(--radius);padding:.6rem;display:flex;flex-direction:column;gap:.4rem}
.ch .ch-panel h4{margin:0;font-size:.9rem;display:flex;justify-content:space-between;gap:.5rem}
.ch .ch-panel h4 span{font-weight:700;font-variant-numeric:tabular-nums}
.ch svg{width:100%;max-width:330px;display:block;margin:0 auto}
.ch .ch-grid{display:grid;grid-template-columns:repeat(12,1fr);gap:3px;padding:.2rem}
.ch .ch-cell{aspect-ratio:1;border-radius:3px;transition:background .35s}
.ch .moved{animation:ch-pulse .9s ease}
.ch circle.moved{transform-box:fill-box;transform-origin:center}
@keyframes ch-pulse{0%{transform:scale(1)}30%{transform:scale(2.2)}100%{transform:scale(1)}}
.ch .ch-load{display:grid;grid-template-columns:2.6rem 1fr 2.2rem;gap:.15rem .4rem;align-items:center;font-size:.75rem}
.ch .ch-track{height:.55rem;background:var(--surface-2);border-radius:5px;position:relative;overflow:visible}
.ch .ch-fill{height:100%;border-radius:5px;transition:width .35s}
.ch .ch-fair{position:absolute;top:-2px;bottom:-2px;width:2px;background:var(--text);opacity:.5}
.ch .ch-sv{display:flex;flex-wrap:wrap;gap:.35rem}
.ch .ch-chip{display:inline-flex;align-items:center;gap:.35rem;min-height:40px;padding:.2rem .4rem .2rem .7rem;border-radius:999px;border:1px solid var(--border);background:var(--surface);font:inherit;font-size:.85rem;color:var(--text);cursor:pointer;touch-action:manipulation}
.ch .ch-chip i{width:.8rem;height:.8rem;border-radius:50%;display:inline-block}
.ch .ch-chip span{width:26px;height:26px;border-radius:50%;display:grid;place-items:center;background:var(--surface-2);color:var(--muted)}
.ch .ch-small{font-size:.8rem}
.ch .ch-end{border:2px solid var(--good);border-radius:var(--radius);padding:.8rem;text-align:center;animation:ch-pop .5s ease}
.ch .ch-end h3{margin:.1rem 0}
@keyframes ch-pop{0%{transform:scale(.94)}60%{transform:scale(1.03)}100%{transform:scale(1)}}
`;

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function sv(tag, attrs) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }
const pct = (a, n) => Math.round(a / n * 100);

export function mount(root, ctx = {}) {
  const box = el('div', 'ch stack');
  const style = el('style'); style.textContent = CSS; box.append(style);

  const goal = el('div', 'ch-goal');
  const say = el('div', 'ch-say'); const sayP = el('p'); say.append(sayP);
  const panels = el('div', 'ch-panels');
  const pRing = el('div', 'ch-panel'), pNaive = el('div', 'ch-panel');
  const hRing = el('h4'), hNaive = el('h4');
  const svg = sv('svg', { viewBox: '0 0 300 300', role: 'img', 'aria-label': 'Hash ring with servers and keys' });
  const gArcs = sv('g'), gKeys = sv('g'), gV = sv('g'), gMid = sv('g');
  svg.append(gArcs, gKeys, gV, gMid);
  const loadRing = el('div', 'ch-load'), loadNaive = el('div', 'ch-load');
  const grid = el('div', 'ch-grid');
  pRing.append(hRing, svg, loadRing);
  pNaive.append(hNaive, grid, el('div', 'muted ch-small', `Each square is a key. Its server is hash(key) % n, where n is the number of servers.`), loadNaive);
  panels.append(pRing, pNaive);

  const ctrl = el('div', 'stack');
  const row = el('div', 'row');
  const addBtn = el('button', 'btn primary', '+ Add a server'); addBtn.dataset.act = 'add';
  const undoBtn = el('button', 'btn ghost', 'Undo'); undoBtn.dataset.act = 'undo';
  row.append(addBtn, undoBtn);
  const svBox = el('div', 'ch-sv');
  const vLab = el('label', 'ch-small');
  const vS = el('input', 'slider'); vS.type = 'range'; vS.min = '1'; vS.max = '32'; vS.step = '1'; vS.value = '1';
  vS.setAttribute('aria-label', 'Virtual nodes per server');
  ctrl.append(row, el('div', 'muted ch-small', 'Servers (tap one to remove it):'), svBox, vLab, vS);
  const endBox = el('div');
  box.append(goal, say, panels, ctrl, endBox);
  root.append(box);

  let alive = true, finished = false, step = 0, nextId = 0, v = 1;
  let servers = [], history = [];
  let ring = null, naive = null, movedRing = new Set(), movedNaive = new Set();
  const timers = [];

  function freeColour() { const used = new Set(servers.map(s => s.col)); return PALETTE.find(c => !used.has(c)) || PALETTE[0]; }
  function newServer() { const id = nextId++; return { id, name: NAMES[id % 26] + (id >= 26 ? id : ''), col: freeColour() }; }
  for (let i = 0; i < 4; i++) servers.push(newServer());
  const colOf = id => (servers.find(s => s.id === id) || { col: 'var(--border)' }).col;

  function compute() { ring = ringOwners(servers, v); naive = naiveOwners(servers); }

  const GOALS = [
    () => `<b>Challenge 1.</b> Add a server while moving fewer than ${MOVE_GOAL}% of the keys on the ring. Watch what plain <code>hash % n</code> does at the same time.`,
    () => `<b>Challenge 2.</b> The arcs are lumpy, so some servers do far more work. Even out the load: get the busiest ring server down to at most ${BALANCE_GOAL}x its fair share. Try the virtual nodes slider.`,
    () => `<b>Challenge 3.</b> A server dies. Remove one and check that only <i>its</i> keys have to move.`,
    () => `<b>All done.</b> Keep playing: add and remove servers and compare the two columns.`,
  ];
  function drawGoal() {
    goal.innerHTML = '';
    const dots = el('div', 'ch-dots');
    for (let i = 0; i < 3; i++) dots.append(el('i', i < step ? 'on' : i === step ? 'cur' : ''));
    dots.append(document.createTextNode(` ${Math.min(step, 3)}/3 challenges`));
    const p = el('p'); p.innerHTML = GOALS[step]();
    goal.append(dots, p);
  }
  function speak(t, tone) { sayP.innerHTML = t; say.className = 'ch-say' + (tone ? ' ' + tone : ''); }

  function loads(own) { const m = new Map(servers.map(s => [s.id, 0])); own.forEach(id => m.set(id, (m.get(id) || 0) + 1)); return m; }
  function imbalance(own) { const l = loads(own); return Math.max(...l.values()) / (NKEYS / servers.length); }

  function drawLoad(box2, own) {
    box2.textContent = '';
    const l = loads(own), fair = NKEYS / servers.length, max = Math.max(fair * 2, ...l.values());
    for (const s of servers) {
      const c = l.get(s.id) || 0;
      const tr = el('div', 'ch-track'), f = el('div', 'ch-fill'), fl = el('div', 'ch-fair');
      f.style.width = (c / max * 100) + '%'; f.style.background = s.col; fl.style.left = (fair / max * 100) + '%';
      tr.append(f, fl);
      box2.append(el('b', '', s.name), tr, el('span', 'mono', String(c)));
    }
  }

  const C = 150, R = 112;
  const pt = (p, r) => { const a = p * 2 * Math.PI - Math.PI / 2; return [C + r * Math.cos(a), C + r * Math.sin(a)]; };
  function arc(p0, p1, r) {
    if (p1 < p0) p1 += 1;
    const [x0, y0] = pt(p0, r), [x1, y1] = pt(p1, r);
    return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 ${p1 - p0 > 0.5 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  }
  function drawRing() {
    gArcs.textContent = ''; gKeys.textContent = ''; gV.textContent = ''; gMid.textContent = '';
    gArcs.append(sv('circle', { cx: C, cy: C, r: R, style: 'fill:none;stroke:var(--surface-2);stroke-width:14' }));
    const vn = ring.vn;
    vn.forEach((x, i) => {
      const prev = vn[(i - 1 + vn.length) % vn.length];
      const d = vn.length === 1 ? null : arc(prev.p, x.p, R);
      if (d) gArcs.append(sv('path', { d, style: `fill:none;stroke:${colOf(x.s)};stroke-width:14;opacity:.28` }));
      else gArcs.append(sv('circle', { cx: C, cy: C, r: R, style: `fill:none;stroke:${colOf(x.s)};stroke-width:14;opacity:.28` }));
    });
    KEYS.forEach((k, i) => {
      const [x, y] = pt(k.h, R);
      gKeys.append(sv('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: 3.4, class: movedRing.has(i) && !RM() ? 'moved' : '', style: `fill:${colOf(ring.own[i])};stroke:var(--surface);stroke-width:.8` }));
    });
    const labelAll = v <= 2;
    const seen = new Set();
    vn.forEach(x => {
      const [x0, y0] = pt(x.p, R - 11), [x1, y1] = pt(x.p, R + 11);
      gV.append(sv('line', { x1: x0, y1: y0, x2: x1, y2: y1, style: `stroke:${colOf(x.s)};stroke-width:${v > 8 ? 2 : 3};stroke-linecap:round` }));
      if (labelAll || !seen.has(x.s)) {
        seen.add(x.s);
        const [lx, ly] = pt(x.p, R + 24);
        gV.append(sv('circle', { cx: lx, cy: ly, r: 10, style: `fill:${colOf(x.s)}` }));
        const t = sv('text', { x: lx, y: ly + 4, 'text-anchor': 'middle', style: 'fill:var(--surface);font-size:11px;font-weight:700' });
        t.textContent = (servers.find(s => s.id === x.s) || {}).name || '';
        gV.append(t);
      }
    });
    const t1 = sv('text', { x: C, y: C - 6, 'text-anchor': 'middle', style: 'fill:var(--muted);font-size:11px' });
    t1.textContent = 'each key belongs to the';
    const t2 = sv('text', { x: C, y: C + 9, 'text-anchor': 'middle', style: 'fill:var(--muted);font-size:11px' });
    t2.textContent = 'next server clockwise';
    const t3 = sv('text', { x: C, y: C + 30, 'text-anchor': 'middle', style: 'fill:var(--text);font-size:12px;font-weight:600' });
    t3.textContent = `${servers.length} servers x ${v} virtual node${v > 1 ? 's' : ''}`;
    gMid.append(t1, t2, t3);
  }
  function drawGrid() {
    grid.textContent = '';
    KEYS.forEach((k, i) => {
      const c = el('div', 'ch-cell' + (movedNaive.has(i) && !RM() ? ' moved' : ''));
      c.style.background = colOf(naive[i]);
      grid.append(c);
    });
  }
  function drawServers() {
    svBox.textContent = '';
    for (const s of servers) {
      const b = el('button', 'ch-chip'); b.dataset.rm = String(s.id);
      b.setAttribute('aria-label', 'Remove server ' + s.name);
      const dot = el('i'); dot.style.background = s.col;
      b.append(dot, document.createTextNode(s.name), el('span', '', '×'));
      svBox.append(b);
    }
    addBtn.disabled = servers.length >= MAXS;
    undoBtn.disabled = !history.length;
    vLab.textContent = `Virtual nodes per server: ${v}${v === 1 ? ' (each server sits at one spot on the ring)' : ' (each server sits at ' + v + ' spots, scattered by the hash)'}`;
  }
  function render() {
    hRing.innerHTML = `Hash ring <span>${movedRing.size ? pct(movedRing.size, NKEYS) + '% moved' : ''}</span>`;
    hNaive.innerHTML = `hash % n <span>${movedNaive.size ? pct(movedNaive.size, NKEYS) + '% moved' : ''}</span>`;
    drawGoal(); drawRing(); drawGrid(); drawLoad(loadRing, ring.own); drawLoad(loadNaive, naive); drawServers();
  }

  function change(mutate, kind, extra) {
    const before = { ring: ring.own.slice(), naive: naive.slice() };
    history.push({ servers: servers.slice(), v, nextId });
    if (history.length > 30) history.shift();
    mutate();
    compute();
    movedRing = new Set(); movedNaive = new Set();
    ring.own.forEach((id, i) => { if (id !== before.ring[i]) movedRing.add(i); });
    naive.forEach((id, i) => { if (id !== before.naive[i]) movedNaive.add(i); });
    const r = pct(movedRing.size, NKEYS), n = pct(movedNaive.size, NKEYS);
    const ideal = kind === 'add' ? Math.round(100 / servers.length) : kind === 'remove' ? Math.round(100 / (servers.length + 1)) : 0;
    let msg = '', tone = '';
    if (kind === 'add' || kind === 'remove') {
      msg = `Ring: <b>${movedRing.size}</b> of ${NKEYS} keys moved (${r}%). hash % n: <b>${movedNaive.size}</b> moved (${n}%). The best possible is about ${ideal}%.`;
    } else msg = `Virtual nodes changed: the ring reshuffled (${r}% moved). Busiest server now carries ${imbalance(ring.own).toFixed(2)}x its fair share.`;
    // challenges
    if (step === 0 && kind === 'add') {
      if (r < MOVE_GOAL) { tone = 'good'; msg += ` <b>Challenge 1 done.</b> Every moved key went to the new server; nobody else shuffled. Naive hashing changed the answer for almost every key, which in real life means a stampede of cache misses.${r < ideal / 2 ? ` But look: the new server only grabbed ${movedRing.size} keys. Its arc is tiny. That lumpiness is the next problem.` : ''}`; advance(); }
      else { tone = 'bad'; msg += ` Unlucky: the new server landed on a huge arc and grabbed too much. Undo and try again with more virtual nodes, which chop the ring into many small arcs.`; }
    } else if (step === 1) {
      const im = imbalance(ring.own);
      if (im <= BALANCE_GOAL && servers.length >= 3) { tone = 'good'; msg += ` <b>Challenge 2 done.</b> Busiest server: ${im.toFixed(2)}x fair share. Many small arcs average out, just like flipping more coins gets you closer to 50/50.`; advance(); }
    } else if (step === 2 && kind === 'remove') {
      const onlyTheirs = [...movedRing].every(i => before.ring[i] === extra);
      if (onlyTheirs) { tone = 'good'; msg += ` <b>Challenge 3 done.</b> Only the ${movedRing.size} keys that lived on ${extra != null ? 'the dead server' : 'it'} moved, each to the next server clockwise. With hash % n, ${n}% of keys moved even though they were on healthy servers.`; advance(); }
    }
    speak(msg, tone);
    render();
    if (!RM()) { const t = setTimeout(() => { if (!alive) return; movedRing = new Set(); movedNaive = new Set(); }, 950); timers.push(t); }
  }
  function advance() {
    step++;
    if (step >= 3 && !finished) {
      finished = true;
      endBox.textContent = '';
      const d = el('div', 'ch-end');
      d.append(el('div', 'muted ch-small', 'All 3 challenges complete'), el('h3', '', 'You think like a distributed database'),
        el('p', 'ch-small', 'Adding or removing one of n servers moves only about 1/n of the keys on a ring, instead of nearly all of them. Virtual nodes smooth out the lumps. Amazon Dynamo, Cassandra and many CDNs and caches use exactly this trick.'));
      endBox.append(d);
      try { ctx.done && ctx.done(); } catch (e) { /* ignore */ }
    }
  }

  const onClick = e => {
    const b = e.target.closest('button');
    if (!b || !box.contains(b)) return;
    if (b.dataset.act === 'add' && servers.length < MAXS) change(() => { servers = servers.concat([newServer()]); }, 'add');
    else if (b.dataset.rm) {
      const id = Number(b.dataset.rm);
      if (servers.length <= MINS) { speak(`Keep at least ${MINS} servers, or there is nothing to compare.`, 'bad'); return; }
      change(() => { servers = servers.filter(s => s.id !== id); }, 'remove', id);
    } else if (b.dataset.act === 'undo' && history.length) {
      const h = history.pop();
      servers = h.servers; v = h.v; nextId = h.nextId; vS.value = String(v);
      compute(); movedRing = new Set(); movedNaive = new Set();
      speak('Undone.'); render();
    }
  };
  let vTimer = 0;
  const onInput = () => {
    const nv = Number(vS.value);
    if (nv === v) return;
    clearTimeout(vTimer);
    vTimer = setTimeout(() => { if (alive) change(() => { v = nv; }, 'v'); }, 120);
  };
  box.addEventListener('click', onClick);
  vS.addEventListener('input', onInput);

  compute();
  speak(`120 keys (think: user sessions in a cache) spread over 4 servers, two ways. Left: a hash ring. Right: the obvious <code>hash(key) % 4</code>. Both look fine. Now change the number of servers.`);
  render();

  return () => {
    alive = false;
    clearTimeout(vTimer);
    timers.forEach(clearTimeout);
    box.removeEventListener('click', onClick);
    vS.removeEventListener('input', onInput);
    box.remove();
  };
}
