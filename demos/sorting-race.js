// Sorting race: four classic algorithms sort the same bars side by side, one step per tick
// (a step is one comparison or one move). Predict the winner first, then try different inputs.
export const meta = { id: 'sorting-race', title: 'Sorting race' };

const ALGS = [
  { id: 'bubble', name: 'Bubble sort', big: 'n²', note: 'Swaps neighbours that are out of order, sweeping again and again. Stops early if a sweep swaps nothing.' },
  { id: 'insertion', name: 'Insertion sort', big: 'n²', note: 'Takes each new bar and slides it left until it fits, like sorting a hand of cards.' },
  { id: 'merge', name: 'Merge sort', big: 'n log n', note: 'Splits the list in halves, sorts each half, then zips the halves together.' },
  { id: 'quick', name: 'Quick sort', big: 'n log n (usually)', note: 'Picks a pivot (here: the last bar), puts smaller bars left of it and bigger right, then repeats on each side.' },
];
const INPUTS = [['random', 'Random'], ['sorted', 'Already sorted'], ['reversed', 'Reversed'], ['nearly', 'Nearly sorted']];

const CSS = `
.sr [hidden]{display:none!important}
.sr .sr-step{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
.sr .sr-step p{margin:0 0 .4rem}.sr .sr-step p:last-child{margin:0}
.sr .sr-opt{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.sr .sr-opt .lbl{font-size:.8rem;color:var(--muted);min-width:4.2rem}
.sr .sr-opt .btn[aria-pressed=true]{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}
.sr .sr-lanes{display:grid;grid-template-columns:1fr;gap:.5rem}
@media (min-width:640px){.sr .sr-lanes{grid-template-columns:1fr 1fr}}
.sr .sr-lane{background:var(--surface-2);border-radius:var(--radius);padding:.45rem .55rem;border:2px solid transparent}
.sr .sr-lane.pick{border-color:var(--accent)}
.sr .sr-lane.first{border-color:var(--good)}
.sr .sr-lane header{display:flex;justify-content:space-between;align-items:baseline;gap:.4rem;font-size:.85rem}
.sr .sr-lane header b{font-size:.9rem}
.sr .sr-lane .ct{font-variant-numeric:tabular-nums;color:var(--muted);font-size:.75rem}
.sr .sr-lane canvas{display:block;width:100%;height:70px;margin-top:.3rem}
.sr .sr-place{font-weight:700;color:var(--good)}
.sr .sr-score{font-size:.9rem}
.sr .sr-goal{border:1px dashed var(--border);border-radius:var(--radius);padding:.6rem .8rem;font-size:.88rem}
.sr .sr-goal ul{margin:.3rem 0 0;padding-left:1.1rem}
.sr .sr-goal li.ok{color:var(--good)}
.sr .sr-win{background:var(--accent-soft);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
`;
function h(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function btn(text, cls = 'btn') { const b = h('button', cls, text); b.type = 'button'; return b; }

// Each algorithm sorts `a` in place and yields one event per step.
function* bubble(a) {
  for (let end = a.length - 1; end > 0; end--) {
    let swapped = false;
    for (let i = 0; i < end; i++) {
      yield ['cmp', i, i + 1];
      if (a[i] > a[i + 1]) { [a[i], a[i + 1]] = [a[i + 1], a[i]]; swapped = true; yield ['mov', i, i + 1]; }
    }
    if (!swapped) return;
  }
}
function* insertion(a) {
  for (let i = 1; i < a.length; i++) {
    for (let j = i; j > 0; j--) {
      yield ['cmp', j - 1, j];
      if (a[j - 1] > a[j]) { [a[j - 1], a[j]] = [a[j], a[j - 1]]; yield ['mov', j - 1, j]; } else break;
    }
  }
}
function* merge(a) {
  const aux = a.slice();
  function* sort(lo, hi) {
    if (hi <= lo) return;
    const mid = (lo + hi) >> 1;
    yield* sort(lo, mid); yield* sort(mid + 1, hi);
    for (let k = lo; k <= hi; k++) aux[k] = a[k];
    let i = lo, j = mid + 1;
    for (let k = lo; k <= hi; k++) {
      if (i > mid) a[k] = aux[j++];
      else if (j > hi) a[k] = aux[i++];
      else { yield ['cmp', i, j]; a[k] = aux[j] < aux[i] ? aux[j++] : aux[i++]; }
      yield ['mov', k, k];
    }
  }
  yield* sort(0, a.length - 1);
}
function* quick(a) {
  function* sort(lo, hi) {
    if (hi <= lo) return;
    const p = a[hi]; let i = lo;
    for (let j = lo; j < hi; j++) {
      yield ['cmp', j, hi];
      if (a[j] < p) { if (i !== j) { [a[i], a[j]] = [a[j], a[i]]; yield ['mov', i, j]; } i++; }
    }
    if (i !== hi) { [a[i], a[hi]] = [a[hi], a[i]]; yield ['mov', i, hi]; }
    yield* sort(lo, i - 1); yield* sort(i + 1, hi);
  }
  yield* sort(0, a.length - 1);
}
const GEN = { bubble, insertion, merge, quick };

export function makeInput(kind, n) {
  const a = Array.from({ length: n }, (_, i) => i + 1);
  if (kind === 'reversed') a.reverse();
  else if (kind === 'random') for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  else if (kind === 'nearly') for (let k = 0; k < Math.max(1, Math.round(n / 12)); k++) { const i = Math.floor(Math.random() * (n - 1)); [a[i], a[i + 1]] = [a[i + 1], a[i]]; }
  return a;
}
// Count steps without animating (handy for tests).
export function countSteps(alg, arr) {
  const a = arr.slice(); let cmp = 0, mov = 0;
  for (const [t] of GEN[alg](a)) t === 'cmp' ? cmp++ : mov++;
  return { cmp, mov, sorted: a.every((v, i) => !i || a[i - 1] <= v) };
}

export function mount(root, ctx = {}) {
  const style = h('style'); style.textContent = CSS;
  const box = h('div', 'sr stack'); box.append(style); root.append(box);
  let alive = true, raf = 0, doneCalled = false;
  let kind = 'random', n = 32, speed = 3, pick = null, racing = false, lanes = [], base = [];
  const tried = new Set(); let races = 0, right = 0;

  const step = h('div', 'sr-step');
  const optIn = h('div', 'sr-opt'), optN = h('div', 'sr-opt'), optPick = h('div', 'sr-opt');
  optIn.append(h('span', 'lbl', 'Input'));
  const inBtns = INPUTS.map(([k, label]) => { const b = btn(label, 'btn small'); b.addEventListener('click', () => { if (!racing) { kind = k; newRace(); } }); optIn.append(b); return [k, b]; });
  optN.append(h('span', 'lbl', 'Bars'));
  const nBtns = [16, 32, 48].map(v => { const b = btn(String(v), 'btn small'); b.addEventListener('click', () => { if (!racing) { n = v; newRace(); } }); optN.append(b); return [v, b]; });
  optPick.append(h('span', 'lbl', 'Your bet'));
  const pickBtns = ALGS.map(A => { const b = btn(A.name.replace(' sort', ''), 'btn small'); b.addEventListener('click', () => { if (!racing && !finished()) { pick = A.id; syncButtons(); say(`You bet on ${A.name}. ${A.note} Tap Start.`); } }); optPick.append(b); return [A.id, b]; });
  const lanesEl = h('div', 'sr-lanes');
  const ctrl = h('div', 'row');
  const startB = btn('Start the race', 'btn primary'), againB = btn('New race');
  const spWrap = h('label', 'row'); spWrap.style.flex = '1 1 9rem';
  const spS = h('input', 'slider'); spS.type = 'range'; spS.min = 1; spS.max = 8; spS.value = speed; spS.style.flex = '1';
  spWrap.append(h('span', 'muted', 'Speed'), spS);
  ctrl.append(startB, againB, spWrap);
  const score = h('div', 'sr-score muted');
  const goal = h('div', 'sr-goal');
  const win = h('div', 'sr-win'); win.hidden = true;
  box.append(step, optIn, optN, optPick, ctrl, lanesEl, score, goal, win);

  function say(...ps) { step.textContent = ''; ps.forEach(p => step.append(h('p', '', p))); }
  const css = name => getComputedStyle(box).getPropertyValue(name).trim() || '#888';
  const finished = () => lanes.length && lanes.every(L => L.done);

  function syncButtons() {
    inBtns.forEach(([k, b]) => { b.setAttribute('aria-pressed', String(k === kind)); b.disabled = racing; });
    nBtns.forEach(([v, b]) => { b.setAttribute('aria-pressed', String(v === n)); b.disabled = racing; });
    pickBtns.forEach(([id, b]) => { b.setAttribute('aria-pressed', String(id === pick)); b.disabled = racing || finished(); });
    startB.disabled = racing || !pick || finished();
    lanes.forEach(L => L.el.classList.toggle('pick', L.alg.id === pick));
  }
  function newRace() {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    racing = false; pick = null;
    base = makeInput(kind, n);
    lanesEl.textContent = '';
    lanes = ALGS.map(A => {
      const el = h('div', 'sr-lane');
      const head = h('header'); const title = h('b', '', A.name); const ct = h('span', 'ct', '0 steps');
      head.append(title, ct);
      const cv = h('canvas'); cv.setAttribute('aria-label', A.name + ' bars');
      el.append(head, cv); lanesEl.append(el);
      const arr = base.slice();
      return { alg: A, el, ct, title, cv, arr, gen: GEN[A.id](arr), cmp: 0, mov: 0, hl: null, done: false, place: 0, steps: 0 };
    });
    say(`${INPUTS.find(x => x[0] === kind)[1]} input, ${n} bars. Which algorithm will finish first? Place your bet, then start the race. Every lane does one step (one comparison or one move) per tick.`);
    syncButtons(); requestAnimationFrame(() => { if (alive) lanes.forEach(drawLane); });
  }
  function drawLane(L) {
    const cv = L.cv, w = cv.clientWidth || 300, hgt = 70, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = hgt * dpr; }
    const g = cv.getContext('2d'); if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, hgt);
    const bw = w / L.arr.length, cols = { bar: css('--muted'), cmp: css('--warn'), mov: css('--accent'), done: css('--good') };
    L.arr.forEach((v, i) => {
      let c = cols.bar;
      if (L.done) c = cols.done;
      else if (L.hl && (L.hl[1] === i || L.hl[2] === i)) c = L.hl[0] === 'cmp' ? cols.cmp : cols.mov;
      g.fillStyle = c; g.globalAlpha = c === cols.bar ? 0.55 : 1;
      const bh = (v / L.arr.length) * (hgt - 4);
      g.fillRect(i * bw + 0.5, hgt - bh, Math.max(1, bw - 1), bh);
    });
    g.globalAlpha = 1;
  }
  let finishOrder = [];
  function start() {
    if (racing || !pick) return;
    racing = true; finishOrder = []; syncButtons();
    say('And they are off! Yellow bars are being compared, coloured bars are being moved.');
    let tick = 0;
    const frame = () => {
      raf = 0; if (!alive) return;
      const per = [0, 1, 1, 2, 3, 5, 8, 14, 24][speed];
      if (speed === 1 && (tick++ % 2)) { raf = requestAnimationFrame(frame); return; }
      for (let s = 0; s < per; s++) {
        const doneNow = [];
        for (const L of lanes) {
          if (L.done) continue;
          const r = L.gen.next();
          if (r.done) { L.done = true; L.hl = null; doneNow.push(L); continue; }
          L.hl = r.value; L.steps++; r.value[0] === 'cmp' ? L.cmp++ : L.mov++;
        }
        if (doneNow.length) {
          const place = finishOrder.length ? (finishOrder[finishOrder.length - 1].steps === doneNow[0].steps ? finishOrder[finishOrder.length - 1].place : finishOrder.length + 1) : 1;
          doneNow.forEach(L => { L.place = place; finishOrder.push(L); });
        }
        if (lanes.every(L => L.done)) break;
      }
      for (const L of lanes) {
        L.ct.textContent = `${L.cmp} compares, ${L.mov} moves${L.done ? '' : ''}`;
        if (L.done && !L.title.querySelector('.sr-place')) L.title.append(h('span', 'sr-place', `  ${['', '1st', '2nd', '3rd', '4th'][L.place]}`));
        L.el.classList.toggle('first', L.done && L.place === 1);
        drawLane(L);
      }
      if (lanes.every(L => L.done)) finish(); else raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }
  function finish() {
    racing = false; races++;
    const winners = lanes.filter(L => L.place === 1);
    const ok = winners.some(L => L.alg.id === pick);
    if (ok) right++;
    tried.add(kind);
    const wn = winners.map(L => L.alg.name).join(' and ');
    const byId = Object.fromEntries(lanes.map(L => [L.alg.id, L]));
    const ps = [`${ok ? 'Good call!' : 'Not this time.'} ${wn} ${winners.length > 1 ? 'tied for' : 'took'} first place in ${winners[0].steps} steps.`];
    const nn = n;
    if (kind === 'sorted') ps.push(`On sorted input, bubble and insertion sort check each neighbour once and stop: just ${nn - 1} comparisons. Quick sort with the last bar as pivot hits its worst case: every pivot is the largest bar, so each split removes only one bar and it needs about n²/2 = ${Math.round(nn * (nn - 1) / 2)} comparisons. Merge sort does roughly the same amount of work whatever you give it.`);
    else if (kind === 'reversed') ps.push(`Reversed input is the worst case for bubble and insertion sort: every pair is out of order, so they need about n²/2 comparisons and as many moves. Quick sort with a last-bar pivot also degrades. Merge sort always splits evenly, so it shrugs this off (${byId.merge.cmp} comparisons).`);
    else if (kind === 'nearly') ps.push(`Nearly sorted data is insertion sort's home turf: each bar only slides a step or two. Real libraries exploit this: Python's and Java's object sort (Timsort) looks for runs that are already in order.`);
    else ps.push(`On random input, the n log n algorithms pull far ahead: about ${Math.round(nn * Math.log2(nn))} steps' worth of work each, against roughly n²/2 = ${Math.round(nn * nn / 2)} comparisons for bubble sort. Try 48 bars and the gap widens: doubling n roughly quadruples the slow ones' work but only a bit more than doubles the fast ones'.`);
    ps.push('Try another input, or the same one again.');
    say(...ps);
    score.textContent = `Your bets: ${right} right out of ${races}. Inputs raced: ${[...tried].map(k => INPUTS.find(x => x[0] === k)[1].toLowerCase()).join(', ')}.`;
    syncButtons(); renderGoals();
  }
  function renderGoals() {
    goal.textContent = '';
    goal.append(h('strong', '', 'Goals'));
    const ul = h('ul');
    [[tried.has('random'), 'Race on random input'], [tried.has('sorted'), 'Race on already sorted input'], [tried.has('reversed'), 'Race on reversed input'], [right >= 2, `Win 2 bets (${Math.min(right, 2)}/2)`]]
      .forEach(([ok, t]) => ul.append(h('li', ok ? 'ok' : '', (ok ? 'Done: ' : '') + t)));
    goal.append(ul);
    if (tried.has('random') && tried.has('sorted') && tried.has('reversed') && right >= 2 && !doneCalled) {
      doneCalled = true; win.hidden = false;
      win.textContent = 'There is no single best sort. Speed depends on the input as much as the algorithm, which is why real libraries mix them: a fast n log n method for big messy data, and insertion sort for small or nearly sorted pieces.';
      ctx.done && ctx.done();
    }
  }
  startB.addEventListener('click', start);
  againB.addEventListener('click', newRace);
  spS.addEventListener('input', () => { speed = +spS.value; });
  const onResize = () => { if (alive) lanes.forEach(drawLane); };
  window.addEventListener('resize', onResize);
  newRace(); renderGoals();
  return () => { alive = false; if (raf) cancelAnimationFrame(raf); raf = 0; window.removeEventListener('resize', onResize); box.remove(); };
}
