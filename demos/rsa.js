// Toy RSA: pick two small primes, build the keys step by step, encrypt, decrypt and sign. Plus why big keys are hard to break.
export const meta = { id: 'rsa', title: 'Toy RSA, step by step' };

const PRIMES = [11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97];
const E_CHOICES = [3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 65537];

export function modpow(b, e, m) {
  let r = 1n, x = BigInt(b) % BigInt(m), k = BigInt(e); const M = BigInt(m);
  while (k > 0n) { if (k & 1n) r = (r * x) % M; x = (x * x) % M; k >>= 1n; }
  return Number(r);
}
const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
export function modinv(e, phi) {
  let [r0, r1] = [phi, e], [t0, t1] = [0, 1];
  while (r1) { const q = Math.floor(r0 / r1); [r0, r1] = [r1, r0 - q * r1]; [t0, t1] = [t1, t0 - q * t1]; }
  return r0 === 1 ? ((t0 % phi) + phi) % phi : null;
}

const CSS = `
.rsa .rs-step{background:var(--surface-2);border-radius:var(--radius);padding:.75rem .9rem}
.rsa .rs-step p{margin:.25rem 0 0}
.rsa .rs-tabs .btn[aria-pressed=true]{border-color:var(--accent);background:var(--accent-soft);color:var(--accent)}
.rsa select,.rsa input[type=text]{font:inherit;font-size:1rem;min-height:44px;padding:.35rem .6rem;border-radius:10px;border:1px solid var(--border);background:var(--surface);color:var(--text)}
.rsa input[type=text]{width:100%;box-sizing:border-box;font-family:var(--mono);text-transform:uppercase}
.rsa .rs-keys{display:grid;grid-template-columns:1fr;gap:.45rem}
.rsa .rs-k{background:var(--surface-2);border-radius:10px;padding:.55rem .75rem;font-size:.9rem;line-height:1.45}
.rsa .rs-k b{display:block}
.rsa .rs-pub{border-left:3px solid var(--good)}
.rsa .rs-sec{border-left:3px solid var(--bad)}
.rsa .rs-pair{display:grid;grid-template-columns:1fr 1fr;gap:.45rem}
.rsa table{border-collapse:collapse;width:100%;font-size:.85rem;font-family:var(--mono)}
.rsa th,.rsa td{border-bottom:1px solid var(--border);padding:.3rem .3rem;text-align:center}
.rsa th{color:var(--muted);font-weight:500;font-family:var(--font);font-size:.78rem}
.rsa .rs-ok{color:var(--good);font-weight:600}
.rsa .rs-bad{color:var(--bad);font-weight:600}
.rsa .rs-bars{display:flex;flex-direction:column;gap:.45rem}
.rsa .rs-bar{display:grid;grid-template-columns:5.2rem 1fr;gap:.5rem;align-items:center;font-size:.8rem}
.rsa .rs-track{background:var(--surface-2);border-radius:6px;height:22px;position:relative;overflow:hidden}
.rsa .rs-fill{position:absolute;left:0;top:0;bottom:0;background:var(--accent);border-radius:6px;transition:width .6s ease}
.rsa .rs-fill.far{background:var(--bad)}
.rsa .rs-time{font-size:.78rem;margin-top:.1rem}
.rsa .rs-small{font-size:.82rem}
.rsa .rs-label{border:1px dashed var(--warn);border-radius:8px;padding:.45rem .65rem;font-size:.8rem;color:var(--warn)}
`;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
const fmt = n => n.toLocaleString('en');

// Human-friendly duration for a number of seconds given as log10.
function humanTime(log10s) {
  if (log10s < -3) return 'under a millisecond';
  if (log10s < 0) return `${Math.round(10 ** log10s * 1000)} milliseconds`;
  if (log10s < 2) return `${Math.round(10 ** log10s)} seconds`;
  if (log10s < 3.556) return `${Math.round(10 ** log10s / 60)} minutes`;
  if (log10s < 4.936) return `${Math.round(10 ** log10s / 3600)} hours`;
  if (log10s < 7.5) return `${Math.round(10 ** log10s / 86400)} days`;
  const years = log10s - 7.499; // log10 of seconds per year ≈ 7.499
  if (years < 6) return `${fmt(Math.round(10 ** years))} years`;
  return `about 10^${Math.round(years)} years`;
}

export function mount(root, ctx = {}) {
  const box = el('div', 'rsa stack');
  const style = el('style'); style.textContent = CSS;
  box.append(style);
  root.append(box);

  let alive = true, finished = false, barTimer = 0;
  const listeners = [];
  const on = (n, ev, fn) => { n.addEventListener(ev, fn); listeners.push([n, ev, fn]); };
  const clear = () => { for (const [n, e, f] of listeners.splice(0)) n.removeEventListener(e, f); if (barTimer) clearTimeout(barTimer); barTimer = 0; };
  const done = () => { if (!finished) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } } };

  let p = 61, q = 53, e = 17, tab = 'keys', msg = 'HELLO', signMsg = 'PAY 5', tamper = false;
  const visited = new Set();

  const tabs = el('div', 'row rs-tabs');
  const content = el('div', 'stack');
  box.append(tabs, content);
  const TABS = [['keys', '1. Make keys'], ['enc', '2. Encrypt'], ['sign', '3. Sign'], ['hard', '4. Why it is hard']];
  const tabBtns = TABS.map(([id, t]) => {
    const b = el('button', 'btn', t);
    b.addEventListener('click', () => { tab = id; render(); });
    tabs.append(b);
    return b;
  });

  function keys() {
    const n = p * q, phi = (p - 1) * (q - 1);
    if (gcd(e, phi) !== 1) e = E_CHOICES.find(x => x < phi && gcd(x, phi) === 1) || 3;
    const d = modinv(e, phi);
    return { n, phi, d };
  }

  // Letters become their computer codes (A = 65 ... Z = 90, space = 32), so n must be bigger than 90.
  const codes = s => [...s.toUpperCase()].filter(c => /[A-Z0-9 ]/.test(c)).slice(0, 10).map(c => c.charCodeAt(0));

  function render() {
    if (!alive) return;
    clear(); content.textContent = '';
    visited.add(tab);
    tabBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(TABS[i][0] === tab)));
    const { n, phi, d } = keys();
    if (tab === 'keys') renderKeys(n, phi, d);
    if (tab === 'enc') renderEnc(n, d);
    if (tab === 'sign') renderSign(n, d);
    if (tab === 'hard') renderHard(n);
    if (visited.has('enc') && visited.has('sign')) done();
  }

  function stepCard(title, text) {
    const c = el('div', 'rs-step');
    c.append(el('strong', '', title), el('p', '', text));
    content.append(c);
  }

  function renderKeys(n, phi, d) {
    stepCard('Build a lock that anyone can close but only you can open', 'RSA needs two secret prime numbers. Real keys use primes over 300 digits long; here we use tiny ones so you can see every number.');
    const pick = el('div', 'row');
    const mk = (val, set, lab) => {
      const s = el('select'); s.setAttribute('aria-label', lab);
      PRIMES.forEach(x => { const o = el('option', '', String(x)); o.value = String(x); if (x === val) o.selected = true; s.append(o); });
      on(s, 'change', () => { set(Number(s.value)); render(); });
      return s;
    };
    pick.append(el('span', '', 'p ='), mk(p, v => { p = v; }, 'Prime p'), el('span', '', 'q ='), mk(q, v => { q = v; }, 'Prime q'));
    content.append(pick);
    if (p === q) { content.append(el('div', 'rs-bad', 'Pick two different primes: if p = q, anyone can find them by taking a square root.')); return; }
    if (n <= 90) { content.append(el('div', 'rs-bad', `n = ${n} is too small to hold letter codes (up to 90). Pick bigger primes.`)); return; }

    const ks = el('div', 'rs-keys');
    const k = (cls, title, body) => { const b = el('div', 'rs-k ' + cls); b.append(el('b', '', title), el('span', 'mono', body[0]), el('div', 'muted rs-small', body[1])); ks.append(b); };
    k('rs-pub', 'Step 1: n = p × q (public)', [`n = ${p} × ${q} = ${fmt(n)}`, 'Multiplying is instant. Going back from n to p and q is factoring, which is hard once n is huge.']);
    k('rs-sec', 'Step 2: φ = (p − 1) × (q − 1) (secret)', [`φ = ${p - 1} × ${q - 1} = ${fmt(phi)}`, 'You can only compute this easily if you know p and q. It is the hidden ingredient.']);
    const eRow = el('div', 'row');
    E_CHOICES.filter(x => x < phi && gcd(x, phi) === 1).slice(0, 6).forEach(x => {
      const b = el('button', 'btn', String(x)); b.setAttribute('aria-pressed', String(x === e));
      if (x === e) b.classList.add('primary');
      on(b, 'click', () => { e = x; render(); });
      eRow.append(b);
    });
    const eBox = el('div', 'rs-k rs-pub');
    eBox.append(el('b', '', 'Step 3: choose e (public)'), el('span', 'mono', `e = ${e}`), el('div', 'muted rs-small', 'Any number that shares no factor with φ. Tap to try another. Real systems almost always use 65,537.'), eRow);
    ks.append(eBox);
    k('rs-sec', 'Step 4: d, the private key (secret)', [`d = ${fmt(d)}`, `d is chosen so that e × d leaves remainder 1 when divided by φ: ${e} × ${fmt(d)} = ${fmt(e * d)} = ${fmt(Math.floor(e * d / phi))} × ${fmt(phi)} + 1. Computing d needs φ, which needs p and q.`]);
    content.append(ks);
    const pair = el('div', 'rs-pair');
    const pub = el('div', 'rs-k rs-pub'); pub.append(el('b', '', 'Public key: publish it'), el('span', 'mono', `(n = ${fmt(n)}, e = ${e})`));
    const sec = el('div', 'rs-k rs-sec'); sec.append(el('b', '', 'Private key: never share'), el('span', 'mono', `(n = ${fmt(n)}, d = ${fmt(d)})`));
    pair.append(pub, sec);
    content.append(pair);
    const nx = el('button', 'btn primary', 'Next: encrypt a message');
    on(nx, 'click', () => { tab = 'enc'; render(); });
    content.append(nx);
  }

  function badKeys(n) {
    if (p === q || n <= 90) { content.append(el('div', 'rs-bad', 'Go back to step 1 and pick two different, big-enough primes.')); return true; }
    return false;
  }

  function renderEnc(n, d) {
    stepCard('Anyone can lock; only you can unlock', `A friend uses your public key (n = ${fmt(n)}, e = ${e}) to scramble each letter: c = m^e mod n ("mod n" means keep the remainder after dividing by n). Only your private d undoes it: m = c^d mod n.`);
    if (badKeys(n)) return;
    const inp = el('input'); inp.type = 'text'; inp.value = msg; inp.maxLength = 10; inp.setAttribute('aria-label', 'Message to encrypt');
    content.append(el('label', 'muted rs-small', 'Message (letters, digits, spaces; up to 10)'), inp);
    const out = el('div');
    content.append(out);
    const draw = () => {
      msg = inp.value;
      out.textContent = '';
      const ms = codes(msg);
      if (!ms.length) { out.append(el('div', 'muted', 'Type something to encrypt.')); return; }
      const t = el('table');
      const hr = el('tr'); ['Char', 'Code m', `m^${e} mod n`, `c^d mod n`, 'Back'].forEach(h => hr.append(el('th', '', h))); t.append(hr);
      const cs = [];
      ms.forEach(m => {
        const c = modpow(m, e, n), back = modpow(c, d, n);
        cs.push(c);
        const tr = el('tr');
        [m === 32 ? 'space' : String.fromCharCode(m), m, fmt(c), back, String.fromCharCode(back)].forEach(x => tr.append(el('td', '', String(x))));
        t.append(tr);
      });
      out.append(t);
      out.append(el('p', 'rs-small', `What travels over the wire: ${cs.join(' ')}. An eavesdropper sees only these numbers and the public key.`));
      out.append(el('p', 'muted rs-small', 'Toy warning: encrypting letter by letter means the same letter always gives the same number, so a code-breaker could count frequencies. Real RSA encrypts one big padded number (usually a random key for a faster cipher), never single letters.'));
    };
    on(inp, 'input', draw);
    draw();
  }

  function renderSign(n, d) {
    stepCard('Run it backwards: a signature', 'Now flip the keys. You "lock" a message with your private d. Anyone can open it with your public e, and if the result matches the message, only the holder of d could have made it. That is a digital signature.');
    if (badKeys(n)) return;
    const inp = el('input'); inp.type = 'text'; inp.value = signMsg; inp.maxLength = 10; inp.setAttribute('aria-label', 'Message to sign');
    content.append(el('label', 'muted rs-small', 'Message to sign'), inp);
    const out = el('div', 'stack');
    const tBtn = el('button', 'btn');
    content.append(out, tBtn);
    const draw = () => {
      signMsg = inp.value;
      out.textContent = '';
      tBtn.textContent = tamper ? 'Undo the tampering' : 'Let Mallory tamper with one signature number';
      const ms = codes(signMsg);
      if (!ms.length) { out.append(el('div', 'muted', 'Type a message to sign.')); return; }
      const sig = ms.map(m => modpow(m, d, n));
      if (tamper) sig[0] = (sig[0] + 1) % n;
      const check = sig.map(s => modpow(s, e, n));
      const ok = check.every((c, i) => c === ms[i]);
      const a = el('div', 'rs-k rs-sec'); a.append(el('b', '', 'You sign with private d'), el('span', 'mono', `signature = m^d mod n = ${sig.join(' ')}`));
      const b = el('div', 'rs-k rs-pub'); b.append(el('b', '', 'Anyone verifies with public e'), el('div', 'mono', `signature^${e} mod n = ${check.join(' ')}`), el('div', 'mono muted', `message codes = ${ms.join(' ')}`));
      out.append(a, b);
      out.append(el('div', ok ? 'rs-ok' : 'rs-bad', ok ? 'Match: the signature is genuine and the message was not changed.' : 'No match: the signature was forged or the message was altered. Without d, Mallory cannot produce a valid one.'));
      out.append(el('p', 'muted rs-small', 'In real life you sign a short fingerprint (hash) of the document. This is how your phone checks that an app update really came from its maker, and how websites prove who they are.'));
    };
    on(inp, 'input', draw);
    on(tBtn, 'click', () => { tamper = !tamper; draw(); });
    draw();
  }

  function renderHard(n) {
    stepCard('Why nobody just works out d', `Everything secret comes from p and q. An attacker who could split n back into p × q would get φ, then d. With your toy n = ${fmt(n)}, that is instant:`);
    // Factor the toy n live by trial division.
    let tries = 0, f = 0;
    for (let k = 2; k * k <= n; k++) { tries++; if (n % k === 0) { f = k; break; } }
    content.append(el('div', 'rs-k rs-sec mono', f ? `${fmt(n)} = ${f} × ${n / f}, found after ${tries} trial divisions.` : `${n} is prime?`));
    content.append(el('div', 'rs-label', 'Illustrative estimate, not a benchmark: time to factor n by simple trial division (testing every possible divisor up to √n) at a billion tries per second.'));
    const rows = [[String(n).length, 'your toy n'], [20, ''], [40, ''], [100, ''], [309, '1024-bit key'], [617, '2048-bit key']];
    const bars = el('div', 'rs-bars');
    const fills = [];
    rows.forEach(([digits, note]) => {
      const log10s = digits / 2 - 9; // about 10^(digits/2) tries at 10^9 per second
      const row = el('div', 'rs-bar');
      row.append(el('span', '', `${digits} digits${note ? ` (${note})` : ''}`));
      const right = el('div');
      const track = el('div', 'rs-track'); const fill = el('div', 'rs-fill' + (log10s > 17.6 ? ' far' : ''));
      fill.style.width = '0%';
      track.append(fill);
      right.append(track, el('div', 'muted rs-time', humanTime(log10s) + (log10s > 17.6 ? ', far longer than the age of the universe' : '')));
      row.append(right);
      bars.append(row);
      fills.push([fill, Math.max(3, Math.min(100, ((log10s + 9) / (617 / 2)) * 100))]);
    });
    content.append(bars);
    barTimer = setTimeout(() => { barTimer = 0; if (alive) fills.forEach(([f, w]) => { f.style.width = w.toFixed(1) + '%'; }); }, 60);
    content.append(el('p', 'rs-small', 'Each extra digit makes the attacker\'s job harder, while making keys stays fast. Real attackers use far cleverer methods than trial division (the number field sieve): in 2020 a 250-digit RSA number was factored using about 2,700 years of computer time spread across many machines. 2048-bit keys remain far out of reach.'));
    content.append(el('p', 'muted rs-small', 'One caveat: a large enough quantum computer running Shor\'s algorithm could factor quickly. None exists yet, which is why new "post-quantum" schemes are already being rolled out alongside RSA.'));
  }

  render();
  return () => { alive = false; clear(); tabBtns.forEach(b => b.remove()); box.remove(); };
}
