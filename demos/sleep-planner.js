// Sleep planner: a toy circadian day simulator.
// A simplified two-process model of sleep and alertness (Borbely's Process S and Process C):
//  - Sleep pressure S rises while awake (time constant ~18 h) and drains during sleep (~4 h).
//  - The body clock C is a 24-hour wave whose timing (phase) is nudged by morning daylight,
//    bright evening screens, wake time and exercise timing.
//  - Caffeine (half-life set to 5 h, within the typical 3-7 h range) masks part of the sleep pressure.
//  - Sleep inertia makes the first hour after waking groggy.
// The routine is repeated for several days so the plotted day is a settled pattern.
// It is a teaching toy with round-number parameters, not a medical or personal prediction.
export const meta = { id: 'sleep-planner', title: 'Plan a day around an 8 am exam' };

const DT = 0.25;            // hours per step
const TAU_RISE = 18.2, TAU_FALL = 4.2, CAF_HALF = 5;
const EXAM = 8;             // 8:00
const SHARP = 65;           // alertness score that counts as sharp

const mod24 = h => ((h % 24) + 24) % 24;
const clock = h => { const m = Math.round(mod24(h) * 60); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

export function simulate(p) {
  // Clock phase: time of the body-temperature low point (roughly 2-3 h before natural waking).
  const light = [0, 0.5, 0.9][p.light];                       // advance from morning daylight
  const screens = 0.3 * p.screens;                            // delay from bright evening screens
  const ex = { none: 0, morning: 0.15, afternoon: 0, late: -0.2 }[p.exercise];
  const phase = 0.5 * (p.wake - 2.5) + 0.5 * 5 - light + screens - ex;
  const dlmo = phase - 7;                                    // melatonin onset, about 7 h before the low point
  const bed = p.bed;                                          // may be > 24 (after midnight)
  const asleep = t => { const c = mod24(t); const b = mod24(bed); return b < p.wake ? (c >= b && c < p.wake) : (c >= b || c < p.wake); };
  const sleepHours = mod24(p.wake - bed);
  const doses = p.caffeine.map(c => c);
  const cafAt = t => { // t in absolute hours; doses repeat every day
    let s = 0;
    for (let d = -3; d <= 0; d++) for (const c of doses) {
      const t0 = c + 24 * d + Math.floor(t / 24) * 24; const dt = t - t0;
      if (dt <= 0) continue;
      s += Math.min(1, dt / 0.75) * Math.pow(0.5, Math.max(0, dt - 0.75) / CAF_HALF);
    }
    return s;
  };
  let S = 0.3; const out = [];
  const days = 4;
  for (let i = 0; i < days * 24 / DT; i++) {
    const t = i * DT, c = mod24(t), sl = asleep(t);
    if (sl) S *= Math.exp(-DT / TAU_FALL); else S += (1 - S) * (1 - Math.exp(-DT / TAU_RISE));
    if (t >= (days - 1) * 24) {
      const C = 0.45 * Math.cos(2 * Math.PI * (c - (phase + 13)) / 24);
      const sinceWake = mod24(c - p.wake);
      const inertia = sl ? 0 : 0.35 * Math.exp(-sinceWake / 0.6);
      const caf = cafAt(t);
      const masked = Math.min(0.3, 0.14 * caf);
      const exBoost = (p.exercise === 'morning' && sinceWake > 0.5 && sinceWake < 4) || (p.exercise === 'afternoon' && c > 15.5 && c < 19) ? 0.05 : 0;
      const a = sl ? null : Math.max(0, Math.min(100, 50 + 60 * (C - S + 0.633 + masked + exBoost - inertia)));
      out.push({ c, S, a, sl, caf });
    }
  }
  const at = h => out.reduce((best, o) => Math.abs(o.c - h) < Math.abs(best.c - h) ? o : best, out[0]);
  const exam = at(EXAM);
  const cafBed = at(mod24(bed)).caf;
  const lieAwake = mod24(bed - dlmo) < 1 || mod24(bed - dlmo) > 18;   // bed before melatonin has had time to rise
  return { out, phase: mod24(phase), dlmo: mod24(dlmo), sleepHours, examAlert: exam.sl ? null : exam.a, examAsleep: exam.sl, cafBed, lieAwake };
}

export function mount(el, ctx) {
  const uid = 'sp' + Math.random().toString(36).slice(2, 8);
  const root = document.createElement('div');
  root.className = 'stack ' + uid;
  el.appendChild(root);
  let alive = true, doneCalled = false, ro = null, rafId = 0;
  const listeners = [];
  const on = (n, ev, fn) => { n.addEventListener(ev, fn); listeners.push([n, ev, fn]); };
  const css = n => getComputedStyle(el).getPropertyValue(n).trim() || '#888';

  const st = { wake: 7.5, bed: 25, light: 0, caffeine: [7, 16, 22], screens: 3, exercise: 'late' };
  const CAF_TIMES = [6, 7, 9, 11, 13, 15, 16, 18, 20, 22];

  root.innerHTML = `<style>
    .${uid} canvas{display:block;width:100%;height:auto;border-radius:var(--radius);background:var(--surface-2);touch-action:manipulation}
    .${uid} .sp-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:.4rem}
    .${uid} .sp-stat{background:var(--surface-2);border-radius:var(--radius);padding:.45rem .6rem}
    .${uid} .sp-stat b{display:block;font-size:1.05rem}
    .${uid} .chip.on{background:var(--accent);color:var(--bg);border-color:var(--accent)}
    .${uid} label{display:flex;justify-content:space-between;gap:.5rem;font-size:.9rem}
    .${uid} input[type=range]{width:100%}
    .${uid} .sp-note{font-size:.8rem;border-left:3px solid var(--warn);padding-left:.5rem}
    .${uid} .sp-check{display:flex;gap:.5rem;align-items:flex-start;font-size:.9rem}
    .${uid} .sp-check .t{flex:none;width:1.2em;text-align:center;font-weight:700}
    .${uid} .ok{color:var(--good)} .${uid} .no{color:var(--bad)}
    .${uid} .sp-win{border:2px solid var(--good);border-radius:var(--radius);padding:.6rem}
  </style>
  <p class="sp-note muted" style="margin:0"><b>Simplified model, not medical advice.</b> Real bodies vary a lot: genes, age, health and medicines all matter. Use it to see the shape of the ideas, not to predict your own night.</p>
  <p style="margin:0"><b>Challenge:</b> you have an exam at 8:00. Build a routine that keeps alertness at 8:00 at ${SHARP}+ <i>without</i> wrecking sleep: at least 7 hours in bed, little caffeine left at bedtime, and not going to bed before your melatonin has risen.</p>
  <canvas data-r="cv" aria-label="Alertness and sleep pressure over 24 hours"></canvas>
  <div class="sp-grid" data-r="stats"></div>
  <div class="card stack">
    <label><span>Wake up</span><b class="mono" data-r="wv"></b></label>
    <input class="slider" type="range" min="5" max="10" step="0.25" data-r="wake">
    <label><span>Go to bed</span><b class="mono" data-r="bv"></b></label>
    <input class="slider" type="range" min="21" max="26.5" step="0.25" data-r="bed">
    <span class="muted" style="font-size:.85rem">Morning daylight outdoors (first 2 hours after waking)</span>
    <div class="row" data-r="light"></div>
    <span class="muted" style="font-size:.85rem">Coffee or strong chai (tap to add or remove a cup)</span>
    <div class="row" data-r="caf"></div>
    <label><span>Bright screens in the last hours before bed</span><b class="mono" data-r="sv"></b></label>
    <input class="slider" type="range" min="0" max="3" step="0.5" data-r="screens">
    <span class="muted" style="font-size:.85rem">Exercise</span>
    <div class="row" data-r="ex"></div>
  </div>
  <div class="stack" data-r="checks"></div>`;
  const $ = s => root.querySelector(`[data-r="${s}"]`);
  $('wake').value = st.wake; $('bed').value = st.bed; $('screens').value = st.screens;

  function chips() {
    $('light').innerHTML = ['None', '15 minutes', '30+ minutes'].map((t, i) => `<button class="chip${st.light === i ? ' on' : ''}" data-light="${i}">${t}</button>`).join('');
    $('caf').innerHTML = CAF_TIMES.map(h => `<button class="chip${st.caffeine.includes(h) ? ' on' : ''}" data-caf="${h}">${clock(h)}</button>`).join('');
    $('ex').innerHTML = [['none', 'None'], ['morning', 'Morning'], ['afternoon', 'Afternoon'], ['late', 'Late evening']].map(([k, t]) => `<button class="chip${st.exercise === k ? ' on' : ''}" data-ex="${k}">${t}</button>`).join('');
  }

  function draw(r) {
    const cv = $('cv');
    const w = Math.max(280, Math.min(680, root.clientWidth || 360)), h = Math.round(w * 0.55), dpr = window.devicePixelRatio || 1;
    cv.width = w * dpr; cv.height = h * dpr; cv.style.aspectRatio = `${w} / ${h}`;
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const accent = css('--accent'), muted = css('--muted'), warn = css('--warn'), good = css('--good'), bad = css('--bad'), text = css('--text'), border = css('--border');
    const L = 30, R = 10, T = 14, B = 26, start = 4;            // x axis from 04:00 to 04:00
    const X = c => L + mod24(c - start) / 24 * (w - L - R), Y = v => h - B - v / 100 * (h - T - B);
    g.clearRect(0, 0, w, h);
    // sleep shading
    g.fillStyle = accent; g.globalAlpha = 0.12;
    for (const o of r.out) if (o.sl) g.fillRect(X(o.c), T, (w - L - R) / 96 + 1, h - T - B);
    g.globalAlpha = 1;
    // sharp threshold
    g.strokeStyle = good; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(L, Y(SHARP)); g.lineTo(w - R, Y(SHARP)); g.stroke(); g.setLineDash([]);
    // axes and hour labels
    g.strokeStyle = border; g.beginPath(); g.moveTo(L, h - B); g.lineTo(w - R, h - B); g.stroke();
    g.fillStyle = muted; g.font = '10px system-ui, sans-serif'; g.textAlign = 'center';
    for (let k = 0; k <= 24; k += 4) { g.textAlign = k === 24 ? 'right' : (k === 0 ? 'left' : 'center'); g.fillText(clock(start + k), L + k / 24 * (w - L - R), h - 9); }
    g.textAlign = 'right'; g.fillText('100', L - 4, Y(100) + 3); g.fillText('0', L - 4, Y(0) + 3);
    // sleep pressure (scaled)
    const sorted = r.out.slice().sort((a, b) => mod24(a.c - start) - mod24(b.c - start));
    g.strokeStyle = warn; g.lineWidth = 1.5; g.beginPath();
    sorted.forEach((o, i) => { const x = X(o.c), y = Y(o.S * 100); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
    // alertness
    g.strokeStyle = accent; g.lineWidth = 2.5; g.beginPath(); let pen = false;
    for (const o of sorted) { if (o.a === null) { pen = false; continue; } const x = X(o.c), y = Y(o.a); pen ? g.lineTo(x, y) : g.moveTo(x, y); pen = true; }
    g.stroke(); g.lineWidth = 1;
    // melatonin onset
    g.strokeStyle = muted; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(X(r.dlmo), T); g.lineTo(X(r.dlmo), h - B); g.stroke(); g.setLineDash([]);
    g.fillStyle = muted; g.textAlign = 'left'; g.fillText('melatonin rises', Math.min(X(r.dlmo) + 3, w - 80), T + 10);
    // exam marker
    const ex = X(EXAM); const ok = r.examAlert !== null && r.examAlert >= SHARP;
    g.fillStyle = ok ? good : bad; g.beginPath(); g.arc(ex, Y(r.examAlert ?? 4), 5, 0, Math.PI * 2); g.fill();
    g.textAlign = 'center'; g.fillText('exam', ex, Y(r.examAlert ?? 4) - 9);
    // legend
    g.textAlign = 'left'; g.font = '10px system-ui, sans-serif';
    g.fillStyle = accent; g.fillRect(L + 6, T + 2, 10, 3); g.fillStyle = text; g.fillText('alertness', L + 20, T + 6);
    g.fillStyle = warn; g.fillRect(L + 80, T + 2, 10, 3); g.fillStyle = text; g.fillText('sleep pressure', L + 94, T + 6);
  }

  function update() {
    if (!alive) return;
    $('wv').textContent = clock(st.wake); $('bv').textContent = clock(st.bed);
    $('sv').textContent = st.screens ? `${st.screens} h` : 'none';
    const r = simulate(st);
    draw(r);
    const examTxt = r.examAsleep ? 'asleep!' : Math.round(r.examAlert);
    $('stats').innerHTML = `
      <div class="sp-stat"><span class="muted">Alertness at 8:00</span><b class="mono ${r.examAlert >= SHARP ? 'ok' : 'no'}">${examTxt}</b></div>
      <div class="sp-stat"><span class="muted">Time in bed</span><b class="mono">${r.sleepHours.toFixed(2).replace(/\.?0+$/, '')} h</b></div>
      <div class="sp-stat"><span class="muted">Melatonin onset</span><b class="mono">${clock(r.dlmo)}</b></div>
      <div class="sp-stat"><span class="muted">Caffeine left at bedtime</span><b class="mono">${r.cafBed.toFixed(1)} cups</b></div>`;
    const checks = [
      [!r.examAsleep && r.examAlert >= SHARP, r.examAsleep ? 'You are still asleep at 8:00. Wake up earlier!' : `Sharp at the exam (${SHARP}+)`, 'Morning daylight shifts your clock earlier; a cup an hour or so before the exam helps; enough sleep lowers sleep pressure.'],
      [r.sleepHours >= 7, 'At least 7 hours in bed', 'Short nights pile up sleep pressure, and the brain needs sleep to consolidate what you studied.'],
      [r.cafBed <= 0.5, 'Little caffeine left at bedtime (half a cup or less)', 'With a half-life of several hours, an evening cup is still active at midnight and can make sleep lighter.'],
      [!r.lieAwake, 'Not in bed before your melatonin has risen', 'If your clock runs late, going to bed early just means lying awake. Shift the clock first: morning light, dimmer evenings.']
    ];
    const pass = checks.every(c => c[0]);
    $('checks').innerHTML = checks.map(([ok, t, why]) => `<div class="sp-check"><span class="t ${ok ? 'ok' : 'no'}">${ok ? '&#10003;' : '&#10007;'}</span><span>${t}${ok ? '' : `<br><span class="muted" style="font-size:.8rem">${why}</span>`}</span></div>`).join('') +
      (pass ? `<div class="sp-win"><b>Challenge complete.</b> Notice what did the work: a consistent wake time, daylight soon after waking, caffeine kept to the morning, screens dimmed before bed and a bedtime that fits your clock. In this toy, morning light and evening screens move your melatonin onset; in real studies the size of those shifts varies a lot from person to person.</div>` : '');
    if (pass && !doneCalled) { doneCalled = true; ctx?.done?.(); }
  }

  on(root, 'input', e => {
    const k = e.target.dataset?.r;
    if (k === 'wake' || k === 'bed' || k === 'screens') { st[k] = +e.target.value; update(); }
  });
  on(root, 'click', e => {
    const b = e.target.closest('button'); if (!b || !root.contains(b)) return;
    if (b.dataset.light) st.light = +b.dataset.light;
    else if (b.dataset.caf) { const h = +b.dataset.caf; st.caffeine = st.caffeine.includes(h) ? st.caffeine.filter(x => x !== h) : [...st.caffeine, h]; }
    else if (b.dataset.ex) st.exercise = b.dataset.ex;
    else return;
    chips(); update();
  });
  chips(); update();
  if (typeof ResizeObserver !== 'undefined') {
    let lastW = root.clientWidth;
    ro = new ResizeObserver(() => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => { if (!alive) return; const w = root.clientWidth; if (Math.abs(w - lastW) > 20) { lastW = w; update(); } });
    });
    ro.observe(root);
  }
  return () => {
    alive = false;
    cancelAnimationFrame(rafId);
    if (ro) ro.disconnect();
    for (const [n, ev, fn] of listeners) n.removeEventListener(ev, fn);
    root.remove();
  };
}
