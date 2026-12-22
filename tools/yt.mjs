// YouTube helper for content writers (no API key needed).
//   node tools/yt.mjs search "welch labs alexnet"      -> results: id | title | channel | length | age | views
//        add --max=20 to hide videos longer than 20 minutes; several queries: separate them with "//"
//   node tools/yt.mjs check ID [ID ...]                -> id | title | channel | minutes | published | views | playable | embeddable
//   node tools/yt.mjs text ID [ID ...]                 -> what is actually said in the video (captions), to check a pick teaches what the day needs
//        add --chars=3000 to see only the start, middle and end; default is the whole transcript
//   node tools/yt.mjs channel @handle                  -> channel id (UC...) for a handle
import { mkdirSync, readFileSync, writeFileSync, statSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
const [, , cmd, ...raw] = process.argv;
const args = raw.filter(a => !/^--\w+=/.test(a)), opt = Object.fromEntries(raw.filter(a => /^--\w+=/.test(a)).map(a => a.slice(2).split('=')));
const UA = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36', 'accept-language': 'en-US,en;q=0.9', cookie: 'CONSENT=YES+1; SOCS=CAI' };
// Be polite: answers are kept for a week, and every run on this computer shares one pace (a request every 0.6 s),
// so several writers working at once don't get blocked.
const DIR = join(tmpdir(), 'perspicacity-yt'); mkdirSync(DIR, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function turn(kind = 'page', gap = 600) {
  const lock = join(DIR, 'lock-' + kind), last = join(DIR, 'last-' + kind);
  for (; ;) {
    try { mkdirSync(lock); break; } catch { try { if (Date.now() - statSync(lock).mtimeMs > 15000) rmdirSync(lock); } catch { } await sleep(60 + Math.random() * 90); }
  }
  try { let at = 0; try { at = +readFileSync(last, 'utf8'); } catch { } const wait = at + gap - Date.now(); if (wait > 0) await sleep(wait); writeFileSync(last, String(Date.now())); }
  finally { try { rmdirSync(lock); } catch { } }
}
async function cached(key, fn) {
  const f = join(DIR, createHash('sha1').update(key).digest('hex') + '.txt');
  try { if (Date.now() - statSync(f).mtimeMs < 7 * 864e5) return readFileSync(f, 'utf8'); } catch { }
  const v = await fn(); if (v) writeFileSync(f, v);
  return v;
}
async function polite(url, init, kind, gap) {
  for (let i = 0; i < 3; i++) {
    await turn(kind, gap);
    try { const r = await fetch(url, init); if (r.status !== 429 && r.status < 500) return r; } catch (e) { if (i === 2) throw new Error('YouTube is not answering right now (too many requests?). Wait a few minutes. ' + (e.cause?.message || e.message)); }
    await sleep(4000 * (i + 1));
  }
  throw new Error('YouTube says too many requests. Wait a few minutes.');
}
const get = async url => (await polite(url, { headers: UA })).text();
const unesc = s => s?.replace(/\\u0026/g, '&').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
const entities = s => s.replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const human = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M views' : n >= 1e3 ? Math.round(n / 1e3) + 'K views' : `${n} views`;
const secs = d => d ? d.split(':').reduce((a, x) => a * 60 + +x, 0) : 0;

async function search(q) {
  const json = await cached('search:' + q, async () => {
    const r = await polite('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
      method: 'POST', headers: { ...UA, 'content-type': 'application/json' },
      body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20241201.00.00', hl: 'en', gl: 'US' } }, query: q }),
    });
    const found = [], walk = o => { if (!o || typeof o !== 'object') return; if (o.videoRenderer?.videoId) { const v = o.videoRenderer; found.push([v.videoId, v.title?.runs?.map(x => x.text).join(''), v.ownerText?.runs?.map(x => x.text).join(''), v.lengthText?.simpleText, v.publishedTimeText?.simpleText, v.shortViewCountText?.simpleText || v.viewCountText?.simpleText]); return; } Object.values(o).forEach(walk); };
    walk(await r.json());
    return found.length ? JSON.stringify(found) : '';
  });
  const list = JSON.parse(json || '[]').filter(v => !opt.max || (v[3] && secs(v[3]) <= opt.max * 60 + 59)).slice(0, +opt.n || 10);
  return `# ${q}\n` + (list.map(v => v.map(x => x || '').join(' | ')).join('\n') || 'no results');
}
const check = id => cached('check:' + id, () => checkNow(id));
async function checkNow(id) {
  const html = await get('https://www.youtube.com/watch?v=' + id);
  const t = html.match(/"videoDetails":\{"videoId":"[\w-]{11}","title":"((?:[^"\\]|\\.)*)","lengthSeconds":"(\d+)"/);
  const a = html.match(/"ownerChannelName":"((?:[^"\\]|\\.)*)"/)?.[1];
  const pd = html.match(/"publishDate":"([^"]+)"/)?.[1]?.slice(0, 10);
  const ps = html.match(/"playabilityStatus":\{"status":"(\w+)"/)?.[1];
  const vc = html.match(/"viewCount":"(\d+)"/)?.[1];
  const emb = /"playableInEmbed":true/.test(html);
  if (!t) {
    // Watch page blocked (rate limit / consent wall): fall back to the official oEmbed endpoint.
    const r = await polite(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${id}&format=json`);
    if (r.ok) { const o = await r.json(); return [id, o.title, o.author_name, '? min (oEmbed fallback)', '', '', 'OK', 'embeddable'].join(' | '); }
    return `${id} | NOT FOUND | oEmbed HTTP ${r.status}${r.status === 401 ? ' (embedding disabled)' : ''}`;
  }
  return [id, unesc(t[1]), unesc(a), Math.round(+t[2] / 60) + ' min', pd, vc ? human(+vc) : '', ps, emb ? 'embeddable' : 'NOT embeddable'].join(' | ');
}
async function text(id) {
  const [head, ...rest] = (await textNow(id)).split('\n');
  let s = rest.join('\n'); const n = +opt.chars || 0;
  if (n && s.length > n) { const k = Math.floor(n / 3), mid = Math.floor(s.length / 2 - k / 2); s = [s.slice(0, k), s.slice(mid, mid + k), s.slice(-k)].join('\n [...] '); }
  return `${head}\n${s}`;
}
// Captions when YouTube gives them; otherwise the description, which usually lists the chapters.
async function textNow(id) {
  const info = JSON.parse(await cached('player:' + id, async () => {
    const r = await polite('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'com.google.android.youtube/20.10.38 (Linux; U; Android 11) gzip' },
      body: JSON.stringify({ context: { client: { clientName: 'ANDROID', clientVersion: '20.10.38', androidSdkVersion: 30, hl: 'en' } }, videoId: id }),
    });
    const j = await r.json(), tr = (j.captions?.playerCaptionsTracklistRenderer?.captionTracks || []).filter(x => /^en/.test(x.languageCode));
    return JSON.stringify({ title: j.videoDetails?.title, by: j.videoDetails?.author, about: j.videoDetails?.shortDescription || '', url: (tr.find(x => x.kind !== 'asr') || tr[0])?.baseUrl || '' });
  }));
  const head = `## ${id} | ${info.title || '?'} | ${info.by || '?'}`, about = why => `${head}\n(${why}; description:) ${info.about.replace(/https?:\S+/g, '').replace(/\s+/g, ' ').slice(0, 1800)}`;
  if (!info.url) return about('no English captions');
  try {
    return await cached('text:' + id, async () => {
      await turn('captions', 2500);
      const r = await fetch(info.url.replace('&fmt=srv3', ''), { headers: UA }); if (!r.ok) throw new Error('captions refused');
      const s = [...(await r.text()).matchAll(/<(?:text|p)[^>]*>([\s\S]*?)<\/(?:text|p)>/g)].map(x => entities(entities(x[1].replace(/<[^>]+>/g, '')))).join(' ').replace(/\s+/g, ' ').trim();
      if (!s) throw new Error('captions empty');
      return `${head}\n${s}`;
    });
  } catch (e) { return about(e.message); }
}
async function channel(handle) {
  const html = await get('https://www.youtube.com/' + (handle.startsWith('@') ? handle : '@' + handle));
  console.log(handle, '->', html.match(/"externalId":"(UC[\w-]{22})"/)?.[1] || html.match(/"channelId":"(UC[\w-]{22})"/)?.[1] || 'not found');
}

// Four at a time: quick, without hammering YouTube.
process.on('uncaughtException', e => { console.error(String(e.message || e)); process.exit(1); });
const batches = async (list, fn, sep = '\n') => { for (let i = 0; i < list.length; i += 4) console.log((await Promise.all(list.slice(i, i + 4).map(fn))).join(sep)); };
if (cmd === 'search') await batches(args.join(' ').split('//').map(x => x.trim()).filter(Boolean), search);
else if (cmd === 'check') await batches(args, check);
else if (cmd === 'text') await batches(args, text, '\n\n');
else if (cmd === 'channel') for (const hnd of args) await channel(hnd);
else console.log('usage: node tools/yt.mjs search <query> [--max=20] | check <id...> | text <id...> [--chars=3000] | channel <@handle...>');
