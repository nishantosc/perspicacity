// Regex lab: eight levels of "match all the green strings and none of the red ones".
// A string counts as matched if the pattern is found anywhere in it (like JavaScript's test()).
// The last level shows catastrophic backtracking, measured on inputs of growing length with a
// hard length cap and an early stop, so the page never freezes.
export const meta = { id: 'regex-lab', title: 'Regex lab' };

const LEVELS = [
  { name: 'Plain letters', start: '', par: 'cat',
    task: 'Match every string that contains "cat".',
    green: ['cat', 'concatenate', 'bobcat', 'scatter'], red: ['dog', 'act', 'cart', 'ca t'],
    hint: 'Ordinary letters match themselves, in order.',
    explain: 'cat: letters and digits match themselves. A regex looks for the pattern anywhere in the string, so "bobcat" and "scatter" both count.' },
  { name: 'Character classes', start: '', par: 'gr[ae]y',
    task: 'Match both spellings, gray and grey, and nothing else.',
    green: ['gray', 'grey', 'grayscale', 'greyhound'], red: ['gruy', 'groy', 'gry', 'graey'],
    hint: 'Square brackets [ ] match exactly one character from the list inside them.',
    explain: 'gr[ae]y: [ae] means "one character, either a or e". [0-9] or [a-z] are ranges.' },
  { name: 'Digits and counts', start: '', par: '\\d{3}-\\d{4}',
    task: 'Match phone numbers written as three digits, a dash, four digits.',
    green: ['555-1234', 'call 800-5555', 'tel: 212-0000'], red: ['55-1234', '555-12a4', '5551234', '555 1234'],
    hint: '\\d means any digit. {3} after something means "exactly 3 of these".',
    explain: '\\d{3}-\\d{4}: \\d is any digit, and {n} repeats the thing before it n times. \\w (word character) and \\s (space) work the same way.' },
  { name: 'Anchors', start: '', par: '^he',
    task: 'Match the words that START with "he".',
    green: ['hello', 'help', 'heap', 'he'], red: ['the', 'shell', 'ache', 'ahem'],
    hint: '^ pins the pattern to the start of the string. $ pins it to the end.',
    explain: '^he: without ^, "he" is found inside "the" and "shell". Anchors are how you say "the whole thing" instead of "somewhere inside".' },
  { name: 'Either or', start: '', par: '\\.(jpg|png|gif)$',
    task: 'Match image file names ending in .jpg, .png or .gif.',
    green: ['photo.jpg', 'scan.png', 'logo.gif', 'a.b.png'], red: ['notes.txt', 'jpg.doc', 'png', 'photo.jpg.exe'],
    hint: 'A plain . matches ANY character; \\. matches a real dot. ( | ) means one option or another.',
    explain: '\\.(jpg|png|gif)$: the backslash makes the dot literal, the group offers three choices, and $ insists the name ends there, which rejects photo.jpg.exe.' },
  { name: 'Repeat a group', start: '', par: '^(ha)+$',
    task: 'Match laughter: "ha", repeated, and nothing else.',
    green: ['ha', 'haha', 'hahaha', 'hahahahaha'], red: ['hah', 'aha', 'haa', 'h', 'hahah'],
    hint: '+ means "one or more of the thing before". Put ha in brackets so + repeats the pair.',
    explain: '^(ha)+$: + repeats the whole group, * would also allow zero times, and ? means optional. The anchors stop "hah" from sneaking through.' },
  { name: 'Dates', start: '', par: '^\\d{4}-\\d\\d-\\d\\d$',
    task: 'Match dates written as YYYY-MM-DD, exactly.',
    green: ['2019-07-02', '1980-12-31', '2024-02-29'], red: ['19-07-02', '2019/07/02', '2019-7-2', '2019-07-021', 'x2019-07-02'],
    hint: 'Four digits, dash, two digits, dash, two digits. Anchor both ends.',
    explain: '^\\d{4}-\\d\\d-\\d\\d$. It checks the shape, not the meaning: 2019-99-99 would pass. Regexes are great at shapes; checking real dates needs code.' },
  { name: 'The trap', start: '(a+)+b', par: '^a+b$', trap: true,
    task: 'Match a run of a\'s followed by one b. The starting pattern works... but watch the speed test below as the input grows.',
    green: ['ab', 'aab', 'aaaaab'], red: ['aaaa', 'b', 'ba', 'aaaaaaac'],
    hint: '(a+)+ is "one or more groups of one or more a\'s": there are exponentially many ways to split the a\'s into groups, and the engine tries them all before giving up. One + is enough.',
    explain: '^a+b$ does the same job with no nested repetition, so a failed match gives up quickly. Nested quantifiers like (a+)+ or (.*)* are the classic cause of "catastrophic backtracking".' },
];
const TRAP_MAX = 26, TRAP_STOP_MS = 20, TRAP_OK_MS = 4;

const CSS = `
.rx [hidden]{display:none!important}
.rx .rx-step{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem}
.rx .rx-step p{margin:0 0 .4rem}.rx .rx-step p:last-child{margin:0}
.rx .rx-levels{display:flex;flex-wrap:wrap;gap:.3rem}
.rx .rx-lvl{min-width:44px}
.rx .rx-lvl[aria-pressed=true]{border-color:var(--accent);box-shadow:0 0 0 2px var(--accent-soft)}
.rx .rx-lvl.won{background:var(--accent-soft);color:var(--accent)}
.rx .rx-in{display:flex;align-items:center;gap:.3rem;border:2px solid var(--border);border-radius:10px;padding:.2rem .6rem;background:var(--surface)}
.rx .rx-in.err{border-color:var(--bad)}
.rx .rx-in.ok{border-color:var(--good)}
.rx .rx-in span{font-family:var(--mono,monospace);color:var(--muted);font-size:1.1rem}
.rx .rx-in input{flex:1;min-width:0;border:0;background:transparent;color:var(--text);font-family:var(--mono,monospace);font-size:1.05rem;min-height:40px;outline:none}
.rx .rx-err{color:var(--bad);font-size:.82rem}
.rx .rx-cols{display:grid;grid-template-columns:1fr 1fr;gap:.5rem}
.rx .rx-col h4{margin:0 0 .3rem;font-size:.82rem}
.rx .rx-col.g h4{color:var(--good)}.rx .rx-col.r h4{color:var(--bad)}
.rx .rx-s{font-family:var(--mono,monospace);font-size:.85rem;padding:.3rem .45rem;border-radius:8px;background:var(--surface-2);margin-bottom:.3rem;display:flex;justify-content:space-between;gap:.3rem;word-break:break-all;border-left:4px solid var(--border)}
.rx .rx-s.pass{border-left-color:var(--good)}.rx .rx-s.fail{border-left-color:var(--bad)}
.rx .rx-s mark{background:var(--accent-soft);color:var(--accent);border-radius:3px;padding:0 1px}
.rx .rx-s .tick{font-family:system-ui,sans-serif;flex:none}
.rx .rx-s.pass .tick{color:var(--good)}.rx .rx-s.fail .tick{color:var(--bad)}
.rx .rx-trap{background:var(--surface-2);border-radius:var(--radius);padding:.6rem .7rem}
.rx .rx-bars{display:flex;align-items:flex-end;gap:2px;height:90px;margin-top:.4rem}
.rx .rx-bars i{flex:1;background:var(--accent);border-radius:2px 2px 0 0;min-height:2px}
.rx .rx-bars i.hot{background:var(--bad)}
.rx .rx-res{border-radius:var(--radius);padding:.7rem .85rem;font-size:.92rem;background:var(--accent-soft)}
.rx .rx-res p{margin:0 0 .4rem}.rx .rx-res p:last-child{margin:0}
.rx code{font-family:var(--mono,monospace);background:var(--surface-2);padding:0 .25rem;border-radius:4px}
`;
function h(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function btn(text, cls = 'btn') { const b = h('button', cls, text); b.type = 'button'; return b; }

export function check(level, pattern) {
  const L = LEVELS[level];
  let re; try { re = new RegExp(pattern); } catch (e) { return { error: e.message }; }
  const res = s => { const m = re.exec(s); return m ? [m.index, m.index + m[0].length] : null; };
  const g = L.green.map(s => ({ s, m: res(s) })), r = L.red.map(s => ({ s, m: res(s) }));
  return { g, r, ok: g.every(x => x.m) && r.every(x => !x.m) };
}
// Time a pattern on "aaaa...c" strings of growing length. Stops early once a run is slow.
export function trapTimes(pattern) {
  let re; try { re = new RegExp(pattern); } catch (_) { return []; }
  const out = [];
  for (let n = 6; n <= TRAP_MAX; n++) {
    const s = 'a'.repeat(n) + 'c';
    let best = Infinity;
    for (let k = 0; k < 2; k++) { const t0 = performance.now(); re.test(s); best = Math.min(best, performance.now() - t0); if (best > TRAP_STOP_MS) break; }
    out.push([n, best]);
    if (best > TRAP_STOP_MS) break;
  }
  return out;
}

export function mount(root, ctx = {}) {
  const style = h('style'); style.textContent = CSS;
  const box = h('div', 'rx stack'); box.append(style); root.append(box);
  let alive = true, deb = 0, doneCalled = false;
  const solved = LEVELS.map(() => null);   // stores the winning pattern
  const drafts = LEVELS.map(L => L.start);
  let lvl = 0, hintsShown = 0;

  const levels = h('div', 'rx-levels');
  const lvlBtns = LEVELS.map((L, i) => { const b = btn(String(i + 1), 'btn small rx-lvl'); b.title = L.name; b.addEventListener('click', () => setLevel(i)); levels.append(b); return b; });
  const step = h('div', 'rx-step');
  const inWrap = h('div', 'rx-in');
  const input = h('input'); input.type = 'text'; input.setAttribute('aria-label', 'Your regular expression');
  input.autocomplete = 'off'; input.spellcheck = false; input.setAttribute('autocapitalize', 'off'); input.setAttribute('autocorrect', 'off');
  input.maxLength = 60;
  inWrap.append(h('span', '', '/'), input, h('span', '', '/'));
  const err = h('div', 'rx-err'); err.hidden = true;
  const cols = h('div', 'rx-cols');
  const gCol = h('div', 'rx-col g'), rCol = h('div', 'rx-col r');
  cols.append(gCol, rCol);
  const trap = h('div', 'rx-trap'); trap.hidden = true;
  const row = h('div', 'row');
  const hintB = btn('Hint', 'btn small'), ansB = btn('Show an answer', 'btn small'), cheat = btn('Cheat sheet', 'btn small');
  row.append(hintB, ansB, cheat);
  const sheet = h('div', 'rx-step'); sheet.hidden = true;
  [['abc', 'those letters, in order'], ['.', 'any one character'], ['\\d  \\w  \\s', 'a digit, a word character, a space'], ['[ae]  [a-z]', 'one character from the set'], ['^  $', 'start and end of the string'], ['x*  x+  x?', 'zero or more, one or more, optional'], ['x{3}', 'exactly three'], ['(ab|cd)', 'a group with alternatives'], ['\\.', 'a real dot (backslash escapes)']]
    .forEach(([a, b]) => { const p = h('p'); p.append(h('code', '', a), document.createTextNode('  ' + b)); sheet.append(p); });
  const res = h('div', 'rx-res'); res.hidden = true;
  const score = h('div', 'muted');
  box.append(levels, step, inWrap, err, cols, trap, row, sheet, res, score);

  function setLevel(i) {
    lvl = i; hintsShown = 0;
    lvlBtns.forEach((b, j) => { b.setAttribute('aria-pressed', String(j === lvl)); b.classList.toggle('won', !!solved[j]); });
    const L = LEVELS[lvl];
    step.textContent = '';
    step.append(h('p', '', `Level ${i + 1}: ${L.name}. ${L.task}`), h('p', 'muted', 'Green strings must match, red strings must not. Matches are highlighted as you type.'));
    input.value = solved[lvl] || drafts[lvl];
    res.hidden = true;
    trap.hidden = !L.trap;
    evaluate(true);
  }
  function hl(s, m) {
    const d = document.createDocumentFragment();
    if (!m) { d.append(document.createTextNode(s || '(empty)')); return d; }
    d.append(document.createTextNode(s.slice(0, m[0])));
    d.append(h('mark', '', s.slice(m[0], m[1]) || '​'));
    d.append(document.createTextNode(s.slice(m[1])));
    return d;
  }
  function evaluate(quiet) {
    const L = LEVELS[lvl], pat = input.value;
    drafts[lvl] = pat;
    gCol.textContent = ''; rCol.textContent = '';
    gCol.append(h('h4', '', 'Should match')); rCol.append(h('h4', '', 'Should not match'));
    inWrap.className = 'rx-in';
    // Trap level: run the speed test first, so a catastrophic pattern is caught on short inputs.
    let times = null;
    if (L.trap && pat) times = trapTimes(pat);
    const blew = times && times.some(([, t]) => t > TRAP_OK_MS);
    const r = pat ? check(lvl, pat) : null;
    if (r && r.error) { err.hidden = false; err.textContent = 'Not a valid pattern yet: ' + r.error.replace(/^Invalid regular expression: /, ''); inWrap.classList.add('err'); }
    else err.hidden = true;
    const rows = (list, col, want) => list.forEach(x => {
      const m = r && !r.error ? x.m : null;
      const pass = r && !r.error ? (!!m === want) : false;
      const d = h('div', 'rx-s ' + (r && !r.error ? (pass ? 'pass' : 'fail') : ''));
      const t = h('span'); t.append(hl(x.s, m));
      d.append(t, h('span', 'tick', r && !r.error ? (pass ? '✓' : '✗') : ''));
      col.append(d);
    });
    rows(r && !r.error ? r.g : L.green.map(s => ({ s })), gCol, true);
    rows(r && !r.error ? r.r : L.red.map(s => ({ s })), rCol, false);
    if (L.trap) drawTrap(times || []);
    const ok = r && !r.error && r.ok && (!L.trap || !blew);
    if (ok) {
      inWrap.classList.add('ok');
      if (!solved[lvl]) { solved[lvl] = pat; win(pat); }
      else if (!quiet) win(pat);
    } else {
      if (L.trap && r && r.ok && blew) {
        res.hidden = false; res.textContent = '';
        res.append(h('p', '', 'Correct answers, but look at the speed test: every extra "a" roughly doubles the time a failed match takes. On a 30-character string it would take seconds; on a few hundred, longer than the age of the universe. Find a pattern that stays fast.'));
      } else if (!solved[lvl]) res.hidden = true;
    }
    lvlBtns[lvl].classList.toggle('won', !!solved[lvl]);
    score.textContent = `Levels solved: ${solved.filter(Boolean).length} of ${LEVELS.length}.`;
  }
  function drawTrap(times) {
    trap.textContent = '';
    trap.append(h('strong', '', 'Speed test'), h('div', 'muted', `Time to (fail to) match "aaa...ac" as the a's grow, up to ${TRAP_MAX + 1} characters. The test stops itself once a single run takes over ${TRAP_STOP_MS} ms.`));
    const bars = h('div', 'rx-bars');
    const maxT = Math.max(TRAP_STOP_MS, ...times.map(t => t[1]));
    for (let n = 6; n <= TRAP_MAX; n++) {
      const t = times.find(x => x[0] === n);
      const b = h('i'); b.title = t ? `${n + 1} chars: ${t[1].toFixed(2)} ms` : `${n + 1} chars: skipped`;
      b.style.height = t ? `${Math.max(2, Math.min(100, t[1] / maxT * 100))}%` : '0';
      if (t && t[1] > TRAP_OK_MS) b.classList.add('hot');
      if (!t) b.style.opacity = '.15';
      bars.append(b);
    }
    trap.append(bars);
    const last = times[times.length - 1];
    if (last) trap.append(h('div', 'muted', last[1] > TRAP_STOP_MS ? `Stopped at ${last[0] + 1} characters: ${last[1].toFixed(1)} ms for one tiny string, and doubling with each extra letter.` : `Longest test (${last[0] + 1} characters): ${last[1].toFixed(2)} ms. Nice and flat.`));
  }
  function win(pat) {
    const L = LEVELS[lvl];
    res.hidden = false; res.textContent = '';
    const p1 = h('p'); p1.append(document.createTextNode(`Solved with `), h('code', '', pat), document.createTextNode(` (${pat.length} characters; a short answer is ${L.par.length}).`));
    const p2 = h('p'); p2.append(document.createTextNode(L.explain));
    res.append(p1, p2);
    if (L.trap) res.append(h('p', '', 'This is no toy problem. On 2 July 2019 a single rule in Cloudflare\'s web firewall contained a pattern with .*(?:.*=.*) in it. Backtracking on real traffic pinned CPUs at 100% around the world, and sites behind Cloudflare went down for about half an hour.'));
    if (lvl < LEVELS.length - 1) { const nx = btn('Next level', 'btn primary'); nx.addEventListener('click', () => setLevel(lvl + 1)); res.append(nx); }
    else res.append(h('p', '', solved.every(Boolean) ? 'All eight levels solved. You can now read most regexes you will meet in the wild, and you know the one shape to be suspicious of.' : 'Last level done. Go back for any you skipped.'));
    if (L.trap && !doneCalled) { doneCalled = true; ctx.done && ctx.done(); }
  }

  input.addEventListener('input', () => { clearTimeout(deb); deb = setTimeout(() => { if (alive) evaluate(false); }, 220); });
  hintB.addEventListener('click', () => { hintsShown++; res.hidden = false; res.textContent = ''; res.append(h('p', '', 'Hint: ' + LEVELS[lvl].hint)); });
  ansB.addEventListener('click', () => { input.value = LEVELS[lvl].par; evaluate(false); });
  cheat.addEventListener('click', () => { sheet.hidden = !sheet.hidden; });
  setLevel(0);
  return () => { alive = false; clearTimeout(deb); box.remove(); };
}
