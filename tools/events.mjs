// Writes events.ics at the repo root: a subscribable calendar of science and tech dates for the next ~12 months.
// It merges the hand-checked dates in data/events-curated.json with upcoming rocket launches from
// The Space Devs Launch Library 2 (free, no key, rate limited, so one request per run).
// Runs nightly in GitHub Actions; also runnable locally:
//   node tools/events.mjs
// It never fails the job: if the launch API is down, the curated events are still written.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'events.ics');
const HORIZON_DAYS = 395;   // about 13 months, so a year-ahead view is always full
const LAUNCH_API = 'https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=30&mode=detailed';
const DOMAIN = 'perspicacity';

const now = new Date();
const todayUTC = now.toISOString().slice(0, 10);
const horizon = new Date(now.getTime() + HORIZON_DAYS * 864e5).toISOString().slice(0, 10);

// ---- iCalendar helpers (RFC 5545) ----
const esc = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const stamp = d => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');   // 20261207T011500Z
const ymd = s => s.replace(/-/g, '');
const nextDay = s => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
// Fold to 75 octets per line (continuation lines start with one space), never splitting a UTF-8 character.
function fold(line) {
  const out = [];
  let cur = '', bytes = 0, limit = 75;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (bytes + n > limit) { out.push(cur); cur = ' '; bytes = 1; limit = 75; }
    cur += ch; bytes += n;
  }
  out.push(cur);
  return out.join('\r\n');
}
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

function vevent(e) {
  const lines = ['BEGIN:VEVENT', `UID:${e.uid}`, `DTSTAMP:${stamp(e.stamp)}`];
  if (e.start.length === 10) {
    lines.push(`DTSTART;VALUE=DATE:${ymd(e.start)}`, `DTEND;VALUE=DATE:${ymd(nextDay(e.end || e.start))}`, 'TRANSP:TRANSPARENT');
  } else {
    lines.push(`DTSTART:${stamp(e.start)}`, `DTEND:${stamp(new Date(Date.parse(e.start) + 60 * 60e3))}`);
  }
  lines.push(`SUMMARY:${esc(e.title)}`, `DESCRIPTION:${esc(e.description)}`);
  if (e.url) lines.push(`URL:${e.url}`);
  if (e.field) lines.push(`CATEGORIES:${esc(e.field)}`);
  lines.push('END:VEVENT');
  return lines;
}

// ---- Curated events ----
const events = [];
const counts = { launches: 0, curated: 0 };
let curatedStamp = now;
try {
  const cur = JSON.parse(readFileSync(join(root, 'data', 'events-curated.json'), 'utf8'));
  if (cur.updated) curatedStamp = new Date(cur.updated + 'T00:00:00Z');
  for (const c of cur.events || []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(c.date || '') || !c.title) { console.warn(`skip curated entry without a date or title: ${c.title || '?'}`); continue; }
    const last = c.end || c.date;
    if (last < todayUTC || c.date > horizon) continue;
    events.push({
      uid: `${c.date}-${slug(c.title)}@${DOMAIN}`,
      stamp: curatedStamp,
      start: c.date, end: c.end,
      title: c.title,
      field: c.field,
      description: [c.what, c.source?.url ? `Source: ${c.source.title || c.source.url} ${c.source.url}` : ''].filter(Boolean).join('\n\n'),
      url: c.source?.url,
    });
    counts.curated++;
  }
} catch (err) { console.warn(`curated events unreadable: ${err.message}`); }

// ---- Rocket launches (Launch Library 2) ----
// Keep only launches with a confirmed day: status Go or TBC, and a time precision of a day or better
// (LL2 precision ids: 0 second, 1 minute, 2 hour, 3 morning, 4 afternoon, 5 day; 6+ is week, month, quarter, year).
const firstSentence = s => { const t = String(s || '').replace(/\s+/g, ' ').trim(); const m = t.match(/^.{20,240}?[.!?](\s|$)/); return (m ? m[0] : t.slice(0, 240)).trim(); };
try {
  const res = await fetch(LAUNCH_API, { headers: { 'user-agent': 'perspicacity-events/1.0', accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  for (const l of json.results || []) {
    const status = l.status?.abbrev;
    const prec = l.net_precision?.id;
    if (!['Go', 'TBC'].includes(status) || prec == null || prec > 5 || !l.net) continue;
    const net = new Date(l.net);
    if (isNaN(net) || net < now || net.toISOString().slice(0, 10) > horizon) continue;
    const timed = prec <= 2;
    const rocket = l.rocket?.configuration?.full_name || l.rocket?.configuration?.name || 'Rocket';
    const mission = l.mission?.name || (l.name || '').split('|')[1]?.trim() || 'Launch';
    const provider = l.launch_service_provider?.name;
    const pad = [l.pad?.name, l.pad?.location?.name].filter(Boolean).join(', ');
    const why = /^(details )?(tbd|unknown)/i.test(l.mission?.description || '') ? '' : firstSentence(l.mission?.description);
    const info = (l.info_urls || []).map(i => i.url).find(u => /^https:\/\//.test(u || ''));
    const page = info || l.url;
    const when = timed
      ? `${net.toISOString().slice(0, 16).replace('T', ' ')} UTC${prec === 2 ? ' (time accurate to the hour)' : ''}${status === 'TBC' ? ', still to be confirmed' : ''}`
      : `${net.toISOString().slice(0, 10)} (UTC; exact time not yet set)${status === 'TBC' ? ', still to be confirmed' : ''}`;
    const description = [
      `${rocket} carries ${/unknown/i.test(mission) ? 'an undisclosed payload' : mission}${provider ? `, launched by ${provider}` : ''}.`,
      why ? `Why it matters: ${why}` : '',
      `When: ${when}. Launch dates often slip; check the source before the day.`,
      pad ? `Pad: ${pad}.` : '',
      l.mission?.orbit?.name && !/unknown/i.test(l.mission.orbit.name) ? `Orbit: ${l.mission.orbit.name}.` : '',
      `What to watch for: liftoff, max-Q, stage separation${/falcon|new glenn|starship/i.test(rocket) ? ' and a booster landing' : ''}, then payload deployment.`,
      `Source: ${page}`,
      info ? `Data: The Space Devs Launch Library 2 ${l.url}` : 'Data: The Space Devs Launch Library 2',
    ].filter(Boolean).join('\n');
    events.push({
      uid: `launch-${l.id}@${DOMAIN}`,
      stamp: l.last_updated || now,
      start: timed ? net.toISOString() : net.toISOString().slice(0, 10),
      title: `Launch: ${rocket} | ${mission}`,
      field: 'space',
      description,
      url: page,
    });
    counts.launches++;
  }
} catch (err) { console.warn(`launches skipped (${err.message}); writing the curated events only`); }

// ---- Write ----
events.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : a.title.localeCompare(b.title)));
const lines = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  `PRODID:-//${DOMAIN}//science and tech dates//EN`,
  'CALSCALE:GREGORIAN',
  'METHOD:PUBLISH',
  'X-WR-CALNAME:Perspicacity: science and tech dates',
  'X-WR-CALDESC:Rocket launches\\, eclipses\\, meteor showers\\, prizes and chip and tech conferences. Updated nightly.',
  'X-WR-TIMEZONE:UTC',
  'REFRESH-INTERVAL;VALUE=DURATION:PT12H',
  'X-PUBLISHED-TTL:PT12H',
  ...events.flatMap(vevent),
  'END:VCALENDAR',
];
writeFileSync(OUT, lines.map(fold).join('\r\n') + '\r\n');
console.log(`events.ics: ${events.length} events (${counts.launches} launches, ${counts.curated} curated)`);
