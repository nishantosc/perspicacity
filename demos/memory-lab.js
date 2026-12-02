// Memory lab: a pocket version of Ebbinghaus's experiment.
// Part 1: memorise nonsense syllables, get tested right away and after short delays, and plot your own forgetting curve.
// Part 2: a toy spacing model: place review sessions on a calendar and compare cramming with spaced review.
export const meta = { id: 'memory-lab', title: 'Memory lab: your forgetting curve' };

const N_ITEMS = 18;          // syllables to study
const PER_TEST = 6;          // studied items checked at each test point (each item is tested only once)
const STUDY_SECS = 45;
const MIN_STUDY = 12;
const GAPS = [45, 75];       // filler seconds before test 2 and test 3
const MAX_REVIEWS = 5;
const EBB = [[1 / 3, 58], [1, 44], [9, 36], [24, 34], [48, 28], [144, 25], [744, 21]]; // hours, % savings (Ebbinghaus 1885)

const CONS = 'BCDFGHJKLMNPRSTVWZ'.split('');
const VOWS = 'AEIOU'.split('');
// Common three-letter words to keep out, so the syllables stay meaningless.
const WORDS = new Set(('BAD BAG BAN BAT BED BEG BET BID BIG BIN BIT BOB BUD BUG BUN BUS BUT CAB CAN CAP CAR CAT COD COP COT CUB CUP CUT DAD DAM DEN DID DIG DIM DIN DIP DOC DOG DON DOT DUB DUD DUG FAD FAN FAR FAT FED FEN FIG FIN FIT FOG FUN FUR GAP GAS GEL GEM GET GOD GOT GUM GUN GUT GUS HAD HAM HAS HAT HEM HEN HER HID HIM HIP HIS HIT HOG HOP HOT HUB HUG HUM HUT JAB JAM JAR JET JIG JOB JOG JOT JUG JUT KID KIN KIT LAB LAD LAG LAP LAW LED LEG LET LID LIP LIT LOG LOT LUG MAD MAN MAP MAT MEN MET MID MOB MOP MUD MUG NAB NAG NAP NET NIB NIL NIP NOD NOR NOT NUN NUT PAD PAL PAN PAR PAT PAW PEG PEN PET PIG PIN PIT POD POP POT PUB PUN PUP PUT RAG RAM RAN RAP RAT RAW RED RIB RID RIG RIM RIP ROB ROD ROT RUB RUG RUN RUT SAD SAP SAT SAW SET SEW SIN SIP SIR SIT SOB SON SOP SUB SUM SUN TAB TAG TAN TAP TAR TEN TIN TIP TON TOP TUB TUG VAN VAT VET WAG WAR WAS WEB WED WET WIG WIN WIT WON ZIP ZAP FIB FOB GAB GOB HOB LOB NOB SOD TOT VIM ZEN ZIT DUN GAL GEN MOM NAN PEP TAT TOM TIM BEN DAN JON KEN LEN BUM HUN LAS PUS SIS JUT TUT FAB DAB NIT MAC BOP HIC SOL SAL MEL POL LIB LIS TIL ZED').split(' '));

const CSS = `
.ml{position:relative}
.ml .ml-step{font-size:.8rem;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.ml h3{margin:.1rem 0}
.ml p{margin:.2rem 0;line-height:1.45}
.ml .ml-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.ml .ml-syl{font-family:var(--mono);font-size:1.25rem;font-weight:700;text-align:center;padding:.55rem .2rem;border-radius:10px;background:var(--surface-2);border:2px solid var(--border);letter-spacing:.08em}
.ml button.ml-syl{cursor:pointer;color:var(--text);touch-action:manipulation;user-select:none;-webkit-user-select:none}
.ml button.ml-syl.sel{border-color:var(--accent);background:var(--accent-soft)}
.ml .ml-syl.hit{border-color:var(--good);background:color-mix(in srgb,var(--good) 22%,var(--surface-2))}
.ml .ml-syl.fa{border-color:var(--bad);background:color-mix(in srgb,var(--bad) 18%,var(--surface-2))}
.ml .ml-syl.miss{border-style:dashed;border-color:var(--good)}
.ml .ml-bar{height:8px;background:var(--surface-2);border-radius:99px;overflow:hidden}
.ml .ml-bar div{height:100%;background:var(--accent);border-radius:99px;transition:width .25s linear}
.ml .ml-big{font-size:2rem;font-weight:700;color:var(--accent);font-variant-numeric:tabular-nums;text-align:center}
.ml .ml-q{font-family:var(--mono);font-size:1.7rem;text-align:center;padding:.4rem}
.ml .ml-note{border-left:4px solid var(--warn);background:var(--surface-2);border-radius:10px;padding:.5rem .75rem;font-size:.9rem}
.ml .ml-msg{min-height:1.4rem;text-align:center;font-size:.92rem}
.ml .ml-msg.good{color:var(--good)}.ml .ml-msg.bad{color:var(--bad)}
.ml .ml-days{display:grid;grid-template-columns:repeat(10,1fr);gap:3px}
.ml .ml-day{font:inherit;font-size:.72rem;padding:.45rem 0;border-radius:6px;border:1px solid var(--border);background:var(--surface);color:var(--muted);cursor:pointer;touch-action:manipulation;font-variant-numeric:tabular-nums}
.ml .ml-day.on{background:var(--accent);border-color:var(--accent);color:#fff;font-weight:700}
.ml .ml-day.d0{border-color:var(--text);color:var(--text)}
.ml svg{width:100%;height:auto;display:block;touch-action:manipulation}
.ml .ml-stats{display:grid;grid-template-columns:1fr 1fr;gap:6px;text-align:center}
.ml .ml-stats div{background:var(--surface-2);border-radius:10px;padding:.4rem}
.ml .ml-stats b{display:block;font-size:1.5rem;font-variant-numeric:tabular-nums}
.ml .ml-small{font-size:.8rem}
`;

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
const pick = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const SVGNS = 'http://www.w3.org/2000/svg';
function sv(tag, attrs = {}, text) { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; }

function makeSyllables(n, avoid = new Set()) {
  const out = new Set();
  let guard = 0;
  while (out.size < n && guard++ < 5000) {
    const s = pick(CONS) + pick(VOWS) + pick(CONS);
    if (s[0] === s[2] || s[2] === 'W' || WORDS.has(s) || avoid.has(s)) continue;
    out.add(s);
  }
  return [...out];
}
// A lure that differs from a studied syllable by one letter, so recognition needs a real memory.
function nearLure(s, taken) {
  for (let t = 0; t < 60; t++) {
    const pos = Math.floor(Math.random() * 3);
    const pool = pos === 1 ? VOWS : CONS;
    const c = s.split(''); c[pos] = pick(pool);
    const w = c.join('');
    if (w !== s && c[0] !== c[2] && c[2] !== 'W' && !WORDS.has(w) && !taken.has(w)) return w;
  }
  return null;
}

// Toy spacing model (illustrative, in the spirit of spaced-repetition schedulers):
// recall probability R = exp(-t / S). A review boosts stability S, and boosts it more when R had dropped further.
function simulate(reviews, until = 60, step = 0.25) {
  const evs = reviews.slice().sort((a, b) => a - b);
  let S = 1, last = 0, k = 0;
  const pts = [], dots = [];
  for (let t = 0; t <= until + 1e-9; t += step) {
    while (k < evs.length && evs[k] <= t) {
      const R = Math.exp(-(evs[k] - last) / S);
      dots.push([evs[k], R]);
      pts.push([evs[k], R]);
      S = S * (1 + 2.5 * (1 - R));
      last = evs[k]; k++;
    }
    pts.push([t, Math.exp(-(t - last) / S)]);
  }
  const at = d => { const p = pts.find(q => q[0] >= d - 1e-9 && !dots.some(x => x[0] === q[0] && x[1] === q[1])); return p ? p[1] : 0; };
  return { pts, dots, at };
}

export function mount(root, ctx = {}) {
  const box = el('div', 'ml stack');
  const style = el('style'); style.textContent = CSS; box.append(style);
  const main = el('div', 'stack');
  box.append(main);
  root.append(box);

  let alive = true, doneCalled = false;
  let timer = 0;
  const clearTimer = () => { if (timer) { clearInterval(timer); timer = 0; } };
  const css = name => getComputedStyle(box).getPropertyValue(name).trim() || '#888';
  const done = () => { if (!doneCalled && ctx.done) { doneCalled = true; ctx.done(); } };

  // Experiment state
  let studied = [], groups = [], results = [], studyEnd = 0;

  function screen(...nodes) { clearTimer(); main.replaceChildren(...nodes); }
  function btn(label, cls, fn) { const b = el('button', 'btn' + (cls ? ' ' + cls : ''), label); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function row(...nodes) { const r = el('div', 'row'); r.append(...nodes); return r; }

  // ---------- Intro ----------
  function intro() {
    const s = el('div', 'stack');
    s.append(
      el('div', 'ml-step', 'Part 1 of 2'),
      el('h3', null, 'Be Ebbinghaus for five minutes'),
      el('p', null, `In the 1880s Hermann Ebbinghaus memorised lists of meaningless syllables and measured how fast he forgot them. You will study ${N_ITEMS} nonsense syllables for up to ${STUDY_SECS} seconds. Then you will be tested three times: straight away, after about a minute, and after about two more minutes. In between you will do quick sums, so you cannot silently rehearse.`),
      el('p', 'muted ml-small', 'Each test checks different syllables from your list, mixed with look-alikes, so testing does not refresh the ones still to come. Tap the syllables you studied.'),
      row(btn('Start studying', 'primary', study), btn('Skip to part 2: cramming vs spacing', '', spacing))
    );
    screen(s);
  }

  // ---------- Study ----------
  function study() {
    studied = makeSyllables(N_ITEMS);
    const order = shuffle(studied);
    groups = [order.slice(0, PER_TEST), order.slice(PER_TEST, 2 * PER_TEST), order.slice(2 * PER_TEST, 3 * PER_TEST)];
    results = [];
    const s = el('div', 'stack');
    const grid = el('div', 'ml-grid');
    studied.forEach(w => grid.append(el('div', 'ml-syl', w)));
    const bar = el('div', 'ml-bar'); const fill = el('div'); fill.style.width = '100%'; bar.append(fill);
    const go = btn('I have memorised them', 'primary', finishStudy);
    go.disabled = true;
    s.append(el('div', 'ml-step', 'Study'), el('p', null, 'Memorise these syllables. Try saying them in a rhythm, or linking them into silly images.'), grid, bar, go);
    screen(s);
    const t0 = performance.now();
    timer = setInterval(() => {
      if (!alive) return;
      const el2 = (performance.now() - t0) / 1000;
      fill.style.width = Math.max(0, 100 - el2 / STUDY_SECS * 100) + '%';
      if (el2 >= MIN_STUDY) go.disabled = false;
      if (el2 >= STUDY_SECS) finishStudy();
    }, 200);
  }
  function finishStudy() { clearTimer(); studyEnd = performance.now(); test(0); }

  // ---------- Recognition test ----------
  function test(i) {
    const delay = Math.round((performance.now() - studyEnd) / 1000);
    const old = groups[i];
    const taken = new Set(studied);
    const lures = [];
    old.forEach((w, j) => {
      let l = j % 2 === 0 ? nearLure(w, taken) : null;
      if (!l) l = makeSyllables(1, taken)[0];
      taken.add(l); lures.push(l);
    });
    const items = shuffle([...old.map(w => ({ w, old: true })), ...lures.map(w => ({ w, old: false }))]);
    const s = el('div', 'stack');
    const grid = el('div', 'ml-grid');
    const chosen = new Set();
    const buttons = items.map(it => {
      const b = el('button', 'ml-syl', it.w); b.type = 'button';
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => {
        if (b.dataset.locked) return;
        if (chosen.has(it)) chosen.delete(it); else chosen.add(it);
        b.classList.toggle('sel'); b.setAttribute('aria-pressed', String(chosen.has(it)));
        count.textContent = `${chosen.size} selected (exactly ${PER_TEST} of these were on your list)`;
      });
      grid.append(b); return b;
    });
    const count = el('div', 'muted ml-small', `0 selected (exactly ${PER_TEST} of these were on your list)`);
    const msg = el('div', 'ml-msg');
    const submit = btn('Check', 'primary', () => {
      let hits = 0, fas = 0;
      items.forEach((it, k) => {
        const b = buttons[k]; b.dataset.locked = '1';
        const sel = chosen.has(it);
        if (sel && it.old) { hits++; b.classList.add('hit'); }
        else if (sel && !it.old) { fas++; b.classList.add('fa'); }
        else if (!sel && it.old) b.classList.add('miss');
      });
      const score = Math.max(0, Math.round((hits - fas) / PER_TEST * 100));
      results.push({ delay, score, hits, fas });
      msg.className = 'ml-msg ' + (score >= 50 ? 'good' : 'bad');
      msg.textContent = `${hits} of ${PER_TEST} found, ${fas} false alarm${fas === 1 ? '' : 's'}. Memory score: ${score}% (hits minus false alarms, so guessing does not pay).`;
      submit.remove();
      s.append(btn(i < 2 ? 'Continue' : 'See my forgetting curve', 'primary', () => (i < 2 ? filler(i) : curve())));
    });
    s.append(
      el('div', 'ml-step', `Test ${i + 1} of 3 · ${delay < 5 ? 'right after studying' : `${delay} seconds after studying`}`),
      el('p', null, 'Tap every syllable that was on your list. Half of these are new, and some differ from yours by just one letter.'),
      grid, count, msg, submit
    );
    screen(s);
  }

  // ---------- Filler task (blocks rehearsal) ----------
  function filler(i) {
    const secs = GAPS[i];
    const s = el('div', 'stack');
    const bar = el('div', 'ml-bar'); const fill = el('div'); fill.style.width = '100%'; bar.append(fill);
    const q = el('div', 'ml-q'); const msg = el('div', 'ml-msg');
    let right = 0, total = 0, truth = true;
    const next = () => {
      const a = 3 + Math.floor(Math.random() * 37), b = 3 + Math.floor(Math.random() * 37);
      truth = Math.random() < 0.5;
      const shown = truth ? a + b : a + b + pick([-10, -2, -1, 1, 2, 10]);
      q.textContent = `${a} + ${b} = ${shown}`;
    };
    const answer = said => {
      total++;
      if (said === truth) { right++; msg.className = 'ml-msg good'; msg.textContent = `Correct · ${right}/${total}`; }
      else { msg.className = 'ml-msg bad'; msg.textContent = `Not quite · ${right}/${total}`; }
      next();
    };
    const skip = btn('Skip the wait', '', () => test(i + 1));
    s.append(
      el('div', 'ml-step', `Delay ${i + 1} · about ${secs} seconds`),
      el('p', null, 'Keep your mind busy so you cannot rehearse the syllables. Is each sum right?'),
      q, row(btn('Right', 'primary', () => answer(true)), btn('Wrong', '', () => answer(false))), msg, bar,
      el('p', 'muted ml-small', 'Skipping is allowed: your curve uses the real time that passed, whatever you choose.'), skip
    );
    screen(s);
    next();
    const t0 = performance.now();
    timer = setInterval(() => {
      if (!alive) return;
      const e = (performance.now() - t0) / 1000;
      fill.style.width = Math.max(0, 100 - e / secs * 100) + '%';
      if (e >= secs) test(i + 1);
    }, 200);
  }

  // ---------- Your curve ----------
  function curve() {
    const s = el('div', 'stack');
    const W = 320, H = 196, L = 34, R = 10, T = 20, B = 30;
    const maxX = Math.max(60, ...results.map(r => r.delay)) * 1.1;
    const x = t => L + (t / maxX) * (W - L - R), y = p => T + (1 - p / 100) * (H - T - B);
    const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Your forgetting curve' });
    const muted = css('--muted'), accent = css('--accent'), border = css('--border'), text = css('--text');
    [0, 50, 100].forEach(p => { svg.append(sv('line', { x1: L, x2: W - R, y1: y(p), y2: y(p), stroke: border, 'stroke-width': 1 })); svg.append(sv('text', { x: L - 6, y: y(p) + 4, 'text-anchor': 'end', 'font-size': 10, fill: muted }, p + '%')); });
    svg.append(sv('text', { x: (L + W - R) / 2, y: H - 6, 'text-anchor': 'middle', 'font-size': 10, fill: muted }, 'seconds since you stopped studying'));
    const tick = Math.max(30, Math.ceil(maxX / 4 / 30) * 30);
    for (let t = 0; t <= maxX; t += tick) svg.append(sv('text', { x: x(t), y: H - B + 14, 'text-anchor': 'middle', 'font-size': 10, fill: muted }, String(t)));
    const path = results.map((r, k) => `${k ? 'L' : 'M'}${x(r.delay).toFixed(1)},${y(r.score).toFixed(1)}`).join(' ');
    svg.append(sv('path', { d: path, fill: 'none', stroke: accent, 'stroke-width': 2.5 }));
    results.forEach(r => { svg.append(sv('circle', { cx: x(r.delay), cy: y(r.score), r: 5, fill: accent })); svg.append(sv('text', { x: x(r.delay), y: y(r.score) - 9, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: text }, r.score + '%')); });

    const first = results[0]?.score ?? 0, lastS = results[results.length - 1]?.score ?? 0;
    let verdict;
    if (lastS < first - 10) verdict = `You dropped from ${first}% to ${lastS}% in about ${results[results.length - 1].delay} seconds. That steep early slide is the same pattern Ebbinghaus found.`;
    else if (lastS > first + 10) verdict = 'Your later score beat your first one. With only six syllables per point, luck matters a lot, and you may have found a strong memory trick. Ebbinghaus averaged hundreds of lists to smooth out this noise.';
    else verdict = 'Your scores stayed fairly level over these few minutes. Real forgetting keeps going for hours and days, as Ebbinghaus\'s month-long curve below shows; with six syllables per point your own curve is also noisy.';

    // Ebbinghaus's curve on a log time axis
    const svg2 = sv('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Ebbinghaus forgetting curve' });
    const lx = h => L + (Math.log10(h / 0.25) / Math.log10(800 / 0.25)) * (W - L - R);
    [0, 50, 100].forEach(p => { svg2.append(sv('line', { x1: L, x2: W - R, y1: y(p), y2: y(p), stroke: border, 'stroke-width': 1 })); svg2.append(sv('text', { x: L - 6, y: y(p) + 4, 'text-anchor': 'end', 'font-size': 10, fill: muted }, p + '%')); });
    [[1 / 3, '20m'], [1, '1h'], [9, '9h'], [24, '1d'], [144, '6d'], [744, '31d']].forEach(([h, lab]) => svg2.append(sv('text', { x: lx(h), y: H - B + 14, 'text-anchor': 'middle', 'font-size': 10, fill: muted }, lab)));
    svg2.append(sv('text', { x: (L + W - R) / 2, y: H - 6, 'text-anchor': 'middle', 'font-size': 10, fill: muted }, 'time since learning (log scale)'));
    svg2.append(sv('path', { d: EBB.map(([h, p], k) => `${k ? 'L' : 'M'}${lx(h).toFixed(1)},${y(p).toFixed(1)}`).join(' '), fill: 'none', stroke: muted, 'stroke-width': 2 }));
    EBB.forEach(([h, p]) => svg2.append(sv('circle', { cx: lx(h), cy: y(p), r: 4, fill: muted })));

    s.append(
      el('div', 'ml-step', 'Your result'),
      el('h3', null, 'Your forgetting curve'),
      svg,
      el('p', null, verdict),
      el('h3', null, 'Ebbinghaus\'s curve, over a month'),
      svg2,
      el('p', null, 'Ebbinghaus measured savings: how much faster he relearned a list. He kept about 58% after 20 minutes, 44% after an hour, about a third after a day and a fifth after a month. Fast at first, then slow.'),
      row(btn('Part 2: can spacing beat the curve?', 'primary', spacing), btn('Run the experiment again', '', intro))
    );
    screen(s);
  }

  // ---------- Part 2: massed vs spaced ----------
  let reviews = [1, 3, 7, 14, 28];
  let tried = new Set(['spaced']);
  function spacing() {
    const s = el('div', 'stack');
    const days = el('div', 'ml-days');
    const dayBtns = [];
    for (let d = 0; d < 30; d++) {
      const b = el('button', 'ml-day' + (d === 0 ? ' d0' : ''), d === 0 ? 'L' : String(d)); b.type = 'button';
      b.setAttribute('aria-label', d === 0 ? 'Day 0, first learning (fixed)' : `Review on day ${d}`);
      b.addEventListener('click', () => {
        if (d === 0) return;
        const rounded = reviews.map(Math.floor);
        const allOneDay = rounded.every(r => r === rounded[0]) && reviews.length > 1;
        if (allOneDay) reviews = [];
        if (reviews.some(r => Math.floor(r) === d)) reviews = reviews.filter(r => Math.floor(r) !== d);
        else if (reviews.length < MAX_REVIEWS) reviews.push(d);
        else { msg.className = 'ml-msg bad'; msg.textContent = `You have ${MAX_REVIEWS} review sessions. Tap a highlighted day to free one up.`; return; }
        tried.add('custom');
        draw();
      });
      days.append(b); dayBtns.push(b);
    }
    const svgWrap = el('div');
    const stats = el('div', 'ml-stats');
    const msg = el('div', 'ml-msg');
    const presets = row(
      btn('Cram on day 0', '', () => { reviews = [0.04, 0.08, 0.12, 0.16, 0.2]; tried.add('massed'); draw(); }),
      btn('Cram the night before', '', () => { reviews = [29, 29.04, 29.08, 29.12, 29.16]; tried.add('night'); draw(); }),
      btn('Spaced: 1, 3, 7, 14, 28', 'primary', () => { reviews = [1, 3, 7, 14, 28]; tried.add('spaced'); draw(); })
    );
    const explain = el('div', 'ml-note');
    explain.textContent = 'Why the app spaces your flashcards: each card comes back after a day, then a few days, then a week and more. Reviewing just as a memory starts to fade forces effortful recall, which makes it last much longer, so later reviews can wait longer. Five crammed sessions buy a good score tomorrow; five spaced sessions buy a memory that is still there next month.';

    function draw() {
      const sim = simulate(reviews);
      const W = 320, H = 180, L = 34, R = 10, T = 10, B = 28;
      const x = d => L + d / 60 * (W - L - R), y = p => T + (1 - p) * (H - T - B);
      const muted = css('--muted'), accent = css('--accent'), border = css('--border'), warn = css('--warn'), good = css('--good');
      const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Predicted chance of recall over 60 days' });
      [0, 0.5, 1].forEach(p => { svg.append(sv('line', { x1: L, x2: W - R, y1: y(p), y2: y(p), stroke: border, 'stroke-width': 1 })); svg.append(sv('text', { x: L - 6, y: y(p) + 4, 'text-anchor': 'end', 'font-size': 10, fill: muted }, Math.round(p * 100) + '%')); });
      [0, 10, 20, 30, 40, 50, 60].forEach(d => svg.append(sv('text', { x: x(d), y: H - B + 14, 'text-anchor': 'middle', 'font-size': 10, fill: muted }, String(d))));
      svg.append(sv('text', { x: (L + W - R) / 2, y: H - 4, 'text-anchor': 'middle', 'font-size': 10, fill: muted }, 'days'));
      svg.append(sv('line', { x1: x(30), x2: x(30), y1: T, y2: H - B, stroke: warn, 'stroke-width': 2, 'stroke-dasharray': '4 3' }));
      svg.append(sv('text', { x: x(30) + 4, y: T + 10, 'font-size': 10, fill: warn }, 'exam'));
      svg.append(sv('path', { d: sim.pts.map(([t, r], k) => `${k ? 'L' : 'M'}${x(t).toFixed(1)},${y(r).toFixed(1)}`).join(' '), fill: 'none', stroke: accent, 'stroke-width': 2.5 }));
      sim.dots.forEach(([t, r]) => svg.append(sv('circle', { cx: x(t), cy: y(r), r: 3.5, fill: good })));
      svgWrap.replaceChildren(svg);
      const e = Math.round(sim.at(30) * 100), m = Math.round(sim.at(60) * 100);
      stats.replaceChildren();
      const a = el('div'); a.append(el('b', null, e + '%'), el('span', 'muted ml-small', 'chance of recall on exam day (30)'));
      const b = el('div'); b.append(el('b', null, m + '%'), el('span', 'muted ml-small', 'a month after the exam (60)'));
      stats.append(a, b);
      const counts = {}; reviews.forEach(r => { const d = Math.floor(r); counts[d] = (counts[d] || 0) + 1; });
      dayBtns.forEach((bt, d) => { const n = counts[d] || 0; bt.classList.toggle('on', n > 0); bt.textContent = d === 0 ? (n ? 'L+' + n : 'L') : (n > 1 ? `${d}×${n}` : String(d)); });
      if (!reviews.length) { msg.className = 'ml-msg'; msg.textContent = 'No reviews at all: one look on day 0 and the memory is gone within days.'; }
      else {
        const span = Math.max(...reviews) - Math.min(...reviews);
        if (reviews.length > 1 && span < 1 && Math.min(...reviews) >= 25) { msg.className = 'ml-msg'; msg.textContent = 'Cramming the night before: good on exam day, but look at day 60. Crammed memories collapse almost as fast as they were built.'; }
        else if (reviews.length > 1 && span < 1) { msg.className = 'ml-msg bad'; msg.textContent = 'Reviews bunched together add little: the memory was still fresh, so each extra pass barely strengthened it.'; }
        else if (m >= 40) { msg.className = 'ml-msg good'; msg.textContent = 'Spaced reviews: each one lands as the memory fades, so stability grows and it survives long after the exam.'; }
        else { msg.className = 'ml-msg'; msg.textContent = 'The memory still fades before the exam. Use all ' + MAX_REVIEWS + ' sessions, start soon after day 0 and let the gaps grow.'; }
      }
      if (tried.has('spaced') && (tried.has('massed') || tried.has('night'))) done();
    }

    s.append(
      el('div', 'ml-step', 'Part 2 of 2'),
      el('h3', null, 'Cramming vs spacing'),
      el('p', null, `You learn something on day 0 (L) and have ${MAX_REVIEWS} review sessions before an exam on day 30. Where should they go? Try the three plans, then tap days to build your own.`),
      presets, days, svgWrap, stats, msg, explain,
      el('p', 'muted ml-small', 'This is a simplified model in the spirit of spaced-repetition apps such as Anki, not a precise prediction: recall fades exponentially, and each review strengthens the memory more when it had faded further. The shape matches decades of spacing research; the exact percentages are illustrative.'),
      row(btn('Back to part 1', '', intro))
    );
    screen(s);
    draw();
  }

  intro();
  return () => { alive = false; clearTimer(); box.remove(); };
}
