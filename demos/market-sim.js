// Market sim: ten buyers and ten sellers of mangoes. Set the price, a ceiling, a floor or a tax,
// and watch shortages, surpluses, deadweight loss and the price signal.
export const meta = { id: 'market-sim', title: 'The mango market' };

const CSS = `
.ms .ms-modes{display:flex;flex-wrap:wrap;gap:.4rem}
.ms .ms-mode[aria-pressed=true]{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}
.ms .ms-sl{display:grid;grid-template-columns:1fr auto;gap:.1rem .5rem;align-items:center;font-size:.92rem}
.ms .ms-sl .slider{grid-column:1 / -1;min-height:32px}
.ms .ms-sl b{font-variant-numeric:tabular-nums}
.ms .ms-chart{width:100%;height:auto;display:block;touch-action:pan-y}
.ms .ms-people{display:grid;grid-template-columns:auto 1fr;gap:.35rem .5rem;align-items:center;font-size:.8rem}
.ms .ms-row{display:flex;flex-wrap:wrap;gap:.25rem}
.ms .ms-p{min-width:2.4rem;text-align:center;padding:.2rem .3rem;border-radius:8px;border:1px solid var(--border);background:var(--surface-2);color:var(--muted);font-variant-numeric:tabular-nums}
.ms .ms-p.trade{background:var(--accent-soft);border-color:var(--accent);color:var(--text);font-weight:600}
.ms .ms-p.want{border:1px dashed var(--warn);color:var(--warn);font-weight:600}
.ms .ms-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:.4rem}
.ms .ms-stat{background:var(--surface-2);border-radius:var(--radius);padding:.45rem .6rem;font-size:.8rem}
.ms .ms-stat b{display:block;font-size:1.05rem;font-variant-numeric:tabular-nums}
.ms .ms-stat.bad b{color:var(--bad)}
.ms .ms-stat.good b{color:var(--good)}
.ms .ms-step{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .85rem;font-size:.9rem}
.ms .ms-step p{margin:0}
.ms .ms-goal{border:1px dashed var(--border);border-radius:var(--radius);padding:.6rem .8rem;font-size:.88rem}
.ms .ms-goal ul{margin:.3rem 0 0;padding-left:1.1rem}
.ms .ms-goal li.ok{color:var(--good)}
.ms .ms-win{background:var(--accent-soft);color:var(--text);border-radius:var(--radius);padding:.7rem .85rem;font-size:.9rem}
.ms .ms-chk{display:flex;gap:.5rem;align-items:center;font-size:.9rem;min-height:44px}
.ms .ms-chk input{width:1.2rem;height:1.2rem;accent-color:var(--accent)}
`;

// What each buyer would pay for a kilo, and what it costs each seller to supply one (rupees).
export const BUYERS = [100, 90, 80, 70, 60, 50, 40, 30, 20, 10];
export const SELLERS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
const PMAX = 130;

export const qd = (p, buyers = BUYERS) => buyers.filter(v => v >= p).length;
export const qs = (p, costs = SELLERS) => costs.filter(c => c <= p).length;

// The price buyers pay that clears the market when sellers keep (price minus tax).
export function clearing(costs, tax = 0, buyers = BUYERS) {
  const ok = [];
  for (let p = 0; p <= PMAX; p++) if (qd(p, buyers) === qs(p - tax, costs) && qd(p, buyers) > 0) ok.push(p);
  if (!ok.length) return { p: null, lo: null, hi: null };
  // take the middle of the longest run of clearing prices
  const lo = ok[0]; let hi = lo;
  while (ok.includes(hi + 1)) hi++;
  return { p: Math.round((lo + hi) / 2), lo, hi };
}

// Full outcome of a market setting. mode: free | ceiling | floor | tax. x = slider value.
export function outcome(mode, x, shock = false) {
  const costs = SELLERS.map(c => c + (shock ? 20 : 0));
  const eq = clearing(costs, 0);
  const tax = mode === 'tax' ? x : 0;
  let p;
  if (mode === 'free') p = x;
  else if (mode === 'ceiling') p = Math.min(eq.p, x);
  else if (mode === 'floor') p = Math.max(eq.p, x);
  else p = clearing(costs, tax).p ?? eq.p;
  const D = qd(p), S = qs(p - tax, costs);
  const q = Math.min(D, S);
  // Efficient pairing: the keenest buyers trade with the cheapest sellers.
  const gains = BUYERS.map((v, i) => v - costs[i]);
  const qStar = gains.filter(g => g >= 0).length;
  const maxSurplus = gains.slice(0, qStar).reduce((a, b) => a + b, 0);
  const cs = BUYERS.slice(0, q).reduce((a, v) => a + (v - p), 0);
  const ps = costs.slice(0, q).reduce((a, c) => a + (p - tax - c), 0);
  const rev = tax * q;
  const dwl = maxSurplus - (cs + ps + rev);
  return { p, tax, D, S, q, qStar, eq, costs, cs, ps, rev, dwl, maxSurplus, shortage: Math.max(0, D - S), surplus: Math.max(0, S - D) };
}

const SVGNS = 'http://www.w3.org/2000/svg';
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function sv(tag, attrs, text) { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; }
const rs = n => '₹' + Math.round(n);

const MODES = [
  { id: 'free', label: 'Free market', slider: 'Price you set', min: 0, max: 120, start: 90 },
  { id: 'ceiling', label: 'Price ceiling', slider: 'Legal maximum price', min: 0, max: 120, start: 35 },
  { id: 'floor', label: 'Price floor', slider: 'Legal minimum price', min: 0, max: 120, start: 75 },
  { id: 'tax', label: 'Tax', slider: 'Tax per kilo', min: 0, max: 60, start: 20 },
];

export function mount(el0, ctx = {}) {
  const root = el('div', 'ms stack');
  const style = document.createElement('style'); style.textContent = CSS; root.append(style);
  el0.append(root);

  const state = { mode: 'free', x: { free: 90, ceiling: 35, floor: 75, tax: 20 }, shock: false,
    goals: { clear: false, short: false, glut: false, dwl: false, signal: false }, doneSent: false, alive: true };

  const intro = el('p', 'muted', 'A weekly mango market. Ten buyers each value a kilo differently; ten sellers each have a different cost. Set the price and see who trades.');
  intro.style.margin = '0';
  const modes = el('div', 'ms-modes');
  const modeBtns = MODES.map(m => {
    const b = el('button', 'btn ms-mode', m.label); b.type = 'button';
    b.addEventListener('click', () => { state.mode = m.id; render(); });
    modes.append(b); return b;
  });

  const slWrap = el('label', 'ms-sl');
  const slLabel = el('span'); const slVal = el('b');
  const slider = document.createElement('input'); slider.type = 'range'; slider.className = 'slider'; slider.step = '1';
  slider.addEventListener('input', () => { state.x[state.mode] = +slider.value; render(); });
  slWrap.append(slLabel, slVal, slider);

  const chk = el('label', 'ms-chk');
  const shockBox = document.createElement('input'); shockBox.type = 'checkbox';
  shockBox.addEventListener('change', () => { state.shock = shockBox.checked; render(); });
  chk.append(shockBox, el('span', null, 'Bad harvest: every seller\'s cost rises by ₹20'));

  const svg = sv('svg', { viewBox: '0 0 360 240', class: 'ms-chart', role: 'img', 'aria-label': 'Supply and demand chart' });

  const people = el('div', 'ms-people');
  const buyRow = el('div', 'ms-row'), sellRow = el('div', 'ms-row');
  people.append(el('span', 'muted', 'Buyers'), buyRow, el('span', 'muted', 'Sellers'), sellRow);
  const legend = el('p', 'muted', 'Filled = trades. Dashed = wants to trade but cannot. Grey = priced out.');
  legend.style.cssText = 'margin:0;font-size:.78rem';

  const stats = el('div', 'ms-stats');
  const step = el('div', 'ms-step');
  const goal = el('div', 'ms-goal');
  const win = el('div', 'ms-win'); win.hidden = true;

  root.append(intro, modes, slWrap, chk, svg, people, legend, stats, step, goal, win);

  function stat(label, value, cls) { const d = el('div', 'ms-stat' + (cls ? ' ' + cls : '')); d.append(el('b', null, value), el('span', 'muted', label)); return d; }

  function draw(o) {
    const cs = getComputedStyle(el0);
    const C = n => cs.getPropertyValue(n).trim() || '#888';
    const col = { text: C('--text'), muted: C('--muted'), border: C('--border'), accent: C('--accent'), good: C('--good'), bad: C('--bad'), warn: C('--warn') };
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const L = 34, R = 350, T = 12, B = 206;
    const X = q => L + (q / 10) * (R - L);
    const Y = p => B - (p / 120) * (B - T);
    // axes and grid
    for (let p = 0; p <= 120; p += 20) {
      svg.append(sv('line', { x1: L, x2: R, y1: Y(p), y2: Y(p), stroke: col.border, 'stroke-width': 0.6 }));
      svg.append(sv('text', { x: L - 5, y: Y(p) + 3.5, 'text-anchor': 'end', 'font-size': 9, fill: col.muted }, String(p)));
    }
    for (let q = 0; q <= 10; q += 2) svg.append(sv('text', { x: X(q), y: B + 13, 'text-anchor': 'middle', 'font-size': 9, fill: col.muted }, String(q)));
    svg.append(sv('text', { x: (L + R) / 2, y: 236, 'text-anchor': 'middle', 'font-size': 10, fill: col.muted }, 'kilos traded'));
    svg.append(sv('text', { x: 10, y: T + 4, 'font-size': 10, fill: col.muted }, '₹'));
    // deadweight loss: trades that would have helped both sides but do not happen
    for (let i = o.q; i < o.qStar; i++) {
      const v = BUYERS[i], c = o.costs[i];
      svg.append(sv('rect', { x: X(i), y: Y(v), width: X(i + 1) - X(i), height: Y(c) - Y(v), fill: col.bad, 'fill-opacity': 0.22 }));
    }
    // gains from trades that happen
    for (let i = 0; i < o.q; i++) {
      const v = BUYERS[i], c = o.costs[i];
      svg.append(sv('rect', { x: X(i), y: Y(v), width: X(i + 1) - X(i), height: Y(c) - Y(v), fill: col.good, 'fill-opacity': 0.14 }));
    }
    const stepPath = vals => { let d = `M ${X(0)} ${Y(vals[0])}`; vals.forEach((v, i) => { d += ` L ${X(i)} ${Y(v)} L ${X(i + 1)} ${Y(v)}`; }); return d; };
    svg.append(sv('path', { d: stepPath(BUYERS), fill: 'none', stroke: col.accent, 'stroke-width': 2.2 }));
    svg.append(sv('path', { d: stepPath(o.costs.map(c => Math.min(c, 125))), fill: 'none', stroke: col.warn, 'stroke-width': 2.2 }));
    if (o.tax > 0) svg.append(sv('path', { d: stepPath(o.costs.map(c => Math.min(c + o.tax, 125))), fill: 'none', stroke: col.warn, 'stroke-width': 1.4, 'stroke-dasharray': '4 3' }));
    svg.append(sv('text', { x: X(0.15), y: Y(BUYERS[0]) - 4, 'font-size': 10, fill: col.accent }, 'demand'));
    svg.append(sv('text', { x: X(1.08), y: Y(o.costs[1]) + 12, 'font-size': 10, fill: col.warn }, o.tax ? 'supply (dashed: with tax)' : 'supply'));
    // price line
    const yP = Y(Math.min(o.p, 120));
    svg.append(sv('line', { x1: L, x2: R, y1: yP, y2: yP, stroke: col.text, 'stroke-width': 1.4, 'stroke-dasharray': state.mode === 'free' ? '' : '6 3' }));
    const tag = state.mode === 'ceiling' ? 'price (ceiling ' + rs(state.x.ceiling) + ')' : state.mode === 'floor' ? 'price (floor ' + rs(state.x.floor) + ')' : 'price ' + rs(o.p);
    svg.append(sv('text', { x: R - 2, y: yP - 4, 'text-anchor': 'end', 'font-size': 10, fill: col.text, 'font-weight': 600 }, tag));
    if (state.mode === 'ceiling' && state.x.ceiling > o.p) svg.append(sv('line', { x1: L, x2: R, y1: Y(state.x.ceiling), y2: Y(state.x.ceiling), stroke: col.muted, 'stroke-dasharray': '2 3' }));
    if (state.mode === 'floor' && state.x.floor < o.p) svg.append(sv('line', { x1: L, x2: R, y1: Y(state.x.floor), y2: Y(state.x.floor), stroke: col.muted, 'stroke-dasharray': '2 3' }));
    // quantity demanded and supplied markers
    if (o.D !== o.S) {
      svg.append(sv('circle', { cx: X(o.D), cy: yP, r: 4, fill: col.accent }));
      svg.append(sv('circle', { cx: X(o.S), cy: yP, r: 4, fill: col.warn }));
    }
  }

  function render() {
    if (!state.alive) return;
    const m = MODES.find(z => z.id === state.mode);
    modeBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(MODES[i].id === state.mode)));
    slider.min = m.min; slider.max = m.max; slider.value = state.x[state.mode];
    slLabel.textContent = m.slider; slVal.textContent = rs(state.x[state.mode]);
    const o = outcome(state.mode, state.x[state.mode], state.shock);
    draw(o);

    // people chips
    buyRow.textContent = ''; sellRow.textContent = '';
    BUYERS.forEach((v, i) => {
      const wants = v >= o.p; const trades = i < o.q;
      const c = el('span', 'ms-p' + (trades ? ' trade' : wants ? ' want' : ''), rs(v));
      c.title = trades ? 'buys' : wants ? 'wants to buy, no seller' : 'price too high';
      buyRow.append(c);
    });
    o.costs.forEach((c0, i) => {
      const wants = c0 <= o.p - o.tax; const trades = i < o.q;
      const c = el('span', 'ms-p' + (trades ? ' trade' : wants ? ' want' : ''), rs(c0));
      c.title = trades ? 'sells' : wants ? 'wants to sell, no buyer' : 'price too low';
      sellRow.append(c);
    });

    stats.textContent = '';
    stats.append(stat('buyers want', o.D + ' kg'), stat('sellers offer', o.S + ' kg'), stat('kilos traded', o.q + ' kg'));
    if (o.shortage) stats.append(stat('shortage', o.shortage + ' kg', 'bad'));
    else if (o.surplus) stats.append(stat('unsold surplus', o.surplus + ' kg', 'bad'));
    else stats.append(stat('market clears', 'yes', 'good'));
    stats.append(stat('buyers\' gain', rs(o.cs)), stat('sellers\' gain', rs(o.ps)));
    if (o.tax) stats.append(stat('tax collected', rs(o.rev)));
    stats.append(stat('deadweight loss', rs(o.dwl), o.dwl > 0 ? 'bad' : 'good'));

    // explanations
    let msg;
    const eqTxt = o.eq.lo === o.eq.hi ? rs(o.eq.p) : 'between ' + rs(o.eq.lo) + ' and ' + rs(o.eq.hi);
    if (state.mode === 'free') {
      if (o.shortage) msg = `At ${rs(o.p)}, ${o.D} buyers want mangoes but only ${o.S} sellers will sell. That shortage is a signal: buyers would bid the price up. Try raising it.`;
      else if (o.surplus) msg = `At ${rs(o.p)}, ${o.S} sellers bring mangoes but only ${o.D} buyers want them. Unsold fruit piles up, so sellers would cut prices. Try lowering it.`;
      else msg = `Cleared! At ${rs(o.p)} the number who want to buy equals the number who want to sell (${o.q} kg). Every trade that benefits both sides happens, so deadweight loss is zero. Now try the other buttons.`;
      if (state.shock && !o.shortage && !o.surplus) msg += ' Notice the bad harvest pushed the clearing price up: the higher price tells buyers to cut back and tells everyone mangoes are scarcer, without a single announcement.';
    } else if (state.mode === 'ceiling') {
      if (state.x.ceiling >= o.eq.lo) msg = `A ceiling of ${rs(state.x.ceiling)} is above the market price (${eqTxt}), so it does nothing. Slide it lower.`;
      else msg = `The law caps the price at ${rs(o.p)}. ${o.D} buyers want mangoes, but only ${o.S} sellers can cover their costs. A shortage of ${o.shortage} kg appears, and ${rs(o.dwl)} of gains vanish (red bars). In real life, who gets the scarce mangoes is decided by queues, luck or connections, often making things worse than shown.`;
    } else if (state.mode === 'floor') {
      if (state.x.floor <= o.eq.hi) msg = `A floor of ${rs(state.x.floor)} is below the market price (${eqTxt}), so it does nothing. Slide it higher.`;
      else msg = `The law says no sale below ${rs(o.p)}. Sellers love it and ${o.S} bring fruit, but only ${o.D} buyers will pay. ${o.surplus} kg goes unsold. Minimum support prices for crops and minimum wages work like floors, and economists debate when their benefits outweigh this cost.`;
    } else {
      if (!o.tax) msg = 'With no tax, the market clears as normal. Slide the tax up.';
      else msg = `A tax of ${rs(o.tax)} per kilo opens a gap: buyers pay ${rs(o.p)} but sellers keep ${rs(o.p - o.tax)}. Trades drop from ${o.qStar} to ${o.q} kg. The government collects ${rs(o.rev)}, but ${rs(o.dwl)} of gains simply disappear: trades that would have helped both sides no longer happen. That lost value is deadweight loss.`;
    }
    step.textContent = ''; step.append(el('p', null, msg));

    // goals
    if (state.mode === 'free' && !o.shortage && !o.surplus) { state.goals.clear = true; if (state.shock) state.goals.signal = true; }
    if (state.mode === 'ceiling' && o.shortage > 0) state.goals.short = true;
    if (state.mode === 'floor' && o.surplus > 0) state.goals.glut = true;
    if (state.mode === 'tax' && o.dwl > 0) state.goals.dwl = true;
    const G = [
      ['clear', 'Free market: find the price that clears the market'],
      ['short', 'Set a price ceiling that causes a shortage'],
      ['glut', 'Set a price floor that causes a surplus'],
      ['dwl', 'Add a tax and spot the deadweight loss'],
      ['signal', 'Tick bad harvest and find the new clearing price'],
    ];
    goal.textContent = '';
    goal.append(el('strong', null, 'Challenges'));
    const ul = el('ul');
    G.forEach(([k, t]) => { const li = el('li', state.goals[k] ? 'ok' : '', (state.goals[k] ? 'Done: ' : '') + t); ul.append(li); });
    goal.append(ul);
    const all = G.every(([k]) => state.goals[k]);
    win.hidden = !all;
    if (all) {
      win.textContent = 'All done. You have seen the core of Hayek and Adam Smith in one market: a free price coordinates buyers and sellers who never talk, and when rules block the price from moving, the information it carries gets lost.';
      if (!state.doneSent) { state.doneSent = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } }
    }
  }

  render();
  return () => { state.alive = false; root.remove(); };
}
