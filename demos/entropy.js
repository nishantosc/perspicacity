// Shannon entropy explorer: letter frequencies, bits per character, and why predictable text compresses.
export const meta = { id: 'entropy', title: 'How surprising is your text?' };

const ENGLISH = 'The library was quiet except for the hum of the old radiator. ' +
  'Maya opened her notebook and tried to remember what the lecturer had said about messages and noise. ' +
  'Every letter you send, she wrote, is a small answer to a question the reader did not know to ask. ' +
  'If the reader can guess the next letter, you have told them almost nothing new.';

function randomLetters(n) {
  const a = 'abcdefghijklmnopqrstuvwxyz';
  let s = '';
  for (let i = 0; i < n; i++) s += a[Math.floor(Math.random() * 26)];
  return s;
}

const STEPS = [
  { preset: 'same', title: 'Step 1 of 5: no surprise at all',
    text: 'Every character is "a". Once you have seen one, you can predict the rest perfectly, so each new letter carries **0 bits** of information. ASCII still spends 8 bits on every one of them.' },
  { preset: 'alt', title: 'Step 2 of 5: two equally likely letters',
    text: 'Now half the letters are "a" and half are "b". Counting letters alone, each one is a coin flip: **1 bit** per character. But look at the "with context" line: if you know the previous letter, the next one is certain. Context removes surprise.' },
  { preset: 'rand', title: 'Step 3 of 5: pure noise',
    text: 'Random letters, each of 26 equally likely. That is close to the maximum, log2(26) = **4.70 bits** per letter. No code can squeeze random data much below that, which is why zipping a zip file does not help.' },
  { preset: 'eng', title: 'Step 4 of 5: real English',
    text: 'English is lopsided: "e", "t" and spaces are common, "q" and "z" are rare. Letter counts alone give about **4 bits** per character. Shannon later estimated that once you also use context (words, grammar), English carries only about **1 bit** per letter. That redundancy is what compression removes, and what lets you read a smudged page.' },
  { preset: 'coin', title: 'Step 5 of 5: the coin behind it all',
    text: 'Entropy is just "average surprise". Slide the bias: a fair coin gives the most, **1 bit** per flip. A loaded coin is more predictable, so each flip tells you less, and a long run of flips can be squeezed into fewer bits.' },
];

const CSS = `
.ent .ent-tabs{gap:.4rem}
.ent .ent-tab[aria-pressed=true]{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}
.ent .ent-step{background:var(--surface-2);border-radius:var(--radius);padding:.75rem .9rem}
.ent .ent-step h3{margin:0 0 .3rem}
.ent .ent-step p{margin:0}
.ent .ent-big{display:grid;grid-template-columns:1fr 1fr;gap:.5rem}
.ent .ent-num{background:var(--surface-2);border-radius:10px;padding:.5rem .7rem}
.ent .ent-num b{display:block;font-size:1.35rem;line-height:1.2}
.ent .ent-num span{font-size:.8rem;color:var(--muted)}
.ent .ent-cmp{display:grid;grid-template-columns:5.6rem 1fr;gap:.35rem .5rem;align-items:center;font-size:.85rem}
.ent .ent-track{height:1.1rem;background:var(--surface-2);border-radius:6px;overflow:hidden;position:relative}
.ent .ent-fill{height:100%;border-radius:6px;transition:width .25s}
.ent .ent-track em{position:absolute;left:.25rem;top:.1rem;font-style:normal;font-size:.72rem;line-height:.9rem;color:var(--text);background:var(--surface);border-radius:4px;padding:0 .3rem}
.ent .ent-freq{display:grid;grid-template-columns:1.8rem 1fr 6.4rem;gap:.25rem .5rem;align-items:center;font-size:.82rem}
.ent .ent-freq .mono{text-align:center}
.ent .ent-freq .ent-track{height:.9rem}
.ent .ent-small{font-size:.82rem}
.ent textarea{min-height:4.5rem}
.ent .ent-seq{word-break:break-all;letter-spacing:.06em}
`;

function md(s) {
  // Tiny **bold** renderer for our own fixed strings (never user input).
  const frag = document.createDocumentFragment();
  s.split(/(\*\*[^*]+\*\*)/).forEach(part => {
    if (part.startsWith('**')) { const b = document.createElement('strong'); b.textContent = part.slice(2, -2); frag.append(b); }
    else if (part) frag.append(document.createTextNode(part));
  });
  return frag;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

export function analyse(s) {
  const chars = Array.from(s);
  const n = chars.length;
  const counts = new Map();
  for (const c of chars) counts.set(c, (counts.get(c) || 0) + 1);
  let H = 0;
  for (const k of counts.values()) { const p = k / n; H -= p * Math.log2(p); }
  // Conditional entropy given the previous character: H(pair) - H(previous).
  let Hc = null;
  if (n > 1) {
    const pairs = new Map(), prev = new Map();
    for (let i = 1; i < n; i++) {
      const pk = chars[i - 1] + '\u0000' + chars[i];
      pairs.set(pk, (pairs.get(pk) || 0) + 1);
      prev.set(chars[i - 1], (prev.get(chars[i - 1]) || 0) + 1);
    }
    const m = n - 1;
    let hp = 0, hv = 0;
    for (const k of pairs.values()) hp -= (k / m) * Math.log2(k / m);
    for (const k of prev.values()) hv -= (k / m) * Math.log2(k / m);
    Hc = Math.max(0, hp - hv);
  }
  // Huffman code total length: sum of all merged weights (1 bit each if only one symbol).
  let huff = 0;
  const w = [...counts.values()].sort((a, b) => a - b);
  if (w.length === 1) huff = n;
  while (w.length > 1) {
    const s2 = w.shift() + w.shift();
    huff += s2;
    let i = 0; while (i < w.length && w[i] < s2) i++;
    w.splice(i, 0, s2);
  }
  const freq = [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  return { n, H, Hc, huff, freq, distinct: counts.size };
}

const fmt = (x, d = 2) => (Math.abs(x) < 0.005 ? 0 : x).toFixed(d);
const show = c => (c === ' ' ? '␣' : c === '\n' ? '↵' : c === '\t' ? '⇥' : c);

export function mount(root, ctx = {}) {
  const box = el('div', 'ent stack');
  const style = el('style'); style.textContent = CSS;
  box.append(style);

  let stepIdx = 0, finished = false, mode = 'text', randText = randomLetters(240);
  const done = () => { if (!finished) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } } };

  // Step card
  const stepCard = el('div', 'ent-step');
  const stepH = el('h3'); const stepP = el('p');
  stepCard.append(stepH, stepP);
  const nav = el('div', 'row');
  const back = el('button', 'btn', 'Back'); const next = el('button', 'btn primary', 'Next');
  const stepCount = el('span', 'muted ent-small');
  nav.append(back, next, stepCount);

  // Tabs
  const tabs = el('div', 'row ent-tabs');
  const tabText = el('button', 'btn ent-tab', 'Text'); const tabCoin = el('button', 'btn ent-tab', 'Coin');
  tabs.append(tabText, tabCoin);

  // ---- Text panel
  const textPanel = el('div', 'stack');
  const presets = el('div', 'row');
  const presetDefs = [['same', 'aaaaaaaa'], ['alt', 'abababab'], ['rand', 'Random letters'], ['eng', 'English']];
  const presetBtns = presetDefs.map(([k, label]) => { const b = el('button', 'btn', label); b.dataset.k = k; presets.append(b); return b; });
  const ta = el('textarea'); ta.maxLength = 3000; ta.setAttribute('aria-label', 'Text to analyse'); ta.spellcheck = false;
  const hint = el('div', 'muted ent-small', 'Type anything above: your name, a line from a book, a keyboard mash.');

  const big = el('div', 'ent-big');
  const nH = el('div', 'ent-num'); const nC = el('div', 'ent-num');
  big.append(nH, nC);

  const cmp = el('div', 'ent-cmp');
  const mkBar = (label, colorVar) => {
    const l = el('div', '', label); const t = el('div', 'ent-track'); const f = el('div', 'ent-fill'); const em = el('em');
    f.style.background = `var(${colorVar})`; t.append(f, em); cmp.append(l, t); return { f, em };
  };
  const barAscii = mkBar('ASCII', '--border');
  const barHuff = mkBar('Real code', '--accent-soft');
  const barH = mkBar('Shannon limit', '--accent');
  const cmpNote = el('div', 'muted ent-small');
  const freqTitle = el('div', 'ent-small');
  const freq = el('div', 'ent-freq');
  textPanel.append(presets, ta, hint, big, cmp, cmpNote, freqTitle, freq);

  // ---- Coin panel
  const coinPanel = el('div', 'stack');
  const coinLabel = el('label', 'ent-small');
  const slider = el('input', 'slider'); slider.type = 'range'; slider.min = '0'; slider.max = '100'; slider.value = '50';
  slider.setAttribute('aria-label', 'Chance of heads');
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 320 150'); svg.style.width = '100%'; svg.style.maxWidth = '480px'; svg.style.display = 'block';
  const mk = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const X = p => 30 + p * 270, Y = h => 125 - h * 105;
  svg.append(mk('line', { x1: 30, y1: 125, x2: 300, y2: 125, style: 'stroke:var(--border)' }));
  svg.append(mk('line', { x1: 30, y1: 20, x2: 30, y2: 125, style: 'stroke:var(--border)' }));
  let d = '';
  for (let i = 0; i <= 100; i++) { const p = i / 100; const h = p === 0 || p === 1 ? 0 : -p * Math.log2(p) - (1 - p) * Math.log2(1 - p); d += (i ? 'L' : 'M') + X(p).toFixed(1) + ' ' + Y(h).toFixed(1); }
  svg.append(mk('path', { d, style: 'fill:none;stroke:var(--accent);stroke-width:2.5' }));
  const txt = (x, y, s, anchor = 'middle') => { const t = mk('text', { x, y, 'text-anchor': anchor, style: 'fill:var(--muted);font-size:11px' }); t.textContent = s; svg.append(t); return t; };
  txt(30, 140, 'always tails', 'start'); txt(165, 140, 'fair'); txt(300, 140, 'always heads', 'end');
  txt(26, 24, '1 bit', 'end'); txt(26, 128, '0', 'end');
  const dot = mk('circle', { r: 6, style: 'fill:var(--accent);stroke:var(--surface);stroke-width:2' });
  svg.append(dot);
  const coinOut = el('div', 'ent-big');
  const cH = el('div', 'ent-num'); const cS = el('div', 'ent-num');
  coinOut.append(cH, cS);
  const flipRow = el('div', 'row');
  const flipBtn = el('button', 'btn', 'Flip 60 times');
  flipRow.append(flipBtn);
  const seq = el('div', 'mono ent-seq ent-small');
  const dieNote = el('p', 'muted ent-small', 'For comparison: a fair six-sided die gives log2(6) = 2.58 bits per roll, and a fair pick from 26 letters gives 4.70 bits. More equally likely outcomes means more surprise.');
  coinPanel.append(coinLabel, slider, svg, coinOut, flipRow, seq, dieNote);

  box.append(stepCard, nav, tabs, textPanel, coinPanel);
  root.append(box);

  function setNum(node, value, label) {
    node.textContent = '';
    const b = el('b', '', value); const s = el('span', '', label); node.append(b, s);
  }

  function renderText() {
    const s = ta.value;
    const a = analyse(s);
    if (!a.n) {
      setNum(nH, '-', 'bits per character (letter counts)');
      setNum(nC, '-', 'bits per character, knowing the previous one');
      [barAscii, barHuff, barH].forEach(b => { b.f.style.width = '0%'; b.em.textContent = ''; });
      cmpNote.textContent = ''; freqTitle.textContent = ''; freq.textContent = '';
      return;
    }
    setNum(nH, fmt(a.H), 'bits per character (letter counts)');
    setNum(nC, a.Hc == null ? '-' : fmt(a.Hc), 'bits per character, knowing the previous one');
    const ascii = a.n * 8, lim = a.n * a.H;
    const w = v => Math.max(0, Math.min(100, (v / ascii) * 100)) + '%';
    barAscii.f.style.width = '100%'; barAscii.em.textContent = `${ascii} bits`;
    barHuff.f.style.width = w(a.huff); barHuff.em.textContent = `${a.huff} bits`;
    barH.f.style.width = w(lim); barH.em.textContent = `${Math.ceil(lim - 1e-9)} bits`;
    const pct = Math.round((lim / ascii) * 100);
    let note = `${a.n} characters, ${a.distinct} different. Counting letters alone, the best possible code needs about ${pct}% of the ASCII size. "Real code" is an actual Huffman code built from these counts.`;
    if (a.n < 300 && a.Hc != null) note += ' The "previous letter" figure is optimistic on short text: with few examples, every pair looks predictable.';
    cmpNote.textContent = note;
    freqTitle.textContent = 'Letter frequencies (with the surprise of each, in bits: rare letters are more surprising)';
    freq.textContent = '';
    const top = a.freq.slice(0, 30), max = top[0][1];
    for (const [c, k] of top) {
      const p = k / a.n;
      const cell = el('div', 'mono', show(c));
      const t = el('div', 'ent-track'); const f = el('div', 'ent-fill');
      f.style.background = 'var(--accent)'; f.style.width = (k / max) * 100 + '%'; t.append(f);
      const info = el('div', 'muted', `${k}x · ${fmt(-Math.log2(p), 1)} bits`);
      freq.append(cell, t, info);
    }
    if (a.freq.length > 30) freq.append(el('div'), el('div', 'muted', `+ ${a.freq.length - 30} more`), el('div'));
  }

  function renderCoin() {
    const p = Number(slider.value) / 100;
    const h = p === 0 || p === 1 ? 0 : -p * Math.log2(p) - (1 - p) * Math.log2(1 - p);
    coinLabel.textContent = `Chance of heads: ${Math.round(p * 100)}%`;
    dot.setAttribute('cx', X(p)); dot.setAttribute('cy', Y(h));
    setNum(cH, fmt(h), 'bits per flip');
    setNum(cS, String(Math.ceil(h * 100 - 1e-9)), 'bits to send 100 flips (ideal code)');
  }

  function flip() {
    const p = Number(slider.value) / 100;
    let s = '';
    for (let i = 0; i < 60; i++) s += Math.random() < p ? 'H' : 'T';
    seq.textContent = s;
  }

  function setPreset(k) {
    if (k === 'same') ta.value = 'a'.repeat(24);
    else if (k === 'alt') ta.value = 'ab'.repeat(12);
    else if (k === 'rand') { randText = randomLetters(240); ta.value = randText; }
    else if (k === 'eng') ta.value = ENGLISH;
    renderText();
  }

  function setMode(m) {
    mode = m;
    textPanel.style.display = m === 'text' ? '' : 'none';
    coinPanel.style.display = m === 'coin' ? '' : 'none';
    tabText.setAttribute('aria-pressed', String(m === 'text'));
    tabCoin.setAttribute('aria-pressed', String(m === 'coin'));
    if (m === 'coin') renderCoin();
  }

  function goStep(i) {
    stepIdx = Math.max(0, Math.min(STEPS.length - 1, i));
    const st = STEPS[stepIdx];
    stepH.textContent = st.title;
    stepP.textContent = ''; stepP.append(md(st.text));
    back.disabled = stepIdx === 0;
    next.textContent = stepIdx === STEPS.length - 1 ? 'Start again' : 'Next';
    stepCount.textContent = '';
    if (st.preset === 'coin') { setMode('coin'); slider.value = '50'; renderCoin(); seq.textContent = ''; done(); }
    else { setMode('text'); setPreset(st.preset); }
  }

  const onNext = () => goStep(stepIdx === STEPS.length - 1 ? 0 : stepIdx + 1);
  const onBack = () => goStep(stepIdx - 1);
  const onPreset = e => { const b = e.target.closest('button'); if (b && b.dataset.k) setPreset(b.dataset.k); };
  const onInput = () => renderText();
  const onSlide = () => { renderCoin(); seq.textContent = ''; };
  const onTabText = () => setMode('text');
  const onTabCoin = () => { setMode('coin'); done(); };

  next.addEventListener('click', onNext);
  back.addEventListener('click', onBack);
  presets.addEventListener('click', onPreset);
  ta.addEventListener('input', onInput);
  slider.addEventListener('input', onSlide);
  flipBtn.addEventListener('click', flip);
  tabText.addEventListener('click', onTabText);
  tabCoin.addEventListener('click', onTabCoin);

  goStep(0);

  return () => {
    next.removeEventListener('click', onNext);
    back.removeEventListener('click', onBack);
    presets.removeEventListener('click', onPreset);
    ta.removeEventListener('input', onInput);
    slider.removeEventListener('input', onSlide);
    flipBtn.removeEventListener('click', flip);
    tabText.removeEventListener('click', onTabText);
    tabCoin.removeEventListener('click', onTabCoin);
    box.remove();
  };
}
