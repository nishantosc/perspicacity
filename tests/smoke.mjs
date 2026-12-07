// Smoke test: opens every kind of page at phone, tablet and laptop widths, and in every look,
// and fails if a page throws an error, logs one, never finishes loading, or scrolls sideways.
//   node tests/smoke.mjs            (uses Playwright's Chromium; locally PW_CHANNEL=msedge or chrome works too)
//   node tests/smoke.mjs --quick    (fewer pages, phone width only)
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { readdirSync } from 'node:fs';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const QUICK = process.argv.includes('--quick');

// ---- 1. Every script parses ----
const jsFiles = d => readdirSync(join(ROOT, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? jsFiles(join(d, e.name)) : e.name.endsWith('.js') ? [join(d, e.name)] : []);
const syntax = [];
for (const f of [...jsFiles('js'), ...jsFiles('demos'), 'sw.js']) {
  try { execFileSync(process.execPath, ['--check', join(ROOT, f)], { stdio: 'pipe' }); } catch (e) { syntax.push(`${f}: ${String(e.stderr).split('\n').slice(0, 4).join(' ')}`); }
}
if (syntax.length) { console.error('Syntax errors:\n' + syntax.join('\n')); process.exit(1); }
console.log(`Syntax: ${jsFiles('js').length + jsFiles('demos').length + 1} files OK`);

// ---- 2. A tiny static server for the site ----
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.ics': 'text/calendar' };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([\\/])+/, '');
  const file = join(ROOT, path || 'index.html');
  if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  try {
    const f = (await stat(file)).isDirectory() ? join(file, 'index.html') : file;
    res.writeHead(200, { 'Content-Type': TYPES[extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(await readFile(f));
  } catch { res.writeHead(404).end(); }
}).listen(0);
const BASE = `http://127.0.0.1:${server.address().port}/`;

// ---- 3. The pages ----
const first = (dir, ext = '.json') => readdirSync(join(ROOT, dir)).filter(f => f.endsWith(ext)).sort()[0]?.replace(ext, '');
const caseId = JSON.parse(await readFile(join(ROOT, 'data/investigations', first('data/investigations') + '.json'), 'utf8')).id;
const ROUTES = QUICK ? ['', 'bits', 'reels', 'learn', 'play', 'you'] : [
  '', 'bits', 'reels', 'learn', 'play', 'you', 'settings', 'papers', 'paper/bitcoin', 'cases', `case/${caseId}`,
  'tracks', 'tracks/history', 'day/history/1', 'library', 'timeline', 'journal', 'glossary', 'recall',
  `toy/${first('data/playground')}`, 'toy/next-word', 'arcade/duel', 'scam', 'logicrush', 'connections', 'timeline-drop',
  'incident', 'boss', 'brain', 'crossword', 'voice', 'desk',
];
const WIDTHS = QUICK ? [360] : [360, 768, 1280];
const LOOKS = [...(await readFile(join(ROOT, 'js/looks.js'), 'utf8')).matchAll(/\bid: '([a-z-]+)'/g)].map(m => m[1]);

// Noise that is not the app's fault: offline third-party embeds, fonts, and the like.
const IGNORE = [/youtube|ytimg|googlevideo|doubleclick|google-analytics/i, /net::ERR_/i, /Failed to load resource/i, /favicon/i, /ResizeObserver loop/i];
const ignorable = t => IGNORE.some(re => re.test(t));

const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
const failures = [];
let checked = 0;

async function visit(page, route, width, look) {
  const errors = [];
  const onErr = e => { if (!ignorable(String(e))) errors.push('pageerror: ' + String(e.message || e).split('\n')[0]); };
  const onCon = m => { if (m.type() === 'error' && !ignorable(m.text())) errors.push('console: ' + m.text().slice(0, 200)); };
  page.on('pageerror', onErr); page.on('console', onCon);
  await page.setViewportSize({ width, height: width < 600 ? 780 : 860 });
  if (look) await page.evaluate(l => localStorage.setItem('pp.look', l), look);
  await page.goto(BASE + '#/' + route);
  await page.reload(); // a clean render for this look and width
  let loaded = true;
  try {
    await page.waitForFunction(() => {
      const m = document.getElementById('main');
      return m && m.children.length && !m.querySelector('.skel-view') && !/^Loading/.test(m.innerText.trim());
    }, null, { timeout: 12000 });
  } catch { loaded = false; }
  await page.waitForTimeout(400);
  const r = await page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const wide = document.documentElement.scrollWidth > w + 1;
    // Name the element that pokes out, so the report says where to look.
    let culprit = '';
    if (wide) for (const el of document.querySelectorAll('body *')) {
      const b = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      if (b.right > w + 1 && b.width > 0 && cs.position !== 'fixed' && !el.closest('[aria-hidden=true], .reels')) { culprit = el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''); break; }
    }
    return { wide, scroll: document.documentElement.scrollWidth, w, culprit, notFound: /Page not found/.test(document.getElementById('main')?.innerText || '') };
  });
  page.off('pageerror', onErr); page.off('console', onCon);
  const where = `#/${route} @${width}${look ? ' look=' + look : ''}`;
  if (!loaded) failures.push(`${where}: never finished loading`);
  if (r.notFound) failures.push(`${where}: page not found`);
  if (r.wide) failures.push(`${where}: scrolls sideways (${r.scroll}px in ${r.w}px)${r.culprit ? ' — ' + r.culprit : ''}`);
  for (const e of [...new Set(errors)]) failures.push(`${where}: ${e}`);
  checked++;
}

const ctx = await browser.newContext({ serviceWorkers: 'block' });
await ctx.addInitScript(() => { sessionStorage.setItem('pp.splash', '1'); });
await ctx.route(/generativelanguage\.googleapis\.com/, r => r.abort());
const page = await ctx.newPage();
await page.goto(BASE);

for (const width of WIDTHS) for (const route of ROUTES) await visit(page, route, width);
// Every look, on the busiest pages, at phone width.
if (!QUICK) for (const look of LOOKS) for (const route of ['', 'bits', 'reels']) await visit(page, route, 360, look);

await browser.close(); server.close();
console.log(`Checked ${checked} page loads (${ROUTES.length} pages × ${WIDTHS.length} widths${QUICK ? '' : ` + ${LOOKS.length} looks`}).`);
if (failures.length) { console.error(`\n${failures.length} problem(s):\n` + failures.map(f => '  ✗ ' + f).join('\n')); process.exit(1); }
console.log('All good.');
