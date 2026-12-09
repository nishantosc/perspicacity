// Pulls recent uploads from the YouTube channels listed in data/library/*.json
// and writes data/feed.json. Runs weekly in GitHub Actions; also runnable locally:
//   node tools/fetch-feed.mjs
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanFeedText, clipSentences, hnNote, stripHtml, videoSkip, videoTitle, channelName } from '../js/clean.js';

const data = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const libDir = join(data, 'library');
const MAX_AGE_DAYS = 45, PER_CHANNEL = 3;

const channels = [];
if (existsSync(libDir)) for (const f of readdirSync(libDir).filter(n => n.endsWith('.json'))) {
  const lib = JSON.parse(readFileSync(join(libDir, f), 'utf8'));
  for (const c of lib.channels || []) if (/^UC[\w-]{22}$/.test(c.channelId || '')) channels.push({ ...c, field: lib.field });
}

const decode = s => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const cutoff = Date.now() - MAX_AGE_DAYS * 864e5;
const items = [];
const MAX_VIDEO_SECONDS = 30 * 60;
const durations = new Map();
// Video length: the official YouTube Data API when a YOUTUBE_API_KEY is set (reliable, free), otherwise the watch page.
// After 8 failures in a row it stops trying for this run, so a refused connection cannot make the run slow.
let failStreak = 0;
const iso = s => { const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(s || ''); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; };
async function viaApi(id) {
  if (!process.env.YOUTUBE_API_KEY) return 0;
  const j = await (await fetch(`https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${id}&key=${process.env.YOUTUBE_API_KEY}`, { signal: AbortSignal.timeout(6000) })).json();
  return iso(j.items?.[0]?.contentDetails?.duration);
}
async function viaPage(id) {
  const page = await fetch(`https://www.youtube.com/watch?v=${id}`, { signal: AbortSignal.timeout(6000), headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36', 'accept-language': 'en-US,en;q=0.9' } });
  return page.ok ? Number((await page.text()).match(/"lengthSeconds":"(\d+)"/)?.[1]) || 0 : 0;
}
async function videoSeconds(id) {
  if (durations.has(id)) return durations.get(id);
  let seconds = 0;
  if (failStreak < 8) for (const way of [viaApi, viaPage]) { try { seconds = await way(id); } catch { seconds = 0; } if (seconds > 0) break; }
  failStreak = seconds > 0 ? 0 : failStreak + 1;
  durations.set(id, seconds > 0 ? seconds : null);
  return durations.get(id);
}
// If the length cannot be read, a video is still kept unless its title says it is long-form.
const LONG_WORDS = ['livestream', 'live stream', 'full episode', 'full lecture', 'full course', 'podcast', 'webinar', 'hours', 'marathon', 'replay', 'keynote'];
const looksLong = t => LONG_WORDS.some(w => t.toLowerCase().includes(w));
// RSS_ONLY=1 refreshes just the articles and keeps the videos already in feed.json (much faster).
if (process.env.RSS_ONLY) {
  try { items.push(...(JSON.parse(readFileSync(join(data, 'feed.json'), 'utf8')).items || []).filter(i => i.type !== 'article')); } catch { }
}
for (const c of (process.env.RSS_ONLY ? [] : channels)) {
  try {
    const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${c.channelId}`, { headers: { 'user-agent': 'perspicacity-feed/1.0' } });
    if (!res.ok) { console.warn(`skip ${c.title}: HTTP ${res.status}`); continue; }
    const xml = await res.text();
    const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(m => m[1]);
    let n = 0;
    for (const e of entries) {
      const id = e.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1];
      const title = videoTitle(decode(e.match(/<title>([^<]*)<\/title>/)?.[1] || ''), c.title);
      const published = e.match(/<published>([^<]+)<\/published>/)?.[1];
      if (!id || !published || Date.parse(published) < cutoff) continue;
      if (/#shorts/i.test(e)) continue;
      const pre = videoSkip({ title, source: c.title, mins: 1 });
      if (pre) { console.log(`skip ${title}: ${pre}`); continue; }
      const seconds = await videoSeconds(id);
      const why = videoSkip({ title, source: c.title, mins: seconds ? Math.round(seconds / 60) : 0 });
      if (why) { console.log(`skip ${title}: ${why}`); continue; }
      if (!seconds && looksLong(title)) { console.log(`skip ${title}: length unknown and the title looks long-form`); continue; }
      if (seconds && seconds > MAX_VIDEO_SECONDS) { console.log(`skip ${title}: ${Math.ceil(seconds / 60)} min (over 30)`); continue; }
      items.push({ id, field: c.field, source: channelName(c.title), about: c.why || '', title, url: `https://www.youtube.com/watch?v=${id}`, published, mins: seconds ? Math.max(1, Math.round(seconds / 60)) : 0, unverified: !seconds });
      if (++n >= PER_CHANNEL) break;
    }
  } catch (err) { console.warn(`skip ${c.title}: ${err.message}`); }
}
// RSS / Atom articles from data/rss.json
const rssFile = join(data, 'rss.json');
const strip = s => decode(decode(s || '')).replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
if (existsSync(rssFile)) for (const src of JSON.parse(readFileSync(rssFile, 'utf8'))) {
  try {
    const res = await fetch(src.url, { headers: { 'user-agent': 'perspicacity-feed/1.0' } });
    if (!res.ok) { console.warn(`skip ${src.title}: HTTP ${res.status}`); continue; }
    const xml = await res.text();
    const blocks = [...xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/g)].map(m => m[0]).slice(0, src.count || 4);
    for (const b of blocks) {
      const title = stripHtml(b.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1]).replace(/\s+/g, ' ').trim();
      const link = b.match(/<link[^>]*href="([^"]+)"/)?.[1] || strip(b.match(/<link>([\s\S]*?)<\/link>/)?.[1]);
      const date = strip(b.match(/<(pubDate|published|updated|dc:date)>([\s\S]*?)<\/\1>/)?.[2]);
      // Clean text only: no HTML, entities, bare links or feed boilerplate (js/clean.js); whole sentences.
      const rawSummary = b.match(/<(description|summary|content)[^>]*>([\s\S]*?)<\/\1>/)?.[2] || '';
      const summary = clipSentences(cleanFeedText(rawSummary, { title }), 280);
      const img = b.match(/<media:(?:content|thumbnail)[^>]*url="([^"]+)"/)?.[1] || b.match(/<enclosure[^>]*url="([^"]+\.(?:jpg|jpeg|png|webp))"/i)?.[1] || null;
      // Richer items: the full text when the feed carries it, an audio file when there is one (Word of the Day).
      const audio = b.match(/<enclosure[^>]*url="([^"]+)"[^>]*type="audio/i)?.[1] || null;
      const full = cleanFeedText(b.match(/<content:encoded[^>]*>([^]*?)<[/]content:encoded>/)?.[1] || b.match(/<content[^>]*>([^]*?)<[/]content>/)?.[1] || b.match(/<description[^>]*>([^]*?)<[/]description>/)?.[1], { title });
      const long = full.length > summary.length + 80 && !/skip to content|contact us|subscribe|sign up|cookie|all topics|rss/i.test(full.slice(0, 400));
      const text = long ? clipSentences(full, 1400) : '';
      const note = hnNote(rawSummary);
      const t = Date.parse(date);
      if (!title || !link || (t && t < cutoff)) continue;
      items.push({ type: 'article', id: 'a-' + Buffer.from(link).toString('base64url').slice(-24), field: src.field, source: src.title, title, url: link, summary, image: img, audio, text, cut: long && full.length > 1400 || undefined, note: note || undefined, about: src.about || undefined, kind: src.kind || '', published: t ? new Date(t).toISOString() : '2000-01-01T00:00:00.000Z' });
    }
  } catch (err) { console.warn(`skip ${src.title}: ${err.message}`); }
}
items.sort((a, b) => b.published.localeCompare(a.published));
writeFileSync(join(data, 'feed.json'), JSON.stringify({ updated: new Date().toISOString(), items }, null, 1) + '\n');
console.log(`feed.json: ${items.length} items from ${channels.length} channels`);
