// Compound interest: two lives, one SIP. Start at 20 vs start at 30, nominal vs real rupees.
export const meta = { id: 'compound-interest', title: 'Two lives, one SIP' };

const CSS = `
.ci .ci-sl{display:grid;grid-template-columns:1fr auto;gap:.1rem .5rem;align-items:center;font-size:.9rem}
.ci .ci-sl .slider{grid-column:1 / -1}
.ci .ci-sl b{font-variant-numeric:tabular-nums}
.ci .ci-lives{display:grid;grid-template-columns:1fr 1fr;gap:.5rem}
.ci .ci-life{background:var(--surface-2);border-radius:var(--radius);padding:.6rem .7rem;border-top:4px solid var(--accent)}
.ci .ci-life.late{border-top-color:var(--warn)}
.ci .ci-life h4{margin:0 0 .2rem;font-size:.95rem}
.ci .ci-life .big{font-size:1.25rem;font-weight:700;line-height:1.2;font-variant-numeric:tabular-nums}
.ci .ci-life .muted{font-size:.78rem}
.ci .ci-tog[aria-pressed=true]{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}
.ci .ci-chart{width:100%;height:auto;display:block;touch-action:pan-y}
.ci .ci-step{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .85rem;font-size:.9rem}
.ci .ci-step p{margin:0}
.ci .ci-goal{border:1px dashed var(--border);border-radius:var(--radius);padding:.6rem .8rem;font-size:.88rem}
.ci .ci-goal ul{margin:.3rem 0 0;padding-left:1.1rem}
.ci .ci-goal li.ok{color:var(--good)}
.ci .ci-win{background:var(--accent-soft);color:var(--text);border-radius:var(--radius);padding:.7rem .85rem;font-size:.9rem}
.ci .ci-chk{display:flex;gap:.5rem;align-items:center;font-size:.9rem;min-height:44px}
.ci .ci-chk input{width:1.2rem;height:1.2rem;accent-color:var(--accent)}
`;

const TARGET = 1e7; // one crore, in today's rupees
const START_EARLY = 20, START_LATE = 30;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
const SVGNS = 'http://www.w3.org/2000/svg';
function sv(tag, attrs) { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }

export function inr(x) {
  const n = Math.max(0, x);
  if (n >= 1e7) return '₹' + (n / 1e7).toFixed(n >= 1e9 ? 0 : 2) + ' crore';
  if (n >= 1e5) return '₹' + (n / 1e5).toFixed(1) + ' lakh';
  return '₹' + Math.round(n).toLocaleString('en-IN');
}

// Month-by-month simulation. Returns yearly snapshots from age 20 to retireAge.
export function simulate({ sip, ret, inf, retire, startAge, stopAge }) {
  const r = Math.pow(1 + ret / 100, 1 / 12) - 1;
  const pts = [];
  let bal = 0, invested = 0;
  for (let age = START_EARLY; age <= retire; age++) {
    const deflator = Math.pow(1 + inf / 100, age - START_EARLY);
    pts.push({ age, bal, invested, real: bal / deflator });
    if (age === retire) break;
    for (let m = 0; m < 12; m++) {
      if (age >= startAge && age < stopAge) { bal += sip; invested += sip; }
      bal *= 1 + r;
    }
  }
  return pts;
}

// Monthly SIP needed to reach a real target by retirement (binary search on the simulation).
function sipNeeded(p, startAge) {
  let lo = 0, hi = 5e6;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const pts = simulate({ ...p, sip: mid, startAge, stopAge: p.retire });
    if (pts[pts.length - 1].real >= TARGET) hi = mid; else lo = mid;
  }
  return hi;
}

export function mount(root, ctx = {}) {
  const box = el('div', 'ci stack');
  const style = el('style'); style.textContent = CSS; box.append(style);
  let raf = 0, finished = false, alive = true;
  const reduce = () => document.documentElement.classList.contains('reduce-motion') ||
    (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const st = { sip: 5000, ret: 10, inf: 6, retire: 60, real: false, twist: false, showAge: 60 };

  const intro = el('div', 'ci-step');
  intro.append(el('p', '', 'Asha starts a monthly SIP at 20. Ravi starts the very same SIP at 30. Same amount, same fund, same returns. Press Play and watch the gap open.'));

  // Lives
  const lives = el('div', 'ci-lives');
  const mkLife = (cls, name) => {
    const c = el('div', 'ci-life ' + cls); const h = el('h4', '', name); const big = el('div', 'big'); const m1 = el('div', 'muted'); const m2 = el('div', 'muted');
    c.append(h, big, m1, m2); lives.append(c); return { h, big, m1, m2 };
  };
  const lifeA = mkLife('', 'Asha, starts at 20');
  const lifeR = mkLife('late', 'Ravi, starts at 30');

  // Chart
  const chart = sv('svg', { viewBox: '0 0 340 190', class: 'ci-chart', role: 'img', 'aria-label': 'Corpus over age for both savers' });

  // Controls
  const togRow = el('div', 'row');
  const play = el('button', 'btn primary', 'Play');
  const tNom = el('button', 'btn ci-tog', 'Nominal ₹');
  const tReal = el('button', 'btn ci-tog', "Today's ₹");
  togRow.append(play, tNom, tReal);

  const sliders = el('div', 'stack');
  const mkSlider = (label, key, min, max, step, fmt) => {
    const w = el('label', 'ci-sl'); const l = el('span', '', label); const v = el('b');
    const inp = el('input', 'slider'); inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = st[key];
    inp.setAttribute('aria-label', label);
    const show = () => { v.textContent = fmt(st[key]); };
    inp.addEventListener('input', () => { st[key] = +inp.value; show(); stopAnim(); st.showAge = st.retire; render(); });
    w.append(l, v, inp); sliders.append(w); show(); return inp;
  };
  mkSlider('Monthly SIP', 'sip', 500, 50000, 500, v => inr(v));
  mkSlider('Yearly return', 'ret', 0, 15, 0.5, v => v + '%');
  mkSlider('Inflation', 'inf', 0, 10, 0.5, v => v + '%');
  mkSlider('Stop investing at age', 'retire', 40, 65, 1, v => String(v));

  const twistL = el('label', 'ci-chk'); const twist = el('input'); twist.type = 'checkbox';
  twistL.append(twist, el('span', '', 'Twist: Asha stops investing at 30, but leaves the money invested'));
  twist.addEventListener('change', () => { st.twist = twist.checked; stopAnim(); st.showAge = st.retire; render(); });

  const explain = el('div', 'ci-step'); const explainP = el('p'); explain.append(explainP);

  const goal = el('div', 'ci-goal');
  goal.append(el('strong', '', 'Challenge: get Ravi, the late starter, to 1 crore in today\'s rupees.'));
  const ul = el('ul'); goal.append(ul);
  const goalItems = [
    ['Inflation at 6% or more (no wishing it away)', s => s.inf >= 6],
    ['Return at 12% or less (no fantasy returns)', s => s.ret <= 12],
    ['Stop investing by age 60', s => s.retire <= 60],
    ["Ravi's corpus is at least 1 crore in today's rupees", (s, R) => R.real >= TARGET],
  ].map(([t, f]) => { const li = el('li', '', t); ul.append(li); return { li, f }; });
  const win = el('div', 'ci-win'); win.hidden = true;

  box.append(intro, lives, chart, togRow, sliders, twistL, explain, goal, win);
  root.append(box);

  function setTog() { tNom.setAttribute('aria-pressed', String(!st.real)); tReal.setAttribute('aria-pressed', String(st.real)); }
  tNom.addEventListener('click', () => { st.real = false; setTog(); render(); });
  tReal.addEventListener('click', () => { st.real = true; setTog(); render(); });
  setTog();

  function stopAnim() { if (raf) clearInterval(raf); raf = 0; play.textContent = 'Play'; }
  play.addEventListener('click', () => {
    if (raf) { stopAnim(); return; }
    if (reduce()) { st.showAge = st.retire; render(); return; }
    st.showAge = START_EARLY; play.textContent = 'Pause'; render();
    raf = setInterval(() => {
      if (!alive) { clearInterval(raf); raf = 0; return; }
      st.showAge = Math.min(st.retire, st.showAge + 1); render();
      if (st.showAge >= st.retire) stopAnim();
    }, 90);
  });

  function drawChart(A, R) {
    chart.textContent = '';
    const W = 340, H = 190, L = 44, Rr = 8, T = 10, B = 24;
    const key = st.real ? 'real' : 'bal';
    const all = A.concat(R);
    const maxY = Math.max(TARGET * 1.1, ...all.map(p => p[key])) || 1;
    const x = age => L + (age - START_EARLY) / Math.max(1, st.retire - START_EARLY) * (W - L - Rr);
    const y = v => T + (1 - v / maxY) * (H - T - B);
    // grid
    for (let i = 0; i <= 4; i++) {
      const v = maxY * i / 4, yy = y(v);
      chart.append(sv('line', { x1: L, x2: W - Rr, y1: yy, y2: yy, style: 'stroke:var(--border)' }));
      const t = sv('text', { x: L - 4, y: yy + 3, 'text-anchor': 'end', style: 'fill:var(--muted);font-size:9px' });
      t.textContent = shortInr(v); chart.append(t);
    }
    for (let a = START_EARLY; a <= st.retire; a += 10) {
      const t = sv('text', { x: x(a), y: H - 8, 'text-anchor': a === START_EARLY ? 'start' : st.retire - a < 5 ? 'end' : 'middle', style: 'fill:var(--muted);font-size:9px' });
      t.textContent = 'age ' + a; chart.append(t);
    }
    // target line (only meaningful in today's rupees, but shown in both)
    const ty = y(TARGET);
    chart.append(sv('line', { x1: L, x2: W - Rr, y1: ty, y2: ty, style: 'stroke:var(--good);stroke-dasharray:4 3' }));
    const tt = sv('text', { x: W - Rr - 2, y: ty - 3, 'text-anchor': 'end', style: 'fill:var(--good);font-size:9px' });
    tt.textContent = st.real ? '1 crore target' : '1 crore (nominal)'; chart.append(tt);
    const path = (pts, color, dash) => {
      const shown = pts.filter(p => p.age <= st.showAge);
      if (shown.length < 2) return;
      const d = shown.map((p, i) => (i ? 'L' : 'M') + x(p.age).toFixed(1) + ' ' + y(p[key]).toFixed(1)).join(' ');
      chart.append(sv('path', { d, fill: 'none', style: `stroke:var(${color});stroke-width:2.5;${dash ? 'stroke-dasharray:2 3;' : ''}` }));
    };
    // money actually put in (thin)
    const inv = (pts, color) => {
      const shown = pts.filter(p => p.age <= st.showAge);
      if (shown.length < 2) return;
      const d = shown.map((p, i) => {
        const v = st.real ? p.invested / Math.pow(1 + st.inf / 100, p.age - START_EARLY) : p.invested;
        return (i ? 'L' : 'M') + x(p.age).toFixed(1) + ' ' + y(v).toFixed(1);
      }).join(' ');
      chart.append(sv('path', { d, fill: 'none', style: `stroke:var(${color});stroke-width:1;opacity:.6;stroke-dasharray:2 3` }));
    };
    inv(A, '--accent'); inv(R, '--warn');
    path(A, '--accent'); path(R, '--warn');
  }

  function shortInr(v) {
    if (v >= 1e7) return (v / 1e7).toFixed(v >= 1e8 ? 0 : 1) + 'cr';
    if (v >= 1e5) return Math.round(v / 1e5) + 'L';
    return Math.round(v / 1000) + 'k';
  }

  function render() {
    const p = { sip: st.sip, ret: st.ret, inf: st.inf, retire: st.retire };
    const A = simulate({ ...p, startAge: START_EARLY, stopAge: st.twist ? Math.min(30, st.retire) : st.retire });
    const R = simulate({ ...p, startAge: START_LATE, stopAge: st.retire });
    const at = pts => pts[Math.min(pts.length - 1, Math.max(0, st.showAge - START_EARLY))];
    const a = at(A), r = at(R);
    const fa = A[A.length - 1], fr = R[R.length - 1];
    const val = q => st.real ? q.real : q.bal;
    lifeA.big.textContent = inr(val(a));
    lifeR.big.textContent = inr(val(r));
    lifeA.m1.textContent = 'Put in ' + inr(a.invested);
    lifeR.m1.textContent = 'Put in ' + inr(r.invested);
    lifeA.m2.textContent = 'At age ' + a.age + (st.real ? ", today's money" : '');
    lifeR.m2.textContent = 'At age ' + r.age + (st.real ? ", today's money" : '');
    lifeA.h.textContent = st.twist ? 'Asha, invests 20 to 30 only' : 'Asha, starts at 20';
    drawChart(A, R);

    const ratio = fr.bal > 0 ? fa.bal / fr.bal : 0;
    const realRet = ((1 + st.ret / 100) / (1 + st.inf / 100) - 1) * 100;
    const needA = sipNeeded(p, START_EARLY), needR = sipNeeded(p, START_LATE);
    let msg;
    if (st.retire <= START_LATE) {
      msg = 'Ravi never gets to invest: he would start at 30 and you have him stopping at ' + st.retire + '. Push the age slider up.';
    } else if (st.twist) {
      msg = `Asha put in only ${inr(fa.invested)}, Ravi put in ${inr(fr.invested)}. ` +
        (fa.bal >= fr.bal ? 'Asha still ends up with more. Her early rupees had ten extra years to compound, and that beat twenty years of extra saving.'
          : 'Here Ravi ends up ahead, because the return is low. Compounding needs both time and a decent rate to work its magic.');
    } else {
      msg = `Asha ends with ${ratio.toFixed(1)} times what Ravi has, though she only put in ${(fa.invested / Math.max(1, fr.invested)).toFixed(2)} times as much. ` +
        `After inflation the real return is about ${realRet.toFixed(1)}% a year. ` +
        (needR < 5e6 ? `To reach 1 crore in today's rupees, Asha needs about ${inr(needA)} a month; Ravi needs about ${inr(needR)}.` : '');
    }
    explainP.textContent = msg;

    // challenge (uses the late starter's full real corpus)
    let ok = true;
    goalItems.forEach(g => { const pass = !!g.f(st, fr); g.li.classList.toggle('ok', pass); g.li.textContent = (pass ? 'Done: ' : '') + g.li.textContent.replace(/^Done: /, ''); ok = ok && pass; });
    if (ok && st.retire > START_LATE) {
      win.hidden = false;
      win.textContent = `Ravi makes it with ${inr(st.sip)} a month. Asha would have needed only ${inr(needA)} a month for the same goal. Ten years of waiting made the goal about ${(needR / Math.max(1, needA)).toFixed(1)} times as expensive each month.`;
      if (!finished) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } }
    } else win.hidden = true;
  }

  render();
  return () => { alive = false; if (raf) clearInterval(raf); raf = 0; box.remove(); };
}
