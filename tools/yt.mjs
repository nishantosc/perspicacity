// YouTube helper for content writers (no API key needed).
//   node tools/yt.mjs search "welch labs alexnet"      -> top results: id | title | channel | length | age
//   node tools/yt.mjs check ID [ID ...]                -> id | title | channel | minutes | published | playable
//   node tools/yt.mjs channel @handle                  -> channel id (UC...) for a handle
const [, , cmd, ...args] = process.argv;
const UA = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36', 'accept-language': 'en-US,en;q=0.9', cookie: 'CONSENT=YES+1; SOCS=CAI' };
const get = async url => (await fetch(url, { headers: UA })).text();
const unesc = s => s?.replace(/\\u0026/g, '&').replace(/\\"/g, '"').replace(/\\\\/g, '\\');

async function search(q) {
  const html = await get('https://www.youtube.com/results?search_query=' + encodeURIComponent(q));
  const out = [], re = /"videoRenderer":\{"videoId":"([\w-]{11})"/g; let m;
  while ((m = re.exec(html)) && out.length < 6) {
    const w = html.slice(m.index, m.index + 6000);
    const t = w.match(/"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/)?.[1];
    const c = w.match(/"ownerText":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/)?.[1];
    const d = w.match(/"lengthText":\{[^}]*\}\},"simpleText":"([^"]+)"/)?.[1] || w.match(/"simpleText":"(\d+:\d{2}(?::\d{2})?)"/)?.[1];
    const p = w.match(/"publishedTimeText":\{"simpleText":"([^"]+)"/)?.[1];
    out.push([m[1], unesc(t), unesc(c), d, p].join(' | '));
  }
  console.log(out.join('\n') || 'no results');
}
async function check(id) {
  const html = await get('https://www.youtube.com/watch?v=' + id);
  const t = html.match(/"videoDetails":\{"videoId":"[\w-]{11}","title":"((?:[^"\\]|\\.)*)","lengthSeconds":"(\d+)"/);
  const a = html.match(/"ownerChannelName":"((?:[^"\\]|\\.)*)"/)?.[1];
  const pd = html.match(/"publishDate":"([^"]+)"/)?.[1]?.slice(0, 10);
  const ps = html.match(/"playabilityStatus":\{"status":"(\w+)"/)?.[1];
  const emb = /"playableInEmbed":true/.test(html);
  if (!t) {
    // Watch page blocked (rate limit / consent wall): fall back to the official oEmbed endpoint.
    const r = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${id}&format=json`);
    if (r.ok) { const o = await r.json(); return [id, o.title, o.author_name, '? min (oEmbed fallback)', '', 'OK', 'embeddable'].join(' | '); }
    return `${id} | NOT FOUND | oEmbed HTTP ${r.status}${r.status === 401 ? ' (embedding disabled)' : ''}`;
  }
  return [id, unesc(t[1]), unesc(a), Math.round(+t[2] / 60) + ' min', pd, ps, emb ? 'embeddable' : 'NOT embeddable'].join(' | ');
}
async function channel(handle) {
  const html = await get('https://www.youtube.com/' + (handle.startsWith('@') ? handle : '@' + handle));
  console.log(handle, '->', html.match(/"externalId":"(UC[\w-]{22})"/)?.[1] || html.match(/"channelId":"(UC[\w-]{22})"/)?.[1] || 'not found');
}

if (cmd === 'search') await search(args.join(' '));
else if (cmd === 'check') for (const id of args) console.log(await check(id));
else if (cmd === 'channel') for (const hnd of args) await channel(hnd);
else console.log('usage: node tools/yt.mjs search <query> | check <id...> | channel <@handle...>');
