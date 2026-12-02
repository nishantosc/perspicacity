// Generates data/index.json, the list of content files the app loads.
// Run after adding or renaming content: node tools/build-index.mjs
import { readdirSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const data = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const list = dir => existsSync(join(data, dir)) ? readdirSync(join(data, dir)).filter(f => f.endsWith('.json')).sort() : [];
const index = {
  generated: new Date().toISOString(),
  tracks: list('tracks'),
  papers: list('papers'),
  investigations: list('investigations'),
  library: list('library'),
  timeline: existsSync(join(data, 'timeline.json')),
  feed: existsSync(join(data, 'feed.json')),
};
mkdirSync(data, { recursive: true });
writeFileSync(join(data, 'index.json'), JSON.stringify(index, null, 2) + '\n');
console.log(`index.json: ${index.tracks.length} tracks, ${index.papers.length} papers, ${index.investigations.length} investigations, ${index.library.length} library files, timeline ${index.timeline}, feed ${index.feed}`);
