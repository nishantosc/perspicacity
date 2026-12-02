// Timing side channels: crack a vault PIN by timing how long it takes to say no, apply the
// constant-time fix, then steal a secret the Spectre way by timing which cache slot is fast.
export const meta = { id: 'side-channel', title: 'Crack a vault by timing alone' };

const LEN = 4, BASE = 20, STEP = 7, NOISE = 2.4;
const CSS = `
.sc .sc-hint{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .9rem}
.sc .sc-hint p{margin:0}
.sc .sc-steps{display:flex;gap:.35rem;flex-wrap:wrap}
.sc .sc-step{font:inherit;font-size:.8rem;padding:.3rem .7rem;border-radius:999px;border:1px solid var(--border);background:var(--surface);color:var(--muted);cursor:pointer;min-height:36px}
.sc .sc-step.on{background:var(--accent);border-color:var(--accent);color:#fff}
.sc .sc-step:disabled{opacity:.45;cursor:default}
.sc .sc-pin{display:flex;gap:.45rem;justify-content:center}
.sc .sc-slot{width:2.6rem;height:3.1rem;border-radius:10px;border:2px solid var(--border);display:flex;align-items:center;justify-content:center;font-family:var(--mono);font-size:1.5rem;font-weight:700;background:var(--surface)}
.sc .sc-slot.cur{border-color:var(--accent);background:var(--accent-soft)}
.sc .sc-slot.got{border-color:var(--good);color:var(--good)}
.sc .sc-chart{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:4px;align-items:end;height:150px;padding:0 2px}
.sc .sc-barw{min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:2px}
.sc .sc-bar{width:100%;max-width:2.4rem;border-radius:6px 6px 0 0;background:var(--accent);min-height:2px;transition:height .18s}
.sc .sc-bar.hot{background:var(--warn)}
.sc .sc-bar.fast{background:var(--good)}
.sc .sc-val{font-size:.6rem;color:var(--muted);font-family:var(--mono);text-align:center;line-height:1.15;max-width:100%;overflow:hidden}
.sc .sc-keys{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:4px}
.sc .sc-keys .btn{padding:.3rem 0;min-width:0;font-family:var(--mono);font-weight:700}
.sc .sc-keys .btn.flash{background:var(--accent-soft)}
.sc .sc-lock{display:flex;flex-wrap:wrap;gap:.3rem;align-items:center}
.sc .sc-lock .chip{cursor:pointer;border:none;font:inherit;font-size:.85rem;min-height:36px;min-width:36px;justify-content:center;font-family:var(--mono)}
.sc .sc-fb{min-height:1.3rem;font-size:.9rem}
.sc .sc-win{border-radius:var(--radius);padding:.7rem .9rem;border-left:5px solid var(--good);background:var(--surface-2)}
.sc .sc-code{font-family:var(--mono);font-size:.76rem;background:var(--surface-2);border-radius:var(--radius);padding:.6rem .8rem;white-space:pre;overflow-x:auto;margin:0;line-height:1.45}
.sc .sc-small{font-size:.82rem}
.sc .sc-cpu{display:flex;gap:.5rem;align-items:center;font-size:.85rem;min-height:1.6rem}
.sc .sc-dot{width:.8rem;height:.8rem;border-radius:50%;background:var(--muted);flex:0 0 auto}
.sc .sc-dot.busy{background:var(--warn);animation:sc-pulse .6s infinite alternate}
@keyframes sc-pulse{from{opacity:.35}to{opacity:1}}
.reduce-motion .sc .sc-bar{transition:none}
.reduce-motion .sc .sc-dot.busy{animation:none}
`;

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function gauss() { let u = 0; while (u === 0) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random()); }
const randPin = () => Array.from({ length: LEN }, () => Math.floor(Math.random() * 10));

export function mount(root, ctx = {}) {
  const box = el('div', 'sc stack');
  const style = el('style'); style.textContent = CSS; box.append(style);
  const rm = () => document.documentElement.classList.contains('reduce-motion');
  let alive = true, finished = false;
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (alive) fn(); }, ms); timers.add(t); };

  // ---------------- state
  let step = 0, unlocked = 1;
  let secret = randPin(), known = [], pos = 0, samples = [], total = 0, wrong = 0;
  let fixed = false, fixedSamples = 0, vaultOpen = false;
  // Spectre round
  let spSecret = Array.from({ length: 3 }, () => Math.floor(Math.random() * 10)), spPos = 0, spCached = -1, spTimes = [], spTriggered = false, spDone = false;

  const steps = el('div', 'sc-steps');
  const stepBtns = ['1. Crack the vault', '2. Fix it', '3. The Spectre link'].map((t, i) => {
    const b = el('button', 'sc-step', t); b.addEventListener('click', () => { if (i < unlocked) { step = i; render(); } }); steps.append(b); return b;
  });
  const hint = el('div', 'sc-hint'); const hintP = el('p'); hint.append(hintP);
  const body = el('div', 'stack');
  box.append(steps, hint, body);
  root.append(box);

  // ---------------- vault model
  function checkTime(guess) {
    // the vault compares digit by digit and says no at the first mismatch
    let compares = 0;
    for (let i = 0; i < LEN; i++) { compares++; if (fixed) continue; if (guess[i] !== secret[i]) break; }
    if (fixed) compares = LEN; // constant time: always compares every digit
    return BASE + STEP * compares + gauss() * NOISE;
  }
  function measure(d) {
    if (vaultOpen && !fixed) return true;
    const guess = known.concat([d], Array(LEN - pos - 1).fill(0));
    samples[d].push(checkTime(guess)); total++;
    if (fixed) { fixedSamples++; return false; }
    if (pos === LEN - 1 && d === secret[pos]) { lockIn(d); return true; } // the last digit simply opens the door
    return false;
  }
  function resetPosition() { samples = Array.from({ length: 10 }, () => []); }
  resetPosition();

  // ---------------- views
  let keyBtns = [], bars = [], vals = [], fbEl = null, statEl = null;
  function vaultView() {
    const v = el('div', 'stack');
    const pin = el('div', 'sc-pin');
    for (let i = 0; i < LEN; i++) {
      const s = el('div', 'sc-slot' + (i < known.length ? ' got' : i === pos && !vaultOpen ? ' cur' : ''), i < known.length ? String(known[i]) : '?');
      pin.append(s);
    }
    v.append(pin);
    const chart = el('div', 'sc-chart');
    bars = []; vals = [];
    for (let d = 0; d < 10; d++) {
      const w = el('div', 'sc-barw'); const val = el('div', 'sc-val'); const b = el('div', 'sc-bar');
      w.append(val, b); chart.append(w); bars.push(b); vals.push(val);
    }
    const keys = el('div', 'sc-keys');
    keyBtns = [];
    for (let d = 0; d < 10; d++) {
      const b = el('button', 'btn', String(d)); b.setAttribute('aria-label', `Try digit ${d} and time the answer`);
      b.addEventListener('click', () => { if (measure(d)) return; flash(b); paintBars(); });
      keys.append(b); keyBtns.push(b);
    }
    const row = el('div', 'row');
    const all = el('button', 'btn primary', 'Time every digit 5 times');
    all.addEventListener('click', () => { for (let r = 0; r < 5; r++) for (let d = 0; d < 10; d++) if (measure(d)) return; paintBars(); });
    const clr = el('button', 'btn ghost', 'Clear timings');
    clr.addEventListener('click', () => { resetPosition(); paintBars(); });
    row.append(all, clr);
    v.append(el('div', 'muted sc-small', fixed ? 'Average time for the vault to say no, per digit tried:' : `Average time for the vault to say no, trying each digit in position ${pos + 1}:`), chart, keys, row);
    if (!fixed) {
      const lock = el('div', 'sc-lock');
      lock.append(el('span', 'sc-small', `Position ${pos + 1} is:`));
      for (let d = 0; d < 10; d++) {
        const c = el('button', 'chip', String(d)); c.setAttribute('aria-label', `Lock in ${d} for position ${pos + 1}`);
        c.addEventListener('click', () => lockIn(d)); lock.append(c);
      }
      if (!vaultOpen) v.append(lock);
    }
    fbEl = el('div', 'sc-fb');
    v.append(fbEl);
    statEl = el('div', 'muted sc-small');
    v.append(statEl);
    return v;
  }
  function flash(b) { b.classList.add('flash'); later(() => b.classList.remove('flash'), 140); }
  function paintBars() {
    const avgs = samples.map(s => s.length ? s.reduce((a, b) => a + b, 0) / s.length : null);
    const floor = BASE + STEP * (fixed ? LEN : pos + 1) - 8, ceil = floor + 24;
    const measured = avgs.filter(a => a != null);
    const mx = measured.length ? Math.max(...measured) : 0;
    avgs.forEach((a, d) => {
      if (a == null) { bars[d].style.height = '2px'; vals[d].textContent = ''; bars[d].classList.remove('hot'); return; }
      const h = Math.max(4, Math.min(100, (a - floor) / (ceil - floor) * 100));
      bars[d].style.height = h + '%';
      bars[d].classList.toggle('hot', a === mx && measured.length > 1);
      vals[d].textContent = a.toFixed(1) + '\nx' + samples[d].length; vals[d].style.whiteSpace = 'pre';
    });
    const n = samples.reduce((a, s) => a + s.length, 0);
    if (statEl) statEl.textContent = `Guesses sent so far: ${total}. Trying every PIN blindly could take up to 10,000.`;
    if (fixed) {
      hintP.textContent = fixedSamples >= 30
        ? 'Flat. Every wrong guess now takes the same time, because the vault always checks all four digits before answering. The timing carries no information, so the attack is dead. Move on to step 3.'
        : 'The vault now uses a constant-time check: it compares all four digits every time and only then says yes or no. Time a few rounds of guesses and see whether any digit stands out.';
      if (fixedSamples >= 30 && unlocked < 3) { unlocked = 3; paintSteps(); }
    } else if (!vaultOpen && pos === LEN - 1) {
      hintP.textContent = 'Last digit! Here timing cannot help, because a right or wrong final digit takes the same number of comparisons. But you only have ten options left: just try them, and the right one opens the door.';
    } else if (!vaultOpen) {
      hintP.textContent = n < 10
        ? `The vault checks your PIN one digit at a time and says no as soon as a digit is wrong. A correct digit means one more comparison before the no, which takes a few extra microseconds. Tap digits to send guesses and time the replies (times are in microseconds, x shows how many tries were averaged).`
        : 'The times are noisy, so a single try can mislead you. Averages settle down with more tries. When one bar clearly stands taller, lock in that digit below.';
    }
  }
  function lockIn(d) {
    if (d === secret[pos]) {
      known.push(d); pos++;
      if (pos === LEN) {
        vaultOpen = true;
        hintP.textContent = '';
        render();
        const win = el('div', 'sc-win');
        win.append(el('strong', '', `Vault open with ${total} guesses.`), el('p', 'sc-small', `The PIN was ${secret.join('')}. You never saw a single digit; you only listened to how long each "no" took. Paul Kocher showed in 1996 that the same trick can pull secret keys out of cryptography code. Twenty-two years later he was one of the discoverers of Spectre.`));
        const next = el('button', 'btn primary', 'Step 2: fix the vault');
        next.addEventListener('click', () => { step = 1; render(); });
        win.append(next);
        body.append(win);
        hintP.textContent = 'You cracked it. Now switch sides and fix the leak.';
        if (unlocked < 2) { unlocked = 2; paintSteps(); }
        return;
      }
      resetPosition();
      render();
      fbEl.style.color = 'var(--good)';
      fbEl.textContent = `Yes, ${d} is right. On to position ${pos + 1}. Every guess now starts with the digits you know, so the right next digit adds one more comparison.`;
    } else {
      wrong++;
      fbEl.style.color = 'var(--bad)';
      fbEl.textContent = `${d} is not it. In real life you would notice because the next position's bars would all look the same. Take more measurements and look for the bar that is clearly taller.`;
    }
  }

  function fixView() {
    const v = el('div', 'stack');
    const code = el('pre', 'sc-code');
    code.textContent = fixed
      ? '// constant time: always look at every digit\nok = true\nfor i in 0..3:\n    ok = ok AND (guess[i] == pin[i])\nreturn ok'
      : '// leaky: returns at the first wrong digit\nfor i in 0..3:\n    if guess[i] != pin[i]:\n        return false\nreturn true';
    v.append(code);
    if (!fixed) {
      hintP.textContent = 'The leak is the early return: the more digits you get right, the longer the vault takes to say no. The fix is to do the same amount of work whatever the guess.';
      const b = el('button', 'btn primary', 'Apply the constant-time fix (new PIN)');
      b.addEventListener('click', () => { fixed = true; secret = randPin(); known = []; pos = 0; fixedSamples = 0; vaultOpen = false; resetPosition(); render(); });
      v.append(b);
    } else {
      v.append(vaultView());
    }
    return v;
  }

  let spBars = [], spVals = [], spFb = null, cpu = null, cpuDot = null;
  function spectreView() {
    const v = el('div', 'stack');
    const code = el('pre', 'sc-code');
    code.textContent = 'if (x < array_size)            // CPU guesses "yes" and races ahead\n    y = probe[ array[x] ]      // touches the slot chosen by array[x]\n\n// Attacker picks x so that array[x] is really a secret\n// byte beyond the end. The guess was wrong, the result is\n// thrown away... but the touched slot stays in the cache.';
    v.append(code);
    const pin = el('div', 'sc-pin');
    for (let i = 0; i < spSecret.length; i++) pin.append(el('div', 'sc-slot' + (i < spPos ? ' got' : i === spPos && !spDone ? ' cur' : ''), i < spPos ? String(spSecret[i]) : '?'));
    v.append(el('div', 'muted sc-small', 'Secret bytes in another program (you are not allowed to read them):'), pin);
    cpu = el('div', 'sc-cpu'); cpuDot = el('span', 'sc-dot'); const cpuT = el('span', '', spTriggered ? 'Done. One probe slot is now in the cache, but which one?' : 'Idle.');
    cpu.append(cpuDot, cpuT);
    const row = el('div', 'row');
    const trig = el('button', 'btn primary', 'Flush the cache and trigger the speculation');
    trig.addEventListener('click', () => trigger(cpuT));
    const sweep = el('button', 'btn', 'Time all 10 slots');
    sweep.addEventListener('click', () => { for (let d = 0; d < 10; d++) timeSlot(d); paintSp(); });
    row.append(trig, sweep);
    const chart = el('div', 'sc-chart');
    spBars = []; spVals = [];
    for (let d = 0; d < 10; d++) {
      const w = el('div', 'sc-barw'); const val = el('div', 'sc-val'); const b = el('div', 'sc-bar');
      w.append(val, b); chart.append(w); spBars.push(b); spVals.push(val);
    }
    const keys = el('div', 'sc-keys');
    for (let d = 0; d < 10; d++) {
      const b = el('button', 'btn', String(d)); b.setAttribute('aria-label', `Time a read of probe slot ${d}`);
      b.addEventListener('click', () => { timeSlot(d); flash(b); paintSp(); });
      keys.append(b);
    }
    const lock = el('div', 'sc-lock');
    lock.append(el('span', 'sc-small', `Secret byte ${spPos + 1} is:`));
    for (let d = 0; d < 10; d++) { const c = el('button', 'chip', String(d)); c.addEventListener('click', () => spLock(d)); lock.append(c); }
    spFb = el('div', 'sc-fb');
    v.append(row, cpu, el('div', 'muted sc-small', 'Time to read each probe slot, in nanoseconds (short bar = fast = it was in the cache):'), chart, keys);
    if (!spDone) v.append(lock);
    v.append(spFb);
    if (spDone) {
      const win = el('div', 'sc-win');
      win.append(el('strong', '', `Secret stolen: ${spSecret.join(' ')}`), el('p', 'sc-small', 'That is Spectre in miniature. The processor never handed over the secret; its own speed-up trick left a footprint in the cache, and timing turned the footprint into data. Real attacks repeat this thousands of times a second to read memory byte by byte, which is why browsers blurred their timers and chips gained new defences.'));
      v.append(win);
    }
    if (!spDone) hintP.textContent = spTriggered
      ? 'Now time a read of each probe slot. Slots not in the cache take about 200 nanoseconds; the one the speculation touched comes back in about 40. Careful: reading a slot pulls it into the cache, so flush and trigger again for a clean measurement.'
      : 'Spectre uses the same idea as the vault, timing, but listens to the cache instead. Press the trigger: the processor will speculatively touch one of ten probe slots, chosen by the next secret byte, and then throw the work away.';
    else hintP.textContent = 'All three steps done. The vault, its fix and Spectre share one lesson: if the time something takes depends on a secret, the time is a leak.';
    paintSp();
    return v;
  }
  function trigger(cpuT) {
    spTimes = Array(10).fill(null); spCached = -1;
    cpuDot.classList.add('busy'); cpuT.textContent = 'Speculating: the CPU guesses past the bounds check, reads the secret, touches a probe slot, then realises and discards the result...';
    const finish = () => {
      spCached = spSecret[spPos]; spTriggered = true;
      cpuDot.classList.remove('busy'); cpuT.textContent = 'Done. The architectural result was thrown away, but one probe slot is now in the cache. Which one?';
      cached = new Set([spCached]);
      paintSp();
      hintP.textContent = 'Now time a read of each probe slot. Slots not in the cache take about 200 nanoseconds; the one the speculation touched comes back in about 40. Careful: reading a slot pulls it into the cache, so flush and trigger again for a clean measurement.';
    };
    if (rm()) finish(); else later(finish, 900);
  }
  let cached = new Set();
  function timeSlot(d) {
    if (!spTriggered) { spFb.style.color = 'var(--muted)'; spFb.textContent = 'Trigger the speculation first.'; return; }
    const hit = cached.has(d);
    spTimes[d] = hit ? 40 + gauss() * 6 : 200 + gauss() * 18;
    cached.add(d); // reading a slot loads it into the cache
  }
  function paintSp() {
    if (!spBars.length) return;
    spTimes.forEach((t, d) => {
      if (t == null) { spBars[d].style.height = '2px'; spVals[d].textContent = ''; spBars[d].classList.remove('fast'); return; }
      spBars[d].style.height = Math.max(4, Math.min(100, t / 260 * 100)) + '%';
      spBars[d].classList.toggle('fast', t < 110);
      spVals[d].textContent = Math.round(t) + '';
    });
  }
  function spLock(d) {
    if (d === spSecret[spPos]) {
      spPos++; spTriggered = false; spTimes = Array(10).fill(null); cached = new Set();
      if (spPos === spSecret.length) {
        spDone = true;
        if (!finished && vaultOpen !== null) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } }
      }
      render();
      if (!spDone) { spFb.style.color = 'var(--good)'; spFb.textContent = `Byte ${spPos} stolen. Flush and trigger again for the next one.`; }
    } else {
      spFb.style.color = 'var(--bad)';
      spFb.textContent = 'Not that one. Look for the slot that came back much faster than the rest, and remember that any slot you already read is now cached too.';
    }
  }

  function paintSteps() {
    stepBtns.forEach((b, i) => { b.disabled = i >= unlocked; b.classList.toggle('on', i === step); });
  }
  function render() {
    paintSteps();
    body.textContent = '';
    spBars = [];
    if (step === 0) {
      if (fixed) { // returning to step 1 after the fix: restore the leaky vault with a fresh PIN
        fixed = false; secret = randPin(); known = []; pos = 0; vaultOpen = false; resetPosition();
      }
      body.append(vaultView()); paintBars();
      if (vaultOpen) hintP.textContent = 'Vault cracked. Go on to step 2.';
    } else if (step === 1) {
      body.append(fixView()); if (fixed) paintBars();
    } else {
      body.append(spectreView());
    }
  }
  spTimes = Array(10).fill(null);
  render();

  return () => {
    alive = false;
    timers.forEach(t => clearTimeout(t)); timers.clear();
    box.remove();
  };
}
