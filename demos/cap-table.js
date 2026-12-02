// Cap table game: raise Seed, Series A and Series B, watch founders dilute, then see who gets what at exit.
export const meta = { id: 'cap-table', title: 'Found it, fund it, keep it' };

const CSS = `
.cap .cap-step{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .85rem;font-size:.9rem}
.cap .cap-step p{margin:.2rem 0 0}
.cap .cap-step h3{margin:0;font-size:1rem}
.cap .cap-sl{display:grid;grid-template-columns:1fr auto;gap:.1rem .5rem;align-items:center;font-size:.9rem}
.cap .cap-sl .slider{grid-column:1 / -1}
.cap .cap-sl b{font-variant-numeric:tabular-nums}
.cap .cap-sl small{grid-column:1 / -1;color:var(--muted);font-size:.75rem}
.cap .cap-top{display:grid;grid-template-columns:150px 1fr;gap:.75rem;align-items:center}
@media (max-width:400px){.cap .cap-top{grid-template-columns:120px 1fr}}
.cap .cap-pie{width:100%;height:auto;display:block}
.cap .cap-leg{list-style:none;margin:0;padding:0;font-size:.85rem;display:grid;gap:.2rem}
.cap .cap-leg li{display:flex;align-items:center;gap:.4rem}
.cap .cap-leg i{width:.8rem;height:.8rem;border-radius:3px;display:inline-block;flex:none}
.cap .cap-leg b{margin-left:auto;font-variant-numeric:tabular-nums}
.cap .cap-msg{font-size:.85rem;min-height:1.2em}
.cap .cap-msg.bad{color:var(--bad)}
.cap .cap-msg.good{color:var(--good)}
.cap .cap-hist{font-size:.82rem;display:grid;gap:.15rem}
.cap .cap-exit{display:grid;grid-template-columns:6.5rem 1fr 4.6rem;gap:.3rem .5rem;align-items:center;font-size:.82rem}
.cap .cap-track{height:.9rem;background:var(--surface-2);border-radius:6px;overflow:hidden}
.cap .cap-fill{height:100%;border-radius:6px;transition:width .3s}
.reduce-motion .cap .cap-fill{transition:none}
.cap .cap-exit b{text-align:right;font-variant-numeric:tabular-nums}
.cap .cap-win{background:var(--accent-soft);border-radius:var(--radius);padding:.7rem .85rem;font-size:.9rem}
.cap .cap-meter{height:.6rem;background:var(--surface-2);border-radius:99px;position:relative;overflow:hidden}
.cap .cap-meter div{height:100%;background:var(--accent);border-radius:99px;transition:width .3s}
.cap .cap-meter span{position:absolute;top:0;bottom:0;width:2px;background:var(--bad);left:30%}
`;

// Each round: slider ranges, and the window investors will accept.
const ROUNDS = [
  { key: 'seed', name: 'Seed', story: 'You have a prototype and a few hundred users. Angels and a seed fund are interested.',
    pre: [2, 30, 0.5, 8], fair: [4, 12], raise: [1, 12, 0.5, 5], min: 3, pool: [0, 20, 1, 12], poolMin: 8,
    need: 'Investors want an employee option pool of at least 8% so you can hire.' },
  { key: 'a', name: 'Series A', story: 'Revenue is growing fast. You need a real team and a sales engine.',
    pre: [15, 150, 5, 50], fair: [30, 90], raise: [5, 60, 1, 30], min: 15, pool: [0, 20, 1, 12], poolMin: 8,
    need: 'The lead investor wants the pool topped up to at least 8% after the round.' },
  { key: 'b', name: 'Series B', story: 'You lead your category in India. Time to scale to new cities.',
    pre: [80, 800, 10, 250], fair: [150, 450], raise: [20, 250, 5, 120], min: 60, pool: [0, 15, 1, 8], poolMin: 5,
    need: 'A pool of at least 5% keeps hiring possible.' },
];
const FOUNDER_SHARES = 1e7;
const COLORS = { founders: '--accent', pool: '--warn', seed: '--good', a: '--bad', b: '--muted' };
const NAMES = { founders: 'Founders (2)', pool: 'ESOP pool', seed: 'Seed investors', a: 'Series A fund', b: 'Series B fund' };

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
const SVGNS = 'http://www.w3.org/2000/svg';
function sv(tag, attrs) { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }
const cr = x => '₹' + (x >= 100 ? Math.round(x).toLocaleString('en-IN') : String(+(x >= 10 ? x.toFixed(1) : x.toFixed(2)))) + ' cr';
const listJoin = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
const pct = x => (x * 100).toFixed(1) + '%';

// Apply a priced round with the "option pool shuffle": new pool shares are created before the money comes in.
export function applyRound(holders, { key, pre, raise, pool }) {
  const h = { ...holders };
  const total = Object.values(h).reduce((s, v) => s + v, 0);
  const post = pre + raise, inv = raise / post, p = pool / 100;
  const oldPool = h.pool || 0;
  let T = (total - oldPool) / (1 - p - inv);
  let newPool = p * T - oldPool;
  if (newPool < 0) { newPool = 0; T = total / (1 - inv); }
  h.pool = oldPool + newPool;
  h[key] = (h[key] || 0) + inv * T;
  const price = pre * 1e7 / (total + newPool); // rupees per share
  return { holders: h, price, post, inv };
}

// Exit waterfall: each investor round has a 1x non-participating preference.
export function waterfall(holders, invested, exit) {
  const total = Object.values(holders).reduce((s, v) => s + v, 0);
  const pref = new Set();
  let out = {};
  for (let iter = 0; iter < 5; iter++) {
    out = {};
    let left = exit;
    const prefTotal = [...pref].reduce((s, k) => s + invested[k], 0);
    if (prefTotal > 0) {
      const scale = Math.min(1, left / prefTotal);
      for (const k of pref) out[k] = invested[k] * scale;
      left = Math.max(0, left - prefTotal);
    }
    const commonShares = Object.keys(holders).filter(k => !pref.has(k)).reduce((s, k) => s + holders[k], 0);
    for (const k of Object.keys(holders)) if (!pref.has(k)) out[k] = commonShares ? left * holders[k] / commonShares : 0;
    let changed = false;
    for (const k of Object.keys(invested)) {
      if (!(k in holders)) continue;
      const asCommon = exit * holders[k] / total;
      const wantPref = invested[k] > (pref.has(k) ? asCommon : out[k]);
      if (wantPref && !pref.has(k)) { pref.add(k); changed = true; }
    }
    if (!changed) break;
  }
  return { out, pref };
}

export function mount(root, ctx = {}) {
  const box = el('div', 'cap stack');
  const style = el('style'); style.textContent = CSS; box.append(style);
  let finished = false;

  const state = { stage: 0, holders: { founders: FOUNDER_SHARES }, invested: {}, history: [], vals: ROUNDS.map(r => ({ pre: r.pre[3], raise: r.raise[3], pool: r.pool[3] })), exit: 300 };

  const step = el('div', 'cap-step'); const stepH = el('h3'); const stepP = el('p'); const stepNeed = el('p'); stepNeed.className = 'muted';
  step.append(stepH, stepP, stepNeed);

  const top = el('div', 'cap-top');
  const pie = sv('svg', { viewBox: '-1.1 -1.1 2.2 2.2', class: 'cap-pie', role: 'img', 'aria-label': 'Ownership pie chart' });
  const leg = el('ul', 'cap-leg');
  top.append(pie, leg);

  const meterWrap = el('div', 'stack'); meterWrap.style.gap = '.2rem';
  const meterLbl = el('div', 'muted'); meterLbl.style.fontSize = '.8rem';
  const meter = el('div', 'cap-meter'); const meterFill = el('div'); meter.append(meterFill, el('span'));
  meterWrap.append(meterLbl, meter);

  const roundBox = el('div', 'stack');
  const sliders = {};
  const mk = (label, k) => {
    const w = el('label', 'cap-sl'); const l = el('span', '', label); const v = el('b'); const hint = el('small');
    const inp = el('input', 'slider'); inp.type = 'range'; inp.setAttribute('aria-label', label);
    inp.addEventListener('input', () => { state.vals[state.stage][k] = +inp.value; render(); });
    w.append(l, v, inp, hint); roundBox.append(w); sliders[k] = { inp, v, hint };
  };
  mk('Pre-money valuation', 'pre');
  mk('Amount you raise', 'raise');
  mk('ESOP pool after the round', 'pool');
  const msg = el('div', 'cap-msg');
  const btns = el('div', 'row');
  const close = el('button', 'btn primary', 'Close the round');
  const undo = el('button', 'btn', 'Undo last round');
  const restart = el('button', 'btn', 'Start over');
  btns.append(close, undo, restart);
  roundBox.append(msg, btns);

  const hist = el('div', 'cap-hist');

  const exitBox = el('div', 'card stack');
  const exitH = el('strong', '', 'Exit: if the company sold today');
  const exitSl = el('label', 'cap-sl'); const exitV = el('b'); const exitInp = el('input', 'slider');
  exitInp.type = 'range'; exitInp.min = 0; exitInp.max = 1000; exitInp.step = 1; exitInp.setAttribute('aria-label', 'Sale price');
  exitSl.append(el('span', '', 'Sale price'), exitV, exitInp);
  const presets = el('div', 'row');
  [['Fire sale', 20], ['Decent', 300], ['Big win', 3000]].forEach(([t, v]) => {
    const b = el('button', 'btn small', t); b.addEventListener('click', () => { state.exit = v; exitInp.value = toSlider(v); render(); }); presets.append(b);
  });
  const exitRows = el('div', 'cap-exit');
  const exitNote = el('div', 'muted'); exitNote.style.fontSize = '.82rem';
  exitBox.append(exitH, exitSl, presets, exitRows, exitNote);
  // log scale: slider 0..1000 maps to 5 crore .. 10,000 crore
  const toCr = s => 5 * Math.pow(2000, s / 1000);
  const toSlider = c => Math.round(1000 * Math.log(c / 5) / Math.log(2000));
  exitInp.value = toSlider(state.exit);
  exitInp.addEventListener('input', () => { state.exit = toCr(+exitInp.value); render(); });

  const win = el('div', 'cap-win'); win.hidden = true;

  box.append(step, top, meterWrap, roundBox, win, hist, exitBox);
  root.append(box);

  close.addEventListener('click', () => {
    const r = ROUNDS[state.stage]; if (!r) return;
    const v = state.vals[state.stage];
    const res = applyRound(state.holders, { key: r.key, ...v });
    state.history.push({ holders: state.holders, invested: state.invested, line: `${r.name}: raised ${cr(v.raise)} at ${cr(v.pre)} pre-money (post ${cr(res.post)}), sold ${pct(res.inv)}.` });
    state.holders = res.holders;
    state.invested = { ...state.invested, [r.key]: v.raise };
    state.stage++;
    render();
  });
  undo.addEventListener('click', () => {
    const h = state.history.pop(); if (!h) return;
    state.holders = h.holders; state.invested = h.invested; state.stage--; render();
  });
  restart.addEventListener('click', () => {
    state.stage = 0; state.holders = { founders: FOUNDER_SHARES }; state.invested = {}; state.history = [];
    state.vals = ROUNDS.map(r => ({ pre: r.pre[3], raise: r.raise[3], pool: r.pool[3] }));
    render();
  });

  function check(r, v) {
    if (v.pre > r.fair[1]) return 'Investors walk away: that valuation is far ahead of your traction. Try ' + cr(r.fair[1]) + ' or less.';
    if (v.pre < r.fair[0]) return 'Too cheap: you are giving the company away. Investors would happily pay at least ' + cr(r.fair[0]) + '.';
    if (v.raise < r.min) return 'Not enough money to reach the next milestone. You need at least ' + cr(r.min) + '.';
    if (v.pool < r.poolMin) return 'The investor insists on a pool of at least ' + r.poolMin + '%.';
    if (v.raise / (v.pre + v.raise) + v.pool / 100 >= 0.9) return 'That would leave almost nothing for existing owners.';
    return '';
  }

  function drawPie(h) {
    pie.textContent = '';
    const total = Object.values(h).reduce((s, v) => s + v, 0);
    let a0 = -Math.PI / 2;
    for (const k of Object.keys(NAMES)) {
      if (!h[k]) continue;
      const frac = h[k] / total;
      if (frac >= 0.9999) { pie.append(sv('circle', { r: 1, style: `fill:var(${COLORS[k]})` })); a0 += 2 * Math.PI; continue; }
      const a1 = a0 + frac * 2 * Math.PI;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const d = `M0 0 L${Math.cos(a0).toFixed(4)} ${Math.sin(a0).toFixed(4)} A1 1 0 ${large} 1 ${Math.cos(a1).toFixed(4)} ${Math.sin(a1).toFixed(4)} Z`;
      pie.append(sv('path', { d, style: `fill:var(${COLORS[k]});stroke:var(--surface);stroke-width:.02` }));
      a0 = a1;
    }
    pie.append(sv('circle', { r: 0.45, style: 'fill:var(--surface)' }));
    const t = sv('text', { 'text-anchor': 'middle', y: 0.02, style: 'fill:var(--text);font-size:.26px;font-weight:700' });
    t.textContent = pct(h.founders / total).replace('.0%', '%');
    const t2 = sv('text', { 'text-anchor': 'middle', y: 0.22, style: 'fill:var(--muted);font-size:.12px' });
    t2.textContent = 'founders';
    pie.append(t, t2);
  }

  function render() {
    const r = ROUNDS[state.stage];
    let preview = state.holders, previewInvested = state.invested, problem = '';
    if (r) {
      const v = state.vals[state.stage];
      for (const k of ['pre', 'raise', 'pool']) {
        const [mn, mx, stp] = r[k];
        const s = sliders[k]; s.inp.min = mn; s.inp.max = mx; s.inp.step = stp; s.inp.value = v[k];
        s.v.textContent = k === 'pool' ? v[k] + '%' : cr(v[k]);
      }
      sliders.pre.hint.textContent = `Investors will accept ${cr(r.fair[0])} to ${cr(r.fair[1])}`;
      sliders.raise.hint.textContent = `You need at least ${cr(r.min)}. You will sell ${pct(v.raise / (v.pre + v.raise))} of the company.`;
      sliders.pool.hint.textContent = `At least ${r.poolMin}%. New pool shares are carved out before the money arrives, so only existing owners are diluted.`;
      const res = applyRound(state.holders, { key: r.key, ...v });
      preview = res.holders; previewInvested = { ...state.invested, [r.key]: v.raise };
      problem = check(r, v);
      stepH.textContent = `Round ${state.stage + 1} of 3: ${r.name}`;
      stepP.textContent = r.story + ' The pie shows ownership as if you closed this round now.';
      stepNeed.textContent = r.need;
      roundBox.querySelectorAll('.cap-sl').forEach(n => { n.hidden = false; });
      close.hidden = false; close.disabled = !!problem;
      msg.textContent = problem || 'Investors are happy with these terms. Close the round when ready.';
      msg.className = 'cap-msg ' + (problem ? 'bad' : 'good');
    } else {
      stepH.textContent = 'All three rounds closed';
      stepP.textContent = 'This is the cap table you built. Slide the exit price below to see who gets what.';
      stepNeed.textContent = '';
      roundBox.querySelectorAll('.cap-sl').forEach(n => { n.hidden = true; });
      close.hidden = true; msg.textContent = '';
    }
    undo.disabled = !state.history.length;

    const total = Object.values(preview).reduce((s, v) => s + v, 0);
    drawPie(preview);
    leg.textContent = '';
    for (const k of Object.keys(NAMES)) {
      if (!preview[k]) continue;
      const li = el('li'); const sw = el('i'); sw.style.background = `var(${COLORS[k]})`;
      li.append(sw, el('span', '', NAMES[k]), el('b', '', pct(preview[k] / total))); leg.append(li);
    }
    const fShare = preview.founders / total;
    meterLbl.textContent = `Founders own ${pct(fShare)} together. Goal: stay above 30% after Series B.`;
    meterFill.style.width = (fShare * 100).toFixed(1) + '%';
    meterFill.style.background = fShare > 0.3 ? 'var(--accent)' : 'var(--bad)';

    hist.textContent = '';
    state.history.forEach(h => hist.append(el('div', 'muted', h.line)));

    // Exit waterfall
    exitV.textContent = cr(state.exit);
    const { out, pref } = waterfall(preview, previewInvested, state.exit);
    exitRows.textContent = '';
    const maxOut = Math.max(...Object.values(out), 1e-9);
    for (const k of Object.keys(NAMES)) {
      if (!(k in out)) continue;
      const tr = el('div', 'cap-track'); const f = el('div', 'cap-fill');
      f.style.width = (out[k] / maxOut * 100).toFixed(1) + '%'; f.style.background = `var(${COLORS[k]})`; tr.append(f);
      exitRows.append(el('span', '', NAMES[k]), tr, el('b', '', cr(out[k])));
    }
    const each = out.founders / 2;
    exitNote.textContent = pref.size
      ? `At this price, ${listJoin([...pref].map(k => NAMES[k]))} ${pref.size > 1 ? "take their" : "takes its"} money back first (a 1x liquidation preference) instead of a percentage. Each founder gets ${cr(each)}.`
      : `At this price every investor prefers to convert to ordinary shares, so everyone is paid by percentage. Each founder gets ${cr(each)}.`;

    if (!r) {
      win.hidden = false;
      if (fShare > 0.3) {
        win.textContent = `You did it: founders still own ${pct(fShare)} after Series B. You raised ${cr(Object.values(state.invested).reduce((s, v) => s + v, 0))} in total without losing control of your company.`;
        if (!finished) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } }
      } else {
        win.textContent = `Founders ended at ${pct(fShare)}, below the 30% goal. Undo a round and try a higher valuation, a smaller raise or a leaner option pool.`;
      }
    } else win.hidden = true;
  }

  render();
  return () => { box.remove(); };
}
