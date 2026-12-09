// Connections (#/connections): sixteen terms from across the fields, four hidden groups of four.
// The grid is picked from data/connections.json by a seeded RNG on the date, so every device gets the same one.
// Two groups never share a day if a shown term of one could also belong to the other (terms + also lists),
// or if they share a fam tag. State: store.connections[date] = { solved, mistakes, done, won, guesses }.
import { h, icon, toast, todayKey, FIELDS } from '../util.js';
import { store } from '../store.js';
import { sfx, buzz, confetti } from '../fx.js';
import { howToPlay } from '../terms.js';

// ---------- Seeded helpers (same as brain.js / crossword.js) ----------
function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hashStr = s => { let x = 2166136261; for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 16777619); return x >>> 0; };
const sshuffle = (arr, r) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const EPOCH = '2026-01-01';
const dayNo = d => Math.round((Date.parse(d + 'T00:00:00Z') - Date.parse(EPOCH + 'T00:00:00Z')) / 86400000) + 1;
const XP_WIN = 10, XP_LOSS = 5, MAX_MISTAKES = 4;
const COLOURS = ['', 'yellow', 'green', 'blue', 'purple'];
const EMOJI = ['', '🟨', '🟩', '🟦', '🟪'];
const reduced = () => store.get().settings.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Bank ----------
let bankP = null;
export const loadBank = () => (bankP ||= fetch('data/connections.json').then(r => { if (!r.ok) throw new Error('connections ' + r.status); return r.json(); }).then(j => j.groups || []).catch(e => { bankP = null; throw e; }));

const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
const termSet = g => (g._t ||= new Set(g.terms.map(norm)));
const allSet = g => (g._a ||= new Set([...g.terms, ...(g.also || [])].map(norm)));
export function compatible(a, b) {
  if (a.id === b.id) return false;
  if ((a.fam || []).some(f => (b.fam || []).includes(f))) return false;
  for (const x of termSet(a)) if (allSet(b).has(x)) return false;
  for (const x of termSet(b)) if (allSet(a).has(x)) return false;
  return true;
}

// Days are built in order from EPOCH, each one seeded by its own date, so a group does not come back
// for weeks (it skips anything used recently). Only the date and the bank decide the result.
const plusDay = (key, n) => new Date(Date.parse(key + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
let chain = null; // { bank, days: Map(date -> groups), last }
function pickDay(bank, date, recent) {
  const r = rng(hashStr('conn:' + date)), chosen = [];
  for (const d of [4, 3, 2, 1]) { // the smallest pools first
    const pool = sshuffle(bank.filter(g => g.d === d), r);
    const gap = Math.min(40, Math.floor(pool.length * .7));
    let pick = null;
    for (const pass of [0, 1, 2]) { // 0: fresh and a new main field · 1: fresh · 2: fair only
      pick = pool.find(g => chosen.every(c => compatible(c, g)) && (pass > 1 || !(recent.get(g.id) > dayNo(date) - gap)) && (pass > 0 || !chosen.some(c => c.fields[0] === g.fields[0])));
      if (pick) break;
    }
    if (pick) chosen.push(pick);
  }
  return chosen.sort((a, b) => a.d - b.d);
}
export function groupsFor(bank, date) {
  if (date < EPOCH) return pickDay(bank, date, new Map());
  if (!chain || chain.bank !== bank || chain.last > date) chain = { bank, days: new Map(), recent: new Map(), last: plusDay(EPOCH, -1) };
  while (chain.last < date) {
    const d = plusDay(chain.last, 1), gs = pickDay(bank, d, chain.recent);
    chain.days.set(d, gs); gs.forEach(g => chain.recent.set(g.id, dayNo(d))); chain.last = d;
  }
  return chain.days.get(date);
}
export function makePuzzle(bank, date = todayKey()) {
  const n = dayNo(date), chosen = groupsFor(bank, date);
  if (!chosen || chosen.length < 4) return null;
  const r = rng(hashStr('conn:terms:' + date));
  const groups = chosen.map(g => {
    const terms = sshuffle(g.terms, r).slice(0, 4);
    // A "___ X" group explains itself from today's four; other notes only show if they name nothing that was left out.
    let note = g.title.includes('___') ? terms.map(t => g.title.replace('___', t)).join(', ') + '.' : g.note || '';
    if (!g.title.includes('___') && g.terms.some(t => !terms.includes(t) && note.includes(t))) note = '';
    return { id: g.id, title: g.title, d: g.d, fields: g.fields, note, terms };
  });
  const tiles = sshuffle(groups.flatMap((g, gi) => g.terms.map(t => ({ t, gi }))), r);
  return { date, num: n, groups, tiles };
}

// ---------- State ----------
const CN = () => store.get().connections || {};
export function connectionsStreak() {
  const all = CN(); let n = 0;
  let d = todayKey();
  const prev = k => { const x = new Date(k + 'T00:00:00'); x.setDate(x.getDate() - 1); return todayKey(x); };
  if (!all[d]?.done) d = prev(d);
  while (all[d]?.won) { n++; d = prev(d); }
  return n;
}
export function connectionsStatus() {
  const cur = CN()[todayKey()];
  const streak = connectionsStreak();
  const done = !!cur?.done, won = !!cur?.won;
  const label = done ? (won ? `Solved with ${cur.mistakes} mistake${cur.mistakes === 1 ? '' : 's'}` : 'Out of guesses today') : cur?.guesses?.length ? `${cur.solved.length} of 4 groups found` : 'Find four groups of four';
  return { done, won, started: !!cur?.guesses?.length, streak, label };
}

function shareText(p, st) {
  const rows = (st.guesses || []).map(g => g.map(gi => EMOJI[p.groups[gi].d]).join(''));
  return `Perspicacity Connections #${p.num}\n${rows.join('\n')}\n${st.won ? `Solved, ${st.mistakes} mistake${st.mistakes === 1 ? '' : 's'}` : 'Not this time'} · streak ${connectionsStreak()}`;
}

// ---------- View ----------
export async function connectionsView(root) {
  root.classList.add('cn-view');
  root.append(h('a', { class: 'back', href: '#/play' }, icon('arrow-left'), 'Play'), h('h1', {}, 'Connections'),
    h('p', { class: 'muted' }, 'Sixteen terms from across your fields hide four groups of four. Pick four that belong together and submit. You can make four mistakes. A new grid every day.'), howToPlay('connections'));
  const stage = h('div', { class: 'card cn-stage' }, h('p', { class: 'muted' }, 'Loading today’s grid…'));
  root.append(stage);
  let p = null;
  try { p = makePuzzle(await loadBank()); } catch { }
  if (!p) { stage.replaceChildren(h('p', {}, 'Today’s grid could not be loaded. Check your connection and try again.')); return; }
  return play(stage, p);
}

function play(stage, p) {
  const date = p.date;
  const saved = CN()[date];
  const st = { solved: [...(saved?.solved || [])], mistakes: saved?.mistakes || 0, done: !!saved?.done, won: !!saved?.won, guesses: (saved?.guesses || []).map(g => [...g]) };
  let order = p.tiles.map((_, i) => i).filter(i => !st.solved.includes(p.tiles[i].gi));
  const sel = new Set();
  let busy = false, alive = true;

  const save = () => store.update(s => { (s.connections ||= {})[date] = { solved: [...st.solved], mistakes: st.mistakes, done: st.done, won: st.won, guesses: st.guesses.map(g => [...g]) }; });

  const solvedBox = h('div', { class: 'cn-solved' });
  const grid = h('div', { class: 'cn-grid', role: 'group', 'aria-label': 'Terms. Select four that belong together.' });
  const live = h('div', { class: 'cn-live', 'aria-live': 'polite' });
  const dots = h('div', { class: 'cn-dots', 'aria-label': '' });
  const btn = (ic, label, fn, cls = '') => h('button', { class: 'btn ' + cls, type: 'button', onclick: fn }, icon(ic), label);
  const shuffleB = btn('arrows-shuffle', 'Shuffle', () => { if (busy || st.done) return; order = sshuffle(order, Math.random); sfx.tap(); drawGrid(); });
  const clearB = btn('square-off', 'Deselect', () => { sel.clear(); drawGrid(); });
  const submitB = btn('check', 'Submit', () => submit(), 'primary');
  const controls = h('div', { class: 'cn-controls' }, shuffleB, clearB, submitB);
  const end = h('div', { class: 'cn-end', hidden: true });
  stage.replaceChildren(h('div', { class: 'cn-head' }, h('span', { class: 'chip' }, icon('calendar-star'), `Grid #${p.num}`), h('span', { class: 'muted small' }, `Streak ${connectionsStreak()}`)),
    solvedBox, grid, h('div', { class: 'cn-mistakes' }, h('span', { class: 'muted small' }, 'Mistakes left'), dots), controls, live, end);

  const fieldLine = g => h('span', { class: 'cn-fields' }, g.fields.filter(f => FIELDS[f]).slice(0, 3).map(f => h('span', { class: 'cn-field', style: { '--hue': FIELDS[f].hue } }, icon(FIELDS[f].icon), FIELDS[f].name)));
  const groupRow = (gi, fresh) => {
    const g = p.groups[gi];
    return h('div', { class: `cn-group cn-${COLOURS[g.d]}${fresh && !reduced() ? ' cn-pop' : ''}`, role: 'group', 'aria-label': `${g.title}: ${g.terms.join(', ')}` },
      h('strong', { class: 'cn-gtitle' }, g.title), h('span', { class: 'cn-gterms' }, g.terms.join(', ')), fieldLine(g),
      g.note && st.done ? h('span', { class: 'cn-note' }, g.note) : null);
  };
  const drawSolved = fresh => solvedBox.replaceChildren(...st.solved.map(gi => groupRow(gi, gi === fresh)));

  const drawGrid = () => {
    grid.replaceChildren(...order.map(i => {
      const t = p.tiles[i], on = sel.has(i);
      return h('button', { class: 'cn-tile' + (on ? ' cn-on' : ''), type: 'button', 'aria-pressed': on ? 'true' : 'false', 'data-i': i, disabled: st.done || null,
        onclick: () => toggle(i) }, h('span', { class: 'cn-w' }, t.t));
    }));
    fit();
    submitB.disabled = sel.size !== 4 || st.done;
    clearB.disabled = !sel.size || st.done;
    shuffleB.disabled = st.done;
    dots.replaceChildren(...Array.from({ length: MAX_MISTAKES }, (_, k) => h('span', { class: 'cn-dot' + (k < MAX_MISTAKES - st.mistakes ? ' cn-left' : '') })));
    dots.setAttribute('aria-label', `${MAX_MISTAKES - st.mistakes} of ${MAX_MISTAKES} mistakes left`);
    grid.hidden = !order.length;
    controls.hidden = st.done;
  };
  // Shrink a tile's text until its longest word fits on one line (and the tile height), never below 12 px.
  const fit = () => requestAnimationFrame(() => grid.querySelectorAll('.cn-w').forEach(w => {
    w.style.fontSize = '';
    let px = parseFloat(getComputedStyle(w).fontSize);
    while (px > 12 && (w.scrollWidth > w.clientWidth + 1 || w.scrollHeight > w.parentNode.clientHeight)) { px -= .5; w.style.fontSize = px + 'px'; }
  }));
  const ro = new ResizeObserver(() => fit()); ro.observe(grid);
  const toggle = i => {
    if (busy || st.done) return;
    if (sel.has(i)) sel.delete(i);
    else if (sel.size < 4) sel.add(i);
    else { toast('Four at a time. Deselect one first.'); return; }
    sfx.tap(); buzz(6); drawGrid();
    grid.querySelector(`[data-i="${i}"]`)?.focus({ preventScroll: true });
  };

  const say = msg => { live.textContent = msg; };
  const shake = () => {
    if (reduced()) return;
    grid.querySelectorAll('.cn-on').forEach(el => { el.classList.remove('cn-shake'); void el.offsetWidth; el.classList.add('cn-shake'); });
  };

  const submit = () => {
    if (busy || st.done || sel.size !== 4) return;
    const picked = [...sel], gis = picked.map(i => p.tiles[i].gi);
    const key = gis.map((_, k) => p.tiles[picked[k]].t).sort().join('|');
    if ((st._keys ||= new Set()).has(key)) { toast('You already tried those four.'); return; }
    st._keys.add(key);
    st.guesses.push(gis);
    const counts = {}; gis.forEach(g => { counts[g] = (counts[g] || 0) + 1; });
    const best = Math.max(...Object.values(counts));
    if (best === 4) {
      const gi = gis[0];
      busy = true; sfx.right(); buzz(15);
      const lift = () => {
        st.solved.push(gi); sel.clear();
        order = order.filter(i => p.tiles[i].gi !== gi);
        busy = false;
        say(`Found: ${p.groups[gi].title}.`);
        if (st.solved.length === 4) finish(true, gi); else { save(); drawSolved(gi); drawGrid(); }
      };
      if (reduced()) lift();
      else { grid.querySelectorAll('.cn-on').forEach((el, k) => { el.style.animationDelay = `${k * 70}ms`; el.classList.add('cn-hop'); }); setTimeout(() => alive && lift(), 520); }
    } else {
      st.mistakes++;
      sfx.wrong(); buzz([10, 40, 10]); shake();
      const msg = best === 3 ? 'One away.' : 'Not a group.';
      say(msg + ` ${MAX_MISTAKES - st.mistakes} mistake${MAX_MISTAKES - st.mistakes === 1 ? '' : 's'} left.`);
      if (best === 3) toast('One away');
      if (st.mistakes >= MAX_MISTAKES) { finish(false); return; }
      save(); drawGrid();
    }
  };

  const finish = (won, fresh) => {
    st.done = true; st.won = won;
    const first = !saved?.done;
    if (!won) { // show the rest
      [0, 1, 2, 3].filter(gi => !st.solved.includes(gi)).sort((a, b) => p.groups[a].d - p.groups[b].d).forEach(gi => st.solved.push(gi));
      order = [];
    }
    save();
    if (first && !CN()[date]?.xp) store.update(s => { s.xp += won ? XP_WIN : XP_LOSS; s.connections[date].xp = won ? XP_WIN : XP_LOSS; });
    if (won) { sfx.level(); buzz([20, 40, 20]); confetti(140); } else sfx.done();
    drawSolved(fresh); drawGrid(); drawEnd(won && first ? XP_WIN : !won && first ? XP_LOSS : 0);
  };

  const drawEnd = xp => {
    end.hidden = false;
    const text = shareText(p, st);
    end.replaceChildren(
      h('div', { class: 'cn-result' }, icon(st.won ? 'trophy' : 'flag'), h('div', {},
        h('strong', {}, st.won ? (st.mistakes ? `Solved with ${st.mistakes} mistake${st.mistakes === 1 ? '' : 's'}` : 'Perfect grid') : 'Out of mistakes. Here are the groups.'),
        h('div', { class: 'muted small' }, `Streak ${connectionsStreak()}${xp ? ` · +${xp} XP` : ''} · a new grid tomorrow`))),
      h('pre', { class: 'cn-share', 'aria-label': 'Your guesses as coloured squares' }, (st.guesses || []).map(g => g.map(gi => EMOJI[p.groups[gi].d]).join('')).join('\n')),
      h('div', { class: 'cn-controls' }, btn('share', 'Share', async () => {
        try { if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast('Copied. No spoilers inside.'); } } catch { }
      }, 'primary'), h('a', { class: 'btn', href: '#/play' }, icon('device-gamepad-2'), 'More games')));
  };

  // Keyboard: arrows move between tiles, Enter or Space toggles (native), S shuffles, Enter on nothing submits.
  grid.addEventListener('keydown', e => {
    const tiles = [...grid.querySelectorAll('.cn-tile')], k = tiles.indexOf(document.activeElement);
    if (k < 0) return;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 4, ArrowUp: -4 }[e.key];
    if (step) { e.preventDefault(); const nk = k + step; if (nk >= 0 && nk < tiles.length) tiles[nk].focus(); }
  });

  drawSolved(); drawGrid();
  if (st.done) drawEnd(0);
  return () => { alive = false; ro.disconnect(); };
}
