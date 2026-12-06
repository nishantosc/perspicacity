// Epidemic curve: a simple SIR model (Susceptible, Infected, Recovered) for a city of a million.
// Sliders set R0, how many people are vaccinated before the outbreak, and when a 60-day
// period of distancing (contacts halved) begins. Goal: keep the peak under hospital capacity.
export const meta = { id: 'epidemic-curve', title: 'Flatten the curve' };

const POP = 1_000_000;
const GAMMA = 1 / 7;          // people stay infectious for about a week
const I0 = 1e-4;              // 100 cases on day 0
const DAYS = 365;
const DIST_LEN = 60, DIST_CUT = 0.5;
const CAP = 0.05;             // hospitals cope while at most 5% are sick at once
const NEVER = 181;            // slider value meaning "no distancing"

const LEVELS = [
  { name: 'A new flu', r0: 2.5, vmax: 30, dist: true, text: 'A new flu strain with R0 = 2.5. There is only enough vaccine for 30% of the city, and you can call one 60-day period of distancing. Keep the number of people sick at once under hospital capacity.' },
  { name: 'Something faster', r0: 4, vmax: 40, dist: true, text: 'R0 = 4, and vaccine for only 40% of people. One 60-day distancing period again. Timing is everything: too early and the virus waits it out.' },
  { name: 'Measles', r0: 15, vmax: 99, dist: false, text: 'Measles is one of the most contagious diseases known (R0 around 12 to 18; we use 15). No distancing this time. Vaccinate enough people that the outbreak never takes off at all.' },
];

const CSS = `
.ep [hidden]{display:none!important}
.ep .ep-step{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
.ep .ep-step p{margin:0 0 .4rem}.ep .ep-step p:last-child{margin:0}
.ep .ep-levels{display:flex;flex-wrap:wrap;gap:.4rem}
.ep .ep-lvl[aria-pressed=true]{border-color:var(--accent);box-shadow:0 0 0 2px var(--accent-soft)}
.ep .ep-lvl.won::after{content:' \\2713';color:var(--good)}
.ep .ep-lab{display:flex;justify-content:space-between;gap:.5rem;font-size:.85rem}
.ep .ep-chart{width:100%;height:auto;display:block;background:var(--surface-2);border-radius:var(--radius);touch-action:pan-y}
.ep .ep-split{display:flex;height:18px;border-radius:9px;overflow:hidden;background:var(--surface-2)}
.ep .ep-split i{display:block;height:100%;transition:width .2s}
.ep .ep-key{display:flex;flex-wrap:wrap;gap:.3rem .9rem;font-size:.78rem;color:var(--muted)}
.ep .ep-key span::before{content:'';display:inline-block;width:.7rem;height:.7rem;border-radius:3px;margin-right:.3rem;vertical-align:-1px;background:var(--c)}
.ep .ep-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:.4rem}
.ep .ep-stat{background:var(--surface-2);border-radius:var(--radius);padding:.45rem .55rem;font-size:.75rem;color:var(--muted)}
.ep .ep-stat b{display:block;font-size:1.05rem;color:var(--text);font-variant-numeric:tabular-nums}
.ep .ep-stat.bad b{color:var(--bad)}.ep .ep-stat.good b{color:var(--good)}
.ep .ep-verdict{border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem;border:1px solid var(--border)}
.ep .ep-verdict.win{background:var(--accent-soft);border-color:var(--good)}
.ep .ep-verdict.lose{border-color:var(--bad)}
`;
const SVGNS = 'http://www.w3.org/2000/svg';
function h(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function s(tag, attrs, text) { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; }
function btn(text, cls = 'btn') { const b = h('button', cls, text); b.type = 'button'; return b; }
const fmt = n => Math.round(n).toLocaleString('en-US');

// Run the model. Returns daily infected fractions and summary numbers.
export function simulate(r0, vacc, start) {
  let S = 1 - vacc - I0, I = I0, R = vacc;
  const dt = 0.25, daily = [I];
  let peak = I, peakDay = 0, over = 0;
  for (let day = 0; day < DAYS; day++) {
    const d = start != null && day >= start && day < start + DIST_LEN ? DIST_CUT : 0;
    for (let k = 0; k < 4; k++) {
      const inf = r0 * GAMMA * (1 - d) * S * I * dt, rec = GAMMA * I * dt;
      S -= inf; I += inf - rec; R += rec;
    }
    daily.push(I);
    if (I > peak) { peak = I; peakDay = day + 1; }
    if (I > CAP) over++;
  }
  return { daily, peak, peakDay, over, everInfected: 1 - S - vacc };
}

export function mount(root, ctx = {}) {
  const style = h('style'); style.textContent = CSS;
  const box = h('div', 'ep stack'); box.append(style); root.append(box);
  let doneCalled = false, anim = 0;
  const won = [false, false, false];
  let lvl = 0, sandbox = false;

  const levels = h('div', 'ep-levels');
  const lvlBtns = LEVELS.map((L, i) => { const b = btn(`${i + 1}. ${L.name}`, 'btn small ep-lvl'); b.addEventListener('click', () => setLevel(i)); levels.append(b); return b; });
  const sbBtn = btn('Free play', 'btn small ep-lvl'); sbBtn.addEventListener('click', () => setLevel(-1)); levels.append(sbBtn);
  const step = h('div', 'ep-step');

  function slider(min, max, val, stepv = 1) { const x = h('input', 'slider'); x.type = 'range'; x.min = min; x.max = max; x.step = stepv; x.value = val; return x; }
  function labeled(name, sl) { const w = h('label', 'stack'); w.style.gap = '.15rem'; const lab = h('div', 'ep-lab'); const n = h('span', '', name), v = h('b', 'mono'); lab.append(n, v); w.append(lab, sl); return { w, v, n }; }
  const r0S = slider(1, 18, 2.5, 0.1), vS = slider(0, 99, 0), dS = slider(0, NEVER, NEVER);
  const r0L = labeled('R0: people each case infects at first', r0S), vL = labeled('Vaccinated before the outbreak', vS), dL = labeled('Distancing starts on day', dS);
  const herd = h('div', 'muted'); herd.style.fontSize = '.82rem';
  const chart = s('svg', { viewBox: '0 0 360 210', class: 'ep-chart', role: 'img', 'aria-label': 'People sick at once, day by day' });
  const key = h('div', 'ep-key');
  for (const [c, t] of [['var(--bad)', 'sick right now'], ['var(--warn)', 'hospital capacity'], ['var(--accent-soft)', '60 days of distancing']]) { const sp = h('span', '', t); sp.style.setProperty('--c', c); key.append(sp); }
  const stats = h('div', 'ep-stats');
  const split = h('div', 'ep-split'); const sV = h('i'), sI = h('i'), sN = h('i');
  sV.style.background = 'var(--good)'; sI.style.background = 'var(--bad)'; sN.style.background = 'var(--border)';
  split.append(sV, sI, sN);
  const splitKey = h('div', 'ep-key');
  for (const [c, t] of [['var(--good)', 'vaccinated'], ['var(--bad)', 'caught it'], ['var(--border)', 'never caught it']]) { const sp = h('span', '', t); sp.style.setProperty('--c', c); splitKey.append(sp); }
  const lockRow = h('div', 'row'); const lock = btn('Lock in this plan', 'btn primary'); lockRow.append(lock);
  const verdict = h('div', 'ep-verdict'); verdict.hidden = true;
  box.append(levels, step, r0L.w, vL.w, herd, dL.w, chart, key, stats, split, splitKey, lockRow, verdict);

  function params() {
    const r0 = +r0S.value, v = +vS.value / 100, d = +dS.value;
    return { r0, v, start: d >= NEVER ? null : d };
  }
  function setLevel(i) {
    sandbox = i < 0; lvl = Math.max(0, i);
    lvlBtns.forEach((b, j) => { b.setAttribute('aria-pressed', String(!sandbox && j === lvl)); b.classList.toggle('won', won[j]); });
    sbBtn.setAttribute('aria-pressed', String(sandbox));
    step.textContent = '';
    verdict.hidden = true;
    if (sandbox) {
      r0S.disabled = false; vS.max = 99; dS.disabled = false; lockRow.hidden = true;
      step.append(h('p', '', 'Free play: every slider is yours. Try R0 = 1.5, then 3, then 6, and watch how fast the peak arrives and how high it climbs.'));
    } else {
      const L = LEVELS[lvl];
      r0S.value = L.r0; r0S.disabled = true; vS.max = L.vmax; vS.value = 0; dS.value = NEVER; dS.disabled = !L.dist; lockRow.hidden = false;
      step.append(h('p', '', L.text));
    }
    update();
  }
  function update() {
    const { r0, v, start } = params();
    r0L.v.textContent = r0.toFixed(1);
    vL.v.textContent = `${Math.round(v * 100)}%` + (+vS.max < 99 ? ` (max ${vS.max}%)` : '');
    dL.v.textContent = start == null ? 'never' : `${start}`;
    const hit = 1 - 1 / r0;
    const reff = r0 * (1 - v);
    herd.textContent = r0 > 1 ? `Herd immunity threshold 1 - 1/R0 = ${(hit * 100).toFixed(0)}%. Right now each case infects about ${reff.toFixed(2)} others at the start${reff < 1 ? ', so the outbreak shrinks.' : '.'}` : 'With R0 at or below 1 an outbreak dies out by itself.';
    const res = simulate(r0, v, start);
    drawChart(res, start);
    stats.textContent = '';
    const peakOK = res.peak <= CAP;
    for (const [lab, val, cls] of [['peak sick at once', fmt(res.peak * POP), peakOK ? 'good' : 'bad'], ['peak on day', String(res.peakDay), ''], ['days over capacity', String(res.over), res.over ? 'bad' : 'good']]) {
      const d = h('div', 'ep-stat ' + cls); d.append(h('b', '', val), document.createTextNode(lab)); stats.append(d);
    }
    const ever = Math.max(0, res.everInfected);
    sV.style.width = `${v * 100}%`; sI.style.width = `${ever * 100}%`; sN.style.width = `${Math.max(0, 100 - v * 100 - ever * 100)}%`;
    verdict.hidden = true;
    return res;
  }
  function drawChart(res, start) {
    if (anim) { cancelAnimationFrame(anim); anim = 0; }
    chart.textContent = '';
    const X0 = 40, X1 = 352, Y0 = 186, Y1 = 10;
    const top = Math.max(CAP * 1.6, res.peak * 1.1);
    const xs = d => X0 + (X1 - X0) * d / DAYS, ys = f => Y0 - (Y0 - Y1) * Math.min(f, top) / top;
    if (start != null) chart.append(s('rect', { x: xs(start), y: Y1, width: xs(Math.min(DAYS, start + DIST_LEN)) - xs(start), height: Y0 - Y1, style: 'fill:var(--accent-soft)' }));
    for (const f of [0, top / 2, top]) {
      chart.append(s('line', { x1: X0, x2: X1, y1: ys(f), y2: ys(f), style: 'stroke:var(--border)' }));
      chart.append(s('text', { x: X0 - 4, y: ys(f) + 4, 'text-anchor': 'end', style: 'font:10px system-ui,sans-serif;fill:var(--muted)' }, f ? `${Math.round(f * POP / 1000)}k` : '0'));
    }
    for (const d of [0, 100, 200, 300]) chart.append(s('text', { x: xs(d), y: 202, 'text-anchor': 'middle', style: 'font:10px system-ui,sans-serif;fill:var(--muted)' }, d ? `day ${d}` : '0'));
    chart.append(s('line', { x1: X0, x2: X1, y1: ys(CAP), y2: ys(CAP), style: 'stroke:var(--warn);stroke-width:2;stroke-dasharray:6 4' }));
    chart.append(s('text', { x: X1 - 2, y: ys(CAP) - 5, 'text-anchor': 'end', style: 'font:600 10px system-ui,sans-serif;fill:var(--warn)' }, 'hospital capacity'));
    const pts = res.daily.map((f, d) => `${xs(d).toFixed(1)},${ys(f).toFixed(1)}`);
    const area = s('polygon', { points: `${xs(0)},${Y0} ${pts.join(' ')} ${xs(DAYS)},${Y0}`, style: 'fill:var(--bad);opacity:.18' });
    const line = s('polyline', { points: pts.join(' '), fill: 'none', style: 'stroke:var(--bad);stroke-width:2.5;stroke-linejoin:round' });
    chart.append(area, line);
    if (res.peak > I0 * 1.01) {
      chart.append(s('circle', { cx: xs(res.peakDay), cy: ys(res.peak), r: 4, style: `fill:${res.peak > CAP ? 'var(--bad)' : 'var(--good)'};stroke:var(--surface);stroke-width:2` }));
    }
  }

  function judge() {
    const { r0, v, start } = params();
    const res = simulate(r0, v, start);
    const L = LEVELS[lvl];
    let ok, msg;
    if (lvl === 2) {
      ok = res.peak <= I0 * 1.05;
      msg = ok ? `The outbreak fizzled: each case infected fewer than one other person, so it died out. You vaccinated ${Math.round(v * 100)}%, above the herd immunity threshold of ${((1 - 1 / r0) * 100).toFixed(0)}%. That is why measles needs about 95% coverage in real life.`
        : `The outbreak still took off, peaking at ${fmt(res.peak * POP)} sick at once. With R0 = 15, you need more than ${((1 - 1 / r0) * 100).toFixed(1)}% immune before a single case stops spreading.`;
    } else {
      ok = res.peak <= CAP;
      if (ok) msg = `Hospitals coped: the peak was ${fmt(res.peak * POP)} people sick at once, under the ${fmt(CAP * POP)} limit. ${start != null ? 'Distancing worked because it landed on the steep part of the curve, while vaccination had already slowed the spread.' : 'Vaccination alone was enough.'}`;
      else {
        const early = start != null && res.peakDay > start + DIST_LEN;
        const late = start != null && res.peakDay < start;
        msg = `Hospitals overflowed for ${res.over} days (peak ${fmt(res.peak * POP)}). ` + (early ? 'Your distancing ended before the wave peaked: most people were still susceptible, so the virus simply came back. Try starting later.'
          : late ? 'The peak came before your distancing even began. Start earlier.'
            : start == null ? 'Try using your distancing period, and use all the vaccine you have.' : 'Use all the vaccine you have, then move the distancing start to straddle the rise.');
      }
    }
    verdict.hidden = false; verdict.className = 'ep-verdict ' + (ok ? 'win' : 'lose'); verdict.textContent = '';
    verdict.append(h('p', '', (ok ? 'Level cleared. ' : '') + msg));
    if (ok) {
      won[lvl] = true; lvlBtns[lvl].classList.add('won');
      if (lvl < LEVELS.length - 1) { const nx = btn('Next level', 'btn primary'); nx.addEventListener('click', () => setLevel(lvl + 1)); verdict.append(nx); }
      else if (won.every(Boolean)) verdict.append(h('p', '', 'All three outbreaks handled. Try Free play to explore what changes when R0 goes up.'));
      if (won.every(Boolean) && !doneCalled) { doneCalled = true; ctx.done && ctx.done(); }
    }
  }

  for (const sl of [r0S, vS, dS]) sl.addEventListener('input', update);
  lock.addEventListener('click', judge);
  setLevel(0);
  return () => { if (anim) cancelAnimationFrame(anim); box.remove(); };
}
