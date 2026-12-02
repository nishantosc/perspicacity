// Hamming(7,4): encode 4 bits with 3 parity bits, flip bits "in transit", and watch the checks find and fix the error.
export const meta = { id: 'hamming', title: 'Hamming codes: find the flipped bit' };

// Positions 1..7. Parity bits live at the powers of two (1, 2, 4).
const LABELS = ['p1', 'p2', 'd1', 'p4', 'd2', 'd3', 'd4'];
const DATA_POS = [3, 5, 6, 7];
const CHECKS = [
  { name: 'Check 1', parity: 1, covers: [1, 3, 5, 7] },
  { name: 'Check 2', parity: 2, covers: [2, 3, 6, 7] },
  { name: 'Check 4', parity: 4, covers: [4, 5, 6, 7] },
];

export function encode(data) { // data: 4 bits [d1,d2,d3,d4]
  const w = Array(8).fill(0);
  DATA_POS.forEach((p, i) => { w[p] = data[i]; });
  CHECKS.forEach(c => { w[c.parity] = c.covers.filter(p => p !== c.parity).reduce((s, p) => s ^ w[p], 0); });
  return w.slice(1);
}
export function syndrome(word) { // word: 7 bits
  return CHECKS.reduce((s, c) => s + (c.covers.reduce((x, p) => x ^ word[p - 1], 0) ? c.parity : 0), 0);
}

const CSS = `
.hm .hm-step{background:var(--surface-2);border-radius:var(--radius);padding:.75rem .9rem}
.hm .hm-step p{margin:.25rem 0 0}
.hm .hm-h{font-weight:600;font-size:.9rem;margin-bottom:.3rem}
.hm .hm-bits{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}
.hm .hm-data{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;max-width:260px}
.hm .hm-bit{font:inherit;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:56px;border:1px solid var(--border);border-radius:8px;background:var(--surface);color:var(--text);padding:.2rem 0;touch-action:manipulation}
.hm button.hm-bit{cursor:pointer}
.hm .hm-bit b{font-family:var(--mono);font-size:1.25rem;line-height:1.2}
.hm .hm-bit small{font-size:.68rem;color:var(--muted)}
.hm .hm-bit.par{background:var(--surface-2)}
.hm .hm-bit.flip{border-color:var(--bad);box-shadow:0 0 0 2px var(--bad)}
.hm .hm-bit.flip b{color:var(--bad)}
.hm .hm-bit.blame{border-color:var(--warn);box-shadow:0 0 0 2px var(--warn)}
.hm .hm-bit.fixed{border-color:var(--good);box-shadow:0 0 0 2px var(--good)}
.hm .hm-checks{display:grid;grid-template-columns:auto repeat(7,1fr) auto;gap:4px;align-items:center;font-size:.8rem}
.hm .hm-checks .c{height:22px;border-radius:5px;background:transparent;border:1px dashed var(--border)}
.hm .hm-checks .c.in{border:none;background:var(--good);opacity:.8}
.hm .hm-checks .c.in.fail{background:var(--bad)}
.hm .hm-ok{color:var(--good);font-weight:600}
.hm .hm-bad{color:var(--bad);font-weight:600}
.hm .hm-warn{color:var(--warn);font-weight:600}
.hm .hm-verdict{border-radius:var(--radius);padding:.7rem .85rem;background:var(--surface-2);border-left:3px solid var(--accent)}
.hm .hm-small{font-size:.82rem}
`;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

export function mount(root, ctx = {}) {
  const box = el('div', 'hm stack');
  const style = el('style'); style.textContent = CSS;
  box.append(style);
  root.append(box);

  let alive = true, finished = false;
  const listeners = [];
  const on = (n, ev, fn) => { n.addEventListener(ev, fn); listeners.push([n, ev, fn]); };
  const clear = () => { for (const [n, e, f] of listeners.splice(0)) n.removeEventListener(e, f); };
  const done = () => { if (!finished) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } } };

  let data = [1, 0, 1, 1];
  let flips = new Set();   // positions (1..7) flipped in transit
  let corrected = 0;       // position the receiver flipped back (0 = not yet)
  let fixedOnce = false;

  const content = el('div', 'stack');
  box.append(content);

  function render() {
    if (!alive) return;
    clear(); content.textContent = '';
    const sent = encode(data);
    const received = sent.map((b, i) => (flips.has(i + 1) ? b ^ 1 : b));
    const syn = syndrome(received);
    const afterFix = received.slice();
    if (corrected) afterFix[corrected - 1] ^= 1;
    const decoded = DATA_POS.map(p => afterFix[p - 1]);
    const decodedOk = decoded.every((b, i) => b === data[i]);

    const intro = el('div', 'hm-step');
    intro.append(el('strong', '', 'Seven bits that check each other'));
    intro.append(el('p', '', 'Your 4-bit message travels with 3 extra parity bits. Each parity bit makes the number of 1s in its group even. If noise flips one bit, the groups that fail point straight at it.'));
    content.append(intro);

    // 1. message
    const s1 = el('div');
    s1.append(el('div', 'hm-h', '1. Your message (tap to change)'));
    const dg = el('div', 'hm-data');
    data.forEach((b, i) => {
      const btn = el('button', 'hm-bit');
      btn.append(el('b', '', String(b)), el('small', '', `d${i + 1}`));
      btn.setAttribute('aria-label', `Message bit d${i + 1} is ${b}, tap to change`);
      on(btn, 'click', () => { data[i] ^= 1; flips = new Set(); corrected = 0; render(); });
      dg.append(btn);
    });
    s1.append(dg);
    content.append(s1);

    // 2. sent codeword
    const s2 = el('div');
    s2.append(el('div', 'hm-h', '2. Sent: message plus parity bits at positions 1, 2 and 4'));
    const sg = el('div', 'hm-bits');
    sent.forEach((b, i) => {
      const c = el('div', 'hm-bit' + (LABELS[i][0] === 'p' ? ' par' : ''));
      c.append(el('b', '', String(b)), el('small', '', `${i + 1}·${LABELS[i]}`));
      sg.append(c);
    });
    s2.append(sg);
    content.append(s2);

    // 3. received (tappable)
    const s3 = el('div');
    s3.append(el('div', 'hm-h', '3. Received: tap any bit to flip it in transit'));
    const rg = el('div', 'hm-bits');
    received.forEach((b, i) => {
      const pos = i + 1;
      let cls = 'hm-bit' + (LABELS[i][0] === 'p' ? ' par' : '');
      if (flips.has(pos)) cls += ' flip';
      if (!corrected && syn === pos) cls += ' blame';
      if (corrected === pos) cls += flips.has(pos) && flips.size === 1 ? ' fixed' : ' blame';
      const btn = el('button', cls);
      btn.append(el('b', '', String(b)), el('small', '', `${pos}·${LABELS[i]}`));
      btn.setAttribute('aria-label', `Received bit ${pos} is ${b}${flips.has(pos) ? ', flipped by noise' : ''}. Tap to flip.`);
      on(btn, 'click', () => { if (corrected) { flips = new Set(); } if (flips.has(pos)) flips.delete(pos); else flips.add(pos); corrected = 0; render(); });
      rg.append(btn);
    });
    s3.append(rg);
    content.append(s3);

    // 4. parity checks
    const s4 = el('div');
    s4.append(el('div', 'hm-h', '4. The receiver re-runs the three checks'));
    const cg = el('div', 'hm-checks');
    CHECKS.forEach(c => {
      const ones = c.covers.reduce((n, p) => n + received[p - 1], 0);
      const fail = ones % 2 === 1;
      cg.append(el('span', '', c.name));
      for (let p = 1; p <= 7; p++) {
        const cell = el('div', 'c' + (c.covers.includes(p) ? ' in' + (fail ? ' fail' : '') : ''));
        cg.append(cell);
      }
      cg.append(el('span', fail ? 'hm-bad' : 'hm-ok', fail ? `${ones} ones: odd ✗` : `${ones} ones: even ✓`));
    });
    s4.append(cg);
    s4.append(el('div', 'muted hm-small', 'Coloured cells show which positions each check covers. Every position has a unique pattern of checks, like a binary address.'));
    content.append(s4);

    // 5. verdict
    const v = el('div', 'hm-verdict');
    const failed = CHECKS.filter(c => syn & c.parity).map(c => c.parity);
    if (flips.size === 0) {
      v.append(el('span', 'hm-ok', 'All checks pass. '), document.createTextNode('Nothing went wrong in transit. Tap a bit in row 3 to play the noise.'));
    } else if (!corrected) {
      if (syn === 0) {
        v.append(el('span', 'hm-bad', 'All checks pass, but the message is damaged. '), document.createTextNode(`${flips.size} flips happened to cancel out in every group. Hamming(7,4) is built for one error; heavy noise can sneak past.`));
      } else {
        v.append(el('span', 'hm-warn', `Failed checks: ${failed.join(' + ')} = ${syn}. `), document.createTextNode(`The failing checks add up to position ${syn}, so the receiver blames bit ${syn}${flips.size > 1 ? '. But you flipped more than one bit...' : '.'} `));
        const fix = el('button', 'btn primary', `Flip bit ${syn} back`);
        on(fix, 'click', () => { corrected = syn; render(); });
        v.append(el('div', 'row'));
        v.lastChild.append(fix);
      }
    } else if (decodedOk && flips.size === 1) {
      v.append(el('span', 'hm-ok', 'Fixed! '), document.createTextNode(`Bit ${corrected} flipped back. The receiver reads ${decoded.join('')}, exactly what you sent, without asking for a resend. Now try flipping two bits.`));
      if (!fixedOnce) { fixedOnce = true; done(); }
    } else {
      v.append(el('span', 'hm-bad', 'Wrong fix. '), document.createTextNode(`With ${flips.size} flips, the checks pointed at bit ${corrected}, which was ${flips.has(corrected) ? 'one of them, but not the only one' : 'never touched'}. The receiver now reads ${decoded.join('')} but you sent ${data.join('')}. One error is fixable; two or more fool the code. Real memory adds an 8th overall parity bit so it can at least detect double errors (SECDED).`));
    }
    content.append(v);

    const resetRow = el('div', 'row');
    const reset = el('button', 'btn', 'Clear the noise');
    reset.disabled = flips.size === 0 && !corrected;
    on(reset, 'click', () => { flips = new Set(); corrected = 0; render(); });
    resetRow.append(reset);
    content.append(resetRow);

    content.append(el('p', 'muted hm-small', 'Where this lives today: ECC memory in servers uses Hamming-style codes to fix single flipped bits caused by electrical noise or cosmic rays, many times a day across a data centre. QR codes, phones, SSDs and deep-space probes use its descendants (Reed–Solomon, LDPC and others), which fix many errors at once.'));
  }

  render();
  return () => { alive = false; clear(); box.remove(); };
}
