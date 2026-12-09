import { h, icon, md, toast, todayKey, addDays, FIELDS, fieldChip, fmtMins, esc } from '../util.js';
import { recapSettings } from '../recap.js';
import { glossarySettings } from '../glossary.js';
import { deskSettings } from './desk.js';
import { notifySettings } from '../notify.js';
import { calendarSettings } from '../calendar.js';
import { reelsSettings } from './reels.js';
import { store } from '../store.js';
const rerender = () => document.getElementById('main')?.dispatchEvent(new Event('rerender'));
import * as C from '../content.js';
import { deckStats } from '../srs.js';
import { voices, canSpeak, speakOnce, listenBar, rankedVoices, voiceScore } from '../listen.js';
import { GEMINI_VOICES } from '../gemini-voice.js';
import { syncSettings } from '../sync.js';
import { resetTips } from '../tips.js';
import { resolvedDark, startSky, skyLabel, rankTitle } from '../fx.js';
import { applyTheme } from '../theme.js';
import { lookPicker } from '../looks.js';

// ---------- You: level, heatmap, map of computing, links ----------
export async function youView(root) {
  const lv = store.level(), st = deckStats();
  const days = (await Promise.all((await C.tracks()).map(C.trackDays))).flat();
  const papers = await C.papers(), cases = await C.investigations();
  root.append(h('h1', {}, 'Your map'), h('p', { class: 'muted' }, `${rankTitle(lv.lvl)} · ${skyLabel().toLowerCase()} sky`),
    h('div', { class: 'stats3' },
      h('div', { class: 'stat' }, h('span', {}, String(lv.lvl)), h('small', {}, 'level')),
      h('div', { class: 'stat', title: `Best: ${store.bestStreak()} days${store.freezes() ? ` · ${store.freezes()} streak freeze${store.freezes() > 1 ? 's' : ''}` : ''}` }, h('span', {}, String(store.streak())), h('small', {}, 'streak'), h('small', { class: 'stat-sub' }, `best ${store.bestStreak()}${store.freezes() ? ` · ${store.freezes()}❄` : ''}`)),
      h('div', { class: 'stat' }, h('span', {}, String(lv.xp)), h('small', {}, 'XP'))));

  root.append((await import('./brain.js')).profileCard());
  try { root.append((await import('./boss.js')).trophyBadges()); } catch (e) { console.warn(e); }
  root.append(h('section', { class: 'card' }, h('h2', {}, icon('stars'), ' Map of computing'),
    h('p', { class: 'muted small' }, 'Every star is a day, paper or case. Finish it and the star lights up. Tap a star to open it.'),
    constellation(days, papers, cases)));
  root.append(h('section', { class: 'card' }, h('h2', {}, icon('calendar'), ' Last 20 weeks'), heatmap()));

  const links = [
    ['#/tracks', 'route', 'Tracks', 'Every field’s day-by-day plan'],
    ['#/library', 'books', 'Library', 'Books, podcasts, blogs, channels'],
    ['#/timeline', 'timeline', 'Timeline', 'History of computing, plus a game'],
    ['#/journal', 'notebook', 'Journal', `${store.get().journal.length} entries`],
    ['#/glossary', 'vocabulary', 'Glossary', `${Object.values(store.get().glossary || {}).filter(t => t && !t.del).length} words you defined or quoted`],
    ['#/crossword', 'grid-pattern', 'Crossword of the week', 'Built every Monday from the words you met'],
    ['#/desk', 'device-desktop', 'Desk mode', 'A calm slideshow for a spare screen'],
    ['#/settings', 'settings', 'Settings', 'Theme, pace, sync between devices'],
  ];
  if (window.__installPrompt && !matchMedia('(display-mode: standalone)').matches) root.append(h('button', { class: 'btn primary', onclick: async () => { const p = window.__installPrompt; p.prompt(); await p.userChoice; window.__installPrompt = null; } }, icon('device-mobile'), 'Install Perspicacity as an app'));
  root.append(h('div', { class: 'grid2' }, links.map(([href, ic, t, d]) => h('a', { class: 'card tile', href }, h('h3', {}, icon(ic), ' ', t), h('p', { class: 'muted small' }, d)))));
  try { root.append((await import('../recap.js')).recapHistory()); } catch (e) { console.warn(e); }
  root.append(h('p', { class: 'muted small center' }, `${Object.keys(store.get().done).length} things finished · ${st.total} cards · started ${store.get().created}`));
}

function constellation(days, papers, cases) {
  const fieldsOrder = Object.keys(FIELDS);
  const stars = [];
  days.filter(d => !d.catchup).forEach(d => stars.push({ f: d.field, key: d.key, href: '#/tracks/' + d.track, label: d.title }));
  papers.forEach(p => stars.push({ f: p.field, key: 'paper:' + p.id, href: '#/paper/' + p.id, label: p.title, big: true }));
  cases.forEach(x => stars.push({ f: x.field, key: 'inv:' + x.id, href: '#/case/' + x.id, label: x.title, big: true }));
  const W = 400, Hh = 400, cx = W / 2, cy = Hh / 2, RING = 140, RMAX = 34;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${Hh}`); svg.setAttribute('class', 'constellation'); svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Map of computing: stars light up as you finish things');
  const ns = (tag, a) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in a) e.setAttribute(k, a[k]); return e; };
  let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  fieldsOrder.forEach((f, fi) => {
    const ang = -Math.PI / 2 + fi * (2 * Math.PI / fieldsOrder.length);
    const fx = cx + Math.cos(ang) * RING, fy = cy + Math.sin(ang) * RING;
    const mine = stars.filter(s => s.f === f);
    const lit = mine.filter(s => store.isDone(s.key)).length;
    const g = ns('g', {});
    g.append(ns('circle', { cx: fx, cy: fy, r: RMAX + 6, class: 'c-halo', style: `stroke:${FIELDS[f].hue}` }));
    const label = ns('text', { x: fx, y: fy < cy - 10 ? fy - RMAX - 10 : fy + RMAX + 16, 'text-anchor': 'middle', class: 'c-label' });
    label.textContent = `${FIELDS[f].name} ${mine.length ? `${lit}/${mine.length}` : ''}`;
    g.append(label);
    let prev = null;
    mine.forEach((s, i) => {
      const r = RMAX * Math.sqrt((i + .5) / Math.max(mine.length, 8)), a = i * 2.39996 + rnd() * .3;
      const x = fx + Math.cos(a) * r, y = fy + Math.sin(a) * r;
      const on = store.isDone(s.key);
      if (prev && on && prev.on) g.append(ns('line', { x1: prev.x, y1: prev.y, x2: x, y2: y, class: 'c-line', style: `stroke:${FIELDS[f].hue}` }));
      const a2 = ns('a', { href: s.href }); const t = ns('title', {}); t.textContent = s.label + (on ? ' (done)' : '');
      const c = ns('circle', { cx: x, cy: y, r: s.big ? 3.6 : 2.4, class: on ? 'c-star on' : 'c-star', style: on ? `fill:${FIELDS[f].hue}` : '' });
      a2.append(t, c); g.append(a2);
      prev = { x, y, on };
    });
    svg.append(g);
  });
  return svg;
}

function heatmap() {
  const act = store.get().activity, wrap = h('div', { class: 'heat' });
  const end = todayKey(); const start = addDays(end, -7 * 20 + 1 - new Date().getDay());
  let d = start;
  while (d <= end) {
    const n = act[d] || 0;
    wrap.append(h('span', { class: 'cell', title: `${d}: ${n} action${n === 1 ? '' : 's'}`, 'data-l': n === 0 ? 0 : n < 3 ? 1 : n < 6 ? 2 : n < 10 ? 3 : 4 }));
    d = addDays(d, 1);
  }
  return h('div', {}, wrap, h('p', { class: 'muted small' }, 'Each square is a day; darker means more done.'));
}

// ---------- Tracks overview ----------
export async function tracksView(root, id) {
  const ts = await C.tracks();
  const order = store.get().settings.order;
  if (!id) {
    root.append(h('h1', {}, 'Tracks'), h('p', { class: 'muted' }, 'The catch-up phase goes one field at a time, in this order. Change the order in settings.'));
    const sorted = [...ts].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    const grid = h('div', { class: 'track-grid' });
    sorted.forEach(t => {
      const ds = C.trackDays(t); const done = ds.filter(d => store.isDone(d.key)).length;
      grid.append(h('a', { class: 'card tile track-card', href: '#/tracks/' + t.id, style: { '--hue': FIELDS[t.field]?.hue || 'var(--accent)' } }, h('div', { class: 'row' }, fieldChip(t.field), h('span', { class: 'muted small' }, `${t.weeks.length} weeks · ${ds.length} days`)),
        h('h3', {}, t.title), h('p', { class: 'muted small' }, t.blurb), h('div', { class: 'bar thin' }, h('div', { style: { width: `${Math.round(100 * done / ds.length)}%` } }))));
    });
    root.append(grid);
    const planned = order.filter(o => !ts.find(t => t.id === o));
    if (planned.length) root.append(h('p', { class: 'muted small' }, `Coming: ${planned.map(p => FIELDS[p]?.name || p).join(', ')}.`));
    return;
  }
  const t = ts.find(x => x.id === id);
  if (!t) { root.append(h('p', {}, 'Track not found.')); return; }
  const P = await import('../plan.js');
  const mine = P.pickedTrack() === t.id;
  root.append(h('a', { class: 'back', href: '#/tracks' }, icon('arrow-left'), 'Tracks'), h('h1', {}, t.title), h('p', { class: 'muted' }, t.blurb),
    mine ? h('p', { class: 'good small' }, icon('circle-check'), ' This is your track. Today’s mission comes from here.')
      : h('button', { class: 'btn primary', onclick: () => { P.chooseTrack(t.id); toast('Today’s mission now comes from ' + t.title); location.hash = '#/'; } }, icon('route'), 'Make this my track'));
  t.weeks.forEach(w => {
    const sec = h('section', { class: 'card' }, h('h2', {}, `Week ${w.week}: ${w.title}`));
    w.days.forEach(d => {
      const key = `day:${t.id}:${d.day}`, done = store.isDone(key);
      const mins = (d.items || []).reduce((a, i) => a + (i.mins || 0), 0);
      sec.append(h('details', { class: 'dayrow' + (done ? ' done' : '') },
        h('summary', {}, done ? icon('circle-check') : icon('circle'), ' ', h('a', { href: `#/day/${t.id}/${d.day}` }, `Day ${d.day}: ${d.title}`), mins ? h('span', { class: 'muted small' }, ` · ${fmtMins(mins)}`) : null),
        h('ul', { class: 'small' }, (d.items || []).map(it => h('li', {}, h('a', { href: it.type === 'video' ? `https://www.youtube.com/watch?v=${it.yt}${it.start ? `&t=${it.start}s` : ''}` : it.url, target: '_blank', rel: 'noopener' }, it.title), ` · ${it.by || ''}`)))));
    });
    root.append(sec);
  });
  // The finale: a boss built from the whole track.
  try {
    const { bossStatus } = await import('./boss.js');
    const bs = bossStatus(t.id, t);
    root.append(h('a', { class: 'card tile', href: '#/boss/' + t.id, style: { '--hue': FIELDS[t.field]?.hue } },
      h('h3', {}, icon(bs.won ? 'trophy' : 'swords'), bs.won ? ' Boss defeated. Rematch?' : bs.unlocked ? ' Face the boss' : ' Practise the boss'),
      h('p', { class: 'muted small' }, bs.won ? 'Your trophy is on your map.' : bs.unlocked ? 'Ten questions from the whole track. Win a trophy.' : `Unlocks at ${bs.need} of ${bs.total} days (${bs.done} done). Practise any time.`)));
  } catch (e) { console.warn(e); }
}

// ---------- Library ----------
export async function libraryView(root) {
  const libs = await C.library();
  root.append(h('h1', {}, 'Library'), h('p', { class: 'muted' }, 'Story-driven books, podcasts for the commute, the best engineering blogs, channels and talks. Tick what you’ve finished.'));
  if (!libs.length) { root.append(h('p', { class: 'muted' }, 'The library is being stocked.')); return; }
  const kinds = [['books', 'book', 'Books'], ['podcasts', 'headphones', 'Podcasts'], ['talks', 'presentation', 'Talks'], ['blogs', 'rss', 'Blogs'], ['channels', 'brand-youtube', 'Channels']];
  const filt = h('div', { class: 'row chips-filter' });
  const body = h('div', { class: 'stack' });
  let current = 'all';
  const draw = () => {
    body.replaceChildren();
    libs.filter(l => current === 'all' || l.field === current).forEach(l => {
      const sec = h('section', { class: 'card' }, h('h2', {}, fieldChip(l.field)));
      kinds.forEach(([k, ic, label]) => {
        if (!l[k]?.length) return;
        sec.append(h('h3', {}, icon(ic), ' ', label));
        l[k].forEach((it, i) => {
          const key = `lib:${l.field}:${k}:${i}`;
          const url = it.url || (it.yt ? `https://www.youtube.com/watch?v=${it.yt}` : null);
          sec.append(h('div', { class: 'libitem' },
            h('label', { class: 'tick' }, h('input', { type: 'checkbox', checked: store.isDone(key), onchange: e => e.target.checked ? store.markDone(key, 5) : store.undo(key) })),
            h('div', {}, url ? h('a', { href: url, target: '_blank', rel: 'noopener' }, it.title) : h('strong', {}, it.title),
              h('span', { class: 'muted small' }, [it.author, it.host, it.by, it.year].filter(Boolean).length ? ' · ' + [it.author, it.host, it.by, it.year].filter(Boolean).join(', ') : ''),
              it.why ? h('p', { class: 'muted small', html: md(it.why) }) : null,
              it.start?.length ? h('p', { class: 'small' }, 'Start with: ', it.start.map((e, j) => [j ? ', ' : '', h('a', { href: e.url, target: '_blank', rel: 'noopener' }, e.title)])) : null)));
        });
      });
      body.append(sec);
    });
  };
  ['all', ...libs.map(l => l.field)].forEach(f => filt.append(h('button', { class: 'btn small' + (f === current ? ' primary' : ''), onclick: e => { current = f; filt.querySelectorAll('button').forEach(b => b.classList.remove('primary')); e.currentTarget.classList.add('primary'); draw(); } }, f === 'all' ? 'All' : FIELDS[f]?.name || f)));
  root.append(listenBar(() => body, { label: 'Listen to the library' }), filt, body); draw();
}

// ---------- Timeline + ordering game ----------
export async function timelineView(root) {
  const ev = (await C.timeline()).slice().sort((a, b) => a.year - b.year);
  root.append(h('h1', {}, 'Timeline'));
  if (!ev.length) { root.append(h('p', { class: 'muted' }, 'The timeline is being written.')); return; }
  root.append(orderGame(ev));
  const tlRoot = h('div');
  const list = h('ol', { class: 'tl' });
  ev.forEach(e => list.append(h('li', {}, h('span', { class: 'tl-year mono' }, String(e.year)), h('div', {}, h('strong', {}, e.title), ' ', fieldChip(e.field), h('p', { class: 'muted small', html: md(e.text) }),
    e.ref ? h('a', { class: 'small', href: e.ref.startsWith('paper:') ? '#/paper/' + e.ref.slice(6) : e.ref.startsWith('inv:') ? '#/case/' + e.ref.slice(4) : e.ref }, 'Open') : null))));
  tlRoot.append(h('section', { class: 'card' }, h('h2', {}, 'Everything, in order'), list));
  root.append(listenBar(() => tlRoot, { label: 'Listen to the timeline' }), tlRoot);
}
function orderGame(ev) {
  const sec = h('section', { class: 'card' }, h('h2', {}, icon('arrows-sort'), ' Put these in order'), h('p', { class: 'muted small' }, 'Oldest at the top. Use the arrows, then check.'));
  const box = h('div', { class: 'stack' }); const res = h('p', {});
  let pick;
  const deal = () => {
    const pool = ev.slice(); pick = [];
    while (pick.length < Math.min(5, pool.length)) { const e = pool.splice(Math.floor(Math.random() * pool.length), 1)[0]; if (!pick.some(p => p.year === e.year)) pick.push(e); }
    res.textContent = ''; draw();
  };
  const draw = (reveal) => {
    box.replaceChildren(...pick.map((e, i) => h('div', { class: 'order-row card' + (reveal ? (e.ok ? ' right' : ' wrong') : '') },
      h('div', { class: 'stack tight' }, h('button', { class: 'btn small', 'aria-label': 'Move up', onclick: () => { if (i) { [pick[i - 1], pick[i]] = [pick[i], pick[i - 1]]; draw(); } } }, icon('chevron-up')),
        h('button', { class: 'btn small', 'aria-label': 'Move down', onclick: () => { if (i < pick.length - 1) { [pick[i + 1], pick[i]] = [pick[i], pick[i + 1]]; draw(); } } }, icon('chevron-down'))),
      h('div', {}, h('strong', {}, e.title), reveal ? h('span', { class: 'muted small' }, ` · ${e.year}`) : null))));
  };
  const check = h('button', { class: 'btn primary', onclick: () => {
    const sorted = pick.slice().sort((a, b) => a.year - b.year); let right = 0;
    pick.forEach((e, i) => { e.ok = e === sorted[i]; if (e.ok) right++; });
    res.innerHTML = `${right} of ${pick.length} in the right place.`; draw(true);
    if (right === pick.length) store.update(s => { s.xp += 5; s.activity[todayKey()] = (s.activity[todayKey()] || 0) + 1; });
  } }, icon('check'), 'Check');
  sec.append(box, h('div', { class: 'row' }, check, h('button', { class: 'btn', onclick: deal }, icon('refresh'), 'New round')), res);
  deal();
  return sec;
}

// ---------- Journal ----------
export function journalView(root) {
  const j = store.get().journal;
  const q = h('input', { type: 'search', placeholder: 'Search your journal', 'aria-label': 'Search journal', style: { width: '100%' } });
  const list = h('div', { class: 'stack' });
  const draw = () => {
    const term = q.value.trim().toLowerCase();
    const items = j.filter(e => !term || `${e.text} ${e.source || ''}`.toLowerCase().includes(term));
    // Quotes saved from the selection toolbar: { type: 'quote', text, source, kind, url, ref: 'quote:<bit id or #route>' }
    const quote = e => { const r = (e.ref || '').slice(6), back = r.startsWith('#') ? r : '#/bits';
      return h('div', { class: 'card jq' }, h('blockquote', { class: 'jq-text' }, e.text),
        h('p', { class: 'muted small jq-meta' }, e.source ? h('a', { href: back }, icon('arrow-back-up'), ' ', e.source) : h('a', { href: back }, 'Go back'),
          e.kind ? ` · ${e.kind}` : '', ` · ${e.date}`, e.url ? [' · ', h('a', { href: e.url, target: '_blank', rel: 'noopener' }, icon('external-link'), ' Source')] : null)); };
    list.replaceChildren(...(items.length ? items.map(e => e.type === 'quote' ? quote(e) : h('div', { class: 'card' }, h('p', { class: 'muted small' }, `${e.date} · ${refLabel(e.ref)}`), h('p', {}, e.text))) : [h('p', { class: 'muted' }, j.length ? 'No matches.' : 'Your journal fills up as you add one line after each day, paper and case.')]));
  };
  q.oninput = draw;
  root.append(h('a', { class: 'back', href: '#/you' }, icon('arrow-left'), 'You'), h('h1', {}, 'Journal'), q, list,
    h('button', { class: 'btn', onclick: () => download('journal.md', j.map(e => e.type === 'quote' ? `> ${e.text}\n> — ${e.source || 'Quote'}${e.kind ? ` (${e.kind})` : ''}, ${e.date}${e.url ? ` ${e.url}` : ''}\n` : `- ${e.date} (${refLabel(e.ref)}): ${e.text}`).join('\n')) }, icon('download'), 'Download as Markdown'));
  draw();
}
const refLabel = r => r.startsWith('day:') ? `Day ${r.split(':')[2]} (${FIELDS[r.split(':')[1]]?.name || r.split(':')[1]})` : r.startsWith('paper:') ? 'Paper' : r.startsWith('inv:') ? 'Case' : r.startsWith('quote:') ? 'Quote' : 'Note';
function download(name, text) { const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/markdown' })), download: name }); document.body.append(a); a.click(); a.remove(); }

// ---------- Settings ----------
// Small builders so every option saves instantly.
const setVal = (k, v) => store.update(st => { st.settings[k] = v; });
function choice(label, k, opts, hint, after) {
  const cur = store.get().settings[k];
  const sel = h('select', { 'aria-label': label, onchange: e => { const raw = e.target.value; setVal(k, /^-?\d+(\.\d+)?$/.test(raw) ? +raw : raw); after?.(); } },
    opts.map(([v, t]) => h('option', { value: v, selected: String(cur) === String(v) }, t)));
  return h('div', { class: 'set-row' }, h('div', {}, h('div', {}, label), hint ? h('div', { class: 'muted small' }, hint) : null), sel);
}
function toggle(label, k, hint, after) {
  const cb = h('input', { type: 'checkbox', role: 'switch', checked: store.get().settings[k] !== false, onchange: e => { setVal(k, e.target.checked); after?.(); } });
  return h('label', { class: 'set-row' }, h('div', {}, h('div', {}, label), hint ? h('div', { class: 'muted small' }, hint) : null), cb);
}
const nums = (arr, unit = '') => arr.map(n => [n, n === 0 ? 'No limit' : `${n}${unit}`]);

export function settingsView(root) {
  const s = store.get();
  const orderList = h('div', { class: 'stack tight' });
  const drawOrder = () => orderList.replaceChildren(...store.get().settings.order.map((f, i, arr) => {
    const skipped = (store.get().settings.skipFields || []).includes(f);
    return h('div', { class: 'row' },
      h('button', { class: 'btn small', 'aria-label': 'Move up', onclick: () => { if (i) store.update(st => { const o = st.settings.order; [o[i - 1], o[i]] = [o[i], o[i - 1]]; }); drawOrder(); } }, icon('chevron-up')),
      h('button', { class: 'btn small', 'aria-label': 'Move down', onclick: () => { if (i < arr.length - 1) store.update(st => { const o = st.settings.order; [o[i + 1], o[i]] = [o[i], o[i + 1]]; }); drawOrder(); } }, icon('chevron-down')),
      fieldChip(f),
      h('label', { class: 'tick small' }, h('input', { type: 'checkbox', checked: !skipped, onchange: e => { store.update(st => { const sk = new Set(st.settings.skipFields || []); e.target.checked ? sk.delete(f) : sk.add(f); st.settings.skipFields = [...sk]; }); } }), 'include'));
  }));
  drawOrder();

  const rot = s.settings.rotation || ['history', 'ai', 'security', 'systems', 'cloud', 'finance', 'paper'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const rotOpts = [...Object.keys(FIELDS).map(f => [f, FIELDS[f].name]), ['paper', 'Paper day'], ['rest', 'Rest day']];
  const rotation = h('div', { class: 'stack tight' }, DAYS.map((d, i) => h('div', { class: 'set-row' }, h('div', {}, d),
    h('select', { 'aria-label': d, onchange: e => store.update(st => { const r = [...(st.settings.rotation || rot)]; r[i] = e.target.value; st.settings.rotation = r; }) },
      rotOpts.map(([v, t]) => h('option', { value: v, selected: rot[i] === v }, t))))));

  const code = h('textarea', { 'aria-label': 'Progress code', placeholder: 'Paste a progress code here to import it' });
  const sec = (title, ...kids) => h('section', { class: 'card stack settings' }, h('h2', {}, title), ...kids);

  root.append(h('a', { class: 'back', href: '#/you' }, icon('arrow-left'), 'You'), h('h1', {}, 'Settings'),
    h('p', { class: 'muted small' }, 'Everything saves as you change it.'),
    sec('Daily missions',
      choice('Missions per day', 'missionsPerDay', [[1, '1 a day'], [2, '2 a day'], [3, '3 a day'], [5, '5 a day'], [99, 'Unlimited']], 'How many track days you can finish in one day before Today says you’re done.'),
      toggle('Recall questions required', 'requireRecall', 'Answer the 3 questions before you can finish a day.'),
      toggle('Journal line', 'showJournal', 'Show the one-line journal box on days, papers and cases.'),
      toggle('Show “Also this week”', 'showSide', 'Paper, case and recall cards under the mission.')),
    sec('Weekly series',
      choice('Papers per week', 'papersPerWeek', nums([1, 2, 3, 5, 7, 0]), 'A paper unlocks once you’re under this number for the past 7 days.'),
      choice('Cases per week', 'casesPerWeek', nums([1, 2, 3, 5, 7, 0]), 'Same rule for investigations.')),
    sec('Videos',
      toggle('Open videos in the full-screen player', 'theatre', 'Plays every video on the page in order. Swipe or press N and P to move between them.'),
      toggle('Go fullscreen automatically', 'videoFullscreen', 'Fills the whole screen when the player opens (Esc or F to leave).'),
      toggle('Autoplay the next video', 'autoplayNext', 'After a video ends, the next one starts in 4 seconds.'),
      toggle('Autoplay when you tap a video', 'autoplay'),
      choice('Playback speed', 'videoSpeed', [[0.75, '0.75×'], [1, '1×'], [1.25, '1.25×'], [1.5, '1.5×'], [1.75, '1.75×'], [2, '2×']], 'Applied when an embedded video starts.'),
      toggle('Mark as watched when a video ends', 'autoMarkWatched')),
    listenSettings(),
    syncSettings(),
    sec('Recall deck',
      choice('Cards per session', 'sessionSize', [[10, '10'], [20, '20'], [30, '30'], [50, '50'], [0, 'All due cards']], 'How many due cards one Recall session shows.'),
      choice('Daily bits goal', 'bitsGoal', [[5, '5'], [10, '10'], [15, '15'], [20, '20'], [30, '30']], 'The ring next to the Bits title fills as you tap Got it. Hitting it gives a little celebration and +15 XP.'),
      noReviewRow(),
      glossarySettings(),
      toggle('Explain hard words', 'termHints', 'Words a newcomer may not know get a dotted underline in cases, incidents and labs. Tap one to see what it means.'),
      toggle('Show tips', 'tips', 'The first time you open a screen, small bubbles point at its main buttons and say what they do.'),
      h('div', { class: 'set-row' }, h('div', {}, h('div', {}, 'See the tips again'), h('div', { class: 'muted small' }, 'Every screen shows its tips once more, as if you were new.')), h('button', { class: 'btn small', onclick: () => { resetTips(); store.update(x => { x.settings.tips = true; }); toast('Tips will show again on each screen.'); } }, 'Show again'))),
    sec('Recaps', recapSettings()),
    deskSettings(),
    notifySettings(),
    calendarSettings(),
    reelsSettings(),
    sec('Catch-up order and fields', h('p', { class: 'muted small' }, 'Tracks run one field at a time in this order. Untick a field to skip its track, papers and cases.'), orderList),
    sec('Stay-current rotation', h('p', { class: 'muted small' }, 'After the catch-up, each weekday brings fresh content from one field.'), rotation),
    sec('Look',
      lookPicker(),
      choice('Theme', 'theme', [['time', 'Follow the sky (time of day)'], ['auto', 'Match device'], ['light', 'Light'], ['dark', 'Dark']], 'Follow the sky changes the background through dawn, day, dusk and night.', applyTheme),
      choice('Living background', 'ambience', [['full', 'Animated'], ['still', 'Still'], ['off', 'Off (plain)']], 'Stars, fireflies and the sky behind everything.', () => { applyTheme(); startSky(); }),
      toggle('Sounds', 'sound', 'Little chimes for right answers, finishing things and levelling up.'),
      toggle('Look sounds', 'lookSounds', 'Each look has its own set of sounds: terminal clicks, ocean swells, wood and marimba. Off keeps the classic chimes everywhere.'),
      toggle('Calm music', 'music', 'Generated ambient music that follows the time of day. Toggle it any time with the note icon in the top bar.'),
      choice('Music volume', 'musicVolume', [[0.25, 'Quiet'], [0.45, 'Soft'], [0.6, 'Medium'], [0.85, 'Full']]),
      toggle('Welcome screen', 'splash', 'Greeting, quote and today’s plan when you open the app.'),
      h('div', { class: 'set-row' }, h('div', {}, 'Your name'), h('input', { value: store.get().settings.name || '', placeholder: 'Used in the greeting', 'aria-label': 'Your name', onchange: e => setVal('name', e.target.value.trim()) })),
      toggle('Haptics', 'haptics', 'Tiny vibrations on phones that support it.'),
      choice('Text size', 'textSize', [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large'], ['xl', 'Extra large']], null, applyTheme),
      toggle('Reduce motion', 'reduceMotion', 'Turns off animations and smooth scrolling.', applyTheme)),
    sec('Move progress between devices',
      h('p', { class: 'muted small' }, 'Your progress is stored only in this browser. Copy the code on one device and import it on the other.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: async () => { const c = store.exportCode(); try { await navigator.clipboard.writeText(c); toast('Progress code copied'); } catch { code.value = c; toast('Code shown below. Copy it manually.'); } } }, icon('copy'), 'Copy my code'),
        h('button', { class: 'btn', onclick: () => { try { store.importCode(code.value); applyTheme(); toast('Progress imported'); location.hash = '#/'; } catch (e) { toast('That code didn’t work: ' + e.message); } } }, icon('upload'), 'Import code'),
        h('button', { class: 'btn', onclick: () => download('perspicacity-progress.txt', store.exportCode()) }, icon('download'), 'Download backup')),
      code),
    sec('Danger zone',
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => { const before = store.snapshot(); store.update(st => { const keep = { voice: st.settings.voice }; st.settings = { ...store.defaults().settings, ...keep }; }); applyTheme(); rerender(); toast('Settings reset to defaults. Your progress stays.', { undo: () => { store.restore(before); applyTheme(); rerender(); toast('Settings restored'); } }); } }, icon('restore'), 'Reset settings'),
        h('button', { class: 'btn', onclick: () => { if (!confirm('Erase all progress on this device?')) return; const before = store.snapshot(); store.reset(); applyTheme(); location.hash = '#/'; toast('Progress erased', { undo: () => { store.restore(before); applyTheme(); document.getElementById('main')?.dispatchEvent(new Event('rerender')); toast('Progress restored'); } }); } }, icon('trash'), 'Erase all progress'))),
    h('p', { class: 'muted small center' }, 'Perspicacity · ', h('a', { href: 'https://github.com/nishantosc/perspicacity', target: '_blank', rel: 'noopener' }, 'source')));
}
function listenSettings() {
  const sel = h('select', { 'aria-label': 'Voice', onchange: e => store.update(st => { st.settings.voice = e.target.value; }) });
  const fill = () => { const vs = rankedVoices(); sel.replaceChildren(h('option', { value: '' }, 'Automatic (best available)'), ...vs.map(v => h('option', { value: v.name, selected: store.get().settings.voice === v.name }, `${voiceScore(v) >= 40 ? '★ ' : ''}${v.name} (${v.lang})`))); };
  fill(); if (window.speechSynthesis) window.speechSynthesis.onvoiceschanged = fill;
  return h('section', { class: 'card stack settings' }, h('h2', {}, 'Listen mode'),
    h('p', { class: 'muted small' }, 'Every text card has a speaker button, and papers, cases, missions, the library and the timeline have a Listen bar. Gemini voice sounds the most natural; on a laptop, Microsoft Edge also has natural device voices.'),
    choice('Voice engine', 'voiceEngine', [['auto', 'Automatic (Gemini voice, then device voice)'], ['gemini', 'Gemini voice only'], ['device', 'Device voice (basic)']], 'Gemini voice is natural and works on any device once your Gemini key is saved. Device voices depend on your phone or browser (★ marks the better ones).'),
    choice('Gemini voice', 'geminiVoice', GEMINI_VOICES, 'Natural speech from Google through your Gemini key. Press Save & test in the Ask Gemini panel once so the app learns which speech model your key can use.'),
    h('div', { class: 'set-row' }, h('div', {}, 'Device voice'), sel),
    h('label', { class: 'set-row' }, h('div', {}, h('div', {}, 'Keep the screen on while reading'), h('div', { class: 'muted small' }, 'Stops your phone from dimming and locking during a long listen, which would cut the voice off.')),
      h('input', { type: 'checkbox', role: 'switch', 'aria-label': 'Keep the screen on while reading', checked: store.get().settings.keepAwake !== false, onchange: e => store.update(st => { st.settings.keepAwake = e.target.checked; }) })),
    h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => speakOnce('This is how Perspicacity will sound when it reads to you.') }, icon('volume'), 'Test voice')));
}
export { applyTheme } from '../theme.js';

// Bits you kept out of review with "Don't review": see how many, and bring them all back in one tap.
function noReviewRow() {
  const row = h('div', { class: 'set-row' });
  const draw = () => {
    const ids = Object.entries(store.get().bitState || {}).filter(([, b]) => b.noReview).map(([id]) => id);
    row.replaceChildren(h('div', {}, h('div', {}, 'Kept out of review'), h('div', { class: 'muted small' }, ids.length ? `${ids.length} finished bit${ids.length === 1 ? '' : 's'} you chose not to review. They stay learned.` : 'None yet. Tap “Don’t review” after Got it on any bit you don’t need to see again.')),
      ids.length ? h('button', { class: 'btn small', onclick: () => { store.update(s => ids.forEach(id => { delete s.bitState[id].noReview; })); toast('They will come back for review'); draw(); } }, icon('repeat'), 'Bring them back') : h('span'));
  };
  draw();
  return row;
}
