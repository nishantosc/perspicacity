// Stack smashing, simulated: type into a 12-byte buffer, watch the bytes climb past it into the
// saved return address, then switch on canaries, ASLR, no-execute memory or a safe copy.
// Nothing here is real exploit code: the "program" is a little JavaScript model of a stack frame.
export const meta = { id: 'stack-overflow', title: 'Smash a (pretend) stack' };

const BUF = 12;
const CSS = `
.so .so-hint{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .9rem}
.so .so-hint p{margin:0}
.so .so-code{font-family:var(--mono);font-size:.78rem;background:var(--surface-2);border-radius:var(--radius);padding:.6rem .8rem;white-space:pre;overflow-x:auto;margin:0;line-height:1.45}
.so .so-code .so-bad{color:var(--bad);font-weight:600}
.so .so-stack{display:grid;grid-template-columns:minmax(6.5rem,9rem) repeat(4,minmax(2.3rem,3rem));gap:4px;align-items:center;justify-content:center}
.so .so-lab{font-size:.72rem;color:var(--muted);text-align:right;padding-right:.35rem;line-height:1.15}
.so .so-lab b{color:var(--text);font-weight:600}
.so .so-cell{height:2.6rem;border-radius:7px;border:1px solid var(--border);background:var(--surface);display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:var(--mono);transition:background .15s,border-color .15s}
.so .so-cell .c{font-size:1rem;font-weight:600;line-height:1}
.so .so-cell .h{font-size:.58rem;color:var(--muted);line-height:1.2}
.so .so-cell.buf{background:var(--surface-2)}
.so .so-cell.ret{border:2px solid var(--accent)}
.so .so-cell.can{border:2px dashed var(--warn)}
.so .so-cell.written{background:var(--accent-soft)}
.so .so-cell.over{background:var(--bad);color:#fff;border-color:var(--bad)}
.so .so-cell.over .h{color:#fff;opacity:.85}
.so .so-cell.term .c{color:var(--muted)}
.so .so-up{font-size:.72rem;color:var(--muted);text-align:center}
.so input[type=text]{font:inherit;font-family:var(--mono);font-size:1rem;width:100%;min-height:44px;padding:.4rem .7rem;border-radius:10px;border:1px solid var(--border);background:var(--surface);color:var(--text);box-sizing:border-box}
.so .so-res{border-radius:var(--radius);padding:.7rem .9rem;border-left:5px solid var(--border);background:var(--surface-2)}
.so .so-res.good{border-left-color:var(--good)}
.so .so-res.bad{border-left-color:var(--bad)}
.so .so-res.warn{border-left-color:var(--warn)}
.so .so-res p{margin:.2rem 0 0}
.so .so-toggle{display:flex;align-items:flex-start;gap:.5rem;font-size:.88rem;padding:.25rem 0;cursor:pointer}
.so .so-toggle input{width:1.15rem;height:1.15rem;margin-top:.15rem;accent-color:var(--accent);flex:0 0 auto}
.so .so-toggle small{display:block;color:var(--muted);font-size:.78rem}
.so .so-mission{display:flex;gap:.5rem;align-items:flex-start;font-size:.86rem;padding:.2rem 0}
.so .so-tick{flex:0 0 1.3rem;height:1.3rem;border-radius:50%;border:2px solid var(--border);display:inline-flex;align-items:center;justify-content:center;font-size:.7rem;font-weight:700}
.so .so-tick.on{background:var(--good);border-color:var(--good);color:#fff}
.so .so-small{font-size:.8rem}
.so .so-book{font-size:.8rem;display:grid;grid-template-columns:auto 1fr;gap:.15rem .7rem}
@keyframes so-shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}
.so .so-shake{animation:so-shake .25s 2}
.reduce-motion .so .so-cell{transition:none}
.reduce-motion .so .so-shake{animation:none}
`;

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
const LET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const randAddr = avoid => { let s; do { s = ''; for (let i = 0; i < 4; i++) s += LET[Math.floor(Math.random() * 26)]; } while (avoid.includes(s)); return s; };
const rb = () => 1 + Math.floor(Math.random() * 254);

export function mount(root, ctx = {}) {
  const box = el('div', 'so stack');
  const style = el('style'); style.textContent = CSS; box.append(style);

  const def = { canary: false, aslr: false, nx: false, safe: false };
  let addr = { main: 'MAIN', door: 'DOOR', name: 'NAME' };
  let canaryBytes = [0, rb(), rb(), rb()];
  const sfpBytes = [0xbf, 0xff, 0xf2, 0x18];
  const callerBytes = [0x08, 0x04, 0x84, 0x31];
  const missions = [false, false, false, false, false, false, false];
  let finished = false, alive = true, shakeT = 0;

  const hint = el('div', 'so-hint');
  hint.append(el('p', '', 'This little program asks for your name and copies it into a 12-letter box on the stack without checking the length. Right above the box sit the saved frame pointer and the return address: where the program jumps when login() finishes. Type a name, then press Run.'));

  const code = el('pre', 'so-code');
  code.innerHTML = 'void login() {\n  char name[12];       <span class="muted">// room for 12 bytes</span>\n  <span class="so-bad">gets(name);</span>          <span class="muted">// copies ALL you type</span>\n  printf("Hi %s", name);\n}                      <span class="muted">// jump to return address</span>\nvoid open_door() { ... } <span class="muted">// never called</span>';

  const inp = el('input'); inp.type = 'text'; inp.maxLength = 31; inp.placeholder = 'Type a name, e.g. ADA';
  inp.setAttribute('autocomplete', 'off'); inp.setAttribute('autocapitalize', 'characters'); inp.setAttribute('spellcheck', 'false');
  inp.setAttribute('aria-label', 'Input copied into the buffer');
  const quick = el('div', 'row');
  const qA = el('button', 'btn', '+4 A');
  const qDoor = el('button', 'btn', '+DOOR');
  const qName = el('button', 'btn', '+NAME');
  const qClr = el('button', 'btn ghost', 'Clear');
  quick.append(qA, qDoor, qName, qClr);
  const count = el('div', 'muted so-small');

  const stackWrap = el('div', 'stack');
  const up = el('div', 'so-up', 'Higher addresses. Your bytes are written upwards from name[0].');
  const grid = el('div', 'so-stack');
  stackWrap.append(up, grid);

  const runRow = el('div', 'row');
  const runBtn = el('button', 'btn primary', 'Run: login() returns');
  runRow.append(runBtn);
  const res = el('div', 'so-res'); res.hidden = true;

  const book = el('div', 'so-book');

  const defCard = el('div', 'stack');
  defCard.append(el('strong', '', 'Defences'));
  const toggles = {};
  [['canary', 'Stack canary', 'A random secret is placed before the saved data and checked before returning.'],
   ['aslr', 'Address randomisation (ASLR)', 'Code and stack land at different random addresses every run.'],
   ['nx', 'No-execute stack (NX)', 'Memory that holds data is marked as not runnable.'],
   ['safe', 'Safe copy (bounds check)', 'Replace gets with a copy that stops at 11 letters plus the end marker.']].forEach(([k, t, s]) => {
    const lab = el('label', 'so-toggle');
    const cb = el('input'); cb.type = 'checkbox';
    const txt = el('span'); txt.append(document.createTextNode(t)); txt.append(el('small', '', s));
    lab.append(cb, txt); defCard.append(lab);
    toggles[k] = cb;
  });

  const mCard = el('div', 'stack');
  mCard.append(el('strong', '', 'Missions'));
  const mList = el('div'); mCard.append(mList);
  const M = [
    'Crash the program by overflowing into the return address.',
    'Hijack it: make login() return into open_door().',
    'Inject: make it return into your own buffer, so your bytes run as code (the 1996 trick).',
    'Switch on the canary and watch it catch an overflow.',
    'Switch on ASLR and watch an aimed attack miss.',
    'Find the defence that stops injected code but not the jump to open_door().',
    'Switch on the safe copy and try a long input.'
  ];
  const tip = el('p', 'muted so-small', 'Tip: 12 letters fill the box, the next 4 cover the saved frame pointer, and the 4 after that land on the return address. In this toy, addresses are four letters so you can type them; real ones are numbers, stored with their bytes reversed.');

  box.append(hint, code, inp, quick, count, stackWrap, runRow, res, book, defCard, mCard, tip);
  root.append(box);

  function layout() {
    // low to high: buffer, [canary], saved frame pointer, return address, caller's data
    const regions = [{ k: 'buf', n: BUF, name: 'name[ ]' }];
    if (def.canary) regions.push({ k: 'can', n: 4, name: 'canary' });
    regions.push({ k: 'sfp', n: 4, name: 'saved frame pointer' }, { k: 'ret', n: 4, name: 'return address' }, { k: 'cal', n: 4, name: "caller's data" });
    const orig = [];
    regions.forEach(r => {
      const src = r.k === 'buf' ? Array(BUF).fill(0x3f) : r.k === 'can' ? canaryBytes : r.k === 'sfp' ? sfpBytes : r.k === 'ret' ? [...addr.main].map(c => c.charCodeAt(0)) : callerBytes;
      for (let i = 0; i < r.n; i++) orig.push({ k: r.k, b: src[i], idx: i });
    });
    return { regions, orig };
  }

  function bytesFromInput() {
    let s = inp.value;
    if (def.safe) s = s.slice(0, BUF - 1);
    const b = [...s].map(c => c.charCodeAt(0) & 0xff);
    b.push(0); // gets adds an end-of-string marker
    return b;
  }

  function memory() {
    const { regions, orig } = layout();
    const mem = orig.map(o => ({ ...o, w: false, term: false }));
    const b = bytesFromInput();
    for (let i = 0; i < b.length && i < mem.length; i++) { mem[i].b = b[i]; mem[i].w = true; mem[i].term = i === b.length - 1; }
    return { regions, mem };
  }

  const show = b => (b >= 33 && b < 127) ? String.fromCharCode(b) : '';
  const hex = b => b.toString(16).padStart(2, '0');

  function render() {
    const { regions, mem } = memory();
    grid.textContent = '';
    // rows of 4, highest first
    const rows = [];
    for (let i = 0; i < mem.length; i += 4) rows.push(i);
    rows.reverse().forEach(start => {
      const first = mem[start];
      const lab = el('div', 'so-lab');
      if (first.k === 'buf') lab.innerHTML = `<b>name[${start}..${start + 3}]</b>`;
      else if (first.k === 'ret') lab.innerHTML = '<b>return address</b><br>where to jump back';
      else if (first.k === 'sfp') lab.innerHTML = '<b>saved frame pointer</b>';
      else if (first.k === 'can') lab.innerHTML = '<b>canary</b><br>secret check value';
      else lab.innerHTML = "<b>caller's data</b>";
      grid.append(lab);
      for (let j = 0; j < 4; j++) {
        const m = mem[start + j];
        const cell = el('div', 'so-cell');
        if (m.k === 'buf') cell.classList.add('buf');
        if (m.k === 'ret') cell.classList.add('ret');
        if (m.k === 'can') cell.classList.add('can');
        if (m.w) cell.classList.add(m.k === 'buf' ? 'written' : 'over');
        if (m.term) cell.classList.add('term');
        const c = el('span', 'c', m.term ? '\\0' : (m.k === 'buf' && !m.w) ? '' : (show(m.b) || ''));
        const h = el('span', 'h', (m.k === 'buf' && !m.w) ? '' : hex(m.b));
        cell.append(c, h);
        grid.append(cell);
      }
    });
    const n = inp.value.length;
    const over = Math.max(0, bytesFromInput().length - BUF);
    count.textContent = def.safe
      ? `${n} letters typed; the safe copy keeps at most 11 plus the end marker.`
      : `${n} letters typed, plus 1 end marker = ${n + 1} bytes into a 12-byte box.` + (over ? ` ${over} byte${over > 1 ? 's' : ''} spilled over.` : '');
    book.textContent = '';
    book.append(el('span', 'muted', 'Address book:'), el('span', '', ''));
    book.append(el('span', 'mono', def.aslr ? '????' : addr.door), el('span', '', 'open_door(): code that should never run'));
    book.append(el('span', 'mono', def.aslr ? '????' : addr.name), el('span', '', 'name[0]: the start of your buffer'));
    book.append(el('span', 'mono', addr.main), el('span', '', 'back inside main(): the normal way home'));
  }

  function renderMissions() {
    mList.textContent = '';
    M.forEach((t, i) => {
      const row = el('div', 'so-mission');
      const tk = el('span', 'so-tick' + (missions[i] ? ' on' : ''), missions[i] ? 'OK' : String(i + 1));
      if (missions[i]) tk.style.fontSize = '.55rem';
      row.append(tk, el('span', missions[i] ? 'muted' : '', t));
      mList.append(row);
    });
    const defences = missions.slice(3).filter(Boolean).length;
    if (!finished && missions[0] && missions[1] && defences >= 2) {
      finished = true;
      try { ctx.done && ctx.done(); } catch (e) { /* ignore */ }
    }
  }
  const hit = i => { if (!missions[i]) { missions[i] = true; renderMissions(); } };

  function result(kind, title, body) {
    res.hidden = false;
    res.className = 'so-res ' + kind;
    res.textContent = '';
    res.append(el('strong', '', title), el('p', '', body));
    if (kind !== 'good') {
      res.classList.remove('so-shake'); void res.offsetWidth; res.classList.add('so-shake');
      clearTimeout(shakeT); shakeT = setTimeout(() => { if (alive) res.classList.remove('so-shake'); }, 600);
    }
  }

  function run() {
    const { mem } = memory();
    const name = inp.value.slice(0, def.safe ? BUF - 1 : 99);
    const canTouched = mem.some(m => m.k === 'can' && m.w);
    const retW = mem.filter(m => m.k === 'ret');
    const ret = retW.map(m => String.fromCharCode(m.b)).join('');
    const retTouched = retW.some(m => m.w);
    const long = inp.value.length >= BUF;

    if (def.safe && long) hit(6);
    if (def.canary && canTouched) {
      hit(3);
      return result('good', '*** stack smashing detected ***', 'Before returning, the program checked the canary and found it changed. It aborted on the spot, so the return address was never used. The canary is a fresh random value each run, so an attacker cannot simply type it back in.');
    }
    if (!retTouched || ret.toUpperCase() === addr.main) {
      if (def.safe && long) return result('good', `Hi ${name}`, 'The safe copy stopped at 11 letters. Nothing spilled out of the box, so the return address is untouched and the program goes home normally. This is the real fix: check lengths, or use a language that does it for you.');
      if (mem.some(m => (m.k === 'sfp' || m.k === 'can') && m.w)) return result('warn', `Hi ${name}`, 'You overwrote the saved frame pointer, which would make the caller misbehave later, but the return address survived, so login() returned normally. Type four more letters to reach the return address.');
      return result('good', `Hi ${name || 'stranger'}`, 'Everything fitted in the box, the return address was untouched, and login() went back to main() as planned.');
    }
    const r = ret.toUpperCase();
    if (r === addr.door.toUpperCase()) {
      hit(1);
      if (def.nx) hit(5);
      return result('warn', 'open_door() ran. The vault is open.', 'You never knew the password. Your overflow replaced the return address with the address of open_door(), and when login() finished, the processor obediently jumped there.' + (def.nx ? ' Notice that NX did not help: open_door() is real code already in the program, so it is allowed to run. Attackers use this to chain together existing code, a trick called return-oriented programming.' : ''));
    }
    if (r === addr.name.toUpperCase()) {
      if (def.nx) {
        hit(5);
        return result('good', 'Crash: the processor refused to run the stack', 'You aimed at your own buffer, but with NX the stack is marked as data, not code. The processor stopped with a fault instead of running your bytes. Try aiming at open_door() with NX still on.');
      }
      hit(2);
      return result('warn', 'Your own bytes are running as code', `The return address now points at name[0], so the processor treats the letters you typed as machine instructions. In the 1996 article this is where the attacker places shellcode: a tiny program that opens a command shell with the victim's powers.`);
    }
    if (def.aslr && (r === 'DOOR' || r === 'NAME')) {
      hit(4);
      return result('good', `Crash: nothing useful at ${ret}`, `With ASLR on, open_door() and the stack moved this run (today open_door() is at ${addr.door}, and next run it will be somewhere else). The attacker's aim was wrong, so the program crashed instead of being taken over. A crash is bad, but far better than a takeover.`);
    }
    hit(0);
    result('bad', 'Segmentation fault', `login() tried to return to address ${[...ret].map(c => show(c.charCodeAt(0)) || '.').join('')}, which is just some of your letters, not real code. The program crashed. That is a denial of service; now aim the return address somewhere useful.`);
  }

  function rerandomise() {
    canaryBytes = [0, rb(), rb(), rb()];
    if (def.aslr) {
      const main = randAddr(['DOOR', 'NAME']);
      const door = randAddr(['DOOR', 'NAME', main]);
      const name = randAddr(['DOOR', 'NAME', main, door]);
      addr = { main, door, name };
    } else addr = { main: 'MAIN', door: 'DOOR', name: 'NAME' };
  }

  const onInput = () => { res.hidden = true; render(); };
  const add = s => () => { inp.value = (inp.value + s).slice(0, 31); onInput(); };
  const onA = add('AAAA'), onDoor = add('DOOR'), onName = add('NAME');
  const onClr = () => { inp.value = ''; onInput(); };
  const onRun = () => { run(); if (def.aslr || def.canary) { rerandomise(); render(); } };
  const tHandlers = {};
  Object.keys(toggles).forEach(k => {
    tHandlers[k] = () => { def[k] = toggles[k].checked; rerandomise(); res.hidden = true; render(); };
    toggles[k].addEventListener('change', tHandlers[k]);
  });
  inp.addEventListener('input', onInput);
  qA.addEventListener('click', onA); qDoor.addEventListener('click', onDoor); qName.addEventListener('click', onName); qClr.addEventListener('click', onClr);
  runBtn.addEventListener('click', onRun);

  render(); renderMissions();

  return () => {
    alive = false; clearTimeout(shakeT);
    inp.removeEventListener('input', onInput);
    qA.removeEventListener('click', onA); qDoor.removeEventListener('click', onDoor); qName.removeEventListener('click', onName); qClr.removeEventListener('click', onClr);
    runBtn.removeEventListener('click', onRun);
    Object.keys(toggles).forEach(k => toggles[k].removeEventListener('change', tHandlers[k]));
    box.remove();
  };
}
