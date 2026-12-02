// Raft leader election: five servers, randomised election timeouts, votes, terms and heartbeats.
// Crash servers or split the network and find out why a majority matters.
export const meta = { id: 'raft-election', title: 'Raft leader election' };

const NS = 'http://www.w3.org/2000/svg';
const RM = () => document.documentElement.classList.contains('reduce-motion');
const N = 5, MAJ = 3;
const T_MIN = 3000, T_SPAN = 3000, HB = 1100, MSG = 800;
const CX = 170, CY = 150, RAD = 102;
const POS = Array.from({ length: N }, (_, i) => { const a = (-90 + i * 72) * Math.PI / 180; return [CX + RAD * Math.cos(a), CY + RAD * Math.sin(a)]; });

const CSS = `
.rf .rf-mission{background:var(--surface-2);border-radius:var(--radius);padding:.6rem .85rem;font-size:.9rem;border-left:4px solid var(--accent)}
.rf .rf-mission p{margin:0}
.rf .rf-mission.win{border-left-color:var(--good);animation:rf-pop .45s ease}
.rf .rf-dots{display:flex;gap:.35rem;align-items:center;font-size:.75rem;color:var(--muted);margin-bottom:.2rem}
.rf .rf-dots i{width:.7rem;height:.7rem;border-radius:50%;background:var(--border);display:inline-block}
.rf .rf-dots i.on{background:var(--good)}.rf .rf-dots i.cur{background:var(--accent)}
.rf svg{width:100%;max-width:440px;display:block;margin:0 auto;touch-action:manipulation;user-select:none;-webkit-user-select:none}
.rf .rf-node{cursor:pointer}
.rf .rf-mode{display:grid;grid-template-columns:1fr 1fr;border:1px solid var(--border);border-radius:12px;overflow:hidden}
.rf .rf-mode button{font:inherit;font-size:.88rem;min-height:46px;border:0;background:var(--surface);color:var(--muted);cursor:pointer;touch-action:manipulation}
.rf .rf-mode button.on{background:var(--accent-soft);color:var(--accent);font-weight:700}
.rf .rf-status{display:flex;flex-wrap:wrap;gap:.35rem;font-size:.78rem}
.rf .rf-status span{padding:.15rem .55rem;border-radius:999px;background:var(--surface-2)}
.rf .rf-status .ok{background:color-mix(in srgb,var(--good) 18%,var(--surface));color:var(--good);font-weight:600}
.rf .rf-status .no{background:color-mix(in srgb,var(--bad) 14%,var(--surface));color:var(--bad);font-weight:600}
.rf .rf-log{font-size:.8rem;font-family:var(--mono);background:var(--surface-2);border-radius:10px;padding:.45rem .6rem;min-height:6.2rem;display:flex;flex-direction:column;gap:.1rem}
.rf .rf-log div{white-space:normal}
.rf .rf-log div:first-child{color:var(--text);font-weight:600}
.rf .rf-log div:not(:first-child){color:var(--muted)}
.rf .rf-small{font-size:.8rem}
.rf .rf-legend{display:flex;flex-wrap:wrap;gap:.7rem;font-size:.75rem;color:var(--muted);justify-content:center}
.rf .rf-legend i{display:inline-block;width:.75rem;height:.75rem;border-radius:50%;margin-right:.25rem;vertical-align:-1px}
@keyframes rf-pop{0%{transform:scale(.96)}60%{transform:scale(1.02)}100%{transform:scale(1)}}
`;

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function sv(tag, attrs) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }

export function mount(root, ctx = {}) {
  const box = el('div', 'rf stack');
  const style = el('style'); style.textContent = CSS; box.append(style);

  const mission = el('div', 'rf-mission');
  const svg = sv('svg', { viewBox: '0 0 340 300', role: 'img', 'aria-label': 'Five Raft servers in a ring' });
  const gLinks = sv('g'), gMsg = sv('g'), gNodes = sv('g');
  svg.append(gLinks, gNodes, gMsg);
  const legend = el('div', 'rf-legend');
  legend.innerHTML = '<span><i style="background:var(--surface-2);border:1px solid var(--muted)"></i>follower</span><span><i style="background:var(--warn)"></i>candidate</span><span><i style="background:var(--good)"></i>leader</span><span><i style="background:var(--bad)"></i>crashed</span><span>ring = election timer</span>';
  const status = el('div', 'rf-status');
  const modeBox = el('div', 'rf-mode');
  const mCrash = el('button', '', 'Tap = crash / restart'); mCrash.dataset.mode = 'crash';
  const mPart = el('button', '', 'Tap = cut off from network'); mPart.dataset.mode = 'part';
  modeBox.append(mCrash, mPart);
  const row = el('div', 'row');
  const healBtn = el('button', 'btn', 'Heal everything'); healBtn.dataset.act = 'heal';
  const slowBtn = el('button', 'btn ghost', 'Slow motion'); slowBtn.dataset.act = 'slow';
  row.append(healBtn, slowBtn);
  const log = el('div', 'rf-log');
  box.append(mission, status, svg, legend, modeBox, row, log);
  root.append(box);

  let alive = true, raf = 0, lastT = 0, now = 0, speed = 1, mode = 'crash', finished = false;
  let servers = [], msgs = [], logs = [], fx = [];
  let step = 0, crashedLeaderTerm = -1, sawFailedElection = false, noMajSince = 0;
  const rand = () => T_MIN + Math.random() * T_SPAN;

  function reset() {
    servers = Array.from({ length: N }, (_, i) => ({ id: i, state: 'follower', term: 0, votedFor: null, votes: new Set(), timeout: 0, deadline: 0, down: false, side: 0, nextHb: 0, leader: null }));
    servers.forEach(s => resetTimer(s, true));
    msgs = []; logs = []; fx = [];
    say('Five servers, no leader yet. Each one waits a random time for a heartbeat, then gives up and runs for leader.');
  }
  function resetTimer(s, first) { s.timeout = rand() * (first ? 0.8 : 1); s.deadline = now + s.timeout; }
  function say(t) { logs.unshift(t); logs = logs.slice(0, 5); drawLog(); }
  const name = i => 'S' + (i + 1);
  const canTalk = (a, b) => servers[a].side === servers[b].side;
  function groupSizes() { const c = [0, 0]; servers.forEach(s => { if (!s.down) c[s.side]++; }); return c; }
  const majorityPossible = () => Math.max(...groupSizes()) >= MAJ;
  function realLeader() {
    const g = groupSizes();
    return servers.find(s => !s.down && s.state === 'leader' && g[s.side] >= MAJ && !servers.some(o => !o.down && o.side === s.side && o.term > s.term));
  }

  function send(from, to, type, extra) {
    msgs.push(Object.assign({ from, to, type, term: servers[from].term, t0: now, dur: MSG * (0.85 + Math.random() * 0.3) }, extra));
  }
  function broadcast(from, type) { for (let i = 0; i < N; i++) if (i !== from) send(from, i, type); }

  function stepDownIfStale(s, term) {
    if (term > s.term) {
      const was = s.state;
      s.term = term; s.state = 'follower'; s.votedFor = null; s.votes = new Set();
      if (was === 'leader') resetTimer(s);
      if (was === 'leader') say(`${name(s.id)} sees term ${term} and steps down: there is a newer leader.`);
      return true;
    }
    return false;
  }
  function deliver(m) {
    const s = servers[m.to];
    if (s.down) return;
    stepDownIfStale(s, m.term);
    if (m.type === 'vote') {
      const grant = m.term === s.term && (s.votedFor === null || s.votedFor === m.from) && s.state !== 'leader';
      if (grant) { s.votedFor = m.from; resetTimer(s); }
      send(s.id, m.from, 'reply', { granted: grant });
    } else if (m.type === 'reply') {
      if (s.state === 'candidate' && m.term === s.term && m.granted) {
        s.votes.add(m.from);
        if (s.votes.size >= MAJ) {
          s.state = 'leader'; s.leader = s.id; s.nextHb = now;
          say(`${name(s.id)} wins term ${s.term} with ${s.votes.size} of 5 votes and becomes leader.`);
          fx.push({ x: POS[s.id][0], y: POS[s.id][1], t0: now, col: 'var(--good)' });
        }
      }
    } else if (m.type === 'hb') {
      if (m.term >= s.term) {
        if (s.state === 'candidate') say(`${name(s.id)} hears a heartbeat from leader ${name(m.from)} and goes back to follower.`);
        s.state = 'follower'; s.leader = m.from; resetTimer(s);
      } else send(s.id, m.from, 'hbr'); // tell an old leader about the newer term
    }
  }

  function tick(dt) {
    now += dt;
    for (const s of servers) {
      if (s.down) continue;
      if (s.state === 'leader') {
        if (now >= s.nextHb) { s.nextHb = now + HB; broadcast(s.id, 'hb'); }
      } else if (now >= s.deadline) {
        s.term++; s.state = 'candidate'; s.votedFor = s.id; s.votes = new Set([s.id]); resetTimer(s);
        say(`${name(s.id)} timed out: candidate for term ${s.term}, asking for votes.`);
        if (!majorityPossible()) sawFailedElection = true;
        broadcast(s.id, 'vote');
      }
    }
    const keep = [];
    for (const m of msgs) {
      const k = (now - m.t0) / m.dur;
      const cut = !canTalk(m.from, m.to);
      if (cut && k >= 0.5) { if (!RM()) fx.push({ x: (POS[m.from][0] + POS[m.to][0]) / 2, y: (POS[m.from][1] + POS[m.to][1]) / 2, t0: now, col: 'var(--bad)', small: true }); continue; }
      if (k >= 1) { deliver(m); continue; }
      keep.push(m);
    }
    msgs = keep; // replies sent during delivery were appended to the loop above and kept
    fx = fx.filter(f => now - f.t0 < 700);
    checkMissions();
  }

  // ---------- missions
  const MISSIONS = [
    'Watch: wait for the first leader to be elected. Notice the randomised timers: whoever runs out first usually wins.',
    'Crash the leader (tap it). The others stop hearing heartbeats. Watch a new leader take over in a higher term.',
    'Break it: make the cluster unable to elect a leader, using crashes, network cuts, or both.',
    'Heal it: restart servers or reconnect them until a real leader (backed by a majority) is elected again.',
    'All missions done. Keep experimenting: what happens when you cut off just the leader?',
  ];
  function drawMission(win) {
    mission.textContent = '';
    const d = el('div', 'rf-dots');
    for (let i = 0; i < 4; i++) d.append(el('i', i < step ? 'on' : i === step ? 'cur' : ''));
    d.append(document.createTextNode(` ${Math.min(step, 4)}/4 missions`));
    mission.append(d, el('p', '', MISSIONS[step]));
    mission.classList.toggle('win', !!win && !RM());
  }
  function advance(msg) {
    step++;
    say(msg);
    drawMission(true);
    if (step >= 4 && !finished) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } }
  }
  function checkMissions() {
    const L = realLeader();
    if (step === 0 && L) advance(`Mission 1 done: ${name(L.id)} leads term ${L.term}. Its heartbeats keep resetting everyone else's timer.`);
    else if (step === 1 && L && crashedLeaderTerm >= 0 && L.term > crashedLeaderTerm) advance(`Mission 2 done: ${name(L.id)} took over in term ${L.term}. Four servers are still a majority of five.`);
    else if (step === 2 && !majorityPossible() && (sawFailedElection || now - noMajSince > 4000)) {
      const stale = servers.find(s => !s.down && s.state === 'leader');
      advance(stale
        ? `Mission 3 done: ${name(stale.id)} still thinks it is leader, but it can't reach 3 servers, so nothing it does can be committed. Any newcomer would need 3 votes and can't get them. That is Raft refusing to risk two leaders.`
        : 'Mission 3 done: candidates keep asking, but nobody can collect 3 votes. No leader means no writes. That is Raft refusing to risk two leaders.');
    }
    else if (step === 3 && L) advance(`Mission 4 done: a majority can talk again, and ${name(L.id)} leads term ${L.term} with 3 or more servers behind it. The cluster can accept writes again.`);
    if (majorityPossible()) { sawFailedElection = false; noMajSince = now; }
  }

  // ---------- drawing
  const nodeEls = [];
  function buildNodes() {
    gNodes.textContent = '';
    for (let i = 0; i < N; i++) {
      const [x, y] = POS[i];
      const g = sv('g', { class: 'rf-node', 'data-n': String(i) });
      const hit = sv('circle', { cx: x, cy: y, r: 34, style: 'fill:transparent' });
      const halo = sv('circle', { cx: x, cy: y, r: 31, style: 'fill:none;stroke:var(--bad);stroke-width:2', 'stroke-dasharray': '4 4' });
      const track = sv('circle', { cx: x, cy: y, r: 27, style: 'fill:none;stroke:var(--surface-2);stroke-width:4' });
      const timer = sv('circle', { cx: x, cy: y, r: 27, style: 'fill:none;stroke:var(--accent);stroke-width:4;stroke-linecap:round', transform: `rotate(-90 ${x} ${y})` });
      const body = sv('circle', { cx: x, cy: y, r: 22, style: 'stroke-width:1.5' });
      const t1 = sv('text', { x, y: y - 1, 'text-anchor': 'middle', style: 'font-size:13px;font-weight:700;pointer-events:none' });
      const t2 = sv('text', { x, y: y + 12, 'text-anchor': 'middle', style: 'font-size:9px;pointer-events:none' });
      const lab = sv('text', { x, y: y + (y > CY ? 46 : -38), 'text-anchor': 'middle', style: 'font-size:10px;fill:var(--muted);pointer-events:none' });
      g.append(hit, halo, track, timer, body, t1, t2, lab);
      gNodes.append(g);
      nodeEls[i] = { halo, timer, body, t1, t2, lab, track };
    }
  }
  const CIRC = 2 * Math.PI * 27;
  function draw() {
    // links: faint ring of all pairs, cut pairs shown dashed red
    gLinks.textContent = '';
    for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) {
      const cut = !canTalk(a, b) || servers[a].down || servers[b].down;
      gLinks.append(sv('line', { x1: POS[a][0], y1: POS[a][1], x2: POS[b][0], y2: POS[b][1], style: `stroke:${!canTalk(a, b) ? 'var(--bad)' : 'var(--border)'};stroke-width:1.2;opacity:${cut ? 0.35 : 0.9}`, 'stroke-dasharray': !canTalk(a, b) ? '3 5' : '' }));
    }
    const rl = realLeader();
    servers.forEach((s, i) => {
      const e = nodeEls[i];
      const fill = s.down ? 'var(--surface)' : s.state === 'leader' ? 'var(--good)' : s.state === 'candidate' ? 'var(--warn)' : 'var(--surface-2)';
      const txt = s.down ? 'var(--bad)' : s.state === 'follower' ? 'var(--text)' : 'var(--surface)';
      e.body.setAttribute('style', `fill:${fill};stroke:${s.down ? 'var(--bad)' : 'var(--muted)'};stroke-width:1.5`);
      e.t1.setAttribute('style', `font-size:13px;font-weight:700;pointer-events:none;fill:${txt}`);
      e.t2.setAttribute('style', `font-size:9px;pointer-events:none;fill:${txt}`);
      e.t1.textContent = s.down ? 'X' : name(i);
      e.t2.textContent = s.down ? name(i) + ' down' : 'term ' + s.term;
      e.halo.style.display = s.side === 1 ? '' : 'none';
      let frac = 0;
      if (!s.down && s.state !== 'leader') frac = Math.max(0, Math.min(1, (s.deadline - now) / s.timeout));
      e.timer.setAttribute('stroke-dasharray', `${(frac * CIRC).toFixed(1)} ${CIRC.toFixed(1)}`);
      e.timer.style.stroke = frac < 0.25 ? 'var(--bad)' : 'var(--accent)';
      e.track.style.opacity = s.down || s.state === 'leader' ? 0 : 1;
      let lab = '';
      if (s.down) lab = 'crashed';
      else if (s.state === 'leader') lab = rl === s ? 'leader' : 'leader? (no majority)';
      else if (s.state === 'candidate') lab = `candidate: ${s.votes.size} vote${s.votes.size === 1 ? '' : 's'}`;
      else lab = s.votedFor !== null ? `follower (voted ${name(s.votedFor)})` : 'follower';
      if (s.side === 1 && !s.down) lab += ', cut off';
      e.lab.textContent = lab;
    });
    gMsg.textContent = '';
    for (const m of msgs) {
      let k = Math.min(1, (now - m.t0) / m.dur);
      const [x1, y1] = POS[m.from], [x2, y2] = POS[m.to];
      const x = x1 + (x2 - x1) * k, y = y1 + (y2 - y1) * k;
      const col = m.type === 'hb' ? 'var(--good)' : m.type === 'vote' ? 'var(--warn)' : m.type === 'reply' ? (m.granted ? 'var(--accent)' : 'var(--muted)') : 'var(--muted)';
      gMsg.append(sv('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: m.type === 'hb' ? 4 : 5, style: `fill:${col};stroke:var(--surface);stroke-width:1` }));
    }
    for (const f of fx) {
      const k = (now - f.t0) / 700;
      if (RM() && !f.small) continue;
      gMsg.append(sv('circle', { cx: f.x, cy: f.y, r: (f.small ? 3 : 24) + (f.small ? 8 : 20) * k, style: `fill:none;stroke:${f.col};stroke-width:2;opacity:${1 - k}` }));
    }
    drawStatus(rl);
  }
  let lastStatus = '';
  function drawStatus(rl) {
    const g = groupSizes();
    const live = servers.filter(s => !s.down).length;
    const maj = majorityPossible();
    const html = `<span>${live}/5 servers up</span><span>${g[1] ? `network split ${g[0]} | ${g[1]}` : 'network whole'}</span><span class="${maj ? 'ok' : 'no'}">${maj ? 'majority reachable' : 'no majority possible'}</span><span class="${rl ? 'ok' : ''}">${rl ? 'leader ' + name(rl.id) + ', term ' + rl.term : 'no leader'}</span>`;
    if (html !== lastStatus) { status.innerHTML = html; lastStatus = html; }
  }
  function drawLog() {
    log.textContent = '';
    logs.forEach(l => log.append(el('div', '', l)));
  }
  function drawMode() {
    mCrash.classList.toggle('on', mode === 'crash'); mPart.classList.toggle('on', mode === 'part');
    slowBtn.textContent = speed < 1 ? 'Normal speed' : 'Slow motion';
  }

  function loop(t) {
    raf = 0;
    if (!alive) return;
    const dt = lastT ? Math.min(80, t - lastT) : 16; lastT = t;
    tick(dt * speed);
    draw();
    raf = requestAnimationFrame(loop);
  }

  // ---------- input
  let downN = -1;
  const nodeOf = e => { const g = e.target.closest && e.target.closest('[data-n]'); return g ? Number(g.dataset.n) : -1; };
  const onDown = e => { downN = nodeOf(e); };
  const onUp = e => {
    const n = nodeOf(e);
    if (n < 0 || n !== downN) { downN = -1; return; }
    downN = -1;
    const s = servers[n];
    if (mode === 'crash') {
      if (s.down) {
        s.down = false; s.state = 'follower'; s.votes = new Set(); resetTimer(s);
        say(`${name(n)} restarts as a follower. It remembers its term (${s.term}) and vote: Raft saves those to disk.`);
      } else {
        if (s.state === 'leader' && realLeader() === s) crashedLeaderTerm = s.term;
        s.down = true;
        say(`${name(n)} crashed${s.state === 'leader' ? ' (it was the leader!)' : ''}.`);
      }
    } else {
      s.side = 1 - s.side;
      say(s.side ? `${name(n)} is cut off from the others. Messages across the cut are lost.` : `${name(n)} is reconnected.`);
    }
    if (!majorityPossible()) say('Fewer than 3 servers can talk to each other now. Watch what elections do.');
  };
  const onClick = e => {
    const b = e.target.closest('button');
    if (!b || !box.contains(b)) return;
    if (b.dataset.mode) { mode = b.dataset.mode; drawMode(); return; }
    if (b.dataset.act === 'heal') {
      servers.forEach(s => { if (s.down) { s.down = false; s.state = 'follower'; s.votes = new Set(); resetTimer(s); } s.side = 0; });
      say('Everything restarted and reconnected.');
    } else if (b.dataset.act === 'slow') { speed = speed < 1 ? 1 : 0.35; drawMode(); }
  };
  svg.addEventListener('pointerdown', onDown);
  svg.addEventListener('pointerup', onUp);
  box.addEventListener('click', onClick);

  buildNodes();
  reset();
  drawMission(); drawMode(); draw();
  raf = requestAnimationFrame(loop);

  return () => {
    alive = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    svg.removeEventListener('pointerdown', onDown);
    svg.removeEventListener('pointerup', onUp);
    box.removeEventListener('click', onClick);
    box.remove();
  };
}
