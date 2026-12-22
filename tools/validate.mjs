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

const words = s => String(s || '').trim().split(/\s+/).filter(Boolean).length;
if (!only || only === 'tracks') {
  const usedIn = new Map(); // one video, one track
  for (const [f, t] of load('tracks')) {
    if (!isStr(t.id) || !isStr(t.title) || !isStr(t.blurb) || !FIELDS.includes(t.field)) err(f, 'id/title/blurb/field');
    if (!Array.isArray(t.weeks) || !t.weeks.length) { err(f, 'weeks'); continue; }
    let n = 0; const dayIds = new Set();
    t.weeks.forEach((w, wi) => {
      if (w.week !== wi + 1 || !isStr(w.title) || !(w.days || []).length) err(f, `chapter ${wi + 1}: week number, title and days`);
      (w.days || []).forEach(d => {
        const where = `day ${d.day}`; n++;
        if (d.day !== n) err(f, `${where}: day numbers must run 1, 2, 3 (expected ${n})`);
        if (!/^[a-z][a-z0-9-]*$/.test(d.id || '') || dayIds.has(d.id)) err(f, `${where}: needs a unique name in id, like "attention" (not a number)`);
        for (const k of ['title', 'hook', 'takeaway']) if (!isStr(d[k])) err(f, `${where}: missing ${k}`);
        if (words(d.takeaway) > 45) err(f, `${where}: takeaway is too long to read from across a table`);
        if (!Array.isArray(d.items) || !d.items.length) err(f, `${where}: items`);
        (d.items || []).forEach((it, i) => {
          const at = `${where} item ${i}`;
          if (it.type === 'video') {
            video(f, at, it);
            if (it.start || it.end) err(f, `${at}: no pieces of longer videos`);
            if (it.mins > 22) err(f, `${at}: ${it.mins} minutes is too long (22 at most)`);
            if (!Number.isInteger(it.year)) err(f, `${at}: year`);
            if (usedIn.has(it.yt)) err(f, `${at}: ${it.yt} is already used in ${usedIn.get(it.yt)}`); usedIn.set(it.yt, `${t.id} day ${d.day}`);
          } else if (it.type === 'read') {
            if (!isStr(it.title) || typeof it.mins !== 'number' || !Array.isArray(it.slides) || it.slides.length < 4 || !it.slides.every(s => isStr(s.h) && isStr(s.text))) err(f, `${at}: an explainer needs title, mins and slides with h and text`);
            if (!Array.isArray(it.sources) || it.sources.length < 2) err(f, `${at}: an explainer needs two sources`); else it.sources.forEach((s, j) => link(f, `${at} source ${j}`, s));
          } else err(f, `${at}: type must be video or read`);
        });
        if ((d.items || []).reduce((a, it) => a + (it.mins || 0), 0) > 25) err(f, `${where}: more than 25 minutes in one sitting`);
        recall(f, where, d.recall); cards(f, where, d.cards);
        (d.recall || []).forEach((r, i) => { if (r.back && !dayIds.has(r.back)) err(f, `${where} recall[${i}]: back must name an earlier day`); });
        dayIds.add(d.id);
      });
    });
  }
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

// Reveal cards (data/kinds/) and stories (data/stories/).
const quizOk = (o, a) => Array.isArray(o) && o.length >= 2 && o.length <= 4 && o.every(isStr) && Number.isInteger(a) && a >= 0 && a < o.length;
const kindIds = new Set();
if (!only || only === 'kinds') for (const [f, file] of load('kinds')) {
  const kind = file.kind;
  if (!['myth', 'why', 'place', 'chart'].includes(kind)) { err(f, 'kind must be myth|why|place|chart'); continue; }
  (file.items || []).forEach((x, i) => {
    const w = `item ${i} (${x.id})`;
    if (!isStr(x.id) || kindIds.has(kind + x.id)) err(f, `${w}: missing or duplicate id`); kindIds.add(kind + x.id);
    if (!FIELDS.includes(x.field)) err(f, `${w}: field`);
    link(f, `${w} source`, x.source);
    if (kind === 'myth') { if (!isStr(x.claim) || !['myth', 'fact'].includes(x.verdict) || !isStrArr(x.story)) err(f, `${w}: claim, verdict (myth|fact), story[]`); }
    if (kind === 'why') { if (!isStr(x.q) || !isStrArr(x.a)) err(f, `${w}: q, a[]`); }
    if (kind === 'place') { if (!isStr(x.name) || !/^[a-z]{2}$/.test(x.iso || '') || !isStrArr(x.clues) || !isStrArr(x.reveal) || !quizOk(x.options, x.answer) || x.options[x.answer] !== x.name) err(f, `${w}: name, iso, clues[], reveal[], options with the answer = name`); }
    if (kind === 'chart') {
      const P = x.points;
      if (!isStr(x.title) || !isStr(x.unit) || !isStr(x.q) || !isStr(x.why) || !quizOk(x.options, x.answer)) err(f, `${w}: title, unit, q, why, options/answer`);
      if (!Array.isArray(P) || P.length < 4 || !P.every((p, j) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && (!x.log || p[1] > 0) && (!j || p[0] > P[j - 1][0]))) err(f, `${w}: points [[year, value]] in year order`);
      if (!Number.isInteger(x.cut) || x.cut < 1 || x.cut >= (P?.length || 0) - 1) err(f, `${w}: cut must leave points on both sides`);
    }
  });
}
if (!only || only === 'stories') for (const [f, file] of load('stories')) (file.stories || []).forEach((x, i) => {
  const w = `story ${i} (${x.id})`;
  if (!isStr(x.id) || !isStr(x.title) || !isStr(x.hook) || !FIELDS.includes(x.field)) err(f, `${w}: id, title, hook, field`);
  if (!Array.isArray(x.slides) || x.slides.length < 3 || !x.slides.every(s => isStr(s.h) && isStr(s.text))) err(f, `${w}: slides need h and text`);
  if (x.q && !quizOk(x.options, x.answer)) err(f, `${w}: options/answer`);
  (x.sources || []).forEach((s, j) => link(f, `${w} source ${j}`, s));
});

if (errors.length) { console.error(errors.join('\n')); console.error(`\n${errors.length} problem(s) in ${files} file(s).`); process.exit(1); }
console.log(`OK: ${files} file(s) valid.`);
