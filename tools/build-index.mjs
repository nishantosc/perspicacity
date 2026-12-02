// Generates data/index.json, the list of content files the app loads.
// Run after adding or renaming content: node tools/build-index.mjs
import { readdirSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

// --tracked: list only files committed or staged in git (use before publishing).
const tracked = process.argv.includes('--tracked') ? new Set(execSync('git ls-files data', { cwd: join(dirname(fileURLToPath(import.meta.url)), '..') }).toString().split(/\r?\n/).filter(Boolean)) : null;
const inGit = p => !tracked || tracked.has(p);

const data = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const list = dir => existsSync(join(data, dir)) ? readdirSync(join(data, dir)).filter(f => f.endsWith('.json') && inGit(`data/${dir}/${f}`)).sort() : [];
const index = {
  generated: new Date().toISOString(),
  tracks: list('tracks'),
  papers: list('papers'),
  investigations: list('investigations'),
  library: list('library'),
  playground: list('playground'),
  sparks: list('sparks'),
  timeline: existsSync(join(data, 'timeline.json')) && inGit('data/timeline.json'),
  feed: existsSync(join(data, 'feed.json')) && inGit('data/feed.json'),
};
mkdirSync(data, { recursive: true });
writeFileSync(join(data, 'index.json'), JSON.stringify(index, null, 2) + '\n');
console.log(`index.json: ${index.tracks.length} tracks, ${index.papers.length} papers, ${index.investigations.length} investigations, ${index.library.length} library files, timeline ${index.timeline}, feed ${index.feed}`);
