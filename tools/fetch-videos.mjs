// Nightly video discovery for the Watch home (data/videos.json).
// 1. Candidates: recent uploads from the library channels (data/library/*.json) plus Gemini-written searches for great,
//    evergreen videos across the worth-it categories (YouTube Data API: search costs 100 units, everything else 1).
// 2. Facts: length, views and likes for every candidate (videos.list, 50 at a time).
// 3. Filters: no Shorts, no 3-hour streams, no videos already in a track, a views floor for discovered videos.
// 4. Gemini tags each video in batches: category, worth-it score, honest title, what you'll learn, skip-if, evergreen,
//    field, and a two-question check for after watching.
// Keys: YOUTUBE_API_KEY(_2) and GEMINI_API_KEY(_2.._4) from the environment, then the built-in ones (js/keys.js).
//   node tools/fetch-videos.mjs            (VIDEOS_FAKE=1 skips the network and writes nothing)
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { builtinKeys, youtubeKeys } from '../js/keys.js';
import { videoSkip, videoTitle } from '../js/clean.js';

const data = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const OUT = join(data, 'videos.json');
const uniq = a => [...new Set(a.map(k => (k || '').trim()).filter(Boolean))];
const YT_KEYS = uniq([process.env.YOUTUBE_API_KEY, process.env.YOUTUBE_API_KEY_2, ...youtubeKeys()]);
const GM_KEYS = uniq([process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_2, process.env.GEMINI_API_KEY_3, process.env.GEMINI_API_KEY_4, ...builtinKeys()]);
const CATS = ['general', 'career', 'perspicacity', 'fun', 'life', 'conversations'];
// A second label: what the video is about. Watch shows both as tabs.
const TOPICS = ['security', 'world', 'investigations', 'defense', 'tech', 'science', 'space', 'history', 'money', 'business', 'health', 'mind', 'design', 'society', 'nature'];
const FIELDS = readdirSync(join(data, 'tracks')).filter(f => f.endsWith('.json')).map(f => f.replace(/\.json$/, ''));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const readJSON = (p, d) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return d; } };

// ---------- YouTube ----------
let ytAt = 0, units = 0;
async function yt(path, params, cost = 1) {
  for (; ytAt < YT_KEYS.length; ytAt++) {
    const q = new URLSearchParams({ ...params, key: YT_KEYS[ytAt] });
    const r = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${q}`, { signal: AbortSignal.timeout(15000) });
    if (r.ok) { units += cost; return r.json(); }
    const msg = await r.text();
    if (r.status === 403 || r.status === 429 || r.status === 400) { console.warn(`YouTube key ${ytAt + 1} refused (${r.status}): ${msg.slice(0, 160)}`); continue; }
    throw new Error(`YouTube ${r.status}: ${msg.slice(0, 200)}`);
  }
  throw new Error('every YouTube key is used up');
}
const secs = s => { const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(s || ''); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; };

// ---------- Gemini ----------
let gmAt = 0, models = [];
async function gemini(prompt) {
  for (; gmAt < GM_KEYS.length; gmAt++) {
    const key = GM_KEYS[gmAt];
    try {
      if (!models.length) {
        const j = await (await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } })).json();
        models = (j.models || []).map(m => m.name.replace(/^models\//, '')).filter(n => /^gemini/.test(n) && /flash/.test(n) && !/preview|exp|image|tts|live|audio/.test(n))
          .sort((a, b) => (/lite/.test(b) - /lite/.test(a)) || parseFloat(b.match(/\d+(\.\d+)?/)) - parseFloat(a.match(/\d+(\.\d+)?/)));
        if (!models.length) throw Object.assign(new Error('no models'), { status: 403 });
      }
      for (const model of models.slice(0, 3)) {
        await sleep(4000);
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, signal: AbortSignal.timeout(90000),
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.4 } }) });
        if (r.ok) { const j = await r.json(); return JSON.parse((j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('')); }
        if ([401, 403].includes(r.status) || (r.status === 429 && /per ?day|PerDay/i.test(await r.text()))) throw Object.assign(new Error('key'), { status: r.status });
      }
      throw new Error('no model answered');
    } catch (e) { console.warn(`Gemini key ${gmAt + 1}: ${e.message}`); models = []; if (!e.status) return null; }
  }
  return null;
}

// ---------- 1. Candidates ----------
const trackIds = new Set();
for (const f of readdirSync(join(data, 'tracks'))) JSON.stringify(readJSON(join(data, 'tracks', f), {})).replace(/"yt":"([\w-]{11})"/g, (_, id) => trackIds.add(id));
const prev = readJSON(OUT, { items: [] });
const known = new Map((prev.items || []).map(v => [v.yt, v]));
const cand = new Map(); // yt -> { src, field?, about? }

const channels = [];
// Library channels are not used for Watch: only the owner's channels (data/channels.json) and strong discoveries.
if (process.env.VIDEOS_LIBRARY) for (const f of readdirSync(join(data, 'library')).filter(n => n.endsWith('.json'))) {
  const lib = readJSON(join(data, 'library', f), {});
  for (const c of lib.channels || []) if (/^UC[\w-]{22}$/.test(c.channelId || '')) channels.push({ ...c, field: lib.field });
}
// Built-in channels the owner picked: [{ channelId, title, field, cat?, topic? }]. More of their uploads, over a longer
// window, and their category and topic are fixed instead of guessed.
const extra = readJSON(join(data, 'channels.json'), []);
const picked = new Map();
for (const c of extra) if (/^UC[\w-]{22}$/.test(c.channelId || '')) { picked.set(c.channelId, c); const i = channels.findIndex(x => x.channelId === c.channelId); if (i >= 0) channels.splice(i, 1); channels.push({ ...c, pick: true }); }

if (process.env.VIDEOS_FAKE) { console.log(`fake run: ${channels.length} channels, ${trackIds.size} track videos, ${YT_KEYS.length} YouTube keys, ${GM_KEYS.length} Gemini keys`); process.exit(0); }

const since = new Date(Date.now() - 60 * 864e5).toISOString(), sincePick = '';  // your channels: their latest uploads, however old
for (const c of channels) {
  try {
    const j = await yt('playlistItems', { part: 'contentDetails', playlistId: 'UU' + c.channelId.slice(2), maxResults: c.pick ? 25 : 6 });
    for (const it of j.items || []) if ((it.contentDetails?.videoPublishedAt || '') > (c.pick ? sincePick : since)) cand.set(it.contentDetails.videoId, { src: 'channel', field: c.field, about: c.why || '' });
  } catch (e) { if (/used up/.test(e.message)) break; }
}
console.log(`channels: ${cand.size} recent uploads from ${channels.length} channels`);

// Discovery: Gemini writes the searches, spread across the categories; fallback list if Gemini is unavailable.
const plan = await gemini(`You curate a personal YouTube feed for a curious adult who loves learning (technology, science, history, money, careers, big ideas) and also wants fun and inspiring life stories.
Write 22 YouTube search queries that will surface outstanding, evergreen, high-production videos (documentary-style explainers, great lectures, deep conversations, inspiring stories), not news, not Shorts, not reactions.
Spread them across these categories: general, career, perspicacity (deep understanding of how things really work), fun, life (interesting lives and how to live well), conversations (long-form interviews). Also spread them across these topics: tech, science, space, history, money, business, health, mind (psychology, thinking), design (making, craft, engineering), society, nature.
Return JSON: {"queries":[{"q":"...","cat":"one of the categories","long":true|false}]}. "long" true for conversations and lectures.`);
const queries = (plan?.queries || []).slice(0, 22).filter(x => x?.q);
if (!queries.length) queries.push(...[['how the internet actually works documentary', 'perspicacity'], ['history of computing documentary', 'general'], ['career advice from engineers', 'career'], ['inspiring life story documentary', 'life'], ['best science explainer', 'fun'], ['long form interview founder', 'conversations']].map(([q, cat]) => ({ q, cat, long: cat === 'conversations' })));
for (const s of queries) {
  try {
    const j = await yt('search', { part: 'id', type: 'video', q: s.q, maxResults: 15, videoDuration: s.long ? 'long' : 'medium', relevanceLanguage: 'en', safeSearch: 'moderate', videoEmbeddable: 'true' }, 100);
    for (const it of j.items || []) if (it.id?.videoId && !cand.has(it.id.videoId)) cand.set(it.id.videoId, { src: 'discover', hint: s.cat });
  } catch (e) { console.warn(`search "${s.q}": ${e.message}`); if (/used up/.test(e.message)) break; }
}
console.log(`candidates after discovery: ${cand.size}`);

// ---------- 2. Facts ----------
const ids = [...cand.keys()].filter(id => !trackIds.has(id));
const facts = [];
for (let i = 0; i < ids.length; i += 50) {
  try {
    const j = await yt('videos', { part: 'snippet,contentDetails,statistics,status', id: ids.slice(i, i + 50).join(',') });
    facts.push(...(j.items || []));
  } catch (e) { console.warn(e.message); break; }
}

// ---------- 3. Filters ----------
const items = [];
for (const v of facts) {
  const s = secs(v.contentDetails?.duration), views = +v.statistics?.viewCount || 0, c = cand.get(v.id);
  const title = videoTitle(v.snippet?.title || '', v.snippet?.channelTitle || '');
  if (!title || s < 120 || s > (picked.has(v.snippet?.channelId) ? 5 : 3) * 3600 || v.status?.embeddable === false) continue;
  if (/#shorts/i.test(v.snippet?.title + ' ' + v.snippet?.description)) continue;
  if (c.src === 'discover' && views < 20000) continue; // the views floor for strangers' videos
  if (videoSkip({ title, source: v.snippet.channelTitle, mins: Math.min(29, Math.round(s / 60)) })) continue;
  items.push({ yt: v.id, title, by: v.snippet.channelTitle, ch: v.snippet.channelId, mins: Math.max(1, Math.round(s / 60)), views, likes: +v.statistics?.likeCount || 0,
    published: v.snippet.publishedAt, src: c.src, field: c.field || '', about: c.about || '', hint: c.hint || '', desc: (v.snippet.description || '').slice(0, 400) });
}
console.log(`kept ${items.length} of ${facts.length}`);

const keepTag = t => t ? { cat: CATS.includes(t.cat) ? t.cat : 'general', worth: Math.max(1, Math.min(10, +t.worth || 5)), honest: String(t.honest || '').slice(0, 90), learn: (t.learn || []).slice(0, 3).map(String),
  topic: TOPICS.includes(t.topic) ? t.topic : '', skip: String(t.skip || ''), evergreen: !!t.evergreen, field: FIELDS.includes(t.field) ? t.field : '', q: t.q?.q && Array.isArray(t.q.options) && t.q.options.length >= 2 ? { q: t.q.q, options: t.q.options.slice(0, 4).map(String), answer: +t.q.answer || 0 } : null } : {};
// ---------- 4. Tags (reuse yesterday's tags; tag at most TAG_BATCHES new batches a night, saving after each) ----------
const TAG_BATCHES = +process.env.VIDEOS_TAG_BATCHES || 10;
const todo = items.filter(v => !known.get(v.yt)?.cat || !known.get(v.yt)?.topic).sort((a, b) => picked.has(b.ch) - picked.has(a.ch) || (b.src === 'channel') - (a.src === 'channel') || b.views - a.views);
save();
for (let i = 0; i < Math.min(todo.length, TAG_BATCHES * 30); i += 30) {
  const batch = todo.slice(i, i + 30);
  const res = await gemini(`Tag these YouTube videos for a personal learning feed. For each, return:
- cat: one of ${CATS.join(', ')} (perspicacity = deep understanding of how things work; life = interesting lives, how to live well; conversations = long interviews or podcasts)
- topic: one of ${TOPICS.join(', ')} (mind = psychology and thinking; design = making, craft and engineering)
- worth: 1-10, how much a curious adult gains per minute (insight, craft, accuracy; clickbait and fluff score low)
- honest: a plain, non-clickbait title saying what it is actually about (max 70 chars)
- learn: 3 short bullets, what you will learn or get
- skip: "skip if ..." one short line (who already knows this), or ""
- evergreen: true if it will still be worth watching in 3 years (false for news, launches, drama)
- field: one of ${FIELDS.join(', ')}
- q: one multiple-choice check question answerable from the video's topic, with 3 options and the index of the right one: {"q":"","options":["","",""],"answer":0}
Return JSON {"tags":[{"yt":"id", ...}]} in the same order.
Videos:
${batch.map(v => JSON.stringify({ yt: v.yt, title: v.title, channel: v.by, mins: v.mins, description: v.desc.slice(0, 260) })).join('\n')}`);
  for (const t of res?.tags || []) { const v = batch.find(x => x.yt === t.yt); if (v) known.set(v.yt, { ...t, yt: v.yt }); }
  console.log(`tagged batch ${i / 30 + 1}: ${(res?.tags || []).length} videos`);
  save();
}
function save() {
const out = items.map(({ desc, hint, ...v }) => { const t = keepTag(known.get(v.yt)), p = picked.get(v.ch); return { ...v, ...t, cat: p?.cat || t.cat || hint || 'general', topic: p?.topic || t.topic || '', field: v.field || t.field || '', ...(p ? { pick: true } : {}) }; });
// Keep last night's good discoveries for two weeks so the home isn't empty if tonight's run is short.
const cutoff = Date.now() - 14 * 864e5;
for (const v of prev.items || []) if (!out.some(x => x.yt === v.yt) && Date.parse(v.seen || v.published) > cutoff && !trackIds.has(v.yt)) out.push(v);
const stamp = new Date().toISOString();
for (const v of out) v.seen ||= stamp;
// Retry: on Windows another program reading the file can briefly lock it.
for (let t = 0; ; t++) { try { writeFileSync(OUT, JSON.stringify({ updated: stamp, items: out }, null, 1) + '\n'); break; } catch (e) { if (t >= 5) { console.warn('could not save videos.json: ' + e.message); break; } Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 400); } }
return out.length;
}
console.log(`videos.json: ${save()} videos · YouTube units ≈ ${units}`);
