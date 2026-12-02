// Proof-of-work: mine a toy 3-block chain with real SHA-256, then tamper with it.
export const meta = { id: 'proof-of-work', title: 'Proof-of-work: mine it, then try to cheat' };

// ---- Small pure-JS SHA-256 (used for the fast mining loop and as a fallback) ----
const K = new Uint32Array(64);
const H0 = new Uint32Array(8);
(function init() {
  const primes = [];
  for (let n = 2; primes.length < 64; n++) if (primes.every(p => n % p)) primes.push(n);
  const frac = x => ((x - Math.floor(x)) * 0x100000000) >>> 0;
  for (let i = 0; i < 64; i++) K[i] = frac(Math.cbrt(primes[i]));
  for (let i = 0; i < 8; i++) H0[i] = frac(Math.sqrt(primes[i]));
})();
const W = new Uint32Array(64);
const enc = new TextEncoder();

export function sha256Hex(str) {
  const msg = enc.encode(str);
  const len = msg.length;
  const total = ((len + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(total);
  buf.set(msg);
  buf[len] = 0x80;
  const bits = len * 8;
  buf[total - 4] = bits >>> 24; buf[total - 3] = bits >>> 16; buf[total - 2] = bits >>> 8; buf[total - 1] = bits;
  buf[total - 5] = Math.floor(bits / 0x100000000);
  let h0 = H0[0], h1 = H0[1], h2 = H0[2], h3 = H0[3], h4 = H0[4], h5 = H0[5], h6 = H0[6], h7 = H0[7];
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) {
      const j = off + i * 4;
      W[i] = (buf[j] << 24) | (buf[j + 1] << 16) | (buf[j + 2] << 8) | buf[j + 3];
    }
    for (let i = 16; i < 64; i++) {
      const a = W[i - 15], b = W[i - 2];
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + W[i]) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
  }
  let out = '';
  for (const v of [h0, h1, h2, h3, h4, h5, h6, h7]) out += (v >>> 0).toString(16).padStart(8, '0');
  return out;
}

async function subtleHex(str) {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(str));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const hasSubtle = () => typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function';

const ZERO = '0'.repeat(64);
const short = h => h.slice(0, 12) + '...' + h.slice(-4);
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

export function mount(el, ctx) {
  const root = document.createElement('div');
  root.className = 'stack';
  const uid = 'pow' + Math.random().toString(36).slice(2, 8);
  let alive = true, timer = 0, mining = -1, difficulty = 3, done = false, tampered = false;
  const blocks = [
    { txs: ['Coinbase: 50 to Alice', 'Alice pays Bob 5', 'Bob pays Carol 2'], nonce: 0 },
    { txs: ['Coinbase: 50 to Bob', 'Carol pays Dave 1', 'Alice pays Erin 10'], nonce: 0 },
    { txs: ['Coinbase: 50 to Carol', 'Erin pays Bob 3', 'Dave pays Alice 1'], nonce: 0 },
  ];

  root.innerHTML = `
    <style>
      .${uid}-blk{background:var(--surface-2);border:2px solid var(--border);border-radius:var(--radius);padding:.6rem;display:flex;flex-direction:column;gap:.35rem}
      .${uid}-blk.ok{border-color:var(--good)} .${uid}-blk.bad{border-color:var(--bad)}
      .${uid}-blk input.tx{width:100%;font-family:var(--mono);font-size:.8rem;padding:.3rem .45rem}
      .${uid}-kv{font-family:var(--mono);font-size:.75rem;word-break:break-all}
      .${uid}-link{text-align:center;font-size:.8rem;font-weight:600}
      .${uid}-zero{color:var(--good);font-weight:700}
    </style>
    <p data-k="guide" style="margin:0"></p>
    <div class="card" style="padding:.75rem">
      <label for="${uid}-d" style="font-size:.9rem">Difficulty: hash must start with <strong data-k="dlab"></strong> zero hex digit(s) <span class="muted" data-k="odds"></span></label>
      <input id="${uid}-d" type="range" class="slider" min="1" max="5" step="1" value="3" data-k="diff">
    </div>
    <div data-k="chain" class="stack" style="gap:.25rem"></div>
    <div class="row">
      <button class="btn" data-k="tamper">Tamper with block 1</button>
      <button class="btn ghost" data-k="reset">Reset</button>
    </div>
    <p class="muted" data-k="check" style="font-size:.8rem;margin:0"></p>`;
  el.appendChild(root);
  const $ = k => root.querySelector(`[data-k="${k}"]`);

  const prevOf = i => (i === 0 ? ZERO : hashOf(i - 1));
  const content = i => `prev:${prevOf(i)}\n${blocks[i].txs.join('\n')}\nnonce:`;
  const hashCache = new Map();
  function hashOf(i) {
    const key = i + '|' + (i ? hashOf(i - 1) : '') + '|' + blocks[i].txs.join('\n') + '|' + blocks[i].nonce;
    if (!hashCache.has(key)) { if (hashCache.size > 200) hashCache.clear(); hashCache.set(key, sha256Hex(content(i) + blocks[i].nonce)); }
    return hashCache.get(key);
  }
  const target = () => '0'.repeat(difficulty);
  const valid = i => hashOf(i).startsWith(target());
  const chainValidUpTo = i => { for (let j = 0; j <= i; j++) if (!valid(j)) return false; return true; };

  function guide() {
    const allOk = chainValidUpTo(2);
    if (mining >= 0) return `**Mining block ${mining + 1}...** Trying nonce after nonce. There is no shortcut: each guess is a fresh lottery ticket.`;
    if (tampered && !allOk) return '**You cheated, and everyone can see it.** Changing a transaction changed block 1\'s hash, so its proof-of-work no longer fits. Block 2 stores that hash as its "previous" field, so block 2\'s hash changed too, and so on down the chain. To get away with it you would have to re-mine every later block faster than the whole honest network keeps adding new ones.';
    if (tampered && allOk) return '**You re-mined the whole chain.** Fine with 3 toy blocks. In Bitcoin the honest network adds a block about every 10 minutes using enormous computing power, so an attacker with less than half of it falls further behind every minute.';
    if (allOk) return '**The chain is valid.** Each block\'s hash meets the target and each block carries the previous block\'s hash. Now tap **Tamper with block 1** (or edit any transaction yourself).';
    const first = [0, 1, 2].find(i => !valid(i));
    return `**Block ${first + 1} is not mined yet.** Its hash does not start with ${difficulty} zero(s). Tap **Mine** to search for a nonce that makes it fit. Try difficulty 5 later and feel the cost grow.`;
  }

  function fmt(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>'); }

  function renderChain() {
    const chain = $('chain');
    // Preserve focus/caret if user is typing in a transaction field.
    const act = document.activeElement;
    const focusKey = act && root.contains(act) && act.dataset.tx ? act.dataset.tx : null;
    const caret = focusKey ? act.selectionStart : 0;
    // 'ok' = meets target; 'new' = never mined and untouched; 'bad' = mined once but now broken.
    const state = i => (valid(i) ? 'ok' : (blocks[i].nonce === 0 && !tampered ? 'new' : 'bad'));
    chain.innerHTML = blocks.map((b, i) => {
      const h = hashOf(i);
      const st = state(i);
      const ok = st === 'ok';
      const zeros = h.match(/^0*/)[0].length;
      const hDisp = `<span class="${uid}-zero">${h.slice(0, zeros)}</span>${h.slice(zeros, 20)}...`;
      let link = '';
      if (i > 0) {
        const ps = state(i - 1);
        const [col, txt] = ps === 'ok' ? ['var(--good)', 'linked by hash'] : ps === 'new' ? ['var(--muted)', 'waits for the block above to be mined'] : ['var(--bad)', 'link broken: previous block is invalid'];
        link = `<div class="${uid}-link" style="color:${col}">&#8595; ${txt}</div>`;
      }
      const chipStyle = ok ? '' : st === 'new' ? 'background:transparent;color:var(--muted);border:1px solid var(--border)' : 'background:transparent;color:var(--bad);border:1px solid var(--bad)';
      return `${link}<div class="${uid}-blk ${st === 'new' ? '' : st}">
        <div class="row" style="justify-content:space-between"><strong>Block ${i + 1}</strong>
          <span class="chip" style="${chipStyle}">${ok ? 'valid' : st === 'new' ? 'not mined yet' : 'invalid'}</span></div>
        <div class="${uid}-kv muted">prev: ${short(prevOf(i))}</div>
        ${b.txs.map((t, j) => `<input class="tx" data-tx="${i}-${j}" value="${esc(t)}" aria-label="Block ${i + 1} transaction ${j + 1}">`).join('')}
        <div class="${uid}-kv">nonce: <strong>${b.nonce}</strong></div>
        <div class="${uid}-kv">hash: ${hDisp}</div>
        <div class="row"><button class="btn${ok ? '' : ' primary'}" data-mine="${i}" ${mining >= 0 && mining !== i ? 'disabled' : ''}>${mining === i ? 'Stop' : 'Mine'}</button>
          <span class="muted" style="font-size:.8rem" data-stat="${i}">${b.stat || ''}</span></div>
      </div>`;
    }).join('');
    if (focusKey) {
      const inp = chain.querySelector(`[data-tx="${focusKey}"]`);
      if (inp) { inp.focus(); try { inp.setSelectionRange(caret, caret); } catch (e) { /* ignore */ } }
    }
  }

  function render() {
    $('dlab').textContent = difficulty;
    $('odds').textContent = `(about 1 in ${(16 ** difficulty).toLocaleString('en')} guesses)`;
    $('guide').innerHTML = fmt(guide());
    renderChain();
    $('tamper').disabled = mining >= 0;
    if (tampered && !done && !chainValidUpTo(2)) { done = true; try { ctx && ctx.done && ctx.done(); } catch (e) { /* ignore */ } }
    scheduleCheck();
  }

  let checkTimer = 0;
  function scheduleCheck() {
    clearTimeout(checkTimer);
    checkTimer = setTimeout(async () => {
      if (!alive) return;
      if (!hasSubtle()) { $('check').textContent = 'Hashes computed with a small built-in SHA-256 (Web Crypto is unavailable here).'; return; }
      try {
        const results = await Promise.all([0, 1, 2].map(i => subtleHex(content(i) + blocks[i].nonce)));
        if (!alive) return;
        const same = results.every((r, i) => r === hashOf(i));
        $('check').textContent = same
          ? 'Every hash shown is real SHA-256, double-checked with your browser\'s built-in Web Crypto.'
          : 'Warning: Web Crypto disagrees with the built-in SHA-256.';
      } catch (e) { if (alive) $('check').textContent = 'Hashes computed with a small built-in SHA-256.'; }
    }, 150);
  }

  function stopMining() { clearTimeout(timer); timer = 0; mining = -1; }

  function startMining(i) {
    stopMining();
    mining = i;
    const b = blocks[i];
    const base = content(i);
    const t = target();
    let nonce = 0, tries = 0;
    const t0 = performance.now();
    const statEl = () => root.querySelector(`[data-stat="${i}"]`);
    b.stat = '';
    render();
    const chunk = () => {
      if (!alive || mining !== i) return;
      const end = performance.now() + 14;
      while (performance.now() < end) {
        for (let k = 0; k < 200; k++) {
          tries++;
          if (sha256Hex(base + nonce).startsWith(t)) {
            b.nonce = nonce;
            const secs = (performance.now() - t0) / 1000;
            b.stat = `found after ${tries.toLocaleString('en')} tries in ${secs.toFixed(2)} s`;
            mining = -1; timer = 0;
            render();
            return;
          }
          nonce++;
        }
      }
      const s = statEl();
      if (s) s.textContent = `${tries.toLocaleString('en')} tries, ${((performance.now() - t0) / 1000).toFixed(1)} s...`;
      timer = setTimeout(chunk, 0);
    };
    timer = setTimeout(chunk, 0);
  }

  const onClick = e => {
    const m = e.target.closest('[data-mine]');
    if (m) {
      const i = +m.dataset.mine;
      if (mining === i) { blocks[i].stat = 'stopped'; stopMining(); render(); }
      else startMining(i);
      return;
    }
    const k = e.target.closest('[data-k]')?.dataset.k;
    if (k === 'tamper') {
      blocks[0].txs[1] = 'Alice pays Bob 500';
      tampered = true;
      render();
    } else if (k === 'reset') {
      stopMining();
      blocks[0].txs[1] = 'Alice pays Bob 5';
      blocks.forEach(b => { b.nonce = 0; b.stat = ''; });
      tampered = false;
      render();
    }
  };
  const onInput = e => {
    if (e.target.dataset.k === 'diff') {
      difficulty = +e.target.value;
      if (mining >= 0) { blocks[mining].stat = 'stopped (difficulty changed)'; stopMining(); }
      render();
      return;
    }
    const tx = e.target.dataset.tx;
    if (tx) {
      const [i, j] = tx.split('-').map(Number);
      if (mining >= 0) { blocks[mining].stat = 'stopped (block changed)'; stopMining(); }
      blocks[i].txs[j] = e.target.value;
      if (blocks.some(b => b.nonce !== 0)) tampered = true;
      render();
    }
  };
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  render();

  return () => {
    alive = false;
    clearTimeout(timer);
    clearTimeout(checkTimer);
    mining = -1;
    root.removeEventListener('click', onClick);
    root.removeEventListener('input', onInput);
    root.remove();
  };
}
