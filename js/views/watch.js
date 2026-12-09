// Watch (#/watch): a YouTube-style home that learns from you, built only from videos that are not in the tracks.
// Videos come from data/videos.json (nightly: library channels + Gemini-guided discovery, tagged with a worth-it
// category and score), the weekly feed, the channels you add here and your searches (YouTube Data API, js/keys.js).
// Ranking runs on this device from what you finish, skip, save or hide. Nothing about your viewing leaves the browser.
import { h, icon, toast, fmtMins } from '../util.js';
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
const LONG = 20; // minutes: longer videos live in Long watch, not in Bits or Reels
const SEARCH_CAP = 30;

// ---------- Videos ----------
let trackIdsP = null;
export function trackIds() {
  return trackIdsP ||= C.tracks().then(ts => { const s = new Set(); for (const t of ts) for (const d of C.trackDays(t)) for (const it of d.items || []) if (it.yt) s.add(it.yt); return s; }).catch(() => new Set());
}
let nightlyP = null;
const nightly = () => nightlyP ||= fetch('data/videos.json').then(r => r.ok ? r.json() : { items: [] }).catch(() => ({ items: [] }));
const norm = v => ({ cat: 'general', worth: 6, learn: [], ...v, title: videoTitle(v.title || '', v.by || ''), by: channelName(v.by || '') });

// Every video the home can show: nightly picks, the weekly feed, your channels, minus track videos and hidden ones.
export async function allVideos() {
  const [n, feed, tracks] = await Promise.all([nightly(), C.feed().catch(() => ({ items: [] })), trackIds()]);
  const s = W(), out = new Map();
  const add = v => { if (!v?.yt || out.has(v.yt) || tracks.has(v.yt) || s.hidden.includes(v.yt)) return; out.set(v.yt, norm(v)); };
  (n.items || []).forEach(add);
  for (const c of s.chans) (c.items || []).forEach(v => add({ ...v, mine: true }));
  for (const f of feed.items || []) if (f.type !== 'article' && f.id && !videoSkip({ title: f.title, source: f.source, mins: f.mins || 0 }))
    add({ yt: f.id, title: f.title, by: f.source, mins: f.mins || 0, published: f.published, field: f.field, about: f.about || '', src: 'channel', cat: 'general', worth: 6 });
  return [...out.values()];
}

// ---------- Ranking ----------
// worth-it score + how much you like the channel + categories you've had less of this week + novelty (the explore
// dial) + hidden-gem and evergreen bonuses − what you asked to see less of.
function scorer(s, list) {
  const chFinish = {}, chSeen = new Set(), wk = s.week[weekKey()] || {};
  for (const v of list) if (s.done[v.yt]) { chFinish[v.ch || v.by] = (chFinish[v.ch || v.by] || 0) + 1; chSeen.add(v.ch || v.by); }
  const totalWk = Object.values(wk).reduce((a, b) => a + b, 0) || 1;
  return v => {
    const ch = v.ch || v.by;
    let x = +v.worth || 6;
    x += Math.min(3, (chFinish[ch] || 0) * 0.8) - Math.min(3, (s.skipped[v.yt] || 0) * 1.5);
    x += (1 - Math.min(1, (wk[v.cat] || 0) / totalWk * 3)) * 1.2;              // balance across categories
    if (!chSeen.has(ch)) x += s.explore * 3;                                  // novelty
    if (v.views && v.likes && v.views < 400000 && v.likes / v.views > 0.035) x += 1; // hidden gem
    if (v.evergreen) x += 0.5; else if (v.published && Date.now() - Date.parse(v.published) > 21 * 864e5) x -= 1.5;
    if (v.mine) x += 1.5;
    if (s.lessCh.includes(ch)) x -= 5;
    if (s.lessCat.includes(v.cat)) x -= 3;
    if (v.field && s.known[v.field]) x -= Math.min(2.5, s.known[v.field] * 0.6);
    return x + Math.random() * (0.6 + s.explore * 1.5);                       // a little shuffle, more when exploring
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
async function play(list, i) {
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
function card(v, list, i, redraw) {
  const s = W(), pos = resumeAt(v), pct = v.mins && pos > 20 ? Math.min(100, pos / (v.mins * 60) * 100) : 0;
  const [cic, cname] = CATS[v.cat] || CATS.general;
  const more = h('button', { class: 'wt-more', 'aria-label': 'More for this video', 'aria-haspopup': 'dialog', onclick: e => { e.stopPropagation(); menu(more, v, redraw); } }, icon('dots-vertical'));
  return h('article', { class: 'wt-card' },
    h('button', { class: 'wt-thumb', 'aria-label': 'Play ' + (v.honest || v.title), onclick: () => play(list, i) },
      h('img', { src: `https://i.ytimg.com/vi/${v.yt}/mqdefault.jpg`, alt: '', loading: 'lazy', decoding: 'async' }),
      v.mins ? h('span', { class: 'wt-dur' }, fmtMins(v.mins)) : null,
      s.later.includes(v.yt) ? h('span', { class: 'wt-flag', title: 'In Watch later' }, icon('clock')) : null,
      pct ? h('span', { class: 'wt-prog', style: { width: pct + '%' } }) : null),
    h('div', { class: 'wt-meta' },
      h('div', { class: 'wt-title-row' }, h('h3', { class: 'wt-title', title: v.title }, v.honest || v.title), more),
      h('p', { class: 'wt-sub' }, [v.by, fmtViews(v.views)].filter(Boolean).join(' · ')),
      h('p', { class: 'wt-tags' }, h('span', { class: 'wt-cat' }, icon(cic), cname), v.worth >= 8 ? h('span', { class: 'wt-worth' }, icon('star'), 'Worth it') : null)));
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
function row(title, ic, list, redraw, { sub = '', empty = '' } = {}) {
  if (!list.length && !empty) return null;
  return h('section', { class: 'wt-row' },
    h('div', { class: 'wt-row-head' }, h('h2', { class: 'wt-row-title' }, icon(ic), title), sub ? h('span', { class: 'wt-row-sub' }, sub) : null),
    list.length ? h('div', { class: 'wt-shelf', role: 'list' }, list.map((v, i) => card(v, list, i, redraw))) : h('p', { class: 'muted small wt-empty' }, empty));
}

// A queue that fits the time you have, best first.
function fitBudget(ranked, mins) {
  const out = []; let left = mins;
  for (const v of ranked) { if (!v.mins || v.mins > left) continue; out.push(v); left -= v.mins; if (left < 3) break; }
  return out;
}

// ---------- The view ----------
export async function watchView(root) {
  root.classList.add('wt-view');
  const head = h('header', { class: 'wt-head' },
    h('div', {}, h('h1', {}, 'Watch'), h('p', { class: 'muted' }, 'Great videos that aren’t in your tracks, picked for you and learning from what you watch.')));
  const tools = h('div', { class: 'wt-tools' });
  const body = h('div', { class: 'wt-body stack' }, h('div', { class: 'skel-line' }));
  root.append(head, tools, body);
  let results = null;

  // Explore dial and time budget
  const s0 = W();
  const dial = h('input', { type: 'range', min: 0, max: 100, value: Math.round(s0.explore * 100), class: 'wt-dial', 'aria-label': 'Explore: from more of what you like to surprise me',
    onchange: e => { setW(s => { s.explore = +e.target.value / 100; }); draw(); } });
  const budget = h('div', { class: 'wt-budget', role: 'group', 'aria-label': 'Play a queue that fits your time' }, h('span', { class: 'wt-label' }, icon('hourglass'), 'I have'),
    ...[5, 15, 30, 60].map(m => h('button', { class: 'chip-btn', onclick: async () => { const q = fitBudget(await rankedVideos({ maxMins: m >= 60 ? 0 : LONG }), m); q.length ? play(q, 0) : toast('Nothing fits that yet'); } }, m === 60 ? '1 hour' : `${m} min`)));
  const sIn = h('input', { type: 'search', placeholder: 'Search YouTube (no Shorts, no track videos)', 'aria-label': 'Search YouTube', enterkeyhint: 'search' });
  const sForm = h('form', { class: 'wt-search', onsubmit: async e => {
    e.preventDefault(); const q = sIn.value.trim(); if (!q) { results = null; return draw(); }
    try { results = { q, items: await search(q) }; draw(); } catch (err) { toast(err.message); }
  } }, icon('search'), sIn, h('button', { class: 'btn small primary', type: 'submit' }, 'Search'));
  tools.append(sForm, h('div', { class: 'wt-controls' }, budget,
    h('label', { class: 'wt-explore' }, h('span', { class: 'wt-label' }, icon('compass'), 'Comfort'), dial, h('span', { class: 'wt-label' }, 'Surprise me'))));

  async function draw() {
    const s = W(), all = await allVideos(), ranked = await rankedVideos({ maxMins: 0 });
    const short = ranked.filter(v => !v.mins || v.mins <= LONG);
    const used = new Set(); const take = (l, n = 12) => { const o = l.filter(v => !used.has(v.yt)).slice(0, n); o.forEach(v => used.add(v.yt)); return o; };
    const byId = new Map(all.map(v => [v.yt, v]));
    const cont = Object.entries(store.get().video || {}).filter(([k, t]) => t > 30 && byId.has(k) && !s.done[k]).map(([k]) => byId.get(k)).slice(0, 12);
    const later = s.later.map(id => byId.get(id)).filter(Boolean);
    const mine = short.filter(v => v.mine);
    const gems = short.filter(v => v.views && v.likes && v.views < 400000 && v.likes / v.views > 0.035);
    const redraw = () => draw();
    const rows = [
      results ? row(`Results for “${results.q}”`, 'search', results.items, redraw, { empty: 'Nothing found.', sub: `${Math.max(0, SEARCH_CAP - (W().searches.n || 0))} searches left today` }) : null,
      row('Continue watching', 'player-play', cont, redraw),
      row('Watch later', 'clock', later, redraw),
      row('Top picks for you', 'sparkles', take(short), redraw, { empty: 'Picks appear after the nightly refresh.' }),
      row('From your channels', 'users', take(mine), redraw, { sub: 'Add channels below' }),
      row('Hidden gems', 'diamond', take(gems, 10), redraw, { sub: 'Small channels people love' }),
      ...Object.entries(CATS).map(([k, [ic, name]]) => row(name, ic, take(short.filter(v => v.cat === k), 10), redraw)),
      row('Long watch', 'armchair', take(ranked.filter(v => v.mins > LONG), 10), redraw, { sub: `Over ${LONG} minutes, for when you have time` }),
    ].filter(Boolean);
    body.replaceChildren(...rows, dietCard(s), channelsCard(redraw));
  }
  draw();
  refreshChannels().then(n => { if (n) draw(); });
  const onVis = () => { if (document.visibilityState === 'visible') draw(); };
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
