// Bits: an endless vertical feed of bite-size learning, built to replace reels.
// Mixes sparks, flashcards, history moments, paper and case teasers, toys and short videos.
import { h, icon, md, shuffle, fieldChip, FIELDS, todayKey, toast } from '../util.js';
import { store } from '../store.js';
import * as C from '../content.js';
import { sfx, buzz } from '../fx.js';
import { speakOnce } from '../listen.js';

const DAILY_XP_CAP = 60;

async function buildPool() {
  const [sparks, tracks, papers, cases, toys, tl, feed] = await Promise.all([C.sparks(), C.tracks(), C.papers(), C.investigations(), C.playground(), C.timeline(), C.feed()]);
  const out = { spark: [], card: [], moment: [], paper: [], case: [], toy: [], video: [] };
  sparks.forEach(s => out.spark.push({ type: 'spark', id: 'sp:' + s.id, field: s.field, s }));
  for (const t of tracks) for (const d of C.trackDays(t)) {
    C.cardsOf(d.key, d.cards || []).forEach(c => out.card.push({ type: 'card', id: 'cd:' + c.id, field: t.field, c, src: `${t.title} · ${d.title}` }));
    (d.items || []).filter(it => it.type === 'video' && it.mins && it.mins <= 8 && !it.start).forEach(it => out.video.push({ type: 'video', id: 'vd:' + it.yt, field: t.field, v: it }));
  }
  papers.forEach(p => { out.paper.push({ type: 'paper', id: 'pp:' + p.id, field: p.field, p }); C.cardsOf('paper:' + p.id, p.cards).forEach(c => out.card.push({ type: 'card', id: 'cd:' + c.id, field: p.field, c, src: p.title })); });
  cases.forEach(x => out.case.push({ type: 'case', id: 'cs:' + x.id, field: x.field, x }));
  toys.forEach(t => out.toy.push({ type: 'toy', id: 'ty:' + t.id, field: t.field, t }));
  tl.forEach((e, i) => out.moment.push({ type: 'moment', id: 'tl:' + i, field: e.field, e }));
  (feed.items || []).slice(0, 30).forEach(f => out.video.push({ type: 'video', id: 'vd:' + f.id, field: f.field, v: { yt: f.id, title: f.title, by: f.source, mins: 0 }, fresh: true }));
  return out;
}

// Interleave types so the feed always feels varied; unseen items come first.
function deal(pool) {
  const seen = store.get().bitsSeen || {};
  const weights = { spark: 4, card: 3, moment: 2, video: 2, paper: 1, case: 1, toy: 1 };
  const queues = {};
  for (const [k, arr] of Object.entries(pool)) { const s = shuffle(arr); queues[k] = [...s.filter(x => !seen[x.id]), ...s.filter(x => seen[x.id])]; }
  const bag = Object.entries(weights).flatMap(([k, w]) => Array(w).fill(k));
  const out = [];
  let guard = 0;
  while (guard++ < 5000) {
    const k = bag[Math.floor(Math.random() * bag.length)];
    if (queues[k]?.length) out.push(queues[k].shift());
    if (Object.values(queues).every(q => !q.length)) break;
  }
  return out;
}

export async function bitsView(root) {
  root.classList.add('bits-view');
  const pool = await buildPool();
  let deck = deal(pool), shown = 0;
  const feed = h('div', { class: 'bits-feed', tabindex: 0, 'aria-label': 'Bits feed. Scroll or swipe for the next bit.' });
  root.append(feed);
  const io = new IntersectionObserver(entries => entries.forEach(en => {
    const el = en.target;
    if (en.isIntersecting && en.intersectionRatio > .6) el._t = setTimeout(() => markSeen(el.dataset.id), 1200);
    else clearTimeout(el._t);
    if (en.isIntersecting && el === feed.lastElementChild?.previousElementSibling) more();
  }), { root: null, threshold: [0, .6, 1] });
  function more(n = 8) {
    for (let k = 0; k < n; k++) {
      if (!deck.length) deck = deal(pool); // never runs out: reshuffle and go again
      const b = deck.shift(); if (!b) return;
      const el = render(b); el.dataset.id = b.id; feed.append(el); io.observe(el); shown++;
    }
  }
  more(10);
  // Fallback for the observer: load more whenever we're within two screens of the end.
  const onScroll = () => { if (!feed.isConnected) { removeEventListener('scroll', onScroll); return; } if (scrollY + innerHeight * 3 > document.documentElement.scrollHeight) more(6); };
  addEventListener('scroll', onScroll, { passive: true });
  // Keyboard on laptop: J/K or arrows move one bit
  const onKey = e => {
    if (!feed.isConnected) { removeEventListener('keydown', onKey); return; }
    if (e.target.closest?.('input, textarea, select')) return;
    const k = e.key.toLowerCase();
    if (['arrowdown', 'j', 'arrowup', 'k'].includes(k)) { e.preventDefault(); const dir = (k === 'arrowdown' || k === 'j') ? 1 : -1; scrollBy({ top: dir * innerHeight * .8, behavior: 'smooth' }); }
  };
  addEventListener('keydown', onKey);
  return () => { io.disconnect(); removeEventListener('keydown', onKey); removeEventListener('scroll', onScroll); root.classList.remove('bits-view'); };
}

function markSeen(id) {
  const s = store.get();
  if (s.bitsSeen?.[id]) return;
  const d = todayKey();
  store.update(st => {
    st.bitsSeen ||= {}; st.bitsSeen[id] = d;
    st.bitsDay ||= {}; st.bitsDay[d] = (st.bitsDay[d] || 0) + 1;
    st.activity[d] = (st.activity[d] || 0) + (st.bitsDay[d] % 5 === 0 ? 1 : 0);
    if (st.bitsDay[d] <= DAILY_XP_CAP) st.xp += 1;
  });
}

function shell(b, kind, ic, ...body) {
  const saved = !!(store.get().savedBits || {})[b.id];
  const save = h('button', { class: 'btn ghost bit-act' + (saved ? ' on' : ''), 'aria-label': 'Save', onclick: e => {
    const on = !(store.get().savedBits || {})[b.id];
    store.update(s => { s.savedBits ||= {}; if (on) s.savedBits[b.id] = todayKey(); else delete s.savedBits[b.id]; });
    e.currentTarget.classList.toggle('on', on); sfx.tap(); buzz(6); toast(on ? 'Saved' : 'Removed');
  } }, icon('bookmark'));
  const say = h('button', { class: 'btn ghost bit-act', 'aria-label': 'Read aloud', onclick: e => speakOnce(e.currentTarget.closest('.bit').querySelector('.bit-body').innerText) }, icon('volume'));
  return h('article', { class: `bit bit-${b.type}`, style: { '--hue': FIELDS[b.field]?.hue || 'var(--accent)' } },
    h('div', { class: 'bit-top row' }, h('span', { class: 'bit-kind' }, icon(ic), kind), fieldChip(b.field)),
    h('div', { class: 'bit-body stack' }, ...body),
    h('div', { class: 'bit-side' }, save, say),
    h('div', { class: 'bit-swipe muted tiny' }, icon('chevrons-up'), ' swipe'));
}

function quiz(q, options, answer, why) {
  const opts = h('div', { class: 'stack opts' }); const w = h('p', { class: 'small bit-why', hidden: true });
  options.forEach((o, i) => opts.append(h('button', { class: 'btn opt', onclick: () => {
    [...opts.children].forEach((x, j) => { x.disabled = true; x.classList.toggle('right', j === answer); x.classList.toggle('wrong', j === i && i !== answer); });
    if (i === answer) { sfx.right(); buzz(8); store.update(s => { s.xp += 1; }); } else sfx.wrong();
    w.hidden = false;
  } }, o)));
  w.innerHTML = md(why || '');
  return [h('p', { class: 'bit-q' }, q), opts, w];
}

function render(b) {
  switch (b.type) {
    case 'spark': return shell(b, 'Spark', 'bolt', h('p', { class: 'bit-big', html: md(b.s.fact) }), ...quiz(b.s.q, b.s.options, b.s.answer, b.s.why + (b.s.source ? ` <a href="${b.s.source.url}" target="_blank" rel="noopener">Source</a>` : '')));
    case 'card': {
      const back = h('p', { class: 'bit-big bit-back', hidden: true, html: md(b.c.back) });
      return shell(b, 'Flashcard', 'cards', h('p', { class: 'bit-big', html: md(b.c.front) }), back,
        h('button', { class: 'btn', onclick: e => { back.hidden = false; e.currentTarget.remove(); sfx.tap(); } }, icon('eye'), 'Reveal'),
        h('p', { class: 'muted tiny' }, b.src));
    }
    case 'moment': return shell(b, 'Moment in history', 'hourglass', h('div', { class: 'bit-year' }, String(b.e.year)), h('p', { class: 'bit-big' }, b.e.title), h('p', { html: md(b.e.text) }));
    case 'paper': return shell(b, 'Landmark paper', 'file-text', h('p', { class: 'muted small' }, `${b.p.year} · ${b.p.authors}`), h('p', { class: 'bit-big' }, b.p.title), h('p', { html: md(b.p.hook) }),
      h('a', { class: 'btn primary', href: `#/paper/${b.p.id}` }, icon('book'), b.p.demo ? 'Read and play the demo' : 'Read the story'));
    case 'case': return shell(b, 'Unsolved mystery', 'fingerprint', h('p', { class: 'muted small' }, b.x.date), h('p', { class: 'bit-big' }, b.x.title), h('p', { html: md(b.x.hook) }),
      h('a', { class: 'btn primary', href: `#/case/${b.x.id}` }, icon('search'), store.isDone('inv:' + b.x.id) ? 'Revisit the case' : 'Can you solve it?'));
    case 'toy': return shell(b, 'Toy', 'hand-click', h('p', { class: 'bit-big' }, b.t.title), h('p', { html: md(b.t.hook) }), h('a', { class: 'btn primary', href: `#/toy/${b.t.id}` }, icon('player-play'), 'Play'));
    case 'video': {
      const poster = h('button', { class: 'video-poster bit-video', 'aria-label': 'Play ' + b.v.title, onclick: async () => {
        const { openPlayer } = await import('../player.js');
        const feed = poster.closest('.bits-feed');
        const list = [...feed.querySelectorAll('.bit-video')].map(x => x._v);
        const i = list.indexOf(b.v);
        openPlayer(list.slice(i), 0, { title: 'Bits' });
      } }, h('img', { src: `https://i.ytimg.com/vi/${b.v.yt}/hqdefault.jpg`, alt: '', loading: 'lazy' }), h('span', { class: 'play' }, icon('player-play')));
      poster._v = b.v;
      return shell(b, b.fresh ? 'Fresh this week' : 'Short watch', 'player-play', h('div', { class: 'video-frame' }, poster), h('p', { class: 'bit-big' }, b.v.title), h('p', { class: 'muted small' }, [b.v.by, b.v.mins ? `${b.v.mins} min` : ''].filter(Boolean).join(' · ')));
    }
  }
  return h('div');
}
