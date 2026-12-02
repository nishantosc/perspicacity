// Option pricing: sliders for a call option, a payoff picture with the spread of possible futures,
// and a Monte Carlo simulation whose running average converges on the Black-Scholes price.
export const meta = { id: 'option-pricing', title: 'Price an option by simulating the future' };

const NS = 'http://www.w3.org/2000/svg';
const R = 0.03; // risk-free interest rate, fixed
const XMAX = 220, YMAX = 120;

const CSS = `
.op .op-hint{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .9rem}
.op .op-hint p{margin:0}
.op svg{width:100%;display:block;touch-action:manipulation;user-select:none;-webkit-user-select:none}
.op .op-price{font-size:1.5rem;font-weight:700;color:var(--accent)}
.op .op-grid{display:grid;grid-template-columns:1fr;gap:.35rem .9rem}
@media (min-width:620px){.op .op-grid{grid-template-columns:1fr 1fr}}
.op label{font-size:.88rem;display:flex;justify-content:space-between;gap:.5rem}
.op .op-small{font-size:.82rem}
.op .op-mission{display:flex;gap:.5rem;align-items:flex-start;font-size:.88rem;padding:.25rem 0}
.op .op-tick{flex:0 0 1.3rem;height:1.3rem;border-radius:50%;border:2px solid var(--border);display:inline-flex;align-items:center;justify-content:center;font-size:.75rem;font-weight:700}
.op .op-tick.on{background:var(--good);border-color:var(--good);color:#fff}
.op .op-banner{border-radius:var(--radius);padding:.6rem .8rem;background:var(--accent-soft);color:var(--text)}
.op .op-legend{display:flex;flex-wrap:wrap;gap:.3rem .9rem;font-size:.78rem;color:var(--muted)}
.op .op-sw{display:inline-block;width:.9rem;height:.25rem;border-radius:2px;vertical-align:middle;margin-right:.3rem}
`;

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function sv(tag, attrs) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }

// Standard normal CDF (Abramowitz and Stegun 7.1.26, error below 1e-7).
function ncdf(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x / 2);
  return x >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}
export function blackScholesCall(S, K, T, sig, r = R) {
  if (T <= 0 || sig <= 0) return Math.max(S - K * Math.exp(-r * T), 0);
  const sq = sig * Math.sqrt(T);
  const d1 = (Math.log(S / K) + (r + sig * sig / 2) * T) / sq;
  return S * ncdf(d1) - K * Math.exp(-r * T) * ncdf(d1 - sq);
}
function gauss() { let u = 0; while (u === 0) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random()); }

export function mount(root, ctx = {}) {
  const box = el('div', 'op stack');
  const style = el('style'); style.textContent = CSS; box.append(style);
  const rm = () => document.documentElement.classList.contains('reduce-motion');

  let S = 100, K = 100, T = 1, sig = 0.2;
  let sims = 0, sum = 0, trail = [], recent = [], target = 0, raf = 0, alive = true, finished = false;
  const missions = [false, false, false];
  let predicted = null;

  const hint = el('div', 'op-hint'); const hintP = el('p'); hint.append(hintP);
  const priceRow = el('div', 'row');
  const priceLab = el('span', 'muted', 'Black-Scholes price of the option:');
  const priceVal = el('span', 'op-price', '');
  priceRow.append(priceLab, priceVal);

  // --- Sliders
  const grid = el('div', 'op-grid');
  function slider(name, min, max, step, val, fmt, set) {
    const wrap = el('div');
    const lab = el('label'); const t = el('span', '', name); const v = el('span', 'mono', '');
    lab.append(t, v);
    const s = el('input', 'slider'); s.type = 'range'; s.min = min; s.max = max; s.step = step; s.value = val;
    s.setAttribute('aria-label', name);
    const on = () => { set(Number(s.value)); v.textContent = fmt(Number(s.value)); changed(); };
    s.addEventListener('input', on);
    v.textContent = fmt(val);
    wrap.append(lab, s); grid.append(wrap);
    return { s, on };
  }
  const sliders = [
    slider('Stock price today', 40, 180, 1, S, x => '$' + x, x => { S = x; }),
    slider('Strike price (you may buy at)', 40, 180, 1, K, x => '$' + x, x => { K = x; }),
    slider('Time until expiry', 0.05, 2, 0.05, T, x => x < 1 ? Math.round(x * 12) + ' months' : x === 1 ? '1 year' : x.toFixed(2).replace(/\.?0+$/, '') + ' years', x => { T = x; }),
    slider('Volatility (how wildly it moves)', 0.05, 0.8, 0.01, sig, x => Math.round(x * 100) + '% a year', x => { sig = x; })
  ];

  // --- Payoff chart
  const W = 340, H = 210, PL = 34, PR = 8, PT = 10, PB = 26;
  const px = x => PL + (x / XMAX) * (W - PL - PR);
  const py = y => H - PB - (Math.min(y, YMAX) / YMAX) * (H - PT - PB);
  const chart = sv('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Option value against stock price, with the spread of possible future prices' });
  const gAxes = sv('g'), gDist = sv('g'), gPay = sv('g'), gDots = sv('g'), gNow = sv('g');
  chart.append(gAxes, gDist, gPay, gDots, gNow);
  const legend = el('div', 'op-legend');
  legend.innerHTML = '';
  [['var(--muted)', 'Payoff on expiry day'], ['var(--accent)', 'Value today (formula)'], ['var(--warn)', 'Where the stock might end up']].forEach(([c, t]) => {
    const s = el('span'); const sw = el('span', 'op-sw'); sw.style.background = c; s.append(sw, document.createTextNode(t)); legend.append(s);
  });

  function drawAxes() {
    gAxes.textContent = '';
    gAxes.append(sv('line', { x1: PL, y1: H - PB, x2: W - PR, y2: H - PB, style: 'stroke:var(--border);stroke-width:1' }));
    gAxes.append(sv('line', { x1: PL, y1: PT, x2: PL, y2: H - PB, style: 'stroke:var(--border);stroke-width:1' }));
    for (let x = 0; x <= 200; x += 50) {
      const t = sv('text', { x: px(x), y: H - PB + 14, 'text-anchor': 'middle', style: 'fill:var(--muted);font-size:10px' }); t.textContent = '$' + x; gAxes.append(t);
    }
    for (let y = 0; y <= 100; y += 50) {
      const t = sv('text', { x: PL - 4, y: py(y) + 3, 'text-anchor': 'end', style: 'fill:var(--muted);font-size:10px' }); t.textContent = '$' + y; gAxes.append(t);
    }
    const xl = sv('text', { x: W - PR, y: H - 2, 'text-anchor': 'end', style: 'fill:var(--muted);font-size:9px' }); xl.textContent = 'stock price'; gAxes.append(xl);
  }

  function drawChart() {
    gDist.textContent = ''; gPay.textContent = ''; gNow.textContent = '';
    // distribution of the final price (log-normal), drawn as a shaded hill along the bottom
    const mu = Math.log(S) + (R - sig * sig / 2) * T, sd = sig * Math.sqrt(T);
    const pts = []; let mx = 0;
    for (let i = 1; i <= 220; i++) {
      const x = i * XMAX / 220;
      const f = Math.exp(-((Math.log(x) - mu) ** 2) / (2 * sd * sd)) / (x * sd);
      pts.push([x, f]); if (f > mx) mx = f;
    }
    const hh = 0.42 * (H - PT - PB);
    let d = `M${px(0)} ${H - PB}`;
    pts.forEach(([x, f]) => { d += ` L${px(x).toFixed(1)} ${(H - PB - f / mx * hh).toFixed(1)}`; });
    d += ` L${px(XMAX)} ${H - PB} Z`;
    gDist.append(sv('path', { d, style: 'fill:var(--warn);fill-opacity:.18;stroke:var(--warn);stroke-opacity:.6;stroke-width:1' }));
    // strike marker
    gPay.append(sv('line', { x1: px(K), y1: PT, x2: px(K), y2: H - PB, style: 'stroke:var(--muted);stroke-dasharray:3 3;stroke-width:1' }));
    const kt = sv('text', { x: px(K) + 3, y: PT + 9, style: 'fill:var(--muted);font-size:10px' }); kt.textContent = 'strike'; gPay.append(kt);
    // payoff at expiry
    gPay.append(sv('polyline', { points: `${px(0)},${py(0)} ${px(K)},${py(0)} ${px(Math.min(XMAX, K + YMAX))},${py(Math.min(XMAX, K + YMAX) - K)}`, style: 'fill:none;stroke:var(--muted);stroke-width:2' }));
    // value today across stock prices
    let v = '';
    for (let i = 1; i <= 110; i++) { const x = i * XMAX / 110; v += `${px(x).toFixed(1)},${py(blackScholesCall(x, K, T, sig)).toFixed(1)} `; }
    gPay.append(sv('polyline', { points: v, style: 'fill:none;stroke:var(--accent);stroke-width:2.5' }));
    // today marker
    const c = blackScholesCall(S, K, T, sig);
    gNow.append(sv('line', { x1: px(S), y1: H - PB, x2: px(S), y2: py(c), style: 'stroke:var(--accent);stroke-width:1;stroke-opacity:.5' }));
    gNow.append(sv('circle', { cx: px(S), cy: py(c), r: 5, style: 'fill:var(--accent);stroke:var(--surface);stroke-width:2' }));
    const nt = sv('text', { x: px(S), y: H - PB - 4, 'text-anchor': 'middle', style: 'fill:var(--accent);font-size:10px;font-weight:600' }); nt.textContent = 'today';
    gNow.append(nt);
  }

  function drawDots() {
    gDots.textContent = '';
    recent.forEach((x, i) => {
      const op = 0.15 + 0.85 * (i + 1) / recent.length;
      const pay = Math.max(x - K, 0);
      gDots.append(sv('circle', { cx: px(Math.min(x, XMAX)).toFixed(1), cy: py(pay).toFixed(1), r: 3, style: `fill:${pay > 0 ? 'var(--good)' : 'var(--bad)'};fill-opacity:${op.toFixed(2)}` }));
    });
  }

  // --- Monte Carlo panel
  const mcCard = el('div', 'stack');
  const mcTitle = el('strong', '', 'Simulate possible futures');
  const mcText = el('p', 'muted op-small', 'Each simulated future picks a random final stock price from the shaded hill. The option pays the amount above the strike, or nothing. Average all the payoffs, discount for interest, and you get a price.');
  const mcRow = el('div', 'row');
  const b100 = el('button', 'btn', '+100 futures');
  const b2k = el('button', 'btn primary', '+2,000 futures');
  const bClr = el('button', 'btn ghost', 'Clear');
  mcRow.append(b100, b2k, bClr);
  const mcStat = el('div', 'mono op-small');
  const CW = 340, CH = 130;
  const conv = sv('svg', { viewBox: `0 0 ${CW} ${CH}`, role: 'img', 'aria-label': 'Running average of simulated prices converging on the formula price' });
  mcCard.append(mcTitle, mcText, mcRow, mcStat, conv);

  function drawConv() {
    conv.textContent = '';
    const bs = blackScholesCall(S, K, T, sig);
    let lo = bs * 0.7, hi = bs * 1.3;
    if (hi - lo < 1) { lo = bs - 0.5; hi = bs + 0.5; }
    trail.forEach(([, a]) => { lo = Math.min(lo, a); hi = Math.max(hi, a); });
    lo = Math.max(0, lo);
    const maxN = Math.max(1000, sims);
    const cx = n => 34 + (n / maxN) * (CW - 42);
    const cy = a => CH - 20 - ((a - lo) / ((hi - lo) || 1)) * (CH - 32);
    conv.append(sv('line', { x1: 34, y1: CH - 20, x2: CW - 8, y2: CH - 20, style: 'stroke:var(--border)' }));
    conv.append(sv('line', { x1: 34, y1: cy(bs), x2: CW - 8, y2: cy(bs), style: 'stroke:var(--accent);stroke-dasharray:5 4;stroke-width:1.5' }));
    const t1 = sv('text', { x: CW - 8, y: cy(bs) - 4, 'text-anchor': 'end', style: 'fill:var(--accent);font-size:10px' }); t1.textContent = 'formula $' + bs.toFixed(2); conv.append(t1);
    const t2 = sv('text', { x: 34, y: CH - 6, style: 'fill:var(--muted);font-size:10px' }); t2.textContent = '0'; conv.append(t2);
    const t3 = sv('text', { x: CW - 8, y: CH - 6, 'text-anchor': 'end', style: 'fill:var(--muted);font-size:10px' }); t3.textContent = maxN.toLocaleString() + ' futures'; conv.append(t3);
    if (trail.length > 1) {
      conv.append(sv('polyline', { points: trail.map(([n, a]) => `${cx(n).toFixed(1)},${cy(a).toFixed(1)}`).join(' '), style: 'fill:none;stroke:var(--good);stroke-width:2' }));
    }
    const avg = sims ? Math.exp(-R * T) * sum / sims : 0;
    const err = sims ? Math.abs(avg - bs) / Math.max(bs, 0.01) * 100 : 0;
    mcStat.textContent = sims
      ? `${sims.toLocaleString()} futures: simulated price $${avg.toFixed(2)}, formula $${bs.toFixed(2)} (off by ${err.toFixed(1)} per cent)`
      : 'No futures simulated yet.';
    return { avg, err, bs };
  }

  function simOne() {
    const z = gauss();
    const ST = S * Math.exp((R - sig * sig / 2) * T + sig * Math.sqrt(T) * z);
    sum += Math.max(ST - K, 0); sims++;
    recent.push(ST); if (recent.length > 40) recent.shift();
    if (sims <= 50 || sims % 10 === 0) trail.push([sims, Math.exp(-R * T) * sum / sims]);
  }

  function afterSims() {
    drawDots();
    const { err, bs } = drawConv();
    if (!missions[0] && sims >= 2000 && err <= 2 && bs > 0.2) { missions[0] = true; renderMissions(); }
  }

  function loop() {
    raf = 0;
    if (!alive) return;
    const batch = Math.max(100, Math.ceil(target / 20));
    for (let i = 0; i < batch && sims < target; i++) simOne();
    afterSims();
    if (sims < target) raf = requestAnimationFrame(loop);
  }
  function addSims(n) {
    target = Math.max(target, sims) + n;
    if (rm()) { while (sims < target) simOne(); afterSims(); return; }
    if (!raf) raf = requestAnimationFrame(loop);
  }
  function clearSims() {
    if (raf) cancelAnimationFrame(raf); raf = 0;
    sims = 0; sum = 0; trail = []; recent = []; target = 0;
    drawDots(); drawConv();
  }

  // --- Missions
  const mCard = el('div', 'stack');
  mCard.append(el('strong', '', 'Missions'));
  const mList = el('div');
  const predict = el('div', 'stack');
  const pQ = el('div', 'op-small', 'Prediction: if the stock becomes twice as volatile, does the option get more or less valuable?');
  const pRow = el('div', 'row');
  const pMore = el('button', 'btn', 'More valuable');
  const pLess = el('button', 'btn', 'Less valuable');
  pRow.append(pMore, pLess);
  const pFb = el('div', 'op-small');
  predict.append(pQ, pRow, pFb);
  const banner = el('div', 'op-banner'); banner.hidden = true;
  mCard.append(mList, predict, banner);
  const mText = [
    'Keep adding futures (at least 2,000) until the simulated price is within 2 per cent of the formula.',
    'Predict what doubling volatility does, then test it with the slider.',
    'With the stock at $100 or more, make the option worth less than 50 cents.'
  ];
  function renderMissions() {
    mList.textContent = '';
    mText.forEach((t, i) => {
      const row = el('div', 'op-mission');
      const tick = el('span', 'op-tick' + (missions[i] ? ' on' : ''), missions[i] ? 'OK' : String(i + 1));
      tick.style.fontSize = missions[i] ? '.55rem' : '';
      row.append(tick, el('span', missions[i] ? 'muted' : '', t));
      mList.append(row);
    });
    if (missions.every(Boolean)) {
      banner.hidden = false;
      banner.textContent = 'All missions done. You priced an option the way Black and Scholes did, and checked it the way modern banks do: by simulating thousands of futures.';
      if (!finished) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } }
    }
  }
  let sigAtPredict = 0;
  function onPredict(more) {
    predicted = more; sigAtPredict = sig;
    pFb.textContent = (more ? 'Your bet: more valuable. ' : 'Your bet: less valuable. ') + `Now drag the volatility slider to at least ${Math.round(Math.min(0.8, sig * 2) * 100)} per cent and watch the price.`;
    pMore.disabled = pLess.disabled = true;
  }
  function checkPredict() {
    if (predicted === null || missions[1]) return;
    if (sig >= Math.min(0.8, sigAtPredict * 2) - 1e-9) {
      missions[1] = true;
      pFb.textContent = (predicted ? 'You were right. ' : 'Surprise! ') + 'The option got more valuable. A wilder stock has more chance of a big rise, and a big fall still only costs you what you paid, because the payoff never goes below zero.';
      renderMissions();
    }
  }

  function setHint() {
    const bs = blackScholesCall(S, K, T, sig);
    const sd = sig * Math.sqrt(T), m = (R - sig * sig / 2) * T;
    const lo = S * Math.exp(m - sd), hi = S * Math.exp(m + sd);
    const intrinsic = Math.max(S - K, 0);
    const extra = bs - intrinsic;
    hintP.textContent = `By expiry the stock will most likely end between $${lo.toFixed(0)} and $${hi.toFixed(0)} (the middle two thirds of the shaded hill). ` +
      (intrinsic > 0 ? `Exercised right now the option would pay $${intrinsic.toFixed(2)}, but it is worth $${extra.toFixed(2)} more than that, because there is still time for a bigger rise. ` : `Right now the stock is not above the strike, so using the option today would pay nothing; it is still worth $${bs.toFixed(2)} because it might rise above $${K} in time. `) +
      'Prices below the strike all pay zero, so a wider hill adds upside without adding downside.';
  }

  function changed() {
    priceVal.textContent = '$' + blackScholesCall(S, K, T, sig).toFixed(2);
    drawChart(); setHint(); clearSims(); checkPredict();
    if (!missions[2] && S >= 100 && blackScholesCall(S, K, T, sig) < 0.5) { missions[2] = true; renderMissions(); }
  }

  const onMore = () => onPredict(true), onLess = () => onPredict(false);
  const on100 = () => addSims(100), on2k = () => addSims(2000);
  b100.addEventListener('click', on100);
  b2k.addEventListener('click', on2k);
  bClr.addEventListener('click', clearSims);
  pMore.addEventListener('click', onMore);
  pLess.addEventListener('click', onLess);

  const chartCard = el('div', 'stack');
  chartCard.append(chart, legend);
  const note = el('p', 'muted op-small', `A call option: the right to buy one share at the strike price on the expiry date. The interest rate is fixed at ${R * 100} per cent a year. Green dots are simulated futures where the option pays out; red ones expire worthless.`);
  box.append(hint, priceRow, grid, chartCard, note, mcCard, mCard);
  root.append(box);

  drawAxes(); renderMissions(); changed();

  return () => {
    alive = false;
    if (raf) cancelAnimationFrame(raf); raf = 0;
    sliders.forEach(({ s, on }) => s.removeEventListener('input', on));
    b100.removeEventListener('click', on100);
    b2k.removeEventListener('click', on2k);
    bClr.removeEventListener('click', clearSims);
    pMore.removeEventListener('click', onMore);
    pLess.removeEventListener('click', onLess);
    box.remove();
  };
}
