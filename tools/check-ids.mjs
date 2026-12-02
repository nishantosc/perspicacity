// Verifies every YouTube id in the given JSON files via YouTube's oEmbed endpoint.
// Usage: node tools/check-ids.mjs data/tracks/security.json data/library/security.json
import { readFileSync } from 'node:fs';
const ids = new Set();
for (const f of process.argv.slice(2)) for (const m of readFileSync(f, 'utf8').matchAll(/"yt":\s*"([\w-]{11})"/g)) ids.add(m[1]);
let bad = 0;
for (const id of ids) {
  const r = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${id}&format=json`);
  if (!r.ok) { bad++; console.log(`BAD ${id} HTTP ${r.status}`); }
  await new Promise(res => setTimeout(res, 150));
}
console.log(`${ids.size} ids checked, ${bad} bad`);
process.exit(bad ? 1 : 0);
