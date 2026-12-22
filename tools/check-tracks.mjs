// Asks YouTube about every video in the tracks and compares: does it still play and embed, is the length right, how old, how watched.
//   node tools/check-tracks.mjs            (all tracks)      node tools/check-tracks.mjs ai space
// Prints a table per track; lines that need a look start with !. Exits 1 if anything is broken. Answers are cached for a week by tools/yt.mjs.
import { readFileSync, readdirSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), dir = join(here, '..', 'data', 'tracks');
const want = process.argv.slice(2), run = ids => new Promise(res => execFile(process.execPath, [join(here, 'yt.mjs'), 'check', ...ids], { maxBuffer: 1e7 }, (e, out) => res(out)));
const views = v => { const m = /([\d.]+)(M|K)? views/.exec(v || ''); return m ? +m[1] * ({ M: 1e6, K: 1e3 }[m[2]] || 1) : 0; };
let bad = 0, n = 0;
for (const f of readdirSync(dir).filter(f => f.endsWith('.json') && (!want.length || want.includes(f.slice(0, -5))))) {
  const t = JSON.parse(readFileSync(join(dir, f), 'utf8')), vids = t.weeks.flatMap(w => w.days.flatMap(d => (d.items || []).filter(i => i.yt).map(it => ({ it, d }))));
  if (!vids.length) continue;
  const got = new Map((await run(vids.map(v => v.it.yt))).split('\n').filter(Boolean).map(l => [l.slice(0, 11), l]));
  console.log(`\n# ${t.title}: ${t.weeks.flatMap(w => w.days).length} days, ${vids.length} videos, ${vids.reduce((a, v) => a + v.it.mins, 0)} min`);
  for (const { it, d } of vids) {
    n++;
    // A title can hold " | " too, so read the fields from the right.
    const line = got.get(it.yt) || '', p = line.split(' | '), [by, mins, date, vc, ok, emb] = p.slice(-6), notes = [], broken = [];
    if (!line || /NOT FOUND/.test(line)) broken.push('not found');
    else {
      if (ok !== 'OK') broken.push('status ' + ok); if (emb !== 'embeddable') broken.push('cannot be embedded');
      if (Math.abs(parseInt(mins) - it.mins) > 1) broken.push(`length is ${mins}, file says ${it.mins}`);
      if (date && it.year && +date.slice(0, 4) !== it.year) broken.push(`year is ${date.slice(0, 4)}, file says ${it.year}`);
      if (by && !by.toLowerCase().replace(/[^a-z0-9]/g, '').includes(it.by.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6))) notes.push(`channel is ${by}`);
      if (parseInt(mins) > 20) notes.push('over 20 min'); if (vc && views(vc) < 1e5) notes.push('few views');
    }
    if (broken.length) bad++;
    console.log(`${broken.length ? '!!' : notes.length ? '! ' : '  '} ${String(d.day).padStart(2)} ${it.yt} ${String(it.mins).padStart(2)}m ${(date || '').slice(0, 7).padEnd(7)} ${(vc || '').replace(' views', '').padStart(6)}  ${it.by}: ${it.title}${broken.length || notes.length ? `   <- ${[...broken, ...notes].join('; ')}` : ''}`);
  }
}
console.log(`\n${n} videos checked, ${bad} broken`);
process.exit(bad ? 1 : 0);
