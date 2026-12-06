// Startup runway simulator: set team, marketing and price month by month.
// Watch burn, runway and growth, and try to become default alive before the cash runs out.
export const meta = { id: 'runway-sim', title: 'Survive to product-market fit' };

const CSS = `
.rw [hidden]{display:none!important}
.rw .rw-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:.4rem}
.rw .rw-s{background:var(--surface-2);border-radius:var(--radius);padding:.45rem .55rem;min-width:0}
.rw .rw-s small{display:block;color:var(--muted);font-size:.72rem}
.rw .rw-s b{font-size:1.05rem;font-variant-numeric:tabular-nums;white-space:nowrap}
.rw .rw-s.bad b{color:var(--bad)}.rw .rw-s.good b{color:var(--good)}.rw .rw-s.warn b{color:var(--warn)}
.rw .rw-ctl{display:grid;grid-template-columns:1fr;gap:.55rem}
.rw .rw-ctl label{display:flex;flex-direction:column;gap:.2rem;font-size:.88rem}
.rw .rw-ctl .rw-lab{display:flex;justify-content:space-between;gap:.5rem}
.rw .rw-ctl .rw-lab span:last-child{font-variant-numeric:tabular-nums;font-weight:600}
.rw .rw-ctl input{width:100%}
.rw .rw-fit{height:12px;border-radius:6px;background:var(--surface-2);overflow:hidden;border:1px solid var(--border)}
.rw .rw-fit i{display:block;height:100%;background:var(--accent);width:0;transition:width .3s}
.rw .rw-status{border-radius:var(--radius);padding:.6rem .8rem;font-size:.92rem;background:var(--surface-2)}
.rw .rw-status.alive{background:var(--accent-soft)}
.rw .rw-chart{width:100%;height:auto;display:block;background:var(--surface-2);border-radius:var(--radius);touch-action:manipulation}
.rw .rw-legend{display:flex;flex-wrap:wrap;gap:.8rem;font-size:.78rem;color:var(--muted)}
.rw .rw-legend i{display:inline-block;width:.8rem;height:.25rem;border-radius:2px;vertical-align:middle;margin-right:.3rem}
.rw .rw-log{font-size:.82rem;color:var(--muted);max-height:7.5rem;overflow:auto;margin:0;padding-left:1.1rem}
.rw .rw-end{background:var(--accent-soft);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
@media (min-width:560px){.rw .rw-ctl{grid-template-columns:1fr 1fr 1fr}.rw .rw-stats{grid-template-columns:repeat(6,1fr)}}
`;

export const RULES = {
  startCash: 1500000, salary: 12000, fixed: 8000, margin: 0.75, months: 30,
};

export function initial() {
  return { month: 0, cash: RULES.startCash, customers: 0, fit: 0.08, mrr: 0, history: [], over: false, won: false, wonMonth: 0 };
}

// Advance one month. d = { team, marketing, price }.
export function step(s, d) {
  const team = d.team, mk = d.marketing, price = d.price;
  // Product-market fit grows with engineering effort, with diminishing returns (Brooks's law).
  const effort = Math.min(1.6, Math.pow(team / 4, 0.7));
  const fit = Math.min(0.97, s.fit + 0.075 * effort * (1 - s.fit));
  // Paid acquisition: customer acquisition cost falls as fit rises and climbs with price.
  const cac = 220 * Math.pow(price / 50, 1.15) / (0.15 + fit);
  const paid = mk / cac;
  // Word of mouth: a growth loop that only spins once users love the product.
  const organic = 3 + s.customers * 0.14 * fit * fit * Math.pow(50 / price, 0.6);
  const churn = Math.max(0.015, 0.16 * (1 - fit)) * Math.pow(price / 50, 0.5);
  const customers = Math.max(0, s.customers * (1 - churn) + paid + organic);
  const mrr = customers * price;
  const costs = team * RULES.salary + RULES.fixed + mk;
  const net = mrr * RULES.margin - costs;
  const cash = s.cash + net;
  const ltv = price * RULES.margin / churn;
  const rec = { month: s.month + 1, cash, mrr, costs, net, customers, fit, cac, ltv, churn, paid, organic, team, mk, price };
  const history = s.history.concat([rec]);
  const ns = { ...s, month: s.month + 1, cash, customers, fit, mrr, history };
  if (!s.won && net >= 0 && cash > 0) { ns.won = true; ns.wonMonth = ns.month; }
  if (cash <= 0 || ns.month >= RULES.months || ns.won) ns.over = true;
  return ns;
}

// Paul Graham's test: with expenses held where they are and revenue growing at its recent rate,
// does the company reach profit before the money runs out?
export function defaultAlive(s) {
  const h = s.history; if (h.length < 3) return { known: false };
  const last = h[h.length - 1], prev = h[h.length - 3];
  const g = prev.mrr > 0 ? Math.pow(last.mrr / prev.mrr, 1 / 2) - 1 : 0;
  let cash = last.cash, gp = last.mrr * RULES.margin;
  for (let m = 1; m <= 120; m++) {
    gp *= 1 + Math.max(-0.5, Math.min(g, 0.5));
    cash += gp - last.costs;
    if (gp >= last.costs) return { known: true, alive: cash > 0, months: m, growth: g };
    if (cash <= 0) return { known: true, alive: false, months: m, growth: g };
  }
  return { known: true, alive: false, months: 120, growth: g };
}

const money = v => (v < 0 ? '-' : '') + '$' + (Math.abs(v) >= 1e6 ? (Math.abs(v) / 1e6).toFixed(2) + 'M' : Math.abs(v) >= 1e4 ? Math.round(Math.abs(v) / 1e3) + 'k' : Math.round(Math.abs(v)).toLocaleString('en-US'));

function h(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
const SVGNS = 'http://www.w3.org/2000/svg';
function sv(tag, attrs) { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }

export function mount(root, ctx = {}) {
  const style = h('style'); style.textContent = CSS;
  const box = h('div', 'rw stack'); box.append(style); root.append(box);
  let s = initial(), doneCalled = false, alive = true;

  const intro = h('p', 'muted', 'You just raised $1.5M. Each month, choose your team size, marketing spend and price, then run the month. The product gets better as engineers build and learn from users. Your goal: reach break-even (gross profit covers all costs) before the cash runs out, within 30 months.');
  intro.style.margin = '0';

  const stats = h('div', 'rw-stats');
  const mk = (label) => { const c = h('div', 'rw-s'); const sm = h('small', null, label); const b = h('b', null, '–'); c.append(sm, b); stats.append(c); return { c, b }; };
  const S = { month: mk('Month'), cash: mk('Cash'), burn: mk('Net burn / mo'), runway: mk('Runway'), mrr: mk('Revenue / mo'), cust: mk('Customers') };

  const fitWrap = h('div', 'stack'); fitWrap.style.gap = '.25rem';
  const fitLab = h('div', 'muted'); fitLab.style.fontSize = '.82rem';
  const fitBar = h('div', 'rw-fit'); const fitFill = h('i'); fitBar.append(fitFill);
  fitWrap.append(fitLab, fitBar);

  const ctl = h('div', 'rw-ctl');
  function slider(label, min, max, stepv, val, fmt) {
    const l = h('label'); const lab = h('div', 'rw-lab'); const name = h('span', null, label); const out = h('span');
    const inp = document.createElement('input'); inp.type = 'range'; inp.className = 'slider'; inp.min = min; inp.max = max; inp.step = stepv; inp.value = val;
    const upd = () => { out.textContent = fmt(+inp.value); preview(); };
    inp.addEventListener('input', upd);
    lab.append(name, out); l.append(lab, inp); ctl.append(l);
    return { inp, upd };
  }
  const cTeam = slider('Team (people)', 2, 15, 1, 3, v => v + ' (' + money(v * RULES.salary) + '/mo)');
  const cMk = slider('Marketing spend', 0, 80000, 2500, 0, v => money(v) + '/mo');
  const cPrice = slider('Price per customer', 10, 200, 5, 50, v => '$' + v + '/mo');

  const plan = h('div', 'muted'); plan.style.fontSize = '.85rem';
  const btns = h('div', 'row');
  const run1 = h('button', 'btn primary', 'Run 1 month'); run1.type = 'button';
  const run3 = h('button', 'btn', 'Run 3 months'); run3.type = 'button';
  const reset = h('button', 'btn', 'Start over'); reset.type = 'button';
  btns.append(run1, run3, reset);

  const status = h('div', 'rw-status');
  const svg = sv('svg', { viewBox: '0 0 600 220', class: 'rw-chart', role: 'img', 'aria-label': 'Cash, revenue and costs by month' });
  const legend = h('div', 'rw-legend');
  const lg = (cssVar, text) => { const sp = h('span'); const i = h('i'); i.style.background = `var(${cssVar})`; sp.append(i, document.createTextNode(text)); legend.append(sp); };
  lg('--accent', 'Cash (left scale)'); lg('--good', 'Gross profit / mo'); lg('--bad', 'Costs / mo');
  const log = h('ul', 'rw-log');
  const end = h('div', 'rw-end'); end.hidden = true;

  box.append(intro, stats, fitWrap, ctl, plan, btns, status, svg, legend, log, end);

  const dec = () => ({ team: +cTeam.inp.value, marketing: +cMk.inp.value, price: +cPrice.inp.value });

  function preview() {
    const d = dec();
    const costs = d.team * RULES.salary + RULES.fixed + d.marketing;
    const gp = s.customers * d.price * RULES.margin;
    plan.textContent = `This plan costs ${money(costs)} a month. At today's customers and this price, gross profit would be about ${money(gp)}.`;
  }

  function render() {
    const last = s.history[s.history.length - 1];
    S.month.b.textContent = s.month + ' / ' + RULES.months;
    S.cash.b.textContent = money(s.cash);
    S.cash.c.className = 'rw-s ' + (s.cash < 300000 ? 'bad' : s.cash < 700000 ? 'warn' : '');
    const net = last ? last.net : -(3 * RULES.salary + RULES.fixed);
    S.burn.b.textContent = net >= 0 ? '+' + money(net) : money(-net);
    S.burn.c.className = 'rw-s ' + (net >= 0 ? 'good' : '');
    const runway = net >= 0 ? Infinity : s.cash / -net;
    S.runway.b.textContent = runway === Infinity ? 'infinite' : Math.max(0, runway).toFixed(1) + ' mo';
    S.runway.c.className = 'rw-s ' + (runway === Infinity ? 'good' : runway < 6 ? 'bad' : runway < 12 ? 'warn' : '');
    S.mrr.b.textContent = money(s.mrr);
    S.cust.b.textContent = Math.round(s.customers).toLocaleString('en-US');
    fitFill.style.width = Math.round(s.fit * 100) + '%';
    const fitWord = s.fit < 0.35 ? 'users are lukewarm' : s.fit < 0.6 ? 'some users really want it' : s.fit < 0.8 ? 'users are pulling it out of you' : 'strong product-market fit';
    fitLab.textContent = `Product-market fit: ${Math.round(s.fit * 100)}% (${fitWord})`;

    const da = defaultAlive(s);
    if (!last) status.textContent = 'Run a few months to see whether you are default alive or default dead.';
    else {
      const unit = `Last month: CAC ${isFinite(last.cac) ? money(last.cac) : '–'}, LTV ${money(last.ltv)}, monthly churn ${(last.churn * 100).toFixed(1)}%. `;
      if (!da.known) status.textContent = unit + 'Need three months of data to project.';
      else if (da.alive) status.textContent = unit + `DEFAULT ALIVE: if revenue keeps growing ${(da.growth * 100).toFixed(1)}% a month and costs stay flat, you break even in about ${da.months} months with cash to spare.`;
      else status.textContent = unit + `DEFAULT DEAD: at ${(da.growth * 100).toFixed(1)}% monthly revenue growth and these costs, the money runs out first. Cut costs, raise growth, or find more fit.`;
      status.className = 'rw-status' + (da.known && da.alive ? ' alive' : '');
    }
    drawChart();
    preview();
    const disabled = s.over; run1.disabled = disabled; run3.disabled = disabled;
  }

  function drawChart() {
    while (svg.firstChild) svg.firstChild.remove();
    const cs = getComputedStyle(box);
    const col = n => cs.getPropertyValue(n).trim() || '#888';
    const W = 600, H = 220, L = 46, R = 46, T = 20, B = 28;
    const pts = [{ month: 0, cash: RULES.startCash, mrr: 0, costs: 3 * RULES.salary + RULES.fixed }].concat(s.history);
    const maxCash = Math.max(RULES.startCash, ...pts.map(p => p.cash));
    const maxFlow = Math.max(60000, ...pts.map(p => Math.max(p.costs, p.mrr * RULES.margin)));
    const x = m => L + (W - L - R) * m / RULES.months;
    const yc = v => T + (H - T - B) * (1 - Math.max(0, v) / maxCash);
    const yf = v => T + (H - T - B) * (1 - v / maxFlow);
    svg.append(sv('line', { x1: L, y1: H - B, x2: W - R, y2: H - B, stroke: col('--border') }));
    for (let m = 0; m <= RULES.months; m += 6) {
      const t = sv('text', { x: x(m), y: H - 6, 'text-anchor': 'middle', 'font-size': 15, fill: col('--muted') }); t.textContent = 'm' + m; svg.append(t);
    }
    const tl = sv('text', { x: 4, y: T + 14, 'font-size': 15, fill: col('--muted') }); tl.textContent = money(maxCash); svg.append(tl);
    const tr = sv('text', { x: W - 4, y: T + 14, 'font-size': 15, fill: col('--muted'), 'text-anchor': 'end' }); tr.textContent = money(maxFlow); svg.append(tr);
    const path = (f, y, c, w) => svg.append(sv('polyline', { points: pts.map(p => x(p.month) + ',' + y(f(p))).join(' '), fill: 'none', stroke: c, 'stroke-width': w, 'stroke-linejoin': 'round' }));
    path(p => p.costs, yf, col('--bad'), 2);
    path(p => p.mrr * RULES.margin, yf, col('--good'), 2);
    path(p => p.cash, yc, col('--accent'), 3);
  }

  function addLog(rec) {
    const li = h('li', null, `Month ${rec.month}: ${Math.round(rec.paid)} paid + ${Math.round(rec.organic)} word-of-mouth signups, ${money(rec.mrr)} revenue, ${rec.net >= 0 ? 'profit ' + money(rec.net) : 'burned ' + money(-rec.net)}.`);
    log.prepend(li);
  }

  function finish() {
    end.hidden = false;
    if (s.won) {
      const left = s.cash;
      end.textContent = `You reached break-even in month ${s.wonMonth} with ${money(left)} still in the bank. You are in control of your own fate: you can now grow without asking anyone for money. Score: ${Math.round(left / 1000)} (thousands of dollars left). Try again and see if you can do it sooner or with more cash to spare.`;
    } else if (s.cash <= 0) {
      end.textContent = `Out of cash in month ${s.month}. Most startups that die run out of money before they find product-market fit. Try this: keep the team small, and keep marketing modest while fit is low (each customer is expensive to win and quick to leave). Spend harder on growth once a customer is worth clearly more than they cost to get.`;
    } else {
      end.textContent = `Month ${RULES.months} and still not break-even, with ${money(s.cash)} left. You would now have to raise again from a weak position. Try charging more, or spending on marketing only once LTV is clearly above CAC.`;
    }
    if (!doneCalled) { doneCalled = true; ctx.done && ctx.done(); }
  }

  function runMonths(n) {
    for (let i = 0; i < n && !s.over; i++) { s = step(s, dec()); addLog(s.history[s.history.length - 1]); }
    render();
    if (s.over) finish();
  }

  run1.addEventListener('click', () => alive && runMonths(1));
  run3.addEventListener('click', () => alive && runMonths(3));
  reset.addEventListener('click', () => { s = initial(); log.textContent = ''; end.hidden = true; render(); });

  cTeam.upd(); cMk.upd(); cPrice.upd();
  render();
  return () => { alive = false; box.remove(); };
}
