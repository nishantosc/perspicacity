// Binary bits: an arcade game. Flip 8 switches to hit decimal, hex and negative targets against the clock,
// then predict what an 8-bit counter really stores when it overflows.
export const meta = { id: 'binary-bits', title: 'Binary bits arcade' };

const RM = () => document.documentElement.classList.contains('reduce-motion');
const HISCORE = 'perspicacity.hiscore.binary-bits';
const LIVES = 3;

const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const hex2 = n => '0x' + n.toString(16).toUpperCase().padStart(2, '0');
const signed = n => (n & 128 ? n - 256 : n);
const bin8 = n => n.toString(2).padStart(8, '0');

const OVERFLOW = [
  { q: '127 + 1', mode: 'signed', ans: 128, note: '01111111 + 1 = 10000000. In a signed byte the top bit is worth -128, so your counter jumps from 127 straight to -128. A 32-bit version of this pushed YouTube to upgrade its view counter when Gangnam Style passed 2,147,483,647 views.' },
  { q: '255 + 1', mode: 'unsigned', ans: 0, note: '11111111 + 1 = 1 00000000: nine bits! The ninth bit has nowhere to live, so it falls off and the byte reads 0. Like a car odometer rolling over.' },
  { q: '-128 - 1', mode: 'signed', ans: 127, note: '10000000 - 1 = 01111111. Going below the smallest value wraps round to the largest: -128 minus 1 is +127.' },
  { q: '200 + 100', mode: 'unsigned', ans: 44, note: '300 needs 9 bits (1 00101100). Drop the ninth bit (worth 256) and you get 300 - 256 = 44.' },
  { q: '100 + 100', mode: 'signed', ans: 200, note: '100 + 100 = 200 = 11001000, but a signed byte reads that top bit as -128: -128 + 72 = -56. Two positives added up to a negative. Real bugs, and at least one lost rocket (Ariane 5), came from numbers overflowing their fixed width.' },
];

const STAGES = [
  { id: 'dec', name: 'Decimal', count: 6, time: 13, intro: 'Each switch is worth double the one to its right: 1, 2, 4, 8 ... 128. Flip switches so they add up to the target number. Faster hits score more, and hits in a row build your combo.' },
  { id: 'hex', name: 'Hex', count: 6, time: 13, intro: 'Hexadecimal packs 4 bits into one digit: 0-9, then A=10 up to F=15. So 0xB7 is B (1011) then 7 (0111). Work on each half of the byte separately.' },
  { id: 'neg', name: 'Negatives', count: 6, time: 16, intro: 'Two\'s complement: in a signed byte the leftmost switch is worth -128 instead of +128. So -1 is 11111111 (-128 + 127). Trick: to make -x, take x, flip every bit, then add 1.' },
  { id: 'ovf', name: 'Overflow', count: OVERFLOW.length, time: 30, intro: 'A byte only has 8 switches. What happens when the answer needs a ninth? Set the bits to what the computer would actually store, then press Lock in. No live readout this time: think it through.' },
];

const CSS = `
.bb{position:relative}
.bb .bb-hud{display:flex;justify-content:space-between;align-items:center;gap:.5rem;flex-wrap:wrap}
.bb .bb-score{font-size:1.4rem;font-weight:700;font-variant-numeric:tabular-nums}
.bb .bb-combo{font-size:.85rem;font-weight:700;color:var(--warn);min-width:4.5rem;text-align:center;transition:transform .15s}
.bb .bb-combo.bump{transform:scale(1.35)}
.bb .bb-lives{display:flex;gap:.25rem}
.bb .bb-lives i{width:.85rem;height:.85rem;border-radius:50%;background:var(--bad);display:inline-block;transition:opacity .3s,transform .3s}
.bb .bb-lives i.gone{opacity:.18;transform:scale(.7)}
.bb .bb-stage{font-size:.8rem;color:var(--muted);text-align:center}
.bb .bb-target{position:relative;text-align:center;padding:.5rem;border-radius:var(--radius);background:var(--surface-2)}
.bb .bb-target .lab{font-size:.75rem;color:var(--muted)}
.bb .bb-target .num{font-family:var(--mono);font-size:2.6rem;font-weight:700;line-height:1.15;color:var(--accent)}
.bb .bb-target.hit{animation:bb-hit .45s ease}
.bb .bb-time{height:8px;background:var(--surface);border-radius:99px;overflow:hidden;margin-top:.4rem}
.bb .bb-time div{height:100%;background:var(--accent);border-radius:99px}
.bb .bb-time div.low{background:var(--bad)}
.bb .bb-bits{display:grid;grid-template-columns:repeat(8,1fr);gap:4px}
.bb .bb-bits.hexmode{column-gap:4px}
.bb .bb-bit{min-height:72px;border-radius:10px;border:2px solid var(--border);background:var(--surface);color:var(--muted);font:inherit;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.15rem;padding:0;touch-action:manipulation;user-select:none;-webkit-user-select:none;transition:background .12s,border-color .12s,transform .08s}
.bb .bb-bit b{font-family:var(--mono);font-size:1.6rem;line-height:1}
.bb .bb-bit small{font-size:.62rem;font-variant-numeric:tabular-nums}
.bb .bb-bit.on{background:var(--accent);border-color:var(--accent);color:#fff}
.bb .bb-bit.on small{color:#fff;opacity:.85}
.bb .bb-bit.sign small{color:var(--bad);font-weight:700}
.bb .bb-bit.sign.on small{color:#fff}
.bb .bb-bit:active{transform:scale(.94)}
.bb .bb-bit.gap{margin-left:6px}
.bb .bb-nib{display:grid;grid-template-columns:1fr 1fr;gap:10px;text-align:center;font-family:var(--mono);font-size:.85rem;color:var(--muted)}
.bb .bb-read{text-align:center;font-family:var(--mono);font-size:.95rem;min-height:1.5rem}
.bb .bb-msg{text-align:center;font-size:.9rem;min-height:2.6rem}
.bb .bb-msg.good{color:var(--good)}.bb .bb-msg.bad{color:var(--bad)}
.bb .bb-panel{text-align:center;border:2px solid var(--accent);border-radius:var(--radius);padding:1rem;display:flex;flex-direction:column;gap:.5rem;align-items:center;animation:bb-in .35s ease}
.bb .bb-panel h3{margin:0}
.bb .bb-panel p{margin:0;font-size:.92rem}
.bb .bb-panel .big{font-size:2.2rem;font-weight:700;color:var(--accent);font-variant-numeric:tabular-nums}
.bb .bb-note{border-left:4px solid var(--warn);background:var(--surface-2);border-radius:10px;padding:.5rem .75rem;font-size:.88rem;text-align:left}
.bb .bb-float{position:absolute;left:50%;top:30%;transform:translateX(-50%);font-weight:800;font-size:1.3rem;color:var(--good);pointer-events:none;animation:bb-float .8s ease-out forwards}
.bb.shake{animation:bb-shake .35s}
.bb .bb-small{font-size:.8rem}
@keyframes bb-hit{0%{background:color-mix(in srgb,var(--good) 40%,var(--surface-2))}100%{background:var(--surface-2)}}
@keyframes bb-float{0%{opacity:1;transform:translate(-50%,0) scale(1)}100%{opacity:0;transform:translate(-50%,-50px) scale(1.3)}}
@keyframes bb-shake{0%,100%{transform:none}20%{transform:translateX(-7px)}40%{transform:translateX(6px)}60%{transform:translateX(-4px)}80%{transform:translateX(3px)}}
@keyframes bb-in{from{opacity:0;transform:scale(.95)}}
`;

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

export function mount(root, ctx = {}) {
  const box = el('div', 'bb stack');
  const style = el('style'); style.textContent = CSS; box.append(style);
  const hud = el('div', 'bb-hud');
  const scoreEl = el('div', 'bb-score', '0'), comboEl = el('div', 'bb-combo'), livesEl = el('div', 'bb-lives');
  hud.append(scoreEl, comboEl, livesEl);
  const stageEl = el('div', 'bb-stage');
  const main = el('div', 'stack');
  box.append(hud, stageEl, main);
  root.append(box);

  let alive = true, doneCalled = false, raf = 0, lastT = 0;
  let state = 'title', stage = 0, idx = 0, score = 0, combo = 0, lives = LIVES, hits = 0;
  let bits = 0, target = 0, prompt = '', timeLeft = 0, timeMax = 1, touched = false, ovfOrder = [];
  let hiscore = 0;
  const timers = [];
  const later = (ms, fn) => { const t = setTimeout(() => { if (alive) fn(); }, ms); timers.push(t); };
  try { hiscore = Number(localStorage.getItem(HISCORE)) || 0; } catch (e) { /* storage unavailable */ }

  let refs = {};
  function drawHud() {
    scoreEl.textContent = String(score);
    comboEl.textContent = combo >= 2 ? `Combo x${Math.min(combo, 5)}` : '';
    livesEl.textContent = '';
    for (let i = 0; i < LIVES; i++) livesEl.append(el('i', i < lives ? '' : 'gone'));
    livesEl.setAttribute('aria-label', `${lives} lives left`);
  }
  function setStageLabel() {
    const S = STAGES[stage];
    stageEl.textContent = state === 'title' || state === 'over' || state === 'won' ? `High score: ${hiscore}` : `Stage ${stage + 1}/4: ${S.name}  |  ${Math.min(idx + 1, S.count)} of ${S.count}`;
  }

  // ---------- screens
  function titleScreen() {
    state = 'title'; main.textContent = '';
    const p = el('div', 'bb-panel');
    p.append(el('h3', '', 'Bit flipper'), el('p', '', 'Eight switches, one byte. Hit the target numbers before the timer runs out. Four stages: decimal, hex, negatives, then overflow. Three lives.'),
      el('p', 'muted bb-small', 'Keyboard: keys 1-8 flip switches (left to right), Enter locks in, 0 clears.'));
    const b = el('button', 'btn primary', 'Start'); b.dataset.act = 'start';
    p.append(b); main.append(p);
    drawHud(); setStageLabel();
  }
  function stageIntro() {
    state = 'intro'; main.textContent = '';
    const S = STAGES[stage];
    const p = el('div', 'bb-panel');
    p.append(el('div', 'muted bb-small', `Stage ${stage + 1} of 4`), el('h3', '', S.name), el('p', '', S.intro));
    const b = el('button', 'btn primary', 'Go'); b.dataset.act = 'go';
    p.append(b); main.append(p);
    setStageLabel();
  }
  function buildPlay() {
    main.textContent = '';
    const S = STAGES[stage];
    refs.target = el('div', 'bb-target');
    refs.lab = el('div', 'lab'); refs.num = el('div', 'num');
    const tb = el('div', 'bb-time'); refs.bar = el('div'); tb.append(refs.bar);
    refs.target.append(refs.lab, refs.num, tb);
    refs.bits = el('div', 'bb-bits');
    refs.btn = [];
    for (let i = 7; i >= 0; i--) {
      const b = el('button', 'bb-bit' + (i === 3 && S.id === 'hex' ? ' gap' : ''));
      b.dataset.bit = String(i);
      b.append(el('b', '', '0'), el('small', '', ''));
      refs.bits.append(b); refs.btn[i] = b;
    }
    refs.nib = el('div', 'bb-nib');
    refs.read = el('div', 'bb-read');
    refs.msg = el('div', 'bb-msg');
    const row = el('div', 'row'); row.style.justifyContent = 'center';
    const clr = el('button', 'btn', 'Clear'); clr.dataset.act = 'clear';
    row.append(clr);
    if (S.id === 'ovf') { const lock = el('button', 'btn primary', 'Lock in'); lock.dataset.act = 'lock'; row.append(lock); refs.lock = lock; }
    main.append(refs.target, refs.bits);
    if (S.id === 'hex') main.append(refs.nib);
    main.append(refs.read, row, refs.msg);
  }
  function drawBits() {
    const S = STAGES[stage];
    for (let i = 7; i >= 0; i--) {
      const b = refs.btn[i]; if (!b) continue;
      const on = !!(bits & (1 << i));
      b.classList.toggle('on', on);
      b.firstChild.textContent = on ? '1' : '0';
      const signedMode = S.id === 'neg' || (S.id === 'ovf' && OVERFLOW[ovfOrder[idx]] && OVERFLOW[ovfOrder[idx]].mode === 'signed');
      b.lastChild.textContent = i === 7 && signedMode ? '-128' : String(1 << i);
      b.classList.toggle('sign', i === 7 && signedMode);
      b.setAttribute('aria-label', `bit worth ${b.lastChild.textContent}, ${on ? 'on' : 'off'}`);
    }
    if (S.id === 'hex') {
      refs.nib.textContent = '';
      refs.nib.append(el('span', '', (bits >> 4).toString(16).toUpperCase()), el('span', '', (bits & 15).toString(16).toUpperCase()));
    }
    if (S.id === 'dec') refs.read.textContent = `${bin8(bits)} = ${bits}`;
    else if (S.id === 'hex') refs.read.textContent = `${bin8(bits)} = ${hex2(bits)}`;
    else if (S.id === 'neg') refs.read.textContent = `${bin8(bits)} = ${signed(bits)}`;
    else refs.read.textContent = `${bin8(bits)} = ?`;
  }

  function nextTarget() {
    const S = STAGES[stage];
    touched = false;
    if (S.id === 'dec') {
      const tiers = [[1, 15], [16, 63], [16, 127], [64, 255], [128, 255], [1, 255]];
      do target = rnd(...tiers[Math.min(idx, tiers.length - 1)]); while (target === bits);
      prompt = String(target); refs.lab.textContent = 'Make this number';
    } else if (S.id === 'hex') {
      do target = idx === 0 ? rnd(1, 15) * 16 : rnd(17, 255); while (target === bits);
      prompt = hex2(target); refs.lab.textContent = 'Make this hex byte';
    } else if (S.id === 'neg') {
      const pool = [-1, -128, -rnd(2, 16), -rnd(17, 64), -rnd(65, 127), -rnd(2, 127)];
      do target = (pool[idx % pool.length] + 256) & 255; while (target === bits);
      prompt = String(signed(target)); refs.lab.textContent = 'Make this signed number';
    } else {
      const O = OVERFLOW[ovfOrder[idx]];
      target = O.ans; prompt = `${O.q} = ?`;
      refs.lab.textContent = `8-bit ${O.mode} arithmetic: what does the byte hold?`;
      bits = 0;
    }
    refs.num.textContent = prompt;
    timeMax = timeLeft = Math.max(7, S.time - (S.id === 'ovf' ? 0 : Math.floor(idx / 2)));
    refs.msg.textContent = ''; refs.msg.className = 'bb-msg';
    drawBits(); setStageLabel();
    state = 'play';
    kick();
  }

  function floatText(t, col) {
    if (RM()) return;
    const f = el('div', 'bb-float', t); if (col) f.style.color = col;
    refs.target.append(f);
    later(820, () => f.remove());
  }
  function hit() {
    const S = STAGES[stage];
    combo++; hits++;
    const mult = Math.min(combo, 5);
    const pts = Math.round((100 + 100 * timeLeft / timeMax) * mult);
    score += pts;
    floatText(`+${pts}${mult > 1 ? ' x' + mult : ''}`);
    if (!RM()) { refs.target.classList.remove('hit'); void refs.target.offsetWidth; refs.target.classList.add('hit'); comboEl.classList.add('bump'); later(160, () => comboEl.classList.remove('bump')); }
    drawHud();
    if (S.id === 'ovf') {
      showNote(true);
    } else {
      refs.msg.className = 'bb-msg good';
      refs.msg.textContent = ['Nice!', 'Clean.', 'Bang on.', 'Too easy?', 'Bit wizard.'][Math.min(combo - 1, 4)];
      state = 'pause';
      later(RM() ? 250 : 420, advance);
    }
  }
  function miss(timeout) {
    const S = STAGES[stage];
    combo = 0; lives--;
    drawHud();
    if (!RM()) { box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake'); }
    if (S.id === 'ovf') { showNote(false); return; }
    refs.msg.className = 'bb-msg bad';
    const show = S.id === 'hex' ? hex2(target) : S.id === 'neg' ? signed(target) : target;
    refs.msg.textContent = `${timeout ? 'Time!' : ''} ${show} is ${bin8(target)}.`;
    bits = target; drawBits();
    state = 'pause';
    later(1400, () => { if (lives <= 0) gameOver(); else advance(); });
  }
  function showNote(ok) {
    state = 'pause';
    const O = OVERFLOW[ovfOrder[idx]];
    const shown = O.mode === 'signed' ? signed(O.ans) : O.ans;
    bits = O.ans; drawBits();
    refs.read.textContent = `${bin8(bits)} = ${shown}`;
    refs.msg.className = 'bb-msg ' + (ok ? 'good' : 'bad');
    refs.msg.textContent = '';
    const n = el('div', 'bb-note');
    n.append(el('b', '', ok ? `Correct: ${O.q} = ${shown}. ` : `Not quite: ${O.q} = ${shown}. `), document.createTextNode(O.note));
    const b = el('button', 'btn primary', lives <= 0 ? 'See score' : 'Next'); b.dataset.act = 'next'; b.style.marginTop = '.5rem';
    refs.msg.append(n, b);
    if (refs.lock) refs.lock.disabled = true;
  }
  function advance() {
    if (lives <= 0) { gameOver(); return; }
    const S = STAGES[stage];
    idx++;
    if (idx >= S.count) {
      stage++; idx = 0;
      if (!doneCalled) { doneCalled = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } }
      if (stage >= STAGES.length) { win(); return; }
      stageIntro();
      return;
    }
    if (refs.lock) refs.lock.disabled = false;
    nextTarget();
  }
  function saveHi() {
    const isNew = score > hiscore;
    if (isNew) { hiscore = score; try { localStorage.setItem(HISCORE, String(score)); } catch (e) { /* ignore */ } }
    return isNew;
  }
  function endPanel(title, text) {
    const isNew = saveHi();
    main.textContent = '';
    const p = el('div', 'bb-panel');
    p.append(el('div', 'muted bb-small', title), el('div', 'big', String(score)), el('p', '', isNew && score > 0 ? 'New high score!' : `High score: ${hiscore}`), el('p', 'bb-small', text));
    const b = el('button', 'btn primary', 'Play again'); b.dataset.act = 'start';
    p.append(b); main.append(p);
    setStageLabel();
    if (!doneCalled) { doneCalled = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } }
  }
  function gameOver() {
    state = 'over';
    endPanel('Game over', `You reached stage ${stage + 1} (${STAGES[stage].name}) with ${hits} hits. Every number in a computer, every pixel and letter, is switches like these.`);
  }
  function win() {
    state = 'won';
    endPanel('You beat all four stages', 'Decimal, hex, two\'s complement and overflow: that is how every integer inside a CPU really works. Fixed width means it can wrap, so real code must check for overflow.');
  }

  function start() {
    score = 0; combo = 0; lives = LIVES; hits = 0; stage = 0; idx = 0; bits = 0;
    ovfOrder = OVERFLOW.map((_, i) => i);
    drawHud(); stageIntro();
  }

  // ---------- loop
  function loop(t) {
    raf = 0;
    if (!alive) return;
    const dt = lastT ? Math.min(100, t - lastT) : 16; lastT = t;
    if (state === 'play') {
      timeLeft -= dt / 1000;
      if (refs.bar) {
        const f = Math.max(0, timeLeft / timeMax);
        refs.bar.style.width = (f * 100) + '%';
        refs.bar.classList.toggle('low', f < 0.3);
      }
      if (timeLeft <= 0) { miss(true); }
    }
    if (state === 'play') raf = requestAnimationFrame(loop); else lastT = 0;
  }
  function kick() { if (!raf && alive) { lastT = 0; raf = requestAnimationFrame(loop); } }

  function flip(i) {
    if (state !== 'play') return;
    bits ^= (1 << i); touched = true;
    drawBits();
    if (STAGES[stage].id !== 'ovf' && bits === target) hit();
  }
  function lockIn() {
    if (state !== 'play' || STAGES[stage].id !== 'ovf') return;
    if (bits === target) hit(); else miss(false);
  }

  const onDown = e => {
    const b = e.target.closest && e.target.closest('[data-bit]');
    if (b && box.contains(b)) { e.preventDefault(); flip(Number(b.dataset.bit)); }
  };
  const onClick = e => {
    const b = e.target.closest('button');
    if (!b || !box.contains(b)) return;
    if (b.dataset.bit) { if (e.detail === 0) flip(Number(b.dataset.bit)); return; } // keyboard activation
    const a = b.dataset.act;
    if (a === 'start') start();
    else if (a === 'go') { buildPlay(); bits = 0; nextTarget(); }
    else if (a === 'clear' && state === 'play') { bits = 0; drawBits(); }
    else if (a === 'lock') lockIn();
    else if (a === 'next') advance();
  };
  const onKey = e => {
    if (!box.isConnected || e.target.closest && e.target.closest('input,textarea,select')) return;
    if (e.key >= '1' && e.key <= '8' && state === 'play') { flip(8 - Number(e.key)); e.preventDefault(); }
    else if (e.key === '0' && state === 'play') { bits = 0; drawBits(); }
    else if (e.key === 'Enter') {
      if (state === 'play') { lockIn(); e.preventDefault(); }
      else { const b = main.querySelector('[data-act="go"],[data-act="start"],[data-act="next"]'); if (b) { b.click(); e.preventDefault(); } }
    }
  };
  box.addEventListener('pointerdown', onDown);
  box.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);

  titleScreen();

  return () => {
    alive = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    timers.forEach(clearTimeout);
    box.removeEventListener('pointerdown', onDown);
    box.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey);
    box.remove();
  };
}
