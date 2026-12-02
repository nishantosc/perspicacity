// Pulls recent uploads from the YouTube channels listed in data/library/*.json
// and writes data/feed.json. Runs weekly in GitHub Actions; also runnable locally:
//   node tools/fetch-feed.mjs
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const data = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const libDir = join(data, 'library');
const MAX_AGE_DAYS = 45, PER_CHANNEL = 3;

const channels = [];
if (existsSync(libDir)) for (const f of readdirSync(libDir).filter(n => n.endsWith('.json'))) {
  const lib = JSON.parse(readFileSync(join(libDir, f), 'utf8'));
  for (const c of lib.channels || []) if (/^UC[\w-]{22}$/.test(c.channelId || '')) channels.push({ ...c, field: lib.field });
}

const decode = s => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const cutoff = Date.now() - MAX_AGE_DAYS * 864e5;
const items = [];
for (const c of channels) {
  try {
    const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${c.channelId}`, { headers: { 'user-agent': 'perspicacity-feed/1.0' } });
    if (!res.ok) { console.warn(`skip ${c.title}: HTTP ${res.status}`); continue; }
    const xml = await res.text();
    const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(m => m[1]);
    let n = 0;
    for (const e of entries) {
      const id = e.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1];
      const title = decode(e.match(/<title>([^<]*)<\/title>/)?.[1] || '');
      const published = e.match(/<published>([^<]+)<\/published>/)?.[1];
      if (!id || !published || Date.parse(published) < cutoff) continue;
      if (/#shorts/i.test(title)) continue;
      items.push({ id, field: c.field, source: c.title, title, url: `https://www.youtube.com/watch?v=${id}`, published });
      if (++n >= PER_CHANNEL) break;
    }
  } catch (err) { console.warn(`skip ${c.title}: ${err.message}`); }
}
items.sort((a, b) => b.published.localeCompare(a.published));
writeFileSync(join(data, 'feed.json'), JSON.stringify({ updated: new Date().toISOString(), items }, null, 1) + '\n');
console.log(`feed.json: ${items.length} items from ${channels.length} channels`);
