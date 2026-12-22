// Crossword of the week: a new grid every Monday (ISO week), built from what you met the week before.
// Everything random is seeded by the week id, so the same learning history gives the same puzzle on any device.
// Clues come straight from the content (definitions, flashcard backs, facts with the term blanked out). No AI.
import { h, icon, toast, fmtTime, FIELDS } from '../util.js';
import { store } from '../store.js';
import * as C from '../content.js';
import { sfx, buzz, confetti } from '../fx.js';
import { howToPlay } from '../terms.js';

// ---------- Seeded helpers (same as brain.js) ----------
function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hashStr = s => { let x = 2166136261; for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 16777619); return x >>> 0; };
const sshuffle = (arr, r) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------- ISO weeks ----------
const utc = key => new Date(key + 'T00:00:00Z');
const keyOf = d => d.toISOString().slice(0, 10);
const plus = (key, n) => { const d = utc(key); d.setUTCDate(d.getUTCDate() + n); return keyOf(d); };
const localToday = () => { const d = new Date(); return keyOf(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))); };
export function isoWeek(key = localToday()) {
  const d = utc(key), day = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - day + 3);           // Thursday of this week decides the year
  const year = d.getUTCFullYear(), jan4 = new Date(Date.UTC(year, 0, 4));
  const wk = 1 + Math.round(((d - jan4) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return `${year}-W${String(wk).padStart(2, '0')}`;
}
export function weekMonday(id) {
  const [, y, w] = /^(\d{4})-W(\d{2})$/.exec(id) || [];
  if (!y) return null;
  const jan4 = new Date(Date.UTC(+y, 0, 4)), mon = new Date(jan4);
  mon.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() + 6) % 7) + (+w - 1) * 7);
  return keyOf(mon);
}
export const shiftWeek = (id, n) => isoWeek(plus(weekMonday(id), 7 * n));
const validWeek = id => { const m = weekMonday(id); return !!m && isoWeek(m) === id; };
const fmtDay = key => utc(key).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
const weekLabel = id => `Week ${+id.slice(6)}, ${id.slice(0, 4)}`;

// ---------- Terms and clues ----------
const STOP = new Set(('the and for are but not you all any can had her was one our out has him his how its may new now old see two way who did yes true false none both never always more less most least about once twice ten '
  + 'one two three four five six seven eight nine eleven twelve twenty hundred thousand million billion half double triple quadrupled higher lower faster slower bigger smaller other others nothing '
  + 'everything something people things because there their these those which while where would could should after before often every').split(' '));
const okAnswer = w => typeof w === 'string' && /^[A-Za-z]{3,12}$/.test(w) && !STOP.has(w.toLowerCase());
const stripMd = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/[\u0080-\u009f•]/g, ' ').replace(/\*\*|`/g, '').replace(/(^|\W)\*(\S[^*]*)\*/g, '$1$2').replace(/\s+/g, ' ').trim();
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const BLANK = '____';
// Replace the answer (and simple inflections) with a blank. Returns null if the answer still shows through.
export function blankOut(text, answer) {
  const re = new RegExp(`\\b${reEsc(answer)}(?:s|es|ed|d|ing|ic|al|ally|'s)?\\b`, 'gi');
  const out = stripMd(text).replace(re, BLANK);
  return new RegExp(`\\b${reEsc(answer)}`, 'i').test(out) ? null : out;
}
// Keep clues short: the sentence holding the blank (if any), cut at a word boundary.
function trimClue(s, max = 170) {
  s = stripMd(s);
  if (s.length <= max) return s;
  const sentences = s.match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g) || [s];
  const pick = sentences.find(x => x.includes(BLANK)) || sentences[0];
  s = pick.trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1), sp = cut.lastIndexOf(' ');
  return (sp > max * .6 ? cut.slice(0, sp) : cut).replace(/[,;:\s]+$/, '') + '…';
}
const mk = (answer, clue, field, src) => {
  if (!okAnswer(answer) || !clue) return null;
  const b = blankOut(clue, answer);
  if (!b || b.replace(/[^a-z]/gi, '').length < 8) return null;
  return { answer: answer.toUpperCase(), clue: trimClue(b), field: field || null, src: src || '' };
};

// One spark can give a term from a **bold** word in its fact, or from a one-word answer to its question.
export function sparkTerms(s) {
  const out = [];
  for (const m of String(s.fact || '').matchAll(/\*\*([^*]+)\*\*/g)) {
    const t = m[1].trim();
    if (!okAnswer(t)) continue;
    const sentence = (stripMd(s.fact).match(/[^.!?]+[.!?]*/g) || []).find(x => new RegExp(`\\b${reEsc(t)}\\b`, 'i').test(x));
    const x = mk(t, sentence || s.fact, s.field, 'Spark'); if (x) out.push(x);
  }
  const a = s.options?.[s.answer];
  if (okAnswer(a) && s.q && !/\b(not|this|that|these|those|it|they|its|their|he|she|his|her|him)\b/i.test(s.q)) { const x = mk(a, s.q, s.field, 'Spark'); if (x) out.push(x); }
  return out;
}
// A flashcard gives a term when its front asks "What is X?" (clue = the back) or its back is one word (clue = the front).
export function cardTerms(c, field, src) {
  const front = stripMd(c.front), back = stripMd(c.back);
  const m = front.match(/^(?:what|who)\s+(?:is|are|was|were|does|do|did)\s+(?:an?\s+|the\s+)?([A-Za-z]+)(?:\s+(?:measure|mean|do|describe|stand for|show))?\s*(?:,[^?]*)?\?$/i);
  if (m && okAnswer(m[1])) { const x = mk(m[1], back, field, src || 'Flashcard'); if (x) return [x]; }
  const b = back.replace(/[.!]$/, '');
  if (okAnswer(b)) { const x = mk(b, front, field, src || 'Flashcard'); if (x) return [x]; }
  return [];
}
// A Wikipedia topic: one-word titles use the "why" line; two-word titles blank the first word ("____ cipher: …").
export function wikiTerms(w) {
  const t = String(w.t || '').replace(/_\([^)]*\)$/, ''), parts = t.split('_');
  if (parts.length === 1 && okAnswer(t)) { const x = mk(t, w.why, w.field, 'Wikipedia'); return x ? [x] : []; }
  if (parts.length === 2 && /^[A-Za-z]+$/.test(parts[0] + parts[1])) {
    // "Edward_Snowden": a person, so the surname is the answer. "Caesar_cipher": the first word is.
    const person = /^[A-Z]/.test(parts[0]) && /^[A-Z][a-z]/.test(parts[1]);
    const [ans, keep] = person ? [parts[1], parts[0]] : [parts[0], parts[1]];
    if (!okAnswer(ans) || ans.length < 4) return [];
    const why = blankOut(w.why || '', ans); if (!why) return [];
    const x = mk(ans, person ? `${keep} ${BLANK}: ${why}` : `${BLANK} ${keep}: ${why}`, w.field, 'Wikipedia'); return x ? [x] : [];
  }
  return [];
}
// Word of the day (Merriam-Webster feed format): "… is: maelstrom \MAIL-strum\ noun A maelstrom is …".
export function wordOfDayTerms(a) {
  const word = String(a.title || '').trim();
  if (!okAnswer(word)) return [];
  const txt = stripMd(a.text || a.summary || '').replace(/\\[^\\]*\\/g, ' ').replace(/\s+/g, ' ');
  const m = txt.match(new RegExp(`is:\\s*${reEsc(word)}\\s+(noun|verb|adjective|adverb|preposition|conjunction|interjection)?\\s*(.*)$`, 'i'));
  let def = (m ? m[2] : txt).split(/\s\/\/\s|See the entry/)[0];
  def = (def.match(/[^.!?]+[.!?]/) || [def])[0];
  const x = mk(word, (m?.[1] ? `(${m[1]}) ` : '') + def, a.field, 'Word of the day');
  return x ? [x] : [];
}
function glossaryEntries(g) {
  if (!g) return [];
  if (Array.isArray(g)) return g.filter(Boolean);
  return Object.entries(g).map(([k, v]) => typeof v === 'string' ? { word: k, def: v } : { word: k, ...v });
}
const entryDate = e => String(e.date || e.added || e.at || e.seen || e.d || '').slice(0, 10);

// A small hand-checked list, used only when the content and your week cannot fill a grid.
const FALLBACK = [
  ['ENTROPY', 'Shannon\'s measure of the average surprise in a source, in bits per symbol', 'math'],
  ['CAESAR', `${BLANK} cipher: shift every letter the same number of places along the alphabet`, 'security'],
  ['KALMAN', `${BLANK} filter: blends a prediction with noisy measurements to estimate where a robot or rocket is`, 'robotics'],
  ['ALGORITHM', 'A finite list of exact steps that solves a problem', 'systems'],
  ['PROTOCOL', 'An agreed set of rules for how two machines talk to each other', 'systems'],
  ['COMPILER', 'Program that translates source code into machine code before it runs', 'systems'],
  ['LATENCY', 'The delay before a response arrives, as opposed to how much data flows', 'cloud'],
  ['BANDWIDTH', 'How much data a link can carry per second', 'cloud'],
  ['PHISHING', 'Tricking people into giving away passwords with fake messages', 'security'],
  ['RECURSION', 'When a function solves a problem by calling itself on a smaller piece of it', 'systems'],
  ['CACHE', 'Small fast store that keeps recently used data close at hand', 'systems'],
  ['KERNEL', 'The core of an operating system that manages memory, processes and hardware', 'systems'],
  ['PACKET', 'A small chunk of data sent across a network on its own', 'cloud'],
  ['OVERFITTING', 'When a model memorises its training data and fails on new examples', 'ai'],
  ['GRADIENT', `${BLANK} descent: repeatedly step downhill on the error to train a model`, 'ai'],
  ['NEURON', 'A nerve cell, and the unit loosely copied by artificial networks', 'mind'],
  ['INFLATION', 'A general rise in prices, so each unit of money buys less', 'econ'],
  ['DIVIDEND', 'A share of profits paid out by a company to its shareholders', 'finance'],
  ['COMPOUND', `${BLANK} interest: interest earned on earlier interest as well as the original sum`, 'money'],
  ['PHOTON', 'A single particle of light', 'physics'],
  ['GRAVITY', 'The force that keeps the Moon in orbit around the Earth', 'physics'],
  ['GENOME', 'The complete set of DNA instructions in an organism', 'biotech'],
  ['ENZYME', 'A protein that speeds up a chemical reaction in the body without being used up', 'biotech'],
  ['VACCINE', 'Trains the immune system to recognise a germ before a real infection', 'health'],
  ['PLACEBO', 'A dummy treatment that can still make people feel better', 'health'],
  ['AXIOM', 'A statement taken as true without proof, the starting point of a theory', 'math'],
  ['PARADOX', 'A statement that seems to contradict itself yet may be true', 'philosophy'],
  ['BOOLEAN', 'Logic of true and false, named after George Boole', 'math'],
  ['TURING', `${BLANK} test: can a machine chat so well that a judge cannot tell it from a person?`, 'ai'],
  ['ORBIT', 'The curved path of a satellite around a planet', 'space'],
  ['TRANSISTOR', 'Tiny electronic switch; billions sit on a modern chip', 'hardware'],
  ['ACTUATOR', 'The part of a robot that makes it move, such as a motor', 'robotics'],
  ['ENCRYPTION', 'Scrambling data so only someone with the key can read it', 'security'],
  ['STARTUP', 'A young company searching for a business model that can grow fast', 'startups'],
  ['TYPOGRAPHY', 'The art of arranging type so text is readable and appealing', 'design'],
  ['SOLAR', `${BLANK} panel: turns sunlight directly into electricity`, 'energy'],
  ['EMPIRE', 'A group of lands or peoples ruled by a single power', 'history'],
].map(([answer, clue, field]) => ({ answer, clue, field, src: 'Classic' }));

// Gather terms for a week. `content` is { sparks, tracks, papers, cases, wiki, feed }, all as loaded by content.js.
// Returns { met, fill, window: [from, to], fields } where met are terms from what you finished in the window.
export function collectTerms(content, state, weekId) {
  const mon = weekMonday(weekId), from = plus(mon, -7), to = plus(mon, -1);
  const inWin = d => typeof d === 'string' && d.slice(0, 10) >= from && d.slice(0, 10) <= to;
  const r = rng(hashStr('crossword-terms:' + weekId));
  const { sparks = [], tracks = [], oldDays = [], papers = [], cases = [], wiki = [], feed = { items: [] } } = content || {};

  // Index content by bit id.
  const sparkById = new Map(sparks.map(s => [s.id, s]));
  const wikiById = new Map(wiki.map(w => [w.t, w]));
  const artById = new Map((feed?.items || []).map(a => [a.id, a]));
  const cardById = new Map(), cardsByOwner = new Map();
  const addCards = (owner, cards, field, src) => { const list = C.cardsOf(owner, cards || []).map(c => ({ c, field, src })); cardsByOwner.set(owner, list); list.forEach(x => cardById.set(x.c.id, x)); };
  for (const t of tracks) for (const d of C.trackDays(t)) addCards(d.key, d.cards, t.field, t.title);
  for (const d of oldDays) addCards(d.key, d.cards, d.field, d.trackTitle);
  for (const p of papers) addCards('paper:' + p.id, p.cards, p.field, p.title);
  for (const x of cases) addCards('inv:' + x.id, x.cards, x.field, x.title);

  const met = [], fields = {};
  const push = (list, terms) => terms.forEach(x => { list.push(x); if (x.field) fields[x.field] = (fields[x.field] || 0) + 1; });
  for (const [id, b] of Object.entries(state.bitState || {})) {
    if (!inWin(b?.done)) continue;
    const [kind, ...rest] = id.split(':'), key = rest.join(':');
    if (kind === 'sp' && sparkById.has(key)) push(met, sparkTerms(sparkById.get(key)));
    else if (kind === 'wk' && wikiById.has(key)) push(met, wikiTerms(wikiById.get(key)));
    else if (kind === 'ar' && artById.get(key)?.kind === 'Word of the day') push(met, wordOfDayTerms(artById.get(key)));
    else if (kind === 'cd' && cardById.has(key)) { const x = cardById.get(key); push(met, cardTerms(x.c, x.field, x.src)); }
  }
  // Whole lessons, papers and cases finished that week: their flashcards count too.
  for (const [key, d] of Object.entries(state.done || {})) {
    if (!inWin(d)) continue;
    const owner = key.startsWith('day:') ? key : key.startsWith('paper:') || key.startsWith('inv:') ? key : null;
    (cardsByOwner.get(owner) || []).forEach(x => push(met, cardTerms(x.c, x.field, x.src)));
  }
  // Glossary words you saved: dated ones from the window count as met; undated ones are a first fill.
  const glossMet = [], glossFill = [];
  for (const e of glossaryEntries(state.glossary)) {
    const word = String(e.word || e.term || '').trim(), def = e.def || e.definition || e.meaning || e.sentence;
    const x = mk(word, def, e.field, 'Your glossary'); if (!x) continue;
    (inWin(entryDate(e)) ? glossMet : glossFill).push(x);
  }
  push(met, glossMet);

  // Fill: the same kinds of terms from all content, fields you used that week first, then everything else.
  const all = [...sparks.flatMap(sparkTerms), ...wiki.flatMap(wikiTerms), ...[...cardById.values()].flatMap(x => cardTerms(x.c, x.field, x.src))];
  const used = Object.keys(fields);
  const near = sshuffle(all.filter(x => used.includes(x.field)), r), far = sshuffle(all.filter(x => !used.includes(x.field)), r);
  return { met: sshuffle(dedupe(met), r), fill: dedupe([...sshuffle(glossFill, r), ...near, ...far, ...sshuffle(FALLBACK, r)]), window: [from, to], fields: used };
}
function dedupe(list) { const seen = new Set(); return list.filter(x => x && !seen.has(x.answer) && seen.add(x.answer)); }

// ---------- Grid generation (pure, no DOM) ----------
// words: [{ answer, clue, tier? }] in priority order. Places 10–15 crossing words, longest first, and crops the grid.
export function buildGrid(words, seed, opts = {}) {
  const { maxW = 11, maxH = 15, min = 10, max = 15, fillTo = 12, attempts = 40 } = opts;
  const pool = dedupe(words.filter(w => w && /^[A-Z]{3,12}$/.test(w.answer)).map((w, i) => ({ ...w, tier: w.tier ?? 0, _i: i })));
  let best = null;
  for (let a = 0; a < attempts; a++) {
    const r = rng((seed >>> 0) + a * 7919);
    // Longest first within each tier, with a little jitter so attempts differ.
    const order = [...pool].sort((x, y) => x.tier - y.tier || (y.answer.length + r() * 2.5) - (x.answer.length + r() * 2.5));
    const res = layout(order, r, { maxW, maxH, max, fillTo });
    const score = res.words.length * 1000 + res.crossings * 12 - res.w * res.h - res.w * 4;
    if (!best || score > best.score) best = { ...res, score };
    if (best.words.length >= max && a >= 8) break;
  }
  // Too few fitted in a phone-width box: allow a slightly wider grid (the grid box scrolls sideways if it must).
  if ((!best || best.words.length < min) && !opts.relaxed && pool.length >= min) {
    const wider = buildGrid(words, seed, { ...opts, maxW: maxW + 2, relaxed: true });
    if (wider && (!best || wider.words.length > best.words.length)) return wider;
  }
  if (!best || best.words.length < 3) return null;
  return finalize(best.words);
}
function layout(order, r, { maxW, maxH, max, fillTo }) {
  const cells = new Map(), K = (row, col) => row * 1000 + col; // offset coords, plenty of room
  const placed = []; let crossings = 0, b = null;
  const get = (row, col) => cells.get(K(row, col));
  const put = (w, row, col, dir) => {
    const [dr, dc] = dir === 'a' ? [0, 1] : [1, 0];
    for (let i = 0; i < w.answer.length; i++) {
      const rr = row + dr * i, cc = col + dc * i, k = K(rr, cc), c = cells.get(k) || { ch: w.answer[i] };
      c[dir] = true; cells.set(k, c);
    }
    const L = w.answer.length, nb = { r0: row, c0: col, r1: row + dr * (L - 1), c1: col + dc * (L - 1) };
    b = b ? { r0: Math.min(b.r0, nb.r0), c0: Math.min(b.c0, nb.c0), r1: Math.max(b.r1, nb.r1), c1: Math.max(b.c1, nb.c1) } : nb;
    placed.push({ ...w, r: row, c: col, dir });
  };
  const check = (word, row, col, dir) => {
    const [dr, dc] = dir === 'a' ? [0, 1] : [1, 0], L = word.length;
    const r1 = row + dr * (L - 1), c1 = col + dc * (L - 1);
    if (Math.max(b.c1, c1) - Math.min(b.c0, col) + 1 > maxW || Math.max(b.r1, r1) - Math.min(b.r0, row) + 1 > maxH) return -1;
    if (get(row - dr, col - dc) || get(r1 + dr, c1 + dc)) return -1;
    let x = 0;
    for (let i = 0; i < L; i++) {
      const rr = row + dr * i, cc = col + dc * i, c = get(rr, cc);
      if (c) { if (c.ch !== word[i] || c[dir]) return -1; x++; }
      else if (get(rr + dc, cc + dr) || get(rr - dc, cc - dr)) return -1; // would touch a parallel neighbour
    }
    return x >= 1 && x < L ? x : -1;
  };
  const tryPlace = w => {
    if (!placed.length) {
      const L = w.answer.length;
      if (L <= maxW) put(w, 500, 500 - Math.floor(L / 2), 'a'); else if (L <= maxH) put(w, 500 - Math.floor(L / 2), 500, 'd'); else return false;
      return true;
    }
    if (placed.some(p => p.answer === w.answer || p.answer.includes(w.answer) || w.answer.includes(p.answer))) return false;
    let opts = [];
    for (const [k, c] of cells) {
      const row = Math.floor(k / 1000), col = k % 1000;
      if (c.a && c.d) continue;
      const dir = c.a ? 'd' : 'a';
      for (let i = 0; i < w.answer.length; i++) {
        if (w.answer[i] !== c.ch) continue;
        const sr = dir === 'd' ? row - i : row, sc = dir === 'a' ? col - i : col, x = check(w.answer, sr, sc, dir);
        if (x < 0) continue;
        const L = w.answer.length, er = dir === 'd' ? sr + L - 1 : sr, ec = dir === 'a' ? sc + L - 1 : sc;
        const area = (Math.max(b.r1, er) - Math.min(b.r0, sr) + 1) * (Math.max(b.c1, ec) - Math.min(b.c0, sc) + 1);
        // Balance across and down, favour more crossings and a compact box.
        const nA = placed.filter(p => p.dir === 'a').length, bal = dir === 'a' ? placed.length - 2 * nA : 2 * nA - placed.length;
        opts.push({ sr, sc, dir, x, s: x * 40 - area * .35 + bal * 6 + r() * 8 });
      }
    }
    if (!opts.length) return false;
    opts.sort((p, q) => q.s - p.s);
    const o = opts[0]; crossings += o.x; put(w, o.sr, o.sc, o.dir); return true;
  };
  let left = [...order];
  for (let pass = 0; pass < 3 && left.length; pass++) {
    const next = [];
    for (const w of left) {
      if (placed.length >= max) break;
      if (w.tier > 0 && placed.length >= fillTo) continue;
      if (!tryPlace(w)) next.push(w);
    }
    if (next.length === left.length) break;
    left = next;
  }
  return { words: placed, crossings, w: b ? b.c1 - b.c0 + 1 : 0, h: b ? b.r1 - b.r0 + 1 : 0 };
}
// Crop to the bounding box, number the starts in reading order, and build the solution grid.
function finalize(placed) {
  const r0 = Math.min(...placed.map(p => p.r)), c0 = Math.min(...placed.map(p => p.c));
  const words = placed.map(p => ({ answer: p.answer, clue: p.clue, field: p.field || null, src: p.src || '', r: p.r - r0, c: p.c - c0, dir: p.dir }));
  return gridFromWords(words);
}
// Rebuild a puzzle from compact word placements (also used to resume a saved puzzle exactly).
export function gridFromWords(words) {
  const w = Math.max(...words.map(x => x.c + (x.dir === 'a' ? x.answer.length : 1))), hgt = Math.max(...words.map(x => x.r + (x.dir === 'd' ? x.answer.length : 1)));
  const sol = Array(w * hgt).fill(null);
  for (const x of words) for (let i = 0; i < x.answer.length; i++) {
    const idx = (x.r + (x.dir === 'd' ? i : 0)) * w + x.c + (x.dir === 'a' ? i : 0);
    if (sol[idx] && sol[idx] !== x.answer[i]) throw new Error('Crossword clash at ' + idx);
    sol[idx] = x.answer[i];
  }
  const starts = [...new Set(words.map(x => x.r * w + x.c))].sort((a, b) => a - b), numAt = new Map(starts.map((s, i) => [s, i + 1]));
  const out = words.map(x => ({ ...x, num: numAt.get(x.r * w + x.c), cells: Array.from({ length: x.answer.length }, (_, i) => (x.r + (x.dir === 'd' ? i : 0)) * w + x.c + (x.dir === 'a' ? i : 0)) }))
    .sort((a, b) => a.dir.localeCompare(b.dir) || a.num - b.num);
  return { w, h: hgt, sol, words: out, nums: Object.fromEntries(numAt) };
}
// Check a puzzle has no illegal adjacency: every run of 2+ letters must be one of the placed words.
export function validateGrid(p) {
  const runs = [];
  for (const dir of ['a', 'd']) {
    const [outer, inner] = dir === 'a' ? [p.h, p.w] : [p.w, p.h];
    for (let o = 0; o < outer; o++) {
      let cur = '', start = -1;
      for (let i = 0; i <= inner; i++) {
        const idx = i < inner ? (dir === 'a' ? o * p.w + i : i * p.w + o) : -1, ch = idx >= 0 ? p.sol[idx] : null;
        if (ch) { if (!cur) start = idx; cur += ch; }
        else { if (cur.length > 1) runs.push(dir + ':' + start + ':' + cur); cur = ''; }
      }
    }
  }
  const want = new Set(p.words.map(x => x.dir + ':' + x.cells[0] + ':' + x.answer));
  const bad = runs.filter(x => !want.has(x));
  const missing = [...want].filter(x => !runs.includes(x));
  return { ok: !bad.length && !missing.length, bad, missing };
}

// Build the puzzle for a week from content + state (pure apart from the content passed in).
export function makePuzzle(content, state, weekId) {
  const t = collectTerms(content, state, weekId);
  // Capped so building stays quick on a phone; the fill is already ordered (your fields first, then the rest).
  const words = [...t.met.slice(0, 80).map(x => ({ ...x, tier: 0 })), ...t.fill.slice(0, 120).map(x => ({ ...x, tier: 1 }))];
  const p = buildGrid(words, hashStr('crossword:' + weekId));
  if (!p) return null;
  const metSet = new Set(t.met.map(x => x.answer));
  return { ...p, metCount: p.words.filter(x => metSet.has(x.answer)).length, window: t.window };
}

// ---------- Saved progress ----------
const CW = () => store.get().crosswords || {};
const compact = p => p.words.map(x => [x.answer, x.clue, x.r, x.c, x.dir, x.field || '', x.src || '']);
const expand = ws => gridFromWords(ws.map(([answer, clue, r, c, dir, field, src]) => ({ answer, clue, r, c, dir, field: field || null, src })));

export function crosswordStatus() {
  const week = isoWeek(), all = CW(), cur = all[week] || {};
  const times = Object.values(all).filter(x => x?.solved && !x.revealed && x.secs > 0).map(x => x.secs);
  return { week, solved: !!cur.solved, started: !!cur.cells, secs: cur.secs || 0, best: times.length ? Math.min(...times) : null };
}

async function loadContent() {
  const { oldDays: getOld } = await import('../oldtracks.js');
  const [sparks, tracks, papers, cases, wiki, feed, oldDays] = await Promise.all([
    C.sparks().catch(() => []), C.tracks().catch(() => []), C.papers().catch(() => []), C.investigations().catch(() => []), C.wiki().catch(() => []), C.feed().catch(() => ({ items: [] })), getOld().catch(() => [])]);
  return { sparks, tracks, oldDays, papers, cases, wiki, feed };
}

// ---------- View ----------
export async function crosswordView(root, arg) {
  const thisWeek = isoWeek();
  const week = arg && validWeek(arg) ? arg : thisWeek;
  root.append(h('a', { class: 'back', href: '#/play' }, icon('arrow-left'), 'Play'),
    h('h1', {}, 'Crossword of the week'), howToPlay('crossword'));
  if (arg && !validWeek(arg)) root.append(h('p', { class: 'muted' }, 'That week was not found, so here is this week’s.'));
  if (week > thisWeek) {
    root.append(h('div', { class: 'card' }, h('p', {}, 'That crossword has not been made yet. A new one arrives every Monday.'), h('a', { class: 'btn primary', href: '#/crossword' }, 'This week’s crossword')));
    return;
  }
  const saved = CW()[week];
  let p = null, window_ = [plus(weekMonday(week), -7), plus(weekMonday(week), -1)];
  if (saved?.words?.length) { try { p = expand(saved.words); p.metCount = saved.met ?? null; } catch { p = null; } }
  if (!p) { p = makePuzzle(await loadContent(), store.get(), week); if (p) window_ = p.window; }
  if (!p) { root.append(h('div', { class: 'card' }, h('p', {}, 'The crossword could not be built right now. Check your connection and try again.'))); return; }

  const met = p.metCount;
  root.append(h('p', { class: 'muted' }, `${weekLabel(week)}${week === thisWeek ? ' · a new one every Monday' : ''}. `,
    met ? `${met} of the ${p.words.length} answers come from what you met ${fmtDay(window_[0])} to ${fmtDay(window_[1])}; the rest from the same fields.` : `Built from the fields you study${week === thisWeek ? '. Finish some bits this week and next week’s grid is made from them.' : '.'}`));

  const stage = h('div', { class: 'arcade card cw-stage' });
  root.append(stage, archiveSection(week));
  return play(stage, p, week);
}

function play(stage, p, week) {
  const N = p.w * p.h, prev = CW()[week] || {};
  const cur = Array.from({ length: N }, (_, i) => p.sol[i] ? ((prev.cells || '')[i] || ' ').replace(/[^A-Z]/, ' ') : '#');
  const rv = Array.from({ length: N }, (_, i) => (prev.rmask || '')[i] === '1');
  const bad = new Set();
  let secs = prev.secs || 0, solved = !!prev.solved, revealed = prev.revealed || 0, started = !!prev.cells, dirty = false, warned = false;
  const across = p.words.filter(x => x.dir === 'a'), down = p.words.filter(x => x.dir === 'd');
  const wordAt = (i, dir) => p.words.find(x => x.dir === dir && x.cells.includes(i));
  let sel = { i: p.words[0].cells[0], dir: p.words[0].dir };

  // Save
  const save = () => {
    dirty = false;
    store.update(s => {
      s.crosswords ||= {};
      const o = s.crosswords[week] ||= {};
      Object.assign(o, { cells: cur.map(c => c === '#' ? ' ' : c).join(''), rmask: rv.map(v => v ? '1' : '0').join(''), secs, solved, revealed, words: o.words || compact(p), met: p.metCount ?? o.met ?? null });
      if (solved && !o.date) o.date = localToday();
    });
  };

  // HUD
  const timeEl = h('span', { class: 'hud-num' }, fmtTime(secs));
  const filledEl = h('span', { class: 'hud-num' });
  const hud = h('div', { class: 'hud' }, h('div', {}, h('div', { class: 'muted tiny' }, 'Filled'), filledEl), h('h2', {}, 'W' + week.slice(6)), h('div', { class: 'right' }, h('div', { class: 'muted tiny' }, 'Time'), timeEl));

  // Clue bar
  const clueBar = h('div', { class: 'cw-cluebar', 'aria-live': 'polite' });

  // Grid
  const input = h('input', { class: 'cw-input', type: 'text', 'aria-label': 'Type a letter', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'characters', spellcheck: 'false', inputmode: 'text', enterkeyhint: 'next', value: '' });
  const grid = h('div', { class: 'cw-grid', role: 'grid', 'aria-label': 'Crossword grid', style: { '--cw-w': p.w } });
  const cellEls = cur.map((c, i) => {
    if (c === '#') return h('div', { class: 'cw-cell cw-block', 'aria-hidden': 'true' });
    const n = p.nums[i];
    return h('div', { class: 'cw-cell', role: 'gridcell', 'data-i': i }, n ? h('span', { class: 'cw-num' }, String(n)) : null, h('span', { class: 'cw-ch' }));
  });
  grid.append(...cellEls);
  const wrap = h('div', { class: 'cw-wrap' }, input, grid);

  // Controls
  const btn = (ic, label, fn, cls = '') => h('button', { class: 'btn small ' + cls, type: 'button', onclick: fn }, icon(ic), label);
  const controls = h('div', { class: 'row center cw-controls' },
    btn('checks', 'Check', () => { if (solved) return; bad.clear(); cur.forEach((c, i) => { if (p.sol[i] && c !== ' ' && c !== p.sol[i]) bad.add(i); }); sfx.tap(); toast(bad.size ? `${bad.size} letter${bad.size > 1 ? 's are' : ' is'} wrong` : 'Everything so far is right'); draw(); }),
    btn('letter-case', 'Reveal letter', () => reveal([sel.i])),
    btn('text-recognition', 'Reveal word', () => reveal(wordAt(sel.i, sel.dir)?.cells || [])),
    btn('eye', 'Reveal all', () => { if (!solved && confirm('Reveal the whole crossword? It will count as revealed.')) reveal(p.sol.map((c, i) => c ? i : -1).filter(i => i >= 0)); }));

  // Clue lists
  const clueEls = new Map();
  const clueList = (title, list) => h('section', { class: 'cw-clues' }, h('h3', {}, title), h('ol', {}, list.map(x => {
    const li = h('li', { class: 'cw-clue', tabindex: '0', role: 'button', onclick: () => jump(x), onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); jump(x); } } },
      h('b', {}, String(x.num)), h('span', { class: 'cw-clue-t' }, x.clue, h('span', { class: 'muted' }, ` (${x.answer.length})`), h('span', { class: 'cw-ans mono' })));
    clueEls.set(x, li); return li;
  })));
  const lists = h('div', { class: 'cw-lists' }, clueList('Across', across), clueList('Down', down));
  const banner = h('div', { class: 'cw-banner', hidden: true });

  stage.replaceChildren(hud, banner, h('div', { class: 'cw-layout' }, h('div', { class: 'cw-main' }, clueBar, wrap, controls), lists));

  // Selection and typing
  const focusInput = () => { try { input.focus({ preventScroll: true }); } catch { input.focus(); } };
  const setSel = (i, dir) => {
    if (!p.sol[i]) return;
    if (!wordAt(i, dir)) dir = dir === 'a' ? 'd' : 'a';
    sel = { i, dir }; draw();
  };
  const jump = x => { const i = x.cells.find(c => cur[c] === ' ') ?? x.cells[0]; setSel(i, x.dir); focusInput(); clueBar.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); };
  grid.addEventListener('click', e => {
    const el = e.target.closest('.cw-cell[data-i]'); if (!el) return;
    const i = +el.dataset.i;
    if (i === sel.i && wordAt(i, sel.dir === 'a' ? 'd' : 'a')) setSel(i, sel.dir === 'a' ? 'd' : 'a'); else setSel(i, sel.dir);
    focusInput();
  });
  const ordered = [...across, ...down];
  const advance = () => {
    const w = wordAt(sel.i, sel.dir), k = w.cells.indexOf(sel.i);
    const nextEmpty = w.cells.slice(k + 1).find(c => cur[c] === ' ');
    if (nextEmpty != null) { sel.i = nextEmpty; return; }
    if (w.cells.some(c => cur[c] === ' ')) { sel.i = w.cells.find(c => cur[c] === ' '); return; }
    // Word full: go to the next word with a gap.
    const start = ordered.indexOf(w);
    for (let s = 1; s <= ordered.length; s++) { const n = ordered[(start + s) % ordered.length], gap = n.cells.find(c => cur[c] === ' '); if (gap != null) { sel = { i: gap, dir: n.dir }; return; } }
  };
  const type = ch => {
    if (solved) return;
    if (!started) started = true;
    if (!rv[sel.i]) { cur[sel.i] = ch; bad.delete(sel.i); }
    sfx.tap(); advance(); dirty = true; draw(); afterChange();
  };
  const back = () => {
    if (solved) return;
    const w = wordAt(sel.i, sel.dir), k = w.cells.indexOf(sel.i);
    if (cur[sel.i] !== ' ' && !rv[sel.i]) cur[sel.i] = ' ';
    else if (k > 0) { sel.i = w.cells[k - 1]; if (!rv[sel.i]) cur[sel.i] = ' '; }
    bad.delete(sel.i); dirty = true; draw();
  };
  const move = (dr, dc) => {
    let r = Math.floor(sel.i / p.w) + dr, c = sel.i % p.w + dc;
    while (r >= 0 && c >= 0 && r < p.h && c < p.w) { const i = r * p.w + c; if (p.sol[i]) { setSel(i, dr ? 'd' : 'a'); return; } r += dr; c += dc; }
  };
  const nextWord = d => { const w = wordAt(sel.i, sel.dir), k = ordered.indexOf(w), n = ordered[(k + d + ordered.length) % ordered.length]; jump(n); };
  const SENT = '​'; // a placeholder char so phone keyboards report Backspace as an input event
  const resetInput = () => { input.value = SENT; try { input.setSelectionRange(1, 1); } catch { } };
  input.addEventListener('focus', resetInput);
  input.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^[a-z]$/i.test(e.key)) { e.preventDefault(); type(e.key.toUpperCase()); }
    else if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); back(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); move(0, -1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); move(0, 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1, 0); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); move(1, 0); }
    else if (e.key === 'Tab') { e.preventDefault(); nextWord(e.shiftKey ? -1 : 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(sel.i, sel.dir === 'a' ? 'd' : 'a'); }
  });
  input.addEventListener('input', e => {
    const v = input.value.replace(SENT, '');
    if (e.inputType === 'deleteContentBackward' || (!v && input.value.length === 0)) back();
    else { const letters = v.toUpperCase().replace(/[^A-Z]/g, ''); for (const ch of letters) type(ch); }
    resetInput();
  });

  const reveal = idxs => {
    if (solved || !idxs.length) return;
    let n = 0;
    idxs.forEach(i => { if (p.sol[i] && cur[i] !== p.sol[i]) { cur[i] = p.sol[i]; rv[i] = true; n++; } bad.delete(i); });
    if (!n) { toast('Those letters are already right'); return; }
    revealed += n; started = true; sfx.tap(); dirty = true; draw(); afterChange();
  };

  const afterChange = () => {
    const full = cur.every((c, i) => !p.sol[i] || c !== ' ');
    if (!full) { warned = false; return; }
    if (cur.every((c, i) => !p.sol[i] || c === p.sol[i])) win();
    else if (!warned) { warned = true; sfx.wrong(); toast('The grid is full, but something is not right yet. Try Check.'); }
  };
  const win = () => {
    solved = true; bad.clear();
    store.update(s => { s.xp += revealed ? 5 : 25; });
    save();
    if (!revealed) { sfx.level(); buzz([20, 40, 20]); confetti(160); } else sfx.done();
    draw();
  };

  const draw = () => {
    const w = wordAt(sel.i, sel.dir), inWord = new Set(w?.cells || []);
    cellEls.forEach((el, i) => {
      if (cur[i] === '#') return;
      el.querySelector('.cw-ch').textContent = cur[i] === ' ' ? '' : cur[i];
      el.classList.toggle('cw-hl', !solved && inWord.has(i));
      el.classList.toggle('cw-cur', !solved && i === sel.i);
      el.classList.toggle('cw-bad', bad.has(i));
      el.classList.toggle('cw-rv', rv[i]);
      el.classList.toggle('cw-done', solved);
    });
    clueEls.forEach((li, x) => {
      li.classList.toggle('cw-active', x === w && !solved);
      li.classList.toggle('cw-full', x.cells.every(c => cur[c] !== ' '));
      li.querySelector('.cw-ans').textContent = solved ? ' ' + x.answer : '';
    });
    if (w && !solved) clueBar.replaceChildren(h('b', {}, `${w.num} ${w.dir === 'a' ? 'across' : 'down'}`), h('span', {}, w.clue, h('span', { class: 'muted' }, ` (${w.answer.length})`)),
      w.field && FIELDS[w.field] ? h('span', { class: 'cw-src muted tiny' }, icon(FIELDS[w.field].icon), ' ', FIELDS[w.field].name, w.src ? ' · ' + w.src : '') : '');
    else clueBar.replaceChildren(h('span', {}, solved ? 'Solved. Every answer is shown next to its clue.' : 'Tap a square to start.'));
    const filled = cur.filter((c, i) => p.sol[i] && c !== ' ').length, total = p.sol.filter(Boolean).length;
    filledEl.textContent = `${Math.round(100 * filled / total)}%`;
    timeEl.textContent = fmtTime(secs);
    if (solved) {
      const best = crosswordStatus().best;
      banner.hidden = false;
      banner.replaceChildren(icon(revealed ? 'flag' : 'trophy'), h('div', {},
        h('strong', {}, revealed ? `Finished in ${fmtTime(secs)} with ${revealed} letter${revealed > 1 ? 's' : ''} revealed` : `Solved in ${fmtTime(secs)}`),
        h('div', { class: 'muted small' }, best ? `Your fastest clean solve: ${fmtTime(best)}.` : 'Solve one without reveals to set a best time.', ' A new crossword arrives on Monday.')));
      controls.querySelectorAll('button').forEach(b => { b.disabled = true; });
    }
  };
  draw();

  // Timer: counts while the page is open and visible, once you have started.
  const iv = setInterval(() => {
    if (solved || document.hidden || !started) return;
    secs++; timeEl.textContent = fmtTime(secs);
    if (secs % 15 === 0 || dirty) save();
  }, 1000);
  return () => { clearInterval(iv); if (started && !solved) save(); };
}

// ---------- Archive ----------
function archiveSection(current) {
  const thisWeek = isoWeek(), all = CW();
  let shown = 8;
  const list = h('div', { class: 'cw-archive' });
  const draw = () => {
    const weeks = new Set(Object.keys(all).filter(validWeek));
    for (let k = 0; k < shown; k++) weeks.add(shiftWeek(thisWeek, -k));
    const sorted = [...weeks].filter(w => w <= thisWeek).sort().reverse();
    list.replaceChildren(...sorted.map(w => {
      const x = all[w], st = x?.solved ? (x.revealed ? `Finished · ${fmtTime(x.secs || 0)} · helped` : `Solved · ${fmtTime(x.secs || 0)}`) : x?.cells ? `In progress · ${fmtTime(x.secs || 0)}` : 'Not played';
      return h('a', { class: 'cw-week' + (w === current ? ' cw-here' : '') + (x?.solved ? ' cw-solved' : ''), href: w === thisWeek ? '#/crossword' : `#/crossword/${w}` },
        icon(x?.solved ? (x.revealed ? 'flag' : 'trophy') : x?.cells ? 'pencil' : 'grid-pattern'),
        h('span', { class: 'cw-week-t' }, h('b', {}, w === thisWeek ? 'This week' : weekLabel(w)), h('span', { class: 'muted tiny' }, `${fmtDay(weekMonday(w))} – ${fmtDay(plus(weekMonday(w), 6))}`)),
        h('span', { class: 'muted small' }, st));
    }));
  };
  draw();
  return h('section', { class: 'card stack cw-archive-card' }, h('h2', {}, icon('archive'), ' Past crosswords'),
    h('p', { class: 'muted small' }, 'Every week has its own grid, built from what you met the week before. Older ones are made when you open them.'),
    list, h('button', { class: 'btn small', type: 'button', onclick: () => { shown += 8; draw(); } }, icon('chevron-down'), 'Older weeks'));
}
