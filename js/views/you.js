import { h, icon, md, toast, todayKey, addDays, FIELDS, fieldChip, fmtMins, esc } from '../util.js';
import { store } from '../store.js';
import * as C from '../content.js';
import { deckStats } from '../srs.js';
import { voices, canSpeak, speakOnce } from '../listen.js';

// ---------- You: level, heatmap, map of computing, links ----------
export async function youView(root) {
  const lv = store.level(), st = deckStats();
  const days = (await Promise.all((await C.tracks()).map(C.trackDays))).flat();
  const papers = await C.papers(), cases = await C.investigations();
  root.append(h('h1', {}, 'Your map'),
    h('div', { class: 'stats3' },
      h('div', { class: 'stat' }, h('span', {}, String(lv.lvl)), h('small', {}, 'level')),
      h('div', { class: 'stat' }, h('span', {}, String(store.streak())), h('small', {}, `streak (best ${store.bestStreak()})`)),
      h('div', { class: 'stat' }, h('span', {}, String(lv.xp)), h('small', {}, 'XP'))));

  root.append(h('section', { class: 'card' }, h('h2', {}, icon('stars'), ' Map of computing'),
    h('p', { class: 'muted small' }, 'Every star is a day, paper or case. Finish it and the star lights up. Tap a star to open it.'),
    constellation(days, papers, cases)));
  root.append(h('section', { class: 'card' }, h('h2', {}, icon('calendar'), ' Last 20 weeks'), heatmap()));

  const links = [
    ['#/tracks', 'route', 'Tracks', 'Every field’s day-by-day plan'],
    ['#/library', 'books', 'Library', 'Books, podcasts, blogs, channels'],
    ['#/timeline', 'timeline', 'Timeline', 'History of computing, plus a game'],
    ['#/journal', 'notebook', 'Journal', `${store.get().journal.length} entries`],
    ['#/settings', 'settings', 'Settings', 'Theme, pace, sync between devices'],
  ];
  root.append(h('div', { class: 'grid2' }, links.map(([href, ic, t, d]) => h('a', { class: 'card tile', href }, h('h3', {}, icon(ic), ' ', t), h('p', { class: 'muted small' }, d)))));
  root.append(h('p', { class: 'muted small center' }, `${Object.keys(store.get().done).length} things finished · ${st.total} cards · started ${store.get().created}`));
}

function constellation(days, papers, cases) {
  const fieldsOrder = ['ai', 'security', 'systems', 'cloud', 'finance', 'history'];
  const stars = [];
  days.filter(d => !d.catchup).forEach(d => stars.push({ f: d.field, key: d.key, href: '#/tracks/' + d.track, label: d.title }));
  papers.forEach(p => stars.push({ f: p.field, key: 'paper:' + p.id, href: '#/paper/' + p.id, label: p.title, big: true }));
  cases.forEach(x => stars.push({ f: x.field, key: 'inv:' + x.id, href: '#/case/' + x.id, label: x.title, big: true }));
  const W = 360, Hh = 360, cx = W / 2, cy = Hh / 2, RING = 118, RMAX = 40;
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
    sorted.forEach(t => {
      const ds = C.trackDays(t); const done = ds.filter(d => store.isDone(d.key)).length;
      root.append(h('a', { class: 'card tile', href: '#/tracks/' + t.id }, h('div', { class: 'row' }, fieldChip(t.field), h('span', { class: 'muted small' }, `${t.weeks.length} weeks · ${ds.length} days`)),
        h('h3', {}, t.title), h('p', { class: 'muted small' }, t.blurb), h('div', { class: 'bar thin' }, h('div', { style: { width: `${Math.round(100 * done / ds.length)}%` } }))));
    });
    const planned = order.filter(o => !ts.find(t => t.id === o));
    if (planned.length) root.append(h('p', { class: 'muted small' }, `Coming: ${planned.map(p => FIELDS[p]?.name || p).join(', ')}.`));
    return;
  }
  const t = ts.find(x => x.id === id);
  if (!t) { root.append(h('p', {}, 'Track not found.')); return; }
  root.append(h('a', { class: 'back', href: '#/tracks' }, icon('arrow-left'), 'Tracks'), h('h1', {}, t.title), h('p', { class: 'muted' }, t.blurb));
  t.weeks.forEach(w => {
    const sec = h('section', { class: 'card' }, h('h2', {}, `Week ${w.week}: ${w.title}`));
    w.days.forEach(d => {
      const key = `day:${t.id}:${d.day}`, done = store.isDone(key);
      const mins = (d.items || []).reduce((a, i) => a + (i.mins || 0), 0);
      sec.append(h('details', { class: 'dayrow' + (done ? ' done' : '') },
        h('summary', {}, done ? icon('circle-check') : icon('circle'), ` Day ${d.day}: ${d.title}`, mins ? h('span', { class: 'muted small' }, ` · ${fmtMins(mins)}`) : null),
        h('ul', { class: 'small' }, (d.items || []).map(it => h('li', {}, h('a', { href: it.type === 'video' ? `https://www.youtube.com/watch?v=${it.yt}${it.start ? `&t=${it.start}s` : ''}` : it.url, target: '_blank', rel: 'noopener' }, it.title), ` · ${it.by || ''}`)))));
    });
    root.append(sec);
  });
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
  root.append(filt, body); draw();
}

// ---------- Timeline + ordering game ----------
export async function timelineView(root) {
  const ev = (await C.timeline()).slice().sort((a, b) => a.year - b.year);
  root.append(h('h1', {}, 'Timeline'));
  if (!ev.length) { root.append(h('p', { class: 'muted' }, 'The timeline is being written.')); return; }
  root.append(orderGame(ev));
  const list = h('ol', { class: 'tl' });
  ev.forEach(e => list.append(h('li', {}, h('span', { class: 'tl-year mono' }, String(e.year)), h('div', {}, h('strong', {}, e.title), ' ', fieldChip(e.field), h('p', { class: 'muted small', html: md(e.text) }),
    e.ref ? h('a', { class: 'small', href: e.ref.startsWith('paper:') ? '#/paper/' + e.ref.slice(6) : e.ref.startsWith('inv:') ? '#/case/' + e.ref.slice(4) : e.ref }, 'Open') : null))));
  root.append(h('section', { class: 'card' }, h('h2', {}, 'Everything, in order'), list));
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
    const items = j.filter(e => !term || e.text.toLowerCase().includes(term));
    list.replaceChildren(...(items.length ? items.map(e => h('div', { class: 'card' }, h('p', { class: 'muted small' }, `${e.date} · ${refLabel(e.ref)}`), h('p', {}, e.text))) : [h('p', { class: 'muted' }, j.length ? 'No matches.' : 'Your journal fills up as you add one line after each day, paper and case.')]));
  };
  q.oninput = draw;
  root.append(h('a', { class: 'back', href: '#/you' }, icon('arrow-left'), 'You'), h('h1', {}, 'Journal'), q, list,
    h('button', { class: 'btn', onclick: () => download('journal.md', j.map(e => `- ${e.date} (${refLabel(e.ref)}): ${e.text}`).join('\n')) }, icon('download'), 'Download as Markdown'));
  draw();
}
const refLabel = r => r.startsWith('day:') ? `Day ${r.split(':')[2]} (${FIELDS[r.split(':')[1]]?.name || r.split(':')[1]})` : r.startsWith('paper:') ? 'Paper' : r.startsWith('inv:') ? 'Case' : 'Note';
function download(name, text) { const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/markdown' })), download: name }); document.body.append(a); a.click(); a.remove(); }

// ---------- Settings ----------
export function settingsView(root) {
  const s = store.get();
  const theme = h('select', { 'aria-label': 'Theme', onchange: e => { store.update(st => { st.settings.theme = e.target.value; }); applyTheme(); } },
    ['auto', 'light', 'dark'].map(t => h('option', { value: t, selected: s.settings.theme === t }, t[0].toUpperCase() + t.slice(1))));
  const pace = h('input', { type: 'checkbox', checked: s.settings.weeklyPace, onchange: e => store.update(st => { st.settings.weeklyPace = e.target.checked; }) });
  const orderList = h('div', { class: 'stack tight' });
  const drawOrder = () => orderList.replaceChildren(...store.get().settings.order.map((f, i, arr) => h('div', { class: 'row' },
    h('button', { class: 'btn small', 'aria-label': 'Move up', onclick: () => { if (i) store.update(st => { const o = st.settings.order; [o[i - 1], o[i]] = [o[i], o[i - 1]]; }); drawOrder(); } }, icon('chevron-up')),
    h('button', { class: 'btn small', 'aria-label': 'Move down', onclick: () => { if (i < arr.length - 1) store.update(st => { const o = st.settings.order; [o[i + 1], o[i]] = [o[i], o[i + 1]]; }); drawOrder(); } }, icon('chevron-down')),
    fieldChip(f))));
  drawOrder();
  const code = h('textarea', { 'aria-label': 'Progress code', placeholder: 'Paste a progress code here to import it' });
  root.append(h('a', { class: 'back', href: '#/you' }, icon('arrow-left'), 'You'), h('h1', {}, 'Settings'),
    h('section', { class: 'card stack' }, h('h2', {}, 'Look'), h('label', { class: 'row' }, 'Theme ', theme)),
    canSpeak() ? listenSettings() : null,
    h('section', { class: 'card stack' }, h('h2', {}, 'Pace'), h('label', { class: 'row' }, pace, 'Weekly pace for papers and cases (one a week)'),
      h('p', { class: 'muted small' }, 'Catch-up order (one field at a time):'), orderList),
    h('section', { class: 'card stack' }, h('h2', {}, 'Move progress between devices'),
      h('p', { class: 'muted small' }, 'Your progress is stored only in this browser. Copy the code on one device and import it on the other.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: async () => { const c = store.exportCode(); try { await navigator.clipboard.writeText(c); toast('Progress code copied'); } catch { code.value = c; toast('Code shown below. Copy it manually.'); } } }, icon('copy'), 'Copy my code'),
        h('button', { class: 'btn', onclick: () => { try { store.importCode(code.value); toast('Progress imported'); location.hash = '#/'; } catch (e) { toast('That code didn’t work: ' + e.message); } } }, icon('upload'), 'Import code')),
      code),
    h('section', { class: 'card stack' }, h('h2', {}, 'Danger zone'),
      h('button', { class: 'btn', onclick: () => { if (confirm('Erase all progress on this device? This cannot be undone.')) { store.reset(); toast('Progress erased'); location.hash = '#/'; } } }, icon('trash'), 'Erase all progress')),
    h('p', { class: 'muted small center' }, 'Perspicacity · content verified by hand · ', h('a', { href: 'https://github.com/nishantosc/perspicacity', target: '_blank', rel: 'noopener' }, 'source')));
}
function listenSettings() {
  const sel = h('select', { 'aria-label': 'Voice', onchange: e => store.update(st => { st.settings.voice = e.target.value; }) });
  const fill = () => { const vs = voices(); sel.replaceChildren(h('option', { value: '' }, 'Automatic (best available)'), ...vs.map(v => h('option', { value: v.name, selected: store.get().settings.voice === v.name }, `${v.name} (${v.lang})`))); };
  fill(); if (window.speechSynthesis) window.speechSynthesis.onvoiceschanged = fill;
  return h('section', { class: 'card stack' }, h('h2', {}, 'Listen mode'),
    h('p', { class: 'muted small' }, 'Papers, cases and daily missions have a Listen button that reads the text aloud with your device’s voices. Natural or Online voices sound best; on Android, Google voices; on iPhone, download an enhanced voice in Settings › Accessibility › Spoken content.'),
    h('label', { class: 'row' }, 'Voice ', sel),
    h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => speakOnce('This is how Perspicacity will sound when it reads to you.') }, icon('volume'), 'Test voice')));
}
export function applyTheme() {
  const t = store.get().settings.theme;
  if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
}
