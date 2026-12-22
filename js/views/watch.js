// Watch (#/watch): a YouTube-style home that learns from you, built only from videos that are not in the tracks.
// Videos come from data/videos.json (nightly: library channels + Gemini-guided discovery, tagged with a worth-it
// category and score), the weekly feed, the channels you add here and your searches (YouTube Data API, js/keys.js).
// Ranking runs on this device from what you finish, skip, save or hide. Nothing about your viewing leaves the browser.
import { h, icon, toast, fmtMins, FIELDS } from '../util.js';
import { store } from '../store.js';
import * as C from '../content.js';
import { youtubeKeys } from '../keys.js';
import { videoSkip, videoTitle, channelName } from '../clean.js';

// ---------- State (localStorage pp.watch) ----------
const KEY = 'pp.watch';
const S0 = { later: [], hidden: [], lessCh: [], lessCat: [], known: {}, done: {}, skipped: {}, chans: [], explore: 0.35, week: {}, searches: { d: '', n: 0 }, mins: 0 };
export const W = () => { try { return { ...S0, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...S0 }; } };
const setW = f => { const s = W(); f(s); localStorage.setItem(KEY, JSON.stringify(s)); };
const today = () => new Date().toISOString().slice(0, 10);
const weekKey = () => { const d = new Date(); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };

export const CATS = { career: ['briefcase', 'Career'], perspicacity: ['bulb', 'Perspicacity'], fun: ['mood-smile', 'Fun'], life: ['heart', 'Interesting lives'], conversations: ['messages', 'Conversations'], general: ['world', 'General'] };
// What a video is about: tagged nightly, or worked out from its field.
export const TOPICS = { security: ['shield-lock', 'Cybersecurity'], world: ['world-cog', 'How the world works'], investigations: ['search', 'Investigations'], defense: ['shield-half', 'Defense'], tech: ['cpu', 'Tech & AI'], science: ['atom', 'Science'], space: ['rocket', 'Space'], history: ['hourglass', 'History'], money: ['coins', 'Money'], business: ['building-store', 'Business'],
  health: ['heartbeat', 'Health'], mind: ['brain', 'Mind'], design: ['tools', 'Making & design'], society: ['users-group', 'Society'], nature: ['leaf', 'Nature'] };
const FIELD_TOPIC = { ai: 'tech', security: 'security', systems: 'tech', cloud: 'tech', hardware: 'tech', robotics: 'tech', physics: 'science', math: 'science', biotech: 'science', energy: 'science',
  space: 'space', history: 'history', finance: 'money', money: 'money', econ: 'money', startups: 'business', health: 'health', mind: 'mind', philosophy: 'mind', design: 'design', ideas: 'society' };
export const topicOf = v => TOPICS[v.topic] ? v.topic : FIELD_TOPIC[v.field] || '';
const LONG = 20; // minutes: longer videos live in Long watch, not in Bits or Reels
const SEARCH_CAP = 30;

// ---------- Videos ----------
let trackIdsP = null;
export function trackIds() {
  return trackIdsP ||= C.tracks().then(ts => { const s = new Set(); for (const t of ts) for (const d of C.trackDays(t)) for (const it of d.items || []) if (it.yt) s.add(it.yt); return s; }).catch(() => new Set());
}
let nightlyP = null;
const nightly = () => nightlyP ||= fetch('data/videos.json').then(r => r.ok ? r.json() : { items: [] }).catch(() => ({ items: [] }));
// Your own channels keep their real titles; the plain rewritten title is only used for new finds.
const norm = v => { const o = { cat: 'general', worth: 6, learn: [], ...v, title: videoTitle(v.title || '', v.by || ''), by: channelName(v.by || '') }; if (o.pick || o.mine) o.honest = ''; return o; };

// Every video the home can show: nightly picks, the weekly feed, your channels, minus track videos and hidden ones.
export async function allVideos() {
  const [n, feed, tracks] = await Promise.all([nightly(), C.feed().catch(() => ({ items: [] })), trackIds()]);
  const s = W(), out = new Map();
  const add = v => { if (!v?.yt || out.has(v.yt) || tracks.has(v.yt) || s.hidden.includes(v.yt)) return; out.set(v.yt, norm(v)); };
  // Only your channels (data/channels.json and the ones you add) and strong discoveries (tagged, 8+/10, 100K+ views).
  for (const c of s.chans) (c.items || []).forEach(v => add({ ...v, mine: true }));
  (n.items || []).filter(v => v.pick).forEach(add);
  (n.items || []).filter(v => !v.pick && v.src === 'discover' && v.honest && v.worth >= 8 && v.views >= 100000).forEach(v => add({ ...v, find: true }));
  void feed;
  return [...out.values()];
}

// ---------- Ranking ----------
// worth-it score + how much you like the channel + categories you've had less of this week + novelty (the explore
// dial) + hidden-gem and evergreen bonuses − what you asked to see less of.
// A steady per-day jitter, so the order doesn't reshuffle on every visit.
const jit = id => { let x = 2166136261; for (const c of id + today()) x = Math.imul(x ^ c.charCodeAt(0), 16777619); return ((x >>> 0) % 1000) / 1000; };
const myTopics = () => { try { return new Set(JSON.parse(localStorage.getItem('pp.topics') || '[]')); } catch { return new Set(); } };
function scorer(s, list) {
  const chFinish = {}, chSeen = new Set(), wk = s.week[weekKey()] || {}, mt = myTopics();
  for (const v of list) if (s.done[v.yt]) { chFinish[v.ch || v.by] = (chFinish[v.ch || v.by] || 0) + 1; chSeen.add(v.ch || v.by); }
  const totalWk = Object.values(wk).reduce((a, b) => a + b, 0) || 1;
  // withWhy: also return the strongest reason, in plain words, for Top picks.
  return (v, withWhy) => {
    const ch = v.ch || v.by, gem = v.views && v.likes && v.views < 400000 && v.likes / v.views > 0.035;
    let x = +v.worth || 6;
    if (!v.honest && !v.mine && !v.pick) x -= 1;                                           // untagged: less sure it's good
    x += Math.min(3, (chFinish[ch] || 0) * 0.8) - Math.min(3, (s.skipped[v.yt] || 0) * 1.5);
    x += (1 - Math.min(1, (wk[v.cat] || 0) / totalWk * 3)) * 0.8;              // balance across categories
    if (!chSeen.has(ch)) x += s.explore * 2;                                  // novelty
    if (gem) x += 0.8;
    if (mt.has(v.field)) x += 1.5;
    if (v.evergreen) x += 0.5; else if (v.published && Date.now() - Date.parse(v.published) > 21 * 864e5) x -= 1.5;
    if (v.mine) x += 1.5; else if (v.pick) x += 1;
    if (s.lessCh.includes(ch)) x -= 5;
    if (s.lessCat.includes(v.cat)) x -= 3;
    if (v.field && s.known[v.field]) x -= Math.min(2.5, s.known[v.field] * 0.6);
    x += jit(v.yt) * (0.4 + s.explore * 1.2);
    if (!withWhy) return x;
    const fresh = v.published && Date.now() - Date.parse(v.published) < 14 * 864e5;
    const why = chFinish[ch] >= 2 ? ['repeat', `You finish ${v.by}’s videos`] : fresh && (v.pick || v.mine) ? ['sparkles', 'New this week'] : mt.has(v.field) ? ['target', `In your topics: ${FIELDS[v.field]?.name || v.field}`] : v.find ? ['compass', 'New find, outside your channels'] : null;
    return { x, why };
  };
}
export async function rankedVideos({ maxMins = LONG } = {}) {
  const s = W(), list = await allVideos(), score = scorer(s, list);
  return list.filter(v => !s.done[v.yt] && (!maxMins || !v.mins || v.mins <= maxMins)).map(v => [score(v), v]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
}

// ---------- YouTube Data API (your channels and search) ----------
const secs = s => { const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(s || ''); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; };
async function yt(path, params) {
  let last;
  for (const key of youtubeKeys()) {
    const r = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams({ ...params, key })}`).catch(() => null);
    if (r?.ok) return r.json();
    last = r ? `YouTube said ${r.status}` : 'Could not reach YouTube';
    if (r && ![403, 429].includes(r.status)) break;
  }
  throw new Error(last || 'No YouTube key');
}
async function details(ids, extra = {}) {
  if (!ids.length) return [];
  const j = await yt('videos', { part: 'snippet,contentDetails,statistics', id: ids.slice(0, 50).join(',') });
  return (j.items || []).map(v => ({ yt: v.id, title: v.snippet.title, by: v.snippet.channelTitle, ch: v.snippet.channelId, mins: Math.max(1, Math.round(secs(v.contentDetails.duration) / 60)),
    secs: secs(v.contentDetails.duration), views: +v.statistics?.viewCount || 0, likes: +v.statistics?.likeCount || 0, published: v.snippet.publishedAt, ...extra }))
    .filter(v => v.secs >= 90 && !/#shorts/i.test(v.title)).map(({ secs: _, ...v }) => v);
}
// A channel from a link (youtube.com/@name, /channel/UC…, /c/name) or a bare @handle.
function parseChannel(text) {
  const t = String(text || '').trim();
  const id = t.match(/(UC[\w-]{22})/)?.[1];
  if (id) return { id };
  const handle = t.match(/@([\w.-]{3,})/)?.[1] || (/^[\w.-]{3,}$/.test(t) ? t : null);
  return handle ? { forHandle: '@' + handle } : null;
}
async function fetchChannel(c) {
  const j = await yt('channels', { part: 'snippet,contentDetails', ...(c.id ? { id: c.id } : { forHandle: c.forHandle }) });
  const ch = j.items?.[0]; if (!ch) throw new Error('No channel found for that link');
  const up = await yt('playlistItems', { part: 'contentDetails', playlistId: ch.contentDetails.relatedPlaylists.uploads, maxResults: 15 });
  const items = await details((up.items || []).map(i => i.contentDetails.videoId), { src: 'mine' });
  return { id: ch.id, title: ch.snippet.title, thumb: ch.snippet.thumbnails?.default?.url || '', fetched: Date.now(), items };
}
export async function addChannel(text) {
  const c = parseChannel(text); if (!c) throw new Error('Paste a channel link or an @handle');
  const got = await fetchChannel(c);
  setW(s => { s.chans = [got, ...s.chans.filter(x => x.id !== got.id)]; s.lessCh = s.lessCh.filter(x => x !== got.id && x !== got.title); });
  return got;
}
async function refreshChannels() {
  const stale = W().chans.filter(c => Date.now() - (c.fetched || 0) > 6 * 3600e3).slice(0, 8);
  for (const c of stale) { try { const got = await fetchChannel({ id: c.id }); setW(s => { s.chans = s.chans.map(x => x.id === got.id ? got : x); }); } catch { } }
  return stale.length;
}
async function search(q) {
  const s = W(), d = today(), n = s.searches.d === d ? s.searches.n : 0;
  if (n >= SEARCH_CAP) throw new Error(`That's today's ${SEARCH_CAP} searches. More tomorrow.`);
  setW(x => { x.searches = { d, n: n + 1 }; });
  const j = await yt('search', { part: 'id', type: 'video', q, maxResults: 20, videoEmbeddable: 'true', safeSearch: 'moderate', relevanceLanguage: 'en' });
  const tracks = await trackIds();
  return (await details((j.items || []).map(i => i.id.videoId), { src: 'search', cat: 'general', worth: 6 })).filter(v => !tracks.has(v.yt)).map(norm);
}

// ---------- Playing, finishing, checking ----------
const resumeAt = v => +(store.get().video?.[v.yt] || 0);
async function play(list, i, track = false) {
  // Track videos play as part of their track: days get ticked and the next one follows by itself.
  if (track) { const v = list[i], { playTrack } = await import('../trackplay.js'); return playTrack(v.track, v.key, v.item, { onClose: () => document.querySelector('.wt-body')?.dispatchEvent(new Event('redraw')) }); }
  const { openPlayer } = await import('../player.js');
  openPlayer(list.map(v => ({ yt: v.yt, title: v.honest || v.title, by: v.by, mins: v.mins })), i, {
    onWatched: k => { const v = list[k]; if (!v) return; finished(v); if (v.q) setTimeout(() => checkCard(v), 400); },
    onSkipped: k => { const v = list[k]; if (v) setW(s => { s.skipped[v.yt] = (s.skipped[v.yt] || 0) + 1; }); },
  });
}
function finished(v) {
  setW(s => { s.done[v.yt] = Date.now(); const wk = (s.week[weekKey()] ||= {}); wk[v.cat] = (wk[v.cat] || 0) + (v.mins || 5); s.later = s.later.filter(x => x !== v.yt); });
  store.update(s => { s.xp += 3; });
}
// The after-video check: one question; a right answer is worth XP.
function checkCard(v) {
  document.querySelector('.wt-check')?.remove();
  const q = v.q, box = h('div', { class: 'wt-check card', role: 'dialog', 'aria-label': 'Quick check' });
  const opts = h('div', { class: 'stack tight' }, q.options.map((o, j) => h('button', { class: 'btn opt', onclick: () => {
    const right = j === q.answer; [...opts.children].forEach((b, k) => { b.disabled = true; b.classList.toggle('ok', k === q.answer); b.classList.toggle('bad', k === j && !right); });
    if (right) { store.update(s => { s.xp += 5; }); toast('Right, +5 XP'); }
    setTimeout(() => box.remove(), right ? 1400 : 2600);
  } }, o)));
  box.append(h('div', { class: 'row between' }, h('span', { class: 'wt-kicker' }, icon('checks'), 'Quick check'), h('button', { class: 'btn ghost small', 'aria-label': 'Close', onclick: () => box.remove() }, icon('x'))),
    h('p', { class: 'wt-check-q' }, q.q), opts);
  document.body.append(box);
}

// ---------- Cards and rows ----------
const fmtViews = n => !n ? '' : n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M views` : n >= 1e3 ? `${Math.round(n / 1e3)}K views` : `${n} views`;
// opts.why: a reason line (Top picks); opts.day: a track day label; opts.track: track videos have no taste menu.
function card(v, list, i, redraw, opts = {}) {
  const s = W(), pos = resumeAt(v), pct = v.mins && pos > 20 ? Math.min(100, pos / (v.mins * 60) * 100) : 0;
  const [cic, cname] = CATS[v.cat] || CATS.general, tp = TOPICS[topicOf(v)];
  const more = opts.track ? null : h('button', { class: 'wt-more', 'aria-label': 'More for this video', 'aria-haspopup': 'dialog', onclick: e => { e.stopPropagation(); menu(more, v, redraw); } }, icon('dots-vertical'));
  return h('article', { class: 'wt-card' + (opts.done ? ' done' : ''), role: 'listitem' },
    h('button', { class: 'wt-thumb', 'aria-label': 'Play ' + (v.honest || v.title), onclick: () => play(list, i, opts.track) },
      h('img', { src: `https://i.ytimg.com/vi/${v.yt}/mqdefault.jpg`, alt: '', loading: 'lazy', decoding: 'async' }),
      v.mins ? h('span', { class: 'wt-dur' }, fmtMins(v.mins)) : null,
      opts.done ? h('span', { class: 'wt-flag', title: 'Watched' }, icon('check')) : s.later.includes(v.yt) ? h('span', { class: 'wt-flag', title: 'In Watch later' }, icon('clock')) : null,
      pct ? h('span', { class: 'wt-prog', style: { width: pct + '%' } }) : null),
    h('div', { class: 'wt-meta' },
      h('div', { class: 'wt-title-row' }, h('h3', { class: 'wt-title', title: v.title }, v.honest || v.title), more),
      h('p', { class: 'wt-sub' }, [v.by, fmtViews(v.views)].filter(Boolean).join(' · ')),
      opts.why ? h('p', { class: 'wt-why' }, icon(opts.why[0]), h('span', {}, opts.why[1])) : null,
      opts.day ? h('p', { class: 'wt-tags' }, h('span', { class: 'wt-cat' }, icon('route'), opts.day))
        : opts.why ? null : h('p', { class: 'wt-tags' }, h('span', { class: 'wt-cat' }, icon(cic), cname), tp ? h('span', { class: 'wt-cat soft' }, icon(tp[0]), tp[1]) : null, v.worth >= 8 ? h('span', { class: 'wt-worth' }, icon('star'), 'Worth it') : null)));
}
function menu(anchor, v, redraw) {
  import('./bits.js').then(({ popSheet }) => {
    const s = W(), later = s.later.includes(v.yt);
    const item = (ic, label, fn) => h('button', { class: 'menu-item', onclick: () => { close(); fn(); redraw(); } }, icon(ic), h('span', {}, label));
    const info = v.learn?.length ? h('div', { class: 'wt-learn' }, h('p', { class: 'wt-kicker' }, 'What you’ll get'), h('ul', {}, v.learn.map(l => h('li', {}, l))), v.skip ? h('p', { class: 'muted small' }, v.skip) : null) : null;
    const body = h('div', {}, info,
      item(later ? 'clock-off' : 'clock', later ? 'Remove from Watch later' : 'Watch later', () => setW(x => { x.later = later ? x.later.filter(y => y !== v.yt) : [v.yt, ...x.later]; })),
      item('check', 'Already know this', () => { setW(x => { x.hidden.push(v.yt); if (v.field) x.known[v.field] = (x.known[v.field] || 0) + 1; }); toast('Got it: fewer basics on this'); }),
      item('eye-off', 'Not interested', () => { setW(x => { x.hidden.push(v.yt); }); toast('Hidden'); }),
      item('user-minus', `Less from ${v.by || 'this channel'}`, () => { setW(x => { x.lessCh.push(v.ch || v.by); }); toast('You’ll see less from them'); }),
      item('category-minus', `Less like this (${(CATS[v.cat] || CATS.general)[1]})`, () => { setW(x => { x.lessCat.push(v.cat); }); toast('Noted'); }),
      h('a', { class: 'menu-item', href: `https://www.youtube.com/watch?v=${v.yt}`, target: '_blank', rel: 'noopener' }, icon('brand-youtube'), h('span', {}, 'Open on YouTube')));
    const close = popSheet(anchor, body, 'Video options');
  });
}
// Sideways strips: arrow buttons at the edges (shown only when there is more that way) and, for the category bar,
// the mouse wheel scrolls it sideways. Touch and trackpads scroll natively.
function sideScroll(el, cls, wheel = false) {
  const btn = (dir, ic, label) => h('button', { class: 'wt-arrow ' + dir, type: 'button', 'aria-label': label, tabindex: '-1',
    onclick: () => el.scrollBy({ left: (dir === 'next' ? 1 : -1) * Math.max(200, el.clientWidth * 0.8), behavior: 'smooth' }) }, icon(ic));
  const prev = btn('prev', 'chevron-left', 'Scroll left'), next = btn('next', 'chevron-right', 'Scroll right');
  const wrap = h('div', { class: 'wt-hs ' + cls }, prev, el, next);
  const sync = () => { const max = el.scrollWidth - el.clientWidth - 2; prev.hidden = el.scrollLeft <= 2; next.hidden = el.scrollLeft >= max; };
  el.addEventListener('scroll', sync, { passive: true });
  new ResizeObserver(sync).observe(el);
  if (wheel) el.addEventListener('wheel', e => {
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || el.scrollWidth <= el.clientWidth) return;
    const before = el.scrollLeft; el.scrollLeft += e.deltaY; if (el.scrollLeft !== before) e.preventDefault();
  }, { passive: false });
  requestAnimationFrame(sync);
  return wrap;
}
// A row: a sideways shelf with an optional "See all" that opens the matching tab.
function row(title, ic, list, redraw, { sub = '', empty = '', all = null, link = null, cardOpts = () => ({}) } = {}) {
  if (!list.length && !empty) return null;
  const more = all ? h('button', { class: 'wt-seeall', onclick: all }, 'See all', icon('chevron-right')) : link ? h('a', { class: 'wt-seeall', href: link[0] }, link[1], icon('chevron-right')) : null;
  return h('section', { class: 'wt-row' },
    h('div', { class: 'wt-row-head' }, h('h2', { class: 'wt-row-title' }, icon(ic), title), sub ? h('span', { class: 'wt-row-sub' }, sub) : null, more),
    list.length ? sideScroll(h('div', { class: 'wt-shelf', role: 'list' }, list.map((v, i) => card(v, list, i, redraw, cardOpts(v, i)))), 'wt-hs-shelf') : h('p', { class: 'muted small wt-empty' }, empty));
}
function grid(list, redraw, cardOpts = () => ({}), cls = '') {
  return h('div', { class: 'wt-grid ' + cls, role: 'list' }, list.map((v, i) => card(v, list, i, redraw, cardOpts(v, i))));
}

// Top picks: only tagged, high-value videos; at most 2 per channel and 3 per category, each with its reason.
async function topPicks(n = 8, fits = () => true) {
  const s = W(), list = await allVideos(), sc = scorer(s, list), seenCh = {}, seenCat = {}, out = [];
  const pool = list.filter(v => !s.done[v.yt] && fits(v) && (!v.mins || v.mins <= (v.pick ? 60 : 45))).map(v => [sc(v, true), v]).sort((a, b) => (!!b[1].find === !!a[1].find ? b[0].x - a[0].x : a[1].find ? 1 : -1));
  for (const [r, v] of pool) {
    const ch = v.ch || v.by;
    if ((seenCh[ch] || 0) >= 2) continue;
    seenCh[ch] = (seenCh[ch] || 0) + 1; seenCat[v.cat] = (seenCat[v.cat] || 0) + 1;
    out.push({ v, why: r.why }); if (out.length >= n) break;
  }
  return out;
}

// One shelf per channel you follow, best and newest first; the channels you watch most come first.
function chanRows(list, take, redraw) {
  const by = new Map();
  for (const v of list) if (v.pick || v.mine) { const k = v.ch || v.by; if (!by.has(k)) by.set(k, []); by.get(k).push(v); }
  const s = W(), score = l => l.filter(v => s.done[v.yt]).length * 3 + l.length * 0.1;
  return [...by.values()].sort((a, b) => score(b) - score(a)).map(l => {
    const vids = [...l].sort((a, b) => (b.published || '').localeCompare(a.published || ''));
    return row(l[0].by, 'user-circle', take(vids, 14), redraw);
  });
}

// ---------- The view ----------
export async function watchView(root) {
  root.classList.add('wt-view');
  let tab = sessionStorage.getItem('pp.watch.tab') === 'tracks' ? 'tracks' : 'discover';
  let cat = sessionStorage.getItem('pp.watch.cat') || 'for', shown = 24, results = null;
  const seg = h('div', { class: 'wt-seg', role: 'tablist', 'aria-label': 'Watch' });
  const head = h('header', { class: 'wt-head' }, h('h1', {}, 'Watch'), seg);
  const panel = h('div', { class: 'wt-panel' });
  root.append(head, panel);
  const drawSeg = () => seg.replaceChildren(...[['discover', 'sparkles', 'Discover'], ['tracks', 'route', 'From your tracks']].map(([k, ic, label]) =>
    h('button', { class: 'wt-seg-btn' + (k === tab ? ' on' : ''), role: 'tab', 'aria-selected': String(k === tab), onclick: () => { if (k === tab) return; tab = k; sessionStorage.setItem('pp.watch.tab', k); drawSeg(); show(); } }, icon(ic), h('span', {}, label))));

  // ----- Discover -----
  const s0 = W();
  const dial = h('input', { type: 'range', min: 0, max: 100, value: Math.round(s0.explore * 100), class: 'wt-dial', 'aria-label': 'Explore: from more of what you like to surprise me',
    onchange: e => { setW(s => { s.explore = +e.target.value / 100; }); draw(); } });
  // Length filter: every row and tab shows only videos up to the length you pick. Tap the active one again for any length.
  let lenCap = +sessionStorage.getItem('pp.watch.len') || 0;
  const fits = v => !lenCap || (v.mins > 0 && v.mins <= lenCap);
  const budget = h('div', { class: 'wt-budget', role: 'group', 'aria-label': 'Show videos up to this length' });
  const drawLen = () => budget.replaceChildren(h('span', { class: 'wt-label' }, icon('hourglass'), 'Length'),
    ...[[0, 'Any'], [5, 'Up to 5 min'], [15, 'Up to 15 min'], [30, 'Up to 30 min'], [60, 'Up to 1 hour']].map(([m, label]) =>
      h('button', { class: 'chip-btn' + (lenCap === m ? ' on' : ''), 'aria-pressed': String(lenCap === m), onclick: () => { lenCap = lenCap === m ? 0 : m; sessionStorage.setItem('pp.watch.len', String(lenCap)); drawLen(); shown = 24; draw(); } }, label)));
  drawLen();
  const sIn = h('input', { type: 'search', placeholder: 'Search YouTube (no Shorts, no track videos)', 'aria-label': 'Search YouTube', enterkeyhint: 'search' });
  const sForm = h('form', { class: 'wt-search', onsubmit: async e => {
    e.preventDefault(); const q = sIn.value.trim(); if (!q) { results = null; return draw(); }
    try { results = { q, items: await search(q) }; setCat('for'); } catch (err) { toast(err.message); }
  } }, icon('search'), sIn, h('button', { class: 'btn small primary', type: 'submit' }, 'Search'));
  const tools = h('div', { class: 'wt-tools' }, sForm, h('div', { class: 'wt-controls' }, budget,
    h('label', { class: 'wt-explore' }, h('span', { class: 'wt-label' }, icon('compass'), 'Comfort'), dial, h('span', { class: 'wt-label' }, 'Surprise me'))));
  const tabs = h('div', { class: 'wt-tabs', role: 'tablist', 'aria-label': 'Categories' });
  const body = h('div', { class: 'wt-body' });
  const discover = h('div', { class: 'wt-discover' }, tools, sideScroll(tabs, 'wt-tabbar', true), body);
  const setCat = k => { cat = k; shown = 24; sessionStorage.setItem('pp.watch.cat', k); draw(); if (tabs.getBoundingClientRect().top < 0) tabs.parentElement.scrollIntoView({ block: 'start' }); };
  const TABS = () => { const s = W(); return [['for', 'sparkles', 'For you'], ...(s.later.length ? [['later', 'clock', 'Watch later']] : []), ...Object.entries(CATS).map(([k, [ic, n]]) => [k, ic, n]), ...Object.entries(TOPICS).map(([k, [ic, n]]) => ['t:' + k, ic, n]), ['long', 'armchair', 'Long watch']]; };
  const drawTabs = () => {
    const ts = TABS(); if (!ts.some(t => t[0] === cat)) cat = 'for';
    tabs.replaceChildren(...ts.map(([k, ic, label]) => h('button', { class: 'wt-tab' + (k === cat ? ' on' : ''), role: 'tab', 'aria-selected': String(k === cat), onclick: () => setCat(k) }, icon(ic), h('span', {}, label))));
    requestAnimationFrame(() => { const on = tabs.querySelector('.on'); if (on && (on.offsetLeft < tabs.scrollLeft || on.offsetLeft + on.offsetWidth > tabs.scrollLeft + tabs.clientWidth)) tabs.scrollLeft = on.offsetLeft - 16; });
  };

  async function draw() {
    if (tab !== 'discover') return;
    drawTabs();
    const s = W(), all = (await allVideos()).filter(fits), ranked = (await rankedVideos({ maxMins: 0 })).filter(fits), redraw = () => draw();
    const short = ranked.filter(v => !v.mins || v.mins <= LONG);
    if (cat !== 'for') {
      const list = cat === 'later' ? s.later.map(id => all.find(v => v.yt === id)).filter(Boolean)
        : cat === 'long' ? ranked.filter(v => v.mins > LONG)
        : cat.startsWith('t:') ? ranked.filter(v => topicOf(v) === cat.slice(2)) : ranked.filter(v => v.cat === cat);
      const [ic, name] = (TABS().find(t => t[0] === cat) || []).slice(1);
      body.replaceChildren(...[h('div', { class: 'wt-grid-head' }, h('h2', { class: 'wt-row-title' }, icon(ic || 'sparkles'), name || ''), h('span', { class: 'wt-row-sub' }, `${list.length} videos${lenCap ? `, up to ${lenCap === 60 ? '1 hour' : lenCap + ' min'}` : ''}, best first`)),
        list.length ? grid(list.slice(0, shown), redraw) : h('p', { class: 'muted wt-empty' }, cat === 'later' ? 'Nothing saved yet. Use ⋮ → Watch later on any video.' : 'Nothing here yet. The nightly refresh adds more.'),
        list.length > shown ? h('button', { class: 'btn wt-showmore', onclick: () => { shown += 24; draw(); } }, `Show more (${list.length - shown} left)`) : null].filter(Boolean));
      return;
    }
    const used = new Set(); const take = (l, n = 14) => { const o = l.filter(v => !used.has(v.yt)).slice(0, n); o.forEach(v => used.add(v.yt)); return o; };
    const byId = new Map(all.map(v => [v.yt, v]));
    const cont = Object.entries(store.get().video || {}).filter(([k, t]) => t > 30 && byId.has(k) && !s.done[k]).map(([k]) => byId.get(k)).slice(0, 12);
    const picks = await topPicks(8, fits); picks.forEach(p => used.add(p.v.yt));
    const pickList = picks.map(p => p.v);
    const seeAll = k => () => setCat(k);
    const rows = [
      results ? row(`Results for “${results.q}”`, 'search', results.items.filter(fits), redraw, { empty: 'Nothing found.', sub: `${Math.max(0, SEARCH_CAP - (W().searches.n || 0))} searches left today` }) : null,
      row('Continue watching', 'player-play', cont, redraw),
      pickList.length ? h('section', { class: 'wt-row' }, h('div', { class: 'wt-row-head' }, h('h2', { class: 'wt-row-title' }, icon('sparkles'), 'Top picks for you'), h('span', { class: 'wt-row-sub' }, 'The best of your channels right now')),
        grid(pickList, redraw, (v, i) => ({ why: picks[i].why }), 'wt-top')) : h('p', { class: 'muted wt-empty' }, 'Picks appear after the nightly refresh.'),
      ...chanRows(short.concat(ranked.filter(v => v.mins > LONG && v.topic === 'investigations')), take, redraw),
      row('New finds', 'compass', take(short.filter(v => v.find), 12), redraw, { sub: 'Highly rated, outside your channels' }),
      row('Long watch', 'armchair', take(ranked.filter(v => v.mins > LONG), 14), redraw, { sub: `Over ${LONG} minutes`, all: seeAll('long') }),
    ].filter(Boolean);
    body.replaceChildren(...rows, h('div', { class: 'wt-foot' }, dietCard(s), channelsCard(redraw)));
  }

  // ----- From your tracks -----
  async function drawTracks() {
    const box = h('div', { class: 'wt-body', onredraw: () => drawTracks() }, h('div', { class: 'skel-line' }));
    panel.replaceChildren(box);
    const ts = await C.tracks(), st = store.get(), redraw = () => drawTracks();
    const started = t => Object.keys(st.done || {}).some(k => k.startsWith(`day:${t.id}:`));
    const rows = [], cont = [];
    for (const t of [...ts].sort((a, b) => started(b) - started(a))) {
      const days = C.trackDays(t), next = days.findIndex(d => !store.isDone(d.key));
      const from = Math.max(0, next), vids = [];
      for (const d of days.slice(from)) (d.items || []).forEach((it, j) => { if (it.yt && vids.length < 16) vids.push({ yt: it.yt, title: it.title || '', by: it.by || it.channel || '', mins: it.mins || 0, track: t.id, key: d.key, item: j, day: d.day, done: store.isDone(d.key) || !!st.checks?.[d.key]?.[j] }); });
      vids.forEach(v => { const p = +(st.video?.[v.yt] || 0); if (p > 30 && !v.done) cont.push(v); });
      if (!vids.length) continue;
      const nd = days[from];
      rows.push(row(t.title, FIELDS[t.field]?.icon || 'route', vids, redraw, { sub: started(t) ? `Next: day ${nd.day}${nd.title ? ' · ' + nd.title : ''}` : `${days.length} days`, link: [`#/tracks/${t.id}`, 'Open track'],
        cardOpts: v => ({ track: true, day: `Day ${v.day}`, done: v.done }) }));
    }
    box.replaceChildren(...[
      h('p', { class: 'muted wt-lead' }, 'Your tracks, starting where you are. Press play and it carries on by itself; your place in each track moves along.'),
      cont.length ? row('Pick up where you left off', 'player-play', cont.slice(0, 12), redraw, { cardOpts: v => ({ track: true, day: `Day ${v.day}` }) }) : null,
      ...rows].filter(Boolean));
  }

  const show = () => { if (tab === 'tracks') drawTracks(); else { panel.replaceChildren(discover); draw(); } };
  drawSeg(); show();
  refreshChannels().then(n => { if (n) draw(); });
  const onVis = () => { if (document.visibilityState === 'visible' && tab === 'discover') draw(); };
  document.addEventListener('visibilitychange', onVis);
  return () => document.removeEventListener('visibilitychange', onVis);
}

// Your week: minutes per worth-it category, so the mix stays balanced.
function dietCard(s) {
  const wk = s.week[weekKey()] || {}, total = Object.values(wk).reduce((a, b) => a + b, 0);
  return h('section', { class: 'card wt-diet' }, h('h2', {}, icon('chart-donut'), 'Your week'),
    total ? h('div', { class: 'stack tight' }, Object.entries(CATS).map(([k, [ic, name]]) => {
      const m = wk[k] || 0;
      return h('div', { class: 'wt-diet-row' }, h('span', { class: 'wt-diet-name' }, icon(ic), name), h('span', { class: 'wt-diet-bar' }, h('i', { style: { width: (m / total * 100) + '%' } })), h('span', { class: 'wt-diet-min' }, m ? fmtMins(m) : '—'));
    })) : h('p', { class: 'muted small' }, 'Finish a video and your week shows here: how your time splits across career, deep understanding, fun and more.'));
}
function channelsCard(redraw) {
  const s = W();
  const inp = h('input', { type: 'text', placeholder: 'Paste a channel link or @handle', 'aria-label': 'Channel link or handle', autocomplete: 'off' });
  const add = async e => {
    e.preventDefault(); const t = inp.value.trim(); if (!t) return;
    btn.disabled = true; btn.textContent = 'Adding…';
    try { const c = await addChannel(t); toast(`Added ${c.title}`); redraw(); } catch (err) { toast(err.message); btn.disabled = false; btn.textContent = 'Add'; }
  };
  const btn = h('button', { class: 'btn small primary', type: 'submit' }, 'Add');
  return h('section', { class: 'card wt-chans' }, h('h2', {}, icon('users'), 'Your channels'),
    h('p', { class: 'muted small' }, 'Their newest videos show up here, in Bits and in Reels.'),
    h('form', { class: 'wt-add', onsubmit: add }, inp, btn),
    s.chans.length ? h('ul', { class: 'wt-chan-list' }, s.chans.map(c => h('li', {},
      c.thumb ? h('img', { src: c.thumb, alt: '', loading: 'lazy' }) : icon('user-circle'), h('span', {}, c.title), h('small', { class: 'muted' }, `${(c.items || []).length} videos`),
      h('button', { class: 'btn ghost small', 'aria-label': 'Remove ' + c.title, onclick: () => { setW(x => { x.chans = x.chans.filter(y => y.id !== c.id); }); redraw(); } }, icon('x'))))) : null);
}
