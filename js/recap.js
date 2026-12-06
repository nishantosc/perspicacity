// Recap cards: a calm look back at a day, a 3-day run or a week, built only from progress saved on this device.
// The data functions (buildRecap, pendingRecaps) take an optional state so they run without a DOM.
import { h, icon, toast, todayKey, addDays, daysBetween, FIELDS, fieldChip } from './util.js';
import { store } from './store.js';
import * as C from './content.js';

export const RECAP_KINDS = {
  daily: { days: 1, label: 'Daily recap', title: 'Your day', icon: 'sun' },
  three: { days: 3, label: '3-day run', title: 'Your 3-day run', icon: 'run' },
  weekly: { days: 7, label: 'Weekly recap', title: 'Your week', icon: 'calendar-week' },
};
const ALLOWED = { all: ['daily', 'three', 'weekly'], weekly3: ['three', 'weekly'], weekly: ['weekly'], off: [] };
const ANCHOR = '2024-01-01';   // 3-day blocks are counted from here, so they never shift
const HISTORY_CAP = 60, SEEN_CAP = 200;
const EVENING = 20, SUNDAY_EVENING = 18;

const BRAIN_NAMES = { bitgrid: 'Bit grid', gates: 'Gate keeper', nback: 'Dual n-back', hex: 'Hex sprint', estimate: 'Estimate it', bugs: 'Spot the bug' };
const ARCADE_NAMES = { blitzBest: 'Spark blitz', tfBest: 'True or false', yearBest: 'Guess the year', rcBest: 'Recall rush' };

const sum = (days, m) => days.reduce((a, d) => a + (+(m || {})[d] || 0), 0);
const rangeOf = (end, n) => Array.from({ length: n }, (_, i) => addDays(end, i - (n - 1)));

function streakAt(s, end, today) {
  const on = x => s.activity?.[x] || s.frozen?.[x];
  let d = end, n = 0;
  if (!on(d) && end === today) d = addDays(d, -1);   // today not counted yet: the streak runs from yesterday
  while (on(d) && n < 5000) { n++; d = addDays(d, -1); }
  return n;
}

// XP gained on day d = XP at the start of the next day (or current XP if d is the newest record) minus XP at the start of d.
function xpGained(s, days) {
  const xs = s.xpStart || {}, keys = Object.keys(xs).sort(), last = keys[keys.length - 1];
  let xp = 0, known = false;
  for (const d of days) {
    if (xs[d] == null) continue;
    const next = xs[addDays(d, 1)] ?? (d === last ? s.xp : null);
    if (next == null) continue;
    xp += Math.max(0, next - xs[d]); known = true;
  }
  return known ? xp : null;
}

const isQuoted = (s, id) => (s.journal || []).some(j => j && j.ref === id);

// kind: 'daily' | 'three' | 'weekly'; endDate: 'YYYY-MM-DD' (last day of the range, inclusive).
export function buildRecap(kind, endDate, state = store.get(), now = new Date()) {
  const s = state, K = RECAP_KINDS[kind] || RECAP_KINDS.daily;
  const end = endDate || todayKey(now), days = rangeOf(end, K.days), inRange = new Set(days);
  const bits = sum(days, s.bitsDone);
  const reviewed = sum(days, s.bitsReviewed), cards = sum(days, s.reviews);
  const actions = sum(days, s.activity);
  // Reels sessions (reels.sessions[day] = { cards, secs, combo }) count towards the same recap.
  const rs = days.map(d => s.reels?.sessions?.[d]).filter(Boolean);
  const reels = { cards: rs.reduce((a, x) => a + (+x.cards || 0), 0), mins: Math.round(rs.reduce((a, x) => a + (+x.secs || 0), 0) / 60) };
  const combo = Math.max(0, ...days.map(d => +(s.comboBest || {})[d] || 0), ...rs.map(x => +x.combo || 0));

  const fieldCounts = {};
  for (const d of days) for (const [f, n] of Object.entries((s.fieldDone || {})[d] || {})) fieldCounts[f] = (fieldCounts[f] || 0) + n;
  const fields = Object.entries(fieldCounts).sort((a, b) => b[1] - a[1]).map(([id, count]) => ({ id, name: FIELDS[id]?.name || id, count }));

  // Games: plays per day are recorded, best scores only as all-time bests, so bests are shown as "so far".
  const arcade = sum(days, s.arcade);
  const puzzles = days.map(d => s.brain?.daily?.[d]).filter(Boolean);
  const puzzlesSolved = puzzles.filter(p => Array.isArray(p.marks) && p.marks.length && p.marks.every(Boolean)).length;
  const bests = [
    ...Object.entries(s.brain?.best || {}).map(([id, v]) => ({ name: BRAIN_NAMES[id] || id, score: v })),
    ...Object.entries(s.stats || {}).filter(([k]) => ARCADE_NAMES[k]).map(([k, v]) => ({ name: ARCADE_NAMES[k], score: v })),
  ].filter(b => +b.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);

  // Strongest new idea: newest finished bit in range that was saved or written about; else the newest finished bit.
  const finished = (s.lastDone || []).filter(([, d]) => inRange.has(d));
  const marked = finished.find(([id]) => (s.savedBits || {})[id] || isQuoted(s, id));
  const pick = marked || finished[0];
  const idea = pick ? { id: pick[0], date: pick[1], saved: !!(s.savedBits || {})[pick[0]], quoted: isQuoted(s, pick[0]), title: null } : null;

  const perDay = days.map(d => ({ date: d, bits: +(s.bitsDone || {})[d] || 0, actions: +(s.activity || {})[d] || 0 }));
  const empty = !actions && !bits && !arcade && !cards && !reviewed && !puzzles.length && !reels.cards;

  return {
    id: `${kind}:${end}`, kind, label: K.label, title: K.title,
    start: days[0], end, days,
    bits, combo, reels, reviews: reviewed + cards, reviewsBits: reviewed, reviewsCards: cards, actions,
    topField: fields[0] || null, fields,
    streak: streakAt(s, end, todayKey(now)),
    xp: xpGained(s, days),
    games: { played: arcade, puzzles: puzzles.length, puzzlesSolved, bests },
    idea,
    trend: kind === 'daily' ? null : perDay,
    heat: kind === 'weekly' ? perDay : null,
    fieldOfWeek: kind === 'weekly' ? fields[0] || null : null,
    activeDays: perDay.filter(p => p.actions || p.bits).length,
    empty, made: todayKey(now),
  };
}

// ---------- Cadence ----------
const rec = s => s.recaps || {};
const prefOf = s => (s.settings?.recaps in ALLOWED ? s.settings.recaps : 'all');
function coveredBy(id) {
  const [kind, end] = id.split(':');
  const n = RECAP_KINDS[kind]?.days;
  return n ? { start: addDays(end, -(n - 1)), end } : null;
}

// Recaps due now, biggest first (weekly, 3-day, daily). Show the first; the rest follow after it is dismissed.
export function pendingRecaps(now = new Date(), state = store.get()) {
  const s = state, today = todayKey(now), hour = now.getHours();
  const allowed = ALLOWED[prefOf(s)];
  if (!allowed.length) return [];
  const seen = rec(s).seen || {};
  const open = id => { const x = seen[id]; return !x || (!x.done && x.shown === today); };
  const out = [];

  if (allowed.includes('weekly')) {
    const dow = new Date(today + 'T00:00:00').getDay();      // 0 = Sunday
    const sun = addDays(today, -dow);
    if ((dow === 0 && hour >= SUNDAY_EVENING) || (dow > 0 && dow <= 2)) out.push(['weekly', sun]);
  }
  if (allowed.includes('three')) {
    const r = ((daysBetween(ANCHOR, today) - 2) % 3 + 3) % 3;  // days since the last block ended
    if (r > 0 || hour >= EVENING) out.push(['three', addDays(today, -r)]);
  }
  if (allowed.includes('daily')) out.push(['daily', hour >= EVENING ? today : addDays(today, -1)]);

  const recaps = out.map(([k, e]) => buildRecap(k, e, s, now)).filter(r => !r.empty && open(r.id));
  // A range already inside a bigger recap (pending or seen) does not get its own card.
  const spansOf = kinds => [...recaps.filter(r => kinds.includes(r.kind)).map(r => ({ start: r.start, end: r.end })),
    ...Object.keys(seen).filter(id => kinds.includes(id.split(':')[0])).map(coveredBy).filter(Boolean)];
  const big = { daily: spansOf(['three', 'weekly']), three: spansOf(['weekly']), weekly: [] };
  return recaps.filter(r => !big[r.kind].some(sp => r.start >= sp.start && r.end <= sp.end));
}

// Called when a card is shown: it counts as shown today, and joins the history.
export function noteShown(recap) {
  if (rec(store.get()).seen?.[recap.id]) return;
  store.update(s => {
    const r = (s.recaps ||= {}); r.seen ||= {}; r.history ||= [];
    r.seen[recap.id] = { shown: todayKey() };
    const keys = Object.keys(r.seen);
    if (keys.length > SEEN_CAP) keys.sort((a, b) => a.split(':')[1].localeCompare(b.split(':')[1])).slice(0, keys.length - SEEN_CAP).forEach(k => delete r.seen[k]);
    r.history = [JSON.parse(JSON.stringify(recap)), ...r.history.filter(x => x.id !== recap.id)].slice(0, HISTORY_CAP);
  });
}
export function dismissRecap(recap) {
  store.update(s => { const r = (s.recaps ||= {}); r.seen ||= {}; r.seen[recap.id] = { ...(r.seen[recap.id] || { shown: todayKey() }), done: true }; });
}
function rememberTitle(recap) {
  const t = recap.idea?.title;
  if (!t) return;
  const hit = rec(store.get()).history?.find(x => x.id === recap.id);
  if (hit && hit.idea && hit.idea.title !== t) store.update(s => { const x = s.recaps.history.find(y => y.id === recap.id); if (x?.idea) x.idea.title = t; });
}

// ---------- Titles ----------
const plain = t => String(t || '').replace(/[*`_]/g, '').replace(/\s+/g, ' ').trim();
export const shortTitle = (t, n = 90) => { t = plain(t); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; };
const GENERIC = { sp: 'A spark', st: 'A story', wk: 'A Wikipedia topic', pp: 'A paper', cs: 'A case', cd: 'A flashcard', vd: 'A video', tl: 'A moment in history', ty: 'A toy', ar: 'An article', gn: 'A fresh bit', od: 'On this day' };

// Resolve a bit id ('sp:…', 'st:…', 'wk:…', …) to a short readable title.
export async function bitTitle(id) {
  const i = String(id || '').indexOf(':'), pre = String(id).slice(0, i), rest = String(id).slice(i + 1);
  const fallback = GENERIC[pre] || 'Something new';
  try {
    let t = null;
    if (pre === 'sp') t = (await C.sparks()).find(x => x.id === rest)?.fact;
    else if (pre === 'st') t = (await C.stories()).find(x => x.id === rest)?.title;
    else if (pre === 'wk') t = rest;
    else if (pre === 'pp') t = (await C.paper(rest))?.title;
    else if (pre === 'cs') t = (await C.anyInvestigation(rest))?.title;
    else if (pre === 'ty') t = (await C.playground()).find(x => x.id === rest)?.title;
    else if (pre === 'tl') { const [year, k] = rest.split(':'); const e = (await C.timeline())[+k]; t = e && String(e.year) === year ? e.title || e.text : null; }
    else if (pre === 'ar') t = (await C.feed()).items?.find(x => x.id === rest)?.title;
    else if (pre === 'gn') { const g = (await C.generated()).find(x => x.id === rest); t = g && (g.n?.title || g.s?.fact || g.x?.title || g.c?.title); }
    else if (pre === 'cd') t = await cardFront(rest);
    else if (pre === 'vd') t = await videoTitle(rest);
    return shortTitle(t) || fallback;
  } catch { return fallback; }
}
async function cardFront(cid) {
  const [owner, k] = cid.split('#'), n = +k;
  if (owner.startsWith('paper:')) return (await C.paper(owner.slice(6)))?.cards?.[n]?.front;
  if (owner.startsWith('day:')) {
    const t = await C.track(owner.split(':')[1]);
    return t && C.trackDays(t).find(d => d.key === owner)?.cards?.[n]?.front;
  }
  return null;
}
async function videoTitle(yt) {
  const sh = (await C.shorts()).find(v => v.yt === yt);
  if (sh) return sh.title;
  for (const t of await C.tracks()) for (const d of C.trackDays(t)) { const it = (d.items || []).find(x => x.yt === yt); if (it) return it.title; }
  const st = (await C.stories()).find(x => x.watch?.yt === yt);
  if (st) return st.watch.title || st.title;
  return (await C.feed()).items?.find(x => x.id === yt)?.title;
}
export async function resolveRecap(recap) {
  if (recap.idea && !recap.idea.title) recap.idea.title = await bitTitle(recap.idea.id);
  return recap;
}

// ---------- Formatting ----------
const dt = k => new Date(k + 'T00:00:00');
export function fmtRange(r) {
  if (r.start === r.end) return dt(r.end).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const a = dt(r.start), b = dt(r.end), same = a.getMonth() === b.getMonth();
  return `${a.toLocaleDateString(undefined, same ? { day: 'numeric' } : { day: 'numeric', month: 'short' })} – ${b.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
function statList(r) {
  const out = [
    { icon: 'stack-2', value: r.bits, label: r.bits === 1 ? 'bit finished' : 'bits finished' },
    { icon: 'repeat', value: r.reviews, label: r.reviews === 1 ? 'review' : 'reviews' },
    { icon: 'flame', value: r.streak, label: 'day streak' },
  ];
  if (r.reels?.cards) out.push({ icon: 'player-play', value: r.reels.cards, label: `Reels card${r.reels.cards === 1 ? '' : 's'}` + (r.reels.mins ? ` · ${r.reels.mins} min` : '') });
  if (r.combo > 1) out.push({ icon: 'bolt', value: '×' + r.combo, label: 'best combo' });
  if (r.xp != null) out.push({ icon: 'star', value: '+' + r.xp, label: 'XP' });
  if (r.games.played || r.games.puzzles) out.push({ icon: 'puzzle', value: r.games.played + r.games.puzzles, label: r.games.played + r.games.puzzles === 1 ? 'game played' : 'games played' });
  return out;
}
const dayLetter = k => dt(k).toLocaleDateString(undefined, { weekday: 'narrow' });
const dayShort = k => dt(k).toLocaleDateString(undefined, { weekday: 'short' });

// ---------- DOM ----------
const SVG = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs) => { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
function sparkline(trend) {
  const W = 240, H = 64, pad = 10, max = Math.max(1, ...trend.map(p => p.bits));
  const pts = trend.map((p, i) => [pad + i * (W - 2 * pad) / Math.max(1, trend.length - 1), H - pad - (H - 2 * pad) * p.bits / max]);
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'recap-spark', role: 'img', 'aria-label': 'Bits per day: ' + trend.map(p => `${dayShort(p.date)} ${p.bits}`).join(', ') });
  svg.append(svgEl('polyline', { points: pts.map(p => p.join(',')).join(' '), fill: 'none', stroke: 'currentColor', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  pts.forEach(([x, y]) => svg.append(svgEl('circle', { cx: x, cy: y, r: 4.5, fill: 'currentColor' })));
  return h('div', { class: 'recap-trend' }, svg,
    h('div', { class: 'recap-trend-labels' }, trend.map(p => h('span', {}, h('b', {}, p.bits), ' ', dayShort(p.date)))));
}
function heatStrip(heat) {
  const max = Math.max(1, ...heat.map(p => p.actions + p.bits));
  return h('div', { class: 'recap-heat', role: 'img', 'aria-label': 'Activity by day: ' + heat.map(p => `${dayShort(p.date)} ${p.bits} bits`).join(', ') },
    heat.map(p => {
      const v = p.actions + p.bits, pct = v ? Math.round(18 + 72 * v / max) : 0;
      return h('div', { class: 'recap-heat-day' },
        h('span', { class: 'recap-heat-cell' + (v ? '' : ' off'), style: v ? { background: `color-mix(in srgb, var(--accent) ${pct}%, var(--surface-2))` } : null, title: `${dayShort(p.date)}: ${plural(p.bits, 'bit')}` }),
        h('span', { class: 'tiny muted' }, dayLetter(p.date)));
    }));
}

// A dismissible card for the top of Today. opts: { onDismiss, history } (history: no Dismiss, nothing recorded).
export function recapCard(recap, { onDismiss, history = false } = {}) {
  const K = RECAP_KINDS[recap.kind] || RECAP_KINDS.daily;
  const card = h('section', { class: 'card recap-card', 'aria-label': `${K.title}, ${fmtRange(recap)}` });
  const ideaText = h('p', { class: 'recap-idea-text' }, recap.idea?.title || '…');
  const dismiss = () => { dismissRecap(recap); card.classList.add('recap-out'); setTimeout(() => { card.remove(); onDismiss?.(recap); }, 220); };

  card.append(h('div', { class: 'recap-head' },
    h('div', { class: 'recap-head-text' },
      h('span', { class: 'chip' }, icon(K.icon), K.label),
      h('h2', {}, K.title), h('p', { class: 'muted small' }, fmtRange(recap))),
    history ? null : h('button', { class: 'btn ghost small recap-x', 'aria-label': 'Dismiss recap', onclick: dismiss }, icon('x'))));

  card.append(h('div', { class: 'recap-stats' }, statList(recap).map(x =>
    h('div', { class: 'recap-stat' }, icon(x.icon), h('b', {}, x.value), h('span', { class: 'muted small' }, x.label)))));

  if (recap.trend && recap.kind === 'three') card.append(sparkline(recap.trend));
  if (recap.heat) card.append(heatStrip(recap.heat));

  const f = recap.fieldOfWeek || recap.topField;
  if (f) card.append(h('div', { class: 'recap-line' }, h('span', { class: 'muted small' }, recap.fieldOfWeek ? 'Field of the week' : 'Top field'), fieldChip(f.id), h('span', { class: 'muted small' }, plural(f.count, 'bit'))));

  if (recap.idea) card.append(h('div', { class: 'recap-idea' },
    h('span', { class: 'muted small' }, icon('bulb'), recap.idea.saved || recap.idea.quoted ? ' Strongest new idea' : ' Last thing you learned'),
    ideaText));

  const g = recap.games;
  if (g.played || g.puzzles) card.append(h('p', { class: 'muted small recap-games' }, icon('device-gamepad-2'), ' ',
    [g.played ? plural(g.played, 'game') : null, g.puzzles ? `${plural(g.puzzles, 'daily puzzle')}${g.puzzlesSolved ? ` (${g.puzzlesSolved} perfect)` : ''}` : null].filter(Boolean).join(' · '),
    g.bests.length ? '. Bests so far: ' + g.bests.map(b => `${b.name} ${b.score}`).join(', ') : ''));

  card.append(h('div', { class: 'row recap-actions' },
    h('button', { class: 'btn primary small', onclick: () => shareRecap(recap) }, icon('share'), 'Share'),
    history ? null : h('button', { class: 'btn small', onclick: dismiss }, icon('check'), 'Dismiss')));

  if (!history) noteShown(recap);
  if (recap.idea && !recap.idea.title) resolveRecap(recap).then(r => { ideaText.textContent = r.idea.title; if (!history) rememberTitle(r); });
  return card;
}

// Past recaps for the You page; each opens into its card.
export function recapHistory() {
  const list = rec(store.get()).history || [];
  const sec = h('section', { class: 'recap-history stack' }, h('h2', {}, icon('history'), ' Recaps'));
  if (!list.length) { sec.append(h('p', { class: 'muted small' }, 'Your daily, 3-day and weekly recaps will collect here.')); return sec; }
  for (const r of list) {
    const d = h('details', { class: 'card recap-past' },
      h('summary', {}, icon(RECAP_KINDS[r.kind]?.icon || 'calendar'),
        h('span', { class: 'grow' }, h('b', {}, RECAP_KINDS[r.kind]?.label || 'Recap'), ' · ', fmtRange(r)),
        h('span', { class: 'muted small' }, plural(r.bits, 'bit'))));
    d.addEventListener('toggle', () => { if (d.open && !d.querySelector('.recap-card')) d.append(recapCard({ ...r, idea: r.idea && { ...r.idea } }, { history: true })); });
    sec.append(d);
  }
  return sec;
}

// Settings row: how often recaps appear.
export function recapSettings() {
  const cur = prefOf(store.get());
  const sel = h('select', { 'aria-label': 'Recaps', onchange: e => store.update(s => { s.settings.recaps = e.target.value; }) },
    [['all', 'All (daily, 3-day, weekly)'], ['weekly3', 'Weekly and 3-day'], ['weekly', 'Weekly only'], ['off', 'Off']].map(([v, t]) => h('option', { value: v, selected: v === cur }, t)));
  return h('div', { class: 'set-row' }, h('div', {}, h('div', {}, 'Recaps'), h('div', { class: 'muted small' }, 'A short look back at the top of Today.')), sel);
}

// ---------- Share image ----------
function themeColours() {
  const cs = getComputedStyle(document.documentElement), v = (k, d) => cs.getPropertyValue(k).trim() || d;
  return { bg: v('--bg', '#f6f5f1'), surface: v('--surface', '#ffffff'), text: v('--text', '#1d1c1a'), muted: v('--muted', '#625f58'), accent: v('--accent', '#0f766e'), surface2: v('--surface-2', '#efede6'), font: getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif' };
}
function wrapLines(ctx, text, maxW, maxLines) {
  const words = String(text).split(/\s+/), lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; if (lines.length === maxLines) break; } else line = t;
  }
  if (lines.length < maxLines && line) lines.push(line);
  else if (lines.length === maxLines) { let l = lines[maxLines - 1]; while (ctx.measureText(l + '…').width > maxW && l) l = l.slice(0, -1); lines[maxLines - 1] = l.trimEnd() + '…'; }
  return lines;
}
function roundRect(ctx, x, y, w, hh, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + hh, r); ctx.arcTo(x + w, y + hh, x, y + hh, r); ctx.arcTo(x, y + hh, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

export async function recapCanvas(recap) {
  await resolveRecap(recap);
  const W = 1080, H = 1350, M = 72, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d'), T = themeColours(), F = (wt, px) => `${wt} ${px}px ${T.font}`;
  const name = plain(store.get().settings?.name || '').split(' ')[0];
  const K = RECAP_KINDS[recap.kind] || RECAP_KINDS.daily;

  ctx.fillStyle = T.bg; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = T.accent; ctx.fillRect(0, 0, W, 14);
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = T.accent; ctx.font = F(700, 40); ctx.fillText('Perspicacity', M, 120);
  ctx.fillStyle = T.muted; ctx.font = F(500, 32); ctx.fillText(fmtRange(recap), M, 172);
  ctx.fillStyle = T.text; ctx.font = F(700, 76);
  ctx.fillText(name ? `${name}’s ${K.title.replace(/^Your /, '')}` : K.title, M, 272, W - 2 * M);

  // Stat tiles, two per row.
  const stats = statList(recap).slice(0, 6), gap = 28, tw = (W - 2 * M - gap) / 2, th = 150;
  let y = 330;
  stats.forEach((s, i) => {
    const x = M + (i % 2) * (tw + gap), yy = y + Math.floor(i / 2) * (th + gap);
    ctx.fillStyle = T.surface; roundRect(ctx, x, yy, tw, th, 28); ctx.fill();
    ctx.fillStyle = T.text; ctx.font = F(700, 64); ctx.fillText(String(s.value), x + 36, yy + 84, tw - 72);
    ctx.fillStyle = T.muted; ctx.font = F(500, 30); ctx.fillText(s.label, x + 36, yy + 124, tw - 72);
  });
  y += Math.ceil(stats.length / 2) * (th + gap) + 20;

  // Trend: bars for each day (3-day sparkline or week heat).
  const series = recap.heat || recap.trend;
  if (series) {
    const max = Math.max(1, ...series.map(p => p.bits)), bw = (W - 2 * M) / series.length, bh = 120;
    series.forEach((p, i) => {
      const x = M + i * bw + 10, w = bw - 20, hh = p.bits ? Math.max(10, bh * p.bits / max) : 6;
      ctx.fillStyle = p.bits ? T.accent : T.surface2; roundRect(ctx, x, y + bh - hh, w, hh, 10); ctx.fill();
      ctx.fillStyle = T.muted; ctx.font = F(500, 26); ctx.textAlign = 'center'; ctx.fillText(dayShort(p.date), x + w / 2, y + bh + 38); ctx.textAlign = 'left';
    });
    y += bh + 80;
  }

  const f = recap.fieldOfWeek || recap.topField;
  if (f) {
    ctx.fillStyle = T.muted; ctx.font = F(500, 30); ctx.fillText(recap.fieldOfWeek ? 'Field of the week' : 'Top field', M, y);
    ctx.fillStyle = T.text; ctx.font = F(700, 44); ctx.fillText(`${f.name} · ${plural(f.count, 'bit')}`, M, y + 54, W - 2 * M);
    y += 110;
  }
  if (recap.idea?.title && y < H - 260) {
    ctx.fillStyle = T.muted; ctx.font = F(500, 30); ctx.fillText(recap.idea.saved || recap.idea.quoted ? 'Strongest new idea' : 'Last thing learned', M, y);
    ctx.fillStyle = T.text; ctx.font = F(600, 40);
    const lines = wrapLines(ctx, recap.idea.title, W - 2 * M, Math.max(1, Math.min(3, Math.floor((H - 160 - y) / 54))));
    lines.forEach((l, i) => ctx.fillText(l, M, y + 56 + i * 54));
  }
  ctx.fillStyle = T.muted; ctx.font = F(500, 28); ctx.fillText('Learning a little every day', M, H - 64);
  return c;
}

export async function shareRecap(recap) {
  try {
    const c = await recapCanvas({ ...recap, idea: recap.idea && { ...recap.idea } });
    const blob = await new Promise(res => c.toBlob(res, 'image/png'));
    if (!blob) throw new Error('no image');
    const fname = `perspicacity-${recap.kind}-${recap.end}.png`;
    const file = new File([blob], fname, { type: 'image/png' });
    const phone = matchMedia('(pointer: coarse)').matches;
    if (phone && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'Perspicacity recap' }); return; }
      catch (e) { if (e?.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: fname });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('Recap image saved');
  } catch { toast('Could not make the image'); }
}
