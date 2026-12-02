// Packet journey: send a message across a mini internet. DNS lookup, packets, hop-by-hop routing with TTL,
// cut cables mid-flight, zap packets and watch TCP retransmit. Goal: deliver 3 messages.
export const meta = { id: 'packet-journey', title: 'Packet journey' };

const NS = 'http://www.w3.org/2000/svg';
const RM = () => document.documentElement.classList.contains('reduce-motion');

const NODES = [
  { k: 'you', label: 'You', x: 26, y: 135, host: true },      // 0
  { k: 'dns', label: 'DNS', x: 84, y: 36, host: true },       // 1
  { k: 'R1', label: 'R1', x: 88, y: 135 },                    // 2
  { k: 'R2', label: 'R2', x: 152, y: 74 },                    // 3
  { k: 'R3', label: 'R3', x: 152, y: 198 },                   // 4
  { k: 'R4', label: 'R4', x: 232, y: 74 },                    // 5
  { k: 'R5', label: 'R5', x: 232, y: 198 },                   // 6
  { k: 'R6', label: 'R6', x: 292, y: 136 },                   // 7
  { k: 'cats', label: 'cats', x: 336, y: 136, host: true },   // 8
  { k: 'news', label: 'news', x: 300, y: 28, host: true },    // 9
  { k: 'games', label: 'games', x: 300, y: 246, host: true }, // 10
];
const EDGES = [[0, 2], [1, 3], [2, 3], [2, 4], [3, 4], [3, 5], [4, 6], [5, 6], [3, 6], [5, 7], [6, 7], [7, 8], [5, 9], [6, 10]];
const DESTS = {
  cats: { node: 8, name: 'cats.example', ip: '203.0.113.7', chunks: ['SEND ', 'MORE ', 'CAT ', 'PICS'] },
  news: { node: 9, name: 'news.example', ip: '198.51.100.24', chunks: ['HOLD ', 'THE ', 'FRONT ', 'PAGE'] },
  games: { node: 10, name: 'games.example', ip: '192.0.2.80', chunks: ['GOOD ', 'GAME, ', 'WELL ', 'PLAYED'] },
};
const SEG_COL = ['var(--accent)', 'var(--good)', 'var(--warn)', 'var(--bad)'];
const DISASTERS = ['A digger just sliced through', 'A squirrel chewed through', 'A power cut knocked out', 'A typo in a router config took down'];
const HOP = 700, RTO = 5200, CONVERGE = 1600, GAP = 450, TTL0 = 8, GOAL = 3;

const ADJ = NODES.map(() => []);
EDGES.forEach(([a, b], i) => { ADJ[a].push([b, i]); ADJ[b].push([a, i]); });
const cuttable = i => !NODES[EDGES[i][0]].host && !NODES[EDGES[i][1]].host;
const edgeBetween = (a, b) => EDGES.findIndex(([x, y]) => (x === a && y === b) || (x === b && y === a));

// Shortest-path next hop toward dst, ignoring cut edges. Hosts never forward traffic.
function nextHop(from, dst, cuts) {
  const dist = NODES.map(() => Infinity);
  dist[dst] = 0;
  const q = [dst];
  while (q.length) {
    const n = q.shift();
    if (n !== dst && NODES[n].host) continue;
    for (const [m, e] of ADJ[n]) if (!cuts.has(e) && dist[m] === Infinity) { dist[m] = dist[n] + 1; q.push(m); }
  }
  if (dist[from] === Infinity) return -1;
  let best = -1;
  for (const [m, e] of ADJ[from]) if (!cuts.has(e) && dist[m] === dist[from] - 1 && (m === dst || !NODES[m].host)) { best = m; break; }
  return best;
}
function pathOf(from, dst, cuts) {
  const p = [from];
  let n = from, guard = 0;
  while (n !== dst && guard++ < 20) { n = nextHop(n, dst, cuts); if (n < 0) return null; p.push(n); }
  return p;
}

const CSS = `
.pj .pj-top{display:flex;flex-wrap:wrap;gap:.4rem;align-items:center}
.pj .pj-stat{font-size:.8rem;padding:.15rem .6rem;border-radius:999px;background:var(--surface-2)}
.pj .pj-stat b{font-variant-numeric:tabular-nums}
.pj .pj-goal{background:var(--accent-soft);color:var(--accent);font-weight:600}
.pj .pj-say{background:var(--surface-2);border-radius:var(--radius);padding:.65rem .85rem;min-height:4.4rem;font-size:.92rem;border-left:4px solid var(--accent);transition:border-color .3s}
.pj .pj-say.bad{border-left-color:var(--bad)}.pj .pj-say.good{border-left-color:var(--good)}
.pj .pj-say p{margin:0}
.pj svg{width:100%;max-width:520px;display:block;margin:0 auto;touch-action:manipulation;user-select:none;-webkit-user-select:none}
.pj .pj-edge{cursor:pointer}
.pj .pj-segs{display:grid;grid-template-columns:repeat(4,1fr);gap:.35rem}
.pj .pj-seg{border:1px solid var(--border);border-top-width:4px;border-radius:10px;padding:.3rem .35rem;font-size:.72rem;background:var(--surface);min-height:3.6rem;transition:background .3s}
.pj .pj-seg b{display:block;font-family:var(--mono);font-size:.8rem;white-space:pre}
.pj .pj-seg.ack{background:color-mix(in srgb,var(--good) 14%,var(--surface))}
.pj .pj-seg.lost{background:color-mix(in srgb,var(--bad) 12%,var(--surface))}
.pj .pj-recv{font-family:var(--mono);font-size:1.05rem;letter-spacing:.04em;text-align:center;padding:.5rem;border:1px dashed var(--border);border-radius:var(--radius);min-height:2.8rem;white-space:pre-wrap}
.pj .pj-recv .gap{color:var(--muted)}
.pj .pj-recv.whole{border-style:solid;border-color:var(--good);color:var(--good);font-weight:700;animation:pj-pop .5s ease}
.pj .pj-dests{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,140px),1fr));gap:.4rem}
.pj .pj-dests .btn{flex-direction:column;gap:0;line-height:1.25}
.pj .pj-dests small{color:var(--muted);font-size:.72rem}
.pj .pj-small{font-size:.8rem}
.pj .pj-end{text-align:center;border:2px solid var(--good);border-radius:var(--radius);padding:1rem;animation:pj-pop .5s ease}
.pj .pj-end h3{margin:.2rem 0}
@keyframes pj-pop{0%{transform:scale(.92);opacity:.3}60%{transform:scale(1.03)}100%{transform:scale(1);opacity:1}}
`;

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function sv(tag, attrs) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }

export function mount(root, ctx = {}) {
  const box = el('div', 'pj stack');
  const style = el('style'); style.textContent = CSS; box.append(style);

  // ---------- DOM
  const top = el('div', 'pj-top');
  const sGoal = el('span', 'pj-stat pj-goal'), sLost = el('span', 'pj-stat'), sRetx = el('span', 'pj-stat'), sCut = el('span', 'pj-stat');
  top.append(sGoal, sLost, sRetx, sCut);
  const say = el('div', 'pj-say'); const sayP = el('p'); say.append(sayP);
  const svg = sv('svg', { viewBox: '0 0 362 272', role: 'img', 'aria-label': 'A small network of routers between you and three servers' });
  const gEdges = sv('g'), gNodes = sv('g'), gFx = sv('g'), gPk = sv('g');
  svg.append(gEdges, gNodes, gFx, gPk);
  const tip = el('div', 'muted pj-small', 'Tap a cable between two routers to cut it (tap again to repair). Tap a flying packet to zap it.');
  const ctrl = el('div', 'stack');
  const segsBox = el('div', 'pj-segs');
  const recv = el('div', 'pj-recv');
  box.append(top, say, svg, tip, ctrl, segsBox, recv);
  root.append(box);

  // ---------- state
  let alive = true, raf = 0, lastT = 0, now = 0, finished = false, uiDirty = true, lastUi = 0;
  let phase = 'pick', dest = null, delivered = 0, dnsCache = {};
  let cuts = new Set(), table = new Set(), tableAt = 0;
  let packets = [], fx = [], timers = [], segs = [], got = [];
  let lost = 0, retx = 0, failures = 0, msgFailures = 0, chaosAt = 0, chaosDone = true, dnsSentAt = 0, pid = 0;

  const later = (ms, fn) => { timers.push({ at: now + ms, fn }); kick(); };
  function speak(text, tone) { sayP.textContent = text; say.className = 'pj-say' + (tone ? ' ' + tone : ''); }

  // ---------- drawing
  function drawEdges() {
    gEdges.textContent = '';
    EDGES.forEach(([a, b], i) => {
      const A = NODES[a], B = NODES[b], cut = cuts.has(i);
      const g = sv('g', { class: cuttable(i) ? 'pj-edge' : '', 'data-e': cuttable(i) ? String(i) : '' });
      if (cuttable(i)) g.append(sv('line', { x1: A.x, y1: A.y, x2: B.x, y2: B.y, style: 'stroke:transparent;stroke-width:20' }));
      g.append(sv('line', { x1: A.x, y1: A.y, x2: B.x, y2: B.y, style: `stroke:${cut ? 'var(--bad)' : 'var(--muted)'};stroke-width:${cut ? 2 : 2.5};opacity:${cut ? 0.8 : 0.55}`, 'stroke-dasharray': cut ? '4 5' : '' }));
      if (cut) {
        const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
        g.append(sv('path', { d: `M${mx - 6} ${my - 6}L${mx + 6} ${my + 6}M${mx + 6} ${my - 6}L${mx - 6} ${my + 6}`, style: 'stroke:var(--bad);stroke-width:3;stroke-linecap:round' }));
      }
      gEdges.append(g);
    });
  }
  function drawNodes() {
    gNodes.textContent = '';
    NODES.forEach((n, i) => {
      const isDest = dest && DESTS[dest].node === i;
      const g = sv('g', {});
      if (n.host) {
        g.append(sv('rect', { x: n.x - 22, y: n.y - 12, width: 44, height: 24, rx: 7, style: `fill:${isDest ? 'var(--accent-soft)' : 'var(--surface)'};stroke:${isDest ? 'var(--accent)' : 'var(--border)'};stroke-width:${isDest ? 2.5 : 1.5}` }));
      } else {
        g.append(sv('circle', { cx: n.x, cy: n.y, r: 15, style: 'fill:var(--surface-2);stroke:var(--muted);stroke-width:1.5' }));
      }
      const t = sv('text', { x: n.x, y: n.y + 4, 'text-anchor': 'middle', style: `fill:var(--text);font-size:${n.host ? 11 : 10.5}px;font-weight:600;pointer-events:none` });
      t.textContent = n.label; g.append(t);
      gNodes.append(g);
    });
  }
  function pos(p) {
    const A = NODES[p.from], B = NODES[p.to];
    const t = RM() ? 0 : Math.min(1, p.t);
    const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    return [A.x + (B.x - A.x) * e, A.y + (B.y - A.y) * e];
  }
  function drawPackets() {
    gPk.textContent = '';
    for (const p of packets) {
      const [x, y] = pos(p);
      const g = sv('g', { 'data-p': String(p.id), style: 'cursor:pointer' });
      g.append(sv('circle', { cx: x, cy: y, r: 16, style: 'fill:transparent' }));
      const col = p.kind === 'data' ? SEG_COL[p.seg] : 'var(--text)';
      g.append(sv('circle', { cx: x, cy: y, r: 9, style: `fill:${col};stroke:var(--surface);stroke-width:2` }));
      const t = sv('text', { x, y: y + 3.5, 'text-anchor': 'middle', style: 'fill:var(--surface);font-size:10px;font-weight:700;pointer-events:none' });
      t.textContent = p.kind === 'data' ? String(p.seg + 1) : p.kind === 'dnsq' ? '?' : '!';
      g.append(t);
      const tt = sv('text', { x, y: y - 12, 'text-anchor': 'middle', style: `fill:${p.ttl <= 2 ? 'var(--bad)' : 'var(--muted)'};font-size:8.5px;font-family:var(--mono);pointer-events:none` });
      tt.textContent = 'ttl ' + p.ttl; g.append(tt);
      gPk.append(g);
    }
  }
  function drawFx() {
    gFx.textContent = '';
    fx = fx.filter(f => now - f.t0 < f.dur);
    for (const f of fx) {
      const k = (now - f.t0) / f.dur;
      if (f.kind === 'ring') gFx.append(sv('circle', { cx: f.x, cy: f.y, r: 8 + 22 * k, style: `fill:none;stroke:${f.col};stroke-width:${3 * (1 - k) + 0.5};opacity:${1 - k}` }));
      const t = sv('text', { x: f.x, y: f.y - 16 - 14 * k, 'text-anchor': 'middle', style: `fill:${f.col};font-size:10px;font-weight:700;opacity:${1 - k * k};pointer-events:none` });
      t.textContent = f.text || ''; gFx.append(t);
    }
  }
  function boom(x, y, col, text) { fx.push({ x, y, col, text, t0: now, dur: RM() ? 900 : 1100, kind: RM() ? 'text' : 'ring' }); }

  function drawStats() {
    sGoal.innerHTML = `Delivered <b>${delivered}</b>/${GOAL}`;
    sLost.innerHTML = `Lost <b>${lost}</b>`;
    sRetx.innerHTML = `Retransmits <b>${retx}</b>`;
    sCut.innerHTML = `Cables cut in flight <b>${failures}</b>`;
  }
  function drawSegs() {
    segsBox.textContent = '';
    if (!segs.length) { segsBox.style.display = 'none'; return; }
    segsBox.style.display = '';
    segs.forEach((s, i) => {
      const d = el('div', 'pj-seg' + (s.acked ? ' ack' : s.lostFlag ? ' lost' : ''));
      d.style.borderTopColor = SEG_COL[i];
      d.append(el('span', 'muted', `seq ${i + 1}`), el('b', '', JSON.stringify(s.text).slice(1, -1)));
      let st;
      if (s.acked) st = 'ACK';
      else if (!s.sends) st = 'queued';
      else {
        const left = Math.max(0, (s.last + RTO - now) / 1000);
        st = s.lostFlag ? `lost, resend ${left.toFixed(1)}s` : `in flight (${left.toFixed(1)}s)`;
      }
      d.append(el('div', s.acked ? 'good' : s.lostFlag ? 'bad' : 'muted', st));
      segsBox.append(d);
    });
  }
  function drawRecv() {
    recv.className = 'pj-recv';
    if (!segs.length) { recv.style.display = 'none'; return; }
    recv.style.display = '';
    recv.textContent = '';
    const whole = got.length && got.every(Boolean);
    if (whole) recv.classList.add('whole');
    recv.append(el('div', 'muted pj-small', whole ? 'Reassembled at ' + DESTS[dest].name : 'Receiver buffer (in sequence order)'));
    segs.forEach((s, i) => recv.append(got[i] ? document.createTextNode(s.text) : el('span', 'gap', '_'.repeat(Math.max(2, s.text.trim().length)) + ' ')));
  }

  function drawCtrl() {
    ctrl.textContent = '';
    if (phase === 'pick') {
      ctrl.append(el('div', 'muted pj-small', delivered === 0 ? 'Pick where to send your first message:' : 'Pick the next destination:'));
      const g = el('div', 'pj-dests');
      for (const k of Object.keys(DESTS)) {
        const b = el('button', 'btn'); b.dataset.dest = k;
        b.append(el('span', '', DESTS[k].name), el('small', '', `"${DESTS[k].chunks.join('')}"`));
        g.append(b);
      }
      ctrl.append(g);
    } else if (phase === 'dns' || phase === 'send' || phase === 'split') {
      const r = el('div', 'row');
      const z = el('button', 'btn', 'Zap a packet'); z.dataset.act = 'zap';
      const fix = el('button', 'btn ghost', 'Repair all cables'); fix.dataset.act = 'fix';
      r.append(z, fix); ctrl.append(r);
    } else if (phase === 'delivered') {
      const b = el('button', 'btn primary', 'Send another message'); b.dataset.act = 'next';
      ctrl.append(b);
    } else if (phase === 'finished') {
      const d = el('div', 'pj-end');
      d.append(el('div', 'muted pj-small', 'Mission complete'), el('h3', '', `${GOAL} messages delivered`),
        el('p', 'pj-small', `${failures} cable${failures === 1 ? '' : 's'} failed while packets were flying, ${lost} packet${lost === 1 ? ' was' : 's were'} lost, and TCP quietly resent ${retx}. Every message still arrived whole and in order. That is the internet's trick: an unreliable network plus a reliable protocol on the ends.`));
      const b = el('button', 'btn primary', 'Play again'); b.dataset.act = 'again';
      d.append(b); ctrl.append(d);
    }
  }
  function renderAll() { drawEdges(); drawNodes(); drawCtrl(); drawStats(); drawSegs(); drawRecv(); drawPackets(); drawFx(); }

  // ---------- network logic
  function spawn(kind, from, dst, seg) {
    const to = nextHop(from, dst, table);
    if (to < 0) { speak('No route at all right now: the network is split in two. Repair a cable.', 'bad'); return null; }
    const p = { id: ++pid, kind, from, to, dst, seg, t: 0, ttl: TTL0 };
    packets.push(p);
    kick();
    return p;
  }
  function drop(p, why) {
    packets = packets.filter(q => q !== p);
    const [x, y] = pos(p);
    boom(x, y, 'var(--bad)', why);
    if (p.kind === 'data') { lost++; const s = segs[p.seg]; if (s && !s.acked && !packets.some(q => q.kind === 'data' && q.seg === p.seg)) s.lostFlag = true; }
    uiDirty = true;
  }
  function arrive(p) {
    const n = p.to;
    p.from = n; p.t = 0;
    if (n === p.dst) {
      packets = packets.filter(q => q !== p);
      const N = NODES[n];
      if (p.kind === 'dnsq') { boom(N.x, N.y, 'var(--accent)', 'lookup'); spawn('dnsr', n, 0); }
      else if (p.kind === 'dnsr') { if (phase === 'dns') resolved(); }
      else if (p.kind === 'data') {
        if (!got[p.seg]) {
          got[p.seg] = true; segs[p.seg].acked = true; segs[p.seg].lostFlag = false;
          boom(N.x, N.y, 'var(--good)', 'ACK ' + (p.seg + 1));
          const order = got.filter(Boolean).length;
          if (got.every(Boolean)) messageDone();
          else if (!got.slice(0, p.seg).every(Boolean)) speak(`Packet ${p.seg + 1} arrived before an earlier one. TCP holds it in the buffer and waits; sequence numbers put everything back in order.`);
          else if (order === 1) speak('First packet in. The receiver sends an ACK ("got it") for each one. No ACK in time means the sender tries again.');
        } else boom(N.x, N.y, 'var(--muted)', 'duplicate');
      }
      uiDirty = true;
      return;
    }
    p.ttl--;
    if (p.ttl <= 0) { drop(p, 'TTL 0'); speak('A packet ran out of TTL (time to live) and was thrown away. TTL stops lost packets from circling the internet forever.', 'bad'); return; }
    const nx = nextHop(n, p.dst, table);
    if (nx < 0) { drop(p, 'no route'); speak(`${NODES[n].label} has no route to the destination, so it drops the packet.`, 'bad'); return; }
    const e = edgeBetween(n, nx);
    if (cuts.has(e)) {
      drop(p, 'link down');
      speak(`${NODES[n].label} sent a packet down a dead cable: its routing table has not caught up yet. Routers tell each other about failures, but that takes a moment.`, 'bad');
      return;
    }
    p.to = nx;
  }

  function resolved() {
    dnsCache[dest] = true;
    const D = DESTS[dest];
    speak(`DNS says ${D.name} lives at ${D.ip}. Now your message is chopped into 4 numbered packets. Each one finds its own way.`);
    phase = 'split';
    startSegments();
  }
  function startSegments() {
    const D = DESTS[dest];
    segs = D.chunks.map(text => ({ text, sends: 0, last: 0, acked: false, lostFlag: false, at: 0 }));
    got = segs.map(() => false);
    segs.forEach((s, i) => { s.at = now + 700 + i * GAP; });
    chaosDone = delivered === 0; // first message: the learner is invited to cut a cable themselves
    chaosAt = now + 700 + GAP + HOP * 1.6;
    uiDirty = true;
    later(700, () => { if (phase === 'split') { phase = 'send'; uiDirty = true; } });
    if (delivered === 0) later(700 + GAP * 2, () => { if (phase === 'send' && !msgFailures) speak('Try it: while the packets fly, tap a cable on their path to cut it. Or tap a packet to zap it.'); });
  }
  function messageDone() {
    delivered++;
    packets = packets.filter(q => q.kind !== 'data');
    const D = DESTS[dest];
    if (delivered >= GOAL) {
      phase = 'finished';
      speak(`"${D.chunks.join('')}" arrived at ${D.name}. All ${GOAL} messages delivered!`, 'good');
      if (!finished) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } }
    } else {
      phase = 'delivered';
      speak(`Delivered! "${D.chunks.join('')}" reached ${D.name}${msgFailures ? ' even though a cable died on the way' : ''}. ${delivered === 1 ? 'Next time, expect trouble.' : 'One to go.'}`, 'good');
    }
    uiDirty = true;
  }

  function cutEdge(i, who) {
    if (cuts.has(i)) { cuts.delete(i); }
    else {
      cuts.add(i);
      if (phase === 'dns' || phase === 'send' || phase === 'split') { failures++; msgFailures++; }
      const [a, b] = EDGES[i];
      for (const p of packets.slice()) if ((p.from === a && p.to === b) || (p.from === b && p.to === a)) drop(p, 'cable cut');
      if (who) speak(`${who} the ${NODES[a].label}-${NODES[b].label} cable! Watch the routers reroute once they hear about it.`, 'bad');
      else speak(`You cut ${NODES[a].label}-${NODES[b].label}. Packets heading for it will be lost until the routers update their tables (about ${(CONVERGE / 1000).toFixed(1)}s).`, 'bad');
    }
    tableAt = now + CONVERGE;
    uiDirty = true; drawEdges(); kick();
  }
  function chaos() {
    chaosDone = true;
    const p = packets.find(q => q.kind === 'data');
    if (!p) return;
    const path = pathOf(p.to, p.dst, cuts);
    if (!path) return;
    for (let k = 0; k < path.length - 1; k++) {
      const e = edgeBetween(path[k], path[k + 1]);
      if (!cuttable(e)) continue;
      const test = new Set(cuts); test.add(e);
      if (pathOf(0, p.dst, test)) { cutEdge(e, DISASTERS[(delivered + failures) % DISASTERS.length]); return; }
    }
  }
  function zap(p) {
    if (!p) return;
    drop(p, 'zapped');
    speak(`Packet ${p.kind === 'data' ? p.seg + 1 : ''} got corrupted by electrical noise, failed its checksum, and was discarded. The sender will notice the missing ACK and resend it.`, 'bad');
  }

  function choose(k) {
    dest = k; phase = 'dns'; segs = []; got = []; msgFailures = 0;
    if (cuts.size) { cuts.clear(); table.clear(); tableAt = 0; }
    drawNodes();
    const D = DESTS[k];
    if (dnsCache[k]) {
      speak(`Your computer remembers ${D.name} is at ${D.ip} (DNS answers are cached), so it skips the lookup.`);
      phase = 'split'; startSegments();
    } else {
      speak(`Computers route by number, not name. First your computer asks a DNS server: "where is ${D.name}?" Watch the ? packet.`);
      dnsSentAt = now; spawn('dnsq', 0, 1);
    }
    uiDirty = true;
  }
  function reset() {
    packets = []; fx = []; timers = []; segs = []; got = []; cuts.clear(); table.clear(); tableAt = 0;
    delivered = 0; lost = 0; retx = 0; failures = 0; dnsCache = {}; dest = null; phase = 'pick';
    speak('Your mission: deliver 3 messages across this little internet. Cables will fail. Packets will get lost. Pick a destination to start.');
    uiDirty = true; renderAll();
  }

  // ---------- loop
  function loop(t) {
    raf = 0;
    if (!alive) return;
    const dt = lastT ? Math.min(60, t - lastT) : 16;
    lastT = t; now += dt;
    if (tableAt && now >= tableAt) {
      tableAt = 0; table = new Set(cuts);
      if (phase === 'send' || phase === 'dns') speak('Routers have swapped notes and updated their tables. New packets now take a detour around the broken cable.');
    }
    timers = timers.filter(tm => { if (now >= tm.at) { tm.fn(); return false; } return true; });
    for (const p of packets.slice()) { p.t += dt / HOP; if (p.t >= 1) arrive(p); }
    if (phase === 'dns' && !packets.length && now - dnsSentAt > RTO) {
      dnsSentAt = now; speak('No DNS answer came back, so your computer asks again.'); spawn('dnsq', 0, 1);
    }
    if (phase === 'send') {
      segs.forEach((s, i) => {
        if (s.acked) return;
        if (!s.sends && now >= s.at) { s.sends = 1; s.last = now; spawn('data', 0, DESTS[dest].node, i); uiDirty = true; }
        else if (s.sends && now - s.last > RTO) {
          s.sends++; s.last = now; s.lostFlag = false; retx++;
          spawn('data', 0, DESTS[dest].node, i);
          speak(`No ACK for packet ${i + 1}, so TCP sends it again. You never have to notice.`);
          uiDirty = true;
        }
      });
      if (!chaosDone && now >= chaosAt) chaos();
    }
    if (uiDirty || now - lastUi > 150) { drawStats(); drawSegs(); drawRecv(); lastUi = now; }
    if (uiDirty && (phase !== prevPhase)) { drawCtrl(); prevPhase = phase; }
    uiDirty = false;
    drawPackets(); drawFx();
    const busy = packets.length || fx.length || timers.length || tableAt || phase === 'send' || phase === 'dns';
    if (busy) raf = requestAnimationFrame(loop); else lastT = 0;
  }
  let prevPhase = 'pick';
  function kick() { if (!raf && alive) raf = requestAnimationFrame(loop); }

  // ---------- input
  const onClick = e => {
    const b = e.target.closest('button');
    if (!b || !box.contains(b)) return;
    if (b.dataset.dest) choose(b.dataset.dest);
    else if (b.dataset.act === 'zap') {
      const flying = packets.filter(p => p.kind === 'data');
      if (flying.length) zap(flying[Math.floor(Math.random() * flying.length)]);
      else speak('No data packets in the air right now. Wait for the next one to launch.');
    } else if (b.dataset.act === 'fix') { cuts.clear(); tableAt = now + CONVERGE; drawEdges(); speak('Cables repaired. Routers will notice shortly.'); }
    else if (b.dataset.act === 'next') { phase = 'pick'; segs = []; got = []; dest = null; drawNodes(); speak('Pick the next destination. Keep an eye on the cables.'); }
    else if (b.dataset.act === 'again') reset();
    uiDirty = true; drawCtrl(); prevPhase = phase; drawStats(); drawSegs(); drawRecv(); kick();
  };
  const onDown = e => {
    const g = e.target.closest && e.target.closest('[data-p]');
    if (g) { const p = packets.find(q => q.id === Number(g.dataset.p)); if (p) { zap(p); e.preventDefault(); kick(); } return; }
  };
  const onUp = e => {
    const g = e.target.closest && e.target.closest('[data-e]');
    if (g && g.dataset.e !== '') cutEdge(Number(g.dataset.e));
  };
  box.addEventListener('click', onClick);
  svg.addEventListener('pointerdown', onDown);
  svg.addEventListener('pointerup', onUp);

  reset();

  return () => {
    alive = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0; timers = []; packets = [];
    box.removeEventListener('click', onClick);
    svg.removeEventListener('pointerdown', onDown);
    svg.removeEventListener('pointerup', onUp);
    box.remove();
  };
}
