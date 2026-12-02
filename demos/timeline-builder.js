// Timeline builder: put ten turning points in order, guess how long ago each happened on a
// logarithmic dial, then zoom a timeline in and out to see how change keeps accelerating.
export const meta = { id: 'timeline-builder', title: 'Timeline builder: how fast does change speed up?' };

const NOW = 2025;
const EVENTS = [
  { id: 'farm', label: 'Farming begins', year: -10000, note: 'In the Fertile Crescent, and later independently in China, the Americas, New Guinea and elsewhere.' },
  { id: 'write', label: 'Writing', year: -3200, note: 'Cuneiform in Sumer, around 3200 BCE; Egypt soon after, China and Mesoamerica later on their own.' },
  { id: 'coin', label: 'First coins', year: -600, note: 'Lydia, northern India and China, roughly the 7th to 6th centuries BCE.' },
  { id: 'zero', label: 'Zero as a number', year: 628, note: "Brahmagupta's rules for calculating with zero, India, 628 CE." },
  { id: 'press', label: 'Printing press', year: 1450, note: "Gutenberg's press, around 1450. China had movable type in the 1040s, Korea metal type by 1377." },
  { id: 'scope', label: 'Telescope', year: 1608, note: 'Patented in the Netherlands in 1608; Galileo aimed his at the sky in 1609 to 1610.' },
  { id: 'steam', label: 'Steam engine', year: 1712, note: "Newcomen's engine pumped water from mines in 1712; Watt improved it in 1769." },
  { id: 'power', label: 'Electric power station', year: 1882, note: "Edison's Pearl Street station in New York began supplying electricity in 1882." },
  { id: 'trans', label: 'Transistor', year: 1947, note: 'Built at Bell Labs in 1947. Billions now sit in every phone.' },
  { id: 'net', label: 'The internet', year: 1983, note: 'ARPANET switched to the TCP/IP protocols on 1 January 1983, the birth of the modern internet.' },
];
const ago = e => NOW - e.year;
const fmtYear = y => y < 0 ? `${Math.abs(y).toLocaleString('en-US')} BCE` : `${y} CE`;
const fmtAgo = n => `${Math.round(n).toLocaleString('en-US')} years ago`;
const LOG_MIN = 1, LOG_MAX = Math.log10(20000); // dial from 10 to 20,000 years ago

function shuffle(a) {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  // make sure it is not already sorted
  if (b.every((e, i) => e.id === EVENTS[i].id)) [b[0], b[1]] = [b[1], b[0]];
  return b;
}

export function mount(el, ctx) {
  const uid = 'tb' + Math.random().toString(36).slice(2, 8);
  const root = document.createElement('div');
  root.className = 'stack ' + uid;
  const listeners = [];
  const on = (node, ev, fn) => { node.addEventListener(ev, fn); listeners.push([node, ev, fn]); };
  const cs = getComputedStyle(el);
  const col = name => (cs.getPropertyValue(name) || '').trim() || '#888';

  let stage = 'order';        // order -> guess -> explore
  let deck = shuffle(EVENTS), placed = [], checked = false;
  let orderScore = 0, guessScore = 0, gi = 0, locked = false;
  let scale = 'linear', zoomExp = Math.log10(12500), touchedLog = false, touchedZoom = false, doneCalled = false;

  root.innerHTML = `
  <style>
    .${uid} .tb-list{display:flex;flex-direction:column;gap:.35rem;min-height:2.4rem}
    .${uid} .tb-item{display:flex;align-items:center;gap:.5rem;background:var(--surface-2);border:1px solid var(--border);border-radius:var(--radius);padding:.45rem .6rem;cursor:pointer;text-align:left;color:var(--text);font:inherit;width:100%}
    .${uid} .tb-item .tb-n{font-weight:700;min-width:1.4em;color:var(--muted)}
    .${uid} .tb-item.ok{border-color:var(--good)} .${uid} .tb-item.no{border-color:var(--bad)}
    .${uid} .tb-item small{margin-left:auto;color:var(--muted)}
    .${uid} .tb-deck{display:flex;flex-wrap:wrap;gap:.4rem}
    .${uid} .tb-deck .chip{cursor:pointer;font:inherit}
    .${uid} .tb-empty{border:1px dashed var(--border);border-radius:var(--radius);padding:.5rem;color:var(--muted);font-size:.85rem}
    .${uid} svg{display:block;width:100%;height:auto;touch-action:manipulation;user-select:none}
    .${uid} .tb-good{color:var(--good)} .${uid} .tb-bad{color:var(--bad)} .${uid} .tb-warn{color:var(--warn)}
    .${uid} .tb-big{font-size:1.15rem;font-weight:600}
    .${uid} .tb-steps{display:flex;gap:.3rem;flex-wrap:wrap}
    .${uid} .tb-steps .chip.on{background:var(--accent);color:var(--bg);border-color:var(--accent)}
    .${uid} input[type=range]{width:100%}
    .${uid} [hidden]{display:none !important}
  </style>
  <div class="tb-steps" data-r="steps">
    <span class="chip" data-s="order">1 Order</span><span class="chip" data-s="guess">2 How long ago?</span><span class="chip" data-s="explore">3 Zoom out</span>
    <span class="chip mono" data-r="score" style="margin-left:auto">Score 0</span>
  </div>

  <section data-p="order" class="stack">
    <p class="muted" style="margin:0">Tap the turning points from <b>oldest to newest</b>. Tap a placed item to send it back.</p>
    <div class="tb-list" data-r="placed"></div>
    <div class="tb-deck" data-r="deck"></div>
    <p data-r="orderMsg" style="margin:0"></p>
    <div class="row"><button class="btn primary" data-r="checkOrder" disabled>Check my order</button><button class="btn" data-r="toGuess" hidden>Next: how long ago?</button></div>
  </section>

  <section data-p="guess" class="stack" hidden>
    <p class="muted" style="margin:0">The dial is <b>logarithmic</b>: each notch is ten times further back than the last. Slide to how many years ago it happened.</p>
    <div class="tb-big" data-r="gLabel"></div>
    <input type="range" class="slider" min="${LOG_MIN}" max="${LOG_MAX}" step="0.005" data-r="gRange" aria-label="Years ago, logarithmic">
    <svg data-r="gAxis" viewBox="0 0 360 22" aria-hidden="true"></svg>
    <div class="mono" data-r="gVal"></div>
    <p data-r="gMsg" style="margin:0;min-height:2.6em"></p>
    <div class="row"><button class="btn primary" data-r="lock">Lock in</button><button class="btn" data-r="gNext" hidden>Next</button></div>
  </section>

  <section data-p="explore" class="stack" hidden>
    <div class="row">
      <button class="btn primary" data-r="lin">Ordinary scale</button>
      <button class="btn" data-r="log">Log scale</button>
    </div>
    <svg data-r="line" viewBox="0 0 360 190" role="img" aria-label="Timeline of turning points"></svg>
    <label class="stack" data-r="zoomWrap"><span class="muted">Zoom: show the last <b class="mono" data-r="zoomVal"></b></span>
      <input type="range" class="slider" min="1.7" max="${Math.log10(12500)}" step="0.01" data-r="zoom" aria-label="Zoom window in years"></label>
    <p data-r="xMsg" style="margin:0"></p>
    <div class="card" data-r="final" hidden></div>
  </section>`;
  el.appendChild(root);
  const $ = r => root.querySelector(`[data-r="${r}"]`);
  const svgEl = (tag, attrs, text) => {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  };

  function setStage(s) {
    stage = s;
    root.querySelectorAll('[data-p]').forEach(p => { p.hidden = p.dataset.p !== s; });
    root.querySelectorAll('[data-s]').forEach(c => c.classList.toggle('on', c.dataset.s === s));
    updateScore();
  }
  function updateScore() { $('score').textContent = `Score ${orderScore + guessScore} / 200`; }

  // ---------- Stage 1: order ----------
  function renderOrder() {
    const pl = $('placed'), dk = $('deck');
    pl.innerHTML = ''; dk.innerHTML = '';
    if (!placed.length) { const d = document.createElement('div'); d.className = 'tb-empty'; d.textContent = 'Your timeline is empty. Tap the oldest event below first.'; pl.appendChild(d); }
    placed.forEach((e, i) => {
      const b = document.createElement('button');
      b.className = 'tb-item';
      if (checked) b.classList.add(EVENTS[i].id === e.id ? 'ok' : 'no');
      b.innerHTML = `<span class="tb-n">${i + 1}</span><span>${e.label}</span>${checked ? `<small>${fmtYear(e.year)}</small>` : ''}`;
      b.dataset.id = e.id;
      pl.appendChild(b);
    });
    deck.forEach(e => {
      const b = document.createElement('button');
      b.className = 'chip'; b.textContent = e.label; b.dataset.id = e.id;
      dk.appendChild(b);
    });
    $('checkOrder').disabled = checked || deck.length > 0;
  }
  on($('placed'), 'click', e => {
    const b = e.target.closest('.tb-item'); if (!b || checked) return;
    const i = placed.findIndex(x => x.id === b.dataset.id);
    if (i >= 0) { deck.push(placed[i]); placed.splice(i, 1); renderOrder(); }
  });
  on($('deck'), 'click', e => {
    const b = e.target.closest('.chip'); if (!b || checked) return;
    const i = deck.findIndex(x => x.id === b.dataset.id);
    if (i >= 0) { placed.push(deck[i]); deck.splice(i, 1); renderOrder(); }
  });
  on($('checkOrder'), 'click', () => {
    checked = true;
    const right = placed.filter((e, i) => EVENTS[i].id === e.id).length;
    orderScore = right * 10;
    const msg = right === 10 ? '<span class="tb-good">Perfect order!</span>' : right >= 6 ? `<span class="tb-warn">${right} of 10 in the right spot.</span>` : `<span class="tb-bad">${right} of 10 in the right spot.</span>`;
    $('orderMsg').innerHTML = `${msg} Green items are in the right position; dates are shown. Most people underestimate how ancient farming and writing are, and how crowded the last 300 years are.`;
    $('toGuess').hidden = false;
    renderOrder(); updateScore();
  });
  on($('toGuess'), 'click', () => { setStage('guess'); startGuess(); });

  // ---------- Stage 2: guess on a log dial ----------
  function drawAxis() {
    const ax = $('gAxis'); ax.innerHTML = '';
    const muted = col('--muted');
    [10, 100, 1000, 10000].forEach(v => {
      const x = 8 + (Math.log10(v) - LOG_MIN) / (LOG_MAX - LOG_MIN) * 344;
      ax.appendChild(svgEl('line', { x1: x, y1: 0, x2: x, y2: 6, stroke: muted }));
      ax.appendChild(svgEl('text', { x, y: 18, 'text-anchor': 'middle', 'font-size': 10, fill: muted }, v.toLocaleString('en-US')));
    });
  }
  const dialYears = () => Math.pow(10, +$('gRange').value);
  function startGuess() {
    const e = EVENTS[gi];
    locked = false;
    $('gLabel').textContent = `${gi + 1} of ${EVENTS.length}: ${e.label}`;
    $('gRange').value = 2.5; $('gRange').disabled = false;
    $('gVal').textContent = 'Your guess: ' + fmtAgo(dialYears());
    $('gMsg').textContent = '';
    $('lock').hidden = false; $('gNext').hidden = true;
    drawAxis();
  }
  on($('gRange'), 'input', () => { if (!locked) $('gVal').textContent = 'Your guess: ' + fmtAgo(dialYears()); });
  on($('lock'), 'click', () => {
    if (locked) return;
    locked = true;
    const e = EVENTS[gi], g = dialYears(), a = ago(e);
    const r = Math.max(g / a, a / g);
    const pts = r <= 1.15 ? 10 : r <= 1.5 ? 7 : r <= 2 ? 4 : r <= 3 ? 2 : 0;
    guessScore += pts;
    const cls = pts >= 7 ? 'tb-good' : pts >= 2 ? 'tb-warn' : 'tb-bad';
    $('gMsg').innerHTML = `<span class="${cls}">+${pts}.</span> Actually about <b>${fmtAgo(a)}</b> (${fmtYear(e.year)}). ${e.note}`;
    $('gRange').disabled = true;
    $('lock').hidden = true; $('gNext').hidden = false;
    $('gNext').textContent = gi === EVENTS.length - 1 ? 'Next: zoom out' : 'Next';
    updateScore();
  });
  on($('gNext'), 'click', () => {
    if (gi < EVENTS.length - 1) { gi++; startGuess(); }
    else { setStage('explore'); drawLine(); }
  });

  // ---------- Stage 3: zoomable timeline ----------
  function drawLine() {
    const svg = $('line'); svg.innerHTML = '';
    const text = col('--text'), muted = col('--muted'), accent = col('--accent'), border = col('--border');
    const L = 14, R = 346, Y = 150;
    const win = Math.pow(10, zoomExp);
    const isLog = scale === 'log';
    $('zoomWrap').hidden = isLog;
    $('zoomVal').textContent = Math.round(win).toLocaleString('en-US') + ' years';
    // x: left = far past, right = now
    const xOf = a => isLog
      ? L + (1 - (Math.log10(a) - 1) / (Math.log10(15000) - 1)) * (R - L)
      : L + (1 - a / win) * (R - L);
    svg.appendChild(svgEl('line', { x1: L, y1: Y, x2: R, y2: Y, stroke: muted, 'stroke-width': 1.5 }));
    svg.appendChild(svgEl('text', { x: R, y: Y + 30, 'text-anchor': 'end', 'font-size': 10, fill: muted }, isLog ? '10 years ago' : 'now'));
    // ticks
    const ticks = isLog ? [10000, 1000, 100, 10] : niceTicks(win);
    ticks.forEach(t => {
      if (t > (isLog ? 15000 : win)) return;
      const x = xOf(t);
      svg.appendChild(svgEl('line', { x1: x, y1: Y - 4, x2: x, y2: Y + 4, stroke: muted }));
      svg.appendChild(svgEl('text', { x, y: Y + 17, 'text-anchor': 'middle', 'font-size': 9, fill: muted }, t.toLocaleString('en-US') + (t === ticks[0] ? ' yrs ago' : '')));
    });
    // events with staggered labels; labels that would collide are dropped and counted
    const rowsLastX = [-99, -99, -99, -99, -99];
    let crowded = 0;
    EVENTS.forEach(e => {
      const a = ago(e);
      if (!isLog && a > win) return;
      const x = xOf(a);
      svg.appendChild(svgEl('circle', { cx: x, cy: Y, r: 4, fill: accent, stroke: col('--bg'), 'stroke-width': 1 }));
      const w = e.label.length * 5.1;
      let row = -1;
      for (let k = 0; k < rowsLastX.length; k++) if (x - w / 2 > rowsLastX[k] + 4) { row = k; break; }
      if (row < 0) { crowded++; return; }
      const y = Y - 18 - row * 24;
      const tx = Math.max(L + w / 2, Math.min(R - w / 2, x));
      rowsLastX[row] = tx + w / 2;
      svg.appendChild(svgEl('line', { x1: x, y1: Y - 5, x2: x, y2: y + 3, stroke: border }));
      svg.appendChild(svgEl('text', { x: tx, y, 'text-anchor': 'middle', 'font-size': 10, fill: text }, e.label));
    });
    const hiddenOff = isLog ? 0 : EVENTS.filter(e => ago(e) > win).length;
    let m;
    if (isLog) m = 'On a log scale every step left is ten times further back. Now the events spread out across the whole line. The waits between turning points shrink from thousands of years, to centuries, to decades.';
    else if (win > 5000) m = `On an ordinary scale, ${crowded ? `<b>${crowded}</b> labels are too crowded to show: ` : ''}most of the turning points jam into the last sliver on the right. Farming to writing took about 6,800 years; the transistor to the internet took 36. Drag the zoom slider.`;
    else m = `Zoomed to the last ${Math.round(win).toLocaleString('en-US')} years${hiddenOff ? `, with ${hiddenOff} older event${hiddenOff > 1 ? 's' : ''} off the left edge` : ''}. ${crowded ? `Still ${crowded} too crowded to label. ` : ''}Keep zooming, then try the log scale.`;
    $('xMsg').innerHTML = m;
    maybeFinish();
  }
  function niceTicks(win) {
    const step = Math.pow(10, Math.floor(Math.log10(win)));
    const s = win / step > 5 ? step * 2 : win / step > 2 ? step : step / 2;
    const out = [];
    for (let t = Math.floor(win / s) * s; t > 0; t -= s) out.push(Math.round(t));
    return out.slice(0, 6);
  }
  function maybeFinish() {
    if (doneCalled || !touchedLog || !touchedZoom) return;
    doneCalled = true;
    const f = $('final'); f.hidden = false;
    const total = orderScore + guessScore;
    f.innerHTML = `<strong>Final score: ${total} / 200.</strong> ${total >= 160 ? 'A true historian of deep time.' : total >= 100 ? 'Good sense of the big picture.' : 'Deep time fools everyone at first.'}
      <p>About 12,000 years of farming civilisation, but half of these ten turning points happened in the last 420 years, and three in the last 150. Each new tool (writing, printing, electricity, computers) made it easier to store and share ideas, which sped up the next round of invention.</p>
      <button class="btn" data-r="again">Play again</button>`;
    on(f.querySelector('[data-r="again"]'), 'click', reset);
    if (ctx && typeof ctx.done === 'function') ctx.done();
  }
  on($('lin'), 'click', () => { scale = 'linear'; $('lin').classList.add('primary'); $('log').classList.remove('primary'); drawLine(); });
  on($('log'), 'click', () => { scale = 'log'; touchedLog = true; $('log').classList.add('primary'); $('lin').classList.remove('primary'); drawLine(); });
  on($('zoom'), 'input', () => { zoomExp = +$('zoom').value; touchedZoom = true; drawLine(); });

  function reset() {
    deck = shuffle(EVENTS); placed = []; checked = false;
    orderScore = 0; guessScore = 0; gi = 0; locked = false;
    scale = 'linear'; zoomExp = Math.log10(12500); touchedLog = false; touchedZoom = false; doneCalled = false;
    $('zoom').value = zoomExp;
    $('lin').classList.add('primary'); $('log').classList.remove('primary');
    $('final').hidden = true; $('orderMsg').textContent = ''; $('toGuess').hidden = true;
    setStage('order'); renderOrder();
  }

  reset();
  return () => {
    for (const [n, ev, fn] of listeners) n.removeEventListener(ev, fn);
    listeners.length = 0;
    root.remove();
  };
}
