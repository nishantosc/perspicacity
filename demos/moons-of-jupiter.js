// Moons of Jupiter: relive Galileo's January 1610 observations. Step night by night,
// sketch the four "stars" beside Jupiter, decide what they are, then predict where a moon
// will be tomorrow. A view from above explains why circles look like back-and-forth lines.
export const meta = { id: 'moons-of-jupiter', title: "Galileo's nights: the moons of Jupiter" };

// Real orbital periods (days) and distances (in Jupiter radii). Phases chosen so night 1
// shows three dots in a line, like Galileo's first sketch on 7 January 1610.
const MOONS = [
  { n: 'I', name: 'Io', P: 1.769, R: 5.9, ph: 0.70 },
  { n: 'II', name: 'Europa', P: 3.551, R: 9.4, ph: 0.62 },
  { n: 'III', name: 'Ganymede', P: 7.155, R: 15.0, ph: 0.97 },
  { n: 'IV', name: 'Callisto', P: 16.69, R: 26.4, ph: 0.53 },
];
const W = 360, CX = 180, SCALE = 6.0, JR = 7; // pixels per Jupiter radius, Jupiter drawn radius
// Prediction rounds: which moon to predict. Later rounds unlock the view from above.
const ROUNDS = [3, 2, 1, 2, 0];
const START_NIGHT = 1;

const ang = (m, t) => 2 * Math.PI * (t / m.P + m.ph);
const sideX = (m, t) => m.R * Math.cos(ang(m, t));           // projected offset, Jupiter radii
const depth = (m, t) => m.R * Math.sin(ang(m, t));           // >0 means far side (behind Jupiter)
const hidden = (m, t) => Math.abs(sideX(m, t)) < 1 && depth(m, t) > 0;

export function mount(el, ctx) {
  const uid = 'mj' + Math.random().toString(36).slice(2, 8);
  const root = document.createElement('div');
  root.className = 'stack ' + uid;
  const listeners = [];
  const on = (node, ev, fn) => { node.addEventListener(ev, fn); listeners.push([node, ev, fn]); };
  const cs = getComputedStyle(el);
  const col = name => (cs.getPropertyValue(name) || '').trim() || '#888';

  let night = START_NIGHT;
  let phase = 'observe';        // observe -> ask -> predict -> end
  let identified = false;
  let round = 0, score = 0, guess = null, revealed = false, topOpen = false, doneCalled = false;
  const log = [];               // nights observed (for the notebook)

  root.innerHTML = `
  <style>
    .${uid} svg{display:block;width:100%;max-width:560px;margin:0 auto;height:auto;touch-action:manipulation;user-select:none}
    .${uid} .mj-sky{background:var(--surface-2);border:1px solid var(--border);border-radius:var(--radius);padding:.3rem}
    .${uid} .mj-msg{min-height:3em;margin:0}
    .${uid} .mj-opts{display:flex;flex-direction:column;gap:.4rem}
    .${uid} .mj-opts .btn{text-align:left;white-space:normal}
    .${uid} .mj-good{color:var(--good)} .${uid} .mj-bad{color:var(--bad)} .${uid} .mj-warn{color:var(--warn)}
    .${uid} .mj-head{display:flex;justify-content:space-between;align-items:baseline;gap:.5rem;flex-wrap:wrap}
    .${uid} .mj-note{font-size:.8rem}
    .${uid} [hidden]{display:none !important}
  </style>
  <div class="mj-head"><strong data-r="title">Night 1</strong><span class="chip mono" data-r="score" hidden></span></div>
  <div class="mj-sky"><svg data-r="sky" viewBox="0 0 ${W} 120" role="img" aria-label="Jupiter and nearby points of light through a small telescope"></svg></div>
  <p class="mj-msg" data-r="msg"></p>
  <div class="row" data-r="controls">
    <button class="btn primary" data-r="next">Next night</button>
    <button class="btn" data-r="toggleTop" hidden>Show view from above</button>
  </div>
  <div class="mj-opts" data-r="ask" hidden></div>
  <div class="card" data-r="topWrap" hidden>
    <div class="muted mj-note">View from far above Jupiter's north pole. Earth is far away at the bottom, so we only see each moon's left-right position. Moons on the far side can hide behind Jupiter.</div>
    <svg data-r="top" viewBox="0 0 ${W} ${W}" role="img" aria-label="Orbits of the four moons seen from above"></svg>
  </div>
  <div class="stack">
    <div class="muted mj-note">Your notebook, like Galileo's: one sketch per night (newest at the bottom).</div>
    <svg data-r="book" viewBox="0 0 ${W} 40" role="img" aria-label="Notebook of nightly sketches"></svg>
  </div>
  <div class="card" data-r="end" hidden></div>`;
  el.appendChild(root);
  const $ = r => root.querySelector(`[data-r="${r}"]`);
  const sky = $('sky'), book = $('book'), top = $('top'), msg = $('msg'), ask = $('ask');
  const nextBtn = $('next'), topBtn = $('toggleTop');

  const svgEl = (tag, attrs, text) => {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  };
  const px = x => CX + x * SCALE;

  function drawSky() {
    sky.innerHTML = '';
    const text = col('--text'), muted = col('--muted'), accent = col('--accent'), good = col('--good'), bad = col('--bad');
    const Y = 62;
    sky.appendChild(svgEl('line', { x1: 8, y1: Y, x2: W - 8, y2: Y, stroke: muted, 'stroke-opacity': 0.25, 'stroke-dasharray': '2 4' }));
    sky.appendChild(svgEl('circle', { cx: CX, cy: Y, r: JR, fill: col('--warn'), stroke: text, 'stroke-width': 0.6 }));
    const target = phase === 'predict' ? ROUNDS[round] : -1;
    MOONS.forEach((m, i) => {
      if (hidden(m, night)) return;
      const x = px(sideX(m, night));
      const isT = i === target;
      sky.appendChild(svgEl('circle', { cx: x, cy: Y, r: isT ? 3.6 : 2.6, fill: isT ? accent : text }));
      if (identified) sky.appendChild(svgEl('text', { x, y: Y - 9, 'text-anchor': 'middle', 'font-size': 8, fill: isT ? accent : muted }, m.n));
    });
    if (phase === 'predict') {
      sky.appendChild(svgEl('text', { x: CX, y: 108, 'text-anchor': 'middle', 'font-size': 9, fill: muted }, guess == null ? 'Tap the line where it will be tomorrow night' : ''));
      if (guess != null) {
        sky.appendChild(svgEl('line', { x1: px(guess), y1: Y - 22, x2: px(guess), y2: Y + 22, stroke: accent, 'stroke-width': 1.5, 'stroke-dasharray': '3 2' }));
        sky.appendChild(svgEl('text', { x: px(guess), y: Y + 34, 'text-anchor': 'middle', 'font-size': 8, fill: accent }, 'your guess'));
      }
      if (revealed) {
        const m = MOONS[target];
        const ax = sideX(m, night + 1);
        const hid = hidden(m, night + 1);
        sky.appendChild(svgEl('circle', { cx: px(ax), cy: Y, r: 5, fill: 'none', stroke: good, 'stroke-width': 1.5 }));
        sky.appendChild(svgEl('text', { x: px(ax), y: Y + 46, 'text-anchor': 'middle', 'font-size': 8, fill: good }, hid ? 'tomorrow: hidden behind Jupiter' : 'tomorrow'));
      }
    }
  }

  function drawBook() {
    const rows = log.slice(-8);
    const h = Math.max(40, rows.length * 16 + 8);
    book.setAttribute('viewBox', `0 0 ${W} ${h}`);
    book.innerHTML = '';
    const text = col('--text'), muted = col('--muted');
    rows.forEach((t, k) => {
      const y = 12 + k * 16;
      book.appendChild(svgEl('text', { x: 4, y: y + 3, 'font-size': 8, fill: muted }, 'N' + t));
      book.appendChild(svgEl('circle', { cx: CX, cy: y, r: 4, fill: 'none', stroke: text, 'stroke-width': 0.8 }));
      MOONS.forEach(m => {
        if (hidden(m, t)) return;
        const x = CX + sideX(m, t) * SCALE;
        // Galileo drew the moons as little stars; a small cross keeps the sketch feel.
        book.appendChild(svgEl('path', { d: `M${x - 2.2} ${y}h4.4M${x} ${y - 2.2}v4.4`, stroke: text, 'stroke-width': 1 }));
      });
    });
  }

  function drawTop() {
    if (!topOpen) return;
    top.innerHTML = '';
    const text = col('--text'), muted = col('--muted'), accent = col('--accent'), good = col('--good');
    const C = W / 2, k = 6.4; // pixels per Jupiter radius in this view
    const target = phase === 'predict' ? ROUNDS[round] : -1;
    top.appendChild(svgEl('text', { x: C, y: W - 6, 'text-anchor': 'middle', 'font-size': 10, fill: muted }, 'towards Earth (our view)'));
    top.appendChild(svgEl('path', { d: `M${C} ${W - 18}v-12M${C - 4} ${W - 26}l4 -4l4 4`, stroke: muted, fill: 'none' }));
    top.appendChild(svgEl('circle', { cx: C, cy: C, r: JR, fill: col('--warn') }));
    MOONS.forEach((m, i) => {
      const r = m.R * k;
      top.appendChild(svgEl('circle', { cx: C, cy: C, r, fill: 'none', stroke: muted, 'stroke-opacity': 0.35 }));
      const a = ang(m, night);
      const x = C + r * Math.cos(a), y = C - r * Math.sin(a); // far side (depth>0) drawn upward, away from Earth
      const isT = i === target;
      top.appendChild(svgEl('circle', { cx: x, cy: y, r: isT ? 5 : 4, fill: isT ? accent : text }));
      top.appendChild(svgEl('text', { x: x + 7, y: y - 5, 'font-size': 9, fill: isT ? accent : muted }, m.n + ' ' + m.name));
      if (isT && revealed) {
        // the arc it travels in one night
        const a2 = ang(m, night + 1);
        const steps = 24, pts = [];
        for (let s = 0; s <= steps; s++) { const aa = a + (a2 - a) * s / steps; pts.push(`${C + r * Math.cos(aa)},${C - r * Math.sin(aa)}`); }
        top.appendChild(svgEl('polyline', { points: pts.join(' '), fill: 'none', stroke: good, 'stroke-width': 2 }));
        top.appendChild(svgEl('circle', { cx: C + r * Math.cos(a2), cy: C - r * Math.sin(a2), r: 4, fill: 'none', stroke: good, 'stroke-width': 1.5 }));
      }
    });
    top.appendChild(svgEl('text', { x: 8, y: 14, 'font-size': 9, fill: muted }, 'All four orbit anticlockwise in this view.'));
    top.appendChild(svgEl('text', { x: 8, y: 26, 'font-size': 9, fill: muted }, 'Periods: I 1.8 d, II 3.6 d, III 7.2 d, IV 16.7 d'));
  }

  function setMsg(html, cls) { msg.innerHTML = html; msg.className = 'mj-msg' + (cls ? ' ' + cls : ''); }

  function render() {
    $('title').textContent = phase === 'predict' ? `Night ${night}: prediction ${round + 1} of ${ROUNDS.length}` : phase === 'end' ? 'Your verdict' : `Night ${night}`;
    const sc = $('score');
    sc.hidden = phase !== 'predict' && phase !== 'end';
    sc.textContent = `Score ${score}`;
    drawSky(); drawBook(); drawTop();
  }

  function observeText() {
    const visible = MOONS.filter(m => !hidden(m, night)).length;
    if (night === 1) return `7 January 1610, through a 20-power telescope. Galileo sees <b>${visible}</b> little "stars" in a straight line beside Jupiter. He assumes they are background stars. Tap <b>Next night</b>.`;
    if (night === 2) return 'The next night the dots have shifted, and not the way they should if Jupiter were simply drifting past fixed stars. Keep watching.';
    if (night === 3) return `Now ${visible} visible. They always sit on one line through Jupiter, but they swap sides and sometimes vanish. Look at your notebook below.`;
    return 'Compare the sketches. The dots travel with Jupiter, swing from side to side, and never wander far.';
  }

  function showAsk() {
    phase = 'ask';
    nextBtn.hidden = true;
    setMsg('Four nights of sketches. What are these points of light?');
    ask.hidden = false;
    ask.innerHTML = '';
    const opts = [
      { t: 'Background stars that Jupiter is passing in front of', ok: false, f: 'If so, the stars would keep their spacing and Jupiter would slide past them in one direction. Instead the dots stay with Jupiter and swap sides.' },
      { t: 'Reflections or glare from the telescope lens', ok: false, f: 'Then they would appear around every bright star, and always in the same spots. Galileo checked other stars; only Jupiter had companions, and they moved.' },
      { t: 'Moons circling Jupiter, seen edge-on from far away', ok: true, f: 'Exactly what Galileo concluded by 11 January 1610. A circle seen edge-on looks like a line, so each moon seems to slide back and forth.' },
    ];
    opts.forEach(o => {
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = o.t;
      on(b, 'click', () => {
        if (o.ok) {
          identified = true;
          ask.hidden = true;
          startPredict(`<span class="mj-good">${o.f}</span> Galileo numbered them I to IV from the inside out. Now test the idea. `);
        } else {
          b.disabled = true;
          setMsg(`<span class="mj-bad">Not quite.</span> ${o.f}`);
        }
      });
      ask.appendChild(b);
    });
  }

  function startPredict(prefix = '') {
    phase = 'predict';
    guess = null; revealed = false;
    nextBtn.hidden = false;
    nextBtn.textContent = 'Check my prediction';
    nextBtn.disabled = true;
    const m = MOONS[ROUNDS[round]];
    if (round === 2 && !topOpen) {
      topBtn.hidden = false;
      setMsg(`Moon ${m.n} (${m.name}) is highlighted. Inner moons move fast, so this is harder. <b>Unlocked: the view from above</b>. Open it, see where the moon is on its circle, and imagine one night's travel.`);
    } else if (round === 0) {
      setMsg(`${prefix}Moon ${m.n} (${m.name}), the outermost, is highlighted. Tap the line where you think it will be <b>tomorrow night</b>. Hint: compare its position over the last nights in your notebook.`);
    } else {
      setMsg(`Moon ${m.n} (${m.name}) is highlighted. Where will it be tomorrow night? Tap the line.`);
    }
    render();
  }

  function check() {
    const m = MOONS[ROUNDS[round]];
    const actual = hidden(m, night + 1) ? 0 : sideX(m, night + 1);
    const err = Math.abs(guess - actual);
    const pts = Math.max(0, Math.round(20 * Math.min(1, (10 - err) / 8.5)));
    score += pts;
    revealed = true;
    const verdict = pts >= 16 ? '<span class="mj-good">Spot on.</span>' : pts >= 8 ? '<span class="mj-warn">Close.</span>' : '<span class="mj-bad">Off this time.</span>';
    const why = round < 2
      ? 'Outer moons crawl a little each night along their wide circles, so their recent motion is a good guide, unless they are near the edge and about to turn back.'
      : 'From above, each moon simply moves round its circle by the same angle each night. Seen edge-on, that becomes a slide left or right, slowing near the ends and speeding past Jupiter.';
    setMsg(`${verdict} +${pts} points. ${why}`);
    nextBtn.disabled = false;
    nextBtn.textContent = round === ROUNDS.length - 1 ? 'Finish' : 'Next night';
    render();
  }

  function finish() {
    phase = 'end';
    nextBtn.hidden = true;
    topBtn.hidden = true;
    setMsg('');
    const endBox = $('end');
    endBox.hidden = false;
    const grade = score >= 80 ? 'Galileo would hire you.' : score >= 50 ? 'A solid astronomer.' : 'Even Galileo needed many nights.';
    endBox.innerHTML = `<strong>Final score: ${score} / ${ROUNDS.length * 20}.</strong> ${grade}
      <p>You did what Galileo did in January 1610: you used a run of observations to build a model (moons on circles, seen edge-on) and then tested it by predicting the future.</p>
      <p><b>Why it mattered.</b> For nearly two thousand years, the standard picture from Aristotle and Ptolemy said every heavenly body turns around the Earth. Here were four bodies plainly circling something else. It also answered a favourite objection to Copernicus: "if the Earth moved, it would leave its Moon behind." Jupiter moves, and keeps four.</p>
      <p class="muted">This did not prove the Earth goes round the Sun; that case was built over decades, with the phases of Venus, Kepler's ellipses and Newton's gravity. But after Sidereus Nuncius, the Earth no longer looked like the one fixed centre of everything.</p>
      <button class="btn" data-r="again">Play again</button>`;
    on(endBox.querySelector('[data-r="again"]'), 'click', reset);
    render();
    if (!doneCalled) { doneCalled = true; ctx && typeof ctx.done === 'function' && ctx.done(); }
  }

  function reset() {
    night = START_NIGHT; phase = 'observe'; identified = false; round = 0; score = 0; guess = null; revealed = false;
    topOpen = false;
    log.length = 0; log.push(night);
    $('end').hidden = true; ask.hidden = true; $('topWrap').hidden = true;
    topBtn.hidden = true; topBtn.textContent = 'Show view from above';
    nextBtn.hidden = false; nextBtn.disabled = false; nextBtn.textContent = 'Next night';
    setMsg(observeText());
    render();
  }

  on(nextBtn, 'click', () => {
    if (phase === 'observe') {
      night++; log.push(night);
      if (night >= START_NIGHT + 3) { render(); showAsk(); }
      else { setMsg(observeText()); render(); }
    } else if (phase === 'predict') {
      if (!revealed) { if (guess != null) check(); return; }
      night++; log.push(night);
      if (round === ROUNDS.length - 1) { finish(); return; }
      round++;
      startPredict();
    }
  });

  on(topBtn, 'click', () => {
    topOpen = !topOpen;
    $('topWrap').hidden = !topOpen;
    topBtn.textContent = topOpen ? 'Hide view from above' : 'Show view from above';
    render();
  });

  on(sky, 'pointerdown', e => {
    if (phase !== 'predict' || revealed) return;
    const r = sky.getBoundingClientRect();
    if (!r.width) return;
    const x = (e.clientX - r.left) / r.width * W;
    let g = (x - CX) / SCALE;
    if (Math.abs(g) < 1.2) g = 0; // tapping Jupiter means "hidden behind / in front of Jupiter"
    guess = Math.max(-28, Math.min(28, g));
    nextBtn.disabled = false;
    render();
  });

  reset();

  return () => {
    for (const [n, ev, fn] of listeners) n.removeEventListener(ev, fn);
    listeners.length = 0;
    root.remove();
  };
}
