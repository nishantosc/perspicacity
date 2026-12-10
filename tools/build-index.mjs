// Generates data/index.json, the list of content files the app loads.
// Run after adding or renaming content: node tools/build-index.mjs
import { readdirSync, existsSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs';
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
  stories: list('stories'),
  shorts: list('shorts'),
  wiki: list('wiki'),
  kinds: list('kinds'),
  timeline: existsSync(join(data, 'timeline.json')) && inGit('data/timeline.json'),
  feed: existsSync(join(data, 'feed.json')) && inGit('data/feed.json'),
};
mkdirSync(data, { recursive: true });
// One file per content section in data/parts/: one request per section instead of ~150 files, and a page only
// downloads the sections it uses (Bits on a first visit no longer waits for papers and tracks). GitHub Pages gzips them.
const read = (dir, f) => JSON.parse(readFileSync(join(data, dir, f), 'utf8'));
const bundle = {
  tracks: index.tracks.map(f => read('tracks', f)),
  papers: index.papers.map(f => read('papers', f)),
  investigations: index.investigations.map(f => read('investigations', f)),
  library: index.library.map(f => read('library', f)),
  playground: index.playground.map(f => read('playground', f)),
  sparks: index.sparks.map(f => read('sparks', f)),
  stories: index.stories.map(f => read('stories', f)),
  shorts: index.shorts.map(f => read('shorts', f)),
  kinds: index.kinds.map(f => read('kinds', f)),
  // Rabbit-hole briefs stay out of the bundle (they would double its size); the app fetches a field's file when a brief opens.
  wiki: index.wiki.map(f => { const w = read('wiki', f); return { ...w, file: f, topics: (w.topics || []).map(({ brief, ...t }) => (brief ? { ...t, hasBrief: true } : t)) }; }),
  timeline: index.timeline ? JSON.parse(readFileSync(join(data, 'timeline.json'), 'utf8')) : [],
};
mkdirSync(join(data, 'parts'), { recursive: true });
index.parts = {};
for (const [k, v] of Object.entries(bundle)) {
  const text = JSON.stringify(v);
  writeFileSync(join(data, 'parts', k + '.json'), text);
  // A short content hash in the URL: a section that didn't change keeps its cached copy.
  let hsh = 0; for (let i = 0; i < text.length; i++) hsh = (hsh * 31 + text.charCodeAt(i)) | 0;
  index.parts[k] = (hsh >>> 0).toString(36);
}
index.bundle = false;
writeFileSync(join(data, 'index.json'), JSON.stringify(index, null, 2) + '\n');
console.log(`index.json: ${index.tracks.length} tracks, ${index.papers.length} papers, ${index.investigations.length} investigations, ${index.library.length} library files, timeline ${index.timeline}, feed ${index.feed}`);
