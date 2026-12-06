// Unit-economics lab: pick a channel, a price and an ad budget; customers respond.
// Learn CAC, LTV, LTV:CAC and payback by hunting for the most profitable setup.
export const meta = { id: 'unit-economics', title: 'Price it, sell it, keep it' };

const CSS = `
.ue [hidden]{display:none!important}
.ue .ue-ch{display:flex;flex-wrap:wrap;gap:.4rem}
.ue .ue-ch .btn[aria-pressed=true]{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}
.ue .ue-note{font-size:.84rem;color:var(--muted);margin:0}
.ue label{display:flex;flex-direction:column;gap:.2rem;font-size:.9rem}
.ue .ue-lab{display:flex;justify-content:space-between;gap:.5rem}
.ue .ue-lab span:last-child{font-weight:600;font-variant-numeric:tabular-nums}
.ue input[type=range]{width:100%}
.ue .ue-res{display:grid;grid-template-columns:repeat(2,1fr);gap:.4rem}
.ue .ue-r{background:var(--surface-2);border-radius:var(--radius);padding:.45rem .6rem;min-width:0}
.ue .ue-r small{display:block;color:var(--muted);font-size:.74rem}
.ue .ue-r b{font-size:1.05rem;font-variant-numeric:tabular-nums}
.ue .ue-r.good b{color:var(--good)}.ue .ue-r.bad b{color:var(--bad)}.ue .ue-r.warn b{color:var(--warn)}
.ue .ue-chart{width:100%;height:auto;display:block;background:var(--surface-2);border-radius:var(--radius)}
.ue .ue-goal{border:1px dashed var(--border);border-radius:var(--radius);padding:.6rem .8rem;font-size:.88rem}
.ue .ue-goal ul{margin:.3rem 0 0;padding-left:1.1rem}
.ue .ue-goal li.ok{color:var(--good)}
.ue .ue-say{background:var(--surface-2);border-radius:var(--radius);padding:.6rem .8rem;font-size:.9rem}
.ue .ue-win{background:var(--accent-soft);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
@media (min-width:560px){.ue .ue-res{grid-template-columns:repeat(3,1fr)}}
`;

// Each channel brings a different crowd: how many leads money buys, how many convert,
// what they are willing to pay (median), and how fast they leave.
export const CHANNELS = {
  search: { name: 'Search ads', blurb: 'People already looking for a solution. Pricey clicks, solid buyers.', leads: 1000, curve: 0.85, conv: 0.08, wtp: 45, churn: 0.04 },
  social: { name: 'Social and influencers', blurb: 'Cheap reach, impulsive signups, low willingness to pay, quick to leave.', leads: 4500, curve: 0.8, conv: 0.05, wtp: 16, churn: 0.09 },
  sales: { name: 'Sales team', blurb: 'Slow and expensive per deal, but businesses pay more and stay for years.', leads: 55, curve: 0.8, conv: 0.2, wtp: 260, churn: 0.025 },
};
export const PRICES = [5, 8, 10, 12, 15, 19, 24, 29, 35, 39, 45, 49, 59, 69, 79, 99, 129, 149, 199, 249, 299, 399, 499];
export const SERVE = 4; // cost to serve one customer for a month (servers, support, payment fees)
export const MONTHS = 24;

export function evaluate(chKey, price, spend) {
  const ch = CHANNELS[chKey];
  const leads = spend > 0 ? ch.leads * Math.pow(spend / 10000, ch.curve) : 0;
  const share = 1 / (1 + Math.pow(price / ch.wtp, 2.5)); // fraction of leads who think it's worth it
  const newPerMonth = leads * ch.conv * share;
  const churn = Math.min(0.6, ch.churn * (0.7 + 0.6 * Math.min(2.5, price / ch.wtp)));
  const unit = price - SERVE; // gross profit per customer per month
  const cac = newPerMonth > 0 ? spend / newPerMonth : Infinity;
  const ltv = unit > 0 ? unit / churn : unit; // simple LTV: monthly gross profit / monthly churn
  const payback = unit > 0 ? cac / unit : Infinity;
  let active = 0, profit = 0;
  const curve = [];
  for (let m = 1; m <= MONTHS; m++) { active = active * (1 - churn) + newPerMonth; profit += active * unit - spend; curve.push(profit); }
  return { newPerMonth, churn, cac, ltv, ratio: isFinite(cac) && cac > 0 ? ltv / cac : 0, payback, profit, active, curve };
}

export function bestPossible() {
  let best = { profit: -Infinity };
  for (const k in CHANNELS) for (const p of PRICES) for (let s = 0; s <= 50000; s += 2500) {
    const r = evaluate(k, p, s); if (r.profit > best.profit) best = { ...r, ch: k, price: p, spend: s };
  }
  return best;
}

const money = v => !isFinite(v) ? '–' : (v < 0 ? '-' : '') + '$' + (Math.abs(v) >= 1e6 ? (Math.abs(v) / 1e6).toFixed(2) + 'M' : Math.abs(v) >= 1e4 ? Math.round(Math.abs(v) / 1e3) + 'k' : Math.round(Math.abs(v)).toLocaleString('en-US'));
function h(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
const SVGNS = 'http://www.w3.org/2000/svg';
function sv(tag, attrs) { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }

export function mount(root, ctx = {}) {
  const style = h('style'); style.textContent = CSS;
  const box = h('div', 'ue stack'); box.append(style); root.append(box);
  const best = bestPossible();
  let ch = 'search', tests = [], doneCalled = false, bestPct = 0;
  const goals = { three: false, healthy: false, ninety: false };

  const intro = h('p', 'ue-note', 'You sell a subscription app. Pick where you find customers, what you charge each month and how much you spend on that channel. Each test runs the business for 24 months. Hunt for the setup that makes the most profit.');
  const chRow = h('div', 'ue-ch'); const chBtns = {};
  for (const k in CHANNELS) { const b = h('button', 'btn', CHANNELS[k].name); b.type = 'button'; b.addEventListener('click', () => { ch = k; sync(); }); chBtns[k] = b; chRow.append(b); }
  const chNote = h('p', 'ue-note');

  function slider(label, max, val, fmt) {
    const l = h('label'); const lab = h('div', 'ue-lab'); const out = h('span'); lab.append(h('span', null, label), out);
    const inp = document.createElement('input'); inp.type = 'range'; inp.className = 'slider'; inp.min = 0; inp.max = max; inp.step = 1; inp.value = val;
    inp.addEventListener('input', () => { out.textContent = fmt(+inp.value); });
    out.textContent = fmt(val); l.append(lab, inp); return { l, inp };
  }
  const cPrice = slider('Price per month', PRICES.length - 1, PRICES.indexOf(19), i => '$' + PRICES[i]);
  const cSpend = slider('Monthly spend on this channel', 20, 4, i => money(i * 2500));

  const run = h('button', 'btn primary', 'Run a 24-month test'); run.type = 'button';
  const res = h('div', 'ue-res');
  const R = {};
  for (const [k, lab] of [['newc', 'New customers / mo'], ['cac', 'CAC'], ['ltv', 'LTV'], ['ratio', 'LTV : CAC'], ['payback', 'CAC payback'], ['profit', '24-month profit']]) {
    const c = h('div', 'ue-r'); const b = h('b', null, '–'); c.append(h('small', null, lab), b); res.append(c); R[k] = { c, b };
  }
  const say = h('div', 'ue-say', 'Run your first test. Then change one thing at a time, like a scientist.');
  const svg = sv('svg', { viewBox: '0 0 600 230', class: 'ue-chart', role: 'img', 'aria-label': 'Profit of each test by price' });
  const goal = h('div', 'ue-goal');
  const win = h('div', 'ue-win'); win.hidden = true;
  box.append(intro, chRow, chNote, cPrice.l, cSpend.l, run, res, say, svg, goal, win);

  function sync() {
    for (const k in chBtns) chBtns[k].setAttribute('aria-pressed', String(k === ch));
    chNote.textContent = CHANNELS[ch].blurb;
  }

  function setR(k, text, tone) { R[k].b.textContent = text; R[k].c.className = 'ue-r' + (tone ? ' ' + tone : ''); }

  function test() {
    const price = PRICES[+cPrice.inp.value], spend = +cSpend.inp.value * 2500;
    const r = evaluate(ch, price, spend);
    tests.push({ ch, price, spend, profit: r.profit });
    setR('newc', Math.round(r.newPerMonth).toLocaleString('en-US'));
    setR('cac', money(r.cac));
    setR('ltv', money(r.ltv), r.ltv <= 0 ? 'bad' : '');
    setR('ratio', r.ratio > 0 ? r.ratio.toFixed(1) + 'x' : '–', r.ratio >= 3 ? 'good' : r.ratio >= 1 ? 'warn' : 'bad');
    setR('payback', isFinite(r.payback) ? r.payback.toFixed(1) + ' mo' : 'never', r.payback <= 12 ? 'good' : r.payback <= 24 ? 'warn' : 'bad');
    setR('profit', money(r.profit), r.profit > 0 ? 'good' : 'bad');
    const pct = best.profit > 0 ? Math.max(0, r.profit / best.profit) : 0;
    bestPct = Math.max(bestPct, pct);

    let msg;
    if (spend === 0) msg = 'With zero spend, nobody hears about you. Every channel needs some money (or founder time) to bring people in.';
    else if (price <= SERVE) msg = `At $${price} you lose money on every customer: it costs about $${SERVE} a month to serve each one. More customers only means bigger losses.`;
    else if (r.ratio < 1) msg = 'Each customer costs more to win than they will ever pay you back. Growth here destroys money. Try a different price or channel.';
    else if (r.payback > 24) msg = 'Customers do pay back eventually, but slower than the test lasts, so the cash goes out long before it comes back.';
    else if (r.ratio < 3) msg = 'Positive, but thin. Investors like LTV at least three times CAC, so there is room to pay for the team and mistakes.';
    else msg = `Healthy unit economics: each customer is worth ${r.ratio.toFixed(1)} times what they cost, and pays back in ${r.payback.toFixed(1)} months. Now push profit: try nearby prices and budgets.`;
    if (r.ratio >= 3 && spend > 0 && price > SERVE && pct < 0.9) msg += ' You are at ' + Math.round(pct * 100) + '% of the best possible profit.';
    if (pct >= 0.9 && r.ratio < 3) msg += ' Yet this is ' + Math.round(pct * 100) + '% of the best possible profit: pushing spend harder squeezes the ratio but still adds total profit, as long as each extra customer pays back.';
    say.textContent = msg;

    if (tests.length >= 3) goals.three = true;
    if (r.ratio >= 3 && r.payback <= 12) goals.healthy = true;
    if (pct >= 0.9) goals.ninety = true;
    renderGoals(); draw();
    if (goals.three && goals.healthy && goals.ninety) {
      win.hidden = false;
      win.textContent = `You found it: ${Math.round(bestPct * 100)}% of the best possible 24-month profit (${money(best.profit)}, with ${CHANNELS[best.ch].name.toLowerCase()} at $${best.price} a month and ${money(best.spend)} of monthly spend). Notice that the most profitable price was not the one that won the most customers. Score: ${Math.round(bestPct * 100)} in ${tests.length} tests.`;
      if (!doneCalled) { doneCalled = true; ctx.done && ctx.done(); }
    }
  }

  function renderGoals() {
    goal.textContent = '';
    goal.append(h('strong', null, 'Goals'));
    const ul = h('ul');
    for (const [k, t] of [['three', 'Run at least 3 tests'], ['healthy', 'Find a setup with LTV at least 3x CAC and payback within 12 months'], ['ninety', 'Reach 90% of the best possible 24-month profit (best so far: ' + Math.round(bestPct * 100) + '%)']]) {
      const li = h('li', goals[k] ? 'ok' : null, (goals[k] ? 'Done: ' : '') + t); ul.append(li);
    }
    goal.append(ul);
  }

  function draw() {
    while (svg.firstChild) svg.firstChild.remove();
    const cs = getComputedStyle(box); const col = n => cs.getPropertyValue(n).trim() || '#888';
    const W = 600, H = 230, L = 50, R = 12, T = 30, B = 32;
    const lo = Math.log(PRICES[0]), hi = Math.log(PRICES[PRICES.length - 1]);
    const x = p => L + (W - L - R) * (Math.log(p) - lo) / (hi - lo);
    const maxP = Math.max(best.profit, ...tests.map(t => t.profit)), minP = Math.min(0, ...tests.map(t => t.profit));
    const y = v => T + (H - T - B) * (1 - (v - minP) / (maxP - minP || 1));
    svg.append(sv('line', { x1: L, x2: W - R, y1: y(0), y2: y(0), stroke: col('--border') }));
    svg.append(sv('line', { x1: L, x2: W - R, y1: y(best.profit), y2: y(best.profit), stroke: col('--good'), 'stroke-dasharray': '5 5' }));
    const tb = sv('text', { x: W - R, y: y(best.profit) - 4, 'text-anchor': 'end', 'font-size': 15, fill: col('--good') }); tb.textContent = 'best possible'; svg.append(tb);
    const t0 = sv('text', { x: L - 4, y: y(0) + 4, 'text-anchor': 'end', 'font-size': 15, fill: col('--muted') }); t0.textContent = '$0'; svg.append(t0);
    for (const p of [5, 10, 25, 50, 100, 250]) { const t = sv('text', { x: x(p), y: H - 10, 'text-anchor': 'middle', 'font-size': 15, fill: col('--muted') }); t.textContent = '$' + p; svg.append(t); }
    const shapes = { search: col('--accent'), social: col('--warn'), sales: col('--good') };
    tests.forEach((t, i) => {
      const last = i === tests.length - 1;
      svg.append(sv('circle', { cx: x(t.price), cy: y(t.profit), r: last ? 7 : 5, fill: shapes[t.ch], 'fill-opacity': last ? 1 : 0.6, stroke: last ? col('--text') : 'none', 'stroke-width': 1.5 }));
    });
    const lg = sv('text', { x: L, y: 18, 'font-size': 15, fill: col('--muted') }); lg.textContent = 'Each dot is a test. Colour = channel (search, social, sales).'; svg.append(lg);
  }

  run.addEventListener('click', test);
  sync(); renderGoals(); draw();
  return () => { box.remove(); };
}
