// Bloom filter: a row of bits plus k hash functions. Adding a word switches on k bits;
// checking a word looks at the same k bits. Any bit off means "definitely not added";
// all on means "probably added", and sometimes that is a false positive.
export const meta = { id: 'bloom-filter', title: 'Bloom filter: the forgetful bouncer' };

const WORDS = ['apple', 'river', 'tiger', 'piano', 'cloud', 'lemon', 'rocket', 'castle', 'pencil', 'garden', 'violin', 'planet', 'banana', 'dragon', 'window',
  'candle', 'forest', 'mirror', 'jacket', 'island', 'turtle', 'orange', 'pepper', 'silver', 'bridge', 'carpet', 'monkey', 'sunset', 'puzzle', 'basket',
  'falcon', 'helmet', 'marble', 'noodle', 'parrot', 'saddle', 'thunder', 'walnut', 'zebra', 'coffee', 'engine', 'ladder', 'magnet', 'needle', 'oyster',
  'pirate', 'rabbit', 'shadow', 'teapot', 'velvet', 'wizard', 'yogurt', 'anchor', 'bucket', 'cactus', 'donkey', 'feather', 'goblin', 'hammer', 'igloo'];
const MEMBERS = 20;            // words stored in the challenge
const QUERIES = 2000;          // strangers checked in the challenge
const LEVELS = [
  { target: 0.10, label: 'Under 10% false positives' },
  { target: 0.05, label: 'Under 5% false positives' },
  { target: 0.02, label: 'Under 2% false positives' },
];

const CSS = `
.bf [hidden]{display:none!important}
.bf .bf-tabs{display:flex;flex-wrap:wrap;gap:.4rem}
.bf .bf-tab[aria-pressed=true]{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}
.bf .bf-step{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
.bf .bf-step p{margin:0 0 .4rem}.bf .bf-step p:last-child{margin:0}
.bf .bf-bits{display:grid;gap:3px}
.bf .bf-bit{aspect-ratio:1/1;min-width:0;border-radius:4px;border:1px solid var(--border);background:var(--surface-2);display:flex;align-items:center;justify-content:center;font-size:.55rem;color:var(--muted);transition:background .25s,transform .25s}
.bf .bf-bit.on{background:var(--accent);border-color:var(--accent);color:var(--on-accent,#fff)}
.bf .bf-bit.probe{outline:3px solid var(--warn);outline-offset:-1px;transform:scale(1.08)}
.bf .bf-bit.probe.off{outline-color:var(--bad)}
.bf .bf-bit.fresh{transform:scale(1.18)}
.bf input[type=text]{font:inherit;min-height:44px;padding:.4rem .7rem;border-radius:10px;border:1px solid var(--border);background:var(--surface);color:var(--text);flex:1 1 9rem;min-width:0}
.bf .bf-lab{display:flex;justify-content:space-between;font-size:.85rem}
.bf .bf-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:.4rem}
.bf .bf-stat{background:var(--surface-2);border-radius:var(--radius);padding:.45rem .55rem;font-size:.75rem;color:var(--muted)}
.bf .bf-stat b{display:block;font-size:1.1rem;color:var(--text);font-variant-numeric:tabular-nums}
.bf .bf-log{display:flex;flex-direction:column;gap:.3rem;font-size:.85rem}
.bf .bf-log div{padding:.3rem .55rem;border-radius:8px;background:var(--surface-2);border-left:4px solid var(--border)}
.bf .bf-log .no{border-left-color:var(--good)}.bf .bf-log .yes{border-left-color:var(--accent)}.bf .bf-log .fp{border-left-color:var(--bad);font-weight:600}
.bf .bf-members{display:flex;flex-wrap:wrap;gap:.3rem}
.bf .bf-goal{border:1px dashed var(--border);border-radius:var(--radius);padding:.6rem .8rem;font-size:.88rem}
.bf .bf-goal ul{margin:.3rem 0 0;padding-left:1.1rem}
.bf .bf-goal li.ok{color:var(--good)}
.bf .bf-levels{display:flex;flex-wrap:wrap;gap:.4rem}
.bf .bf-lvl[aria-pressed=true]{border-color:var(--accent);box-shadow:0 0 0 2px var(--accent-soft)}
.bf .bf-lvl.won::after{content:' \\2713';color:var(--good)}
.bf .bf-meter{height:14px;border-radius:7px;background:var(--surface-2);position:relative;overflow:hidden}
.bf .bf-meter i{position:absolute;inset:0 auto 0 0;background:var(--accent);transition:width .1s}
.bf .bf-meter .bf-tgt{position:absolute;top:0;bottom:0;width:2px;background:var(--bad)}
.bf .bf-win{background:var(--accent-soft);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
`;

function h(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function btn(text, cls = 'btn') { const b = h('button', cls, text); b.type = 'button'; return b; }

// FNV-1a with a seed, then double hashing gives k independent-looking positions.
function fnv(str, seed) {
  let x = (2166136261 ^ seed) >>> 0;
  for (let i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; }
  x ^= x >>> 13; x = Math.imul(x, 0x5bd1e995) >>> 0; x ^= x >>> 15;
  return x >>> 0;
}
export function positions(word, m, k) {
  const w = word.toLowerCase();
  const a = fnv(w, 0x9747b28c), b = fnv(w, 0x1b873593) | 1;
  const out = [];
  for (let i = 0; i < k; i++) out.push((a + Math.imul(i, b) >>> 0) % m);
  return out;
}
// Textbook estimate of the false-positive rate after n items.
export const fpRate = (m, k, n) => Math.pow(1 - Math.exp(-k * n / m), k);

export function mount(root, ctx = {}) {
  const style = h('style'); style.textContent = CSS;
  const box = h('div', 'bf stack'); box.append(style); root.append(box);
  let alive = true, doneCalled = false;
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (alive) fn(); }, ms); timers.add(t); return t; };
  const goals = { added: false, fp: false, level: false };

  const tabs = h('div', 'bf-tabs');
  const panes = { play: h('div', 'stack'), challenge: h('div', 'stack') };
  const tabBtns = {};
  for (const [k, label] of [['play', 'Play with it'], ['challenge', 'Challenge: size it']]) {
    const b = btn(label, 'btn bf-tab'); b.addEventListener('click', () => show(k)); tabBtns[k] = b; tabs.append(b);
  }
  const goal = h('div', 'bf-goal');
  const win = h('div', 'bf-win'); win.hidden = true;
  box.append(tabs, panes.play, panes.challenge, goal, win);
  function show(k) { for (const key in panes) { panes[key].hidden = key !== k; tabBtns[key].setAttribute('aria-pressed', String(key === k)); } }
  function renderGoals() {
    goal.textContent = '';
    goal.append(h('strong', '', 'Goals'));
    const ul = h('ul');
    [[goals.added, 'Add at least 5 words to the filter'], [goals.fp, 'Catch a false positive: a word you never added that the filter says "probably yes" to'], [goals.level, 'Clear the 5% challenge level']]
      .forEach(([ok, t]) => ul.append(h('li', ok ? 'ok' : '', (ok ? 'Done: ' : '') + t)));
    goal.append(ul);
    if (goals.added && goals.fp && goals.level && !doneCalled) {
      doneCalled = true; win.hidden = false;
      win.textContent = 'Filter tuned. You traded a small, known chance of a wrong "yes" for a structure that is tiny, fast, and never gives a wrong "no". Browsers, databases and caches make that trade every day.';
      ctx.done && ctx.done();
    }
  }

  function bitGrid(m) {
    const g = h('div', 'bf-bits');
    const cols = m <= 64 ? 16 : m <= 160 ? 20 : 32;
    g.style.gridTemplateColumns = `repeat(${cols},1fr)`;
    const cells = [];
    for (let i = 0; i < m; i++) { const c = h('div', 'bf-bit', m <= 64 ? String(i) : ''); cells.push(c); g.append(c); }
    return { g, cells };
  }
  function slider(label, min, max, stepv, val) {
    const wrap = h('label', 'stack'); wrap.style.gap = '.2rem';
    const lab = h('div', 'bf-lab'); const name = h('span', '', label), v = h('b', 'mono', String(val));
    lab.append(name, v);
    const s = h('input', 'slider'); s.type = 'range'; s.min = min; s.max = max; s.step = stepv; s.value = val;
    wrap.append(lab, s);
    return { wrap, s, v };
  }

  // ---------------- Play ----------------
  {
    const P = panes.play;
    const step = h('div', 'bf-step');
    const sm = slider('Bits in the array (m)', 16, 128, 8, 32);
    const sk = slider('Hash functions (k)', 1, 5, 1, 3);
    const ctrls = h('div', 'stack'); ctrls.style.gap = '.4rem'; ctrls.append(sm.wrap, sk.wrap);
    const inRow = h('div', 'row');
    const input = h('input'); input.type = 'text'; input.placeholder = 'type a word'; input.maxLength = 24; input.setAttribute('aria-label', 'Word');
    const addB = btn('Add', 'btn primary'), qB = btn('Check');
    inRow.append(input, addB, qB);
    const quick = h('div', 'row');
    const add5 = btn('Add 5 random words', 'btn small'), q10 = btn('Check 10 strangers', 'btn small'), reset = btn('Empty it', 'btn small');
    quick.append(add5, q10, reset);
    const gridHost = h('div');
    const stats = h('div', 'bf-stats');
    const members = h('div', 'bf-members');
    const log = h('div', 'bf-log');
    P.append(step, ctrls, gridHost, stats, inRow, quick, h('strong', '', 'Stored words'), members, h('strong', '', 'Checks'), log);

    let m = 32, k = 3, bits, words = [], grid, probe = [], fresh = [], lastLog = [];
    function rebuild() {
      bits = new Uint8Array(m);
      for (const w of words) for (const p of positions(w, m, k)) bits[p] = 1;
      grid = bitGrid(m); gridHost.textContent = ''; gridHost.append(grid.g);
      probe = []; fresh = [];
      draw();
    }
    function draw() {
      grid.cells.forEach((c, i) => {
        c.className = 'bf-bit' + (bits[i] ? ' on' : '') + (probe.includes(i) ? ' probe' + (bits[i] ? '' : ' off') : '') + (fresh.includes(i) ? ' fresh' : '');
      });
      const set = bits.reduce((a, b) => a + b, 0);
      stats.textContent = '';
      for (const [lab, val] of [['words stored', String(words.length)], ['bits switched on', `${set} / ${m}`], ['chance of a wrong "yes"', (fpRate(m, k, words.length) * 100).toFixed(1) + '%']]) {
        const d = h('div', 'bf-stat'); d.append(h('b', '', val), document.createTextNode(lab)); stats.append(d);
      }
      members.textContent = '';
      if (!words.length) members.append(h('span', 'muted', 'none yet'));
      words.forEach(w => members.append(h('span', 'chip', w)));
      log.textContent = '';
      lastLog.slice(0, 6).forEach(([cls, t]) => log.append(h('div', cls, t)));
    }
    function say(...ps) { step.textContent = ''; ps.forEach(p => step.append(h('p', '', p))); }
    function flashLater() { later(() => { fresh = []; draw(); }, 350); }
    function add(w) {
      w = w.trim().toLowerCase(); if (!w) return;
      const pos = positions(w, m, k);
      const already = pos.filter(p => bits[p]).length;
      if (!words.includes(w)) words.push(w);
      pos.forEach(p => { bits[p] = 1; }); probe = pos; fresh = pos.slice();
      say(`"${w}" went through ${k} hash function${k > 1 ? 's' : ''} and landed on bit${k > 1 ? 's' : ''} ${pos.join(', ')}. ${already ? `${already} of them were already on, shared with earlier words.` : 'All of them were fresh.'}`,
        'The filter does not store the word itself, only these bits. That is why it is so small.');
      if (words.length >= 5 && !goals.added) { goals.added = true; renderGoals(); }
      draw(); flashLater();
    }
    function check(w, quiet) {
      w = w.trim().toLowerCase(); if (!w) return null;
      const pos = positions(w, m, k);
      const off = pos.filter(p => !bits[p]);
      const member = words.includes(w);
      let cls, verdict;
      if (off.length) { cls = 'no'; verdict = `"${w}": definitely not added (bit ${off[0]} is off)`; }
      else if (member) { cls = 'yes'; verdict = `"${w}": probably added, and it really was`; }
      else { cls = 'fp'; verdict = `"${w}": probably added... but it never was. False positive!`; }
      lastLog.unshift([cls, verdict]);
      if (!quiet) {
        probe = pos;
        if (cls === 'no') say(`Checking "${w}" looks at bits ${pos.join(', ')}. At least one is off, so the word was certainly never added. A Bloom filter's "no" is always right.`);
        else if (cls === 'yes') say(`Bits ${pos.join(', ')} are all on, so the answer is "probably yes". Here it is right, but the filter cannot know for sure: other words might have switched those bits on.`);
        else say(`Bits ${pos.join(', ')} are all on, but other words switched them on, not "${w}". That is a false positive. The fuller the array, the more often this happens.`);
      }
      if (cls === 'fp' && !goals.fp) { goals.fp = true; renderGoals(); }
      return cls;
    }
    addB.addEventListener('click', () => { add(input.value); input.value = ''; input.focus(); });
    qB.addEventListener('click', () => { check(input.value); draw(); });
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { add(input.value); input.value = ''; } });
    add5.addEventListener('click', () => {
      const pool = WORDS.filter(w => !words.includes(w));
      for (let i = 0; i < 5 && pool.length; i++) { const w = pool.splice(Math.floor(Math.random() * pool.length), 1)[0]; add(w); }
      say(`Added five words. ${bits.reduce((a, b) => a + b, 0)} of ${m} bits are now on. Each new word has fewer fresh bits to claim.`);
    });
    q10.addEventListener('click', () => {
      const pool = WORDS.filter(w => !words.includes(w));
      let fps = 0;
      for (let i = 0; i < 10 && pool.length; i++) { const w = pool.splice(Math.floor(Math.random() * pool.length), 1)[0]; if (check(w, true) === 'fp') fps++; }
      probe = [];
      say(`Checked 10 words that were never added: ${fps} false positive${fps === 1 ? '' : 's'}. The formula predicts about ${(fpRate(m, k, words.length) * 100).toFixed(0)}% with ${words.length} words in ${m} bits and k = ${k}.`,
        fps ? 'Add more words or shrink the array and watch the rate climb.' : 'Keep adding words: as more bits switch on, strangers start sneaking through.');
      draw();
    });
    reset.addEventListener('click', () => { words = []; lastLog = []; rebuild(); say('Empty again. Every bit is off, so every check will say "definitely not".'); });
    sm.s.addEventListener('input', () => { m = +sm.s.value; sm.v.textContent = m; rebuild(); say(`Rebuilt with ${m} bits, re-adding the same ${words.length} words. More bits means fewer collisions, at the cost of memory.`); });
    sk.s.addEventListener('input', () => { k = +sk.s.value; sk.v.textContent = k; rebuild(); say(`Now each word sets ${k} bit${k > 1 ? 's' : ''}. More hashes make a stranger less likely to hit all-on bits by luck, but they also fill the array faster. There is a sweet spot.`); });
    rebuild();
    say('This is a Bloom filter: a row of bits, all off. Type a word and tap Add, or add 5 random words. Then Check words you did not add and look for a wrong "yes".');
  }

  // ---------------- Challenge ----------------
  {
    const P = panes.challenge;
    const step = h('div', 'bf-step');
    const levels = h('div', 'bf-levels');
    const sm = slider('Bits in the array (m)', 16, 320, 8, 64);
    const sk = slider('Hash functions (k)', 1, 8, 1, 1);
    const pred = h('div', 'muted');
    const meterWrap = h('div', 'stack'); meterWrap.style.gap = '.3rem';
    const meter = h('div', 'bf-meter'); const fill = h('i'); const tgt = h('div', 'bf-tgt'); meter.append(fill, tgt);
    const meterLab = h('div', 'bf-lab');
    meterWrap.append(meter, meterLab);
    const run = btn('Run the test', 'btn primary');
    const gridHost = h('div');
    const result = h('div', 'bf-step'); result.hidden = true;
    P.append(step, levels, sm.wrap, sk.wrap, pred, gridHost, meterWrap, run, result);

    const won = [0, 0, 0];  // stars per level
    let lvl = 0, m = 64, k = 1, running = false;
    const members = WORDS.slice(0, MEMBERS);
    const strangers = Array.from({ length: QUERIES }, (_, i) => 'visitor' + i.toString(36) + '-' + ((i * 2654435761) >>> 0).toString(36).slice(0, 3));
    const lvlBtns = LEVELS.map((L, i) => { const b = btn(`${i + 1}. ${L.label}`, 'btn small bf-lvl'); b.addEventListener('click', () => { if (!running) { lvl = i; renderLevel(); } }); levels.append(b); return b; });

    function optimal(p) { return { m: Math.ceil(-MEMBERS * Math.log(p) / (Math.LN2 ** 2)), k: Math.max(1, Math.round(-Math.log2(p))) }; }
    function renderLevel() {
      lvlBtns.forEach((b, i) => { b.setAttribute('aria-pressed', String(i === lvl)); b.classList.toggle('won', !!won[i]); });
      const L = LEVELS[lvl];
      step.textContent = '';
      step.append(h('p', '', `A website wants to remember ${MEMBERS} banned usernames using as little memory as possible. Pick m (bits) and k (hash functions), then run the test: we add the ${MEMBERS} names and check ${QUERIES.toLocaleString()} innocent visitors.`),
        h('p', '', `Goal: ${L.label.toLowerCase()}, with as few bits as you can. Fewer bits earn more stars.`));
      tgt.style.left = `${Math.min(100, L.target / 0.3 * 100)}%`;
      update();
    }
    function update() {
      const p = fpRate(m, k, MEMBERS);
      pred.textContent = `Formula's guess: ${(p * 100).toFixed(1)}% false positives, ${(m / MEMBERS).toFixed(1)} bits per name.`;
      fill.style.width = '0%';
      meterLab.textContent = ''; meterLab.append(h('span', '', 'measured false positives'), h('span', '', `target ${(LEVELS[lvl].target * 100).toFixed(0)}%`));
      const grid = bitGrid(m); gridHost.textContent = ''; gridHost.append(grid.g); gridHost._cells = grid.cells;
      result.hidden = true;
    }
    sm.s.addEventListener('input', () => { if (running) return; m = +sm.s.value; sm.v.textContent = m; update(); });
    sk.s.addEventListener('input', () => { if (running) return; k = +sk.s.value; sk.v.textContent = k; update(); });

    run.addEventListener('click', () => {
      if (running) return;
      running = true; run.disabled = true; sm.s.disabled = sk.s.disabled = true; result.hidden = true;
      const bits = new Uint8Array(m);
      const cells = gridHost._cells;
      let i = 0;
      const addTick = () => {
        for (const p of positions(members[i], m, k)) { bits[p] = 1; cells[p].classList.add('on'); }
        i++;
        if (i < MEMBERS) later(addTick, 40); else later(queryTick, 150);
      };
      let q = 0, fps = 0;
      const queryTick = () => {
        const end = Math.min(QUERIES, q + 80);
        for (; q < end; q++) if (positions(strangers[q], m, k).every(p => bits[p])) fps++;
        const rate = fps / q;
        fill.style.width = `${Math.min(100, rate / 0.3 * 100)}%`;
        meterLab.firstChild.textContent = `measured: ${fps} of ${q} (${(rate * 100).toFixed(1)}%)`;
        if (q < QUERIES) later(queryTick, 30); else finish(rate, bits.reduce((a, b) => a + b, 0));
      };
      later(addTick, 60);
    });
    function finish(rate, set) {
      running = false; run.disabled = false; sm.s.disabled = sk.s.disabled = false;
      const L = LEVELS[lvl], opt = optimal(L.target);
      result.hidden = false; result.textContent = '';
      if (rate <= L.target) {
        const stars = m <= opt.m * 1.12 ? 3 : m <= opt.m * 1.5 ? 2 : 1;
        won[lvl] = Math.max(won[lvl], stars);
        result.append(h('p', '', `Passed with ${(rate * 100).toFixed(1)}% using ${m} bits (${(m / MEMBERS).toFixed(1)} bits per name): ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}.`),
          h('p', '', stars < 3 ? `Theory says about ${opt.m} bits with k = ${opt.k} is enough. Can you get closer?` : `That is right at the theoretical best: about ${opt.m} bits with k near ${opt.k}. Storing the names themselves would take around ${MEMBERS * 8 * 8} bits.`));
        if (lvl === 1 && !goals.level) { goals.level = true; renderGoals(); }
        if (lvl < LEVELS.length - 1 && stars >= 1) { const nx = btn('Next level', 'btn primary'); nx.addEventListener('click', () => { lvl++; renderLevel(); }); result.append(nx); }
      } else {
        const tip = set / m > 0.6 ? `${Math.round(set / m * 100)}% of the bits ended up on: the array is too crowded. Add bits${k > 2 ? ' or use fewer hashes' : ''}.`
          : k < opt.k ? `Only ${Math.round(set / m * 100)}% of the bits are on, so there is room to spare. Try more hash functions: a stranger must then hit several on-bits by luck.`
            : 'Add a few more bits.';
        result.append(h('p', '', `Too leaky: ${(rate * 100).toFixed(1)}% of innocent visitors were wrongly flagged. ${tip}`));
      }
      lvlBtns.forEach((b, i) => b.classList.toggle('won', !!won[i]));
    }
    renderLevel();
  }

  show('play'); renderGoals();
  return () => { alive = false; for (const t of timers) clearTimeout(t); timers.clear(); box.remove(); };
}
