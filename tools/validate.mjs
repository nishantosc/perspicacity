// Validates every JSON content file against docs/CONTENT-SPEC.md.
// Usage: node tools/validate.mjs            (all content)
//        node tools/validate.mjs papers     (one folder: tracks | papers | investigations)
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const only = process.argv[2];
const FIELDS = ['ai', 'security', 'systems', 'cloud', 'finance', 'history', 'money', 'biotech', 'space', 'econ', 'mind', 'energy', 'ideas', 'math', 'health', 'philosophy', 'design', 'physics', 'hardware', 'startups', 'robotics'];
const errors = [];
let files = 0;

const err = (f, m) => errors.push(`${f}: ${m}`);
const isStr = v => typeof v === 'string' && v.trim().length > 0;
const isStrArr = v => Array.isArray(v) && v.length > 0 && v.every(isStr);
const ytOk = v => typeof v === 'string' && /^[A-Za-z0-9_-]{11}$/.test(v);
const urlOk = v => typeof v === 'string' && /^https:\/\//.test(v);

function recall(f, where, arr, need = 3) {
  if (!Array.isArray(arr) || arr.length < need) return err(f, `${where}: needs ${need} recall questions`);
  arr.forEach((r, i) => {
    if (!isStr(r.q)) err(f, `${where} recall[${i}]: missing q`);
    if (!Array.isArray(r.options) || r.options.length < 3 || r.options.length > 4) err(f, `${where} recall[${i}]: 3-4 options`);
    if (!Number.isInteger(r.answer) || r.answer < 0 || r.answer >= (r.options?.length || 0)) err(f, `${where} recall[${i}]: bad answer index`);
    if (!isStr(r.why)) err(f, `${where} recall[${i}]: missing why`);
  });
}
function cards(f, where, arr, min = 2) {
  if (!Array.isArray(arr) || arr.length < min) return err(f, `${where}: needs at least ${min} cards`);
  arr.forEach((c, i) => { if (!isStr(c.front) || !isStr(c.back)) err(f, `${where} cards[${i}]: front/back`); });
}
function link(f, where, l) { if (!l || !isStr(l.title) || !urlOk(l.url)) err(f, `${where}: bad link`); }
function video(f, where, v) {
  if (!ytOk(v.yt)) err(f, `${where}: bad yt id`);
  if (!isStr(v.title) || !isStr(v.by)) err(f, `${where}: title/by`);
  if (typeof v.mins !== 'number') err(f, `${where}: mins`);
}
function load(dir) {
  const d = join(root, 'data', dir);
  if (!existsSync(d)) return [];
  return readdirSync(d).filter(n => n.endsWith('.json')).map(n => {
    files++;
    const f = `data/${dir}/${n}`;
    try { return [f, JSON.parse(readFileSync(join(d, n), 'utf8'))]; }
    catch (e) { err(f, 'JSON parse error: ' + e.message); return null; }
  }).filter(Boolean);
}

if (!only || only === 'tracks') for (const [f, t] of load('tracks')) {
  if (!isStr(t.id) || !isStr(t.title) || !FIELDS.includes(t.field)) err(f, 'id/title/field');
  if (!Array.isArray(t.weeks) || !t.weeks.length) { err(f, 'weeks'); continue; }
  t.weeks.forEach(w => (w.days || []).forEach(d => {
    const where = `week ${w.week} day ${d.day}`;
    if (!Number.isInteger(d.day) || !isStr(d.title)) err(f, `${where}: day/title`);
    if (d.catchup) return;
    if (!Array.isArray(d.items) || !d.items.length) err(f, `${where}: items`);
    (d.items || []).forEach((it, i) => {
      if (it.type === 'video') video(f, `${where} item ${i}`, it);
      else if (it.type === 'link') { link(f, `${where} item ${i}`, it); }
      else err(f, `${where} item ${i}: type must be video|link`);
    });
    recall(f, where, d.recall); cards(f, where, d.cards);
  }));
}

const ids = new Set();
if (!only || only === 'papers') for (const [f, p] of load('papers')) {
  for (const k of ['id', 'title', 'authors', 'hook']) if (!isStr(p[k])) err(f, `missing ${k}`);
  if (p.demo !== undefined && (!isStr(p.demo) || !isStr(p.demoIntro))) err(f, 'demo needs demoIntro');
  if (!Number.isInteger(p.n) || !Number.isInteger(p.year)) err(f, 'n/year');
  if (!FIELDS.includes(p.field)) err(f, 'field');
  for (const k of ['story', 'idea', 'why']) if (!isStrArr(p[k])) err(f, `${k} must be an array of strings`);
  link(f, 'read', p.read);
  (p.watch || []).forEach((v, i) => video(f, `watch[${i}]`, v));
  if (p.demo && !existsSync(join(root, 'demos', `${p.demo}.js`))) err(f, `demo file demos/${p.demo}.js not found`);
  if (ids.has(p.id)) err(f, 'duplicate id'); ids.add(p.id);
  recall(f, 'paper', p.recall); cards(f, 'paper', p.cards, 3);
}

if (!only || only === 'investigations') for (const [f, x] of load('investigations')) {
  for (const k of ['id', 'date', 'title', 'hook', 'question', 'impact']) if (!isStr(x[k])) err(f, `missing ${k}`);
  if (!FIELDS.includes(x.field)) err(f, 'field');
  for (const k of ['setting', 'clues', 'reveal', 'lessons']) if (!isStrArr(x[k])) err(f, `${k} must be an array of strings`);
  if (!Array.isArray(x.timeline) || !x.timeline.every(e => isStr(e.t) && isStr(e.text))) err(f, 'timeline');
  if (!Array.isArray(x.options) || x.options.length < 3 || x.options.length > 4) err(f, '3-4 options');
  else if (x.options.filter(o => o.correct === true).length !== 1) err(f, 'exactly one correct option');
  (x.options || []).forEach((o, i) => { if (!isStr(o.text) || !isStr(o.feedback)) err(f, `option ${i}: text/feedback`); });
  if (!Array.isArray(x.sources) || !x.sources.length) err(f, 'sources'); else x.sources.forEach((s, i) => link(f, `source ${i}`, s));
  if (ids.has(x.id)) err(f, 'duplicate id'); ids.add(x.id);
  recall(f, 'investigation', x.recall); cards(f, 'investigation', x.cards);
}

if (errors.length) { console.error(errors.join('\n')); console.error(`\n${errors.length} problem(s) in ${files} file(s).`); process.exit(1); }
console.log(`OK: ${files} file(s) valid.`);
