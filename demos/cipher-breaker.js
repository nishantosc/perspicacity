// Cipher breaker: crack Caesar and Vigenere ciphers with frequency analysis. Six messages, rising difficulty.
export const meta = { id: 'cipher-breaker', title: 'Cipher breaker' };

const RM = () => document.documentElement.classList.contains('reduce-motion');
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
// English letter frequencies (percent), A..Z
const ENG = [8.2, 1.5, 2.8, 4.3, 12.7, 2.2, 2.0, 6.1, 7.0, 0.15, 0.77, 4.0, 2.4, 6.7, 7.5, 1.9, 0.095, 6.0, 6.3, 9.1, 2.8, 0.98, 2.4, 0.15, 2.0, 0.074];
const COLS = ['var(--accent)', 'var(--good)', 'var(--warn)', 'var(--bad)', 'var(--text)', 'var(--muted)', 'var(--accent)', 'var(--good)'];
const HISCORE = 'perspicacity.hiscore.cipher-breaker';

const LEVELS = [
  { type: 'caesar', key: 'D', title: 'Warm-up: a note passed in class',
    intro: 'A Caesar cipher shifts every letter by the same amount. Turn the dial until the message makes sense.',
    text: 'MEET ME BY THE OLD OAK TREE AT MIDNIGHT. BRING SNACKS.' },
  { type: 'caesar', key: 'N', title: 'The emperor\'s favourite trick',
    intro: 'Longer message, bigger shift. Look at the chart: the dashed outline is normal English. Slide it until the shapes line up.',
    text: 'JULIUS CAESAR SHIFTED EVERY LETTER BY THREE. HIS NEPHEW AUGUSTUS USED A SHIFT OF ONE. NEITHER WOULD SURVIVE A BORED TEENAGER WITH A PENCIL.' },
  { type: 'caesar', key: 'T', title: 'Al-Kindi\'s fingerprint',
    intro: 'No clues this time. In English, E is the most common letter by far. Find the tallest bar.',
    text: 'IN THE NINTH CENTURY THE ARAB SCHOLAR AL KINDI NOTICED THAT EVERY LANGUAGE LEAVES A FINGERPRINT. COUNT THE LETTERS, FIND THE MOST COMMON ONE, AND THE SECRET FALLS APART.' },
  { type: 'vig', key: 'CAT', known: true, title: 'Vigenere: three dials at once',
    intro: 'Vigenere uses a keyword: letter 1 gets the first key shift, letter 2 the second, and so on, repeating. The key has 3 letters, so this is really 3 Caesar ciphers woven together. Crack each column.',
    text: 'THE VIGENERE CIPHER USES A WHOLE WORD AS THE KEY. EACH LETTER OF THE KEY GIVES A DIFFERENT SHIFT, SO THE SAME PLAIN LETTER CAN TURN INTO SEVERAL DIFFERENT CIPHER LETTERS. FOR CENTURIES PEOPLE CALLED IT THE INDECIPHERABLE CIPHER.' },
  { type: 'vig', key: 'LEMON', title: 'Kasiski\'s revenge',
    intro: 'Key length unknown. The bars over the length buttons measure how "English-like" the columns look for each guess (the index of coincidence). The right length makes every column look like a plain Caesar cipher.',
    text: 'IN EIGHTEEN SIXTY THREE A PRUSSIAN OFFICER NAMED FRIEDRICH KASISKI PUBLISHED THE TRICK. REPEATED CHUNKS OF CIPHERTEXT GIVE AWAY THE LENGTH OF THE KEY. ONCE YOU KNOW THE LENGTH, THE MESSAGE SPLITS INTO SEVERAL SIMPLE CAESAR CIPHERS, AND EACH ONE BREAKS LIKE THE ONES YOU ALREADY CRACKED.' },
  { type: 'vig', key: 'PUZZLE', title: 'The final boss',
    intro: 'A longer key, no help. Find the length, then crack each column. Tip: once a few words appear, you can often guess the rest.',
    text: 'WELL DONE, CODEBREAKER. THIS WAS THE HARDEST ONE, WITH A SIX LETTER KEY AND NO HELP. THE SAME TWO IDEAS DID ALL THE WORK: PATTERNS IN THE LANGUAGE AND PATTERNS IN THE KEY. MODERN CIPHERS ARE DESIGNED SO THAT THEIR OUTPUT HAS NO PATTERNS AT ALL, WHICH IS WHY NOBODY CRACKS THEM WITH A BAR CHART.' },
];

const idx = c => A.indexOf(c);
function encrypt(text, key) {
  let j = 0;
  return text.replace(/[A-Z]/g, c => A[(idx(c) + idx(key[j++ % key.length])) % 26]);
}
function decrypt(text, shifts) {
  let j = 0;
  return text.replace(/[A-Z]/g, c => A[(idx(c) - shifts[j++ % shifts.length] + 26) % 26]);
}
const letters = t => t.replace(/[^A-Z]/g, '');
function column(t, L, k) { let s = ''; for (let i = k; i < t.length; i += L) s += t[i]; return s; }
function counts(s) { const c = new Array(26).fill(0); for (const ch of s) c[idx(ch)]++; return c; }
function ic(s) { const c = counts(s), n = s.length; if (n < 2) return 0; return c.reduce((a, x) => a + x * (x - 1), 0) / (n * (n - 1)); }
function avgIC(t, L) { let s = 0; for (let k = 0; k < L; k++) s += ic(column(t, L, k)); return s / L; }
function bestShift(s) {
  const c = counts(s), n = s.length || 1;
  let best = 0, bestV = Infinity;
  for (let sh = 0; sh < 26; sh++) {
    let chi = 0;
    for (let p = 0; p < 26; p++) { const e = ENG[p] / 100 * n, o = c[(p + sh) % 26]; chi += (o - e) * (o - e) / e; }
    if (chi < bestV) { bestV = chi; best = sh; }
  }
  return best;
}

const CSS = `
.cb .cb-top{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.cb .cb-pill{font-size:.78rem;padding:.15rem .6rem;border-radius:999px;background:var(--surface-2);font-variant-numeric:tabular-nums}
.cb .cb-pill.acc{background:var(--accent-soft);color:var(--accent);font-weight:600}
.cb .cb-intro{background:var(--surface-2);border-radius:var(--radius);padding:.6rem .85rem;font-size:.9rem}
.cb .cb-intro h3{margin:0 0 .2rem;font-size:1rem}
.cb .cb-intro p{margin:0}
.cb .cb-text{font-family:var(--mono);font-size:.86rem;line-height:1.5;word-break:break-word;padding:.55rem .7rem;border-radius:10px;border:1px solid var(--border);background:var(--surface)}
.cb .cb-text.plain{font-weight:600;font-size:.92rem;transition:background .3s,border-color .3s}
.cb .cb-text.win{border-color:var(--good);background:color-mix(in srgb,var(--good) 12%,var(--surface));animation:cb-pop .55s ease}
.cb .cb-lab{font-size:.75rem;color:var(--muted);margin-bottom:-.5rem}
.cb .cb-chart{display:grid;grid-template-columns:repeat(26,1fr);gap:1px;align-items:end;height:110px;border-bottom:1px solid var(--border);position:relative}
.cb .cb-col{position:relative;height:100%;display:flex;align-items:flex-end;justify-content:center}
.cb .cb-bar{width:78%;background:var(--accent);border-radius:3px 3px 0 0;transition:height .25s}
.cb .cb-eng{position:absolute;bottom:0;left:4%;right:4%;border:1.5px dashed var(--text);border-bottom:0;border-radius:3px 3px 0 0;opacity:.55;transition:height .25s}
.cb .cb-col.hl .cb-bar{background:var(--warn)}
.cb .cb-axis{display:grid;grid-template-columns:repeat(26,1fr);gap:1px;font-family:var(--mono);font-size:.62rem;text-align:center;line-height:1.25}
.cb .cb-axis span{display:block}
.cb .cb-axis .p{color:var(--accent);font-weight:700}
.cb .cb-dial{display:flex;align-items:center;justify-content:center;gap:.6rem}
.cb .cb-dial .btn{min-width:52px;font-size:1.2rem}
.cb .cb-key{min-width:4.5rem;text-align:center}
.cb .cb-key b{display:block;font-family:var(--mono);font-size:2rem;line-height:1.1;color:var(--accent)}
.cb .cb-key small{color:var(--muted);font-size:.72rem}
.cb .cb-key.spin b{animation:cb-spin .25s ease}
.cb .cb-tiles{display:flex;gap:.3rem;flex-wrap:wrap;justify-content:center}
.cb .cb-tile{min-width:44px;min-height:48px;border-radius:10px;border:2px solid var(--border);background:var(--surface);font:inherit;font-family:var(--mono);font-size:1.15rem;font-weight:700;color:var(--text);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1;touch-action:manipulation}
.cb .cb-tile small{font-size:.58rem;font-weight:400;color:var(--muted);margin-top:.2rem}
.cb .cb-tile.sel{box-shadow:0 0 0 3px var(--accent-soft)}
.cb .cb-lens{display:flex;gap:.2rem;flex-wrap:wrap;justify-content:center;align-items:flex-end}
.cb .cb-len{display:flex;flex-direction:column;align-items:center;gap:.2rem}
.cb .cb-len i{display:block;width:26px;background:var(--accent);border-radius:3px 3px 0 0;opacity:.75;transition:height .3s}
.cb .cb-len .btn{min-width:34px;padding:.3rem .2rem}
.cb .cb-len .btn.on{background:var(--accent);color:#fff;border-color:var(--accent)}
.cb .cb-win{border:2px solid var(--good);border-radius:var(--radius);padding:.8rem;text-align:center;animation:cb-pop .5s ease}
.cb .cb-win h3{margin:.1rem 0}
.cb .cb-win .big{font-size:1.8rem;font-weight:700;color:var(--good);font-variant-numeric:tabular-nums}
.cb .cb-small{font-size:.82rem}
.cb .cb-ul{margin:.3rem 0 0;padding-left:1.1rem;text-align:left;font-size:.88rem}
.cb .cb-ul li{margin:.25rem 0}
@keyframes cb-pop{0%{transform:scale(.94)}60%{transform:scale(1.03)}100%{transform:scale(1)}}
@keyframes cb-spin{0%{transform:translateY(-30%);opacity:.2}100%{transform:none;opacity:1}}
`;

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

export function mount(root, ctx = {}) {
  const box = el('div', 'cb stack');
  const style = el('style'); style.textContent = CSS; box.append(style);
  const top = el('div', 'cb-top');
  const body = el('div', 'stack');
  box.append(top, body);
  root.append(box);

  let alive = true, finished = false, level = 0, score = 0, hints = 0, totalHints = 0;
  let startT = 0, solved = false, gaveUp = false, levelScore = 0;
  let shifts = [0], L = 1, sel = 0, cipher = '', cLetters = '';
  let hiscore = 0;
  try { hiscore = Number(localStorage.getItem(HISCORE)) || 0; } catch (e) { /* storage unavailable */ }

  const pills = { lvl: el('span', 'cb-pill acc'), score: el('span', 'cb-pill'), time: el('span', 'cb-pill'), hint: el('span', 'cb-pill') };
  top.append(pills.lvl, pills.score, pills.time, pills.hint);

  const secs = () => Math.floor((performance.now() - startT) / 1000);
  const fmtT = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  function drawTop() {
    pills.lvl.textContent = level < LEVELS.length ? `Message ${level + 1}/${LEVELS.length}` : 'All cracked';
    pills.score.textContent = `Score ${score}`;
    pills.time.textContent = level < LEVELS.length ? `Time ${fmtT(solved ? frozenT : secs())}` : `Best ${Math.max(hiscore, score)}`;
    pills.hint.textContent = `Hints ${level < LEVELS.length ? hints : totalHints}`;
  }
  let frozenT = 0;

  // ---------- level setup
  let refs = {};
  function startLevel(n) {
    level = n; hints = 0; solved = false; gaveUp = false; sel = 0;
    const lv = LEVELS[n];
    cipher = encrypt(lv.text, lv.key);
    cLetters = letters(cipher);
    L = lv.type === 'caesar' ? 1 : lv.known ? lv.key.length : 1;
    shifts = new Array(L).fill(0);
    startT = performance.now();
    build();
  }

  function build() {
    const lv = LEVELS[level];
    body.textContent = '';
    refs = {};
    const intro = el('div', 'cb-intro');
    intro.append(el('h3', '', lv.title), el('p', '', lv.intro));
    body.append(intro);
    body.append(el('div', 'cb-lab', 'Intercepted ciphertext'));
    body.append(el('div', 'cb-text', cipher));
    body.append(el('div', 'cb-lab', 'Your decryption'));
    refs.plain = el('div', 'cb-text plain'); body.append(refs.plain);

    if (lv.type === 'vig') {
      if (!lv.known) {
        body.append(el('div', 'cb-lab', 'Key length guess (bar = how English-like each column is)'));
        refs.lens = el('div', 'cb-lens'); body.append(refs.lens);
      } else body.append(el('div', 'cb-lab', 'Key letters: tap one to work on its column'));
      refs.tiles = el('div', 'cb-tiles'); body.append(refs.tiles);
    }
    refs.chartLab = el('div', 'cb-lab'); body.append(refs.chartLab);
    refs.chart = el('div', 'cb-chart'); refs.axis = el('div', 'cb-axis');
    refs.bars = []; refs.engs = []; refs.cols = []; refs.ax = [];
    for (let i = 0; i < 26; i++) {
      const c = el('div', 'cb-col'), b = el('div', 'cb-bar'), e = el('div', 'cb-eng');
      c.append(b, e); refs.chart.append(c); refs.bars.push(b); refs.engs.push(e); refs.cols.push(c);
      const ax = el('div'); const s1 = el('span', '', A[i]), s2 = el('span', 'p', '');
      ax.append(s1, s2); refs.axis.append(ax); refs.ax.push(s2);
    }
    body.append(refs.chart, refs.axis);
    body.append(el('div', 'muted cb-small', 'Solid bars: letters in the ciphertext (top axis). Dashed outline: how often the letter it decrypts to (coloured, below) appears in normal English. When the shapes match, you have the key.'));

    refs.dial = el('div', 'cb-dial');
    const minus = el('button', 'btn', '◀'); minus.dataset.act = 'minus'; minus.setAttribute('aria-label', 'Shift back');
    const plus = el('button', 'btn', '▶'); plus.dataset.act = 'plus'; plus.setAttribute('aria-label', 'Shift forward');
    refs.key = el('div', 'cb-key'); refs.keyB = el('b'); refs.keySm = el('small'); refs.key.append(refs.keyB, refs.keySm);
    refs.dial.append(minus, refs.key, plus);
    refs.slider = el('input', 'slider'); refs.slider.type = 'range'; refs.slider.min = '0'; refs.slider.max = '25'; refs.slider.step = '1';
    refs.slider.setAttribute('aria-label', 'Shift');
    body.append(refs.dial, refs.slider);

    const row = el('div', 'row');
    refs.hintBtn = el('button', 'btn', 'Hint (-200)'); refs.hintBtn.dataset.act = 'hint';
    refs.give = el('button', 'btn ghost', 'Give up and reveal'); refs.give.dataset.act = 'give';
    row.append(refs.hintBtn, refs.give);
    refs.hintText = el('div', 'muted cb-small');
    body.append(row, refs.hintText);
    refs.win = el('div'); body.append(refs.win);
    update();
  }

  function update(spin) {
    const lv = LEVELS[level];
    if (!refs.plain) return;
    const plain = decrypt(cipher, shifts);
    // colour letters by key column for Vigenere
    refs.plain.textContent = '';
    if (lv.type === 'vig' && L > 1) {
      let j = 0;
      for (const ch of plain) {
        if (/[A-Z]/.test(ch)) { const s = el('span', '', ch); s.style.color = COLS[j % L % COLS.length]; if (j % L === sel) s.style.textDecoration = 'underline'; refs.plain.append(s); j++; }
        else refs.plain.append(document.createTextNode(ch));
      }
    } else refs.plain.textContent = plain;

    // key length buttons with IC bars
    if (refs.lens) {
      refs.lens.textContent = '';
      for (let k = 1; k <= 8; k++) {
        const w = el('div', 'cb-len');
        const v = avgIC(cLetters, k);
        const bar = el('i'); bar.style.height = Math.max(3, Math.min(46, (v - 0.035) / (0.072 - 0.035) * 46)) + 'px';
        if (hintLen && k === lv.key.length) bar.style.background = 'var(--good)';
        const b = el('button', 'btn' + (k === L ? ' on' : ''), String(k)); b.dataset.len = String(k);
        w.append(bar, b); refs.lens.append(w);
      }
    }
    if (refs.tiles) {
      refs.tiles.textContent = '';
      for (let k = 0; k < L; k++) {
        const t = el('button', 'cb-tile' + (k === sel ? ' sel' : ''));
        t.dataset.col = String(k);
        t.style.borderColor = k === sel ? COLS[k % COLS.length] : 'var(--border)';
        t.append(document.createTextNode(A[shifts[k]]), el('small', '', 'col ' + (k + 1)));
        refs.tiles.append(t);
      }
    }
    // chart for the selected column
    const col = L > 1 ? column(cLetters, L, sel) : cLetters;
    const c = counts(col), n = col.length || 1;
    const max = Math.max(...c.map(x => x / n * 100), 13);
    const sh = shifts[sel];
    const top = c.indexOf(Math.max(...c));
    for (let i = 0; i < 26; i++) {
      refs.bars[i].style.height = (c[i] / n * 100 / max * 100) + '%';
      refs.bars[i].style.background = L > 1 ? COLS[sel % COLS.length] : '';
      const p = (i - sh + 26) % 26;
      refs.engs[i].style.height = (ENG[p] / max * 100) + '%';
      refs.ax[i].textContent = A[p].toLowerCase();
      refs.cols[i].classList.toggle('hl', !!hintTop && i === top);
    }
    refs.chartLab.textContent = L > 1 ? `Column ${sel + 1} of ${L}: every ${ordinal(L)} letter starting from letter ${sel + 1} (${col.length} letters)` : `Letter counts in the ciphertext (${col.length} letters)`;
    refs.keyB.textContent = A[sh];
    refs.keySm.textContent = `shift ${sh}${L > 1 ? ', col ' + (sel + 1) : ''}`;
    if (spin && !RM()) { refs.key.classList.remove('spin'); void refs.key.offsetWidth; refs.key.classList.add('spin'); }
    refs.slider.value = String(sh);
    drawTop();
    if (!solved && plain === lv.text) win();
  }
  const ordinal = n => n === 2 ? '2nd' : n === 3 ? '3rd' : n + 'th';
  let hintTop = false, hintLen = false;

  function win() {
    solved = true;
    frozenT = secs();
    levelScore = gaveUp ? 0 : Math.max(100, 1000 - frozenT * 4 - hints * 200);
    score += levelScore; totalHints += hints;
    refs.plain.classList.add('win');
    refs.dial.style.display = 'none'; refs.slider.style.display = 'none';
    refs.hintBtn.disabled = true; refs.give.disabled = true;
    const w = el('div', 'cb-win');
    const lv = LEVELS[level];
    w.append(el('div', 'muted cb-small', gaveUp ? 'Revealed' : 'Cracked!'),
      el('div', 'big', gaveUp ? '+0' : '+' + levelScore),
      el('div', 'cb-small', gaveUp ? `The key was ${lv.key}.` : `Key ${lv.key} found in ${fmtT(frozenT)} with ${hints} hint${hints === 1 ? '' : 's'}.`));
    const b = el('button', 'btn primary', level + 1 < LEVELS.length ? 'Next message' : 'See your result');
    b.dataset.act = 'next'; b.style.marginTop = '.5rem';
    w.append(b);
    refs.win.append(w);
    drawTop();
    if (!RM()) w.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function endScreen() {
    level = LEVELS.length;
    const best = Math.max(hiscore, score);
    if (score > hiscore) { try { localStorage.setItem(HISCORE, String(score)); } catch (e) { /* ignore */ } }
    body.textContent = '';
    const w = el('div', 'cb-win');
    w.append(el('div', 'muted cb-small', 'All six messages cracked'), el('div', 'big', String(score)),
      el('div', 'cb-small', score >= hiscore && score > 0 ? 'New best score!' : `Best: ${best}`));
    body.append(w);
    const card = el('div', 'cb-intro');
    card.append(el('h3', '', 'So why can\'t you do this to modern encryption?'));
    // a flat chart from a pseudo-random stream, standing in for AES output
    let x = 2463534242; const r = [];
    for (let i = 0; i < 2600; i++) { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; r.push(A[x % 26]); }
    const c = counts(r), max = Math.max(...c);
    const chart = el('div', 'cb-chart'); chart.style.height = '60px'; chart.style.margin = '.5rem 0';
    c.forEach(v => { const col = el('div', 'cb-col'), b = el('div', 'cb-bar'); b.style.height = (v / max * 100) + '%'; b.style.background = 'var(--muted)'; col.append(b); chart.append(col); });
    card.append(el('p', 'cb-small', 'Letter counts of ciphertext from a modern-style cipher (simulated): flat. No tall E, nothing to slide into place.'), chart);
    const ul = el('ul', 'cb-ul');
    [
      'No fingerprint: AES scrambles whole 16-byte blocks through many rounds, so one changed input bit flips about half the output bits. The output looks like random noise, so frequency analysis has nothing to grab.',
      'No short cuts by brute force either: a Caesar key has 26 options and you just tried them with a dial. A 128-bit AES key has about 3.4 x 10^38. Checking a billion billion per second would still take far longer than the age of the universe.',
      'RSA is different again: it rests on a maths problem (factoring the product of two huge primes) that nobody knows how to solve quickly.',
      'And the method is public. Since Kerckhoffs in the 1880s, the rule is: the whole design can be known, only the key is secret. Vigenere broke that rule the moment someone spotted its pattern.',
    ].forEach(t => ul.append(el('li', '', t)));
    card.append(ul);
    body.append(card);
    const again = el('button', 'btn', 'Play again'); again.dataset.act = 'again';
    body.append(again);
    drawTop();
    if (!finished) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } }
  }

  function setShift(v) { shifts[sel] = (v + 26) % 26; update(true); }

  const onClick = e => {
    const b = e.target.closest('button');
    if (!b || !box.contains(b)) return;
    const lv = LEVELS[level];
    if (b.dataset.len) {
      const k = Number(b.dataset.len);
      if (k !== L) { L = k; shifts = new Array(L).fill(0); sel = 0; update(); }
      return;
    }
    if (b.dataset.col) { sel = Number(b.dataset.col); update(); return; }
    const act = b.dataset.act;
    if (act === 'minus' && !solved) setShift(shifts[sel] - 1);
    else if (act === 'plus' && !solved) setShift(shifts[sel] + 1);
    else if (act === 'hint' && !solved) giveHint(lv);
    else if (act === 'give' && !solved) {
      gaveUp = true; L = lv.key.length; shifts = [...lv.key].map(idx); sel = 0; update();
    } else if (act === 'next') {
      hintTop = false; hintLen = false;
      if (level + 1 < LEVELS.length) startLevel(level + 1); else endScreen();
      if (!RM()) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } else if (act === 'again') { score = 0; totalHints = 0; hintTop = false; hintLen = false; try { hiscore = Number(localStorage.getItem(HISCORE)) || 0; } catch (er) { /* ignore */ } startLevel(0); }
  };

  function giveHint(lv) {
    hints++;
    if (lv.type === 'vig' && !lv.known && L !== lv.key.length) {
      hintLen = true;
      refs.hintText.textContent = `The right key length is highlighted in green: ${lv.key.length}. Notice its multiples score high too, because they split the text into the same Caesar columns again.`;
    } else if (!hintTop) {
      hintTop = true;
      const col = L > 1 ? column(cLetters, L, sel) : cLetters;
      const c = counts(col), t = c.indexOf(Math.max(...c));
      refs.hintText.textContent = `The tallest bar (highlighted) is ${A[t]}. If it stands for E, the shift is ${A[t]} minus E = ${(t - 4 + 26) % 26}.`;
    } else {
      const col = L > 1 ? column(cLetters, L, sel) : cLetters;
      shifts[sel] = bestShift(col);
      refs.hintText.textContent = `Best statistical match for ${L > 1 ? 'column ' + (sel + 1) : 'the shift'}: ${A[shifts[sel]]}. (Computed by comparing every shift against English letter frequencies.)`;
    }
    update(true);
  }

  const onInput = e => { if (e.target === refs.slider && !solved) setShift(Number(refs.slider.value)); };
  box.addEventListener('click', onClick);
  box.addEventListener('input', onInput);
  const tick = setInterval(() => { if (alive && !solved && level < LEVELS.length) drawTop(); }, 500);

  startLevel(0);

  return () => {
    alive = false;
    clearInterval(tick);
    box.removeEventListener('click', onClick);
    box.removeEventListener('input', onInput);
    box.remove();
  };
}
