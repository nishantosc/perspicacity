// Finds YouTube videos used more than once across tracks, papers, library talks and shorts.
// Usage: node tools/dupes.mjs        (lists duplicates; exits 1 if two tracks share a video.
// A video that is in a track and in Shorts is fine: the app leaves it out of the feed.)
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const data = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const seen = new Map();
const note = (id, where, start) => { const k = id + (start ? '@' + start : ''); if (!seen.has(k)) seen.set(k, []); seen.get(k).push(where); };
const dir = d => existsSync(join(data, d)) ? readdirSync(join(data, d)).filter(f => f.endsWith('.json')) : [];
for (const f of dir('tracks')) {
  const t = JSON.parse(readFileSync(join(data, 'tracks', f), 'utf8'));
  for (const w of t.weeks) for (const d of w.days) for (const it of d.items || []) if (it.yt) note(it.yt, `track ${t.id} day ${d.day}`, it.start);
}
for (const f of dir('papers')) { const p = JSON.parse(readFileSync(join(data, 'papers', f), 'utf8')); (p.watch || []).forEach(v => note(v.yt, `paper ${p.id}`)); }
for (const f of dir('library')) { const l = JSON.parse(readFileSync(join(data, 'library', f), 'utf8')); (l.talks || []).forEach(v => note(v.yt, `library ${l.field} talk`)); }
for (const f of dir('shorts')) { const s = JSON.parse(readFileSync(join(data, 'shorts', f), 'utf8')); (s.shorts || []).forEach(v => note(v.yt, `shorts ${s.field}`)); }
for (const f of dir('stories')) { const s = JSON.parse(readFileSync(join(data, 'stories', f), 'utf8')); (s.stories || []).forEach(x => x.watch && note(x.watch.yt, `story ${x.id}`)); }
const dupes = [...seen.entries()].filter(([, w]) => w.length > 1);
for (const [id, w] of dupes) console.log(id.padEnd(16), w.join(' | '));
console.log(`${seen.size} unique videos, ${dupes.length} used more than once`);
const clash = dupes.filter(([, w]) => w.filter(x => x.startsWith('track ')).length > 1);
if (clash.length) console.log(`${clash.length} shared between tracks`);
process.exit(clash.length ? 1 : 0);
