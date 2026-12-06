// Prisoner's dilemma: play the repeated game by hand against five hidden strategies,
// then run a round-robin tournament like Robert Axelrod's in 1980.
// Payoffs (Axelrod's): both cooperate 3 each, both defect 1 each, lone defector 5, sucker 0.
export const meta = { id: 'prisoners-dilemma', title: 'The prisoner\'s dilemma tournament' };

const PAY = { CC: [3, 3], CD: [0, 5], DC: [5, 0], DD: [1, 1] };
const HAND_ROUNDS = 8, TOUR_ROUNDS = 200;
const last = a => a[a.length - 1];
export const STRATS = {
  allc: { name: 'Always cooperate', short: 'Saint', desc: 'Cooperates every time, no matter what.', play: () => 'C' },
  alld: { name: 'Always defect', short: 'Shark', desc: 'Defects every time, no matter what.', play: () => 'D' },
  tft: { name: 'Tit for tat', short: 'Tit for tat', desc: 'Cooperates first, then copies whatever you did last round.', play: (me, op) => op.length ? last(op) : 'C' },
  grudger: { name: 'Grudger', short: 'Grudger', desc: 'Cooperates until you defect once, then defects forever.', play: (me, op) => op.includes('D') ? 'D' : 'C' },
  random: { name: 'Random', short: 'Random', desc: 'Flips a coin every round.', play: (me, op, r) => r() < 0.5 ? 'C' : 'D' },
  tf2t: { name: 'Tit for two tats', short: 'Tit for 2 tats', desc: 'Only hits back after two defections in a row. Very forgiving.', play: (me, op) => op.length > 1 && last(op) === 'D' && op[op.length - 2] === 'D' ? 'D' : 'C' },
  pavlov: { name: 'Pavlov', short: 'Pavlov', desc: 'Win-stay, lose-shift: repeats its last move if it scored well, switches if it scored badly.', play: (me, op) => !me.length ? 'C' : last(me) === last(op) ? 'C' : 'D' },
  joss: { name: 'Joss (sneaky)', short: 'Joss', desc: 'Like tit for tat, but sneaks in a defection about 10% of the time.', play: (me, op, r) => op.length && last(op) === 'D' ? 'D' : r() < 0.1 ? 'D' : 'C' },
  detective: { name: 'Detective', short: 'Detective', desc: 'Opens C, D, C, C. If you never hit back, it exploits you forever; otherwise it plays tit for tat.', play: (me, op) => me.length < 4 ? 'CDCC'[me.length] : op.slice(0, 4).includes('D') ? last(op) : 'D' },
};
const HAND_OPPS = ['allc', 'alld', 'tft', 'grudger', 'random'];

const CSS = `
.pd [hidden]{display:none!important}
.pd .pd-tabs{display:flex;flex-wrap:wrap;gap:.4rem}
.pd .pd-tab[aria-pressed=true]{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}
.pd .pd-step{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
.pd .pd-step p{margin:0 0 .4rem}.pd .pd-step p:last-child{margin:0}
.pd .pd-pay{display:grid;grid-template-columns:auto 1fr 1fr;gap:2px;font-size:.78rem;text-align:center;max-width:22rem}
.pd .pd-pay div{background:var(--surface-2);padding:.3rem .2rem;border-radius:4px}
.pd .pd-pay .hd{background:transparent;color:var(--muted);font-weight:600}
.pd .pd-hist{display:grid;grid-template-columns:4.2rem 1fr;gap:.3rem .4rem;align-items:center;font-size:.8rem}
.pd .pd-dots{display:flex;gap:4px;flex-wrap:wrap;min-height:22px}
.pd .pd-dot{width:22px;height:22px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:.65rem;font-weight:700;color:#fff}
.pd .pd-dot.C{background:var(--good)}.pd .pd-dot.D{background:var(--bad)}
.pd .pd-big{display:grid;grid-template-columns:1fr 1fr;gap:.5rem}
.pd .pd-big .btn{min-height:56px;font-size:1.05rem}
.pd .pd-big .coop{border-color:var(--good)}.pd .pd-big .def{border-color:var(--bad)}
.pd .pd-score{display:grid;grid-template-columns:1fr 1fr;gap:.4rem}
.pd .pd-stat{background:var(--surface-2);border-radius:var(--radius);padding:.45rem .55rem;font-size:.75rem;color:var(--muted)}
.pd .pd-stat b{display:block;font-size:1.1rem;color:var(--text);font-variant-numeric:tabular-nums}
.pd .pd-entr{display:flex;flex-wrap:wrap;gap:.35rem}
.pd .pd-entr .btn[aria-pressed=true]{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}
.pd .pd-board{display:flex;flex-direction:column;gap:.3rem}
.pd .pd-row{display:grid;grid-template-columns:7.5rem 1fr 3rem;gap:.4rem;align-items:center;font-size:.85rem}
.pd .pd-row .bar{height:16px;border-radius:8px;background:var(--surface-2);overflow:hidden}
.pd .pd-row .bar i{display:block;height:100%;width:0;background:var(--accent);transition:width .6s ease}
.pd .pd-row.top .bar i{background:var(--good)}
.pd .pd-row.you{font-weight:700}
.pd .pd-row span:last-child{text-align:right;font-variant-numeric:tabular-nums}
.pd .pd-goal{border:1px dashed var(--border);border-radius:var(--radius);padding:.6rem .8rem;font-size:.88rem}
.pd .pd-goal ul{margin:.3rem 0 0;padding-left:1.1rem}
.pd .pd-goal li.ok{color:var(--good)}
.pd .pd-win{background:var(--accent-soft);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
`;
function h(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function btn(text, cls = 'btn') { const b = h('button', cls, text); b.type = 'button'; return b; }

export function playMatch(a, b, rounds = TOUR_ROUNDS, r = Math.random) {
  const A = [], B = []; let sa = 0, sb = 0;
  for (let i = 0; i < rounds; i++) {
    const x = STRATS[a].play(A, B, r), y = STRATS[b].play(B, A, r);
    A.push(x); B.push(y); const [p, q] = PAY[x + y]; sa += p; sb += q;
  }
  return [sa / rounds, sb / rounds];
}
// Round robin, every pair once (no self-play). `you` maps opponent id -> [yourAvg, theirAvg].
export function tournament(ids, you) {
  const tot = Object.fromEntries(ids.map(k => [k, 0]));
  const games = Object.fromEntries(ids.map(k => [k, 0]));
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const a = ids[i], b = ids[j];
    let sa, sb;
    if (a === 'you') [sa, sb] = you[b]; else if (b === 'you') [sb, sa] = you[a]; else [sa, sb] = playMatch(a, b);
    tot[a] += sa; tot[b] += sb; games[a]++; games[b]++;
  }
  return ids.map(k => ({ id: k, avg: games[k] ? tot[k] / games[k] : 0 })).sort((x, y) => y.avg - x.avg);
}

export function mount(root, ctx = {}) {
  const style = h('style'); style.textContent = CSS;
  const box = h('div', 'pd stack'); box.append(style); root.append(box);
  let alive = true, doneCalled = false;
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (alive) fn(); }, ms); timers.add(t); };
  const goals = { hand: false, youTour: false, upset: false };

  const tabs = h('div', 'pd-tabs');
  const panes = { hand: h('div', 'stack'), tour: h('div', 'stack') };
  const tabBtns = {};
  for (const [k, label] of [['hand', 'Play by hand'], ['tour', 'Tournament']]) { const b = btn(label, 'btn pd-tab'); b.addEventListener('click', () => show(k)); tabBtns[k] = b; tabs.append(b); }
  const goal = h('div', 'pd-goal');
  const win = h('div', 'pd-win'); win.hidden = true;
  box.append(tabs, panes.hand, panes.tour, goal, win);
  function show(k) { for (const key in panes) { panes[key].hidden = key !== k; tabBtns[key].setAttribute('aria-pressed', String(key === k)); } if (k === 'tour') renderEntrants(); }
  function renderGoals() {
    goal.textContent = ''; goal.append(h('strong', '', 'Goals'));
    const ul = h('ul');
    [[goals.hand, 'Play all five hidden opponents by hand'], [goals.youTour, 'Enter yourself in a tournament'], [goals.upset, 'Find a line-up, with Tit for tat in it, where Tit for tat does NOT win']]
      .forEach(([ok, t]) => ul.append(h('li', ok ? 'ok' : '', (ok ? 'Done: ' : '') + t)));
    goal.append(ul);
    if (goals.hand && goals.youTour && goals.upset && !doneCalled) {
      doneCalled = true; win.hidden = false;
      win.textContent = 'You have seen both halves of Axelrod\'s lesson: being nice, hitting back, and forgiving quickly wins in a world of mixed strategies, but no strategy is best everywhere. What wins depends on who else is playing.';
      ctx.done && ctx.done();
    }
  }

  // ---------------- Play by hand ----------------
  const youVs = {};   // opponent id -> [your avg, their avg]
  {
    const P = panes.hand;
    const step = h('div', 'pd-step');
    const pay = h('div', 'pd-pay');
    [['', 'They cooperate', 'They defect'], ['You cooperate', '3 / 3', '0 / 5'], ['You defect', '5 / 0', '1 / 1']].forEach((r, i) => r.forEach((c, j) => pay.append(h('div', i === 0 || j === 0 ? 'hd' : '', c))));
    const who = h('strong');
    const hist = h('div', 'pd-hist');
    const youDots = h('div', 'pd-dots'), themDots = h('div', 'pd-dots');
    hist.append(h('span', 'muted', 'You'), youDots, h('span', 'muted', 'Them'), themDots);
    const big = h('div', 'pd-big');
    const coop = btn('Cooperate', 'btn coop'), def = btn('Defect', 'btn def');
    big.append(coop, def);
    const sc = h('div', 'pd-score');
    const next = btn('Next opponent', 'btn primary'); next.hidden = true;
    P.append(step, pay, who, hist, big, sc, next);

    const order = HAND_OPPS.slice().sort(() => Math.random() - 0.5);
    let oi = 0, me = [], op = [], myPts = 0, opPts = 0, total = 0, totalRounds = 0;
    const rng = Math.random;
    function say(...ps) { step.textContent = ''; ps.forEach(p => step.append(h('p', '', p))); }
    function draw() {
      who.textContent = oi < order.length ? `Opponent ${oi + 1} of ${order.length}: identity hidden` : 'All matches played';
      youDots.textContent = ''; themDots.textContent = '';
      me.forEach(m => youDots.append(h('span', 'pd-dot ' + m, m))); op.forEach(m => themDots.append(h('span', 'pd-dot ' + m, m)));
      sc.textContent = '';
      for (const [lab, val] of [['this match: you / them', `${myPts} / ${opPts}`], ['your points per round, all matches', totalRounds ? (total / totalRounds).toFixed(2) : '–']]) {
        const d = h('div', 'pd-stat'); d.append(h('b', '', val), document.createTextNode(lab)); sc.append(d);
      }
    }
    function move(m) {
      if (oi >= order.length || me.length >= HAND_ROUNDS) return;
      const id = order[oi];
      const o = STRATS[id].play(op, me, rng);
      me.push(m); op.push(o);
      const [p, q] = PAY[m + o]; myPts += p; opPts += q; total += p; totalRounds++;
      const txt = { CC: 'You both cooperated: 3 points each.', CD: 'You cooperated, they defected: you get 0, they get 5. Ouch.', DC: 'You defected on a cooperator: 5 for you, 0 for them.', DD: 'You both defected: 1 point each. Everyone loses a little.' }[m + o];
      if (me.length >= HAND_ROUNDS) {
        youVs[id] = [myPts / HAND_ROUNDS, opPts / HAND_ROUNDS];
        say(txt, `The match is over (it was ${HAND_ROUNDS} rounds). That was ${STRATS[id].name}: ${STRATS[id].desc} You scored ${myPts}, it scored ${opPts}.`);
        coop.disabled = def.disabled = true;
        oi++;
        if (oi < order.length) next.hidden = false;
        else {
          goals.hand = true; renderGoals();
          say(txt, `Match over: that was ${STRATS[id].name}.`, `All five done: ${(total / totalRounds).toFixed(2)} points per round. Mutual cooperation is worth 3, mutual defection 1. Now open the Tournament tab: you can enter yourself, using these scores.`);
        }
      } else say(txt, 'Choose again. The match ends without warning.');
      draw();
    }
    coop.addEventListener('click', () => move('C'));
    def.addEventListener('click', () => move('D'));
    next.addEventListener('click', () => { me = []; op = []; myPts = 0; opPts = 0; next.hidden = true; coop.disabled = def.disabled = false; say('A new opponent. Same rules: cooperate or defect. Watch how it reacts to you.'); draw(); });
    say('Each round you and a hidden opponent secretly choose: cooperate or defect. Whatever they do, defecting earns you more in that single round. But if you both defect, you both do worse than if you had both cooperated. That is the dilemma.',
      `You will meet five opponents, ${HAND_ROUNDS} rounds each. Try to work out who you are playing.`);
    draw();
  }

  // ---------------- Tournament ----------------
  let renderEntrants;
  {
    const P = panes.tour;
    const step = h('div', 'pd-step');
    const entr = h('div', 'pd-entr');
    const row = h('div', 'row');
    const run = btn('Run the tournament', 'btn primary'), allB = btn('Everyone', 'btn small'), fiveB = btn('Just the basic five', 'btn small');
    row.append(run, allB, fiveB);
    const board = h('div', 'pd-board');
    const lesson = h('div', 'pd-step'); lesson.hidden = true;
    P.append(step, entr, row, board, lesson);
    const sel = new Set(Object.keys(STRATS));
    step.append(h('p', '', `In 1980 the political scientist Robert Axelrod invited experts to submit computer programs to play this game against each other, ${TOUR_ROUNDS} rounds per match. Tap strategies to add or remove them, then run a round robin: everyone plays everyone once. Scores are points per round.`));

    renderEntrants = () => {
      entr.textContent = '';
      const ids = Object.keys(STRATS).concat(goals.hand ? ['you'] : []);
      for (const id of ids) {
        const lab = id === 'you' ? 'You' : STRATS[id].name;
        const b = btn(lab, 'btn small'); b.title = id === 'you' ? 'Your hand-played matches' : STRATS[id].desc;
        const blocked = sel.has('you') && id !== 'you' && !youVs[id];
        b.setAttribute('aria-pressed', String(sel.has(id)));
        b.disabled = blocked;
        b.addEventListener('click', () => {
          if (sel.has(id)) sel.delete(id);
          else {
            sel.add(id);
            if (id === 'you') for (const k of [...sel]) if (k !== 'you' && !youVs[k]) sel.delete(k);
          }
          renderEntrants();
        });
        entr.append(b);
      }
      if (sel.has('you')) entr.append(h('div', 'muted', 'With you entered, only the five opponents you played by hand can join.'));
      run.disabled = sel.size < 2;
    };
    allB.addEventListener('click', () => { sel.clear(); Object.keys(STRATS).forEach(k => sel.add(k)); renderEntrants(); });
    fiveB.addEventListener('click', () => { sel.clear(); HAND_OPPS.forEach(k => sel.add(k)); renderEntrants(); });
    run.addEventListener('click', () => {
      const ids = [...sel];
      if (ids.length < 2) return;
      const res = tournament(ids, youVs);
      board.textContent = '';
      const top = res[0].avg, max = Math.max(3.2, top);
      const fills = [];
      res.forEach((r, i) => {
        const rw = h('div', 'pd-row' + (r.avg === top ? ' top' : '') + (r.id === 'you' ? ' you' : ''));
        const bar = h('div', 'bar'), fill = h('i'); bar.append(fill); fills.push([fill, r.avg / max]);
        rw.append(h('span', '', `${i + 1}. ${r.id === 'you' ? 'You' : STRATS[r.id].short}`), bar, h('span', '', r.avg.toFixed(2)));
        board.append(rw);
      });
      later(() => fills.forEach(([f, v]) => { f.style.width = `${(v * 100).toFixed(1)}%`; }), 30);
      const winner = res[0].id;
      const ps = [];
      if (winner === 'tft') ps.push('Tit for tat wins, just as it did for Anatol Rapoport in Axelrod\'s 1980 tournaments. Notice that it never scores more than its opponent in any single match. It wins by drawing lots of other players into steady cooperation.');
      else if (winner === 'alld') ps.push('Always defect wins here because there are enough pushovers (Always cooperate, Random) to exploit and few strategies that cooperate with each other. Add more nice, retaliating strategies and watch it sink.');
      else if (winner === 'you') ps.push('You won! Did you defect against the pushovers and cooperate with the strategies that hit back? That is exactly how a smart strategy reads its opponent.');
      else ps.push(`${STRATS[winner].name} wins this line-up. Change who is in the room and the winner changes too.`);
      if (ids.includes('you')) { const me = res.findIndex(r => r.id === 'you'); ps.push(`You came ${me + 1} of ${res.length}.`); goals.youTour = true; }
      if (ids.includes('tft') && res[0].id !== 'tft' && !res.some(r => r.id === 'tft' && r.avg === top)) {
        if (!goals.upset) ps.push('Upset found: even Tit for tat can lose when the field is full of strategies it cannot get to cooperate.');
        goals.upset = true;
      }
      ps.push('Axelrod\'s summary of the winners: be nice (never defect first), retaliate (do not let defection go unpunished), forgive (return to cooperating) and be clear (easy for others to read).');
      lesson.hidden = false; lesson.textContent = ''; ps.forEach(p => lesson.append(h('p', '', p)));
      renderGoals();
    });
    renderEntrants();
  }

  show('hand'); renderGoals();
  return () => { alive = false; for (const t of timers) clearTimeout(t); timers.clear(); box.remove(); };
}
