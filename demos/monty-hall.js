// Monty Hall by hand, by simulation, with 100 doors, plus a birthday-paradox room.
export const meta = { id: 'monty-hall', title: 'Let\'s make a deal' };

const CSS = `
.mh [hidden]{display:none!important}
.mh .mh-tabs{display:flex;flex-wrap:wrap;gap:.4rem}
.mh .mh-tab[aria-pressed=true]{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}
.mh .mh-step{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
.mh .mh-step p{margin:0 0 .4rem}.mh .mh-step p:last-child{margin:0}
.mh .mh-doors{display:grid;grid-template-columns:repeat(3,1fr);gap:.6rem}
.mh .mh-door{font:inherit;min-height:118px;border-radius:10px 10px 4px 4px;border:2px solid var(--border);background:var(--surface-2);color:var(--text);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.25rem;touch-action:manipulation;padding:.4rem}
.mh .mh-door b{font-size:1.5rem}
.mh .mh-door small{font-size:.78rem;color:var(--muted)}
.mh .mh-door.pick{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
.mh .mh-door.goat{background:var(--surface);opacity:.75;cursor:default}
.mh .mh-door.car{background:var(--accent-soft);border-color:var(--good)}
.mh .mh-door:disabled{cursor:default}
.mh .mh-grid{display:grid;grid-template-columns:repeat(10,1fr);gap:3px}
.mh .mh-cell{font:inherit;font-size:.62rem;aspect-ratio:1/1;min-width:0;border-radius:4px;border:1px solid var(--border);background:var(--surface-2);color:var(--muted);cursor:pointer;padding:0;touch-action:manipulation}
.mh .mh-cell.pick{background:var(--accent);border-color:var(--accent);color:#fff}
.mh .mh-cell.open{background:transparent;opacity:.25;cursor:default}
.mh .mh-cell.other{background:var(--warn);border-color:var(--warn);color:#fff}
.mh .mh-cell.car{outline:3px solid var(--good)}
.mh .mh-tally{display:grid;grid-template-columns:1fr 1fr;gap:.5rem}
.mh .mh-t{background:var(--surface-2);border-radius:var(--radius);padding:.55rem .7rem;font-size:.85rem}
.mh .mh-t .big{font-size:1.3rem;font-weight:700;font-variant-numeric:tabular-nums}
.mh .mh-t.stay{border-top:4px solid var(--warn)}.mh .mh-t.switch{border-top:4px solid var(--accent)}
.mh .mh-chart{width:100%;height:auto;display:block;background:var(--surface-2);border-radius:var(--radius)}
.mh .mh-room{display:flex;flex-wrap:wrap;gap:.3rem;min-height:2rem}
.mh .mh-room .chip.match{background:var(--bad);color:#fff}
.mh .mh-goal{border:1px dashed var(--border);border-radius:var(--radius);padding:.6rem .8rem;font-size:.88rem}
.mh .mh-goal ul{margin:.3rem 0 0;padding-left:1.1rem}
.mh .mh-goal li.ok{color:var(--good)}
.mh .mh-win{background:var(--accent-soft);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
`;

const SVGNS = 'http://www.w3.org/2000/svg';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MDAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function h(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function s(tag, attrs) { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }
function btn(text, cls = 'btn') { const b = h('button', cls, text); b.type = 'button'; return b; }
const rnd = n => Math.floor(Math.random() * n);
const pct = (w, n) => n ? (100 * w / n).toFixed(1) + '%' : '–';

// Probability that at least two of n people share a birthday (365 equally likely days).
export function pShared(n) {
  let pAll = 1;
  for (let k = 0; k < n; k++) pAll *= (365 - k) / 365;
  return 1 - pAll;
}
export function dayLabel(d) { // d in 0..364
  let m = 0; while (d >= MDAYS[m]) { d -= MDAYS[m]; m++; }
  return `${d + 1} ${MONTHS[m]}`;
}
// One simulated game with `doors` doors: stay wins only if the first pick was the car.
export function playOnce(doors = 3) { const car = rnd(doors), pick = rnd(doors); return { stayWins: car === pick, switchWins: car !== pick }; }

export function mount(root, ctx = {}) {
  const style = h('style'); style.textContent = CSS;
  const box = h('div', 'mh stack'); box.append(style); root.append(box);
  let alive = true, raf = 0, doneCalled = false;
  const goals = { hand: 0, sim: false, hundred: false, bday: false };

  const tabs = h('div', 'mh-tabs');
  const panes = {};
  const tabDefs = [['play', 'Play'], ['sim', 'Simulate 1,000'], ['hundred', '100 doors'], ['bday', 'Birthdays']];
  const tabBtns = {};
  for (const [k, label] of tabDefs) {
    const b = btn(label, 'btn mh-tab'); b.addEventListener('click', () => show(k)); tabBtns[k] = b; tabs.append(b);
    panes[k] = h('div', 'stack');
  }
  const goal = h('div', 'mh-goal');
  const win = h('div', 'mh-win'); win.hidden = true;
  box.append(tabs, ...Object.values(panes), goal, win);

  function show(k) {
    for (const key in panes) { panes[key].hidden = key !== k; tabBtns[key].setAttribute('aria-pressed', String(key === k)); }
  }
  function renderGoals() {
    goal.textContent = '';
    goal.append(h('strong', '', 'Goals'));
    const ul = h('ul');
    [[goals.hand >= 3, `Play 3 rounds by hand (${Math.min(goals.hand, 3)}/3)`], [goals.sim, 'Run 1,000 simulated games'], [goals.hundred, 'Play the 100-door version'], [goals.bday, 'Fill a room until two people share a birthday']]
      .forEach(([ok, t]) => ul.append(h('li', ok ? 'ok' : '', (ok ? 'Done: ' : '') + t)));
    goal.append(ul);
    if (goals.hand >= 3 && goals.sim && goals.hundred && goals.bday && !doneCalled) {
      doneCalled = true; win.hidden = false;
      win.textContent = 'All four done. The common thread: our gut treats every option as equally likely and ignores how the situation was set up. Probability rewards slowing down and counting all the ways things can happen.';
      ctx.done && ctx.done();
    }
  }

  // ---------- Play by hand ----------
  {
    const P = panes.play;
    const step = h('div', 'mh-step');
    const doorsEl = h('div', 'mh-doors');
    const actions = h('div', 'row');
    const tally = h('div', 'mh-tally');
    P.append(step, doorsEl, actions, tally);
    const T = { stay: [0, 0], switch: [0, 0] };
    let car, pick, opened, phase;
    const doorBtns = [0, 1, 2].map(i => {
      const b = h('button', 'mh-door'); b.type = 'button';
      b.addEventListener('click', () => choose(i)); doorsEl.append(b); return b;
    });
    function newRound() { car = rnd(3); pick = -1; opened = -1; phase = 'pick'; draw(); }
    function choose(i) {
      if (phase === 'pick') {
        pick = i;
        const goats = [0, 1, 2].filter(d => d !== pick && d !== car);
        opened = goats[rnd(goats.length)];
        phase = 'decide'; draw();
      } else if (phase === 'decide' && i !== opened) {
        finish(i === pick ? 'stay' : 'switch');
      }
    }
    function finish(strategy) {
      if (strategy === 'switch') pick = [0, 1, 2].find(d => d !== pick && d !== opened);
      const won = pick === car;
      T[strategy][1]++; if (won) T[strategy][0]++;
      phase = 'done'; goals.hand++; draw(won, strategy); renderGoals();
    }
    function draw(won, strategy) {
      doorBtns.forEach((b, i) => {
        b.className = 'mh-door'; b.disabled = false; b.textContent = '';
        let label = `Door ${i + 1}`, inner = '?', sub = '';
        if (i === opened) { b.classList.add('goat'); inner = 'Goat'; sub = 'opened by host'; b.disabled = true; }
        if (phase === 'done') { b.disabled = true; inner = i === car ? 'Car' : 'Goat'; if (i === car) b.classList.add('car'); else b.classList.add('goat'); }
        if (i === pick) { b.classList.add('pick'); if (phase !== 'done') sub = 'your pick'; else sub = 'your final door'; }
        b.append(h('small', '', label), h('b', '', inner), h('small', '', sub));
      });
      step.textContent = ''; actions.textContent = '';
      if (phase === 'pick') step.append(h('p', '', 'Behind one door is a car, behind the other two are goats. Tap a door.'));
      else if (phase === 'decide') {
        step.append(h('p', '', `The host, who knows where the car is, opens door ${opened + 1} to show a goat. Stick with door ${pick + 1}, or switch to door ${[0, 1, 2].find(d => d !== pick && d !== opened) + 1}?`));
        const a = btn('Stay'), b2 = btn('Switch', 'btn primary');
        a.addEventListener('click', () => finish('stay')); b2.addEventListener('click', () => finish('switch'));
        actions.append(a, b2);
      } else {
        step.append(h('p', '', `${won ? 'You won the car' : 'A goat'} by choosing to ${strategy}. ${goals.hand < 3 ? 'Play a few more, and try both strategies.' : 'Your own sample is small and noisy. The Simulate tab plays a thousand games in seconds.'}`));
        const n = btn('Next round', 'btn primary'); n.addEventListener('click', newRound); actions.append(n);
      }
      tally.textContent = '';
      for (const k of ['stay', 'switch']) {
        const t = h('div', 'mh-t ' + k);
        t.append(h('div', '', k === 'stay' ? 'When you stayed' : 'When you switched'), h('div', 'big', `${T[k][0]} / ${T[k][1]}`), h('div', 'muted', 'wins: ' + pct(T[k][0], T[k][1])));
        tally.append(t);
      }
    }
    newRound();
  }

  // ---------- Simulate ----------
  {
    const P = panes.sim;
    const step = h('div', 'mh-step');
    step.append(h('p', '', 'Each simulated game: the car goes behind a random door and the player picks a random door. Staying wins only if that first pick was right. Switching wins every other time, because the host has removed the only other goat.'));
    const chart = s('svg', { viewBox: '0 0 360 200', class: 'mh-chart', role: 'img', 'aria-label': 'Win rate for stay and switch as games are played' });
    const tally = h('div', 'mh-tally');
    const row = h('div', 'row');
    const go = btn('Run 1,000 games', 'btn primary');
    row.append(go);
    P.append(step, chart, tally, row);
    const X0 = 34, X1 = 350, Y0 = 180, Y1 = 12, N = 1000;
    const xs = i => X0 + (X1 - X0) * i / N, ys = p => Y0 - (Y0 - Y1) * p;
    let stayPts = [], switchPts = [], sw = 0, st = 0, n = 0;
    function axes() {
      chart.textContent = '';
      for (const [p, lab] of [[0, '0'], [1 / 3, '1/3'], [2 / 3, '2/3'], [1, '1']]) {
        chart.append(s('line', { x1: X0, x2: X1, y1: ys(p), y2: ys(p), style: `stroke:var(--border);stroke-width:1;${p && p < 1 ? 'stroke-dasharray:4 4' : ''}` }));
        const t = s('text', { x: X0 - 4, y: ys(p) + 4, 'text-anchor': 'end', style: 'font:11px system-ui,sans-serif;fill:var(--muted)' }); t.textContent = lab; chart.append(t);
      }
      const t2 = s('text', { x: X1, y: 196, 'text-anchor': 'end', style: 'font:11px system-ui,sans-serif;fill:var(--muted)' }); t2.textContent = 'games played → 1,000'; chart.append(t2);
    }
    const lineSt = () => s('polyline', { fill: 'none', points: stayPts.join(' '), style: 'stroke:var(--warn);stroke-width:2.5' });
    const lineSw = () => s('polyline', { fill: 'none', points: switchPts.join(' '), style: 'stroke:var(--accent);stroke-width:2.5' });
    let lSt = null, lSw = null;
    function drawTally() {
      tally.textContent = '';
      for (const [k, w] of [['stay', st], ['switch', sw]]) {
        const t = h('div', 'mh-t ' + k);
        t.append(h('div', '', k === 'stay' ? 'Always stay' : 'Always switch'), h('div', 'big', pct(w, n)), h('div', 'muted', `${w} wins in ${n} games`));
        tally.append(t);
      }
    }
    axes(); drawTally();
    go.addEventListener('click', () => {
      if (raf) return;
      stayPts = []; switchPts = []; sw = 0; st = 0; n = 0; axes();
      lSt = lineSt(); lSw = lineSw(); chart.append(lSt, lSw);
      go.disabled = true;
      const tick = () => {
        if (!alive) return;
        for (let k = 0; k < 8 && n < N; k++) {
          const g = playOnce(3); n++; if (g.stayWins) st++; if (g.switchWins) sw++;
          stayPts.push(`${xs(n).toFixed(1)},${ys(st / n).toFixed(1)}`); switchPts.push(`${xs(n).toFixed(1)},${ys(sw / n).toFixed(1)}`);
        }
        lSt.setAttribute('points', stayPts.join(' ')); lSw.setAttribute('points', switchPts.join(' '));
        drawTally();
        if (n < N) raf = setTimeout(tick, 16);
        else {
          raf = 0; go.disabled = false; go.textContent = 'Run another 1,000';
          goals.sim = true; renderGoals();
        }
      };
      raf = setTimeout(tick, 16);
    });
  }

  // ---------- 100 doors ----------
  {
    const P = panes.hundred;
    const step = h('div', 'mh-step');
    const grid = h('div', 'mh-grid');
    const actions = h('div', 'row');
    const tally = h('div', 'mh-tally');
    P.append(step, grid, actions, tally);
    const T = { stay: [0, 0], switch: [0, 0] };
    let car, pick, other, phase;
    const cells = Array.from({ length: 100 }, (_, i) => {
      const c = h('button', 'mh-cell', String(i + 1)); c.type = 'button';
      c.setAttribute('aria-label', 'Door ' + (i + 1));
      c.addEventListener('click', () => choose(i)); grid.append(c); return c;
    });
    function newRound() { car = rnd(100); pick = -1; other = -1; phase = 'pick'; draw(); }
    function choose(i) {
      if (phase === 'pick') {
        pick = i;
        if (pick === car) { do { other = rnd(100); } while (other === pick); } else other = car;
        phase = 'decide'; draw();
      } else if (phase === 'decide' && (i === pick || i === other)) finish(i === pick ? 'stay' : 'switch');
    }
    function finish(strategy) {
      const final = strategy === 'stay' ? pick : other;
      const won = final === car;
      T[strategy][1]++; if (won) T[strategy][0]++;
      phase = 'done'; goals.hundred = true; draw(won, strategy, final); renderGoals();
    }
    function draw(won, strategy, final) {
      cells.forEach((c, i) => {
        c.className = 'mh-cell'; c.disabled = false;
        if (phase !== 'pick') {
          if (i === pick) c.classList.add('pick');
          else if (i === other) c.classList.add('other');
          else { c.classList.add('open'); c.disabled = true; }
        }
        if (phase === 'done') { c.disabled = true; if (i === car) c.classList.add('car'); }
      });
      step.textContent = ''; actions.textContent = '';
      if (phase === 'pick') step.append(h('p', '', 'Same game, 100 doors, one car. Pick any door. Your chance of being right is 1 in 100.'));
      else if (phase === 'decide') {
        step.append(h('p', '', `The host, who knows where the car is, opens 98 doors, all goats. Only your door ${pick + 1} and door ${other + 1} are left. He carefully skipped door ${other + 1}. Why might that be?`));
        const a = btn(`Stay with ${pick + 1}`), b2 = btn(`Switch to ${other + 1}`, 'btn primary');
        a.addEventListener('click', () => finish('stay')); b2.addEventListener('click', () => finish('switch'));
        actions.append(a, b2);
      } else {
        step.append(h('p', '', `${won ? 'Car' : 'Goat'}! The car was behind door ${car + 1}. Your first pick was right only 1 time in 100, so the other closed door holds the car the other 99 times. Three doors works exactly the same way: 1 in 3 for staying, 2 in 3 for switching.`));
        const n = btn('Play again', 'btn primary'); n.addEventListener('click', newRound); actions.append(n);
      }
      tally.textContent = '';
      for (const k of ['stay', 'switch']) {
        const t = h('div', 'mh-t ' + k);
        t.append(h('div', '', k === 'stay' ? 'When you stayed' : 'When you switched'), h('div', 'big', `${T[k][0]} / ${T[k][1]}`));
        tally.append(t);
      }
    }
    newRound();
  }

  // ---------- Birthdays ----------
  {
    const P = panes.bday;
    const step = h('div', 'mh-step');
    step.append(h('p', '', 'How many people must walk into a room before two of them probably share a birthday? Guess a number, then add people one at a time. (We ignore 29 February and assume every day is equally likely.)'));
    const chart = s('svg', { viewBox: '0 0 360 190', class: 'mh-chart', role: 'img', 'aria-label': 'Chance of a shared birthday by room size' });
    const status = h('div', 'mh-step');
    const room = h('div', 'mh-room');
    const row = h('div', 'row');
    const add1 = btn('Add a person', 'btn primary'), add5 = btn('Add 5'), clear = btn('Empty the room'), many = btn('Fill 1,000 rooms');
    row.append(add1, add5, clear, many);
    P.append(step, chart, status, room, row);
    const X0 = 34, X1 = 350, Y0 = 168, Y1 = 12, NMAX = 70;
    const xs = n => X0 + (X1 - X0) * n / NMAX, ys = p => Y0 - (Y0 - Y1) * p;
    let people = [], match = null, marker = null, avgText = '';
    // static curve
    for (const p of [0, .5, 1]) {
      chart.append(s('line', { x1: X0, x2: X1, y1: ys(p), y2: ys(p), style: `stroke:var(--border);${p === .5 ? 'stroke-dasharray:4 4' : ''}` }));
      const t = s('text', { x: X0 - 4, y: ys(p) + 4, 'text-anchor': 'end', style: 'font:11px system-ui,sans-serif;fill:var(--muted)' }); t.textContent = (p * 100) + '%'; chart.append(t);
    }
    for (const n of [0, 23, 50, 70]) {
      const t = s('text', { x: xs(n), y: 184, 'text-anchor': 'middle', style: 'font:11px system-ui,sans-serif;fill:var(--muted)' }); t.textContent = String(n); chart.append(t);
    }
    chart.append(s('line', { x1: xs(23), x2: xs(23), y1: Y0, y2: ys(pShared(23)), style: 'stroke:var(--muted);stroke-dasharray:3 3' }));
    const pts = []; for (let n = 0; n <= NMAX; n++) pts.push(`${xs(n).toFixed(1)},${ys(pShared(n)).toFixed(1)}`);
    chart.append(s('polyline', { points: pts.join(' '), fill: 'none', style: 'stroke:var(--accent);stroke-width:2.5' }));
    marker = s('circle', { r: 6, cx: xs(0), cy: ys(0), style: 'fill:var(--warn);stroke:var(--surface);stroke-width:2' });
    chart.append(marker);

    function addPerson() {
      if (match) return;
      const d = rnd(365);
      const j = people.indexOf(d);
      people.push(d);
      if (j >= 0) { match = [j, people.length - 1]; goals.bday = true; renderGoals(); }
    }
    function draw() {
      const n = people.length;
      marker.setAttribute('cx', xs(Math.min(n, NMAX))); marker.setAttribute('cy', ys(pShared(Math.min(n, NMAX))));
      room.textContent = '';
      people.forEach((d, i) => room.append(h('span', 'chip' + (match && match.includes(i) ? ' match' : ''), dayLabel(d))));
      status.textContent = '';
      const pairs = n * (n - 1) / 2;
      status.append(h('p', '', `${n} ${n === 1 ? 'person' : 'people'} in the room, so ${pairs} possible pairs. Chance that some pair shares a birthday: ${(pShared(n) * 100).toFixed(1)}%.`));
      if (match) status.append(h('p', '', `Match! Person ${match[0] + 1} and person ${match[1] + 1} were both born on ${dayLabel(people[match[1]])}. It took ${n} people. The surprise is the pairs: 23 people make 253 pairs, and each pair is a fresh chance.`));
      if (avgText) status.append(h('p', '', avgText));
      add1.disabled = add5.disabled = !!match;
    }
    add1.addEventListener('click', () => { addPerson(); draw(); });
    add5.addEventListener('click', () => { for (let i = 0; i < 5; i++) addPerson(); draw(); });
    clear.addEventListener('click', () => { people = []; match = null; draw(); });
    many.addEventListener('click', () => {
      let total = 0, by23 = 0;
      for (let r = 0; r < 1000; r++) {
        const seen = new Set(); let k = 0;
        while (true) { k++; const d = rnd(365); if (seen.has(d)) break; seen.add(d); }
        total += k; if (k <= 23) by23++;
      }
      avgText = `1,000 rooms filled one person at a time: on average the first shared birthday arrived with person ${(total / 1000).toFixed(1)}, and ${(by23 / 10).toFixed(1)}% of rooms had a match by person 23.`;
      draw();
    });
    draw();
  }

  show('play'); renderGoals();
  return () => { alive = false; if (raf) clearTimeout(raf); raf = 0; box.remove(); };
}
