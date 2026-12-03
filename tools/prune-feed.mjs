// Apply the plain-text output of `node tools/yt.mjs check ...` to data/feed.json.
// Unknown lengths and uploads longer than 30 minutes are omitted from the video feed.
import { readFileSync, writeFileSync } from 'node:fs';

const report = readFileSync('.feed-video-check.txt', 'utf8').replace(/^\uFEFF/, '');
const durations = new Map();
for (const line of report.split(/\r?\n/)) {
  const id = line.match(/^([A-Za-z0-9_-]{11})\s+\|/)?.[1];
  const mins = line.match(/\|\s+(\d+)\s+min\s+\|/)?.[1];
  if (id && mins !== undefined) durations.set(id, Number(mins));
}
if (!durations.size) throw new Error('No verified durations found; feed was not changed.');

const path = 'data/feed.json';
const feed = JSON.parse(readFileSync(path, 'utf8'));
const before = feed.items.filter(x => x.type !== 'article').length;
feed.items = feed.items.flatMap(item => {
  if (item.type === 'article') return [item];
  const mins = durations.get(item.id);
  return Number.isFinite(mins) && mins <= 30 ? [{ ...item, mins }] : [];
});
const retained = feed.items.filter(x => x.type !== 'article').length;
writeFileSync(path, JSON.stringify(feed, null, 1) + '\n');
console.log(`Checked ${durations.size} unique IDs; retained ${retained}/${before} video rows and removed ${before - retained}.`);
