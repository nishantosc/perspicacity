// Reaction lab: three quick tests of your attention.
// 1) Simple reaction time. 2) Stroop: name the ink colour, not the word. 3) Task switching: odd/even vs low/high.
// Shows how automatic reading interferes with colour naming, and what switching between tasks costs.
export const meta = { id: 'reaction-lab', title: 'Reaction lab: speed, Stroop and switching' };

const HISCORE = 'perspicacity.hiscore.reaction-lab';
const RT_TRIALS = 5;
const STROOP_TRIALS = 24;
const SWITCH_TRIALS = 24;
// Ink colours are drawn inside SVG, so they are fixed values picked to read well on light and dark themes.
const INKS = [
  { name: 'RED', fill: '#e5484d', key: '1' },
  { name: 'BLUE', fill: '#3b82f6', key: '2' },
  { name: 'GREEN', fill: '#22a35a', key: '3' },
  { name: 'PURPLE', fill: '#a855f7', key: '4' },
];

const CSS = `
.rl{position:relative;user-select:none;-webkit-user-select:none}
.rl h3{margin:.1rem 0}
.rl p{margin:.2rem 0;line-height:1.45}
.rl .rl-step{font-size:.8rem;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.rl .rl-pad{min-height:210px;border-radius:var(--radius);border:2px solid var(--border);background:var(--surface-2);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.3rem;text-align:center;cursor:pointer;touch-action:manipulation;font-size:1.25rem;font-weight:700;padding:1rem;transition:background .08s}
.rl .rl-pad.wait{background:color-mix(in srgb,var(--bad) 16%,var(--surface-2));border-color:var(--bad)}
.rl .rl-pad.go{background:var(--good);border-color:var(--good);color:#fff}
.rl .rl-pad small{font-size:.85rem;font-weight:400;color:inherit;opacity:.85}
.rl .rl-stim{min-height:130px;display:flex;align-items:center;justify-content:center;border-radius:var(--radius);background:var(--surface-2);border:2px solid var(--border);transition:border-color .1s}
.rl .rl-stim.ok{border-color:var(--good)}.rl .rl-stim.no{border-color:var(--bad)}
.rl .rl-stim svg{width:100%;max-width:340px;height:auto;display:block}
.rl .rl-keys{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.rl .rl-key{font:inherit;font-weight:700;font-size:1.05rem;min-height:58px;border-radius:12px;border:2px solid var(--border);background:var(--surface);color:var(--text);cursor:pointer;touch-action:manipulation;display:flex;align-items:center;justify-content:center;gap:.45rem}
.rl .rl-key:active{transform:scale(.97)}
.rl .rl-key svg{width:16px;height:16px;flex:none}
.rl .rl-cue{text-align:center;font-weight:700;font-size:1rem;padding:.35rem;border-radius:10px;background:var(--accent-soft);color:var(--text)}
.rl .rl-num{font-family:var(--mono);font-size:3.4rem;font-weight:700}
.rl .rl-prog{font-size:.8rem;color:var(--muted);text-align:center;font-variant-numeric:tabular-nums}
.rl .rl-big{font-size:2.2rem;font-weight:700;color:var(--accent);text-align:center;font-variant-numeric:tabular-nums}
.rl .rl-res{display:grid;grid-template-columns:1fr;gap:6px}
.rl .rl-res div{background:var(--surface-2);border-radius:10px;padding:.5rem .7rem}
.rl .rl-res b{font-size:1.35rem;font-variant-numeric:tabular-nums}
.rl .rl-new{color:var(--good);font-weight:700;font-size:.8rem;margin-left:.4rem}
.rl .rl-note{border-left:4px solid var(--warn);background:var(--surface-2);border-radius:10px;padding:.5rem .75rem;font-size:.9rem}
.rl .rl-small{font-size:.8rem}
.rl svg.rl-bars{width:100%;height:auto;display:block}
`;

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
const SVGNS = 'http://www.w3.org/2000/svg';
function sv(tag, attrs = {}, text) { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; }
const mean = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const median = a => { if (!a.length) return 0; const b = a.slice().sort((x, y) => x - y); const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const rint = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

function loadBest() { try { const v = JSON.parse(localStorage.getItem(HISCORE) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } }
function saveBest(v) { try { localStorage.setItem(HISCORE, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } }

export function mount(root, ctx = {}) {
  const box = el('div', 'rl stack');
  const style = el('style'); style.textContent = CSS; box.append(style);
  const main = el('div', 'stack');
  box.append(main);
  root.append(box);

  let alive = true, doneCalled = false;
  let timeouts = [];
  let keyHandler = null;
  const later = (fn, ms) => { const id = setTimeout(() => { timeouts = timeouts.filter(t => t !== id); if (alive) fn(); }, ms); timeouts.push(id); return id; };
  const clearLater = () => { timeouts.forEach(clearTimeout); timeouts = []; };
  const onKey = e => { if (keyHandler && alive) keyHandler(e); };
  window.addEventListener('keydown', onKey);
  const css = name => getComputedStyle(box).getPropertyValue(name).trim() || '#888';
  const res = { rt: null, stroop: null, sw: null };
  let best = loadBest();

  function screen(...nodes) { clearLater(); keyHandler = null; main.replaceChildren(...nodes); }
  function btn(label, cls, fn) { const b = el('button', 'btn' + (cls ? ' ' + cls : ''), label); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function row(...nodes) { const r = el('div', 'row'); r.append(...nodes); return r; }

  // ---------- Title ----------
  function title() {
    const s = el('div', 'stack');
    const bestTxt = best.rt ? `Your best reaction time: ${best.rt} ms` : 'No scores yet on this device.';
    s.append(
      el('h3', null, 'How fast is your attention?'),
      el('p', null, 'Three quick rounds, about a minute each: a reflex test, the famous Stroop test, and a task-switching challenge. Each one reveals something about how your brain directs attention.'),
      el('p', 'muted rl-small', bestTxt),
      row(btn('Start round 1: reflexes', 'primary', rtIntro))
    );
    screen(s);
  }

  // ---------- Round 1: simple reaction time ----------
  function rtIntro() {
    const s = el('div', 'stack');
    s.append(
      el('div', 'rl-step', 'Round 1 of 3 · Reflexes'),
      el('p', null, `When the pad turns green, tap it as fast as you can. ${RT_TRIALS} tries. Tap too early and that try restarts.`),
      el('p', 'muted rl-small', 'On a computer you can press the space bar instead.'),
      row(btn('Go', 'primary', () => rtTrial([])))
    );
    screen(s);
  }
  function rtTrial(times) {
    const s = el('div', 'stack');
    const pad = el('div', 'rl-pad wait');
    pad.setAttribute('role', 'button'); pad.tabIndex = 0;
    const prog = el('div', 'rl-prog', `Try ${times.length + 1} of ${RT_TRIALS}`);
    pad.append(el('span', null, 'Wait for green...'));
    s.append(el('div', 'rl-step', 'Round 1 of 3 · Reflexes'), pad, prog);
    screen(s);
    let state = 'wait', t0 = 0;
    later(() => {
      state = 'go';
      pad.className = 'rl-pad go'; pad.replaceChildren(el('span', null, 'TAP!'));
      t0 = performance.now();
      requestAnimationFrame(() => { if (state === 'go') t0 = performance.now(); });
    }, rint(1300, 3600));
    const hit = () => {
      if (state === 'wait') {
        state = 'early'; clearLater();
        pad.className = 'rl-pad'; pad.replaceChildren(el('span', null, 'Too soon!'), el('small', null, 'Tap to try again'));
        return;
      }
      if (state === 'early') { rtTrial(times); return; }
      if (state === 'go') {
        if (!t0) t0 = performance.now();
        const ms = Math.round(performance.now() - t0);
        state = 'done';
        const next = times.concat(ms);
        pad.className = 'rl-pad'; pad.replaceChildren(el('span', 'rl-big', ms + ' ms'), el('small', null, next.length < RT_TRIALS ? 'Tap for the next try' : 'Tap to see your result'));
        state = 'shown';
        pad.onpointerdown = null;
        later(() => { pad.onpointerdown = e => { e.preventDefault(); next.length < RT_TRIALS ? rtTrial(next) : rtResult(next); }; keyHandler = e => { if (e.code === 'Space') { e.preventDefault(); next.length < RT_TRIALS ? rtTrial(next) : rtResult(next); } }; }, 350);
      }
    };
    pad.onpointerdown = e => { e.preventDefault(); hit(); };
    keyHandler = e => { if (e.code === 'Space') { e.preventDefault(); hit(); } };
  }
  function rtResult(times) {
    const m = Math.round(median(times));
    res.rt = m;
    const isBest = !best.rt || m < best.rt;
    if (isBest) { best.rt = m; saveBest(best); }
    const s = el('div', 'stack');
    const big = el('div', 'rl-big', m + ' ms');
    s.append(
      el('div', 'rl-step', 'Round 1 result'),
      big,
      el('p', 'muted rl-small', `Median of ${times.join(', ')} ms.${isBest ? ' New personal best!' : ` Best: ${best.rt} ms.`}`),
      el('p', null, 'Most people land somewhere around 200 to 300 milliseconds, and touchscreens add some delay of their own. That gap is the time for light to be turned into nerve signals, for your brain to notice the change and decide, and for a command to travel down to your finger.'),
      row(btn('Round 2: the Stroop test', 'primary', stroopIntro))
    );
    screen(s);
  }

  // ---------- Round 2: Stroop ----------
  function swatch(fill) { const g = sv('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' }); g.append(sv('circle', { cx: 8, cy: 8, r: 7, fill })); return g; }
  function stroopIntro() {
    const s = el('div', 'stack');
    s.append(
      el('div', 'rl-step', 'Round 2 of 3 · Stroop'),
      el('p', null, 'A colour word appears, printed in coloured ink. Tap the colour of the INK, not the word. Sometimes they match, sometimes they clash. Be fast but accurate.'),
      el('p', 'muted rl-small', 'Keyboard: 1 red, 2 blue, 3 green, 4 purple.'),
      row(btn('Start', 'primary', () => stroopRun()))
    );
    screen(s);
  }
  function stroopRun() {
    // Half congruent (word matches ink), half incongruent, shuffled.
    const trials = [];
    for (let i = 0; i < STROOP_TRIALS; i++) {
      const ink = Math.floor(i / 2) % INKS.length;
      const cong = i % 2 === 0;
      let word = ink;
      if (!cong) { do { word = rint(0, INKS.length - 1); } while (word === ink); }
      trials.push({ ink, word, cong });
    }
    for (let i = trials.length - 1; i > 0; i--) { const j = rint(0, i); [trials[i], trials[j]] = [trials[j], trials[i]]; }
    const data = [];
    const s = el('div', 'stack');
    const stim = el('div', 'rl-stim');
    const prog = el('div', 'rl-prog');
    const keys = el('div', 'rl-keys');
    let k = 0, t0 = 0, ready = false;
    INKS.forEach((c, idx) => {
      const b = el('button', 'rl-key'); b.type = 'button';
      b.append(swatch(c.fill), document.createTextNode(c.name));
      b.addEventListener('pointerdown', e => { e.preventDefault(); answer(idx); });
      keys.append(b);
    });
    s.append(el('div', 'rl-step', 'Round 2 of 3 · Name the ink colour'), stim, keys, prog);
    screen(s);
    keyHandler = e => { const idx = INKS.findIndex(c => c.key === e.key); if (idx >= 0) { e.preventDefault(); answer(idx); } };
    function show() {
      const t = trials[k];
      stim.className = 'rl-stim';
      const g = sv('svg', { viewBox: '0 0 300 90', role: 'img', 'aria-label': `The word ${INKS[t.word].name} in ${INKS[t.ink].name.toLowerCase()} ink` });
      g.append(sv('text', { x: 150, y: 62, 'text-anchor': 'middle', 'font-size': 52, 'font-weight': 800, 'font-family': 'system-ui, sans-serif', fill: INKS[t.ink].fill, 'letter-spacing': 2 }, INKS[t.word].name));
      stim.replaceChildren(g);
      prog.textContent = `${k + 1} of ${trials.length}`;
      const shownAt = k; t0 = performance.now(); ready = true;
      requestAnimationFrame(() => { if (ready && k === shownAt) t0 = performance.now(); });
    }
    function answer(idx) {
      if (!ready || k >= trials.length) return;
      const t = trials[k];
      const ms = performance.now() - t0;
      const ok = idx === t.ink;
      data.push({ cong: t.cong, ms, ok });
      stim.className = 'rl-stim ' + (ok ? 'ok' : 'no');
      ready = false; k++;
      if (k >= trials.length) { later(() => stroopResult(data), 250); return; }
      later(show, ok ? 250 : 650);
    }
    later(show, 400);
  }
  function stroopResult(data) {
    const c = data.filter(d => d.cong && d.ok).map(d => d.ms), i = data.filter(d => !d.cong && d.ok).map(d => d.ms);
    const mc = Math.round(median(c)), mi = Math.round(median(i));
    const errC = data.filter(d => d.cong && !d.ok).length, errI = data.filter(d => !d.cong && !d.ok).length;
    const cost = mi - mc;
    res.stroop = { mc, mi, cost, errC, errI };
    if (best.stroop == null || cost < best.stroop) { best.stroop = cost; saveBest(best); }
    const s = el('div', 'stack');
    s.append(
      el('div', 'rl-step', 'Round 2 result'),
      bars([['Word matches ink', mc], ['Word clashes with ink', mi]]),
      el('div', 'rl-big', (cost >= 0 ? '+' : '') + cost + ' ms'),
      el('p', 'muted rl-small', `Stroop interference: how much slower you were when the word clashed. Mistakes: ${errC} when matching, ${errI} when clashing.`),
      el('p', null, cost > 20
        ? 'There it is. You were told to ignore the word, but you could not stop reading it. Reading is so practised that it runs automatically, and your brain has to suppress the word before naming the ink.'
        : 'Your interference was small this time, which can happen with few trials. Most people are noticeably slower, or make more mistakes, when the word clashes; try again and watch your error count.'),
      row(btn('Round 3: switching tasks', 'primary', swIntro))
    );
    screen(s);
  }

  // ---------- Round 3: task switching ----------
  const TASKS = {
    parity: { cue: 'ODD or EVEN?', left: 'ODD', right: 'EVEN', isRight: n => n % 2 === 0 },
    size: { cue: 'LOWER or HIGHER than 5?', left: 'LOWER', right: 'HIGHER', isRight: n => n > 5 },
  };
  function swIntro() {
    const s = el('div', 'stack');
    s.append(
      el('div', 'rl-step', 'Round 3 of 3 · Switching'),
      el('p', null, 'A number from 1 to 9 appears. The question above it changes at random: sometimes ODD or EVEN, sometimes LOWER or HIGHER than 5. Answer with the left or right button.'),
      el('p', 'muted rl-small', 'Keyboard: left and right arrow keys.'),
      row(btn('Start', 'primary', swRun))
    );
    screen(s);
  }
  function swRun() {
    const nums = [1, 2, 3, 4, 6, 7, 8, 9];
    const trials = [];
    let prev = Math.random() < 0.5 ? 'parity' : 'size';
    for (let i = 0; i < SWITCH_TRIALS; i++) {
      const task = i === 0 ? prev : (Math.random() < 0.5 ? (prev === 'parity' ? 'size' : 'parity') : prev);
      trials.push({ task, n: nums[rint(0, nums.length - 1)], sw: i > 0 && task !== prev });
      prev = task;
    }
    const data = [];
    const s = el('div', 'stack');
    const cue = el('div', 'rl-cue');
    const stim = el('div', 'rl-stim');
    const num = el('div', 'rl-num'); stim.append(num);
    const keys = el('div', 'rl-keys');
    const L = el('button', 'rl-key'), R = el('button', 'rl-key'); L.type = R.type = 'button';
    L.addEventListener('pointerdown', e => { e.preventDefault(); answer(false); });
    R.addEventListener('pointerdown', e => { e.preventDefault(); answer(true); });
    keys.append(L, R);
    const prog = el('div', 'rl-prog');
    s.append(el('div', 'rl-step', 'Round 3 of 3 · Follow the question'), cue, stim, keys, prog);
    screen(s);
    keyHandler = e => { if (e.key === 'ArrowLeft') { e.preventDefault(); answer(false); } else if (e.key === 'ArrowRight') { e.preventDefault(); answer(true); } };
    let k = 0, t0 = 0, ready = false;
    function show() {
      const t = trials[k], T = TASKS[t.task];
      cue.textContent = T.cue; L.textContent = T.left; R.textContent = T.right;
      num.textContent = String(t.n);
      stim.className = 'rl-stim';
      prog.textContent = `${k + 1} of ${trials.length}`;
      const shownAt = k; t0 = performance.now(); ready = true;
      requestAnimationFrame(() => { if (ready && k === shownAt) t0 = performance.now(); });
    }
    function answer(right) {
      if (!ready || k >= trials.length) return;
      const t = trials[k];
      const ms = performance.now() - t0;
      const ok = right === TASKS[t.task].isRight(t.n);
      if (k > 0) data.push({ sw: t.sw, ms, ok });
      stim.className = 'rl-stim ' + (ok ? 'ok' : 'no');
      ready = false; k++;
      if (k >= trials.length) { later(() => swResult(data), 250); return; }
      num.textContent = '';
      later(show, ok ? 300 : 700);
    }
    later(show, 400);
  }
  function swResult(data) {
    const rep = data.filter(d => !d.sw && d.ok).map(d => d.ms), sw = data.filter(d => d.sw && d.ok).map(d => d.ms);
    const mr = Math.round(median(rep)), ms = Math.round(median(sw));
    const cost = rep.length && sw.length ? ms - mr : 0;
    const errs = data.filter(d => !d.ok).length;
    res.sw = { mr, ms, cost, errs };
    if (best.sw == null || cost < best.sw) { best.sw = cost; saveBest(best); }
    const s = el('div', 'stack');
    s.append(
      el('div', 'rl-step', 'Round 3 result'),
      bars([['Same question as before', mr], ['Question just switched', ms]]),
      el('div', 'rl-big', (cost >= 0 ? '+' : '') + cost + ' ms'),
      el('p', 'muted rl-small', `Switch cost: the extra time when the question changed. Mistakes: ${errs}.`),
      el('p', null, cost > 20
        ? 'Each switch forced your brain to drop one rule and load another before it could answer. That reconfiguring takes time, and it is the hidden tax on every notification and every tab you flick to.'
        : 'Your switch cost was small this round. With practice and a few trials it can shrink, but across many trials almost everyone is slower right after a switch.'),
      row(btn('See all my scores', 'primary', summary))
    );
    screen(s);
  }

  // ---------- Summary ----------
  function bars(items) {
    const W = 320, rowH = 34, H = items.length * rowH + 6;
    const max = Math.max(1, ...items.map(i => i[1]));
    const g = sv('svg', { class: 'rl-bars', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': items.map(i => `${i[0]}: ${i[1]} milliseconds`).join(', ') });
    const accent = css('--accent'), muted = css('--muted'), text = css('--text');
    items.forEach(([label, v], idx) => {
      const y = idx * rowH + 4, w = Math.max(4, (v / max) * (W - 70));
      g.append(sv('text', { x: 0, y: y + 11, 'font-size': 11, fill: muted }, label));
      g.append(sv('rect', { x: 0, y: y + 15, width: w, height: 12, rx: 6, fill: idx ? accent : muted }));
      g.append(sv('text', { x: w + 6, y: y + 25, 'font-size': 12, 'font-weight': 700, fill: text }, v + ' ms'));
    });
    return g;
  }
  function summary() {
    const s = el('div', 'stack');
    const list = el('div', 'rl-res');
    const line = (label, val, note, isBest) => { const d = el('div'); const b = el('b', null, val); d.append(el('div', 'muted rl-small', label), b); if (isBest) d.append(el('span', 'rl-new', 'best')); d.append(el('div', 'muted rl-small', note)); list.append(d); };
    line('Reaction time', res.rt + ' ms', `Personal best: ${best.rt} ms`, res.rt === best.rt);
    line('Stroop interference', (res.stroop.cost >= 0 ? '+' : '') + res.stroop.cost + ' ms', `${res.stroop.mc} ms matching vs ${res.stroop.mi} ms clashing`, res.stroop.cost === best.stroop);
    line('Switch cost', (res.sw.cost >= 0 ? '+' : '') + res.sw.cost + ' ms', `${res.sw.mr} ms repeating vs ${res.sw.ms} ms switching`, res.sw.cost === best.sw);
    const note = el('div', 'rl-note');
    note.textContent = 'The big idea: practice makes skills automatic. Automatic processes like reading are fast and effortless, but they run whether you want them or not, so they can get in the way (Stroop). And control is limited: switching between rules is never free, which is why one task at a time beats multitasking.';
    s.append(
      el('div', 'rl-step', 'Your attention profile'),
      list, note,
      el('p', 'muted rl-small', 'With only a couple of dozen trials, your numbers will bounce around between runs. Scientists use hundreds of trials per person. Best scores are saved on this device only.'),
      row(btn('Play again', 'primary', title))
    );
    screen(s);
    if (!doneCalled && ctx.done) { doneCalled = true; ctx.done(); }
  }

  title();
  return () => { alive = false; clearLater(); keyHandler = null; window.removeEventListener('keydown', onKey); box.remove(); };
}
