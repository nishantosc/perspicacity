// Moore's 1965 cost curve: find the cheapest number of components per chip, year by year,
// then extrapolate the sweet spot the way Moore did.
export const meta = { id: 'moore-sweet-spot', title: 'Find Moore\'s sweet spot' };

const CSS = `
.mss [hidden]{display:none!important}
.mss .mss-step{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
.mss .mss-step p{margin:0 0 .4rem}.mss .mss-step p:last-child{margin:0}
.mss .mss-years{display:flex;flex-wrap:wrap;gap:.4rem}
.mss .mss-year[aria-pressed=true]{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}
.mss .mss-year.ok::after{content:' \\2713';color:var(--good)}
.mss svg{width:100%;height:auto;display:block;background:var(--surface-2);border-radius:var(--radius);touch-action:none}
.mss .mss-read{display:grid;grid-template-columns:1fr 1fr;gap:.5rem}
.mss .mss-t{background:var(--surface-2);border-radius:var(--radius);padding:.5rem .7rem;font-size:.82rem}
.mss .mss-t .big{font-size:1.2rem;font-weight:700;font-variant-numeric:tabular-nums}
.mss .mss-fb{border-radius:var(--radius);padding:.6rem .8rem;font-size:.9rem;border:1px solid var(--border)}
.mss .mss-fb.good{border-color:var(--good)}.mss .mss-fb.bad{border-color:var(--warn)}
.mss .mss-opts{display:flex;flex-wrap:wrap;gap:.4rem}
.mss .mss-win{background:var(--accent-soft);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
.mss input[type=range]{width:100%}
`;

const SVGNS = 'http://www.w3.org/2000/svg';
const YEARS = [1962, 1963, 1964, 1965];
// Toy cost model (relative units): each chip costs a fixed packaging/handling amount P plus
// silicon per component S; yield falls as exp(-n / N0), and N0 doubles every year (process learning).
const P = 1, S = 0.0015;
const N0 = y => 50 * Math.pow(2, y - 1965);
export function costPerComponent(n, y) { return (P + S * n) * Math.exp(n / N0(y)) / n; }
export function bestN(y) { // minimise numerically on a log grid
  let best = 1, bc = Infinity;
  for (let e = 0; e <= 5; e += 0.002) { const n = Math.pow(10, e), c = costPerComponent(n, y); if (c < bc) { bc = c; best = n; } }
  return { n: best, c: bc };
}

function h(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function s(tag, attrs) { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }
function btn(text, cls = 'btn') { const b = h('button', cls, text); b.type = 'button'; return b; }
const fmt = n => Math.max(1, Math.round(n)).toLocaleString('en-US');

export function mount(root, ctx = {}) {
  const style = h('style'); style.textContent = CSS;
  const box = h('div', 'mss stack'); box.append(style); root.append(box);
  let doneCalled = false;
  let year = 1962;
  const found = {}; // year -> chosen n when within 20% of the best cost
  let logN = 1; // slider value: log10 of components per chip

  const step = h('div', 'mss-step');
  step.innerHTML = '<p><strong>You are Gordon Moore in 1965.</strong> Putting more components on one chip spreads the packaging cost, but every extra component is another chance for a defect to kill the whole chip.</p><p>For each year, slide to the number of components that makes each one <em>cheapest</em>, then press Build. Get within 20 percent of the best price to tick the year.</p>';
  const yearsRow = h('div', 'mss-years');
  const yearBtns = {};
  for (const y of YEARS) { const b = btn(String(y), 'btn mss-year'); b.addEventListener('click', () => { year = y; draw(); }); yearBtns[y] = b; yearsRow.append(b); }

  // Chart: x = log10(n) 0..5, y = log10(cost) clipped
  const W = 320, H = 200, L = 34, R = 8, T = 10, B = 28;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Cost per component against components per chip' });
  const X = e => L + (e / 5) * (W - L - R);
  const YMIN = -2, YMAX = 1;
  const Y = lc => T + (1 - (Math.max(YMIN, Math.min(YMAX, lc)) - YMIN) / (YMAX - YMIN)) * (H - T - B);
  const axis = s('g', {});
  for (let e = 0; e <= 5; e++) {
    axis.append(s('line', { x1: X(e), x2: X(e), y1: T, y2: H - B, style: 'stroke:var(--border);stroke-width:1' }));
    const t = s('text', { x: X(e), y: H - B + 13, 'text-anchor': 'middle', style: 'fill:var(--muted);font-size:9px' }); t.textContent = ['1', '10', '100', '1k', '10k', '100k'][e]; axis.append(t);
  }
  const xl = s('text', { x: (L + W - R) / 2, y: H - 3, 'text-anchor': 'middle', style: 'fill:var(--muted);font-size:9px' }); xl.textContent = 'components per chip (log scale)'; axis.append(xl);
  const yl = s('text', { x: 10, y: (T + H - B) / 2, 'text-anchor': 'middle', transform: `rotate(-90 10 ${(T + H - B) / 2})`, style: 'fill:var(--muted);font-size:9px' }); yl.textContent = 'cost per component'; axis.append(yl);
  const ghosts = s('g', {}); // revealed curves of finished years
  const curve = s('path', { fill: 'none', style: 'stroke:var(--accent);stroke-width:2', 'stroke-dasharray': '4 3' });
  const marker = s('line', { y1: T, y2: H - B, style: 'stroke:var(--warn);stroke-width:2' });
  const dot = s('circle', { r: 5, style: 'fill:var(--warn)' });
  svg.append(axis, ghosts, curve, marker, dot);

  const slider = h('input', 'slider'); slider.type = 'range'; slider.min = '0'; slider.max = '5'; slider.step = '0.01'; slider.value = String(logN);
  slider.setAttribute('aria-label', 'Components per chip');
  const read = h('div', 'mss-read');
  const tN = h('div', 'mss-t'), tC = h('div', 'mss-t'); read.append(tN, tC);
  const actions = h('div', 'row');
  const buildBtn = btn('Build', 'btn primary');
  actions.append(buildBtn);
  const fb = h('div', 'mss-fb'); fb.hidden = true;

  // Final phase: extrapolate
  const final = h('div', 'stack'); final.hidden = true;
  const fq = h('div', 'mss-step');
  fq.innerHTML = '<p><strong>Now the leap.</strong> Your sweet spots roughly doubled every year. Moore had points like these and drew a straight line through them on a log chart. Keep doubling for ten more years: how many components should the cheapest chip hold in 1975?</p>';
  const opts = h('div', 'mss-opts');
  const ffb = h('div', 'mss-fb'); ffb.hidden = true;
  [['About 1,000', false], ['About 65,000', true], ['About 10 million', false]].forEach(([t, ok]) => {
    const b = btn(t); b.addEventListener('click', () => answer(ok, b)); opts.append(b);
  });
  final.append(fq, opts, ffb);
  const win = h('div', 'mss-win'); win.hidden = true;

  box.append(step, yearsRow, svg, slider, read, actions, fb, final, win);

  function pathFor(y) {
    let d = '';
    for (let e = 0; e <= 5.0001; e += 0.02) { const c = costPerComponent(Math.pow(10, e), y); d += (d ? 'L' : 'M') + X(e).toFixed(1) + ' ' + Y(Math.log10(c)).toFixed(1); }
    return d;
  }
  function draw() {
    for (const y of YEARS) { yearBtns[y].setAttribute('aria-pressed', String(y === year)); yearBtns[y].classList.toggle('ok', !!found[y]); }
    const n = Math.pow(10, logN);
    const c = costPerComponent(n, year);
    marker.setAttribute('x1', X(logN)); marker.setAttribute('x2', X(logN));
    dot.setAttribute('cx', X(logN)); dot.setAttribute('cy', Y(Math.log10(c)));
    curve.setAttribute('d', found[year] ? pathFor(year) : '');
    ghosts.textContent = '';
    for (const y of YEARS) if (found[y] && y !== year) ghosts.append(s('path', { d: pathFor(y), fill: 'none', style: 'stroke:var(--muted);stroke-width:1;opacity:.6' }));
    tN.innerHTML = `Components per chip<div class="big">${fmt(n)}</div>`;
    tC.innerHTML = `Cost per component (${year})<div class="big">${found[year] || built ? (c >= 100 ? fmt(c) : c.toFixed(3)) : '?'}</div>`;
    dot.style.display = found[year] || built ? '' : 'none';
  }
  let built = false;
  slider.addEventListener('input', () => { logN = +slider.value; built = false; fb.hidden = true; draw(); });
  buildBtn.addEventListener('click', () => {
    built = true;
    const n = Math.pow(10, logN), c = costPerComponent(n, year), b = bestN(year);
    const ratio = c / b.c;
    fb.hidden = false;
    if (ratio <= 1.2) {
      found[year] = n; fb.className = 'mss-fb good';
      const pctOff = Math.round((ratio - 1) * 100);
      fb.textContent = `Cheap! ${fmt(n)} components is ${pctOff < 1 ? 'right at' : `within ${pctOff} percent of`} the best price for ${year} (the true sweet spot is about ${fmt(b.n)}). The dashed curve shows the whole picture.`;
    } else if (n < b.n) {
      fb.className = 'mss-fb bad';
      fb.textContent = `Too few. Each chip still pays the full packaging cost, shared by only ${fmt(n)} components, so each one costs ${ratio.toFixed(1)} times the best. Cram in more.`;
    } else {
      fb.className = 'mss-fb bad';
      fb.textContent = `Too many for ${year}. With ${fmt(n)} components almost every chip has a defect somewhere, so most of the wafer is thrown away and each working component costs ${ratio >= 100 ? 'over 100' : ratio.toFixed(1)} times the best. Try fewer.`;
    }
    draw();
    if (YEARS.every(y => found[y])) { final.hidden = false; }
  });
  function answer(ok, b) {
    ffb.hidden = false;
    if (!ok) { ffb.className = 'mss-fb bad'; ffb.textContent = b.textContent === 'About 1,000' ? 'That is only about four more doublings. Ten years of doubling multiplies by 2 to the power 10, about a thousand.' : 'Too far: that would need more than seventeen doublings. Ten doublings multiply by about a thousand.'; return; }
    ffb.className = 'mss-fb good';
    ffb.textContent = 'Yes. Moore\'s chart put 1965 at about 64 components (2 to the 6th). Doubled ten times, that is about 65,000, exactly the number he printed. He later said the real chips managed about nine of those ten doublings, and in 1975 he slowed the forecast to a doubling every two years.';
    if (!doneCalled) {
      doneCalled = true; win.hidden = false;
      win.textContent = 'What you just did is the heart of the 1965 paper: there is a cheapest chip size at any moment, and as factories learn to make fewer defects that sweet spot moves right, fast. Moore\'s law was first a law of cost, not of speed.';
      ctx.done && ctx.done();
    }
  }
  draw();
  return () => { box.remove(); };
}
