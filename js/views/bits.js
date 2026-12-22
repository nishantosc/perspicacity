// Bits: an endless, curated short-form feed that never loses anything.
// A bit stays in your feed (as "Still waiting") until you finish it. Finished bits leave the feed
// and come back later as spaced "Review" bits. Modes: For you, Watch, Read, Stories, Review, Saved.
import { h, icon, md, shuffle, fieldChip, FIELDS, todayKey, addDays, toast } from '../util.js';
import { store } from '../store.js';
import * as C from '../content.js';
import { sfx, buzz, confetti } from '../fx.js';
import { speakOnce } from '../listen.js';
import { toggleInline, chatPane } from '../ai.js';
import { cleanFeedText, clipSentences, hnNote, stripHtml, videoSkip, videoTitle, channelName } from '../clean.js';
import { readAloudButton, contentText } from '../readaloud.js';
import { playQueue } from '../queue.js';
import { openLightbox, collectFeedImages } from '../lightbox.js';

const reduceMotion = () => store.get().settings.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
// A small menu that is a popover on laptops and a bottom sheet on phones. Esc, a tap outside or picking an item closes it.
export function popSheet(anchor, content, label) {
  document.querySelector('.pop-wrap')?._close?.();
  const phone = innerWidth <= 640;
  const panel = h('div', { class: 'pop-sheet' + (phone ? ' bottom' : ''), role: 'dialog', 'aria-label': label }, phone ? h('div', { class: 'sheet-grab', 'aria-hidden': 'true' }) : null, content);
  const wrap = h('div', { class: 'pop-wrap' + (phone ? ' bottom' : ''), onclick: e => { if (e.target === wrap) close(); } }, panel);
  const back = document.activeElement;
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); } };
  function close() {
    if (!wrap.isConnected) return;
    wrap.remove(); removeEventListener('keydown', onKey, true); removeEventListener('resize', close);
    anchor?.setAttribute?.('aria-expanded', 'false'); back?.focus?.({ preventScroll: true });
  }
  wrap._close = close;
  document.body.append(wrap);
  anchor?.setAttribute?.('aria-expanded', 'true');
  if (!phone && anchor) {
    const r = anchor.getBoundingClientRect(), w = panel.offsetWidth, ht = panel.offsetHeight;
    let top = r.bottom + 6; if (top + ht > innerHeight - 8) top = Math.max(8, r.top - ht - 6);
    panel.style.left = Math.min(innerWidth - w - 8, Math.max(8, r.right - w)) + 'px'; panel.style.top = top + 'px';
  }
  if (phone) { // drag the sheet down to close it
    let y0 = null;
    panel.addEventListener('touchstart', e => { y0 = panel.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
    panel.addEventListener('touchmove', e => { if (y0 == null) return; const dy = Math.max(0, e.touches[0].clientY - y0); panel.style.transform = dy ? `translateY(${dy}px)` : ''; }, { passive: true });
    panel.addEventListener('touchend', e => { if (y0 == null) return; const dy = e.changedTouches[0].clientY - y0; y0 = null; if (dy > 80) close(); else panel.style.transform = ''; });
  }
  addEventListener('keydown', onKey, true); setTimeout(() => addEventListener('resize', close), 300);
  panel.querySelector('button, a, [tabindex]')?.focus({ preventScroll: true });
  return close;
}

// ---------- Mood: Quick, Deep or Play. Nothing by default; it lasts for this session only. ----------
const MOODS = [['quick', 'bolt', 'Quick', 'Short things: sparks, flashcards, words and short videos'], ['deep', 'book-2', 'Deep', 'Stories, papers, cases and long reads, one at a time'], ['play', 'puzzle', 'Play', 'Quizzes, labs and brain games']];
let mood = sessionStorage.getItem('pp.mood') || '';
const textOf = b => b.s ? `${b.s.fact} ${b.s.q} ${(b.s.options || []).join(' ')}` : b.c ? `${b.c.front} ${b.c.back}` : b.e ? `${b.e.title || ''} ${b.e.text || ''}` : b.a ? `${b.a.title || ''} ${cleanText(b.a)}` : b.n ? `${b.n.title || ''} ${b.n.body || ''}` : b.l ? `${b.l.title} ${b.l.hook} ${b.l.why}` : b.k ? kindText(b) : '';
const estSecs = b => b.type === 'video' ? (b.v?.mins || 4) * 60 : ['wiki', 'story', 'gstory', 'paper', 'case', 'long'].includes(b.type) ? 120 : Math.round(textOf(b).split(/\s+/).length / 3.3);
const MOOD_OK = {
  quick: b => ['spark', 'card', 'moment', 'otd', 'myth', 'why', 'quake'].includes(b.type) || (b.type === 'article' && b.a?.kind === 'Word of the day') || (b.type === 'video' && b.v?.mins > 0 && b.v.mins <= 5),
  deep: b => ['story', 'gstory', 'paper', 'case', 'wiki', 'long', 'chart'].includes(b.type) || (b.type === 'article' && (b.a?.kind === 'Featured article' || cleanText(b.a).length > 900)),
  play: b => ['spark', 'toy', 'pin', 'myth', 'place', 'chart', 'quake'].includes(b.type),
};
const byMood = b => !mood || MOOD_OK[mood]?.(b) !== false;
const PINS = [{ type: 'pin', id: 'pin:daily', field: 'math' }, { type: 'pin', id: 'pin:gym', field: 'math' }];
const musicMood = () => import('../music.js').then(m => m.setMusicMood?.(mood || null)).catch(() => { });
const goalChime = p => import('../music.js').then(m => m.goalChime?.(p)).catch(() => { });
// Coming back to Bits puts you where you were: same cards, same order, same scroll position.
let lastFeed = null;

const DAILY_XP_CAP = 80;
const REVIEW_GAPS = [3, 9, 27, 81, 240]; // days until a finished bit comes back for review

// ---------- State ----------
const st = () => (store.get().bitState ||= {});
const stateOf = id => st()[id] || null;
const isDue = s => s?.done && !s.noReview && s.due && s.due <= todayKey();
// "Don't review": a finished bit can be kept out of the review rotation for good (and brought back any time).
export function setNoReview(id, on) {
  store.update(s => { const b = (s.bitState ||= {})[id] ||= { seen: todayKey(), done: todayKey() }; if (on) b.noReview = true; else delete b.noReview; });
  sfx.tap(); buzz(6);
}
// Daily goal and combos: small, optional nudges that make a session feel like a run.
const goalOf = () => +(store.get().settings.bitsGoal || 10);
let combo = 0, lastDoneAt = 0;
function celebrate() {
  const now = Date.now();
  combo = now - lastDoneAt < 75000 ? combo + 1 : 1; lastDoneAt = now;
  { const d0 = todayKey(); if (combo > ((store.get().comboBest || {})[d0] || 0)) store.update(s => { (s.comboBest ||= {})[d0] = combo; }); }
  if (combo >= 3) {
    document.querySelector('.combo-pop')?.remove();
    const el = h('div', { class: 'combo-pop', role: 'status' }, icon('flame'), `Combo ×${combo}`);
    document.body.append(el); setTimeout(() => el.remove(), 1500);
  }
  const d = todayKey(), n = (store.get().bitsDone || {})[d] || 0;
  { const g = goalOf(); const hit = [25, 50, 75, 100].filter(p => (n - 1) * 100 < p * g && n * 100 >= p * g).pop(); if (hit && !(store.get().bitsGoalHit || {})[d]) setTimeout(() => goalChime(hit), 350); }
  if (n === goalOf() && !(store.get().bitsGoalHit || {})[d]) {
    store.update(s => { (s.bitsGoalHit ||= {})[d] = true; s.xp += 15; });
    setTimeout(() => { confetti(140); sfx.done(); toast(`Daily goal reached: ${n} bits. +15 XP`); }, 250);
  }
}
function noteSeen(id) {
  if (stateOf(id)?.seen) return;
  const d = todayKey();
  store.update(s => { (s.bitState ||= {})[id] = { ...(s.bitState[id] || {}), seen: d }; s.bitsDay ||= {}; s.bitsDay[d] = (s.bitsDay[d] || 0) + 1; });
}
export function completeBit(id, quiet, field) {
  const d = todayKey();
  const prev = stateOf(id);
  const reviewing = isDue(prev);
  store.update(s => {
    const b = { ...(s.bitState?.[id] || {}) };
    const box = reviewing ? Math.min((b.box || 0) + 1, REVIEW_GAPS.length - 1) : 0;
    Object.assign(b, { seen: b.seen || d, done: d, box, due: addDays(d, REVIEW_GAPS[box]) });
    (s.bitState ||= {})[id] = b;
    s.bitsDone ||= {}; s.bitsDone[d] = (s.bitsDone[d] || 0) + 1;
    if (reviewing) { s.bitsReviewed ||= {}; s.bitsReviewed[d] = (s.bitsReviewed[d] || 0) + 1; }
    if (field) { const fd = ((s.fieldDone ||= {})[d] ||= {}); fd[field] = (fd[field] || 0) + 1; }
    (s.lastDone ||= []).unshift([id, d]); if (s.lastDone.length > 40) s.lastDone.length = 40;
    if ((s.bitsDone[d] || 0) <= DAILY_XP_CAP) s.xp += reviewing ? 2 : 3;
    s.activity[d] = (s.activity[d] || 0) + 1;
  });
  if (!quiet) { sfx.right(); buzz(8); }
  celebrate();
}
function forgotBit(id) { store.update(s => { const b = s.bitState?.[id]; if (b) { b.box = 0; b.due = addDays(todayKey(), 1); } }); sfx.tap(); }

// ---------- Pool ----------
let poolP = null;
async function buildPool() {
  const json = path => fetch(path).then(r => r.ok ? r.json() : []).catch(() => []);
  const [sparks, tracks, papers, cases, toys, tl, feed, stories, shorts, wiki, sources, longs, kinds] = await Promise.all([
    C.sparks(), C.tracks(), C.papers(), C.investigations(), C.playground(), C.timeline(), C.feed(), C.stories(), C.shorts(), C.wiki(), json('data/rss.json'), json('data/longreads.json'), C.kinds ? C.kinds() : []]);
  const about = new Map((sources || []).map(x => [x.title, x.about]));
  const out = [];
  const vids = new Set();
  const addVideo = (v, field, tag) => { if (!v?.yt || vids.has(v.yt)) return; vids.add(v.yt); out.push({ type: 'video', id: 'vd:' + v.yt, field, v, tag }); };
  sparks.forEach(s => out.push({ type: 'spark', id: 'sp:' + s.id, field: s.field, s }));
  stories.forEach(x => { out.push({ type: 'story', id: 'st:' + x.id, field: x.field, x }); });
  shorts.forEach(v => addVideo(v, v.field, 'Hand-picked'));
  stories.forEach(x => x.watch && addVideo(x.watch, x.field, 'Story video'));
  for (const t of tracks) for (const d of C.trackDays(t)) {
    C.cardsOf(d.key, d.cards || []).forEach(c => out.push({ type: 'card', id: 'cd:' + c.id, field: t.field, c, src: `${t.title} · ${d.title}` }));
    // Track videos stay in their tracks; the feed gets videos from Watch instead.
  }
  // Flashcards from the old tracks that you saved, finished or have in review keep working.
  { const st = store.get(), keep = id => st.bitState?.[id] || st.savedBits?.[id]; const { oldDays } = await import('../oldtracks.js');
    for (const d of await oldDays()) C.cardsOf(d.key, d.cards || []).forEach(c => keep('cd:' + c.id) && out.push({ type: 'card', id: 'cd:' + c.id, field: d.field, c, src: `${d.trackTitle} · ${d.title}` })); }
  papers.forEach(p => { out.push({ type: 'paper', id: 'pp:' + p.id, field: p.field, p }); C.cardsOf('paper:' + p.id, p.cards).forEach(c => out.push({ type: 'card', id: 'cd:' + c.id, field: p.field, c, src: p.title })); });
  cases.forEach(x => out.push({ type: 'case', id: 'cs:' + x.id, field: x.field, x }));
  toys.forEach(t => out.push({ type: 'toy', id: 'ty:' + t.id, field: t.field, t }));
  tl.forEach((e, i) => out.push({ type: 'moment', id: 'tl:' + e.year + ':' + i, field: e.field, e }));
  wiki.forEach(w => out.push({ type: 'wiki', id: 'wk:' + w.t, field: w.field, w }));
  dedupeDaily(feed.items || []).forEach(f => f.type === 'article' ? out.push({ type: 'article', id: 'ar:' + f.id, field: f.field, a: tidyArticle(f, about) }) : freshVideo(f) && addVideo({ yt: f.id, title: videoTitle(f.title, f.source), by: channelName(f.source), about: f.about || '', mins: f.mins || 0 }, f.field, 'Fresh this week'));
  // Watch picks (js/views/watch.js): your channels and nightly finds, 20 minutes or less, ranked for you, never track videos.
  try {
    const Wm = await import('./watch.js'), tids = await Wm.trackIds(), st = store.get();
    // (Except ones you saved or have in review: those stay yours.)
    for (let k = out.length - 1; k >= 0; k--) if (out[k].type === 'video' && tids.has(out[k].v?.yt) && !st.bitState?.[out[k].id] && !st.savedBits?.[out[k].id]) out.splice(k, 1);
    (await Wm.rankedVideos()).slice(0, 60).forEach(v => addVideo({ yt: v.yt, title: v.honest || v.title, by: v.by, mins: v.mins, about: v.about || '', why: v.learn?.[0] || '' }, FIELDS[v.field] ? v.field : 'ideas', v.mine ? 'Your channel' : 'Picked for you'));
  } catch { }
  (longs || []).forEach(l => l?.id && l.url && out.push({ type: 'long', id: 'lr:' + l.id, field: FIELDS[l.field] ? l.field : 'ideas', l }));
  // Hand-made reveal cards: Myth or fact?, Why does...?, Where in the world?, Chart of the day (data/kinds/).
  (kinds || []).forEach(k => KIND_PREFIX[k.kind] && k.id && out.push({ type: k.kind, id: KIND_PREFIX[k.kind] + k.id, field: FIELDS[k.field] ? k.field : 'ideas', k }));
  const flagged = new Set(JSON.parse(localStorage.getItem('pp.flagged') || '[]'));
  ((typeof C.generated === 'function' ? await C.generated() : []) || []).forEach(g => { const id = 'gn:' + g.id; if (flagged.has(id)) return; if (g.type === 'gcase') { if (g.c) out.push({ type: 'case', id, field: g.field, x: { ...g.c, id: 'ai-' + g.id } }); return; } out.push({ type: g.type, id, field: g.field, s: g.s, n: g.n, x: g.x }); });
  return out;
}
const pool = () => (poolP ||= buildPool());
// The weekly feed can carry Shorts, promos, thank-you clips and hour-long podcasts; keep only explainers.
const freshVideo = f => !videoSkip({ title: videoTitle(f.title, f.source), source: f.source, mins: f.mins || 0 });
// Feed items arrive with HTML, entities, bare links and boilerplate. Clean them once, here, so every card,
// reader and Reel shows plain readable text (new fetches are already clean; this catches what is stored).
function tidyArticle(f, about) {
  const raw = f.text || '', title = stripHtml(f.title || '').replace(/\s+/g, ' ').trim();
  const wasCut = raw.length >= 1390; // stored text was cut at 1,400 characters, often mid-word: end on a whole sentence
  const text = (t => wasCut ? clipSentences(t, t.length - 1) : clipSentences(t, 1400))(cleanFeedText(raw, { title }));
  const summary = clipSentences(cleanFeedText(f.summary || '', { title }), 280);
  const note = f.note || hnNote(f.summary) || hnNote(raw);
  return { ...f, title, summary, text: text.length > summary.length + 60 ? text : '', note, cut: !!(f.cut || wasCut), about: f.about || about?.get(f.source) || '' };
}

// "On this day" from Wikipedia: fresh history every day.
// This day in tech history: one hand-checked entry for every day of the year (data/onthisday.json).
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
let techDayP = null;
export function techDay(d = new Date()) {
  const mm = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0');
  return (techDayP ||= fetch('data/onthisday.json').then(r => r.ok ? r.json() : null).catch(() => null)).then(j => {
    const e = j?.days?.[`${mm}-${dd}`];
    return e ? { type: 'moment', tday: true, id: `td:${mm}${dd}:${e.year}`, field: e.field || 'history', e: { ...e, when: `${d.getDate()} ${MONTHS[d.getMonth()]}` } } : null;
  });
}
async function onThisDay() {
  const t = await techDay();
  return [...(t ? [t] : []), ...await wikiOnThisDay()];
}
async function wikiOnThisDay() {
  const d = new Date(), mm = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0');
  const key = `pp.otd.${mm}${dd}`;
  try {
    const cached = sessionStorage.getItem(key);
    const data = cached ? JSON.parse(cached) : await (await fetch(`https://en.wikipedia.org/api/rest_v1/feed/onthisday/selected/${mm}/${dd}`)).json();
    if (!cached) sessionStorage.setItem(key, JSON.stringify(data));
    return (data.selected || []).slice(0, 8).map((e, i) => ({ type: 'otd', id: `od:${mm}${dd}:${e.year}:${i}`, field: 'ideas', e }));
  } catch { return []; }
}

// "Wikipedia today": human-written and fresh every day, a counterweight to the nightly AI bits.
// Today's featured article, picture of the day, the news, and what the world is reading right now.
const strip = html => (html || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
async function wikiToday() {
  const d = new Date(), y = d.getUTCFullYear(), mm = String(d.getUTCMonth() + 1).padStart(2, '0'), dd = String(d.getUTCDate()).padStart(2, '0');
  const key = `pp.wtd.${y}${mm}${dd}`, published = `${y}-${mm}-${dd}`;
  try {
    const cached = sessionStorage.getItem(key);
    if (cached) return JSON.parse(cached);
    const data = await (await fetch(`https://en.wikipedia.org/api/rest_v1/feed/featured/${y}/${mm}/${dd}`)).json();
    const out = [], id = s => `ar:wp:${published}:${s}`;
    const page = p => p?.content_urls?.mobile?.page || p?.content_urls?.desktop?.page;
    const art = (slug, field, a) => out.push({ type: 'article', id: id(slug), field, a: { source: 'Wikipedia', published, ...a } });
    if (data.tfa) art('tfa', 'ideas', { kind: 'Featured article', title: data.tfa.titles?.normalized || data.tfa.title, summary: data.tfa.extract, image: data.tfa.originalimage?.source || data.tfa.thumbnail?.source, url: page(data.tfa), note: 'Wikipedia’s featured article today: one of its best-written pages.' });
    if (data.image) art('pic', 'design', { kind: 'Picture of the day', title: strip(data.image.description?.text || data.image.title).slice(0, 160), image: data.image.thumbnail?.source || data.image.image?.source, url: data.image.file_page, summary: data.image.artist?.text ? 'By ' + strip(data.image.artist.text) : '' });
    (data.news || []).slice(0, 5).forEach((n, i) => { const l = n.links?.[0]; art('news' + i, 'history', { kind: 'In the news', title: strip(n.story), summary: l?.extract || '', image: l?.thumbnail?.source, url: page(l) }); });
    (data.mostread?.articles || []).filter(a => !/^(Main_Page|Special:|Wikipedia:|Portal:|File:|Help:)/.test(a.title) && a.extract).slice(0, 8).forEach((a, i) => art('read' + i, 'ideas', { kind: 'Trending on Wikipedia', title: a.titles?.normalized || a.title, summary: a.extract, image: a.thumbnail?.source, url: page(a), note: `${(a.views || 0).toLocaleString()} people read this yesterday${a.rank ? ` · #${a.rank} on Wikipedia` : ''}` }));
    try { sessionStorage.setItem(key, JSON.stringify(out)); } catch { }
    return out;
  } catch { return []; }
}

// ---------- Ordering ----------
const MODES = [['for', 'sparkles', 'For you'], ['curious', 'bulb', 'Curious'], ['read', 'book', 'Read'], ['fresh', 'flame', 'Fresh'], ['ai', 'wand', 'AI-made'], ['images', 'photo', 'Images'], ['words', 'abc', 'Words'], ['stories', 'slideshow', 'Stories'], ['long', 'book-2', 'Long reads'], ['review', 'repeat', 'Review'], ['saved', 'bookmark', 'Saved']];
const PRIMARY = ['for', 'curious', 'fresh', 'review', 'saved'], MORE = ['long', 'read', 'images', 'words', 'stories', 'ai'];
const M = Object.fromEntries(MODES.map(m => [m[0], m]));
const TYPES = { fresh: ['article'], watch: ['video'], read: ['spark', 'wiki', 'article', 'moment', 'otd', 'card', 'myth', 'why', 'place', 'chart', 'quake'], stories: ['story'] };
// Fresh is split into topic sections; the choice is remembered for the session.
const FRESH_GROUPS = [['all', 'All'], ['today', 'Today'], ['wiki', 'Wikipedia today'], ['tech', 'Tech & AI'], ['science', 'Science & space'], ['money', 'Money & world'], ['culture', 'Ideas & culture']];
let freshSub = sessionStorage.getItem('pp.freshSub') || 'all';
// Topic filter: narrow any tab to one or more fields. Remembered on this device.
let topics = (() => { try { return new Set(JSON.parse(localStorage.getItem('pp.topics') || '[]').filter(f => FIELDS[f])); } catch { return new Set(); } })();
const byTopic = b => !topics.size || topics.has(b.field);
const groupOf = b => {
  if (['Word of the day', 'Image of the day', 'Daily brief', 'Featured article', 'Picture of the day', 'In the news'].includes(b.a?.kind)) return 'today';
  if (['ai', 'systems', 'cloud', 'security'].includes(b.field)) return 'tech';
  if (['space', 'biotech', 'energy', 'math', 'health'].includes(b.field)) return 'science';
  if (['finance', 'money', 'econ'].includes(b.field)) return 'money';
  return 'culture';
};
const inGroup = b => freshSub === 'all' || (freshSub === 'wiki' ? b.a?.source === 'Wikipedia' : groupOf(b) === freshSub);
const AI_GROUPS = [['all', 'All'], ['quiz', 'Quizzes'], ['link', 'Connections'], ['word', 'Word origins'], ['myth', 'Myth vs fact'], ['num', 'Numbers'], ['story', 'Stories'], ['case', 'Investigations'], ['how', 'How it works'], ['think', 'Think'], ['news', 'From the news']];
let aiSub = sessionStorage.getItem('pp.aiSub') || 'all';
// Curious: the hand-made puzzle and story cards in one place, split by kind with sub-tabs (no new menu entries per kind).
export const CURIOUS_GROUPS = [['all', 'All'], ['myth', 'Myth or fact?'], ['why', 'Why does…?'], ['place', 'Where in the world?'], ['chart', 'Chart of the day'], ['quake', 'Planet right now'], ['object', 'Object stories']];
export const curiousOf = b => ['myth', 'why', 'place', 'chart', 'quake'].includes(b.type) ? b.type : b.type === 'story' && b.x?.kind === 'Object story' ? 'object' : null;
let curSub = sessionStorage.getItem('pp.curSub') || 'all';
export const subOf = m => m === 'fresh' ? freshSub : m === 'ai' ? aiSub : m === 'curious' ? curSub : 'all';
export const setSub = (m, k) => { if (m === 'fresh') { freshSub = k; sessionStorage.setItem('pp.freshSub', k); } else if (m === 'ai') { aiSub = k; sessionStorage.setItem('pp.aiSub', k); } else if (m === 'curious') { curSub = k; sessionStorage.setItem('pp.curSub', k); } };
const aiGroupOf = b => b.type === 'case' ? 'case' : b.type === 'gstory' ? (b.x?.kind === 'Investigation' ? 'case' : 'story') : b.type === 'spark' ? 'quiz' : ({ 'Word origin': 'word', 'Myth vs fact': 'myth', 'Mind-blowing number': 'num', 'Tiny story': 'story', 'How it works': 'how', 'Fresh': 'news', 'Connection': 'link' })[b.n?.kind] || 'think';
const kindOf = b => b.type;
// Only the newest Word of the day and the newest two Images of the day are kept, so the feed is not full of them.
// For you only shows feed items from trusted sources (or an item flagged as a major headline); everything else lives in Fresh.
const TRUSTED = new Set(['Merriam-Webster Word of the Day', 'NASA Image of the Day']);
const forYouOk = b => b.type !== 'article' || TRUSTED.has(b.a?.source) || b.a?.major === true;
function dedupeDaily(items) {
  const sorted = [...items].sort((a, b) => (b.published || '').localeCompare(a.published || '') || (TRUSTED.has(b.source) ? 1 : 0) - (TRUSTED.has(a.source) ? 1 : 0) || (b.audio ? 1 : 0) - (a.audio ? 1 : 0));
  const left = {};
  return sorted.filter(i => { if (!(i.kind in left)) return true; if (left[i.kind] <= 0) return false; left[i.kind]--; return true; });
}
function arrange(all, mode) {
  const saved = store.get().savedBits || {};
  if (mode === 'saved') return all.filter(b => saved[b.id]);
  if (mode === 'review') return shuffle(all.filter(b => isDue(stateOf(b.id))));
  const isGen = b => b.id.startsWith('gn:');
  const isImg = b => b.type === 'article' && (b.a?.kind === 'Image of the day' || b.a?.kind === 'Picture of the day');
  const isWord = b => b.type === 'article' && b.a?.kind === 'Word of the day';
  // AI-written bits and the daily images live only in their own tabs. For you keeps its original mix, plus Merriam-Webster's newest Word of the Day.
  const newestWord = all.filter(b => b.type === 'article' && b.a?.source === 'Merriam-Webster Word of the Day').sort((x, y) => (y.a.published || '').localeCompare(x.a.published || ''))[0]?.id;
  // Long reads live only in their own tab: hand-picked essays, in their own order, never mixed into For you.
  if (mode === 'curious') { const cs = all.filter(b => curiousOf(b) && (curSub === 'all' || curiousOf(b) === curSub)); const fresh = b => !stateOf(b.id)?.done; return [...shuffle(cs.filter(fresh)), ...cs.filter(b => !fresh(b))]; }
  if (mode === 'long') { const ls = all.filter(b => b.type === 'long'); return [...ls.filter(b => !stateOf(b.id)?.done), ...ls.filter(b => stateOf(b.id)?.done && isDue(stateOf(b.id)))]; }
  const base = mode === 'ai' ? all.filter(isGen) : mode === 'images' ? all.filter(isImg) : mode === 'words' ? all.filter(isWord)
    : TYPES[mode] ? all.filter(b => TYPES[mode].includes(b.type) && !isGen(b) && !isImg(b)) : all.filter(b => !isGen(b) && !isImg(b) && b.type !== 'long');
  const items = mode === 'for' ? base.filter(b => b.type !== 'article' || b.id === newestWord || b.a?.kind === 'Featured article') : base;
  const stamp = b => (b.a?.published || b.published || '');
  const unseen = b => { const s = stateOf(b.id); return !s?.done || isDue(s); };
  if (mode === 'ai') { // everything the nightly factory wrote, newest first, in topic sections
    return items.filter(b => unseen(b) && (aiSub === 'all' || aiGroupOf(b) === aiSub)).sort((x, y) => y.id.localeCompare(x.id));
  }
  if (mode === 'images' || mode === 'words') return items.filter(unseen).sort((x, y) => stamp(y).localeCompare(stamp(x)));
  if (mode === 'fresh') {
    const live = items.filter(b => { const s = stateOf(b.id); return (!s?.done || isDue(s)) && inGroup(b); });
    return live.sort((x, y) => stamp(y).localeCompare(stamp(x)));
  }
  const due = [], waiting = [], fresh = [];
  for (const b of items) { const s = stateOf(b.id); if (isDue(s)) due.push(b); else if (s?.done) continue; else if (s?.seen) waiting.push(b); else fresh.push(b); }
  // Weighted mix for "For you" so every scroll feels varied.
  const mixed = mode === 'for' ? weave(fresh) : shuffle(fresh);
  const out = [], w = shuffle(waiting), r = shuffle(due);
  // Still-waiting bits come back first (a few), reviews sprinkled in, then new things.
  let i = 0;
  while (w.length || r.length || mixed.length) {
    if (w.length && (i < 3 || i % 4 === 0)) out.push(w.shift());
    else if (r.length && i % 6 === 5) out.push(r.shift());
    else if (mixed.length) out.push(mixed.shift());
    else out.push((w.length ? w : r).shift());
    i++;
  }
  if (mode === 'for') { // today's fact of the moment: a normal card, pinned first until you tap Got it
    const ms = all.filter(b => b.type === 'moment' && b.id.startsWith('tl:'));
    const today = ms.find(b => +b.id.split(':')[2] === Math.floor(Date.now() / 86400000) % ms.length);
    const tfa = out.find(b => b.a?.kind === 'Featured article');
    if (tfa) { out.splice(out.indexOf(tfa), 1); out.splice(Math.min(2, out.length), 0, tfa); }
    if (today && !stateOf(today.id)?.done) { today.pinned = true; const k = out.indexOf(today); if (k >= 0) out.splice(k, 1); out.unshift(today); }
    // This day in tech sits right after it.
    const td = out.find(b => b.tday);
    if (td) { out.splice(out.indexOf(td), 1); out.splice(Math.min(1, out.length), 0, td); }
  }
  return out;
}
function weave(items) {
  const weights = { spark: 4, story: 3, video: 3, wiki: 3, card: 2, moment: 1, otd: 2, article: 2, paper: 1, case: 1, toy: 1, myth: 2, why: 2, place: 2, chart: 1, quake: 1 };
  const q = {};
  for (const b of shuffle(items)) (q[kindOf(b)] ||= []).push(b);
  const bag = Object.entries(weights).flatMap(([k, n]) => Array(n).fill(k));
  const out = []; let guard = 0, last = '';
  while (guard++ < 20000 && Object.values(q).some(a => a.length)) {
    const k = bag[Math.floor(Math.random() * bag.length)];
    if (k === last && Object.keys(q).filter(t => q[t].length).length > 1) continue;
    if (q[k]?.length) { out.push(q[k].shift()); last = k; }
  }
  return out;
}

// ---------- View ----------
export async function bitsView(root, modeArg) {
  root.classList.add('bits-view');
  let mode = modeArg || sessionStorage.getItem('pp.bitsMode') || 'for';
  if (mode === 'watch') { location.hash = '#/watch'; return; }
  if (!M[mode]) mode = 'for';
  const all = (await Promise.all([pool(), onThisDay(), wikiToday(), planetNow()])).flat();
  const byId = new Map(all.map(b => [b.id, b]));
  const chips = h('div', { class: 'bits-modes', role: 'tablist', 'aria-label': 'Bits tabs' });
  const stats = h('div', { class: 'muted tiny bits-stats' });
  const moodSeg = h('div', { class: 'mood-seg', role: 'group', 'aria-label': 'Mood' });
  const subs = h('div', { class: 'bits-subs', role: 'tablist', 'aria-label': 'Sections' });
  // Daily goal ring: tap to change the goal. Topic button: narrow the feed to the fields you want right now.
  const goal = h('button', { class: 'goal-ring', title: 'Daily goal. Tap to change it.', onclick: () => {
    const opts = [5, 10, 15, 20, 30], next = opts[(opts.indexOf(goalOf()) + 1) % opts.length];
    store.update(s => { s.settings.bitsGoal = next; }); sfx.tap(); toast(`Daily goal: ${next} bits`); drawStats();
  } });
  const topicBtn = h('button', { class: 'btn small topic-btn', onclick: () => openTopics(), 'aria-label': 'Choose topics' });
  const drawTopicBtn = () => {
    const names = [...topics].map(f => FIELDS[f].name);
    topicBtn.classList.toggle('on', topics.size > 0);
    topicBtn.replaceChildren(icon('filter'), h('span', { class: 'tb-label' }, !names.length ? 'Topics' : names.length === 1 ? names[0] : `${names.length} topics`));
  };
  // Listen to the feed: every bit on screen, read back to back like a playlist (works with the screen locked on studio voices).
  const listenFeed = () => {
    const items = [...feed.querySelectorAll(':scope > .bit')].map(el => {
      const text = contentText(el.querySelector('.bit-body') || el), first = (text.match(/^[^.!?]{3,90}[.!?]?/) || [''])[0].replace(/[.!?]$/, '');
      return { id: el.dataset.id || '', el, title: first, label: first, text };
    });
    playQueue(items, { album: `Bits · ${M[mode]?.[2] || 'For you'}`, key: 'bits:' + mode });
  };
  const listenBtn = h('button', { class: 'btn small ghost bits-listen-btn', 'aria-label': 'Listen to this feed', title: 'Listen to this feed, one bit after another', onclick: listenFeed }, icon('headphones'));
  const menuBtn = h('button', { class: 'btn small ghost bits-menu-btn', 'aria-label': 'More options', title: 'More options', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: () => openMenu() }, icon('dots'));
  // Reader: opens the reader pane beside the feed with the first card on screen (laptops); again to close it.
  const readerBtn = h('button', { class: 'btn small ghost bits-reader-btn', 'aria-label': 'Open the reader beside the feed', title: 'Reader: read beside the feed', onclick: () => toggleReader() }, icon('book-2'), h('span', { class: 'tb-label' }, 'Reader'));
  function toggleReader() {
    if (pane?.on) { pane.close(); return; }
    const vis = [...feed.querySelectorAll(':scope > .bit:not(.bit-pin)')].find(c => { const r = c.getBoundingClientRect(); return r.bottom > 80 && r.top < innerHeight; });
    if (vis) openReader(vis);
  }
  const head = h('div', { class: 'bits-head' },
    h('div', { class: 'bits-bar' }, h('div', { class: 'bits-title' }, h('h1', {}, 'Bits'), goal), h('div', { class: 'bits-tools' }, readerBtn, listenBtn, topicBtn, menuBtn)),
    chips, moodSeg, subs, stats);
  // The ⋯ menu: reading comfort, layout, Browse, Wildcard, Random video and Desk mode in one place.
  function openMenu() {
    const lay = h('div', { class: 'menu-row', role: 'group', 'aria-label': 'Layout' });
    const drawLay = () => lay.replaceChildren(h('span', { class: 'menu-label' }, 'Layout'), ...[['grid', 'layout-dashboard', 'Grid'], ['focus', 'cards', 'Focus']].map(([k, ic, label]) =>
      h('button', { class: 'btn small ' + (layoutNow() === k ? 'primary' : 'ghost'), 'aria-pressed': String(layoutNow() === k), onclick: () => { setLayout(k); drawLay(); } }, icon(ic), label)));
    drawLay();
    const item = (ic, label, fn, key) => h('button', { class: 'menu-item', onclick: () => { close(); fn(); } }, icon(ic), h('span', {}, label), key ? h('kbd', {}, key) : null);
    const body = h('div', { class: 'menu-body' },
      h('div', { class: 'menu-row', role: 'group', 'aria-label': 'Reading comfort' }, h('span', { class: 'menu-label' }, 'Text'),
        h('button', { class: 'btn small ghost', 'aria-label': 'Smaller text', onclick: () => bump(-0.08) }, 'A−'),
        h('button', { class: 'btn small ghost', 'aria-label': 'Larger text', onclick: () => bump(0.08) }, 'A+'),
        h('button', { class: 'btn small ghost', 'aria-label': 'High contrast', title: 'High contrast', onclick: () => { localStorage.setItem('pp.contrast', localStorage.getItem('pp.contrast') === '1' ? '0' : '1'); applyRead(); } }, icon('contrast'))),
      lay,
      item('layout-grid', 'Browse every section', openBrowse, '/'),
      item('headphones', 'Listen to this feed', listenFeed),
      item('dice-5', 'Wildcard', async () => { const { surprise } = await import('./random.js'); surprise(); }),
      item('player-play', 'Random video', () => randomVideos(all), 'V'),
      item('player-play', 'Open in Reels', () => { location.hash = '#/reels'; }),
      item('device-desktop', 'Desk mode', () => { location.hash = '#/desk'; }));
    const close = popSheet(menuBtn, body, 'Bits options');
  }
  // More ▾: the tabs that don't need to be on screen all the time, with their counts.
  function openMore(btn) {
    const list = h('div', { class: 'menu-body more-list' }, ...MORE.map(k => { const [, ic, label] = M[k], n = countOf({ mode: k }); return h('button', { class: 'menu-item' + (k === mode ? ' on' : ''), 'aria-current': k === mode ? 'true' : null, onclick: () => { close(); setMode(k); } }, icon(ic), h('span', {}, label), h('em', {}, String(n))); }));
    const close = popSheet(btn, list, 'More tabs');
  }
  const setMode = k => { mode = k; sessionStorage.setItem('pp.bitsMode', k); start(); if (!reduceMotion()) feed.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' }); };
  const drawMood = () => moodSeg.replaceChildren(h('span', { class: 'mood-label' }, 'Mood'), ...MOODS.map(([k, ic, label, tip]) =>
    h('button', { class: 'mood-btn' + (mood === k ? ' on' : ''), 'aria-pressed': String(mood === k), title: tip, onclick: () => setMood(mood === k ? '' : k) }, icon(ic), label)));
  const setMood = m => {
    mood = m; m ? sessionStorage.setItem('pp.mood', m) : sessionStorage.removeItem('pp.mood');
    layoutPick = null; sfx.tap(); musicMood(); drawLayout(); start();
    if (!reduceMotion()) feed.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
  };
  function openTopics() {
    document.querySelector('.browse')?.remove();
    const pool = arrange(all, mode), count = f => pool.filter(b => b.field === f).length;
    const list = h('div', { class: 'browse-list topic-list' });
    const close = () => { wrap.remove(); localStorage.setItem('pp.topics', JSON.stringify([...topics])); start(); };
    const draw = () => list.replaceChildren(
      h('button', { class: 'browse-item' + (!topics.size ? ' on' : ''), onclick: () => { topics.clear(); draw(); } }, icon('world'), h('span', {}, 'All topics'), h('em', {}, String(pool.length))),
      ...Object.entries(FIELDS).map(([f, v]) => h('button', { class: 'browse-item' + (topics.has(f) ? ' on' : ''), style: { '--hue': v.hue }, 'aria-pressed': String(topics.has(f)), onclick: () => { topics.has(f) ? topics.delete(f) : topics.add(f); sfx.tap(); draw(); } },
        icon(v.icon), h('span', {}, v.name), h('em', {}, String(count(f))))));
    const wrap = h('div', { class: 'browse', role: 'dialog', 'aria-label': 'Choose topics', onclick: e => { if (e.target === wrap) close(); } },
      h('div', { class: 'browse-box' }, h('div', { class: 'row between' }, h('strong', {}, 'Topics'), h('span', { class: 'muted tiny' }, 'Pick one or several. Applies to every tab.'), h('button', { class: 'btn small primary', onclick: close }, 'Done')), list));
    const esc = e => { if (e.key === 'Escape') { removeEventListener('keydown', esc); close(); } };
    addEventListener('keydown', esc);
    document.body.append(wrap); draw();
  }
  const feed = h('div', { class: 'bits-feed', 'aria-label': 'Bits feed. Scroll or swipe for the next bit.' });
  const undoBtn = h('button', { class: 'btn ghost stack-undo', hidden: true, onclick: () => undo() }, icon('arrow-back-up'), 'Undo');
  const gotBtn = h('button', { class: 'btn primary stack-got', onclick: () => stackAct(1) }, h('span', {}, 'Got it'), icon('arrow-right'));
  const stackCtl = h('div', { class: 'stack-ctl', role: 'group', 'aria-label': 'Card stack' },
    h('button', { class: 'btn stack-later', title: 'Later (←)', onclick: () => stackAct(-1) }, icon('arrow-left'), h('span', {}, 'Later')), undoBtn, gotBtn);
  root.append(head, feed, stackCtl);
  pane?.destroy(); pane = readingPane({ feed, byId, mk: b => mk(b), more: n => more(n) });
  // Masonry: every card claims as many 8px rows as its height needs, so cards of different heights pack with no gaps.
  const fit = el => { el.style.gridRowEnd = 'span ' + Math.max(1, Math.ceil((el.getBoundingClientRect().height + 14) / 8)); };
  const ro = new ResizeObserver(es => es.forEach(en => fit(en.target)));
  const watch = n => { if (n.nodeType === 1 && n.classList.contains('bit')) { ro.observe(n); fit(n); } };
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(watch))).observe(feed, { childList: true });
  feed.addEventListener('click', e => {
    const card = e.target.closest('.bit');
    if (!card || card.classList.contains('in-reader') || e.detail > 1 || Date.now() - (card._dragged || 0) < 400 || !getSelection().isCollapsed || e.target.closest('button, a, input, textarea, select, audio, video, img, label, .gem-inline, .opts, .story-slide, .video-poster, .flip')) return;
    // Laptops: the reader pane is opt-in. A click opens the card in place; the reader button (on the card or in the
    // header) opens the pane. Once the pane is open, a click shows that card in it. Phones keep the full-screen reader.
    if (paneWide() && !pane?.on) { const m = card.querySelector('.bit-more'); if (m && !m.hidden) m.click(); return; }
    openReader(card);
  });
  // Phones: swipe a card right for Got it, left for "later" (it stays as Still waiting). Vertical scrolling is untouched.
  {
    let sx = 0, sy = 0, card = null, dx = 0, horiz = null;
    const NO = '.story-slide, .flip, input, textarea, select, audio, video, .video-poster, .gem-inline, .opts, a, button';
    feed.addEventListener('touchstart', e => {
      const c = e.target.closest('.bit');
      if (!c || c.classList.contains('in-reader') || e.target.closest(NO) || innerWidth > 900 || isStack()) { card = null; return; }
      card = c; sx = e.touches[0].clientX; sy = e.touches[0].clientY; dx = 0; horiz = null;
    }, { passive: true });
    feed.addEventListener('touchmove', e => {
      if (!card) return;
      dx = e.touches[0].clientX - sx; const dy = e.touches[0].clientY - sy;
      if (horiz === null && Math.abs(dx) + Math.abs(dy) > 12) horiz = Math.abs(dx) > Math.abs(dy) * 1.4;
      if (!horiz) return;
      card.style.transition = 'none'; card.style.transform = `translateX(${dx}px) rotate(${dx / 40}deg)`;
      card.dataset.swipe = dx > 60 ? 'got' : dx < -60 ? 'later' : '';
      // The stamps show through as you drag, so the gesture explains itself.
      if (!card.querySelector(':scope > .swipe-tags')) { const due = isDue(stateOf(card.dataset.id)); card.append(h('div', { class: 'swipe-tags', 'aria-hidden': 'true' }, h('span', { class: 'sw-got' }, icon('check'), due ? 'Remembered' : 'Got it'), h('span', { class: 'sw-later' }, icon('clock'), 'Later'))); }
      card.classList.add('swiping');
      card.style.setProperty('--got', Math.max(0, Math.min(1, dx / 90)).toFixed(2)); card.style.setProperty('--later', Math.max(0, Math.min(1, -dx / 90)).toFixed(2));
    }, { passive: true });
    feed.addEventListener('touchend', () => {
      if (!card || !horiz) { card = null; return; }
      const c = card; card = null;
      const clear = () => { c.classList.remove('swiping'); c.style.removeProperty('--got'); c.style.removeProperty('--later'); };
      setTimeout(clear, 260);
      const canFinish = !!c.querySelector('.bit-foot .bit-done, .bit-foot .btn.primary');
      c.style.transition = 'transform .25s ease, opacity .25s';
      if (dx > 90 && canFinish) { c.style.transform = 'translateX(110%) rotate(8deg)'; c.style.opacity = '0'; setTimeout(() => { c.querySelector('.bit-foot .bit-done, .bit-foot .btn.primary')?.click(); c.style.transform = ''; c.style.opacity = ''; delete c.dataset.swipe; nextCard(c); }, 230); }
      else if (dx < -90) { c.style.transform = 'translateX(-110%) rotate(-8deg)'; c.style.opacity = '0'; buzz(5); setTimeout(() => { c.style.transform = ''; c.style.opacity = ''; delete c.dataset.swipe; nextCard(c); }, 230); }
      else { c.style.transform = ''; delete c.dataset.swipe; }
    });
    const nextCard = c => { let n = c.nextElementSibling; while (n && !n.classList.contains('bit')) n = n.nextElementSibling; n?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    // First visit on a phone: the top card leans right, shows its Got it stamp, and settles back. No words needed.
    if (!localStorage.getItem('pp.swipeTip') && matchMedia('(pointer: coarse)').matches && !reduceMotion()) {
      localStorage.setItem('pp.swipeTip', '1');
      setTimeout(() => {
        const c = feed.querySelector(':scope > .bit:not(.bit-pin)'); if (!c || isStack() || innerWidth > 900) return;
        if (!c.querySelector(':scope > .swipe-tags')) c.append(h('div', { class: 'swipe-tags', 'aria-hidden': 'true' }, h('span', { class: 'sw-got' }, icon('check'), 'Got it'), h('span', { class: 'sw-later' }, icon('clock'), 'Later')));
        c.classList.add('swiping', 'swipe-peek'); setTimeout(() => c.classList.remove('swiping', 'swipe-peek'), 1700);
      }, 1800);
    }
  }
  // Phones: a long press on a card opens its action sheet (unless the press selected text).
  {
    let lp = null;
    feed.addEventListener('touchstart', e => {
      const c = e.target.closest('.bit'); clearTimeout(lp?.t);
      if (!c || c.classList.contains('in-reader') || e.target.closest('button, a, input, textarea, select, audio, video, .flip, .story-slide')) { lp = null; return; }
      const x = e.touches[0].clientX, y = e.touches[0].clientY;
      lp = { x, y, t: setTimeout(() => { if (!getSelection().isCollapsed) return; c._dragged = Date.now(); buzz(10); cardSheet(c); }, 560) };
    }, { passive: true });
    feed.addEventListener('touchmove', e => { if (lp && Math.hypot(e.touches[0].clientX - lp.x, e.touches[0].clientY - lp.y) > 10) { clearTimeout(lp.t); lp = null; } }, { passive: true });
    feed.addEventListener('touchend', () => { clearTimeout(lp?.t); lp = null; });
    feed.addEventListener('contextmenu', e => { const c = e.target.closest('.bit'); if (c && matchMedia('(pointer: coarse)').matches && getSelection().isCollapsed && !e.target.closest('a, img')) e.preventDefault(); });
  }
  // Focus layout is a card stack: the top card with two peeking behind it. Drag right for Got it, left for Later
  // (back of the deck, still waiting). Only a mostly horizontal drag counts, so scrolling a long card never swipes.
  const isStack = () => root.dataset.layout === 'focus';
  const topCard = () => feed.querySelector(':scope > .bit');
  let lastAct = null, undoT = 0, drag = null;
  let retried = false;
  const syncStack = () => {
    const cs = [...feed.querySelectorAll(':scope > .bit')];
    cs.forEach((c, i) => { if (isStack() && i > 0) c.setAttribute('inert', ''); else c.removeAttribute('inert'); });
    if (!isStack()) return;
    if (feed.isConnected) { const t = Math.round(feed.getBoundingClientRect().top + scrollY); if (t > 0) root.style.setProperty('--stack-top', t + 'px'); } else if (!retried) { retried = true; requestAnimationFrame(() => { if (feed.isConnected) syncStack(); }); }
    if (cs.length < 5) more(6);
    const c = topCard();
    if (c) pane?.follow(c);
    const due = c && isDue(stateOf(c.dataset.id)), done = c?.classList.contains('is-done');
    gotBtn.firstChild.textContent = !c ? 'Got it' : c.classList.contains('bit-pin') || done ? 'Next' : due ? 'Remembered' : 'Got it';
    gotBtn.disabled = !c; stackCtl.querySelector('.stack-later').disabled = !c || cs.length < 2;
    if (c && !c.querySelector(':scope > .swipe-tags')) c.append(h('div', { class: 'swipe-tags', 'aria-hidden': 'true' }, h('span', { class: 'sw-got' }, icon('check'), due ? 'Remembered' : 'Got it'), h('span', { class: 'sw-later' }, icon('clock'), 'Later')));
  };
  const fling = (c, dir, after) => {
    if (reduceMotion()) { after(); return; }
    c.style.transition = 'transform .26s ease-in, opacity .26s'; c.style.transform = `translateX(${dir * 115}%) rotate(${dir * 9}deg)`; c.style.opacity = '0';
    setTimeout(after, 250);
  };
  const resetCard = c => { c.style.transition = ''; c.style.transform = ''; c.style.opacity = ''; c.style.removeProperty('--got'); c.style.removeProperty('--later'); c.classList.remove('dragging'); };
  function stackAct(dir) {
    const c = topCard(); if (!c || c._busy) return;
    if (dir < 0 && feed.querySelectorAll(':scope > .bit').length < 2) { resetCard(c); return; }
    c._busy = true;
    const snap = JSON.stringify(store.get()), pin = c.classList.contains('bit-pin');
    if (dir > 0 && !pin && !c.classList.contains('is-done')) c._finish?.();
    if (dir < 0) { if (!pin) noteSeen(c.dataset.id); buzz(5); sfx.tap(); }
    fling(c, dir, () => {
      c._busy = false; resetCard(c);
      if (dir > 0) c.remove(); else feed.append(c);
      lastAct = { id: c.dataset.id, el: c, dir, snap: dir > 0 && !pin ? snap : null };
      undoBtn.hidden = false; clearTimeout(undoT); undoT = setTimeout(() => { undoBtn.hidden = true; lastAct = null; }, 4000);
      syncStack(); drawStats(); scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' });
    });
  }
  function undo() {
    if (!lastAct) return;
    const { id, el, dir, snap } = lastAct; lastAct = null; undoBtn.hidden = true; clearTimeout(undoT);
    if (snap) store.update(s => { const o = JSON.parse(snap); for (const k of Object.keys(s)) if (!(k in o)) delete s[k]; Object.assign(s, o); });
    const b = byId.get(id) || PINS.find(p => p.id === id);
    const fresh = dir > 0 && b ? mk(b) : el;
    feed.prepend(fresh); sfx.tap(); syncStack(); drawStats();
  }
  feed.addEventListener('dragstart', e => { if (isStack()) e.preventDefault(); });
  feed.addEventListener('pointerdown', e => {
    if (!isStack() || e.button > 0) return;
    const c = e.target.closest('.bit');
    if (!c || c !== topCard() || c._busy || e.target.closest('input, textarea, select, audio, video, .story-slide, .gem-inline')) return;
    drag = { c, x: e.clientX, y: e.clientY, dx: 0, horiz: null, id: e.pointerId };
  });
  const onMove = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y, c = drag.c;
    if (drag.horiz === null) {
      if (Math.abs(dx) + Math.abs(dy) < 10) return;
      drag.horiz = Math.abs(dx) > Math.abs(dy) * 1.6;
      if (!drag.horiz) { drag = null; return; }
      try { c.setPointerCapture(e.pointerId); } catch { }
      c.classList.add('dragging'); getSelection()?.removeAllRanges();
    }
    drag.dx = dx; c.style.transition = 'none';
    c.style.transform = `translateX(${dx}px) rotate(${dx / 30}deg)`;
    c.style.setProperty('--got', Math.max(0, Math.min(1, dx / 110)).toFixed(2)); c.style.setProperty('--later', Math.max(0, Math.min(1, -dx / 110)).toFixed(2));
  };
  const onUp = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const { c, dx, horiz } = drag; drag = null;
    if (!horiz) return;
    c._dragged = Date.now();
    if (Math.abs(dx) > Math.min(130, c.offsetWidth * 0.28)) stackAct(dx > 0 ? 1 : -1);
    else { c.style.transition = 'transform .25s ease'; c.style.transform = ''; c.style.removeProperty('--got'); c.style.removeProperty('--later'); c.classList.remove('dragging'); }
  };
  addEventListener('pointermove', onMove); addEventListener('pointerup', onUp); addEventListener('pointercancel', onUp);
  // Scrolling on through the stack (in every tab) counts as Got it: the card is marked done and the next one comes up,
  // exactly like the button. A card longer than the screen scrolls first; scrolling back up undoes the last one.
  let stackWheelAt = 0;
  const stackOn = (down, from) => {
    const now = Date.now(); if (now < stackWheelAt) return true;
    const c = topCard(); if (!c) return false;
    stackWheelAt = now + 650;
    if (down) stackAct(1); else if (lastAct) undo(); else return false;
    if (down && !localStorage.getItem('pp.stackScrollTip')) { localStorage.setItem('pp.stackScrollTip', '1'); toast(from === 'touch' ? 'Swiped on, so it counts as Got it. Swipe down to undo.' : 'Scrolled on, so it counts as Got it. Scroll up to undo.'); }
    return true;
  };
  const innerScroll = (el, down) => { for (let n = el; n && n !== feed; n = n.parentElement) if (n.scrollHeight > n.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(n).overflowY) && (down ? n.scrollTop + n.clientHeight < n.scrollHeight - 2 : n.scrollTop > 0)) return true; return false; };
  feed.addEventListener('wheel', e => {
    if (!isStack() || e.ctrlKey || Math.abs(e.deltaY) < 4 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    if (document.querySelector('.reader, .pop-wrap, .lightbox, .browse') || e.target.closest('.gem-inline, textarea, input, select')) return;
    const down = e.deltaY > 0;
    if (innerScroll(e.target, down)) return;
    const pageMore = down ? scrollY + innerHeight < document.documentElement.scrollHeight - 2 : scrollY > 2;
    const c = topCard(); if (!c) return;
    const r = c.getBoundingClientRect();
    if (pageMore && (down ? r.bottom > innerHeight - 8 : r.top < 0)) return; // the page still has card to show
    if (stackOn(down, 'wheel')) e.preventDefault();
  }, { passive: false });
  { let t0 = null;
    feed.addEventListener('touchstart', e => { if (!isStack() || e.touches.length > 1) { t0 = null; return; } const c = e.target.closest('.bit'); if (!c || c !== topCard() || e.target.closest('.gem-inline, textarea, input, select, .story-slide')) { t0 = null; return; } t0 = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now(), atEnd: !innerScroll(e.target, true), atTop: !innerScroll(e.target, false) }; }, { passive: true });
    feed.addEventListener('touchend', e => {
      if (!t0) return; const p = e.changedTouches[0], dx = p.clientX - t0.x, dy = p.clientY - t0.y, s = t0; t0 = null;
      if (Date.now() - s.t > 700 || Math.abs(dy) < 70 || Math.abs(dy) < Math.abs(dx) * 1.5) return;
      if (dy < 0 && s.atEnd) stackOn(true, 'touch'); else if (dy > 0 && s.atTop && lastAct) stackOn(false, 'touch');
    }, { passive: true }); }
  feed.addEventListener('click', e => { const c = e.target.closest('.bit'); if (c && Date.now() - (c._dragged || 0) < 400) { e.stopPropagation(); e.preventDefault(); } }, true);
  // Reels-style navigation: up/down buttons on the laptop, and the arrow keys or J and K.
  const cards = () => [...feed.querySelectorAll('.bit')];
  const current = () => { const mid = innerHeight / 2; let best = 0, bd = Infinity; cards().forEach((c, i) => { const r = c.getBoundingClientRect(), d = Math.abs((r.top + r.bottom) / 2 - mid); if (d < bd) { bd = d; best = i; } }); return best; };
  const step = n => { const cs = cards(); cs[Math.max(0, Math.min(cs.length - 1, current() + n))]?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  root.append(h('div', { class: 'reel-nav' }, h('button', { class: 'btn', 'aria-label': 'Previous card', onclick: () => step(-1) }, icon('chevron-up')), h('button', { class: 'btn', 'aria-label': 'Next card', onclick: () => step(1) }, icon('chevron-down'))));
  const onReelKey = e => {
    if (!root.isConnected) { removeEventListener('keydown', onReelKey); return; }
    if (e.target.closest?.('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '/') { e.preventDefault(); openBrowse(); return; }
    if (isStack()) {
      if (document.querySelector('.reader, .pop-wrap, .lightbox, .browse')) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); stackAct(1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); stackAct(-1); } else if (e.key === 'u' && lastAct) undo();
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); step(1); } else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); step(-1); }
  };
  addEventListener('keydown', onReelKey);
  // Laptop wheel: one flick moves exactly one card. A card taller than the screen scrolls normally until you reach its end.
  let wheelLock = 0;
  const onWheel = e => {
    if (!root.isConnected) { removeEventListener('wheel', onWheel); return; }
    if (innerWidth < 900 || e.ctrlKey || Math.abs(e.deltaY) < 8 || e.target.closest?.('.gdrawer, .gem-sheet, .lightbox, .gchat, .browse, textarea, input, select, .gem-out')) return;
    const cs = cards(); if (!cs.length) return;
    const down = e.deltaY > 0, i = current(), r = cs[i].getBoundingClientRect();
    if (!down && (i === 0 || scrollY < 120)) return;             // let the first card scroll back up to the header
    if (down ? r.bottom > innerHeight + 24 : r.top < -24) return; // a tall card keeps scrolling by itself
    e.preventDefault();
    const now = Date.now(); if (now < wheelLock) return;
    wheelLock = now + 420; step(down ? 1 : -1);
  };
  // Browse: every tab and section in one place with live counts. Press / or tap Browse.
  const destinations = () => {
    const out = [];
    for (const [k, ic, label] of MODES) {
      out.push({ mode: k, sub: null, label, ic });
      const subsOf = k === 'fresh' ? FRESH_GROUPS : k === 'ai' ? AI_GROUPS : k === 'curious' ? CURIOUS_GROUPS : [];
      subsOf.filter(g => g[0] !== 'all').forEach(([sk, sl]) => out.push({ mode: k, sub: sk, label: label + ' · ' + sl, ic }));
    }
    return out;
  };
  const countOf = d => {
    if (d.mode === 'for') return null;
    const fs = freshSub, as = aiSub, cs = curSub;
    if (d.mode === 'fresh') freshSub = d.sub || 'all';
    if (d.mode === 'ai') aiSub = d.sub || 'all';
    if (d.mode === 'curious') curSub = d.sub || 'all';
    try { return arrange(all, d.mode).filter(byTopic).filter(byMood).length; } finally { freshSub = fs; aiSub = as; curSub = cs; }
  };
  function openBrowse() {
    document.querySelector('.browse')?.remove();
    const input = h('input', { type: 'text', placeholder: 'Jump to… try “space”, “ai”, “word”', 'aria-label': 'Jump to a section', autocomplete: 'off' });
    const list = h('div', { class: 'browse-list' });
    const items = destinations().map(d => ({ ...d, n: countOf(d) }));
    let first = null;
    const close = () => wrap.remove();
    const go = d => {
      mode = d.mode; sessionStorage.setItem('pp.bitsMode', mode);
      if (d.mode === 'fresh') { freshSub = d.sub || 'all'; sessionStorage.setItem('pp.freshSub', freshSub); }
      if (d.mode === 'ai') { aiSub = d.sub || 'all'; sessionStorage.setItem('pp.aiSub', aiSub); }
      if (d.mode === 'curious') setSub('curious', d.sub || 'all');
      close(); start();
    };
    const here = d => d.mode === mode && (d.sub || 'all') === subOf(mode);
    const draw = () => {
      const q = input.value.trim().toLowerCase(), shown = items.filter(d => !q || d.label.toLowerCase().includes(q));
      first = shown[0];
      list.replaceChildren(...shown.map(d => h('button', { class: 'browse-item' + (here(d) ? ' on' : ''), onclick: () => go(d) }, icon(d.ic), h('span', {}, d.label), h('em', {}, d.n == null ? '∞' : String(d.n)))));
    };
    input.addEventListener('input', draw);
    input.addEventListener('keydown', e => { if (e.key === 'Enter' && first) go(first); else if (e.key === 'Escape') close(); });
    const wrap = h('div', { class: 'browse', role: 'dialog', 'aria-label': 'Browse Bits', onclick: e => { if (e.target === wrap) close(); } }, h('div', { class: 'browse-box' }, input, list));
    document.body.append(wrap); draw(); setTimeout(() => input.focus(), 30);
  }
  const applyRead = () => { document.documentElement.style.setProperty('--read-scale', String(+localStorage.getItem('pp.readScale') || 1)); document.documentElement.toggleAttribute('data-contrast', localStorage.getItem('pp.contrast') === '1'); };
  applyRead();
  const bump = d => { localStorage.setItem('pp.readScale', Math.min(1.4, Math.max(0.85, (+localStorage.getItem('pp.readScale') || 1) + d)).toFixed(2)); applyRead(); };
  // Two layouts: Grid (many compact cards at once) and Focus (a card stack, one at a time). Deep mood defaults to Focus.
  let layoutPick = null;
  const layoutNow = () => layoutPick || (mood === 'deep' ? 'focus' : localStorage.getItem('pp.layout') === 'focus' ? 'focus' : 'grid');
  const setLayout = k => { if (mood === 'deep') layoutPick = k; else localStorage.setItem('pp.layout', k); drawLayout(); scrollTo({ top: 0 }); sfx.tap(); };
  const drawLayout = () => { root.dataset.layout = layoutNow(); root.dataset.mood = mood; syncStack(); };
  let deck = [], io = null, onScroll = null;

  const drawStats = () => {
    const s = st(), vals = Object.values(s), t = todayKey();
    const due = all.filter(b => isDue(s[b.id])).length, waiting = all.filter(b => s[b.id]?.seen && !s[b.id]?.done).length;
    const n = (store.get().bitsDone || {})[t] || 0, g = goalOf(), pct = Math.min(1, n / g);
    stats.textContent = `${n} finished today · ${waiting} waiting for you · ${due} to review · ${vals.filter(v => v.done).length} learned in total`;
    goal.classList.toggle('hit', n >= g);
    goal.setAttribute('aria-label', `${n} of ${g} bits today. Tap to change the daily goal.`);
    goal.innerHTML = `<svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.5" class="gr-bg"/><circle cx="18" cy="18" r="15.5" class="gr-fg" stroke-dasharray="${(pct * 97.4).toFixed(1)} 97.4"/></svg><span>${n >= g ? '✓' : n}</span><em>${n >= g ? 'Goal hit' : `of ${g} today`}</em>`;
  };
  const drawChips = () => {
    const dueN = arrange(all, 'review').filter(byTopic).length;
    const tab = k => { const [, ic, label] = M[k]; return h('button', { class: 'chip-btn' + (k === mode ? ' on' : ''), role: 'tab', 'aria-selected': String(k === mode), onclick: () => setMode(k) }, icon(ic), h('span', {}, label),
      k === 'review' && dueN ? h('b', { class: 'tab-badge', 'aria-label': `${dueN} due` }, dueN > 99 ? '99+' : String(dueN)) : null); };
    const inMore = MORE.includes(mode);
    const moreBtn = h('button', { class: 'chip-btn more-tab' + (inMore ? ' on' : ''), 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: () => openMore(moreBtn) }, inMore ? icon(M[mode][1]) : null, h('span', {}, inMore ? M[mode][2] : 'More'), icon('chevron-down'));
    chips.replaceChildren(...PRIMARY.map(tab), moreBtn);
  };

  const drawSubs = () => {
    const groups = mode === 'fresh' ? FRESH_GROUPS : mode === 'ai' ? AI_GROUPS : mode === 'curious' ? CURIOUS_GROUPS : null, cur = subOf(mode);
    subs.hidden = !groups;
    subs.replaceChildren(...(groups ? groups.map(([k, label]) => h('button', { class: 'sub-btn' + (k === cur ? ' on' : ''), role: 'tab', 'aria-selected': k === cur, onclick: () => { setSub(mode, k); start(); } }, label)) : []));
  };
  const build = () => {
    let d = arrange(all, mode).filter(byTopic).filter(byMood);
    if (mood === 'quick') d = [...d.filter(b => b.pinned || estSecs(b) <= 60), ...d.filter(b => !b.pinned && estSecs(b) > 60)];
    if (mood === 'play' && !['review', 'saved'].includes(mode)) d = [...PINS, ...d];
    return d;
  };
  function start(restore) {
    drawChips(); drawSubs(); drawStats(); drawMood();
    io?.disconnect(); feed.replaceChildren(); if (!restore) scrollTo({ top: 0 });
    lastAct = null; undoBtn.hidden = true;
    deck = build();
    if (restore) { const ids = new Set(restore.ids); deck = [...restore.ids.map(id => byId.get(id) || PINS.find(p => p.id === id)).filter(Boolean), ...deck.filter(b => !ids.has(b.id))]; }
    drawTopicBtn();
    if (!deck.length) {
      feed.append(h('div', { class: 'card center bits-empty' }, icon(mode === 'review' ? 'mood-happy' : 'bookmark'),
        h('p', {}, mode === 'review' ? 'Nothing to review right now. Finished bits come back here on a spaced schedule.' : mode === 'saved' ? 'Nothing saved yet. Tap the bookmark on any bit to keep it here.'
          : mood ? `Nothing in ${M[mode][2]} fits the ${mood} mood right now.` : topics.size ? 'Nothing left here for the topics you picked. Try another tab or widen the topics.' : (TYPES[mode] && !all.some(b => TYPES[mode].includes(b.type))) ? 'Coming soon: this mode is being stocked.' : 'You’ve finished everything in this mode. New bits arrive every week.'),
        h('div', { class: 'row center-row' }, mood ? h('button', { class: 'btn small primary', onclick: () => setMood('') }, icon('x'), 'Clear mood') : null,
          topics.size ? h('button', { class: 'btn small', onclick: () => { topics.clear(); localStorage.setItem('pp.topics', '[]'); start(); } }, icon('filter-off'), 'Show all topics') : null)));
      syncStack();
      return;
    }
    io = new IntersectionObserver(entries => entries.forEach(en => {
      const el = en.target;
      if (en.isIntersecting && en.intersectionRatio > .6) el._t = setTimeout(() => { noteSeen(el.dataset.id); }, 1500);
      else clearTimeout(el._t);
    }), { threshold: [0, .6] });
    more(restore ? Math.max(10, restore.ids.length) : 10);
    syncStack();
  }
  function more(n = 8) {
    for (let k = 0; k < n; k++) {
      if (!deck.length) { if (mode === 'for') deck = build().filter(b => b.type !== 'pin' && !feed.querySelector(`[data-id="${CSS.escape(b.id)}"]`)); if (!deck.length) return; }
      feed.append(mk(deck.shift()));
    }
  }
  function mk(b) {
    const el = b.type === 'pin' ? pinBit(b) : render(b, () => { drawStats(); if (isStack()) syncStack(); });
    el.dataset.id = b.id; if (b.type !== 'pin') io?.observe(el);
    return el;
  }
  onScroll = () => { if (!feed.isConnected) { removeEventListener('scroll', onScroll); return; } if (!isStack() && scrollY + innerHeight * 3 > document.documentElement.scrollHeight) more(6); };
  addEventListener('scroll', onScroll, { passive: true });
  // With the reader open, the card nearest the middle of the screen is the one the reader shows.
  let followT = 0;
  const onFollow = () => {
    if (!feed.isConnected) { removeEventListener('scroll', onFollow); return; }
    if (!pane?.on || isStack()) return;
    clearTimeout(followT);
    followT = setTimeout(() => {
      const mid = innerHeight * 0.45, fr = feed.getBoundingClientRect(), cx = fr.left + fr.width / 2;
      let best = null, bd = Infinity;
      for (const c of feed.querySelectorAll(':scope > .bit')) { const r = c.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) continue; const d = Math.abs((r.top + r.bottom) / 2 - mid) + Math.abs((r.left + r.right) / 2 - cx) * 0.35; if (d < bd) { bd = d; best = c; } }
      pane.follow(best);
    }, 180);
  };
  addEventListener('scroll', onFollow, { passive: true });
  const onKey = e => {
    if (!feed.isConnected) { removeEventListener('keydown', onKey); return; }
    if (e.target.closest?.('input, textarea, select') || document.querySelector('.theatre')) return;
    const k = e.key.toLowerCase();
    if (['arrowdown', 'j', 'arrowup', 'k'].includes(k)) { e.preventDefault(); scrollBy({ top: (k === 'arrowdown' || k === 'j' ? 1 : -1) * innerHeight * .8, behavior: 'smooth' }); }
    if (k === 'v') randomVideos(all);
  };
  addEventListener('keydown', onKey);
  const feedKey = () => [mode, [...topics].sort().join(','), mood, freshSub, aiSub, curSub].join('|');
  const back = lastFeed && lastFeed.key === feedKey() && Date.now() - lastFeed.t < 30 * 60 * 1000 ? lastFeed : null;
  lastFeed = null;
  drawLayout(); musicMood();
  start(back);
  if (back) root._afterShow = () => { const go = () => scrollTo({ top: back.y }); requestAnimationFrame(() => requestAnimationFrame(go)); setTimeout(go, 200); };
  return () => {
    lastFeed = { key: feedKey(), ids: [...feed.querySelectorAll(':scope > .bit')].map(e => e.dataset.id).filter(Boolean), y: scrollY, t: Date.now() };
    removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); removeEventListener('pointercancel', onUp); removeEventListener('keydown', onReelKey);
    document.querySelector('.pop-wrap')?._close?.(); io?.disconnect(); removeEventListener('keydown', onKey); removeEventListener('scroll', onScroll); removeEventListener('scroll', onFollow); root.classList.remove('bits-view'); pane?.destroy(); pane = null; };
}

// Random video: a shuffled, unwatched-first stream of the best short videos, autoplaying full screen.
async function randomVideos(all) {
  const vids = all.filter(b => b.type === 'video');
  const unwatched = shuffle(vids.filter(b => !stateOf(b.id)?.done)), watched = shuffle(vids.filter(b => stateOf(b.id)?.done));
  const list = [...unwatched, ...watched].slice(0, 40);
  if (!list.length) { toast('No videos yet'); return; }
  const { openPlayer } = await import('../player.js');
  openPlayer(list.map(b => b.v), 0, { title: 'Random videos', maxMins: 30, onWatched: i => completeBit(list[i].id, true, list[i].field) });
}

// ---------- Rendering ----------
// The parts of a rabbit-hole brief. In the feed only the hook and first paragraph show (CSS hides .wb-more);
// the reader shows all of it.
export function briefNodes(br, open) {
  return [
    br.hook ? h('p', { class: 'wb-hook' }, br.hook) : null,
    ...(br.body || []).map((t, i) => h('p', { class: 'wb-p' + (i ? ' wb-more' : ''), html: md(t) })),
    open ? h('button', { class: 'btn small wb-open', onclick: e => { e.stopPropagation(); open(); } }, icon('book-2'), 'Read the brief') : null,
    br.points?.length ? h('div', { class: 'wb-more wb-points' }, h('h4', {}, 'Key points'), h('ul', {}, br.points.map(p => h('li', { html: md(p) })))) : null,
    br.terms?.length ? h('div', { class: 'wb-more wb-terms' }, h('h4', {}, 'Words to know'), h('dl', {}, br.terms.flatMap(t => [h('dt', {}, t.term), h('dd', {}, t.plain)]))) : null,
    br.next ? h('p', { class: 'wb-more wb-next' }, icon('arrow-forward-up'), ' ', h('strong', {}, 'Go deeper: '), br.next) : null,
  ].filter(Boolean);
}

function shell(b, kind, ic, onDone, ...body) {
  const s = stateOf(b.id), due = isDue(s);
  const tag = due ? h('span', { class: 'bit-status review' }, 'Review') : s?.seen && !s?.done ? h('span', { class: 'bit-status wait' }, 'Still waiting') : h('span', { class: 'bit-status new' }, 'New');
  const saved = !!(store.get().savedBits || {})[b.id];
  const save = h('button', { class: 'btn ghost bit-act' + (saved ? ' on' : ''), 'aria-label': 'Save', onclick: e => {
    const on = !(store.get().savedBits || {})[b.id];
    store.update(x => { x.savedBits ||= {}; if (on) x.savedBits[b.id] = todayKey(); else delete x.savedBits[b.id]; });
    save.classList.toggle('on', on); art.classList.toggle('is-saved', on); sfx.tap(); buzz(6); if (on) toast('Saved'); else toast('Removed from saved', { undo: () => save.click() });
  } }, icon('bookmark'));
  const say = readAloudButton(() => contentText(art.querySelector('.bit-body')), 'Read aloud'); say.classList.add('bit-act');
  const ask = h('button', { class: 'btn ghost bit-act', 'aria-label': 'Ask Gemini about this bit', onclick: e => {
    // In reading mode (the pane on a laptop) Gemini opens as a chat beside the reader; otherwise it opens under the card.
    const bit = e.currentTarget.closest('.bit');
    if (pane?.on && paneWide()) { pane.chat(bit.classList.contains('in-pane') ? null : bit); return; }
    toggleInline(bit, () => bit.querySelector('.bit-body')?.innerText || '', { inside: true });
  } }, icon('sparkles'));
  const art = h('article', { class: `bit bit-${b.type}` + (s?.done && !due ? ' is-done' : '') + (saved ? ' is-saved' : ''), style: { '--hue': FIELDS[b.field]?.hue || 'var(--accent)' } });
  art.dataset.id = b.id;
  const footer = h('div', { class: 'bit-foot row' });
  // After Got it, one tap keeps a bit out of review (for things you don't need to see again). Undo is always one tap away.
  const reviewToggle = () => {
    const off = !!stateOf(b.id)?.noReview;
    return h('button', { class: 'btn small ghost bit-noreview' + (off ? ' on' : ''), title: off ? 'Bring it back into review' : 'Don’t bring this back for review', onclick: () => {
      setNoReview(b.id, !off); doneNote(); toast(off ? 'It will come back for review' : 'Won’t come back for review');
    } }, icon(off ? 'repeat' : 'eye-off'), off ? 'Review it after all' : 'Don’t review');
  };
  const doneNote = (text) => {
    const off = !!stateOf(b.id)?.noReview;
    footer.replaceChildren(h('span', { class: 'good small bit-learned' }, icon('circle-check'), ' ', text || (off ? 'Learned. Kept out of review.' : due ? 'Reviewed. See you later.' : 'Learned. It will come back for review.')), reviewToggle());
  };
  const finish = () => {
    art.classList.add('is-done', 'just-done'); setTimeout(() => art.classList.remove('just-done'), 900);
    doneNote(); onDone?.();
  };
  if (due) footer.append(h('button', { class: 'btn small', onclick: () => { forgotBit(b.id); footer.replaceChildren(h('span', { class: 'muted small' }, 'No worries, it’s back tomorrow.')); } }, icon('refresh'), 'Forgot'),
    h('button', { class: 'btn small primary', onclick: () => { completeBit(b.id, false, b.field); finish(); } }, icon('check'), 'Remembered'),
    h('button', { class: 'btn small ghost bit-noreview', title: 'Stop reviewing this bit', onclick: () => { setNoReview(b.id, true); art.classList.add('is-done'); doneNote('Done with this one. It won’t come back.'); onDone?.(); toast('Won’t come back for review'); } }, icon('eye-off'), 'Stop reviewing'));
  else if (!s?.done) footer.append(h('button', { class: 'btn small bit-done', onclick: () => { completeBit(b.id, false, b.field); finish(); } }, icon('check'), 'Got it'));
  else doneNote();
  art._finish = () => { if (!stateOf(b.id)?.done || due) { completeBit(b.id, false, b.field); finish(); } };
  const expand = h('button', { class: 'btn ghost bit-act bit-readb', 'aria-label': 'Open in reader', title: 'Open in the reader', onclick: () => openReader(art) }, icon('book-2'));
  const bodyEl = h('div', { class: 'bit-body stack' }, ...body);
  const words = (bodyEl.textContent || '').trim().split(' ').length, secs = Math.max(10, Math.round(words / 3.3));
  const readTime = h('span', { class: 'bit-time', title: 'Estimated reading time' }, b.type === 'video' && b.v?.mins ? `${b.v.mins} min` : secs < 90 ? `${secs} s` : `${Math.round(secs / 60)} min`);
  const more = h('button', { class: 'btn ghost small bit-more', onclick: () => { const on = art.classList.toggle('open'); more.textContent = on ? 'Show less' : 'Show more'; } }, 'Show more');
  const dots = h('button', { class: 'btn ghost bit-dots', 'aria-label': 'Card actions', 'aria-haspopup': 'dialog', onclick: () => cardSheet(art) }, icon('dots'));
  const meta = h('div', { class: 'bit-meta' }, FIELDS[b.field] ? h('span', { class: 'bit-field' }, FIELDS[b.field].name) : null, tag, readTime);
  art.append(h('div', { class: 'bit-top' }, h('span', { class: 'bit-kind' }, icon(ic), kind), h('div', { class: 'bit-side' }, save, say, ask, expand), dots), meta, bodyEl, footer);
  footer.append(more);
  // Long text cards show a preview with a fade; quizzes, flashcards and videos always show in full.
  requestAnimationFrame(() => requestAnimationFrame(() => { if (bodyEl.scrollHeight > 232 && !['spark', 'card', 'video', 'story'].includes(b.type)) art.classList.add('clamped'); else more.hidden = true; }));
  return art;
}

function quiz(q, options, answer, why, onAnswered, source) {
  const opts = h('div', { class: 'stack opts' }); const w = h('p', { class: 'small bit-why', hidden: true, html: md(why || '') });
  if (source?.url) w.append(' ', h('a', { href: source.url, target: '_blank', rel: 'noopener' }, 'Source'));
  options.forEach((o, i) => opts.append(h('button', { class: 'btn opt', onclick: () => {
    [...opts.children].forEach((x, j) => { x.disabled = true; x.classList.toggle('right', j === answer); x.classList.toggle('wrong', j === i && i !== answer); });
    if (i === answer) { sfx.right(); buzz(8); } else sfx.wrong();
    w.hidden = false; onAnswered?.(i === answer);
  } }, o)));
  return [h('p', { class: 'bit-q' }, q), opts, w];
}

// Word of the day arrives as one run-on line with HTML entities left in it ("\VEEZ-uh-VEE\&nbsp; preposition ...").
// Split it into its real parts: the word, how to say it, what it means, example sentences, a quote and "Did you know?".
const decodeHtml = s => { const t = document.createElement('textarea'); t.innerHTML = String(s || '').replace(/<[^>]+>/g, ' '); return t.value; };
function wordParts(a) {
  const t = decodeHtml(a.text || a.summary).replace(/[\u0080-\u009f\u00a0]/g, ' ').replace(/\s+/g, ' ').replace(/ ([,.;:!?])/g, '$1').trim();
  const out = { word: a.title, pron: '', pos: '', def: '', ex: [], quotes: [], know: [] };
  let rest = t;
  const m = t.match(/is:\s*(.+?)\s*\\([^\\]+)\\\s*([a-z]+)\s+(.*)$/i);
  if (m) { out.pron = m[2].trim(); out.pos = m[3]; rest = m[4]; } else rest = t.replace(/^.*?\bis:\s*/i, '');
  const k = rest.search(/Did you know\?/i);
  const know = k >= 0 ? rest.slice(k).replace(/^Did you know\?\s*/i, '') : '';
  if (k >= 0) rest = rest.slice(0, k);
  const [defPart, exPart = ''] = rest.split(/\s*See the entry\s*>?\s*/i);
  const parts = defPart.split(/\s*\/\/\s*/).map(x => x.trim()).filter(Boolean);
  out.def = parts.shift() || ''; out.ex = parts;
  const qs = exPart.replace(/^Examples:\s*/i, '').trim();
  if (qs) out.quotes = [...qs.matchAll(/[“"]([^”"]+)[”"]\s*(?:—\s*([^“"]+?))?(?=\s*[“"]|$)/g)].map(q => ({ text: q[1].trim(), by: (q[2] || '').replace(/\s+,/g, ',').trim() }));
  if (qs && !out.quotes.length) out.quotes = [{ text: qs, by: '' }];
  // "Did you know?" is one long paragraph: break it after every second or third sentence.
  const sents = know.match(/[^.!?]+[.!?]+["”’)]*\s*/g) || (know ? [know] : []);
  for (let i = 0, cur = ''; i < sents.length; i++) { cur += sents[i]; if (cur.length > 260 || i === sents.length - 1) { out.know.push(cur.trim()); cur = ''; } }
  return out;
}
function wordNodes(w) {
  const sec = (ic, title, ...kids) => h('div', { class: 'wd-sec' }, h('h4', { class: 'wd-h' }, icon(ic), title), ...kids);
  return [
    w.pron || w.pos ? h('p', { class: 'wd-say' }, w.pron ? h('span', { class: 'wd-pron' }, '\\' + w.pron + '\\') : null, w.pos ? h('em', { class: 'wd-pos' }, w.pos) : null) : null,
    w.def ? sec('book-2', 'What it means', h('p', { class: 'wd-def' }, w.def)) : null,
    w.ex.length ? sec('message-2', 'In a sentence', ...w.ex.map(x => h('p', { class: 'wd-ex' }, x))) : null,
    w.quotes.length ? sec('quote', 'Seen in the wild', ...w.quotes.map(q => h('blockquote', { class: 'wd-quote' }, h('p', {}, q.text), q.by ? h('cite', {}, '— ' + q.by) : null))) : null,
    w.know.length ? sec('bulb', 'Did you know?', ...w.know.map(x => h('p', {}, x))) : null,
  ].filter(Boolean);
}

// The feed's full text is used only when it reads like an article; page menus and footers fall back to the summary.
const JUNK = /skip to content|contact us|subscribe|sign up|cookie|all topics|rss/i;
const cleanText = a => (a.text && !JUNK.test(a.text.slice(0, 400))) ? a.text : (a.summary || '');
// Who a source is, in one line, so a name like “Marginal Revolution” means something.
const aboutSource = a => a.about ? h('p', { class: 'bit-src' }, icon('info-circle'), h('span', {}, h('strong', {}, a.source), ' · ', a.about)) : null;

// ---------- The reading pane (laptops) ----------
// On a wide screen, reading a bit does not leave the feed: the bit opens in a pane on the right, the feed stays
// on the left, and the Perspicacity bar and the dock step away (point at the top or left edge to bring them back).
// Ask Gemini opens a chat beside the reader; the feed then folds into a bar on the far left.
let pane = null;
const paneWide = () => innerWidth >= 1100 && innerHeight >= 560;
function readingPane({ feed, byId, mk, more }) {
  let cur = null, copy = null, curB = null, chat = null, chatFor = null, on = false, steered = 0;
  const side = h('aside', { class: 'bits-pane', 'aria-label': 'Reader', hidden: true });
  const chatBox = h('aside', { class: 'bits-chat', 'aria-label': 'Gemini', hidden: true });
  const edge = h('button', { class: 'bits-edge', hidden: true, 'aria-label': 'Back to the feed', title: 'Back to the feed', onclick: () => closeChat() }, icon('chevrons-right'), h('span', {}, 'Back to the feed'));
  document.body.append(side, chatBox, edge);
  const cards = () => [...feed.querySelectorAll(':scope > .bit')];
  const tool = (ic, label, fn, cls = '') => h('button', { class: 'btn ghost small bp-t ' + cls, 'aria-label': label, title: label, onclick: fn }, icon(ic), h('span', {}, label));
  function open(card, quiet) {
    const b = byId.get(card.dataset.id); if (!b) return false;
    cur?.classList.remove('is-reading');
    cur = card; curB = b; card.classList.add('is-reading');
    if (!quiet) { steered = Date.now(); card.scrollIntoView({ block: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' }); }
    // A fresh copy of the bit, shown in full. Finishing it here also finishes the card in the feed.
    copy = render(b, () => { const s = stateOf(b.id); if (s?.done && cur === card && card.isConnected) { const fresh = mk(b); card.replaceWith(fresh); cur = fresh; fresh.classList.add('is-reading'); } });
    copy.dataset.id = b.id; copy.classList.add('open', 'in-pane');
    const canDone = () => !!copy.querySelector('.bit-foot .bit-done, .bit-foot .btn.primary');
    const got = tool('check', 'Got it, next', () => { copy.querySelector('.bit-foot .bit-done, .bit-foot .btn.primary')?.click(); setTimeout(() => step(1), 380); }, 'bp-got');
    got.hidden = !canDone();
    const head = h('div', { class: 'bp-head' },
      h('span', { class: 'bp-kicker' }, icon('book-2'), 'Reader'),
      h('span', { class: 'bp-keys muted' }, h('kbd', {}, '↑'), h('kbd', {}, '↓'), ' next · ', h('kbd', {}, 'Esc'), ' close'),
      tool('volume', 'Listen', () => copy.querySelector('.bit-top .bit-act[aria-label="Read aloud"]')?.click()),
      tool('sparkles', 'Ask Gemini', () => openChat(), 'bp-ask'),
      got,
      h('button', { class: 'btn ghost small bp-x', 'aria-label': 'Close reader', title: 'Close (Esc)', onclick: () => close() }, icon('x')));
    const body = h('div', { class: 'bp-body' }, copy);
    side.replaceChildren(head, body);
    if (!on) { on = true; side.hidden = false; document.body.classList.add('bits-reading'); addEventListener('keydown', onKey, true); addEventListener('resize', onSize); }
    else if (!reduceMotion()) body.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' });
    // The chat follows the reader: moving to another bit starts a chat about that one.
    if (chat && chatFor !== b) openChat();
    return true;
  }
  function step(n) {
    let list = cards(), i = list.indexOf(cur);
    if (n > 0 && i >= list.length - 2) { more(6); list = cards(); i = list.indexOf(cur); }
    const next = list[i + n];
    if (next) open(next); else toast(n > 0 ? 'That is the last card for now' : 'That is the first card');
  }
  // What Gemini knows: the bit's full text, and for long reads and articles, what the piece and its source are.
  const srcFor = () => {
    const b = curB, el = copy;
    return () => {
      let t = contentText(el.querySelector('.bit-body') || el);
      if (b?.type === 'long') t += `\n\nThis card is about the essay “${b.l.title}” by ${b.l.by} (${b.l.year}, ${b.l.source}). Draw on what you know of the full piece.`;
      if (b?.type === 'article' && b.a.about) t += `\n\nSource: ${b.a.source}, ${b.a.about}`;
      return t;
    };
  };
  function openChat() {
    if (!curB) return;
    if (!chat || chatFor !== curB) {
      chatFor = curB;
      const title = copy.querySelector('.bit-big')?.textContent?.trim() || 'this bit';
      const p = chatPane({ src: srcFor(), title: 'Gemini', about: title, max: 8000, loading: 'Reading the bit…', onClose: () => closeChat(true) });
      chat = p; chatBox.replaceChildren(p.el); p.focus();
    }
    chatBox.hidden = false; edge.hidden = false; document.body.classList.add('bits-chat-on');
  }
  function closeChat(forget) {
    chatBox.hidden = true; edge.hidden = true; document.body.classList.remove('bits-chat-on');
    if (forget) { chat = null; chatFor = null; chatBox.replaceChildren(); }
  }
  function close() {
    if (!on) return;
    closeChat(true); on = false;
    cur?.classList.remove('is-reading'); cur = null; copy = null; curB = null;
    side.hidden = true; side.replaceChildren(); document.body.classList.remove('bits-reading');
    removeEventListener('keydown', onKey, true); removeEventListener('resize', onSize);
  }
  const onSize = () => { if (!paneWide()) close(); };
  const onKey = e => {
    if (document.querySelector('.air, .pop-wrap, .lightbox, .browse, .gdrawer, .theatre')) return;
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); if (!chatBox.hidden) closeChat(); else close(); return; }
    if (e.target.closest?.('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'arrowdown' || k === 'j' || k === 'arrowright') { e.stopPropagation(); e.preventDefault(); step(1); }
    else if (k === 'arrowup' || k === 'k' || k === 'arrowleft') { e.stopPropagation(); e.preventDefault(); step(-1); }
  };
  // The reader follows the feed: scroll the feed (or move the stack on) and the reader shows the card you are on.
  // Right after the reader itself moved the feed, its own choice wins.
  const follow = card => { if (!on || !card || card === cur || Date.now() - steered < 900 || card.classList.contains('bit-pin')) return; open(card, true); };
  return { open, close, follow, chat: card => { if (card && card !== cur) open(card); openChat(); }, get on() { return on; }, destroy: () => { close(); side.remove(); chatBox.remove(); edge.remove(); } };
}

function openReader(card) {
  if (pane && paneWide() && card.closest('.bits-feed') && !card.classList.contains('bit-pin') && pane.open(card)) return;
  if (document.querySelector('.reader')) return;
  const nextBit = (el, dir) => { let n = dir > 0 ? el.nextElementSibling : el.previousElementSibling; while (n && !n.classList.contains('bit')) n = dir > 0 ? n.nextElementSibling : n.previousElementSibling; return n; };
  const ghost = h('div', { class: 'bit-ghost', style: { height: card.getBoundingClientRect().height + 'px', gridRowEnd: card.style.gridRowEnd } });
  card.before(ghost);
  let wrap, io, ro;
  const close = after => {
    removeEventListener('keydown', onKey); removeEventListener('resize', fit); io?.disconnect(); ro?.disconnect();
    card.classList.remove('in-reader'); card.style.removeProperty('--rk'); card.style.removeProperty('--rlh');
    ghost.replaceWith(card); wrap.remove(); document.body.classList.remove('reader-open');
    if (after) openReader(after);
  };
  const go = dir => { const n = nextBit(ghost, dir); if (n) close(n); else toast(dir > 0 ? 'That is the last card for now' : 'That is the first card'); };
  const onKey = e => {
    if (e.target.closest?.('input, textarea, select')) return;
    if (e.key === 'Escape') { if (!pop.hidden) pop.hidden = true; else close(); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); go(-1); }
  };
  // Settings, remembered on this device. Defaults follow common reading research.
  const DEF = { theme: 'night', font: 'sans', space: 'normal', focus: '0' };
  const pref = k => k === 'focus' && mood === 'deep' && !sessionStorage.getItem('pp.r.focus') ? '1' : (k === 'focus' && sessionStorage.getItem('pp.r.focus')) || localStorage.getItem('pp.r.' + k) || DEF[k];
  const apply = () => { for (const k of Object.keys(DEF)) wrap.dataset['r' + k] = pref(k); };
  const seg = (k, label, opts) => {
    const box = h('div', { class: 'rseg', role: 'group', 'aria-label': label });
    const draw = () => box.replaceChildren(h('span', { class: 'rlabel' }, label), ...opts.map(([v, text]) => h('button', { class: 'btn small ' + (pref(k) === v ? 'primary' : 'ghost'), 'aria-pressed': String(pref(k) === v), onclick: () => { localStorage.setItem('pp.r.' + k, v); if (k === 'focus') sessionStorage.setItem('pp.r.focus', v); apply(); draw(); fit(); } }, text)));
    draw(); return box;
  };
  const scale = d => { const v = Math.min(1.5, Math.max(0.85, (+localStorage.getItem('pp.readScale') || 1) + d)); localStorage.setItem('pp.readScale', v.toFixed(2)); document.documentElement.style.setProperty('--read-scale', String(v)); fit(); };
  // Progress and time left (about 238 words a minute is the average silent reading speed for non-fiction)
  const prog = h('div', { class: 'reader-progress' }), meta = h('span', { class: 'rmeta' });
  const words = (card.querySelector('.bit-body')?.textContent || '').trim().split(' ').length;
  const upd = () => { const max = wrap.scrollHeight - wrap.clientHeight, pr = max > 0 ? wrap.scrollTop / max : 0; prog.style.width = (pr * 100).toFixed(1) + '%'; const mins = words * (1 - pr) / 238; meta.textContent = mins < 0.6 ? 'Quick read' : `about ${Math.max(1, Math.round(mins))} min`; };
  // Fit without scrolling: shrink the type step by step (never below about 16px) until the card fits the screen
  const STEPS = [[1, 1.75], [0.95, 1.7], [0.91, 1.65], [0.88, 1.6], [0.85, 1.55]]; // 0.85 of 19px is still 16px: never smaller
  let fitting = false;
  function fit() {
    if (!wrap || fitting) return;
    fitting = true;
    card.classList.toggle('two-col', words > 140 && innerWidth >= 1100); // long text flows into two columns on wide screens, so there is far less scrolling
    const avail = wrap.clientHeight - 176;
    for (const [k, lh] of STEPS) { card.style.setProperty('--rk', k); card.style.setProperty('--rlh', lh); if (card.getBoundingClientRect().height <= avail) break; }
    fitting = false; upd();
  }
  // The bottom bar: big, always visible, thumb-friendly (46px targets). It reuses the card's own buttons.
  const press = sel => () => card.querySelector(sel)?.click();
  const rd = (ic, label, fn, cls = 'ghost') => h('button', { class: 'btn rd-btn ' + cls, 'aria-label': label, title: label, onclick: fn }, icon(ic));
  const hasDone = () => !!card.querySelector('.bit-foot .bit-done, .bit-foot .btn.primary');
  const gotIt = rd('check', 'Got it, next card', () => { card.querySelector('.bit-foot .bit-done, .bit-foot .btn.primary')?.click(); setTimeout(() => go(1), 350); }, 'primary');
  gotIt.hidden = !hasDone();
  const pop = h('div', { class: 'reader-pop', hidden: true, role: 'dialog', 'aria-label': 'Reading settings' },
    seg('theme', 'Theme', [['night', 'Night'], ['paper', 'Paper'], ['sepia', 'Sepia']]),
    seg('font', 'Font', [['sans', 'Sans'], ['serif', 'Serif']]),
    h('div', { class: 'rseg', role: 'group', 'aria-label': 'Text size' }, h('span', { class: 'rlabel' }, 'Size'), h('button', { class: 'btn small ghost', 'aria-label': 'Smaller text', onclick: () => scale(-0.08) }, 'A−'), h('button', { class: 'btn small ghost', 'aria-label': 'Larger text', onclick: () => scale(0.08) }, 'A+')),
    seg('space', 'Spacing', [['normal', 'Normal'], ['wide', 'Wide']]),
    seg('focus', 'Focus', [['0', 'Off'], ['1', 'On']]));
  const dock = h('div', { class: 'reader-dock', role: 'toolbar', 'aria-label': 'Reader controls' },
    rd('chevron-left', 'Previous card', () => go(-1)),
    rd('bookmark', 'Save', press('.bit-top .bit-act[aria-label="Save"]')),
    rd('volume', 'Read aloud', press('.bit-top .bit-act[aria-label="Read aloud"]')),
    rd('typography', 'Reading settings', () => { pop.hidden = !pop.hidden; }),
    rd('sparkles', 'Ask Gemini about this', press('.bit-top .bit-act[aria-label^="Ask Gemini"]')),
    gotIt,
    rd('chevron-right', 'Next card', () => go(1)));
  let tx = 0, ty = 0;
  wrap = h('div', { class: 'reader', role: 'dialog', 'aria-label': 'Reader',
    onclick: e => { if (e.target === wrap || e.target.classList.contains('reader-stage')) close(); },
    ontouchstart: e => { tx = e.touches[0].clientX; ty = e.touches[0].clientY; },
    ontouchend: e => { const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty; if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1); } },
    prog, meta, rd('x', 'Close reader (Esc)', () => close(), 'ghost reader-x'), h('div', { class: 'reader-stage' }, card), pop, dock);
  apply();
  wrap.addEventListener('scroll', upd, { passive: true });
  // Focus mode: the paragraph in the middle stays bright and the rest softly dims
  io = new IntersectionObserver(es => es.forEach(en => en.target.classList.toggle('reading-now', en.isIntersecting)), { root: wrap, rootMargin: '-38% 0px -38% 0px' });
  card.classList.add('in-reader');
  document.body.append(wrap); document.body.classList.add('reader-open');
  card.querySelectorAll('.bit-body p').forEach(p => io.observe(p));
  card.querySelectorAll('img').forEach(i => i.addEventListener('load', fit));
  ro = new ResizeObserver(() => fit()); ro.observe(card);
  addEventListener('keydown', onKey); addEventListener('resize', fit);
  fit(); setTimeout(fit, 120); setTimeout(fit, 500);
}

const zoomImg = e => { e.stopPropagation(); const { items, index } = collectFeedImages(e.currentTarget); openLightbox(items, index); };

// Phones: every card action in one sheet (also opened by a long press). The reader bar keeps all of them too.
function cardSheet(art) {
  const press = sel => () => art.querySelector(sel)?.click();
  const saved = art.classList.contains('is-saved');
  const item = (ic, label, fn) => h('button', { class: 'menu-item', onclick: () => { close(); fn(); } }, icon(ic), h('span', {}, label));
  const title = art.querySelector('.bit-big')?.textContent?.trim();
  const body = h('div', { class: 'menu-body' }, title ? h('p', { class: 'sheet-title' }, title.length > 90 ? title.slice(0, 88) + '…' : title) : null,
    item(saved ? 'bookmark-off' : 'bookmark', saved ? 'Remove from saved' : 'Save', press('.bit-side .bit-act[aria-label="Save"]')),
    item('volume', 'Listen', press('.bit-side .bit-act[aria-label="Read aloud"]')),
    item('sparkles', 'Ask Gemini', press('.bit-side .bit-act[aria-label^="Ask Gemini"]')),
    item('arrows-maximize', 'Open in reader', () => openReader(art)));
  const close = popSheet(art.querySelector('.bit-dots'), body, 'Card actions');
}
// Play mood pins the daily puzzle and the brain gym first.
function pinBit(b) {
  const daily = b.id === 'pin:daily';
  const status = h('p', { class: 'muted small' }, daily ? 'One small puzzle a day. Keep the streak going.' : 'Bit grid, gate keeper, dual n-back, hex sprint, estimate it, spot the bug.');
  if (daily) import('./brain.js').then(m => { if (m.dailyDoneToday?.()) status.textContent = 'Solved today. Come back tomorrow for the next one.'; }).catch(() => { });
  return h('article', { class: 'bit bit-pin', style: { '--hue': 'var(--accent)' } },
    h('div', { class: 'bit-top' }, h('span', { class: 'bit-kind' }, icon(daily ? 'calendar-star' : 'brain'), daily ? 'Daily puzzle' : 'Brain gym')),
    h('div', { class: 'bit-body stack' }, h('p', { class: 'bit-big' }, daily ? 'Today’s puzzle is ready' : 'Train a skill in two minutes'), status,
      h('a', { class: 'btn primary', href: daily ? '#/brain/daily' : '#/brain' }, icon('player-play'), daily ? 'Play today’s puzzle' : 'Open the brain gym')));
}

function render(b, onDone) {
  let el;
  const done = () => el._finish();
  switch (b.type) {
    case 'spark': el = shell(b, 'Spark', 'bolt', onDone, h('p', { class: 'bit-big', html: md(b.s.fact) }),
      ...quiz(b.s.q, b.s.options, b.s.answer, b.s.why, () => done(), b.s.source)); break;
    case 'card': { // a real card that flips over: tap it (or Reveal) to see the answer
      const back = h('div', { class: 'flip-face flip-back', 'aria-hidden': 'true', 'data-nolisten': '' }, h('span', { class: 'flip-label' }, 'Answer'), h('p', { class: 'bit-big bit-back', html: md(b.c.back) }));
      const flip = h('div', { class: 'flip', role: 'button', tabindex: '0', 'aria-label': 'Flip the card' },
        h('div', { class: 'flip-face flip-front' }, h('span', { class: 'flip-label' }, 'Question'), h('p', { class: 'bit-big', html: md(b.c.front) })), back);
      const turn = () => { const on = flip.classList.toggle('flipped'); back.setAttribute('aria-hidden', String(!on)); on ? back.removeAttribute('data-nolisten') : back.setAttribute('data-nolisten', ''); reveal.replaceChildren(icon(on ? 'arrow-back-up' : 'eye'), on ? 'Flip back' : 'Reveal'); sfx.tap(); buzz(5); };
      flip.addEventListener('click', turn); flip.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); turn(); } });
      const reveal = h('button', { class: 'btn', onclick: turn }, icon('eye'), 'Reveal');
      el = shell(b, 'Flashcard', 'cards', onDone, flip, reveal, h('p', { class: 'muted tiny' }, b.src));
      break;
    }
    case 'moment': el = shell(b, b.tday ? `This day in tech · ${b.e.when}` : b.pinned ? 'Fact of the moment' : 'Moment in history', b.tday ? 'calendar-event' : 'hourglass', onDone, h('div', { class: 'bit-year' }, String(b.e.year)), h('p', { class: 'bit-big' }, b.e.title), h('p', { html: md(b.e.text) }), b.e.url ? h('p', { class: 'small' }, h('a', { href: b.e.url, target: '_blank', rel: 'noopener' }, icon('external-link'), ' Read more')) : null); break;
    case 'otd': {
      const p = b.e.pages?.[0];
      el = shell(b, 'On this day', 'calendar-event', onDone, h('div', { class: 'bit-year' }, String(b.e.year)),
        p?.thumbnail ? h('img', { class: 'bit-img', src: p.thumbnail.source, alt: '', loading: 'lazy', onclick: zoomImg }) : null,
        h('p', { class: 'bit-big' }, b.e.text), p ? h('a', { href: p.content_urls?.mobile?.page || p.content_urls?.desktop?.page, target: '_blank', rel: 'noopener', class: 'small' }, icon('external-link'), ` ${p.normalizedtitle || p.title} on Wikipedia`) : null,
        h('p', { class: 'muted tiny' }, 'From Wikipedia’s “On this day”'));
      break;
    }
    case 'wiki': {
      // An in-app brief written for this card; Wikipedia stays one tap away for anyone who wants the full article.
      const img = h('div', { class: 'bit-img-wrap' }), body = h('div', { class: 'wb' }, h('p', { class: 'bit-extract muted' }, 'Loading…')), title = h('p', { class: 'bit-big' }, b.w.t.replace(/_/g, ' '));
      const link = h('a', { href: `https://en.wikipedia.org/wiki/${encodeURIComponent(b.w.t)}`, target: '_blank', rel: 'noopener', class: 'small wb-wiki' }, icon('world'), ' Explore on Wikipedia');
      el = shell(b, 'Rabbit hole', 'world', onDone, img, title, h('p', { class: 'small accent' }, b.w.why), body, link);
      let extract = '';
      const sum = wikiSummary(b.w.t).then(s => {
        if (!s) return;
        title.textContent = s.title; extract = s.extract || '';
        if (s.thumbnail?.source) img.append(h('img', { class: 'bit-img', src: s.thumbnail.source, alt: s.title || '', loading: 'lazy', onclick: zoomImg }));
      });
      C.wikiBrief(b.w).then(async br => {
        if (br) { body.replaceChildren(...briefNodes(br, () => openReader(el))); return; }
        await sum; body.replaceChildren(extract ? h('p', { class: 'bit-extract' }, extract) : '');
      }).catch(() => body.replaceChildren());
      break;
    }
    case 'article': el = shell(b, b.a.kind || 'Fresh read', b.a.kind === 'Word of the day' ? 'speakerphone' : 'news', onDone, b.a.image ? h('img', { class: 'bit-img', src: b.a.image, alt: b.a.title || '', loading: 'lazy', title: 'Tap to view full screen', onclick: zoomImg }) : null,
      h('p', { class: 'bit-big' }, b.a.title), b.a.kind === 'Word of the day' ? h('div', { class: 'wd' }, ...wordNodes(wordParts(b.a))) : (cleanText(b.a)) ? h('p', { class: 'small' }, cleanText(b.a)) : null, b.a.cut && b.a.text ? h('p', { class: 'muted tiny bit-cut' }, icon('arrow-right'), ` The rest is on ${b.a.source}.`) : null, b.a.note ? h('p', { class: 'muted tiny bit-note' }, icon(b.a.kind === 'Trending on Wikipedia' ? 'trending-up' : 'info-circle'), ' ', b.a.note) : null, b.a.audio ? h('audio', { controls: true, preload: 'none', src: b.a.audio, class: 'bit-audio' }) : null,
      h('a', { class: 'btn', href: b.a.url, target: '_blank', rel: 'noopener' }, icon('external-link'), `Read on ${b.a.source}`), aboutSource(b.a)); break;
    case 'long': { // a hand-picked long read: what it is, why it is worth an evening, what you take away
      const l = b.l;
      el = shell(b, 'Long read', 'book-2', onDone, h('p', { class: 'muted small' }, [l.by, l.source, l.year].filter(Boolean).join(' · ')), h('p', { class: 'bit-big' }, l.title),
        h('p', { class: 'small lr-hook' }, l.hook),
        l.why ? h('div', { class: 'lr-sec' }, h('h4', {}, icon('star'), 'Why it’s worth it'), h('p', { class: 'small' }, l.why)) : null,
        l.take?.length ? h('div', { class: 'lr-sec' }, h('h4', {}, icon('bulb'), 'What you’ll take away'), h('ul', { class: 'small' }, l.take.map(t => h('li', {}, t)))) : null,
        h('a', { class: 'btn primary', href: l.url, target: '_blank', rel: 'noopener' }, icon('book'), `Read it${l.mins ? ` · about ${l.mins} min` : ''}`));
      break;
    }
    case 'note': {
      const flag = h('button', { class: 'btn ghost small', onclick: () => { const f = JSON.parse(localStorage.getItem('pp.flagged') || '[]'); f.push(b.id); localStorage.setItem('pp.flagged', JSON.stringify(f)); toast('Thanks, it will not show again'); el.remove(); } }, icon('flag'), 'Report wrong');
      const paras = (b.n.body || '').split(String.fromCharCode(10)).map(t => t.trim()).filter(Boolean);
      el = shell(b, b.n.kind || 'Fresh bit', 'sparkles', onDone, h('p', { class: 'bit-big' }, b.n.title), ...paras.map(t => h('p', { class: 'small', html: md(t) })),
        b.n.source?.url ? h('a', { class: 'btn small', href: b.n.source.url, target: '_blank', rel: 'noopener' }, icon('external-link'), 'Source: ' + (b.n.source.title || 'read more')) : null,
        h('p', { class: 'muted tiny' }, 'AI-written. ', flag)); break;
    }
    case 'paper': el = shell(b, 'Landmark paper', 'file-text', onDone, h('p', { class: 'muted small' }, `${b.p.year} · ${b.p.authors}`), h('p', { class: 'bit-big' }, b.p.title), h('p', { html: md(b.p.hook) }),
      h('a', { class: 'btn primary', href: `#/paper/${b.p.id}` }, icon('book'), b.p.demo ? 'Read and play the demo' : 'Read the story')); break;
    case 'case': el = shell(b, 'Unsolved mystery', 'fingerprint', onDone, h('p', { class: 'muted small' }, b.x.date), h('p', { class: 'bit-big' }, b.x.title), h('p', { html: md(b.x.hook) }),
      h('a', { class: 'btn primary', href: `#/case/${b.x.id}` }, icon('search'), store.isDone('inv:' + b.x.id) ? 'Revisit the case' : 'Can you solve it?')); break;
    case 'toy': el = shell(b, 'Toy', 'hand-click', onDone, h('p', { class: 'bit-big' }, b.t.title), h('p', { html: md(b.t.hook) }), h('a', { class: 'btn primary', href: `#/toy/${b.t.id}` }, icon('player-play'), 'Play')); break;
    case 'story': el = storyBit(b, onDone); break;
    case 'myth': case 'why': case 'place': case 'chart': case 'quake': el = revealBit(b, onDone); break;
    case 'gstory': el = storyBit({ ...b, x: b.x }, onDone, true); break;
    case 'video': {
      const poster = h('button', { class: 'video-poster bit-video', 'aria-label': 'Play ' + b.v.title, onclick: async () => {
        const { openPlayer } = await import('../player.js');
        const items = [...poster.closest('.bits-feed').querySelectorAll('button.bit-video')];
        const i = items.indexOf(poster), list = items.slice(i);
        openPlayer(list.map(x => x._b.v), 0, { title: 'Bits', maxMins: 30, onWatched: j => { const art = list[j]?.closest('.bit'); art?._finish ? art._finish() : completeBit(list[j]._b.id, true, list[j]._b.field); } });
      } }, h('img', { src: `https://i.ytimg.com/vi/${b.v.yt}/mqdefault.jpg`, alt: '', loading: 'lazy' }), h('span', { class: 'play' }, icon('player-play')));
      poster._b = b;
      el = shell(b, b.tag || 'Watch', 'player-play', onDone, h('div', { class: 'video-frame' }, poster), h('p', { class: 'bit-big' }, b.v.title),
        h('p', { class: 'muted small' }, [b.v.by, b.v.mins ? `${b.v.mins} min` : ''].filter(Boolean).join(' · ')), b.v.why ? h('p', { class: 'small' }, b.v.why) : null,
        !b.v.why && b.v.about ? aboutSource({ source: b.v.by, about: b.v.about }) : null);
      break;
    }
    default: el = h('div');
  }
  return el;
}

// A swipeable mini-story: slides, optional video, then a one-tap check.
function storyBit(b, onDone, ai) {
  const x = b.x; let i = 0;
  const slideBox = h('div', { class: 'story-slide', 'data-nolisten': '' }), dots = h('div', { class: 'story-dots' });
  const end = h('div', { class: 'stack', hidden: true });
  const draw = () => {
    const sl = x.slides[i];
    slideBox.replaceChildren(h('h3', {}, sl.h), h('p', { html: md(sl.text) }));
    slideBox.classList.remove('in'); void slideBox.offsetWidth; slideBox.classList.add('in');
    dots.replaceChildren(...x.slides.map((_, k) => h('span', { class: k === i ? 'on' : '' })));
    end.hidden = i < x.slides.length - 1;
  };
  const go = d => { const n = i + d; if (n < 0 || n >= x.slides.length) return; i = n; sfx.tap(); draw(); };
  let x0 = null;
  slideBox.addEventListener('pointerdown', e => { x0 = e.clientX; });
  slideBox.addEventListener('pointerup', e => { if (x0 == null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1); else go(1); });
  const el = shell(b, x.kind === 'Investigation' ? 'Investigation' : x.kind === 'Object story' ? 'Object story' : 'Story', x.kind === 'Investigation' ? 'fingerprint' : x.kind === 'Object story' ? 'box' : 'slideshow', onDone,
    h('p', { class: 'muted small' }, x.date), h('p', { class: 'bit-big' }, x.title), h('p', { class: 'small', html: md(x.hook) }),
    // Read aloud reads the whole story, not just the slide on screen: a copy of every slide that only it sees.
    h('div', { class: 'ra-only', 'aria-hidden': 'true' }, ...x.slides.map(sl => [h('h3', {}, sl.h), h('p', { html: md(sl.text) })]), x.why ? h('p', { html: md(x.why) }) : null),
    slideBox, h('div', { class: 'row between' }, h('button', { class: 'btn small', 'aria-label': 'Previous slide', onclick: () => go(-1) }, icon('chevron-left')), dots, h('button', { class: 'btn small', 'aria-label': 'Next slide', onclick: () => go(1) }, icon('chevron-right'))),
    end);
  end.append(h('p', { class: 'small accent', html: md(x.why || '') }));
  if (ai) end.append(h('p', { class: 'muted tiny' }, 'AI-written. ', h('button', { class: 'btn ghost small', onclick: () => { const f = JSON.parse(localStorage.getItem('pp.flagged') || '[]'); f.push(b.id); localStorage.setItem('pp.flagged', JSON.stringify(f)); toast('Thanks, it will not show again'); el.remove(); } }, icon('flag'), 'Report wrong')));
  if (x.watch) end.append(h('button', { class: 'btn', onclick: async () => { const { openPlayer } = await import('../player.js'); openPlayer([x.watch], 0, { title: x.title }); } }, icon('player-play'), `Watch: ${x.watch.title}`));
  if (x.q) end.append(...quiz(x.q, x.options, x.answer, '', () => el._finish()));
  if (x.sources?.length) end.append(h('p', { class: 'muted tiny' }, 'Sources: ', x.sources.map((s, k) => [k ? ' · ' : '', h('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.title)])));
  draw();
  return el;
}

const wikiCache = new Map();
function wikiSummary(t) {
  if (wikiCache.has(t)) return wikiCache.get(t);
  const p = fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(t)}`).then(r => r.ok ? r.json() : null).catch(() => null);
  wikiCache.set(t, p);
  return p;
}

// ---------- Reveal cards: Myth or fact?, Why does...?, Where in the world?, Chart of the day, The planet right now ----------
// One shape for all of them, used by Bits (revealBit) and Reels (revealCard): a prompt, an optional picture,
// a question (or a "think first" pause), then the reveal with its source.
const KIND_PREFIX = { myth: 'my:', why: 'wy:', place: 'pl:', chart: 'ch:' };
const kindText = b => { const k = b.k || {}; return [k.claim, k.q, k.think, ...(k.clues || []), ...(k.story || []), ...(k.a || []), ...(k.reveal || []), k.why, k.title].filter(Boolean).join(' '); };
const fmtNum = v => v >= 1e9 ? `${+(v / 1e9).toPrecision(3)} billion` : v >= 1e6 ? `${+(v / 1e6).toPrecision(3)} million` : v.toLocaleString();
function revealOf(b) {
  const k = b.k || {};
  if (b.type === 'myth') return { label: 'Myth or fact?', icon: 'scale', title: k.claim, q: 'Myth or fact?', options: ['Myth', 'Fact'], answer: k.verdict === 'fact' ? 1 : 0,
    why: [`**${k.verdict === 'fact' ? 'Fact' : 'Myth'}.** ${k.story?.[0] || ''}`, ...(k.story || []).slice(1)], source: k.source };
  if (b.type === 'why') return { label: 'Why does...?', icon: 'bulb', title: k.q, lead: k.think ? [`*Think first:* ${k.think}`] : [], cta: 'Show the answer', why: k.a || [], source: k.source };
  if (b.type === 'place') return { label: 'Where in the world?', icon: 'map-pin', title: 'Where in the world?', lead: k.clues || [], list: true, q: 'Which country is it?', options: k.options, answer: k.answer,
    why: [`It's **${k.name}**.`, ...(k.reveal || [])], pic: k.iso ? { src: `https://flagcdn.com/w320/${k.iso}.png`, alt: `Flag of ${k.name}` } : null, source: k.source };
  if (b.type === 'chart') return { label: 'Chart of the day', icon: 'chart-line', title: k.title, visual: () => chartNode(k), q: k.q, options: k.options, answer: k.answer, why: [k.why], source: k.source };
  if (b.type === 'quake') return { label: 'The planet right now', icon: 'world', title: 'Earthquakes in the last 24 hours', lead: ['Seismometers around the world record every tremor. How many earthquakes did they log in the last 24 hours?'],
    q: 'Your guess?', options: k.options, answer: k.answer, why: k.why, source: { title: 'USGS: live earthquake map', url: 'https://earthquake.usgs.gov/earthquakes/map/' } };
  return { label: 'Bit', icon: 'point', why: [] };
}
// A small line chart. The line stops at the cut until reveal() draws the rest.
function chartNode(k) {
  const P = k.points || [], W = 320, H = 170, L = 8, R = 8, T = 22, B = 22;
  const x0 = P[0][0], x1 = P[P.length - 1][0], tv = v => k.log ? Math.log10(v) : v;
  const lo = k.log ? Math.floor(tv(Math.min(...P.map(p => p[1])))) : 0, hi = Math.max(...P.map(p => tv(p[1]))) * (k.log ? 1.04 : 1.1);
  const X = y => L + (y - x0) / (x1 - x0) * (W - L - R), Y = v => T + (1 - (tv(v) - lo) / (hi - lo)) * (H - T - B);
  const cut = Math.min(k.cut ?? P.length - 1, P.length - 1), pts = a => a.map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ');
  const dot = (p, cls) => `<circle class="${cls}" cx="${X(p[0]).toFixed(1)}" cy="${Y(p[1]).toFixed(1)}" r="3.2"/>`;
  const lbl = (p, cls, anchor) => `<text class="${cls}" x="${X(p[0]).toFixed(1)}" y="${(Y(p[1]) - 8).toFixed(1)}" text-anchor="${anchor}">${fmtNum(p[1])}</text>`;
  const el = h('div', { class: 'kx-chart', role: 'img', 'aria-label': `Line chart: ${k.title}, in ${k.unit}` });
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
    <line class="kx-axis" x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}"/>
    <rect class="kx-fog" x="${X(P[cut][0]).toFixed(1)}" y="${T - 14}" width="${(W - R - X(P[cut][0])).toFixed(1)}" height="${H - T - B + 14}"/>
    <text class="kx-qmark" x="${((X(P[cut][0]) + W - R) / 2).toFixed(1)}" y="${(H / 2 + 8).toFixed(1)}" text-anchor="middle">?</text>
    <polyline class="kx-line" points="${pts(P.slice(0, cut + 1))}"/>
    <polyline class="kx-line kx-rest" points="${pts(P.slice(cut))}"/>
    ${P.slice(0, cut + 1).map(p => dot(p, 'kx-dot')).join('')}${P.slice(cut + 1).map(p => dot(p, 'kx-dot kx-rest')).join('')}
    ${lbl(P[cut], 'kx-val', cut ? 'middle' : 'start')}${lbl(P[P.length - 1], 'kx-val kx-rest', 'end')}
    <text class="kx-yr" x="${L}" y="${H - 6}">${x0}</text><text class="kx-yr" x="${X(P[cut][0]).toFixed(1)}" y="${H - 6}" text-anchor="middle">${P[cut][0]}</text><text class="kx-yr kx-rest" x="${W - R}" y="${H - 6}" text-anchor="end">${x1}</text>
  </svg><p class="muted tiny kx-unit">${k.unit}${k.log ? ' (each step up is ten times more)' : ''}</p>`;
  el.reveal = () => el.classList.add('shown');
  return el;
}
// The planet right now: the last 24 hours of earthquakes from the US Geological Survey's live feed (free, no key).
async function planetNow() {
  const d = new Date(), day = d.toISOString().slice(0, 10), key = `pp.quake.${day}T${d.getUTCHours()}`;
  try {
    let q = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (!q) {
      const j = await (await fetch('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson')).json();
      const fs = (j.features || []).filter(f => f?.properties && typeof f.properties.mag === 'number');
      if (fs.length < 5) return [];
      const big = fs.reduce((a, f) => f.properties.mag > a.properties.mag ? f : a);
      q = { count: fs.length, m45: fs.filter(f => f.properties.mag >= 4.5).length, mag: big.properties.mag, place: big.properties.place || 'an unnamed place', felt: big.properties.felt || 0 };
      try { sessionStorage.setItem(key, JSON.stringify(q)); } catch { }
    }
    const round = n => n < 100 ? Math.max(5, Math.round(n / 5) * 5) : n < 1000 ? Math.round(n / 10) * 10 : Math.round(n / 100) * 100;
    const opts = [round(q.count / 8), round(q.count), round(q.count * 6)], at = new Date(day).getUTCDate() % 3;
    const order = [[0, 1, 2], [1, 0, 2], [0, 2, 1]][at].map(i => opts[i]);
    return [{ type: 'quake', id: 'qk:' + day, field: 'physics', k: { options: order.map(n => `About ${n.toLocaleString()}`), answer: order.indexOf(opts[1]),
      why: [`**${q.count.toLocaleString()} earthquakes** were recorded in the last 24 hours. ${q.m45 ? `${q.m45} of them reached magnitude 4.5 or more, strong enough to be felt widely.` : 'None reached magnitude 4.5, a quiet day.'}`,
        `The biggest was magnitude ${q.mag.toFixed(1)}, ${/^\d/.test(q.place) ? '' : 'near '}${q.place}${q.felt ? `, and ${q.felt.toLocaleString()} people reported feeling it` : ''}.`,
        'Most are tiny tremors only instruments notice. They cluster where tectonic plates grind past each other, like the Pacific Ring of Fire. Each step up in magnitude means about 32 times more energy released.'] } }];
  } catch { return []; }
}
function revealBit(b, onDone) {
  const r = revealOf(b); let el;
  const vis = r.visual?.(), pic = r.pic ? h('img', { class: 'kx-flag', src: r.pic.src, alt: r.pic.alt, loading: 'lazy' }) : null;
  const after = h('div', { class: 'kx-after', hidden: true }, pic, ...r.why.filter(Boolean).map(t => h('p', { class: 'small', html: md(t) })),
    r.source?.url ? h('a', { class: 'small', href: r.source.url, target: '_blank', rel: 'noopener' }, icon('external-link'), ' ', r.source.title || 'Source') : null);
  const show = () => { if (!after.hidden) return; vis?.reveal?.(); after.hidden = false; el._finish(); };
  const lead = r.lead?.length ? (r.list ? h('ol', { class: 'kx-clues' }, r.lead.map(t => h('li', { html: md(t) }))) : r.lead.map(t => h('p', { class: 'small muted', html: md(t) }))) : null;
  const ask = r.options ? quiz(r.q, r.options, r.answer, '', show) : [h('button', { class: 'btn primary', onclick: e => { e.currentTarget.remove(); sfx.tap(); show(); } }, icon('bulb'), r.cta || 'Show the answer')];
  el = shell(b, r.label, r.icon, onDone, r.title ? h('p', { class: 'bit-big' }, r.title) : null, lead, vis, ...ask, after);
  return el;
}

// ---------- Shared with Reels (#/reels): same pool, schedule, saves, topics and mood ----------
export const bitsPool = () => pool();
export const extras = async () => (await Promise.all([onThisDay(), wikiToday(), planetNow()])).flat();
export function setSharedTopics(arr) { topics = new Set((arr || []).filter(f => FIELDS[f])); }
export const getMood = () => mood;
export function setSharedMood(m) { mood = m || ''; m ? sessionStorage.setItem('pp.mood', m) : sessionStorage.removeItem('pp.mood'); musicMood(); }
export const topicOk = b => byTopic(b);
export const moodOk = b => byMood(b);
export { revealOf, chartNode, wordParts, wordNodes, arrange, stateOf, isDue, noteSeen, forgotBit, render, wikiSummary, randomVideos, cleanText, estSecs, goalOf, celebrate, openReader, cardSheet, PINS };
