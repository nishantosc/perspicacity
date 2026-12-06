// Huffman coding: count the letters, then keep gluing the two rarest groups together.
// The finished tree gives short codes to common letters and long codes to rare ones.
export const meta = { id: 'huffman', title: 'Huffman: squeeze a message' };

const CSS = `
.hf [hidden]{display:none!important}
.hf .hf-step{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
.hf .hf-step p{margin:0 0 .4rem}.hf .hf-step p:last-child{margin:0}
.hf input[type=text]{font:inherit;font-family:var(--mono,monospace);min-height:44px;padding:.4rem .7rem;border-radius:10px;border:1px solid var(--border);background:var(--surface);color:var(--text);width:100%;box-sizing:border-box}
.hf .hf-queue{display:flex;flex-wrap:wrap;gap:.3rem;min-height:1.6rem;align-items:center}
.hf .hf-queue .chip{font-family:var(--mono,monospace)}
.hf .hf-queue .chip.next{background:var(--warn);color:#fff}
.hf .hf-tree{overflow-x:auto;background:var(--surface-2);border-radius:var(--radius);padding:.3rem}
.hf .hf-tree svg{display:block;margin:0 auto}
.hf .hf-sum{display:grid;grid-template-columns:repeat(3,1fr);gap:.4rem}
.hf .hf-stat{background:var(--surface-2);border-radius:var(--radius);padding:.45rem .55rem;font-size:.75rem;color:var(--muted)}
.hf .hf-stat b{display:block;font-size:1.1rem;color:var(--text);font-variant-numeric:tabular-nums}
.hf .hf-bar{height:16px;border-radius:8px;background:var(--surface-2);overflow:hidden;position:relative}
.hf .hf-bar i{display:block;height:100%;background:var(--accent);transition:width .4s}
.hf table{border-collapse:collapse;width:100%;font-size:.85rem}
.hf th,.hf td{text-align:left;padding:.25rem .4rem;border-bottom:1px solid var(--border)}
.hf td.mono{font-family:var(--mono,monospace)}
.hf .hf-tablewrap{max-height:16rem;overflow:auto}
.hf .hf-bits{font-family:var(--mono,monospace);font-size:.8rem;word-break:break-all;line-height:1.6}
.hf .hf-bits span{padding:0 1px;border-radius:3px}
.hf .hf-bits span:nth-child(odd){background:var(--accent-soft)}
.hf .hf-goal{border:1px dashed var(--border);border-radius:var(--radius);padding:.6rem .8rem;font-size:.88rem}
.hf .hf-goal ul{margin:.3rem 0 0;padding-left:1.1rem}
.hf .hf-goal li.ok{color:var(--good)}
.hf .hf-win{background:var(--accent-soft);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
`;
const SVGNS = 'http://www.w3.org/2000/svg';
const PRESETS = [
  ['Sea shells', 'she sells sea shells by the sea shore'],
  ['Mississippi', 'mississippi missus misses mississippi'],
  ['All different', 'the quick brown fox jumps over a lazy dog'],
  ['Hooray', 'hooooooray for the hoooooome team'],
];

function h(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function s(tag, attrs, text) { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; }
function btn(text, cls = 'btn') { const b = h('button', cls, text); b.type = 'button'; return b; }
const show = c => c === ' ' ? '␣' : c;

// Build the starting queue: one leaf per distinct symbol, in order of first appearance.
export function leaves(msg) {
  const map = new Map();
  for (const c of msg) map.set(c, (map.get(c) || 0) + 1);
  let id = 0;
  return [...map].map(([sym, w]) => ({ id: id++, sym, w }));
}
const byWeight = (a, b) => a.w - b.w || a.id - b.id;
// Assign codes by walking the finished tree (left = 0, right = 1).
export function codes(root) {
  const out = new Map();
  if (!root) return out;
  if (root.sym != null) { out.set(root.sym, '0'); return out; }
  (function walk(n, pre) { if (n.sym != null) out.set(n.sym, pre); else { walk(n.left, pre + '0'); walk(n.right, pre + '1'); } })(root, '');
  return out;
}
export function huffmanBits(msg) {
  let q = leaves(msg), id = q.length;
  while (q.length > 1) { q.sort(byWeight); const [a, b] = q.splice(0, 2); q.push({ id: id++, w: a.w + b.w, left: a, right: b }); }
  const c = codes(q[0]);
  let bits = 0; for (const ch of msg) bits += c.get(ch).length;
  return bits;
}

export function mount(root, ctx = {}) {
  const style = h('style'); style.textContent = CSS;
  const box = h('div', 'hf stack'); box.append(style); root.append(box);
  let alive = true, timer = 0, barT = 0, doneCalled = false;
  const goals = { manual: 0, forty: false, seventy: false };

  const step = h('div', 'hf-step');
  const input = h('input'); input.type = 'text'; input.maxLength = 120; input.value = PRESETS[0][1]; input.setAttribute('aria-label', 'Message to compress');
  const presets = h('div', 'row');
  PRESETS.forEach(([label, text]) => { const b = btn(label, 'btn small'); b.addEventListener('click', () => { input.value = text; restart(); }); presets.append(b); });
  const queueEl = h('div', 'hf-queue');
  const treeEl = h('div', 'hf-tree');
  const actions = h('div', 'row');
  const mergeB = btn('Merge the two rarest', 'btn primary'), allB = btn('Build the rest'), resetB = btn('Start over');
  actions.append(mergeB, allB, resetB);
  const results = h('div', 'stack'); results.hidden = true;
  const goal = h('div', 'hf-goal');
  const win = h('div', 'hf-win'); win.hidden = true;
  box.append(step, input, presets, h('strong', '', 'Queue (rarest first)'), queueEl, treeEl, actions, results, goal, win);

  let msg = '', queue = [], nextId = 0, lastMade = null, nLeaves = 0;

  function say(...ps) { step.textContent = ''; ps.forEach(p => step.append(h('p', '', p))); }
  function stopAuto() { if (timer) { clearTimeout(timer); timer = 0; } allB.textContent = 'Build the rest'; }
  function restart() {
    stopAuto();
    msg = input.value.replace(/[\r\n\t]/g, ' ').slice(0, 120);
    queue = leaves(msg); nLeaves = queue.length; nextId = queue.length; lastMade = null;
    queue.sort(byWeight);
    results.hidden = true;
    if (!msg.length) say('Type a message above (anything up to 120 characters).');
    else if (queue.length === 1) say(`Only one symbol, "${show(queue[0].sym)}". Huffman gives it the 1-bit code 0, so this message costs 1 bit per character instead of 8.`);
    else say(`Your message has ${msg.length} characters but only ${queue.length} different symbols. Normal text costs 8 bits per character (ASCII), so ${msg.length * 8} bits.`,
      'Huffman starts with one little tree per symbol, weighted by how often it appears. Tap "Merge the two rarest".');
    draw();
    if (queue.length === 1) finish();
  }
  function merge() {
    if (queue.length < 2) return false;
    queue.sort(byWeight);
    const [a, b] = queue.splice(0, 2);
    const n = { id: nextId++, w: a.w + b.w, left: a, right: b };
    queue.push(n); queue.sort(byWeight); lastMade = n;
    const lab = x => x.sym != null ? `"${show(x.sym)}" (${x.w})` : `a group worth ${x.w}`;
    say(`The two lightest are ${lab(a)} and ${lab(b)}. Glue them under a new node worth ${n.w} and put it back in the queue.`,
      queue.length > 1 ? `${queue.length} trees left. Every merge pushes the rare symbols one level deeper, which means one more bit in their code.` : 'One tree left: done!');
    draw();
    if (queue.length === 1) finish();
    return true;
  }
  mergeB.addEventListener('click', () => { stopAuto(); if (merge()) { goals.manual++; renderGoals(); } });
  allB.addEventListener('click', () => {
    if (timer) { stopAuto(); return; }
    if (queue.length < 2) return;
    allB.textContent = 'Pause';
    const tick = () => { timer = 0; if (!alive) return; if (merge() && queue.length > 1) { timer = setTimeout(tick, 420); } else stopAuto(); };
    tick();
  });
  resetB.addEventListener('click', restart);
  let deb = 0;
  input.addEventListener('input', () => { clearTimeout(deb); deb = setTimeout(() => { if (alive) restart(); }, 350); });

  function draw() {
    queueEl.textContent = '';
    queue.forEach((n, i) => queueEl.append(h('span', 'chip' + (i < 2 && queue.length > 1 ? ' next' : ''), n.sym != null ? `${show(n.sym)} ${n.w}` : `group ${n.w}`)));
    drawForest();
    mergeB.disabled = allB.disabled = queue.length < 2;
  }
  function drawForest() {
    treeEl.textContent = '';
    if (!queue.length) return;
    const DX = 30, DY = 44, R = 12;
    let slot = 0, maxD = 0;
    const pos = new Map();
    const done = queue.length === 1;
    function place(n, d) {
      maxD = Math.max(maxD, d);
      if (n.sym != null) { pos.set(n, { x: slot++ * DX + DX / 2 + 6, y: d * DY + R + 8 }); return; }
      place(n.left, d + 1); place(n.right, d + 1);
      const L = pos.get(n.left), Rt = pos.get(n.right);
      pos.set(n, { x: (L.x + Rt.x) / 2, y: d * DY + R + 8 });
    }
    queue.forEach(r => place(r, 0));
    const W = Math.max(slot * DX + 12, 300), H = (maxD + 1) * DY + 26;
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': 'Huffman forest' });
    const edges = s('g'), nodes = s('g');
    const nextTwo = queue.length > 1 ? queue.slice(0, 2) : [];
    function drawNode(n) {
      const p = pos.get(n);
      if (n.sym == null) {
        for (const [c, bit] of [[n.left, '0'], [n.right, '1']]) {
          const q = pos.get(c);
          edges.append(s('line', { x1: p.x, y1: p.y, x2: q.x, y2: q.y, style: 'stroke:var(--muted);stroke-width:1.5' }));
          if (done) edges.append(s('text', { x: (p.x + q.x) / 2 + (bit === '0' ? -7 : 7), y: (p.y + q.y) / 2, 'text-anchor': 'middle', style: 'font:600 11px system-ui,sans-serif;fill:var(--accent)' }, bit));
          drawNode(c);
        }
      }
      const hot = n === lastMade, next = nextTwo.includes(n);
      const leaf = n.sym != null;
      nodes.append(s('circle', { cx: p.x, cy: p.y, r: R, style: `fill:${leaf ? 'var(--surface)' : 'var(--accent-soft)'};stroke:${next ? 'var(--warn)' : hot ? 'var(--accent)' : 'var(--border)'};stroke-width:${next || hot ? 3 : 1.5}` }));
      nodes.append(s('text', { x: p.x, y: p.y + 4, 'text-anchor': 'middle', style: `font:${leaf ? '600 13px' : '11px'} ui-monospace,monospace;fill:var(--text)` }, leaf ? show(n.sym) : String(n.w)));
      if (leaf) nodes.append(s('text', { x: p.x, y: p.y + R + 11, 'text-anchor': 'middle', style: 'font:10px system-ui,sans-serif;fill:var(--muted)' }, String(n.w)));
    }
    queue.forEach(drawNode);
    svg.append(edges, nodes);
    treeEl.append(svg);
  }

  function finish() {
    const c = codes(queue[0]);
    const counts = leaves(msg).sort(byWeight).reverse();
    let bits = 0; for (const ch of msg) bits += c.get(ch).length;
    const ascii = msg.length * 8, saved = 1 - bits / ascii;
    let H = 0; for (const l of counts) { const p = l.w / msg.length; H -= p * Math.log2(p); }
    results.hidden = false; results.textContent = '';
    const sum = h('div', 'hf-sum');
    for (const [lab, val] of [['bits as ASCII', String(ascii)], ['bits with Huffman', String(bits)], ['saved', `${(saved * 100).toFixed(0)}%`]]) {
      const d = h('div', 'hf-stat'); d.append(h('b', '', val), document.createTextNode(lab)); sum.append(d);
    }
    const bar = h('div', 'hf-bar'); const fill = h('i'); bar.append(fill); fill.style.width = '100%';
    clearTimeout(barT); barT = setTimeout(() => { barT = 0; if (alive) fill.style.width = `${(bits / ascii * 100).toFixed(1)}%`; }, 30);
    const tw = h('div', 'hf-tablewrap'), table = h('table'), thead = h('tr');
    ['Symbol', 'Count', 'Code', 'Bits used'].forEach(t => thead.append(h('th', '', t)));
    table.append(thead);
    counts.forEach(l => { const tr = h('tr'); tr.append(h('td', 'mono', show(l.sym)), h('td', '', String(l.w)), h('td', 'mono', c.get(l.sym)), h('td', '', String(l.w * c.get(l.sym).length))); table.append(tr); });
    tw.append(table);
    const enc = h('div', 'hf-bits');
    let shown = 0;
    for (const ch of msg) { if (shown++ >= 40) { enc.append(document.createTextNode('...')); break; } const sp = h('span', '', c.get(ch)); sp.title = show(ch); enc.append(sp); }
    const avg = bits / msg.length;
    results.append(sum, bar, h('div', 'muted', `Average ${avg.toFixed(2)} bits per character. Shannon's entropy says no code can beat ${H.toFixed(2)} on average for these letter counts.`), tw, h('strong', '', 'The start of your message, encoded'), enc);
    if (queue.length === 1 && nLeaves > 1) say(`Done. Read each code from the top: left is 0, right is 1. Common symbols sit near the top with short codes. ${counts[0] ? `"${show(counts[0].sym)}" appears ${counts[0].w} times and gets the code ${c.get(counts[0].sym)}.` : ''}`,
      'No code is the start of another code, so the bits can be decoded without any separators.');
    if (msg.length >= 20) {
      if (saved >= 0.4 && !goals.forty) goals.forty = true;
      if (saved >= 0.7 && nLeaves >= 3 && !goals.seventy) goals.seventy = true;
    }
    renderGoals();
  }

  function renderGoals() {
    goal.textContent = '';
    goal.append(h('strong', '', 'Goals'));
    const ul = h('ul');
    [[goals.manual >= 3, `Do 3 merges yourself, one at a time (${Math.min(goals.manual, 3)}/3)`],
      [goals.forty, 'Save at least 40% on a message of 20+ characters'],
      [goals.seventy, 'Crush it: save 70% or more on a message of 20+ characters with at least 3 different symbols']]
      .forEach(([ok, t]) => ul.append(h('li', ok ? 'ok' : '', (ok ? 'Done: ' : '') + t)));
    goal.append(ul);
    if (goals.manual >= 3 && goals.forty && goals.seventy && !doneCalled) {
      doneCalled = true; win.hidden = false;
      win.textContent = 'Compressed! The trick you found is the heart of all compression: the more predictable a message is, the fewer bits it needs. Random-looking text barely shrinks, repetitive text shrinks a lot.';
      ctx.done && ctx.done();
    }
  }

  restart(); renderGoals();
  return () => { alive = false; stopAuto(); clearTimeout(deb); clearTimeout(barT); box.remove(); };
}
