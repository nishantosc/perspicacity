// A Turing machine you can step through: a tape, a head, a state, and a rule table. Three preset machines.
export const meta = { id: 'turing-machine', title: 'A Turing machine, step by step' };

const B = '_'; // blank symbol
const MOVE = { L: 'left', R: 'right', N: 'stay' };

const MACHINES = [
  {
    id: 'inc', name: 'Binary +1',
    blurb: 'Adds 1 to a binary number. The head starts on the leftmost digit, walks right to the end, then carries back to the left, exactly like adding 1 by hand.',
    inputs: ['1011', '111', '1001', '0'],
    start: 'right',
    states: ['right', 'carry'],
    symbols: ['0', '1', B],
    rules: {
      right: { '0': ['0', 'R', 'right'], '1': ['1', 'R', 'right'], [B]: [B, 'L', 'carry'] },
      carry: { '1': ['0', 'L', 'carry'], '0': ['1', 'N', 'HALT'], [B]: ['1', 'N', 'HALT'] },
    },
    result(tape) {
      const s = readTape(tape).replace(/_/g, '');
      return `The tape now reads ${s}, which is ${parseInt(s, 2)} in ordinary numbers. Two states and six rules are enough to add 1 to a number of any length.`;
    },
  },
  {
    id: 'add', name: 'Unary addition',
    blurb: 'Numbers written as tally marks: 111 means 3. The machine adds 3 + 2 by turning the + into a 1 and then rubbing out the last mark.',
    inputs: ['111+11', '1+1', '11+1111', '1111+1'],
    start: 'scan',
    states: ['scan', 'tail', 'erase'],
    symbols: ['1', '+', B],
    rules: {
      scan: { '1': ['1', 'R', 'scan'], '+': ['1', 'R', 'tail'] },
      tail: { '1': ['1', 'R', 'tail'], [B]: [B, 'L', 'erase'] },
      erase: { '1': [B, 'N', 'HALT'] },
    },
    result(tape, input) {
      const ones = readTape(tape).split('').filter(c => c === '1').length;
      const [a, b] = input.split('+').map(x => x.length);
      return `${a} + ${b} = ${ones}: the tape holds ${ones} tally marks. The machine never "knew" it was adding; it just followed five tiny rules.`;
    },
  },
  {
    id: 'bb', name: 'Busy beaver',
    blurb: 'Starts on a blank tape. The challenge: with only 3 states, write as many 1s as possible and still eventually stop. This is a champion 3-state machine.',
    inputs: [''],
    start: 'A',
    states: ['A', 'B', 'C'],
    symbols: [B, '1'],
    rules: {
      A: { [B]: ['1', 'R', 'B'], '1': ['1', 'L', 'C'] },
      B: { [B]: ['1', 'L', 'A'], '1': ['1', 'R', 'B'] },
      C: { [B]: ['1', 'L', 'B'], '1': ['1', 'N', 'HALT'] },
    },
    result(tape, input, steps) {
      const ones = readTape(tape).split('').filter(c => c === '1').length;
      return `It stopped after ${steps} steps with ${ones} ones on the tape. No 3-state machine can write more 1s and still halt. For 5 states the champion runs for 47,176,870 steps before stopping, and proving that no 5-state machine beats it took until 2024. For 6 states nobody knows: some candidates are so wild that deciding whether they ever stop is beyond anyone today.`;
    },
  },
];

function readTape(tape) {
  const keys = [...tape.keys()].filter(k => tape.get(k) !== B);
  if (!keys.length) return '';
  const lo = Math.min(...keys), hi = Math.max(...keys);
  let s = '';
  for (let i = lo; i <= hi; i++) s += tape.get(i) || B;
  return s;
}

const CSS = `
.tm .tm-step{background:var(--surface-2);border-radius:var(--radius);padding:.75rem .9rem}
.tm .tm-step p{margin:.2rem 0 0}
.tm .tm-tabs .btn[aria-pressed=true]{border-color:var(--accent);background:var(--accent-soft);color:var(--accent)}
.tm .tm-tapewrap{overflow:hidden;padding:.3rem 0}
.tm .tm-tape{display:flex;justify-content:center;gap:3px}
.tm .tm-cell{flex:0 0 auto;width:32px;height:40px;display:flex;align-items:center;justify-content:center;border:1px solid var(--border);border-radius:6px;background:var(--surface);font-family:var(--mono);font-size:1.05rem;transition:background .2s}
.tm .tm-cell.head{border-color:var(--accent);box-shadow:0 0 0 2px var(--accent);background:var(--accent-soft)}
.tm .tm-heads{display:flex;justify-content:center;gap:3px}
.tm .tm-heads span{width:32px;flex:0 0 auto;text-align:center;font-size:.75rem;color:var(--accent);font-weight:600;line-height:1.1}
.tm table{border-collapse:collapse;width:100%;font-size:.85rem}
.tm th,.tm td{border-bottom:1px solid var(--border);padding:.3rem .35rem;text-align:left}
.tm th{color:var(--muted);font-weight:500}
.tm tr.on td{background:var(--accent-soft);color:var(--accent);font-weight:600}
.tm .tm-meta{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;font-size:.88rem}
.tm .tm-halt{border-left:3px solid var(--good);padding:.5rem .75rem;background:var(--surface-2);border-radius:8px}
.tm .tm-why{border:1px dashed var(--border);border-radius:var(--radius);padding:.75rem .9rem;font-size:.92rem}
.tm .tm-why p{margin:.4rem 0}
.tm .tm-small{font-size:.82rem}
`;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
const show = s => (s === B ? 'blank' : s);

export function mount(root, ctx = {}) {
  const box = el('div', 'tm stack');
  const style = el('style'); style.textContent = CSS;
  box.append(style);
  root.append(box);

  let alive = true, timer = 0, finished = false;
  const halted = new Set();
  const listeners = [];
  const on = (n, ev, fn) => { n.addEventListener(ev, fn); listeners.push([n, ev, fn]); };
  const stopRun = () => { if (timer) clearTimeout(timer); timer = 0; };
  const done = () => { if (!finished) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } } };

  // ----- layout -----
  const tabs = el('div', 'row tm-tabs');
  const intro = el('div', 'tm-step');
  const introH = el('strong'); const introP = el('p');
  intro.append(introH, introP);
  const inputRow = el('div', 'row');
  const inputLab = el('span', 'mono tm-small');
  const inputBtn = el('button', 'btn', 'Other input');
  inputRow.append(inputLab, inputBtn);
  const tapeWrap = el('div', 'tm-tapewrap');
  const tapeRow = el('div', 'tm-tape'); const headRow = el('div', 'tm-heads');
  tapeWrap.append(tapeRow, headRow);
  const meta = el('div', 'tm-meta');
  const stateChip = el('span', 'chip'); const stepChip = el('span', 'chip');
  meta.append(stateChip, stepChip);
  const say = el('div', 'tm-step');
  const controls = el('div', 'row');
  const stepBtn = el('button', 'btn primary', 'Step');
  const runBtn = el('button', 'btn', 'Run');
  const resetBtn = el('button', 'btn', 'Reset');
  controls.append(stepBtn, runBtn, resetBtn);
  const speedLab = el('label', 'muted tm-small', 'Speed');
  const speed = el('input', 'slider'); speed.type = 'range'; speed.min = '1'; speed.max = '10'; speed.value = '5';
  speed.setAttribute('aria-label', 'Run speed');
  const tableTitle = el('strong', '', 'The rule table (the whole "program")');
  const table = el('table');
  const haltBox = el('div', 'tm-halt'); haltBox.hidden = true;
  const why = el('div', 'tm-why'); why.hidden = true;
  why.innerHTML = '';
  [
    ['b', 'Why this matters: the halting problem'],
    ['p', 'Every machine here stopped. But could you write one master program that looks at any machine plus its input and answers, "will this ever stop?" Turing proved in 1936 that no such program can exist.'],
    ['p', 'The trick: suppose a perfect checker existed. Build a contrary machine that asks the checker about itself and then does the opposite: if told "you will stop", it loops forever; if told "you will loop", it stops at once. Whatever the checker says about it is wrong, so the perfect checker cannot exist.'],
    ['p', 'That is why no antivirus, compiler or code reviewer can ever be perfect at predicting what all programs do. The busy beaver shows the same wall from the other side: past a handful of states, "does it stop?" becomes unanswerable in practice.'],
  ].forEach(([t, s]) => why.append(el(t, '', s)));

  box.append(tabs, intro, inputRow, tapeWrap, meta, say, controls, speedLab, speed, tableTitle, table, haltBox, why);

  // ----- state -----
  let mIdx = 0, inIdx = 0, tape, head, state, steps, isHalted, lastRule;

  function load() {
    stopRun();
    const m = MACHINES[mIdx];
    const input = m.inputs[inIdx];
    tape = new Map();
    [...input].forEach((c, i) => tape.set(i, c));
    head = 0; state = m.start; steps = 0; isHalted = false; lastRule = null;
    introH.textContent = m.name;
    introP.textContent = m.blurb;
    inputLab.textContent = input ? `Input: ${input}` : 'Input: a blank tape';
    inputBtn.hidden = m.inputs.length < 2;
    haltBox.hidden = true;
    say.textContent = 'Press Step to make the machine do one thing: read the symbol under the head, look up the matching rule, write, move, change state.';
    render();
  }

  function step() {
    if (isHalted) return;
    const m = MACHINES[mIdx];
    const sym = tape.get(head) || B;
    const rule = m.rules[state] && m.rules[state][sym];
    if (!rule) { halt(`No rule for state ${state} reading ${show(sym)}, so the machine stops.`); return; }
    const [w, mv, next] = rule;
    lastRule = [state, sym];
    const from = state;
    tape.set(head, w);
    head += mv === 'L' ? -1 : mv === 'R' ? 1 : 0;
    steps++;
    state = next;
    const moveTxt = mv === 'N' ? 'stay put' : `move ${MOVE[mv]}`;
    const nextTxt = next === 'HALT' ? 'and HALT' : next === from ? `stay in state ${next}` : `switch to state ${next}`;
    say.textContent = `Step ${steps}: in state ${from}, reading ${show(sym)} → write ${show(w)}, ${moveTxt}, ${nextTxt}.`;
    if (next === 'HALT') { halt(); return; }
    render();
  }

  function halt(extra) {
    isHalted = true; stopRun();
    const m = MACHINES[mIdx];
    haltBox.textContent = '';
    haltBox.append(el('strong', '', 'Halted. '), document.createTextNode((extra ? extra + ' ' : '') + m.result(tape, m.inputs[inIdx], steps)));
    haltBox.hidden = false;
    why.hidden = false;
    halted.add(m.id);
    if (halted.size >= 2) done();
    render();
  }

  function render() {
    if (!alive) return;
    const m = MACHINES[mIdx];
    // tabs
    tabs.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === mIdx)));
    // tape window sized to the container
    const w = tapeWrap.clientWidth || 300;
    const R = Math.max(3, Math.min(9, Math.floor((w / 35 - 1) / 2)));
    tapeRow.textContent = ''; headRow.textContent = '';
    for (let i = head - R; i <= head + R; i++) {
      const s = tape.get(i) || B;
      const c = el('div', 'tm-cell' + (i === head ? ' head' : ''), s === B ? '' : s);
      c.setAttribute('aria-label', i === head ? `head on ${show(s)}` : show(s));
      tapeRow.append(c);
      headRow.append(el('span', '', i === head ? '▲' : ''));
    }
    stateChip.textContent = isHalted ? 'State: HALT' : `State: ${state}`;
    stepChip.textContent = `Steps: ${steps}`;
    // table
    table.textContent = '';
    const thead = el('tr');
    ['In state', 'Reading', 'Write', 'Move', 'Next'].forEach(h => thead.append(el('th', '', h)));
    table.append(thead);
    const cur = isHalted ? null : [state, tape.get(head) || B];
    m.states.forEach(s => m.symbols.forEach(sym => {
      const r = m.rules[s][sym];
      if (!r) return;
      const tr = el('tr');
      if (cur && cur[0] === s && cur[1] === sym) tr.className = 'on';
      [s, show(sym), show(r[0]), MOVE[r[1]], r[2]].forEach(t => tr.append(el('td', 'mono', t)));
      table.append(tr);
    }));
    stepBtn.disabled = isHalted;
    runBtn.disabled = isHalted;
    runBtn.textContent = timer ? 'Pause' : 'Run';
  }

  function tick() {
    timer = 0;
    if (!alive || isHalted) { render(); return; }
    step();
    if (!isHalted && alive) timer = setTimeout(tick, 1100 - Number(speed.value) * 100);
    render();
  }

  MACHINES.forEach((m, i) => {
    const b = el('button', 'btn', m.name);
    on(b, 'click', () => { mIdx = i; inIdx = 0; load(); });
    tabs.append(b);
  });
  on(stepBtn, 'click', () => { stopRun(); step(); });
  on(runBtn, 'click', () => {
    if (timer) { stopRun(); render(); return; }
    timer = setTimeout(tick, 0); render();
  });
  on(resetBtn, 'click', load);
  on(inputBtn, 'click', () => { inIdx = (inIdx + 1) % MACHINES[mIdx].inputs.length; load(); });
  const onResize = () => render();
  on(window, 'resize', onResize);

  load();
  return () => {
    alive = false; stopRun();
    for (const [n, e, f] of listeners.splice(0)) n.removeEventListener(e, f);
    box.remove();
  };
}

// Exported for testing.
export { MACHINES };
