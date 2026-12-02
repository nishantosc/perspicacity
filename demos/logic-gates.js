// Logic gates from switches: flip inputs, watch gates light up, and build up to a 2-bit adder.
export const meta = { id: 'logic-gates', title: 'From switches to an adder' };

const STAGES = [
  {
    key: 'not', title: 'NOT: the flipper', inputs: ['A'], outputs: ['Out'],
    f: ([a]) => [a ? 0 : 1],
    text: 'The simplest gate. Whatever goes in, the opposite comes out. In Shannon\'s relay world, this is a relay wired so that energising it breaks the circuit instead of making it.',
  },
  {
    key: 'and', title: 'AND: switches in series', inputs: ['A', 'B'], outputs: ['Out'],
    f: ([a, b]) => [a & b], switches: 'series',
    text: 'Two switches one after the other. Current reaches the lamp only if A *and* B are both closed. Shannon\'s insight: this circuit behaves exactly like the word AND in Boole\'s logic.',
  },
  {
    key: 'or', title: 'OR: switches in parallel', inputs: ['A', 'B'], outputs: ['Out'],
    f: ([a, b]) => [a | b], switches: 'parallel',
    text: 'Two switches side by side. Current has two routes, so the lamp lights if A *or* B (or both) is closed. Series is AND, parallel is OR: circuits can be designed with algebra instead of trial and error.',
  },
  {
    key: 'xor', title: 'XOR: one or the other, not both', inputs: ['A', 'B'], outputs: ['Out'],
    f: ([a, b]) => [a ^ b],
    text: 'Exclusive OR is on when the inputs differ. It can be built from AND, OR and NOT gates. Look at its table: it is exactly the last digit of A + B.',
  },
  {
    key: 'half', title: 'Half adder: 1 + 1 = 10', inputs: ['A', 'B'], outputs: ['Sum', 'Carry'],
    f: ([a, b]) => [a ^ b, a & b],
    text: 'Feed the same two inputs into an XOR and an AND. XOR gives the sum digit; AND gives the carry. In binary, 1 + 1 = 10: sum 0, carry 1. Two gates, and the machine can add.',
  },
  {
    key: 'two', title: '2-bit adder: add numbers 0 to 3', inputs: ['A1', 'A0', 'B1', 'B0'], outputs: ['C', 'S1', 'S0'],
    f: ([a1, a0, b1, b0]) => { const s = (a1 * 2 + a0) + (b1 * 2 + b0); return [(s >> 2) & 1, (s >> 1) & 1, s & 1]; },
    text: 'A half adder adds the 1s column. Its carry flows into a full adder (two half adders plus an OR gate), which adds the 2s column. Chain 64 of these and you can add the 64-bit numbers your laptop\'s processor works with (real chips use faster carry tricks, but the idea is the same).',
  },
];

const CSS = `
.lg .lg-step{background:var(--surface-2);border-radius:var(--radius);padding:.75rem .9rem}
.lg .lg-step p{margin:.25rem 0 0}
.lg .lg-chips{display:flex;flex-wrap:wrap;gap:.35rem}
.lg .lg-chips button{font:inherit;font-size:.78rem;padding:.25rem .6rem;border-radius:999px;border:1px solid var(--border);background:var(--surface);color:var(--muted);cursor:pointer;min-height:32px;touch-action:manipulation}
.lg .lg-chips button[aria-current=true]{background:var(--accent-soft);color:var(--accent);border-color:var(--accent)}
.lg svg{width:100%;max-width:520px;display:block;margin:0 auto}
.lg .lg-sw{min-width:72px;font-family:var(--mono)}
.lg .lg-sw[aria-pressed=true]{background:var(--accent);border-color:var(--accent);color:#fff}
.lg table{border-collapse:collapse;width:100%;font-size:.88rem;font-family:var(--mono)}
.lg th,.lg td{border-bottom:1px solid var(--border);padding:.3rem .4rem;text-align:center}
.lg th{color:var(--muted);font-weight:500;font-family:var(--font)}
.lg tr.on td{background:var(--accent-soft);color:var(--accent);font-weight:600}
.lg td.q{color:var(--muted)}
.lg .lg-grid{display:grid;grid-template-columns:auto repeat(4,1fr);gap:3px;font-family:var(--mono);font-size:.85rem}
.lg .lg-grid div{padding:.35rem .2rem;text-align:center;border-radius:6px;background:var(--surface-2)}
.lg .lg-grid .h{background:transparent;color:var(--muted);font-family:var(--font);font-size:.78rem}
.lg .lg-grid .seen{background:var(--accent-soft);color:var(--accent)}
.lg .lg-grid .on{outline:2px solid var(--accent)}
.lg .lg-now{font-size:.95rem}
.lg .lg-small{font-size:.82rem}
`;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
// Turn *x* into <em>x</em> safely.
function richText(node, s) {
  s.split(/(\*[^*]+\*)/).forEach(part => {
    if (/^\*[^*]+\*$/.test(part)) node.append(el('em', '', part.slice(1, -1)));
    else if (part) node.append(document.createTextNode(part));
  });
}

// ---------- SVG drawing helpers (colours come from CSS variables) ----------
const wireStyle = on => `fill:none;stroke:${on ? 'var(--accent)' : 'var(--muted)'};stroke-width:${on ? 3.5 : 2};opacity:${on ? 1 : 0.55};stroke-linejoin:round`;
const wire = (d, on) => `<path d="${d}" style="${wireStyle(on)}"/>`;
const dot = (x, y, on) => `<circle cx="${x}" cy="${y}" r="3.5" style="fill:${on ? 'var(--accent)' : 'var(--muted)'}"/>`;
const label = (x, y, t, anchor = 'middle', size = 12, color = 'var(--text)') => `<text x="${x}" y="${y}" text-anchor="${anchor}" style="fill:${color};font-size:${size}px;font-family:var(--mono)">${t}</text>`;
function gate(type, x, y, on) {
  const st = `stroke:${on ? 'var(--accent)' : 'var(--muted)'};stroke-width:2;fill:${on ? 'var(--accent-soft)' : 'var(--surface)'}`;
  let d = '', extra = '';
  if (type === 'AND') d = `M${x} ${y} H${x + 22} A18 18 0 0 1 ${x + 22} ${y + 36} H${x} Z`;
  if (type === 'OR' || type === 'XOR') {
    const o = type === 'XOR' ? 6 : 0;
    d = `M${x + o} ${y} Q${x + o + 12} ${y + 18} ${x + o} ${y + 36} Q${x + 30} ${y + 36} ${x + 44} ${y + 18} Q${x + 30} ${y} ${x + o} ${y} Z`;
    if (type === 'XOR') extra = `<path d="M${x} ${y} Q${x + 12} ${y + 18} ${x} ${y + 36}" style="fill:none;stroke:${on ? 'var(--accent)' : 'var(--muted)'};stroke-width:2"/>`;
  }
  if (type === 'NOT') {
    d = `M${x} ${y} L${x + 34} ${y + 18} L${x} ${y + 36} Z`;
    extra = `<circle cx="${x + 38}" cy="${y + 18}" r="4" style="${st}"/>`;
  }
  return `<path d="${d}" style="${st}"/>${extra}${label(x + 18, y + 50, type, 'middle', 10, 'var(--muted)')}`;
}
function lamp(x, y, on, name) {
  return `<circle cx="${x}" cy="${y}" r="12" style="fill:${on ? 'var(--warn)' : 'var(--surface-2)'};stroke:${on ? 'var(--warn)' : 'var(--muted)'};stroke-width:2"/>` +
    label(x, y + 4, on ? '1' : '0', 'middle', 11, on ? 'var(--bg)' : 'var(--muted)') + label(x + 18, y + 4, name, 'start', 11, 'var(--muted)');
}
function inputLabel(x, y, name, v) { return label(x, y + 4, `${name}=${v}`, 'start', 12); }

function drawGateStage(stage, inp, out) {
  const p = [];
  if (stage.key === 'not') {
    const [a] = inp;
    p.push(inputLabel(8, 60, 'A', a), wire('M50 60 H130', a), gate('NOT', 130, 42, out[0]), wire('M172 60 H246', out[0]), lamp(258, 60, out[0], 'Out'));
    return svg(320, 110, p);
  }
  const [a, b] = inp;
  if (stage.key === 'half') {
    const [s, c] = out;
    p.push(inputLabel(8, 45, 'A', a), inputLabel(8, 125, 'B', b));
    p.push(wire('M50 45 H95 V32 H150', a), wire('M95 45 V112 H150', a), dot(95, 45, a));
    p.push(wire('M50 125 H115 V128 H150', b), wire('M115 125 V48 H150', b), dot(115, 125, b));
    p.push(gate('XOR', 150, 22, s), gate('AND', 150, 102, c));
    p.push(wire('M194 40 H246', s), wire('M190 120 H246', c));
    p.push(lamp(258, 40, s, 'Sum'), lamp(258, 120, c, 'Carry'));
    return svg(320, 165, p);
  }
  const type = stage.key.toUpperCase();
  const o = out[0];
  p.push(inputLabel(8, 40, 'A', a), inputLabel(8, 80, 'B', b));
  p.push(wire('M50 40 H110 V52 H140', a), wire('M50 80 H110 V68 H140', b));
  p.push(gate(type, 140, 42, o), wire(`M${type === 'AND' ? 180 : 184} 60 H246`, o), lamp(258, 60, o, 'Out'));
  return svg(320, 110, p);
}

function swPath(x, y, closed, on) {
  // contacts at x and x+40; the lever pivots on the left contact
  const lever = closed ? `M${x} ${y} L${x + 40} ${y}` : `M${x} ${y} L${x + 34} ${y - 16}`;
  return dot(x, y, on) + dot(x + 40, y, on) + `<path d="${lever}" style="${wireStyle(on)};stroke-linecap:round"/>`;
}
function drawSwitchCircuit(kind, a, b, out) {
  const p = [];
  const bulb = `<circle cx="290" cy="52" r="12" style="fill:${out ? 'var(--warn)' : 'var(--surface-2)'};stroke:${out ? 'var(--warn)' : 'var(--muted)'};stroke-width:2"/>`;
  // battery on the left side
  p.push(`<path d="M22 44 H38 M26 52 H34" style="stroke:var(--text);stroke-width:2"/>`, label(46, 52, 'power', 'start', 9, 'var(--muted)'));
  if (kind === 'series') {
    const litA = out, litB = out;
    p.push(wire('M30 44 V20 H100', out), swPath(100, 20, a, litA), wire('M140 20 H180', out), swPath(180, 20, b, litB), wire('M220 20 H290 V40', out));
    p.push(label(120, 40, 'A', 'middle', 11, 'var(--muted)'), label(200, 40, 'B', 'middle', 11, 'var(--muted)'));
  } else {
    const la = out && a, lb = out && b;
    p.push(wire('M30 44 V20 H100', out), wire('M80 20 V64 H100', out), swPath(100, 20, a, la), swPath(100, 64, b, lb));
    p.push(wire('M140 20 H170', la), wire('M140 64 H170 V20', lb), wire('M170 20 H290 V40', out));
    p.push(label(120, 12, 'A', 'middle', 11, 'var(--muted)'), label(120, 82, 'B', 'middle', 11, 'var(--muted)'));
  }
  p.push(bulb, wire('M290 64 V92 H30 V52', out));
  return svg(320, 100, p);
}

function drawAdder(inp, out, mid) {
  const [a1, a0, b1, b0] = inp, [c, s1, s0] = out;
  const p = [];
  const boxSt = on => `fill:var(--surface);stroke:${on ? 'var(--accent)' : 'var(--muted)'};stroke-width:2`;
  p.push(inputLabel(4, 30, 'A1', a1), inputLabel(4, 58, 'B1', b1), inputLabel(4, 130, 'A0', a0), inputLabel(4, 158, 'B0', b0));
  p.push(wire('M54 30 H120', a1), wire('M54 58 H120', b1), wire('M54 130 H120', a0), wire('M54 158 H120', b0));
  p.push(`<rect x="120" y="14" width="96" height="62" rx="8" style="${boxSt(s1 || c)}"/>`, label(168, 40, 'Full adder', 'middle', 11), label(168, 56, '2s column', 'middle', 9, 'var(--muted)'));
  p.push(`<rect x="120" y="114" width="96" height="62" rx="8" style="${boxSt(s0 || mid)}"/>`, label(168, 140, 'Half adder', 'middle', 11), label(168, 156, '1s column', 'middle', 9, 'var(--muted)'));
  p.push(wire('M168 114 V76', mid), label(174, 99, `carry ${mid}`, 'start', 10, mid ? 'var(--accent)' : 'var(--muted)'));
  p.push(wire('M216 30 H246', c), wire('M216 58 H246', s1), wire('M216 145 H246', s0));
  p.push(lamp(258, 30, c, '4s'), lamp(258, 58, s1, '2s'), lamp(258, 145, s0, '1s'));
  return svg(320, 185, p);
}
const svg = (w, h, parts) => `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Circuit diagram">${parts.join('')}</svg>`;

export function mount(root, ctx = {}) {
  const box = el('div', 'lg stack');
  const style = el('style'); style.textContent = CSS;
  box.append(style);
  root.append(box);

  let alive = true, finished = false;
  const listeners = [];
  const on = (n, ev, fn) => { n.addEventListener(ev, fn); listeners.push([n, ev, fn]); };
  const clear = () => { for (const [n, e, f] of listeners.splice(0)) n.removeEventListener(e, f); };
  const done = () => { if (!finished) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } } };

  let si = 0;
  const values = {};
  const seen = STAGES.map(() => new Set());
  const content = el('div', 'stack');
  box.append(content);

  function render() {
    if (!alive) return;
    clear(); content.textContent = '';
    const st = STAGES[si];
    st.inputs.forEach(k => { if (values[k] === undefined) values[k] = 0; });
    const inp = st.inputs.map(k => values[k]);
    const out = st.f(inp);
    const code = inp.reduce((acc, v) => acc * 2 + v, 0);
    seen[si].add(code);

    // stage chips
    const chips = el('div', 'lg-chips');
    STAGES.forEach((s, i) => {
      const b = el('button', '', `${i + 1}. ${s.key === 'half' ? 'half adder' : s.key === 'two' ? '2-bit adder' : s.key.toUpperCase()}`);
      b.setAttribute('aria-current', String(i === si));
      on(b, 'click', () => { si = i; render(); });
      chips.append(b);
    });
    content.append(chips);

    const card = el('div', 'lg-step');
    card.append(el('strong', '', `Step ${si + 1} of ${STAGES.length}: ${st.title}`));
    const p = el('p'); richText(p, st.text); card.append(p);
    content.append(card);

    // switches
    const sw = el('div', 'row');
    st.inputs.forEach(k => {
      const b = el('button', 'btn lg-sw', `${k} = ${values[k]}`);
      b.setAttribute('aria-pressed', String(values[k] === 1));
      b.setAttribute('aria-label', `Flip input ${k}, now ${values[k]}`);
      on(b, 'click', () => { values[k] ^= 1; render(); });
      sw.append(b);
    });
    content.append(sw);

    // drawings
    const pic = el('div');
    if (st.key === 'two') {
      const mid = values.A0 & values.B0;
      pic.innerHTML = drawAdder(inp, out, mid);
    } else {
      pic.innerHTML = (st.switches ? drawSwitchCircuit(st.switches, inp[0], inp[1], out[0]) : '') + drawGateStage(st, inp, out);
    }
    content.append(pic);

    // what is happening right now
    const now = el('div', 'lg-now');
    if (st.key === 'half') now.textContent = `${inp[0]} + ${inp[1]} = ${out[1]}${out[0]} in binary (${inp[0] + inp[1]} in ordinary numbers).`;
    else if (st.key === 'two') {
      const A = values.A1 * 2 + values.A0, Bv = values.B1 * 2 + values.B0;
      now.textContent = `A = ${values.A1}${values.A0} (${A}), B = ${values.B1}${values.B0} (${Bv}). A + B = ${out.join('')} in binary = ${A + Bv}.`;
    } else now.textContent = `${st.outputs[0]} = ${out[0]}. ${out[0] ? 'Lamp on.' : 'Lamp off.'}`;
    content.append(now);

    // truth table (or addition grid for the 2-bit adder)
    const total = 2 ** st.inputs.length;
    const found = seen[si].size;
    content.append(el('div', 'muted lg-small', found < total ? `Truth table: ${found} of ${total} rows found. Flip the switches to fill in the rest.` : `Truth table complete: all ${total} rows. This table *is* the circuit's whole behaviour.`.replace(/\*/g, '')));
    if (st.key === 'two') {
      const g = el('div', 'lg-grid');
      g.append(el('div', 'h', 'A \\ B'));
      for (let b = 0; b < 4; b++) g.append(el('div', 'h', String(b)));
      for (let a = 0; a < 4; a++) {
        g.append(el('div', 'h', String(a)));
        for (let b = 0; b < 4; b++) {
          const k = a * 4 + b; // A1 A0 B1 B0 as a 4-bit code
          const isOn = k === code;
          const c = el('div', (seen[si].has(k) ? 'seen' : '') + (isOn ? ' on' : ''), seen[si].has(k) ? (a + b).toString(2).padStart(3, '0') : '?');
          g.append(c);
        }
      }
      content.append(g);
      content.append(el('div', 'muted lg-small', 'Each square shows A + B as three binary digits (4s, 2s, 1s). Flip A1/A0 and B1/B0 to discover them all.'));
      if (found >= 5) done();
    } else {
      const table = el('table');
      const hr = el('tr');
      st.inputs.concat(st.outputs).forEach(h => hr.append(el('th', '', h)));
      table.append(hr);
      for (let r = 0; r < total; r++) {
        const bits = st.inputs.map((_, i) => (r >> (st.inputs.length - 1 - i)) & 1);
        const o = st.f(bits);
        const tr = el('tr'); if (r === code) tr.className = 'on';
        bits.forEach(v => tr.append(el('td', '', String(v))));
        o.forEach(v => tr.append(el('td', seen[si].has(r) ? '' : 'q', seen[si].has(r) ? String(v) : '?')));
        table.append(tr);
      }
      content.append(table);
    }

    const nav = el('div', 'row');
    const back = el('button', 'btn', 'Back'); back.disabled = si === 0;
    on(back, 'click', () => { si--; render(); });
    nav.append(back);
    if (si < STAGES.length - 1) {
      const nx = el('button', found === total ? 'btn primary' : 'btn', 'Next gate');
      on(nx, 'click', () => { si++; render(); });
      nav.append(nx);
    }
    content.append(nav);
  }

  render();
  return () => { alive = false; clear(); box.remove(); };
}
