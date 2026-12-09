// Brain gym: a daily puzzle (the same for everyone each day, with a shareable result) and endless brain games
// that adapt to you. Each game feeds one of five skills shown in the brain profile.
// Honest framing: these mostly make you better at the games themselves; many are tied to what you are learning
// so the fun also builds real knowledge.
import { h, icon, md, toast, shuffle, fieldChip, FIELDS, todayKey, addDays } from '../util.js';
import { store } from '../store.js';
import * as C from '../content.js';
import * as G from '../game.js';
import { sfx, buzz, confetti } from '../fx.js';
import { howToPlay } from '../terms.js';

// ---------- Helpers ----------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hashStr = s => { let x = 2166136261; for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 16777619); return x >>> 0; };
const sshuffle = (arr, r) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const brainData = {};
const loadBrain = name => (brainData[name] ||= fetch(`data/brain/${name}.json`).then(r => r.ok ? r.json() : null).catch(() => null));
const B = () => store.get().brain || {};
const dayNo = d => Math.round((new Date(d + 'T00:00:00') - new Date('2026-01-01T00:00:00')) / 86400000) + 1;
const fmtNum = v => {
  if (!isFinite(v)) return '?';
  const a = Math.abs(v);
  if (a >= 1e21) return `10^${Math.round(Math.log10(a))}`;
  const units = [[1e18, 'quintillion'], [1e15, 'quadrillion'], [1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']];
  for (const [n, w] of units) if (a >= n) { const x = v / n; return `${x >= 100 ? Math.round(x) : x >= 10 ? x.toFixed(1).replace(/\.0$/, '') : x.toFixed(2).replace(/\.?0+$/, '')} ${w}`; }
  return a >= 10 ? String(Math.round(v)) : String(+v.toPrecision(3));
};

// ---------- Skills and profile ----------
export const SKILLS = {
  memory: { name: 'Memory', icon: 'brain' },
  logic: { name: 'Logic', icon: 'binary-tree' },
  speed: { name: 'Speed', icon: 'bolt' },
  numbers: { name: 'Numbers', icon: 'math-function' },
  knowledge: { name: 'Knowledge', icon: 'books' },
};
function record(skill, v) {
  store.update(s => { const b = (s.brain ||= {}); const hs = ((b.skills ||= {})[skill] ||= []); hs.push([todayKey(), Math.round(clamp(v, 0, 100))]); if (hs.length > 40) hs.shift(); });
}
export function profile() {
  const sk = B().skills || {};
  return Object.fromEntries(Object.keys(SKILLS).map(k => {
    const hs = (sk[k] || []).map(x => x[1]), avg = a => a.length ? Math.round(a.reduce((p, q) => p + q, 0) / a.length) : null;
    return [k, { now: avg(hs.slice(-5)), before: avg(hs.slice(-10, -5)), n: hs.length }];
  }));
}
export function profileCard() {
  const p = profile();
  const rows = Object.entries(SKILLS).map(([k, s]) => {
    const { now, before, n } = p[k], diff = now != null && before != null ? now - before : null;
    return h('div', { class: 'bp-row' }, h('span', { class: 'bp-name' }, icon(s.icon), s.name),
      h('div', { class: 'bar' }, h('div', { style: { width: `${now ?? 0}%`, '--ghost': `${[62, 48, 74, 40, 56][Object.keys(SKILLS).indexOf(k) % 5]}%` } })),
      h('span', { class: 'bp-val' }, now == null ? '–' : String(now), diff ? h('em', { class: diff > 0 ? 'good' : 'muted' }, ` ${diff > 0 ? '+' : ''}${diff}`) : null),
      h('span', { class: 'muted tiny bp-n' }, n ? `${n} game${n > 1 ? 's' : ''}` : 'not yet'));
  });
  // Before any games, faint sample bars show what will appear, with a nudge to play one.
  const empty = Object.values(p).every(x => !x.n);
  return h('section', { class: 'card brain-profile' + (empty ? ' bp-empty' : '') },
    h('div', { class: 'row between' }, h('h2', {}, icon('chart-radar'), ' Brain profile'), h('a', { class: 'btn small', href: '#/brain' }, icon('puzzle'), 'Brain gym')),
    h('p', { class: 'muted small' }, 'Your recent average in each skill (last five games, out of 100), with the change from the five before. It shows how you are doing at these games, not an IQ score.'),
    ...rows,
    empty ? h('a', { class: 'bp-unlock', href: '#/brain' }, icon('lock-open'), 'Play one game to fill these in') : null);
}

// ---------- Games list ----------
const GAMES = [
  { id: 'bitgrid', icon: 'grid-dots', title: 'Bit grid', skill: 'logic', desc: 'Fill the grid with 0s and 1s. No three alike in a row, half of each per line, and no two lines the same.' },
  { id: 'gates', icon: 'circuit-switch-closed', title: 'Gate keeper', skill: 'logic', desc: 'Flip the inputs of a logic circuit to light the bulb, in as few flips as you can.' },
  { id: 'nback', icon: 'brain', title: 'Dual n-back', skill: 'memory', desc: 'Did this square, or this letter, appear N steps ago? N rises as you improve.' },
  { id: 'hex', icon: 'binary', title: 'Hex sprint', skill: 'speed', desc: '60 seconds of binary, decimal and hex conversions. Streaks multiply your score.' },
  { id: 'estimate', icon: 'ruler-measure', title: 'Estimate it', skill: 'numbers', desc: 'Fermi questions. Being within ten times the real answer still scores well.' },
  { id: 'bugs', icon: 'bug', title: 'Spot the bug', skill: 'knowledge', desc: 'A short piece of code with one bug. Tap the line. Learn the classic mistakes.' },
];
const DAILY_KINDS = [['order', 'In order', 'calendar-time'], ['higher', 'Higher or lower', 'arrows-up-down'], ['odd', 'Odd one out', 'circle-dashed-x'], ['cipher', 'Cipher', 'lock-open']];
const dailyKind = d => DAILY_KINDS[(+sessionStorage.getItem('pp.dailyKindTest') || dayNo(d)) % DAILY_KINDS.length]; // the session key is only a testing hook

// ---------- Hub ----------
export async function brainView(root, id) {
  if (id) return gameView(root, id);
  const best = B().best || {}, d = todayKey(), dk = dailyKind(d), done = B().daily?.[d];
  root.append(h('a', { class: 'back', href: '#/play' }, icon('arrow-left'), 'Play'), h('h1', {}, 'Brain gym'),
    h('p', { class: 'muted' }, 'One daily puzzle and six games that adapt to you. Most of them are built from what you are learning, so getting better at the game also teaches you something real.'));
  root.append(h('a', { class: 'card tile daily-tile' + (done ? ' done' : ''), href: '#/brain/daily' },
    h('div', { class: 'row between' }, h('span', { class: 'chip' }, icon('calendar-star'), `Daily puzzle #${dayNo(d)}`), h('span', { class: 'muted small' }, `Streak ${dailyStreak()}`)),
    h('h2', {}, icon(dk[2]), ' ', dk[1]),
    h('p', { class: 'muted small' }, done ? `Solved today: ${done.marks.map(m => m ? '🟩' : '⬛').join('')}. Come back tomorrow for a new one.` : 'The same puzzle on every device today. One try, then share your result.')));
  const grid = h('div', { class: 'grid2' });
  GAMES.forEach(g => grid.append(h('a', { class: 'card tile game-tile', href: `#/brain/${g.id}` },
    h('div', { class: 'row between' }, h('div', { class: 'game-ico' }, icon(g.icon)), h('span', { class: 'chip' }, icon(SKILLS[g.skill].icon), SKILLS[g.skill].name)),
    h('h3', {}, g.title), h('p', { class: 'muted small' }, g.desc), h('span', { class: 'chip' }, icon('trophy'), `Best: ${best[g.id] || 0}`))));
  root.append(grid, profileCard());
}
export function dailyStreak() {
  const ds = B().daily || {};
  let n = 0, d = todayKey();
  if (!ds[d]) d = addDays(d, -1);
  while (ds[d]) { n++; d = addDays(d, -1); }
  return n;
}
export const dailyDoneToday = () => !!B().daily?.[todayKey()];

async function gameView(root, id) {
  root.append(h('a', { class: 'back', href: '#/brain' }, icon('arrow-left'), 'Brain gym'), howToPlay(id));
  const stage = h('div', { class: 'arcade card brain-stage' });
  root.append(stage);
  const fns = { daily, bitgrid, gates, nback, hex, estimate, bugs };
  if (!fns[id]) { stage.append(h('p', {}, 'Game not found.')); return; }
  return fns[id](stage);
}

function startScreen(stage, g, extra, go) {
  stage.replaceChildren(h('div', { class: 'center stack arcade-start' }, h('div', { class: 'game-ico big' }, icon(g.icon)), h('h1', {}, g.title), h('p', { class: 'muted' }, g.desc),
    extra || null, h('button', { class: 'btn primary big', onclick: go }, icon('player-play'), 'Start')));
}
function finish(stage, g, score, skillVal, again, note) {
  let isBest = false;
  store.update(s => { const b = (s.brain ||= {}); b.best ||= {}; if (score > (b.best[g.id] || 0)) { b.best[g.id] = score; isBest = true; } s.xp += Math.min(30, Math.round(score / 10) + 3); });
  record(g.skill, skillVal);
  G.noteArcade();
  if (isBest && score > 0) { sfx.level(); confetti(140); } else sfx.done();
  stage.replaceChildren(h('div', { class: 'center stack arcade-start' }, h('div', { class: 'game-ico big' }, icon(isBest && score > 0 ? 'trophy' : 'flag')),
    h('h1', {}, `${score} points`), h('p', { class: 'muted' }, isBest && score > 0 ? 'New personal best!' : `Best: ${B().best?.[g.id] || 0}`),
    note ? h('p', { class: 'small' }, note) : null,
    h('p', { class: 'muted small' }, `${SKILLS[g.skill].name} score this game: ${Math.round(clamp(skillVal, 0, 100))} / 100`),
    h('div', { class: 'row center' }, h('button', { class: 'btn primary', onclick: again }, icon('refresh'), 'Play again'), h('a', { class: 'btn', href: '#/brain' }, 'Brain gym'))));
}
const gameOf = id => GAMES.find(g => g.id === id);

// ======================================================================
// Daily puzzle
// ======================================================================
async function daily(stage) {
  const d = todayKey(), [kind, kname, kic] = dailyKind(d), r = rng(hashStr('daily:' + d)), num = dayNo(d);
  const saved = B().daily?.[d];
  const showResult = res => {
    const streak = dailyStreak();
    const grid = res.marks.map(m => m ? '🟩' : '⬛').join('');
    const share = `Perspicacity daily #${num} · ${kname}\n${grid}${res.time ? ` · ${res.time}s` : ''}\nStreak ${streak}`;
    stage.replaceChildren(h('div', { class: 'center stack arcade-start' }, h('div', { class: 'game-ico big' }, icon(res.marks.every(Boolean) ? 'trophy' : 'calendar-star')),
      h('h1', {}, `Daily #${num}`), h('p', { class: 'daily-grid' }, grid), h('p', { class: 'muted' }, `${res.marks.filter(Boolean).length} of ${res.marks.length} · streak ${streak}`),
      res.note ? h('div', { class: 'card small daily-note' }, ...res.note.map(t => h('p', { html: md(t) }))) : null,
      h('div', { class: 'row center' },
        h('button', { class: 'btn primary', onclick: async () => { try { await navigator.clipboard.writeText(share); toast('Result copied. Paste it anywhere.'); } catch { toast(share); } } }, icon('share'), 'Share result'),
        h('a', { class: 'btn', href: '#/brain' }, 'Brain gym')),
      h('p', { class: 'muted tiny' }, 'A new puzzle arrives at midnight.')));
  };
  if (saved) { showResult(saved); return; }
  const save = (marks, note, time) => {
    store.update(s => { const b = (s.brain ||= {}); (b.daily ||= {})[d] = { kind, marks, time }; s.xp += 5 + marks.filter(Boolean).length * 3; });
    record('knowledge', 100 * marks.filter(Boolean).length / marks.length);
    G.noteArcade();
    marks.every(Boolean) ? (sfx.level(), confetti(160)) : sfx.done();
    showResult({ marks, note, time });
  };
  const head = (sub) => h('div', { class: 'center stack' }, h('span', { class: 'chip' }, icon('calendar-star'), `Daily puzzle #${num}`), h('h2', {}, icon(kic), ' ', kname), h('p', { class: 'muted small' }, sub));

  if (kind === 'order') {
    const evs = sshuffle((await C.timeline()).filter(e => e.year), r);
    const pick = []; for (const e of evs) { if (pick.length >= 5) break; if (!pick.some(p => Math.abs(p.year - e.year) < 3)) pick.push(e); }
    const order = [];
    const list = h('div', { class: 'stack opts' });
    const draw = () => list.replaceChildren(...pick.map(e => { const k = order.indexOf(e); return h('button', { class: 'btn opt order-opt' + (k >= 0 ? ' picked' : ''), onclick: () => { if (k >= 0) order.splice(k, 1); else order.push(e); sfx.tap(); draw(); if (order.length === pick.length) check(); } }, h('b', { class: 'order-n' }, k >= 0 ? String(k + 1) : ''), h('span', {}, e.title)); }));
    const check = () => {
      const sorted = [...pick].sort((a, b) => a.year - b.year);
      const marks = order.map((e, i) => e === sorted[i]);
      save(marks, sorted.map((e, i) => `**${e.year}** ${e.title}${marks[i] ? '' : ' (you put this ' + ordinal(order.indexOf(e) + 1) + ')'}`));
    };
    stage.replaceChildren(head('Tap these five moments from the earliest to the latest. Tap again to undo.'), list); draw();
    return;
  }
  if (kind === 'higher') {
    const qs = (await loadBrain('estimate'))?.questions || [];
    if (qs.length < 7) { stage.replaceChildren(head('Loading the numbers did not work. Try again later.')); return; }
    const seq = sshuffle(qs, r).slice(0, 7); let i = 0; const marks = [], notes = [];
    const box = h('div', { class: 'stack' });
    const step = () => {
      const a = seq[i], b = seq[i + 1];
      const pickIt = higher => {
        const ok = higher ? b.answer >= a.answer : b.answer <= a.answer; marks.push(ok); ok ? sfx.right() : sfx.wrong();
        notes.push(`${b.q.replace(/\?$/, '')}: **${fmtNum(b.answer)}** ${b.unit || ''}`);
        box.replaceChildren(h('div', { class: 'hl-card card ' + (ok ? 'right' : 'wrong') }, h('p', { class: 'small' }, b.q), h('p', { class: 'hl-num' }, `${fmtNum(b.answer)} ${b.unit || ''}`)));
        setTimeout(() => { i++; i < seq.length - 1 ? step() : save(marks, notes); }, 1300);
      };
      box.replaceChildren(h('div', { class: 'hl-card card' }, h('p', { class: 'small' }, a.q), h('p', { class: 'hl-num' }, `${fmtNum(a.answer)} ${a.unit || ''}`)),
        h('div', { class: 'hl-card card hl-q' }, h('p', { class: 'small' }, b.q), h('p', { class: 'hl-num' }, '?')),
        h('div', { class: 'row center' }, h('button', { class: 'btn big', onclick: () => pickIt(false) }, icon('arrow-down'), 'Lower'), h('button', { class: 'btn big primary', onclick: () => pickIt(true) }, icon('arrow-up'), 'Higher')),
        h('p', { class: 'muted tiny center' }, `Round ${i + 1} of ${seq.length - 1}`));
    };
    stage.replaceChildren(head('Is the second number higher or lower than the first? Six rounds.'), box); step();
    return;
  }
  if (kind === 'odd') {
    const topics = await C.wiki(), byField = {};
    topics.forEach(t => (byField[t.field] ||= []).push(t));
    const fields = Object.keys(byField).filter(f => byField[f].length >= 3);
    const rounds = Array.from({ length: 5 }, () => {
      // The odd one comes from a clearly different area, so every round has one fair answer.
      const AREA = { ai: 0, security: 0, systems: 0, cloud: 0, hardware: 0, robotics: 0, space: 1, biotech: 1, energy: 1, math: 1, health: 1, physics: 1, finance: 2, money: 2, econ: 2, startups: 2, history: 3, ideas: 3, mind: 3, philosophy: 3, design: 3 };
      const fa = sshuffle(fields, r)[0], fb = sshuffle(fields.filter(f => AREA[f] !== AREA[fa]), r)[0];
      const same = sshuffle(byField[fa], r).slice(0, 3), odd = sshuffle(byField[fb], r)[0];
      return { fa, fb, items: sshuffle([...same.map(t => ({ t, odd: false })), { t: odd, odd: true }], r) };
    });
    let k = 0; const marks = [], notes = []; const box = h('div', { class: 'stack' });
    const step = () => {
      const R = rounds[k];
      box.replaceChildren(h('p', { class: 'q center' }, 'Three of these belong to one field. Which one is the odd one out?'),
        h('div', { class: 'stack opts' }, R.items.map(it => h('button', { class: 'btn opt', onclick: e => {
          const ok = it.odd; marks.push(ok); ok ? sfx.right() : sfx.wrong();
          [...e.currentTarget.parentElement.children].forEach((b, j) => { b.disabled = true; b.classList.toggle('right', R.items[j].odd); if (b === e.currentTarget && !ok) b.classList.add('wrong'); b.append(' ', fieldChip(R.items[j].t.field)); });
          notes.push(`**${it.odd ? '' : 'Missed: '}${R.items.find(x => x.odd).t.t.replace(/_/g, ' ')}** is ${FIELDS[R.fb]?.name || R.fb}; the rest are ${FIELDS[R.fa]?.name || R.fa}.`);
          setTimeout(() => { k++; k < rounds.length ? step() : save(marks, notes); }, 1500);
        } }, it.t.t.replace(/_/g, ' ')))), h('p', { class: 'muted tiny center' }, `Round ${k + 1} of ${rounds.length}`));
    };
    stage.replaceChildren(head('Spot the topic from a different field. Five rounds.'), box); step();
    return;
  }
  // Cipher: today's quote is shifted along the alphabet. Turn the dial until it reads.
  let quotes = []; try { quotes = await (await fetch('data/quotes.json')).json(); } catch { }
  const qt = sshuffle(quotes.filter(q => q.q.length < 140), r)[0] || { q: 'The best way to predict the future is to invent it.', by: 'Alan Kay' };
  const shift = 1 + Math.floor(r() * 25);
  const enc = (s, k) => s.replace(/[a-z]/gi, c => { const base = c <= 'Z' ? 65 : 97; return String.fromCharCode((c.charCodeAt(0) - base + k + 26) % 26 + base); });
  const scrambled = enc(qt.q, shift);
  const out = h('p', { class: 'cipher-text mono' }, scrambled);
  const t0 = Date.now(); let hints = 0;
  const freq = () => { const f = {}; for (const c of scrambled.toLowerCase()) if (/[a-z]/.test(c)) f[c] = (f[c] || 0) + 1; return Object.entries(f).sort((a, b) => b[1] - a[1]).slice(0, 5); };
  const hintBox = h('p', { class: 'muted small', hidden: true });
  const dial = h('input', { type: 'range', class: 'slider', min: 0, max: 25, value: 0, 'aria-label': 'Shift the letters', oninput: () => {
    const k = +dial.value; out.textContent = enc(scrambled, -k); dialOut.textContent = `Shift ${k}`;
    if (k === shift) {
      const secs = Math.round((Date.now() - t0) / 1000), lost = Math.min(4, Math.floor(secs / 20) + hints);
      out.classList.add('solved'); dial.disabled = true; sfx.right();
      setTimeout(() => save([0, 1, 2, 3, 4].map(i => i < 5 - lost), [`“${qt.q}” (${qt.by})`, `The letters were shifted by ${shift}. This is a Caesar cipher: Julius Caesar used a shift of 3. With only 25 possible keys it falls to the trick you just used: try every key. Letter frequencies (e is the most common letter in English) crack even scrambled alphabets.`], secs), 900);
    }
  } });
  const dialOut = h('span', { class: 'chip' }, 'Shift 0');
  stage.replaceChildren(head('Every letter of a famous quote was moved the same number of places along the alphabet. Slide the dial until it reads. Faster is better; each hint costs a square.'),
    out, h('div', { class: 'row center' }, dialOut), dial,
    h('button', { class: 'btn small', onclick: () => { hints++; hintBox.hidden = false; hintBox.textContent = hints === 1 ? `The most common letters here are ${freq().map(([c, n]) => `${c} (${n})`).join(', ')}. In English the most common is e.` : `The quote is by ${qt.by}.`; sfx.tap(); } }, icon('bulb'), 'Hint'), hintBox);
}
const ordinal = n => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');

// ======================================================================
// Bit grid (binary puzzle, generated, always one solution)
// ======================================================================
export function bgOk(g, N, i) {
  const r = Math.floor(i / N), c = i % N, v = g[i], half = N / 2;
  const at = (rr, cc) => (rr < 0 || cc < 0 || rr >= N || cc >= N) ? -2 : g[rr * N + cc];
  for (const [dr, dc] of [[0, 1], [1, 0]]) for (let s = -2; s <= 0; s++) { if (at(r + dr * s, c + dc * s) === v && at(r + dr * (s + 1), c + dc * (s + 1)) === v && at(r + dr * (s + 2), c + dc * (s + 2)) === v) return false; }
  let rc = 0, cc = 0, rf = true, cf = true;
  for (let k = 0; k < N; k++) { const a = g[r * N + k], b = g[k * N + c]; if (a === v) rc++; if (b === v) cc++; if (a < 0) rf = false; if (b < 0) cf = false; }
  if (rc > half || cc > half) return false;
  if (rf) for (let o = 0; o < N; o++) if (o !== r) { let same = true; for (let k = 0; k < N; k++) if (g[o * N + k] !== g[r * N + k]) { same = false; break; } if (same) return false; }
  if (cf) for (let o = 0; o < N; o++) if (o !== c) { let same = true; for (let k = 0; k < N; k++) if (g[k * N + o] !== g[k * N + c]) { same = false; break; } if (same) return false; }
  return true;
}
function bgSolve(g, N, limit, rand) {
  const i = g.indexOf(-1);
  if (i < 0) return 1;
  let n = 0;
  for (const v of rand && rand() < .5 ? [1, 0] : [0, 1]) {
    g[i] = v;
    if (bgOk(g, N, i)) { n += bgSolve(g, N, limit, rand); if (n >= limit) { if (!rand) g[i] = -1; return n; } }
  }
  g[i] = -1;
  return n;
}
export function bgMake(N) {
  const g = Array(N * N).fill(-1); const r = Math.random;
  // Fill a random valid grid
  (function fill() { const i = g.indexOf(-1); if (i < 0) return true; for (const v of r() < .5 ? [1, 0] : [0, 1]) { g[i] = v; if (bgOk(g, N, i) && fill()) return true; } g[i] = -1; return false; })();
  const sol = [...g], puzzle = [...g], t0 = Date.now();
  for (const i of shuffle([...g.keys()])) {
    if (Date.now() - t0 > 1400) break;
    const keep = puzzle[i]; puzzle[i] = -1;
    if (bgSolve([...puzzle], N, 2) !== 1) puzzle[i] = keep;
  }
  // A minimal puzzle is brutal; give a few cells back so it is fun (still exactly one solution).
  const want = Math.round(N * N * (N === 6 ? 0.36 : 0.3));
  for (const i of shuffle([...g.keys()])) { if (puzzle.filter(v => v >= 0).length >= want) break; puzzle[i] = sol[i]; }
  return { puzzle, sol };
}
async function bitgrid(stage) {
  const g = gameOf('bitgrid'); let N = 6, iv = null;
  const pickSize = h('div', { class: 'row center' }, ...[[6, 'Easy 6×6'], [8, 'Hard 8×8']].map(([n, l]) => h('button', { class: 'btn small' + (n === N ? ' primary' : ''), onclick: e => { N = n; [...pickSize.children].forEach(b => b.classList.remove('primary')); e.currentTarget.classList.add('primary'); } }, l)));
  const go = () => {
    const { puzzle } = bgMake(N), cur = [...puzzle], t0 = Date.now();
    const timer = h('span', { class: 'hud-num' }, '0');
    const board = h('div', { class: 'bg-board', style: { gridTemplateColumns: `repeat(${N}, 1fr)` } });
    const cells = cur.map((v, i) => h('button', { class: 'bg-cell' + (puzzle[i] >= 0 ? ' given' : ''), 'aria-label': `Row ${Math.floor(i / N) + 1}, column ${i % N + 1}`, disabled: puzzle[i] >= 0, onclick: () => { cur[i] = cur[i] === -1 ? 0 : cur[i] === 0 ? 1 : -1; sfx.tap(); draw(); } }));
    board.append(...cells);
    const draw = () => {
      cells.forEach((c, i) => { c.textContent = cur[i] < 0 ? '' : String(cur[i]); c.classList.toggle('one', cur[i] === 1); c.classList.toggle('zero', cur[i] === 0); c.classList.toggle('bad', cur[i] >= 0 && !bgOk(cur, N, i)); });
      if (!cur.includes(-1) && cur.every((_, i) => bgOk(cur, N, i))) {
        clearInterval(iv); const secs = Math.round((Date.now() - t0) / 1000);
        const score = Math.max(10, (N === 6 ? 300 : 700) - secs * (N === 6 ? 2 : 1));
        setTimeout(() => finish(stage, g, score, 100 - secs / (N === 6 ? 2.4 : 6), go, `Solved in ${secs} seconds.`), 500);
      }
    };
    iv = setInterval(() => { timer.textContent = Math.round((Date.now() - t0) / 1000); }, 1000);
    stage.replaceChildren(h('div', { class: 'hud' }, h('div', {}, h('div', { class: 'muted tiny' }, 'Size'), h('span', { class: 'hud-num' }, `${N}×${N}`)), h('h2', {}, 'Bit grid'), h('div', { class: 'right' }, h('div', { class: 'muted tiny' }, 'Seconds'), timer)),
      board, h('p', { class: 'muted small center' }, 'Tap a cell: empty, 0, 1. Red means a rule is broken. Rules: no three 0s or 1s in a row, equal 0s and 1s in every row and column, no two rows or columns identical.'));
    draw();
  };
  startScreen(stage, g, pickSize, go);
  return () => clearInterval(iv);
}

// ======================================================================
// Gate keeper (random logic circuits, scored against the fewest flips possible)
// ======================================================================
const GATE = { AND: (a, b) => a & b, OR: (a, b) => a | b, XOR: (a, b) => a ^ b, NAND: (a, b) => 1 - (a & b), NOT: a => 1 - a };
function makeCircuit(n) {
  for (let tries = 0; tries < 200; tries++) {
    const nodes = []; const mk = (type, ins) => { const nd = { id: nodes.length, type, ins, depth: ins.length ? Math.max(...ins.map(i => nodes[i].depth)) + 1 : 0 }; nodes.push(nd); return nd.id; };
    let layer = Array.from({ length: n }, () => mk('IN', []));
    while (layer.length > 1) {
      const sh = shuffle(layer), next = [];
      while (sh.length) {
        if (sh.length === 1) { const x = sh.pop(); next.push(Math.random() < .5 ? mk('NOT', [x]) : x); continue; }
        const a = sh.pop(), b = sh.pop(), t = shuffle(['AND', 'OR', 'XOR', 'AND', 'OR', 'NAND'])[0];
        next.push(mk(t, [a, b]));
      }
      layer = next;
    }
    const out = layer[0];
    const evalAll = bits => { const v = []; nodes.forEach(nd => { v[nd.id] = nd.type === 'IN' ? bits[nd.id] : GATE[nd.type](...nd.ins.map(i => v[i])); }); return v; };
    const start = Array.from({ length: n }, () => Math.random() < .5 ? 1 : 0);
    if (evalAll(start)[out]) continue;
    let best = Infinity;
    for (let m = 0; m < 1 << n; m++) { const bits = Array.from({ length: n }, (_, i) => (m >> i) & 1); if (evalAll(bits)[out]) best = Math.min(best, bits.reduce((s, b, i) => s + (b !== start[i]), 0)); }
    if (best === Infinity || best < 1) continue;
    if (n >= 4 && best < 2 && tries < 100) continue; // keep the bigger ones interesting
    return { nodes, out, start, best, evalAll };
  }
}
async function gates(stage) {
  const g = gameOf('gates');
  const go = () => {
    let level = 0, total = 0, ratios = [];
    const play = () => {
      const n = 3 + level, C0 = makeCircuit(n), bits = [...C0.start]; let flips = 0;
      const maxD = Math.max(...C0.nodes.map(x => x.depth));
      const cols = Array.from({ length: maxD + 1 }, (_, d) => C0.nodes.filter(x => x.depth === d));
      const W = 110 * (maxD + 1) + 90, Hh = Math.max(...cols.map(c => c.length)) * 64 + 30;
      const pos = {}; cols.forEach((col, d) => col.forEach((nd, k) => { pos[nd.id] = { x: 40 + d * 110, y: (Hh / (col.length + 1)) * (k + 1) }; }));
      const NS = 'http://www.w3.org/2000/svg', el = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
      const svg = el('svg', { viewBox: `0 0 ${W} ${Hh}`, class: 'gate-svg', role: 'img', 'aria-label': 'Logic circuit' });
      const info = h('p', { class: 'muted small center' });
      const draw = () => {
        const v = C0.evalAll(bits); svg.replaceChildren();
        C0.nodes.forEach(nd => nd.ins.forEach((i, k) => {
          const a = pos[i], b = pos[nd.id], yb = b.y + (nd.ins.length === 2 ? (k ? 10 : -10) : 0), xa = a.x + (C0.nodes[i].type === 'IN' ? 16 : 28), xb = b.x - 28;
          svg.append(el('path', { d: `M${xa},${a.y} C${(xa + xb) / 2},${a.y} ${(xa + xb) / 2},${yb} ${xb},${yb}`, class: 'gw' + (v[i] ? ' on' : '') }));
        }));
        const o = pos[C0.out];
        svg.append(el('path', { d: `M${o.x + 28},${o.y} L${W - 34},${o.y}`, class: 'gw' + (v[C0.out] ? ' on' : '') }));
        const bulb = el('circle', { cx: W - 22, cy: o.y, r: 14, class: 'gbulb' + (v[C0.out] ? ' on' : '') }); svg.append(bulb);
        C0.nodes.forEach(nd => {
          const p = pos[nd.id];
          if (nd.type === 'IN') {
            const gEl = el('g', { class: 'gin' + (bits[nd.id] ? ' on' : ''), tabindex: '0', role: 'button', 'aria-label': `Input ${nd.id + 1} is ${bits[nd.id]}` });
            gEl.append(el('rect', { x: p.x - 16, y: p.y - 16, width: 32, height: 32, rx: 8 }));
            const t = el('text', { x: p.x, y: p.y + 6, 'text-anchor': 'middle' }); t.textContent = bits[nd.id]; gEl.append(t);
            const flip = () => { if (v[C0.out]) return; bits[nd.id] ^= 1; flips++; sfx.tap(); buzz(4); draw(); };
            gEl.addEventListener('pointerdown', flip); gEl.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
            svg.append(gEl);
          } else {
            const gEl = el('g', { class: 'ggate' + (v[nd.id] ? ' on' : '') });
            gEl.append(el('rect', { x: p.x - 28, y: p.y - 17, width: 56, height: 34, rx: nd.type === 'NOT' ? 17 : 8 }));
            const t = el('text', { x: p.x, y: p.y + 5, 'text-anchor': 'middle' }); t.textContent = nd.type; gEl.append(t);
            svg.append(gEl);
          }
        });
        info.textContent = `Flips: ${flips} · fewest possible: ${C0.best}`;
        if (v[C0.out]) {
          const ratio = C0.best / flips; ratios.push(ratio); const pts = Math.round(100 * ratio * (1 + level * .25)); total += pts;
          sfx.right(); buzz([8, 30, 8]);
          info.replaceWith(h('div', { class: 'stack center' }, h('p', { class: 'good' }, icon('bulb'), ` Lit in ${flips} flip${flips > 1 ? 's' : ''}${flips === C0.best ? ', perfect!' : ` (best was ${C0.best})`} · +${pts}`),
            h('button', { class: 'btn primary', onclick: () => { level++; level < 5 ? play() : finish(stage, g, total, 100 * ratios.reduce((a, b) => a + b, 0) / ratios.length, go); } }, level < 4 ? 'Next circuit' : 'See score')));
        }
      };
      stage.replaceChildren(h('div', { class: 'hud' }, h('div', {}, h('div', { class: 'muted tiny' }, 'Score'), h('span', { class: 'hud-num' }, String(total))), h('h2', {}, 'Gate keeper'), h('div', { class: 'right' }, h('div', { class: 'muted tiny' }, 'Circuit'), h('span', { class: 'hud-num' }, `${level + 1}/5`))),
        h('div', { class: 'gate-wrap' }, svg), info,
        h('p', { class: 'muted tiny center' }, 'Tap the inputs on the left. AND: both 1. OR: at least one 1. XOR: exactly one 1. NAND: not both. NOT: flips it. Lit wires carry a 1.'));
      draw();
    };
    play();
  };
  startScreen(stage, g, null, go);
}

// ======================================================================
// Dual n-back (position + letter)
// ======================================================================
async function nback(stage) {
  const g = gameOf('nback'); let iv = null, keyH = null;
  const level = () => B().nbackN || 2;
  const go = () => {
    const n = level(), T = 20 + n, LET = 'CHKLQRST';
    const pos = [], let_ = [];
    for (let i = 0; i < T; i++) {
      pos.push(i >= n && Math.random() < .3 ? pos[i - n] : Math.floor(Math.random() * 9));
      let_.push(i >= n && Math.random() < .3 ? let_[i - n] : LET[Math.floor(Math.random() * LET.length)]);
    }
    const st = { p: { hit: 0, miss: 0, fa: 0 }, l: { hit: 0, miss: 0, fa: 0 } };
    let i = -1, pressed = { p: false, l: false };
    const sq = Array.from({ length: 9 }, () => h('div', { class: 'nb-sq' }));
    const grid = h('div', { class: 'nb-grid' }, ...sq);
    const count = h('span', { class: 'hud-num' }, `0/${T}`);
    const press = k => {
      if (i < n || pressed[k]) return; pressed[k] = true;
      const match = k === 'p' ? pos[i] === pos[i - n] : let_[i] === let_[i - n];
      if (match) { st[k].hit++; sfx.right(); } else { st[k].fa++; sfx.wrong(); }
      const b = k === 'p' ? bp : bl; b.classList.add(match ? 'right' : 'wrong'); setTimeout(() => b.classList.remove('right', 'wrong'), 400);
    };
    const bp = h('button', { class: 'btn big', onclick: () => press('p') }, icon('layout-grid'), 'Position (A)');
    const bl = h('button', { class: 'btn big', onclick: () => press('l') }, icon('letter-case'), 'Letter (L)');
    keyH = e => { if (e.key === 'a' || e.key === 'A') press('p'); if (e.key === 'l' || e.key === 'L') press('l'); };
    addEventListener('keydown', keyH);
    const tick = () => {
      if (i >= n) { if (!pressed.p && pos[i] === pos[i - n]) st.p.miss++; if (!pressed.l && let_[i] === let_[i - n]) st.l.miss++; }
      i++; pressed = { p: false, l: false };
      if (i >= T) return end();
      count.textContent = `${i + 1}/${T}`;
      sq.forEach((s, k) => { s.classList.toggle('on', k === pos[i]); s.textContent = k === pos[i] ? let_[i] : ''; });
      setTimeout(() => sq[pos[i]]?.classList.remove('on'), 1600);
    };
    const end = () => {
      clearInterval(iv); removeEventListener('keydown', keyH);
      const acc = s => { const tot = s.hit + s.miss + s.fa; return tot ? s.hit / tot : 1; };
      const a = (acc(st.p) + acc(st.l)) / 2;
      const nextN = a >= .8 ? n + 1 : a < .5 ? Math.max(1, n - 1) : n;
      store.update(s => { (s.brain ||= {}).nbackN = nextN; });
      finish(stage, g, Math.round(a * 100 * n), clamp(a * 60 + n * 12, 0, 100), go,
        `${n}-back · accuracy ${Math.round(a * 100)}% (positions ${st.p.hit} hit, ${st.p.miss} missed, ${st.p.fa} false alarms; letters ${st.l.hit} hit, ${st.l.miss} missed, ${st.l.fa} false alarms). ${nextN > n ? `Next time: ${nextN}-back.` : nextN < n ? `Next time: ${nextN}-back, to rebuild.` : `Staying at ${n}-back.`}`);
    };
    stage.replaceChildren(h('div', { class: 'hud' }, h('div', {}, h('div', { class: 'muted tiny' }, 'Level'), h('span', { class: 'hud-num' }, `${n}-back`)), h('h2', {}, 'Dual n-back'), h('div', { class: 'right' }, h('div', { class: 'muted tiny' }, 'Trial'), count)),
      grid, h('div', { class: 'row center' }, bp, bl),
      h('p', { class: 'muted small center' }, `Press Position if the square is where it was ${n} steps ago. Press Letter if the letter matches ${n} steps ago. Both can match at once.`));
    iv = setInterval(tick, 2500); tick();
  };
  startScreen(stage, g, h('p', { class: 'small' }, `You are on ${level()}-back. Score 80% to move up a level.`), go);
  return () => { clearInterval(iv); if (keyH) removeEventListener('keydown', keyH); };
}

// ======================================================================
// Hex sprint
// ======================================================================
async function hex(stage) {
  const g = gameOf('hex'); let iv = null;
  const go = () => {
    let score = 0, streak = 0, left = 60, right = 0, total = 0;
    const scoreEl = h('span', { class: 'hud-num' }, '0'), timeEl = h('span', { class: 'hud-num' }, '60'), comboEl = h('span', { class: 'hud-combo' });
    const box = h('div', { class: 'stack center' });
    const bin = (v, w) => v.toString(2).padStart(w, '0').replace(/(\d{4})(?=\d)/g, '$1 ');
    const next = () => {
      const L = Math.min(3, Math.floor(streak / 4)), max = [15, 63, 255, 4095][L], w = [4, 6, 8, 12][L];
      const v = 1 + Math.floor(Math.random() * max);
      const types = [['Binary to decimal', bin(v, w), x => String(x)], ['Decimal to hex', String(v), x => '0x' + x.toString(16).toUpperCase()], ['Hex to decimal', '0x' + v.toString(16).toUpperCase(), x => String(x)], ['Decimal to binary', String(v), x => bin(x, w)], ['Binary to hex', bin(v, w), x => '0x' + x.toString(16).toUpperCase()]];
      const [label, shown, fmt] = types[Math.floor(Math.random() * types.length)];
      // Distractors are near misses: one bit flipped, or off by a little. All fit the same width.
      const wrong = new Set(); for (const x of shuffle([v ^ 1, v ^ 2, v ^ 4, v ^ 8, v ^ 16, v + 1, v - 1, v + 2, v - 2, v + 16, v - 16])) { if (x > 0 && x <= max && x !== v && wrong.size < 3) wrong.add(x); }
      for (let x = 1; wrong.size < 3 && x <= max; x++) if (x !== v) wrong.add(x);
      const opts = shuffle([v, ...wrong]);
      box.replaceChildren(h('p', { class: 'muted small' }, label), h('p', { class: 'hex-q mono' }, shown),
        h('div', { class: 'hex-opts' }, opts.map(x => h('button', { class: 'btn opt mono', onclick: e => {
          total++; const ok = x === v; e.currentTarget.classList.add(ok ? 'right' : 'wrong');
          if (ok) { right++; streak++; score += Math.min(3, 1 + Math.floor(streak / 4)); sfx.right(); buzz(5); } else { streak = 0; sfx.wrong(); }
          scoreEl.textContent = score; comboEl.textContent = streak >= 4 ? `${streak} in a row · ×${Math.min(3, 1 + Math.floor(streak / 4))} · harder numbers` : '';
          setTimeout(next, ok ? 180 : 600);
        } }, fmt(x)))));
    };
    stage.replaceChildren(h('div', { class: 'hud' }, h('div', {}, h('div', { class: 'muted tiny' }, 'Score'), scoreEl), h('h2', {}, 'Hex sprint'), h('div', { class: 'right' }, h('div', { class: 'muted tiny' }, 'Time'), timeEl)), comboEl, box,
      h('p', { class: 'muted tiny center' }, 'Hex digits: A=10, B=11, C=12, D=13, E=14, F=15. One hex digit is exactly four bits.'));
    iv = setInterval(() => { left--; timeEl.textContent = left; if (left <= 0) { clearInterval(iv); finish(stage, g, score, clamp(score * 3 * (total ? right / total : 0) + 10, 0, 100), go, `${right} of ${total} right.`); } }, 1000);
    next();
  };
  startScreen(stage, g, null, go);
  return () => clearInterval(iv);
}

// ======================================================================
// Estimate it (Fermi questions, scored by orders of magnitude)
// ======================================================================
async function estimate(stage) {
  const g = gameOf('estimate');
  const data = (await loadBrain('estimate'))?.questions || [];
  if (data.length < 5) { stage.append(h('p', { class: 'muted' }, 'The questions are still being written. Come back soon.')); return; }
  const go = () => {
    const rounds = shuffle(data).slice(0, 8); let k = 0, total = 0;
    const play = () => {
      const q = rounds[k]; let hint = false;
      // Each question gets its own 12-orders-of-magnitude range, shifted at random so the middle never gives the answer away.
      const e = Math.log10(q.answer), mid = e + (Math.random() * 6 - 3), lo = Math.max(e < 0 ? Math.floor(e) - 2 : 0, Math.floor(mid - 6)), hi = lo + 12;
      const out = h('p', { class: 'est-out' }), slider = h('input', { type: 'range', class: 'slider', min: lo, max: hi, step: 0.01, value: (lo + hi) / 2, 'aria-label': 'Your estimate (logarithmic)' });
      const show = () => { out.textContent = `${fmtNum(10 ** +slider.value)} ${q.unit || ''}`; };
      slider.oninput = show; show();
      const nudge = f => () => { slider.value = clamp(+slider.value + Math.log10(f), lo, hi); show(); };
      const hintEl = h('p', { class: 'muted small', hidden: true }, q.hint || '');
      const body = h('div', { class: 'stack center' }, fieldChip(q.field), h('h2', {}, q.q), out, slider,
        h('div', { class: 'row center' }, h('button', { class: 'btn small', onclick: nudge(0.5) }, '÷2'), h('button', { class: 'btn small', onclick: nudge(2) }, '×2'),
          q.hint ? h('button', { class: 'btn small', onclick: e => { hint = true; hintEl.hidden = false; e.currentTarget.remove(); } }, icon('bulb'), 'Hint (−20)') : null),
        hintEl,
        h('button', { class: 'btn primary big', onclick: e => {
          const off = Math.abs(+slider.value - Math.log10(q.answer)), pts = Math.max(0, Math.round(100 - 33 * off) - (hint ? 20 : 0)); total += pts;
          pts >= 67 ? sfx.right() : pts > 0 ? sfx.tap() : sfx.wrong();
          e.currentTarget.replaceWith(h('div', { class: 'card stack' },
            h('p', {}, h('strong', {}, `${fmtNum(q.answer)} ${q.unit || ''}`), ` · you were ${off < 0.05 ? 'spot on' : `${fmtNum(10 ** off)}× ${+slider.value > Math.log10(q.answer) ? 'too high' : 'too low'}`} · +${pts}`),
            h('p', { class: 'small', html: md(q.why || '') }), q.source?.url ? h('a', { class: 'small', href: q.source.url, target: '_blank', rel: 'noopener' }, icon('external-link'), ' ', q.source.title || 'Source') : null,
            h('button', { class: 'btn', onclick: () => { k++; k < rounds.length ? play() : finish(stage, g, total, total / rounds.length, go); } }, k < rounds.length - 1 ? 'Next' : 'See score')));
          slider.disabled = true;
        } }, icon('target'), 'Lock it in'));
      stage.replaceChildren(h('div', { class: 'hud' }, h('div', {}, h('div', { class: 'muted tiny' }, 'Score'), h('span', { class: 'hud-num' }, String(total))), h('h2', {}, 'Estimate it'), h('div', { class: 'right' }, h('div', { class: 'muted tiny' }, 'Round'), h('span', { class: 'hud-num' }, `${k + 1}/${rounds.length}`))), body);
    };
    play();
  };
  startScreen(stage, g, h('p', { class: 'small' }, 'The slider moves in powers of ten. Within 2× scores about 90, within 10× about 67.'), go);
}

// ======================================================================
// Spot the bug
// ======================================================================
async function bugs(stage) {
  const g = gameOf('bugs');
  const data = (await loadBrain('bugs'))?.bugs || [];
  if (data.length < 5) { stage.append(h('p', { class: 'muted' }, 'The puzzles are still being written. Come back soon.')); return; }
  const go = () => {
    const pool = shuffle(data), rounds = [1, 1, 2, 2, 2, 3, 3, 3].map(l => { const i = pool.findIndex(b => (b.level || 2) === l); return pool.splice(i >= 0 ? i : 0, 1)[0]; }).filter(Boolean);
    let k = 0, total = 0, right = 0;
    const play = () => {
      const b = rounds[k], t0 = Date.now();
      const code = h('div', { class: 'bug-code mono', role: 'list' });
      b.code.forEach((line, i) => code.append(h('button', { class: 'bug-line', role: 'listitem', onclick: e => {
        const ok = i === b.line, secs = (Date.now() - t0) / 1000, pts = ok ? (b.level || 2) * 10 + Math.max(0, Math.round(20 - secs)) : 0;
        total += pts; if (ok) right++;
        ok ? (sfx.right(), buzz(8)) : sfx.wrong();
        [...code.children].forEach((c, j) => { c.disabled = true; c.classList.toggle('right', j === b.line); });
        if (!ok) e.currentTarget.classList.add('wrong');
        code.after(h('div', { class: 'card stack' }, h('p', {}, h('span', { class: 'chip' }, icon('bug'), b.kind || 'Bug'), ok ? ` Found it · +${pts}` : ' Not that line.'),
          h('p', { class: 'small', html: md(b.why || '') }),
          h('button', { class: 'btn primary', onclick: () => { k++; k < rounds.length ? play() : finish(stage, g, total, 100 * right / rounds.length, go, `${right} of ${rounds.length} bugs found.`); } }, k < rounds.length - 1 ? 'Next' : 'See score')));
      } }, h('span', { class: 'bug-n' }, String(i + 1)), h('span', { class: 'bug-src' }, line))));
      stage.replaceChildren(h('div', { class: 'hud' }, h('div', {}, h('div', { class: 'muted tiny' }, 'Score'), h('span', { class: 'hud-num' }, String(total))), h('h2', {}, 'Spot the bug'), h('div', { class: 'right' }, h('div', { class: 'muted tiny' }, 'Round'), h('span', { class: 'hud-num' }, `${k + 1}/${rounds.length}`))),
        h('div', { class: 'row' }, h('span', { class: 'chip' }, b.lang), fieldChip(b.field), h('span', { class: 'muted small' }, '●'.repeat(b.level || 2) + ' difficulty')),
        h('h3', {}, b.title), code, h('p', { class: 'muted tiny' }, 'Tap the line with the bug. Faster finds earn a bonus.'));
    };
    play();
  };
  startScreen(stage, g, null, go);
}
