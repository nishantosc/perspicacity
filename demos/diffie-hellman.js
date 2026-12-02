// Diffie–Hellman key exchange: first with paint, then with small numbers (g^a mod p) and a brute-forcing Eve.
export const meta = { id: 'diffie-hellman', title: 'Diffie–Hellman with paint' };

// Paint colours live only inside the SVG drawing (allowed by the spec). Text and lines use CSS variables.
const PUBLIC = [242, 194, 48];
const ALICE_OPTS = [[214, 64, 43], [224, 95, 160], [150, 70, 40]];
const BOB_OPTS = [[47, 95, 208], [30, 158, 143], [122, 63, 181]];
const PRIMES = [23, 101, 1009, 10007, 100003, 1000003];

const STEPS = [
  { t: 'Step 1 of 6: the problem', s: 'Alice and Bob want to share a secret colour. They have never met, and every pot of paint they send passes in front of Eve, who copies everything she sees.' },
  { t: 'Step 2 of 6: a public colour', s: 'They agree, in the open, on a starting colour: yellow. Eve sees it too. That is fine; it is not the secret.' },
  { t: 'Step 3 of 6: private colours', s: 'Each picks a private colour and never sends it anywhere. Tap a swatch to choose. Eve has no idea what they picked.' },
  { t: 'Step 4 of 6: mix and send', s: 'Each mixes their private colour into the yellow and sends the mix. Eve copies both mixes. Mixing paint is easy; separating a mix back into its ingredients is practically impossible.' },
  { t: 'Step 5 of 6: add your own secret', s: "Alice adds her private colour to Bob's mix. Bob adds his private colour to Alice's mix. Both pots now hold yellow + Alice's colour + Bob's colour, so they end up identical." },
  { t: 'Step 6 of 6: Eve is stuck', s: "Eve has yellow and both mixes, but never the private colours. Her best guess is to pour the two mixes together, which gives too much yellow: the wrong colour. To beat this she would have to un-mix paint. Diffie and Hellman's insight was to find a maths operation that behaves like paint: easy to mix, hard to un-mix." },
];

const CSS = `
.dh .dh-step{background:var(--surface-2);border-radius:var(--radius);padding:.75rem .9rem}
.dh .dh-step h3{margin:0 0 .3rem}
.dh .dh-step p{margin:0}
.dh svg{width:100%;max-width:520px;display:block;margin:0 auto;touch-action:manipulation}
.dh .dh-sw{min-width:44px;min-height:44px;padding:.3rem}
.dh .dh-sw[aria-pressed=true]{border-color:var(--accent);box-shadow:0 0 0 2px var(--accent)}
.dh .dh-pick{display:grid;grid-template-columns:1fr 1fr;gap:.5rem}
.dh .dh-grid{display:grid;grid-template-columns:1fr 1fr;gap:.5rem}
.dh .dh-box{background:var(--surface-2);border-radius:10px;padding:.55rem .7rem;font-size:.88rem;line-height:1.5}
.dh .dh-box b{display:block;margin-bottom:.15rem}
.dh .dh-key{font-size:1.25rem;font-weight:600}
.dh .dh-eve{border:1px dashed var(--bad);border-radius:10px;padding:.6rem .75rem;font-size:.88rem}
.dh .dh-ok{color:var(--good);font-weight:600}
.dh .dh-bad{color:var(--bad);font-weight:600}
.dh label{font-size:.88rem}
.dh .dh-small{font-size:.82rem}
`;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// Geometric-mean mixing behaves roughly like subtractive paint (yellow + blue gives green).
function mix(...cols) {
  const out = [0, 1, 2].map(i => Math.round(Math.exp(cols.reduce((s, c) => s + Math.log(Math.max(1, c[i])), 0) / cols.length)));
  return out;
}
const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;

export function modpow(b, e, m) {
  let r = 1; b %= m;
  while (e > 0) { if (e & 1) r = (r * b) % m; b = (b * b) % m; e = Math.floor(e / 2); }
  return r;
}
function primeFactors(n) {
  const f = [];
  for (let d = 2; d * d <= n; d++) { if (n % d === 0) { f.push(d); while (n % d === 0) n /= d; } }
  if (n > 1) f.push(n);
  return f;
}
export function primitiveRoot(p) {
  const fs = primeFactors(p - 1);
  for (let g = 2; g < p; g++) if (fs.every(q => modpow(g, (p - 1) / q, p) !== 1)) return g;
  return 2;
}
const mults = e => { let n = 0; while (e > 1) { n += (e & 1) ? 2 : 1; e = Math.floor(e / 2); } return n; };

export function mount(root, ctx = {}) {
  const box = el('div', 'dh stack');
  const style = el('style'); style.textContent = CSS;
  box.append(style);
  root.append(box);

  let alive = true, raf = 0, finished = false;
  const listeners = [];
  const on = (n, ev, fn) => { n.addEventListener(ev, fn); listeners.push([n, ev, fn]); };
  const clear = () => { for (const [n, e, f] of listeners.splice(0)) n.removeEventListener(e, f); if (raf) cancelAnimationFrame(raf); raf = 0; };
  const done = () => { if (!finished) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } } };

  const content = el('div', 'stack');
  box.append(content);

  // ---------------- Stage 1: paint ----------------
  let step = 0, aIdx = 0, bIdx = 0;

  function drawPaint() {
    const A = ALICE_OPTS[aIdx], B = BOB_OPTS[bIdx];
    const mA = mix(PUBLIC, A), mB = mix(PUBLIC, B);
    const fin = mix(PUBLIC, A, B);
    const eve = mix(PUBLIC, A, PUBLIC, B);
    const parts = [];
    const pot = (x, y, c, label, r = 18) => {
      parts.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${rgb(c)}" style="stroke:var(--border);stroke-width:1.5"/>`);
      if (label) parts.push(`<text x="${x}" y="${y + r + 13}" text-anchor="middle" style="fill:var(--muted);font-size:10.5px">${label}</text>`);
    };
    const head = (x, s, color) => parts.push(`<text x="${x}" y="18" text-anchor="middle" style="fill:${color};font-size:13px;font-weight:600">${s}</text>`);
    // Eve's strip
    parts.push(`<rect x="128" y="28" width="84" height="${step >= 5 ? 318 : 252}" rx="10" style="fill:none;stroke:var(--bad);stroke-dasharray:4 4"/>`);
    head(55, 'Alice', 'var(--text)'); head(285, 'Bob', 'var(--text)'); head(170, 'Eve sees', 'var(--bad)');
    if (step >= 1) { pot(55, 58, PUBLIC, 'public'); pot(285, 58, PUBLIC, 'public'); pot(170, 58, PUBLIC, 'public', 14); }
    if (step >= 2) { pot(55, 118, A, 'private'); pot(285, 118, B, 'private'); parts.push(`<text x="170" y="122" text-anchor="middle" style="fill:var(--muted);font-size:11px">? ? ?</text>`); }
    if (step >= 3) {
      pot(55, 178, mA, 'Alice’s mix'); pot(285, 178, mB, 'Bob’s mix');
      pot(152, 178, mA, '', 12); pot(188, 178, mB, '', 12);
      parts.push(`<text x="170" y="203" text-anchor="middle" style="fill:var(--muted);font-size:10.5px">both mixes</text>`);
      parts.push(`<path d="M78 172 C 120 150, 220 150, 262 172" style="fill:none;stroke:var(--muted);stroke-width:1.5" marker-end="url(#dh-ar)"/>`);
      parts.push(`<path d="M262 186 C 220 208, 120 208, 78 186" style="fill:none;stroke:var(--muted);stroke-width:1.5" marker-end="url(#dh-ar)"/>`);
    }
    if (step >= 4) {
      pot(55, 246, fin, 'Bob’s mix + mine', 20); pot(285, 246, fin, 'Alice’s mix + mine', 20);
      parts.push(`<text x="170" y="250" text-anchor="middle" style="fill:var(--good);font-size:11px;font-weight:600">same!</text>`);
      parts.push(`<path d="M80 246 L 140 246" style="stroke:var(--good);stroke-width:1.5;stroke-dasharray:3 3"/><path d="M200 246 L 260 246" style="stroke:var(--good);stroke-width:1.5;stroke-dasharray:3 3"/>`);
    }
    if (step >= 5) {
      pot(170, 300, eve, '', 15);
      parts.push(`<text x="170" y="336" text-anchor="middle" style="fill:var(--bad);font-size:10.5px">Eve’s best guess</text>`);
    }
    const h = step >= 5 ? 352 : 285;
    return `<svg viewBox="0 0 340 ${h}" role="img" aria-label="Paint mixing diagram"><defs><marker id="dh-ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 z" style="fill:var(--muted)"/></marker></defs>${parts.join('')}</svg>`;
  }

  function swatchBtn(c, pressed) {
    const b = el('button', 'btn dh-sw');
    b.setAttribute('aria-pressed', String(pressed));
    b.setAttribute('aria-label', 'Choose colour');
    b.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" style="width:24px"><circle cx="12" cy="12" r="10" fill="${rgb(c)}"/></svg>`;
    return b;
  }

  function renderPaint() {
    clear(); content.textContent = '';
    const card = el('div', 'dh-step');
    card.append(el('h3', '', STEPS[step].t), el('p', '', STEPS[step].s));
    content.append(card);
    const pic = el('div'); pic.innerHTML = drawPaint();
    content.append(pic);
    if (step === 2) {
      const pick = el('div', 'dh-pick');
      [[ALICE_OPTS, () => aIdx, i => { aIdx = i; }, 'Alice'], [BOB_OPTS, () => bIdx, i => { bIdx = i; }, 'Bob']].forEach(([opts, get, set, who]) => {
        const col = el('div', 'stack'); col.style.gap = '.3rem';
        col.append(el('span', 'muted dh-small', `${who}'s private colour`));
        const row = el('div', 'row');
        opts.forEach((c, i) => { const b = swatchBtn(c, get() === i); on(b, 'click', () => { set(i); renderPaint(); }); row.append(b); });
        col.append(row); pick.append(col);
      });
      content.append(pick);
    }
    const nav = el('div', 'row');
    const back = el('button', 'btn', 'Back'); back.disabled = step === 0;
    on(back, 'click', () => { step = Math.max(0, step - 1); renderPaint(); });
    nav.append(back);
    if (step < STEPS.length - 1) {
      const nx = el('button', 'btn primary', 'Next'); on(nx, 'click', () => { step++; renderPaint(); }); nav.append(nx);
    } else {
      const nx = el('button', 'btn primary', 'Now with numbers'); on(nx, 'click', () => renderNumbers()); nav.append(nx);
      done();
    }
    content.append(nav);
  }

  // ---------------- Stage 2: numbers ----------------
  let pIdx = 2, a = 6, b = 15;

  function renderNumbers() {
    clear(); content.textContent = '';
    const card = el('div', 'dh-step');
    card.append(el('h3', '', 'Now with numbers'));
    const p1 = el('p');
    p1.textContent = 'Swap paint for "clock arithmetic": mod p means "keep only the remainder after dividing by p", like a clock with p hours. Raising g to a power and wrapping around the clock is easy to do, but going backwards (finding the power from the result) is the hard "un-mixing" problem, called the discrete logarithm.';
    card.append(p1);
    content.append(card);

    const sizeLab = el('label'); const size = el('input', 'slider'); size.type = 'range'; size.min = '0'; size.max = String(PRIMES.length - 1); size.value = String(pIdx);
    size.setAttribute('aria-label', 'Size of the prime p');
    const aLab = el('label'); const aS = el('input', 'slider'); aS.type = 'range';
    aS.setAttribute('aria-label', "Alice's secret");
    const bLab = el('label'); const bS = el('input', 'slider'); bS.type = 'range';
    bS.setAttribute('aria-label', "Bob's secret");
    const pub = el('div', 'dh-box');
    const grid = el('div', 'dh-grid');
    const aliceBox = el('div', 'dh-box'), bobBox = el('div', 'dh-box');
    grid.append(aliceBox, bobBox);
    const match = el('div', 'dh-box');
    const eveBox = el('div', 'dh-eve');
    const eveOut = el('div', 'mono');
    const eveBtn = el('button', 'btn', 'Let Eve brute-force it');
    const eveRow = el('div', 'row'); eveRow.append(eveBtn);
    eveBox.append(el('b', '', 'Eve'), el('div', 'dh-small'), eveRow, eveOut);
    const eveInfo = eveBox.children[1];
    const note = el('p', 'muted dh-small', 'Each extra digit in p makes Eve’s search about 10 times longer, while Alice and Bob need only about 3 more multiplications each (using repeated squaring). Real systems use a p of about 617 digits (2048 bits), or elliptic curves with 256-bit keys. Attackers have cleverer methods than counting, but none come anywhere near breaking numbers that size on ordinary computers.');
    const backBtn = el('button', 'btn', 'Back to paint');
    content.append(sizeLab, size, aLab, aS, bLab, bS, pub, grid, match, eveBox, note, backBtn);

    let p, g;
    function update(resetSecrets) {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      pIdx = Number(size.value); p = PRIMES[pIdx]; g = primitiveRoot(p);
      aS.min = bS.min = '2'; aS.max = bS.max = String(p - 2);
      if (resetSecrets) {
        a = Math.max(2, Math.floor((p - 2) * 0.37)); b = Math.max(2, Math.floor((p - 2) * 0.71));
      }
      a = Math.min(Math.max(2, a), p - 2); b = Math.min(Math.max(2, b), p - 2);
      aS.value = String(a); bS.value = String(b);
      sizeLab.textContent = `Size of the public prime: p = ${p.toLocaleString('en')} (${String(p).length} digits)`;
      aLab.textContent = `Alice's secret a = ${a.toLocaleString('en')}`;
      bLab.textContent = `Bob's secret b = ${b.toLocaleString('en')}`;
      const A = modpow(g, a, p), B = modpow(g, b, p);
      const kA = modpow(B, a, p), kB = modpow(A, b, p);
      pub.textContent = '';
      pub.append(el('b', '', 'Public (everyone, including Eve, knows these)'));
      pub.append(el('span', 'mono', `p = ${p}, g = ${g}`));
      const side = (node, who, sec, secV, sent, other, otherV, key) => {
        node.textContent = '';
        node.append(el('b', '', who));
        node.append(el('div', 'mono', `secret ${sec} = ${secV}`));
        node.append(el('div', 'mono', `sends ${g}^${sec} mod ${p}`));
        node.append(el('div', 'mono', `= ${sent}`));
        node.append(el('div', 'mono', `gets ${otherV}, computes`));
        node.append(el('div', 'mono', `${otherV}^${sec} mod ${p}`));
        const k = el('div', 'mono dh-key', `key = ${key}`); node.append(k);
        node.append(el('div', 'muted dh-small', `about ${mults(secV) * 2} multiplications`));
      };
      side(aliceBox, 'Alice', 'a', a, A, 'B', B, kA);
      side(bobBox, 'Bob', 'b', b, B, 'A', A, kB);
      match.textContent = '';
      const ok = el('span', kA === kB ? 'dh-ok' : 'dh-bad', kA === kB ? `Same key: ${kA}. ` : 'Keys differ?! ');
      match.append(ok, document.createTextNode(`Both computed g^(a×b) mod p without ever sending a or b. Eve saw only ${A} and ${B}.`));
      eveInfo.textContent = `Eve knows p = ${p}, g = ${g} and Alice's message ${A}. To get the key she must find which power of ${g} gives ${A}, by trying powers one by one: up to ${(p - 1).toLocaleString('en')} tries.`;
      eveOut.textContent = '';
      eveBtn.disabled = false;
      eveBtn.dataset.target = String(A);
    }

    function bruteForce() {
      if (raf) cancelAnimationFrame(raf);
      const target = Number(eveBtn.dataset.target);
      let x = 0, cur = 1;
      const t0 = performance.now();
      eveBtn.disabled = true;
      const PER_FRAME = 1500; // fixed work per frame, so bigger p visibly takes longer
      const tick = () => {
        raf = 0;
        if (!alive) return;
        for (let i = 0; i < PER_FRAME; i++) {
          x++; cur = (cur * g) % p;
          if (cur === target) {
            const secs = ((performance.now() - t0) / 1000).toFixed(1);
            eveOut.textContent = `Found it: a = ${x.toLocaleString('en')} after ${x.toLocaleString('en')} tries (${secs} s at this demo's slow pace). With a she can compute the key ${modpow(modpow(g, b, p), x, p)}.`;
            eveBtn.disabled = false;
            return;
          }
        }
        eveOut.textContent = `Trying ${g}^${x.toLocaleString('en')}... no match yet (${x.toLocaleString('en')} tries)`;
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }

    on(size, 'input', () => update(true));
    on(aS, 'input', () => { a = Number(aS.value); update(false); });
    on(bS, 'input', () => { b = Number(bS.value); update(false); });
    on(eveBtn, 'click', bruteForce);
    on(backBtn, 'click', () => { step = STEPS.length - 1; renderPaint(); });
    update(false);
  }

  renderPaint();
  return () => { alive = false; clear(); box.remove(); };
}
