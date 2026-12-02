// Password cracker: estimate how long a password survives, then watch a simulated dictionary + rules attack.
export const meta = { id: 'password-cracker', title: 'How fast would you fall?' };

// Very common passwords (public "worst passwords" style list). Position = how early an attacker tries it.
const COMMON = ('123456 password 123456789 12345678 12345 qwerty 111111 1234567 dragon 123123 baseball abc123 football monkey letmein ' +
  '696969 shadow master 666666 qwertyuiop 123321 mustang 1234567890 michael 654321 superman 1qaz2wsx 7777777 121212 000000 qazwsx ' +
  '123qwe killer trustno1 jordan jennifer zxcvbnm asdfgh hunter buster soccer harley batman andrew tigger sunshine iloveyou charlie ' +
  'robert thomas hockey ranger daniel starwars 112233 george computer michelle jessica pepper 1111 zxcvbn 555555 11111111 131313 ' +
  'freedom 777777 pass maggie 159753 aaaaaa ginger princess joshua cheese amanda summer love ashley nicole chelsea matthew access ' +
  'yankees 987654321 dallas austin thunder taylor matrix welcome admin login passw0rd hello secret').split(' ');
// A small dictionary of everyday words and names (a real attacker uses millions).
const WORDS = ('the and love you baby angel apple banana orange lemon cherry peach mango grape tiger lion bear wolf eagle shark horse ' +
  'dog cat puppy kitty bunny duck fish bird dragon monkey donkey unicorn pony panda koala zebra rabbit turtle snake spider ' +
  'red blue green yellow purple pink black white silver gold brown orange happy lucky sunny cool super magic secret hidden ' +
  'summer winter spring autumn january february march april may june july august september october november december ' +
  'monday friday sunday morning night star moon sun sky rain snow storm thunder fire water earth ocean river forest mountain ' +
  'football soccer baseball hockey tennis golf rugby cricket ninja pirate wizard knight king queen prince princess master ' +
  'hunter killer shadow ghost angel devil heaven hello welcome password letmein login admin secret freedom trust money cash ' +
  'family friend forever always never heart kiss sweet sugar honey candy chocolate cookie pizza burger coffee summer beach ' +
  'london paris berlin tokyo texas london michael david james john robert daniel thomas george charlie sam alex chris jordan ' +
  'jessica jennifer ashley amanda nicole sarah emma olivia sophie lily grace maggie ginger pepper buster max bella lucy ' +
  'computer internet google gamer player music guitar piano rock metal jazz dance party school college student teacher ' +
  'mother father sister brother house home garden flower rose daisy tree leaf apple orange car truck bike rocket space ' +
  'matrix starwars batman superman spiderman hulk thor marvel pokemon mario zelda minecraft fortnite soccer jesus god ' +
  'victory winner champion success power energy dream hope faith peace smile funny crazy silly happy sexy hot cold').split(' ');
const COMMON_SET = new Map(COMMON.map((w, i) => [w, i + 1]));
const WORD_SET = new Set(WORDS);
const LEET = { '@': 'a', '4': 'a', '3': 'e', '1': 'i', '!': 'i', '0': 'o', '$': 's', '5': 's', '7': 't', '+': 't' };
const KEYROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1234567890', 'abcdefghijklmnopqrstuvwxyz', '0987654321'];

const RATES = [
  { id: 'online', label: 'Online, rate-limited', note: 'a website that locks you out after a few wrong tries: about 100 guesses an hour', perSec: 100 / 3600 },
  { id: 'fast', label: 'Offline, fast hash, one laptop', note: 'a stolen database of fast, unsalted hashes: about a billion guesses a second', perSec: 1e9 },
  { id: 'gpu', label: 'Offline, GPU cracking rig', note: 'several graphics cards working together: about 100 billion guesses a second', perSec: 1e11 },
];

const log2 = Math.log2;
function classOf(ch) { return /[a-z]/.test(ch) ? 26 : /[A-Z]/.test(ch) ? 26 : /[0-9]/.test(ch) ? 10 : 33; }
function pool(pw) {
  let p = 0;
  if (/[a-z]/.test(pw)) p += 26; if (/[A-Z]/.test(pw)) p += 26; if (/[0-9]/.test(pw)) p += 10; if (/[^a-zA-Z0-9]/.test(pw)) p += 33;
  return p || 1;
}
function caseFactor(sub) {
  const up = (sub.match(/[A-Z]/g) || []).length, letters = (sub.match(/[a-zA-Z]/g) || []).length;
  if (!up) return [1, ''];
  if (up === letters) return [2, 'all caps'];
  if (up === 1 && /^[A-Z]/.test(sub)) return [2, 'capitalised'];
  return [Math.min(2 ** Math.min(up, letters - up) * 4, 1000), 'mixed case'];
}
function unleet(s) {
  let n = 0, out = '';
  for (const ch of s) { if (LEET[ch]) { out += LEET[ch]; n++; } else out += ch; }
  return [out, n];
}

// Cheap pattern-based estimate in the spirit of zxcvbn: split the password into the cheapest-to-guess pieces.
export function estimate(pw) {
  const n = pw.length;
  if (!n) return { bits: 0, guesses: 1, parts: [] };
  const best = new Array(n + 1).fill(Infinity), back = new Array(n + 1).fill(null);
  best[0] = 0;
  for (let i = 0; i < n; i++) {
    if (!isFinite(best[i])) continue;
    for (let j = i + 1; j <= Math.min(n, i + 24); j++) {
      const sub = pw.slice(i, j), low = sub.toLowerCase(), opts = [];
      const [ul, nl] = unleet(low);
      const [cf, cname] = caseFactor(sub);
      const lf = nl ? Math.min(2 ** nl, 64) : 1;
      if (COMMON_SET.has(low)) opts.push([COMMON_SET.get(low) * cf, `very common password${cname ? ', ' + cname : ''}`]);
      else if (nl && COMMON_SET.has(ul)) opts.push([COMMON_SET.get(ul) * cf * lf, 'common password with symbol swaps']);
      if (sub.length >= 3 && /[a-z]/.test(ul)) {
        if (WORD_SET.has(low)) opts.push([20000 * cf, `dictionary word${cname ? ', ' + cname : ''}`]);
        else if (nl && WORD_SET.has(ul)) opts.push([20000 * cf * lf, 'dictionary word with symbol swaps']);
        else if (sub.length >= 4 && sub.length <= 10 && /^[a-z]+$/i.test(sub)) {
          const v = (low.match(/[aeiouy]/g) || []).length / sub.length;
          if (v >= 0.25 && v <= 0.6 && !/[^aeiouy]{4}/.test(low)) opts.push([150000 * cf, `probably a word${cname ? ', ' + cname : ''} (big dictionaries have ~150,000)`]);
        }
      }
      if (/^(19|20)\d\d$/.test(sub)) opts.push([150, 'year']);
      if (/^\d+$/.test(sub)) opts.push([10 ** sub.length, `${sub.length} digit${sub.length > 1 ? 's' : ''}`]);
      if (sub.length >= 3 && KEYROWS.some(r => r.includes(low))) opts.push([100 * sub.length, 'keyboard or alphabet run']);
      if (sub.length >= 3 && /^(.)\1+$/.test(sub)) opts.push([classOf(sub[0]) * sub.length, 'repeated character']);
      if (sub.length === 1) opts.push([classOf(sub), /[a-z]/.test(sub) ? 'random lowercase' : /[A-Z]/.test(sub) ? 'random uppercase' : /\d/.test(sub) ? 'random digit' : 'random symbol']);
      for (const [g, label] of opts) {
        const c = best[i] + log2(g);
        if (c < best[j]) { best[j] = c; back[j] = { i, label, sub }; }
      }
    }
  }
  // walk back and merge runs of random characters
  let parts = [], j = n;
  while (j > 0) { const b = back[j]; parts.unshift({ text: b.sub, label: b.label }); j = b.i; }
  const merged = [];
  for (const p of parts) {
    const last = merged[merged.length - 1];
    if (last && p.label.startsWith('random') && last.label.startsWith('random')) { last.text += p.text; last.label = 'random characters'; }
    else if (last && /^\d+$/.test(last.text) && /^\d+$/.test(p.text) && / digits?$/.test(last.label) && / digits?$/.test(p.label)) { last.text += p.text; last.label = `${last.text.length} digits`; }
    else merged.push({ ...p });
  }
  // a small penalty for how many ways the pieces could be arranged
  let fact = 0; for (let k = 2; k <= merged.length; k++) fact += log2(k);
  const patternBits = best[n] + fact;
  const bruteBits = n * log2(pool(pw));
  const bits = Math.min(patternBits, bruteBits);
  return { bits, guesses: 2 ** bits, parts: bits === bruteBits && bruteBits < patternBits ? [{ text: pw, label: 'brute force is cheaper' }] : merged };
}

export function human(sec) {
  if (sec < 1) return 'instantly';
  const units = [['second', 60], ['minute', 60], ['hour', 24], ['day', 30.44], ['month', 12], ['year', 100]];
  let v = sec;
  for (const [u, k] of units) { if (v < k) { const r = Math.round(v); return `${r} ${u}${r === 1 ? '' : 's'}`; } v /= k; }
  const years = sec / 3.156e7;
  if (years < 1e6) return `${Math.round(years / 100).toLocaleString('en')} centur${Math.round(years / 100) === 1 ? 'y' : 'ies'}`;
  if (years < 1.38e10) return `${(years / 1e6 < 1000 ? Math.round(years / 1e6) + ' million' : Math.round(years / 1e9) + ' billion')} years`;
  return 'longer than the universe has existed';
}

// ---------- the attack simulation ----------
const SAMPLES = ['123456', 'chocolate', 'Monkey99', 'Football2019', 'p@ssw0rd', 'dragonmaster', 'zq7m', 'Unicorn&3x', 'glacier-tuba-wombat-ninja', 'mY dog eats 7 lemons', 'q8$Lm2!vR9zT', 'iloveyou1'];
const SUFFIXES = (() => {
  const s = ['', '!', '!!', '1', '12', '123', '1234', '01', '007', '69'];
  for (let i = 0; i < 100; i++) s.push(String(i).padStart(2, '0'));
  for (let y = 1950; y <= 2030; y++) s.push(String(y));
  return [...new Set(s)];
})();
const LEET_FWD = { a: ['@', '4'], e: ['3'], i: ['1', '!'], o: ['0'], s: ['$', '5'], t: ['7'] };
function leetVariants(w) {
  let out = [''];
  for (const ch of w) {
    const alts = [ch, ...(LEET_FWD[ch] || [])];
    const next = [];
    for (const p of out) for (const a of alts) { if (next.length < 64) next.push(p + a); }
    out = next;
  }
  return out.filter(v => v !== w);
}
const ATTACK_WORDS = [...new Set(WORDS)];
const BRUTE = 'abcdefghijklmnopqrstuvwxyz0123456789';
const BRUTE_MAX = 5;
function bruteTotal() { let t = 0; for (let l = 1; l <= BRUTE_MAX; l++) t += 36 ** l; return t; }
function bruteIndex(pw) {
  if (pw.length > BRUTE_MAX || ![...pw].every(c => BRUTE.includes(c))) return -1;
  let off = 0; for (let l = 1; l < pw.length; l++) off += 36 ** l;
  let v = 0; for (const c of pw) v = v * 36 + BRUTE.indexOf(c);
  return off + v;
}
function bruteString(k) {
  let l = 1; while (k >= 36 ** l) { k -= 36 ** l; l++; }
  let s = ''; for (let i = 0; i < l; i++) { s = BRUTE[k % 36] + s; k = Math.floor(k / 36); }
  return s;
}
// Each stage is a generator of candidate guesses (except brute force, which is counted arithmetically).
const STAGES = [
  { name: 'Top common passwords', gen: function* () { yield* COMMON; } },
  { name: 'Dictionary words', gen: function* () { yield* ATTACK_WORDS; } },
  { name: 'Words + capitals + numbers/years', gen: function* () { for (const w of ATTACK_WORDS.concat(COMMON)) { const caps = [w, w[0].toUpperCase() + w.slice(1), w.toUpperCase()]; for (const c of caps) for (const s of SUFFIXES) yield c + s; } } },
  { name: 'Symbol swaps (a to @, o to 0...)', gen: function* () { for (const w of COMMON.concat(ATTACK_WORDS)) for (const v of leetVariants(w)) { yield v; yield v + '1'; yield v + '!'; } } },
  { name: 'Two words glued together', gen: function* () { for (const a of ATTACK_WORDS) for (const b of ATTACK_WORDS) yield a + b; } },
  { name: 'Brute force: a-z and 0-9, up to 5 characters', brute: true },
];

const CSS = `
.pc .pc-in{width:100%;font-family:var(--mono);font-size:1.15rem;padding:.7rem .8rem}
.pc .pc-priv{font-size:.8rem;color:var(--muted);display:flex;gap:.35rem;align-items:flex-start}
.pc .pc-bits{font-size:2rem;font-weight:800;font-variant-numeric:tabular-nums;line-height:1}
.pc .pc-meter{display:grid;grid-template-columns:repeat(10,1fr);gap:3px;flex:1;min-width:140px}
.pc .pc-meter i{height:12px;border-radius:3px;background:var(--surface-2);transition:background .25s,transform .25s}
.pc .pc-meter i.on{transform:scaleY(1.15)}
.pc .pc-row{display:grid;grid-template-columns:1fr auto;gap:.15rem .6rem;align-items:baseline}
.pc .pc-row .t{font-weight:600;text-align:right;font-variant-numeric:tabular-nums}
.pc .pc-track{grid-column:1/-1;height:10px;background:var(--surface-2);border-radius:99px;overflow:hidden}
.pc .pc-track>div{height:100%;border-radius:99px;transition:width .35s,background .35s}
.pc .pc-parts{display:flex;flex-wrap:wrap;gap:.35rem}
.pc .pc-part{border:1px solid var(--border);border-radius:8px;padding:.15rem .5rem;font-size:.8rem;background:var(--surface-2)}
.pc .pc-part b{font-family:var(--mono);font-weight:600}
.pc .pc-tabs{display:grid;grid-template-columns:1fr 1fr;gap:.4rem}
.pc .btn.on{background:var(--accent-soft);border-color:var(--accent);color:var(--accent);font-weight:600}
.pc .pc-cmp{display:grid;grid-template-columns:1fr;gap:.5rem}
.pc .pc-pw{display:flex;justify-content:space-between;align-items:center;gap:.5rem;padding:.55rem .7rem;border:2px solid var(--border);border-radius:10px;background:var(--surface);font-family:var(--mono);font-size:.9rem;cursor:pointer;min-height:44px;transition:border-color .2s,background .3s,transform .2s;text-align:left;width:100%;color:var(--text)}
.pc .pc-pw.pick{border-color:var(--accent);background:var(--accent-soft)}
.pc .pc-pw.fell{border-color:var(--bad);background:color-mix(in srgb,var(--bad) 12%,var(--surface));animation:pc-shake .4s}
.pc .pc-pw.fell .pw{text-decoration:line-through;text-decoration-color:var(--bad)}
.pc .pc-pw.stood{border-color:var(--good);background:color-mix(in srgb,var(--good) 12%,var(--surface))}
.pc .pc-pw small{font-family:var(--font);color:var(--muted);text-align:right;font-size:.72rem}
.pc .pc-tick{font-family:var(--mono);font-size:.85rem;background:var(--text);color:var(--bg);border-radius:8px;padding:.45rem .7rem;display:flex;justify-content:space-between;gap:.5rem;overflow:hidden;white-space:nowrap}
.pc .pc-stages{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:.2rem;font-size:.82rem}
.pc .pc-stages li{display:flex;gap:.4rem;align-items:center;color:var(--muted)}
.pc .pc-stages li.cur{color:var(--accent);font-weight:600}.pc .pc-stages li.done{color:var(--text)}
.pc .pc-res{border:2px solid var(--accent);border-radius:var(--radius);padding:.7rem .85rem;animation:pc-in .4s}
@keyframes pc-shake{0%,100%{transform:none}25%{transform:translateX(-4px)}50%{transform:translateX(4px)}75%{transform:translateX(-2px)}}
@keyframes pc-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
`;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function mount(el, ctx = {}) {
  const root = document.createElement('div');
  root.className = 'pc stack';
  const uid = 'pc' + Math.random().toString(36).slice(2, 8);
  root.innerHTML = `<style>${CSS}</style>
    <div class="pc-tabs" role="tablist"><button class="btn on" data-tab="meter">Strength meter</button><button class="btn" data-tab="game">Beat the dictionary</button></div>
    <div data-k="meter" class="stack"></div>
    <div data-k="game" class="stack" hidden></div>`;
  el.appendChild(root);
  const $ = k => root.querySelector(`[data-k="${k}"]`);
  const rm = () => document.documentElement.classList.contains('reduce-motion');
  let alive = true, raf = 0, finished = false;
  const finish = () => { if (!finished) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } } };

  // ---------- meter ----------
  $('meter').innerHTML = `
    <label for="${uid}-pw" style="font-weight:600">Type a password to test</label>
    <input id="${uid}-pw" class="pc-in" type="password" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="try: Summer2024!" data-k="pw">
    <div class="row" style="justify-content:space-between"><label class="small row" style="gap:.35rem;cursor:pointer"><input type="checkbox" data-k="show"> show it</label>
      <span class="pc-priv">Never stored or sent anywhere: it stays in this page and is forgotten when you leave. Still, test a similar pattern rather than your real password.</span></div>
    <div class="row" style="gap:.4rem"><span class="small muted">Try:</span>${['password1', 'P@ssw0rd!', 'Summer2024!', 'kT9#q', 'tiger', 'purple-tractor-ocean-lamp', 'xkqmvbzrtpwl'].map(s => `<button class="btn small" data-try="${esc(s)}">${esc(s)}</button>`).join('')}</div>
    <div class="card stack" style="gap:.6rem">
      <div class="row" style="gap:.9rem"><div><div class="pc-bits" data-k="bits">0</div><div class="small muted">bits of guessing</div></div><div class="pc-meter" data-k="bar">${'<i></i>'.repeat(10)}</div></div>
      <div class="pc-parts" data-k="parts"></div>
      <div data-k="rates" class="stack" style="gap:.55rem"></div>
    </div>
    <div class="card stack" style="gap:.5rem">
      <strong>Why length beats complexity</strong>
      <p class="small" style="margin:0" data-k="why">Every extra random character multiplies the attacker's work. Swapping <span class="mono">a</span> for <span class="mono">@</span> barely helps: crackers try those swaps early.</p>
      <div class="pc-cmp" data-k="cmp"></div>
    </div>`;

  const cmpRows = [
    ['8 random characters from all 95 keys', 8 * log2(95)],
    ['4 random common words (from a 7,776-word list)', 4 * log2(7776)],
    ['16 random lowercase letters', 16 * log2(26)],
    ['6 random common words', 6 * log2(7776)],
  ];
  $('cmp').innerHTML = cmpRows.map(([t, b]) => `<div class="pc-row"><span class="small">${t}</span><span class="t small">${b.toFixed(0)} bits</span><div class="pc-track"><div style="width:${Math.min(100, b)}%;background:var(--accent)"></div></div></div>`).join('') +
    '<p class="small muted" style="margin:0">Each extra bit doubles the guesses needed. Random words are easy to remember and pile up bits fast. The catch: they must be <em>randomly</em> chosen, not a famous phrase.</p>';

  function colorFor(sec) { return sec < 86400 ? 'var(--bad)' : sec < 3.156e9 ? 'var(--warn)' : 'var(--good)'; }
  function updateMeter() {
    const pw = $('pw').value, show = $('show').checked;
    const est = estimate(pw);
    $('bits').textContent = Math.round(est.bits);
    const segs = Math.min(10, Math.round(est.bits / 10));
    const fills = est.bits < 28 ? 'var(--bad)' : est.bits < 60 ? 'var(--warn)' : 'var(--good)';
    [...$('bar').children].forEach((c, i) => { c.style.background = i < segs ? fills : ''; c.classList.toggle('on', i < segs); });
    $('parts').innerHTML = pw ? est.parts.map(p => `<span class="pc-part">${show ? `<b>${esc(p.text)}</b> ` : ''}${esc(p.label)}</span>`).join('') : '<span class="small muted">Your password will be split into the pieces an attacker would guess.</span>';
    $('rates').innerHTML = RATES.map(r => {
      const sec = pw ? est.guesses / r.perSec : 0;
      const w = pw ? Math.max(3, Math.min(100, (Math.log10(Math.max(sec, 1)) / 17) * 100)) : 0;
      return `<div class="pc-row"><span><span style="font-weight:600">${r.label}</span><br><span class="small muted">${r.note}</span></span><span class="t" style="color:${pw ? colorFor(sec) : 'var(--muted)'}">${pw ? human(sec) : '-'}</span><div class="pc-track"><div style="width:${w}%;background:${colorFor(sec)}"></div></div></div>`;
    }).join('');
    if (pw) {
      const l = pw.length, p = pool(pw);
      $('why').innerHTML = `Your password has <strong>${l}</strong> characters drawn from a pool of about <strong>${p}</strong>. One more random character would multiply brute-force work by <strong>${p}</strong>. Swapping a letter for a lookalike symbol only about doubles it, because crackers try common swaps early.`;
    }
  }
  const onInput = e => { if (e.target.dataset.k === 'pw' || e.target.dataset.k === 'show') { if (e.target.dataset.k === 'show') $('pw').type = e.target.checked ? 'text' : 'password'; updateMeter(); } };
  root.addEventListener('input', onInput);
  root.addEventListener('change', onInput);
  updateMeter();

  // ---------- game ----------
  let picks = new Set(), phase = 'pick', results = {}, attack = null;
  function renderGame() {
    const g = $('game');
    const intro = phase === 'pick'
      ? '<p style="margin:0"><strong>Beat the dictionary.</strong> An attacker has stolen these 12 passwords\' hashes. Their script tries common passwords, then dictionary words with tweaks, then pure brute force. <strong>Tap the ones you think will survive</strong>, then launch the attack.</p>'
      : '';
    g.innerHTML = `${intro}
      <div class="pc-cmp" data-k="list">${SAMPLES.map(s => {
        const r = results[s];
        const cls = r && r.fell ? 'fell' : phase === 'end' ? 'stood' : picks.has(s) ? 'pick' : '';
        const verdict = phase === 'end' ? ((!r) === picks.has(s) ? ' &#10003; you called it' : ' &#10007; you missed this one') : '';
        const note = r && r.fell ? `cracked at guess ${r.at.toLocaleString('en')}<br>${esc(r.stage)}${verdict ? '<br>' + verdict : ''}` : phase === 'end' ? 'survived<br>' + verdict : picks.has(s) ? 'you say: survives' : '';
        return `<button class="pc-pw ${cls}" data-pw="${esc(s)}" ${phase !== 'pick' ? 'disabled' : ''}><span class="pw">${esc(s)}</span><small>${note}</small></button>`;
      }).join('')}</div>
      ${phase === 'pick' ? `<button class="btn primary" data-go ${picks.size ? '' : 'disabled'}>Launch the attack (${picks.size} picked)</button>` : ''}
      ${phase !== 'pick' ? `<div class="pc-tick"><span data-k="try">...</span><span data-k="count">0</span></div><ul class="pc-stages" data-k="stages">${STAGES.map((s, i) => `<li data-st="${i}">&#9675; ${esc(s.name)}</li>`).join('')}</ul>` : ''}
      <div data-k="res"></div>`;
  }
  function stageMarks(cur) {
    root.querySelectorAll('[data-st]').forEach(li => {
      const i = +li.dataset.st;
      li.className = i < cur ? 'done' : i === cur ? 'cur' : '';
      li.innerHTML = `${i < cur ? '&#10003;' : i === cur ? '&#9654;' : '&#9675;'} ${esc(STAGES[i].name)}`;
    });
  }
  function fall(pw, at, stage) {
    results[pw] = { fell: true, at, stage };
    const b = [...root.querySelectorAll('[data-pw]')].find(x => x.dataset.pw === pw);
    if (b) { b.classList.add('fell'); b.querySelector('small').innerHTML = `cracked at guess ${at.toLocaleString('en')}<br>${esc(stage)}`; }
  }
  function launch() {
    phase = 'run'; results = {};
    renderGame();
    const targets = new Set(SAMPLES);
    attack = { stage: 0, it: null, count: 0, last: '' };
    const stepAttack = budget => {
      while (budget > 0 && attack.stage < STAGES.length) {
        const S = STAGES[attack.stage];
        if (S.brute) {
          if (attack.bruteK == null) {
            attack.bruteK = 0; attack.bruteBase = attack.count; attack.bruteHits = SAMPLES.filter(s => targets.has(s)).map(s => [s, bruteIndex(s)]).filter(x => x[1] >= 0);
          }
          const tot = bruteTotal(), adv = Math.min(budget * 250, tot - attack.bruteK);
          const from = attack.bruteK; attack.bruteK += adv; attack.count += adv; budget = 0;
          attack.last = bruteString(Math.min(attack.bruteK, tot - 1));
          for (const [s, k] of attack.bruteHits) if (k >= from && k < attack.bruteK && targets.has(s)) { targets.delete(s); fall(s, attack.bruteBase + k + 1, S.name); }
          if (attack.bruteK >= tot) { attack.stage++; }
        } else {
          if (!attack.it) attack.it = S.gen();
          const r = attack.it.next();
          if (r.done) { attack.it = null; attack.stage++; continue; }
          attack.count++; budget--; attack.last = r.value;
          if (targets.has(r.value)) { targets.delete(r.value); fall(r.value, attack.count, S.name); }
        }
      }
    };
    const end = () => {
      phase = 'end'; attack.done = true;
      let right = 0;
      for (const s of SAMPLES) { const survived = !results[s]; if (survived === picks.has(s)) right++; }
      renderGame();
      const t = root.querySelector('[data-k="try"]'); if (t) t.textContent = 'attack finished';
      const c = root.querySelector('[data-k="count"]'); if (c) c.textContent = attack.count.toLocaleString('en') + ' guesses';
      stageMarks(STAGES.length);
      const secs = attack.count / 1e11;
      const fallen = SAMPLES.filter(s => results[s]).length;
      $('res').innerHTML = `<div class="pc-res stack" style="gap:.4rem"><strong style="font-size:1.15rem">You called ${right} of ${SAMPLES.length} correctly.</strong>
        <p class="small" style="margin:0">${fallen} passwords fell to about ${(attack.count / 1e6).toFixed(1)} million guesses. A GPU rig at 100 billion guesses a second would finish this whole attack in about <strong>${secs < 0.001 ? (secs * 1e6).toFixed(0) + ' microseconds' : (secs * 1000).toFixed(1) + ' milliseconds'}</strong>.</p>
        <p class="small" style="margin:0">Tweaks like a capital letter, a year or <span class="mono">@</span> for <span class="mono">a</span> are exactly what the rules try. The survivors are long and unpredictable, so they sit outside every rule. (They are not unbreakable: a real attacker has bigger lists, so a short oddball like <span class="mono">Unicorn&amp;3x</span> is still risky.)</p>
        <div class="row"><button class="btn" data-again>Play again</button></div></div>`;
      finish();
    };
    stageMarks(0);
    if (rm()) { while (attack.stage < STAGES.length) stepAttack(1e6); end(); return; }
    const loop = () => {
      raf = 0;
      if (!alive || !attack || attack.done) return;
      if (document.hidden) { raf = requestAnimationFrame(loop); return; }
      const now = performance.now();
      stepAttack(Math.max(500, Math.min(40000, Math.round((now - (attack.lastT || now - 16)) * 150))));
      attack.lastT = now;
      const t = root.querySelector('[data-k="try"]'); if (t) t.textContent = 'trying: ' + attack.last;
      const c = root.querySelector('[data-k="count"]'); if (c) c.textContent = attack.count.toLocaleString('en');
      stageMarks(attack.stage);
      if (attack.stage >= STAGES.length) { end(); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  }

  const onClick = e => {
    const tab = e.target.closest('[data-tab]');
    if (tab) {
      root.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b === tab));
      $('meter').hidden = tab.dataset.tab !== 'meter'; $('game').hidden = tab.dataset.tab !== 'game';
      return;
    }
    const tr = e.target.closest('[data-try]');
    if (tr) { $('pw').value = tr.dataset.try; $('show').checked = true; $('pw').type = 'text'; updateMeter(); return; }
    const pb = e.target.closest('[data-pw]');
    if (pb && phase === 'pick') { const s = pb.dataset.pw; picks.has(s) ? picks.delete(s) : picks.add(s); renderGame(); return; }
    if (e.target.closest('[data-go]')) { launch(); return; }
    if (e.target.closest('[data-again]')) { if (raf) cancelAnimationFrame(raf); raf = 0; attack = null; phase = 'pick'; results = {}; picks = new Set(); renderGame(); }
  };
  root.addEventListener('click', onClick);
  renderGame();

  return () => {
    alive = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0; attack = null;
    root.removeEventListener('click', onClick);
    root.removeEventListener('input', onInput);
    root.removeEventListener('change', onInput);
    const inp = root.querySelector('input'); if (inp) inp.value = '';
    root.remove();
  };
}
