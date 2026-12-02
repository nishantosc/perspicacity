// Correlation lab: is it cause, or is something else pulling the strings?
// Four scatter plots of made-up but realistic data. The learner guesses "cause" or
// "hidden third factor", then reveals the confounder, which colours the points by group
// and draws trend lines inside each group. Then: why randomisation beats letting people
// choose (a small simulated study), dose-response using Doll and Hill's own tentative
// 1950 figures, and the pieces of evidence that made their case convincing.
export const meta = { id: 'correlation-lab', title: 'Correlation lab: cause or confounder?' };

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function gauss(r) { let u = 0, v = 0; while (!u) u = r(); v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function fit(pts) {
  const n = pts.length; if (n < 2) return null;
  let sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0;
  for (const p of pts) { sx += p.x; sy += p.y; sxx += p.x * p.x; sxy += p.x * p.y; syy += p.y * p.y; }
  const vx = sxx - sx * sx / n, vy = syy - sy * sy / n, cxy = sxy - sx * sy / n;
  const m = vx ? cxy / vx : 0;
  return { m, b: (sy - m * sx) / n, r: vx && vy ? cxy / Math.sqrt(vx * vy) : 0 };
}

function makeScenarios() {
  const r = rng(1950);
  const out = [];
  // 1. Ice cream and drownings, both driven by season.
  {
    const seasons = [{ g: 'Winter', ice: 30, drown: 2 }, { g: 'Monsoon', ice: 55, drown: 4 }, { g: 'Summer', ice: 95, drown: 9 }];
    const pts = [];
    for (let i = 0; i < 36; i++) { const s = seasons[i % 3]; pts.push({ x: Math.max(5, s.ice + gauss(r) * 9), y: Math.max(0, s.drown + gauss(r) * 1.6), g: s.g }); }
    out.push({ title: 'Ice cream and drownings', xl: 'Ice cream sold (thousand cups a month)', yl: 'Drownings a month', pts, groups: seasons.map(s => s.g), answer: 'third',
      hidden: 'Season', explain: 'Hot months bring both ice cream and swimming. Inside each season, selling more ice cream does not go with more drownings: the lines go flat. Summer is the **confounder**.' });
  }
  // 2. Shoe size and reading score in children, both driven by age.
  {
    const ages = [{ g: 'Age 6', shoe: 11, read: 30 }, { g: 'Age 9', shoe: 1.5, read: 55 }, { g: 'Age 12', shoe: 5, read: 78 }];
    const pts = [];
    for (let i = 0; i < 45; i++) { const a = ages[i % 3]; const shoe = a.g === 'Age 6' ? 11 + gauss(r) * 0.9 : (a.g === 'Age 9' ? 13.5 + gauss(r) * 0.9 : 17 + gauss(r) * 0.9); pts.push({ x: shoe, y: a.read + gauss(r) * 8, g: a.g }); }
    out.push({ title: 'Shoe size and reading', xl: 'Shoe size (a made-up continuous scale)', yl: 'Reading test score', pts, groups: ages.map(a => a.g), answer: 'third',
      hidden: 'Age', explain: 'Older children have bigger feet and read better. Among children of the same age, foot size tells you nothing about reading. Age drives both.' });
  }
  // 3. Exercise and resting heart rate: genuinely causal (trials back it up).
  {
    const pts = [];
    for (let i = 0; i < 44; i++) { const g = i % 2 ? 'Men' : 'Women'; const x = r() * 8; pts.push({ x, y: 76 + (g === 'Women' ? 3 : 0) - 1.6 * x + gauss(r) * 4, g }); }
    out.push({ title: 'Exercise and resting heart rate', xl: 'Hours of cardio a week', yl: 'Resting heart rate (bpm)', pts, groups: ['Women', 'Men'], answer: 'cause',
      hidden: 'Sex (checked: not a confounder here)', explain: 'Split by group, the downward slope stays. And randomised training trials show that aerobic training lowers resting heart rate, because the heart pumps more per beat. This one is causal.' });
  }
  // 4. Coffee and lung cancer: driven by smoking (a real historical trap).
  {
    const pts = [];
    for (let i = 0; i < 48; i++) { const smoker = r() < 0.45; const cups = Math.max(0, (smoker ? 4 : 1.8) + gauss(r) * 1.2); pts.push({ x: cups, y: Math.max(0, (smoker ? 14 : 1.5) + gauss(r) * 3), g: smoker ? 'Smokers' : 'Non-smokers' }); }
    out.push({ title: 'Coffee and lung cancer', xl: 'Cups of coffee a day', yl: 'Lung cancer per 1,000 people', pts, groups: ['Non-smokers', 'Smokers'], answer: 'third',
      hidden: 'Smoking', explain: 'In the mid-twentieth century, smokers drank more coffee. Within smokers, and within non-smokers, coffee makes no difference. Early studies that forgot to separate smokers could be fooled.' });
  }
  return out;
}

export function mount(el, ctx) {
  const uid = 'cl' + Math.random().toString(36).slice(2, 8);
  const root = document.createElement('div');
  root.className = 'stack ' + uid;
  el.appendChild(root);
  const listeners = [];
  const on = (n, ev, fn) => { n.addEventListener(ev, fn); listeners.push([n, ev, fn]); };
  const css = n => getComputedStyle(el).getPropertyValue(n).trim() || '#888';
  const fmt = s => s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  let alive = true, doneCalled = false, ro = null, rafId = 0;

  const scen = makeScenarios();
  const state = { step: 0, si: 0, guessed: scen.map(() => null), revealed: scen.map(() => false), score: 0, design: null, sim: null, dose: 2, flipped: new Set() };

  root.innerHTML = `<style>
    .${uid} canvas{display:block;width:100%;height:auto;touch-action:manipulation;border-radius:var(--radius);background:var(--surface-2)}
    .${uid} .cl-tabs{display:flex;gap:.35rem;flex-wrap:wrap}
    .${uid} .cl-tabs .chip.on{background:var(--accent);color:var(--bg);border-color:var(--accent)}
    .${uid} .cl-fb{border-left:3px solid var(--accent);padding:.4rem .6rem;background:var(--surface-2);border-radius:var(--radius)}
    .${uid} .cl-good{color:var(--good);font-weight:600} .${uid} .cl-bad{color:var(--bad);font-weight:600}
    .${uid} .cl-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.5rem}
    .${uid} .cl-card{background:var(--surface-2);border:1px solid var(--border);border-radius:var(--radius);padding:.6rem;text-align:left;color:var(--text);font:inherit;cursor:pointer;min-height:4.5rem}
    .${uid} .cl-card.on{border-color:var(--good)}
    .${uid} .cl-bar{height:1.4rem;background:var(--accent);border-radius:6px;transition:width .4s}
    .${uid} .cl-bar.alt{background:var(--warn)}
    .${uid} .cl-note{font-size:.8rem}
    .${uid} button.on{outline:2px solid var(--accent)}
  </style>
  <div class="cl-tabs" data-r="tabs"></div>
  <div data-r="body" class="stack"></div>`;
  const $ = s => root.querySelector(`[data-r="${s}"]`);
  const steps = ['1. Cause or confounder?', '2. Design a study', '3. Dose and response', '4. How Doll and Hill did it'];

  function tabs() {
    $('tabs').innerHTML = steps.map((t, i) => `<button class="chip${i === state.step ? ' on' : ''}" data-step="${i}">${t}</button>`).join('');
  }
  on(root, 'click', e => {
    const b = e.target.closest('button'); if (!b || !root.contains(b)) return;
    if (b.dataset.step) { state.step = +b.dataset.step; render(); }
    else if (b.dataset.scen) { state.si = +b.dataset.scen; render(); }
    else if (b.dataset.guess) { if (state.guessed[state.si] === null) { state.guessed[state.si] = b.dataset.guess; if (b.dataset.guess === scen[state.si].answer) state.score++; } render(); }
    else if (b.dataset.reveal) { state.revealed[state.si] = !state.revealed[state.si]; render(); }
    else if (b.dataset.next) { if (state.si < scen.length - 1) state.si++; else state.step = 1; render(); }
    else if (b.dataset.design) { state.design = b.dataset.design; render(); }
    else if (b.dataset.sim) { state.sim = b.dataset.sim; render(); }
    else if (b.dataset.flip) { state.flipped.add(b.dataset.flip); render(); }
    else if (b.dataset.goto) { state.step = +b.dataset.goto; render(); }
  });

  // ---------- Step 1: scatter plots ----------
  function drawScatter(cv, sc, show) {
    const w = Math.max(280, Math.min(640, (root.clientWidth || 360)));
    const h = Math.round(w * 0.68), dpr = window.devicePixelRatio || 1;
    cv.width = w * dpr; cv.height = h * dpr; cv.style.aspectRatio = `${w} / ${h}`;
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const text = css('--text'), muted = css('--muted'), accent = css('--accent');
    const cols = [css('--accent'), css('--warn'), css('--good')];
    const L = 46, R = 12, T = 12, B = 40;
    const xs = sc.pts.map(p => p.x), ys = sc.pts.map(p => p.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(0, Math.min(...ys)), y1 = Math.max(...ys) * 1.08;
    const X = x => L + (x - x0) / (x1 - x0 || 1) * (w - L - R), Y = y => h - B - (y - y0) / (y1 - y0 || 1) * (h - T - B);
    g.clearRect(0, 0, w, h);
    g.strokeStyle = muted; g.lineWidth = 1; g.beginPath(); g.moveTo(L, T); g.lineTo(L, h - B); g.lineTo(w - R, h - B); g.stroke();
    g.fillStyle = muted; g.font = '11px system-ui, sans-serif'; g.textAlign = 'center';
    g.fillText(sc.xl, (L + w - R) / 2, h - 10);
    g.save(); g.translate(13, (T + h - B) / 2); g.rotate(-Math.PI / 2); g.fillText(sc.yl, 0, 0); g.restore();
    const line = (pts, col, width, dash) => {
      const f = fit(pts); if (!f) return;
      const a = Math.min(...pts.map(p => p.x)), b = Math.max(...pts.map(p => p.x));
      g.strokeStyle = col; g.lineWidth = width; g.setLineDash(dash || []); g.beginPath(); g.moveTo(X(a), Y(f.m * a + f.b)); g.lineTo(X(b), Y(f.m * b + f.b)); g.stroke(); g.setLineDash([]);
    };
    for (const p of sc.pts) {
      const gi = sc.groups.indexOf(p.g);
      g.fillStyle = show ? cols[gi % cols.length] : text; g.globalAlpha = show ? 0.9 : 0.65;
      g.beginPath(); g.arc(X(p.x), Y(p.y), 4, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    line(sc.pts, show ? muted : accent, 2, show ? [5, 4] : null);
    if (show) {
      sc.groups.forEach((gr, i) => line(sc.pts.filter(p => p.g === gr), cols[i % cols.length], 2.5));
      g.textAlign = 'left'; g.font = '12px system-ui, sans-serif';
      sc.groups.forEach((gr, i) => { g.fillStyle = cols[i % cols.length]; g.fillRect(L + 8, T + 6 + i * 16, 10, 10); g.fillStyle = text; g.fillText(gr, L + 24, T + 15 + i * 16); });
    }
  }

  function step1() {
    const sc = scen[state.si], gs = state.guessed[state.si], rv = state.revealed[state.si];
    const overall = fit(sc.pts);
    const body = $('body');
    body.innerHTML = `
      <p class="muted" style="margin:0">All data here are made up but shaped like the real thing. Each plot shows a clear pattern. Your job: is one thing causing the other, or is a hidden third factor driving both?</p>
      <div class="row">${scen.map((s, i) => `<button class="chip${i === state.si ? ' on' : ''}" data-scen="${i}">${state.guessed[i] ? (state.guessed[i] === s.answer ? '&#10003; ' : '&#10007; ') : ''}${i + 1}</button>`).join('')}</div>
      <h3 style="margin:.2rem 0">${sc.title}</h3>
      <canvas data-r="cv" aria-label="Scatter plot: ${sc.title}"></canvas>
      <p class="muted cl-note" style="margin:0">Correlation across everyone: <b class="mono">r = ${overall.r.toFixed(2)}</b> ${Math.abs(overall.r) > 0.6 ? '(strong)' : '(moderate)'}</p>
      ${gs === null ? `<div class="row"><button class="btn primary" data-guess="cause">One causes the other</button><button class="btn" data-guess="third">A hidden third factor</button></div>` :
        `<div class="cl-fb">${gs === sc.answer ? '<span class="cl-good">Good call.</span>' : '<span class="cl-bad">Not this time.</span>'} Now reveal the hidden factor and look at the lines inside each group.</div>
         <div class="row"><button class="btn${rv ? '' : ' primary'}" data-reveal="1">${rv ? 'Hide' : 'Reveal'} groups: ${sc.hidden}</button>${rv ? `<button class="btn primary" data-next="1">${state.si < scen.length - 1 ? 'Next plot' : 'On to designing a study'}</button>` : ''}</div>
         ${rv ? `<div class="cl-fb">${fmt(sc.explain)}</div>` : ''}`}
      <p class="muted cl-note" style="margin:0">Score: ${state.score} / ${state.guessed.filter(x => x).length}</p>`;
    drawScatter($('cv'), sc, rv);
  }

  // ---------- Step 2: design a study ----------
  function simulate(randomised) {
    const r = rng(randomised ? 77 : 78); let sw = 0, nw = 0, sn = 0, nn = 0;
    for (let i = 0; i < 4000; i++) {
      const h = r(); // how health-conscious this person is (hidden)
      const walks = randomised ? r() < 0.5 : r() < h;
      const bp = 136 - 12 * h - (walks ? 3 : 0) + gauss(r) * 8;
      if (walks) { sw += bp; nw++; } else { sn += bp; nn++; }
    }
    return { walk: sw / nw, none: sn / nn };
  }
  function step2() {
    const designs = {
      survey: ['Ask a crowd today whether they smoke and whether they have lung cancer', 'A snapshot cannot tell you which came first, and people who are already ill may have quit or changed habits. Weak for cause.', false],
      casecontrol: ['Find patients who have lung cancer and similar patients who do not, then compare their past smoking', 'This is what Doll and Hill did in 1950. It is fast for a rare disease, but you must work hard to avoid bias in who is picked and how questions are asked.', true],
      cohort: ['Record the smoking habits of thousands of healthy people, then follow them for years', 'This is the British Doctors Study that Doll and Hill started in 1951. Slow, but habits are recorded before anyone gets ill, so memory and selection bias shrink.', true],
      rct: ['Randomly assign half of a group of volunteers to smoke for 30 years', 'Randomisation is the gold standard for cause, but deliberately exposing people to likely harm is unethical. Some questions must be answered without a trial.', false]
    };
    const d = state.design;
    const sim = state.sim ? simulate(state.sim === 'rand') : null;
    const max = 140, minv = 120, pct = v => Math.max(4, Math.min(100, (v - minv) / (max - minv) * 100));
    $('body').innerHTML = `
      <p class="muted" style="margin:0">Question: <b>does smoking cause lung cancer?</b> Which design would you choose?</p>
      <div class="stack">${Object.entries(designs).map(([k, v]) => `<button class="btn${d === k ? ' on' : ''}" style="text-align:left" data-design="${k}">${v[0]}</button>`).join('')}</div>
      ${d ? `<div class="cl-fb"><b>${designs[d][2] ? 'A sensible choice.' : 'Think again.'}</b> ${designs[d][1]}</div>` : ''}
      <div class="card stack">
        <b>Why randomise? A tiny simulation</b>
        <p class="muted cl-note" style="margin:0">4,000 made-up people. Does a daily walk lower blood pressure? In this world the true effect of walking is <b>3 points</b>. But health-conscious people (a hidden trait) both walk more and have lower blood pressure for other reasons too.</p>
        <div class="row"><button class="btn${state.sim === 'choose' ? ' on' : ''}" data-sim="choose">Let people choose</button><button class="btn${state.sim === 'rand' ? ' on' : ''}" data-sim="rand">Flip a coin for each person</button></div>
        ${sim ? `<div class="stack"><span class="cl-note">Walkers: <b class="mono">${sim.walk.toFixed(1)}</b></span><div class="cl-bar" style="width:${pct(sim.walk)}%"></div>
          <span class="cl-note">Non-walkers: <b class="mono">${sim.none.toFixed(1)}</b></span><div class="cl-bar alt" style="width:${pct(sim.none)}%"></div>
          <div class="cl-fb">Measured effect: <b class="mono">${(sim.none - sim.walk).toFixed(1)} points</b>. ${state.sim === 'choose' ? 'More than double the truth, because the walkers were already healthier people. The confounder sneaked in.' : 'Close to the true 3 points. The coin spreads health-conscious people evenly across both groups, so only the walking differs.'}</div></div>` : ''}
      </div>
      ${d && state.sim ? '<button class="btn primary" data-goto="2">Next: dose and response</button>' : ''}`;
  }

  // ---------- Step 3: dose-response ----------
  // Doll and Hill 1950, discussion: tentative relative risks of about 6, 19, 26, 49 and 65
  // for 3, 10, 20, 35 and about 60 cigarettes a day, compared with non-smokers (London, ages 45-74).
  const DOSE = [{ c: 0, rr: 1, l: 'Non-smoker' }, { c: 3, rr: 6, l: '1-4 a day' }, { c: 10, rr: 19, l: '5-14 a day' }, { c: 20, rr: 26, l: '15-24 a day' }, { c: 35, rr: 49, l: '25-49 a day' }, { c: 60, rr: 65, l: '50+ a day' }];
  function step3() {
    const i = state.dose;
    $('body').innerHTML = `
      <p class="muted" style="margin:0">If something truly causes harm, more of it should usually do more harm. Slide through Doll and Hill's own 1950 estimates for London men aged 45 to 74.</p>
      <label class="row" style="justify-content:space-between"><span>Cigarettes smoked</span><b class="mono" data-r="dl">${DOSE[i].l}</b></label>
      <input class="slider" type="range" min="0" max="${DOSE.length - 1}" step="1" value="${i}" data-r="dose" aria-label="Cigarettes per day">
      <canvas data-r="dcv" aria-label="Bar chart of relative risk by amount smoked"></canvas>
      <div class="cl-fb">Estimated risk of lung cancer: about <b class="mono" data-r="drr">${DOSE[i].rr}&times;</b> that of a non-smoker.</div>
      <p class="muted cl-note" style="margin:0">Doll and Hill called these figures "admittedly speculative", based on a London sample. But the steady climb, a <b>dose-response</b>, is hard to explain by a confounder: why would a hidden factor rise so neatly with each extra cigarette? Later, much larger studies confirmed the pattern.</p>
      <button class="btn primary" data-goto="3">Next: how they built the case</button>`;
    const sl = $('dose');
    const cv = $('dcv');
    sl.addEventListener('input', () => { state.dose = +sl.value; $('dl').textContent = DOSE[state.dose].l; $('drr').innerHTML = DOSE[state.dose].rr + '&times;'; drawDose(cv, state.dose); });
    drawDose(cv, i);
  }
  function drawDose(cv, i) {
    const w = Math.max(280, Math.min(640, root.clientWidth || 360)), h = Math.round(w * 0.5), dpr = window.devicePixelRatio || 1;
    cv.width = w * dpr; cv.height = h * dpr; cv.style.aspectRatio = `${w} / ${h}`;
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const accent = css('--accent'), muted = css('--muted'), bad = css('--bad'), text = css('--text');
    const L = 10, B = 30, T = 18, bw = (w - L * 2) / DOSE.length;
    DOSE.forEach((d, k) => {
      const bh = (d.rr / 70) * (h - B - T);
      g.fillStyle = k === i ? bad : (k < i ? accent : muted); g.globalAlpha = k <= i ? 1 : 0.35;
      g.fillRect(L + k * bw + 6, h - B - bh, bw - 12, bh);
      g.globalAlpha = 1; g.fillStyle = text; g.font = '11px system-ui, sans-serif'; g.textAlign = 'center';
      g.fillText(d.rr + 'x', L + k * bw + bw / 2, h - B - bh - 4);
      g.fillStyle = muted; g.fillText(d.c === 0 ? '0' : (d.c === 60 ? '50+' : d.l.split(' ')[0]), L + k * bw + bw / 2, h - 12);
    });
  }

  // ---------- Step 4: Doll and Hill's case ----------
  const CASE = [
    ['Strength', 'Only 2 of 649 men with lung cancer (0.3%) were non-smokers, against 27 of 649 matched patients without cancer (4.2%).'],
    ['Dose-response', 'Heavy smokers were over-represented: 26% of male smokers with lung cancer smoked 25 or more a day, against 13.5% of controls.'],
    ['Right order in time', 'The smoking habit always began long before the disease appeared, so the cancer could not have caused the smoking.'],
    ['Bias check', 'Patients the interviewers wrongly believed had lung cancer (the diagnosis was later disproved) smoked like the other patients, not like the real lung cancer cases. So interviewers were not inflating the answers.'],
    ['Specificity', 'Smoking showed no such link with the stomach and bowel cancers they studied alongside, pointing at the lungs specifically.'],
    ['Replication', 'In the same year, Wynder and Graham in the United States found a similar link. Then the British Doctors Study, following doctors from 1951, confirmed it with habits recorded before illness.']
  ];
  function step4() {
    $('body').innerHTML = `
      <p class="muted" style="margin:0">In 1950 Richard Doll and Austin Bradford Hill could not run a trial. Instead they stacked up different kinds of evidence until other explanations ran out. Tap each card.</p>
      <div class="cl-grid">${CASE.map(([h, t]) => `<button class="cl-card${state.flipped.has(h) ? ' on' : ''}" data-flip="${h}"><b>${h}</b>${state.flipped.has(h) ? `<br><span class="cl-note">${t}</span>` : '<br><span class="muted cl-note">Tap to reveal</span>'}</button>`).join('')}</div>
      ${state.flipped.size === CASE.length ? `<div class="cl-fb"><b>The verdict.</b> They concluded that smoking is "a factor, and an important factor" in lung cancer. In 1965 Bradford Hill turned this way of reasoning into a famous checklist, the Bradford Hill criteria, still used to judge whether a link is likely to be causal. You scored ${state.score} of ${scen.length} on the plots.</div>` : `<p class="muted cl-note" style="margin:0">${state.flipped.size} of ${CASE.length} revealed</p>`}`;
    if (state.flipped.size === CASE.length && !doneCalled) { doneCalled = true; ctx?.done?.(); }
  }

  function render() {
    if (!alive) return;
    tabs();
    [step1, step2, step3, step4][state.step]();
  }
  render();
  if (typeof ResizeObserver !== 'undefined') {
    let lastW = root.clientWidth;
    ro = new ResizeObserver(() => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => { if (!alive) return; const w = root.clientWidth; if (Math.abs(w - lastW) > 20) { lastW = w; if (state.step === 0 || state.step === 2) render(); } });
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
