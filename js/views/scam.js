// Spot the scam: a fake email, text, login page or invoice, rendered in HTML. Tap every giveaway before the timer runs out.
// Scenarios live in data/scams.json. Giveaways are elements marked data-flag; reassuring signs on legit ones are data-good.
// Every brand, person, number and domain in the data is invented. Links are never followed: data-href is only shown.
import { h, icon, todayKey, shuffle } from '../util.js';
import { store } from '../store.js';
import { sfx, buzz, confetti } from '../fx.js';
import * as G from '../game.js';
import { howToPlay } from '../terms.js';

const ROUND = 4;          // scenarios per round
const SECS = 25;          // seconds per scenario
const PENALTY = 3;        // seconds lost per wrong tap
const FORMATS = { email: ['mail', 'Email'], sms: ['message-2', 'Text message'], login: ['world-www', 'Login page'], invoice: ['file-invoice', 'Invoice'] };

const S = () => store.get().scam || {};
const reduced = () => store.get().settings?.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;

let dataP = null;
const loadData = () => (dataP ||= fetch('data/scams.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(d => d.scenarios || []).catch(e => { dataP = null; throw e; }));

export function scamStatus() {
  const s = S(), today = s.played?.[todayKey()] || 0;
  return { done: today > 0, best: s.best || 0, playedToday: today, seen: (s.seen || []).length, label: s.best ? `Best ${s.best}` : 'New' };
}

// ---------- Safe markup: a small allow-list, so data can never run code ----------
const TAGS = new Set(['SPAN', 'A', 'B', 'STRONG', 'EM', 'I', 'P', 'DIV', 'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'BR', 'SMALL', 'H3']);
const ATTRS = new Set(['class', 'data-flag', 'data-good', 'data-href']);
function safe(markup) {
  const t = document.createElement('template');
  t.innerHTML = String(markup || '');
  const walk = node => {
    for (const el of [...node.children]) {
      if (!TAGS.has(el.tagName)) { el.replaceWith(document.createTextNode(el.textContent)); continue; }
      for (const a of [...el.attributes]) if (!ATTRS.has(a.name)) el.removeAttribute(a.name);
      if (el.tagName === 'A') el.setAttribute('role', 'link');
      walk(el);
    }
  };
  walk(t.content);
  t.content.querySelectorAll('.sc-lock').forEach(x => x.replaceChildren(icon('lock')));
  t.content.querySelectorAll('.sc-nolock').forEach(x => x.prepend(icon('alert-triangle'), ' '));
  return t.content;
}
const zone = (cls, markup) => { const z = h('div', { class: 'sc-zone ' + cls }); z.append(safe(markup)); return z; };

// ---------- Render one scenario ----------
function renderMock(sc) {
  const [ic, name] = FORMATS[sc.format] || FORMATS.email;
  const mock = h('div', { class: `sc-mock sc-${sc.format}`, style: { '--brand': sc.brand?.color || '#455a64' }, role: 'group', 'aria-label': name });
  if (sc.format === 'email') {
    mock.append(h('div', { class: 'sc-ehead' },
      zone('sc-subj', sc.subject),
      h('div', { class: 'sc-hrow' }, h('span', { class: 'sc-k' }, 'From'), zone('sc-v', sc.from)),
      h('div', { class: 'sc-hrow' }, h('span', { class: 'sc-k' }, 'To'), zone('sc-v', sc.to)),
      h('div', { class: 'sc-hrow sc-date' }, h('span', { class: 'sc-k' }, 'Date'), h('span', {}, sc.date || ''))),
    ...(sc.attachments?.length ? [h('div', { class: 'sc-atts' }, sc.attachments.map(a => h('div', { class: 'sc-att' }, icon('paperclip'), zone('sc-att-name', a))))] : []),
    zone('sc-ebody', sc.body));
  } else if (sc.format === 'sms') {
    mock.append(h('div', { class: 'sc-shead' }, h('span', { class: 'sc-avatar', 'aria-hidden': 'true' }, icon('user')), h('div', { class: 'sc-sfrom' }, zone('sc-v', sc.from), h('span', { class: 'sc-stime' }, sc.time || ''))),
      h('div', { class: 'sc-thread' }, (sc.bubbles || []).map(b => zone('sc-bubble', b))));
  } else if (sc.format === 'login') {
    mock.append(h('div', { class: 'sc-bar' }, h('span', { class: 'sc-dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), zone('sc-url', sc.url)),
      zone('sc-page', sc.body));
  } else {
    mock.append(zone('sc-paper', sc.body));
  }
  // Every element with its own text, plus every marked one, is a tap target (so keyboard users can reach them all).
  mock.querySelectorAll('.sc-zone, .sc-zone *').forEach(el => {
    const marked = el.matches('[data-flag], [data-good]');
    if (!marked && el.parentElement?.closest('[data-flag], [data-good]')) return; // the marked ancestor is the target
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (marked || own || el.matches('[data-href], .sc-input, .sc-btn')) { el.tabIndex = 0; el.classList.add('sc-t'); }
  });
  return mock;
}

// ---------- View ----------
export async function scamView(root) {
  root.append(h('a', { class: 'back', href: '#/play' }, icon('arrow-left'), 'Play'), howToPlay('scam'));
  const stage = h('div', { class: 'arcade card scam' });
  root.append(stage);
  let all;
  try { all = await loadData(); } catch { stage.append(h('p', {}, 'The scenarios could not load. Check your connection and try again.')); return; }
  let cleanup = () => { };
  const start = () => { cleanup(); cleanup = startScreen(stage, all, () => { cleanup = round(stage, all, start); }) || (() => { }); };
  start();
  return () => cleanup();
}

function startScreen(stage, all, go) {
  const s = S(), seen = new Set(s.seen || []);
  stage.replaceChildren(h('div', { class: 'center stack arcade-start' },
    h('div', { class: 'game-ico big' }, icon('fish-hook')),
    h('h1', {}, 'Spot the scam'),
    h('p', { class: 'muted' }, `Four messages, ${SECS} seconds each. Tap every giveaway you can find. A wrong tap costs ${PENALTY} seconds. Some messages are genuine: if it looks fine, say so.`),
    h('p', { class: 'muted small' }, icon('pointer'), ' Hover or long-press a link to see where it really goes.'),
    h('div', { class: 'row center' }, h('span', { class: 'chip' }, icon('trophy'), `Best: ${s.best || 0}`), h('span', { class: 'chip' }, icon('eye'), `Seen ${[...seen].filter(id => all.some(x => x.id === id)).length} of ${all.length}`)),
    h('button', { class: 'btn primary big', onclick: go }, icon('player-play'), 'Start')));
}

function pick(all) {
  const seen = new Set(S().seen || []);
  const fresh = x => !seen.has(x.id);
  const order = pool => [...shuffle(pool.filter(fresh)), ...shuffle(pool.filter(x => !fresh(x)))];
  const scams = order(all.filter(x => !x.legit)), legit = order(all.filter(x => x.legit));
  const nLegit = Math.random() < .65 ? 1 : 0, out = [];
  // Spread the formats: take the first scam of each format not yet used, then fill.
  for (const sc of scams) { if (out.length >= ROUND - nLegit) break; if (!out.some(x => x.format === sc.format)) out.push(sc); }
  for (const sc of scams) { if (out.length >= ROUND - nLegit) break; if (!out.includes(sc)) out.push(sc); }
  for (let i = 0; i < nLegit && legit[i]; i++) out.push(legit[i]);
  return shuffle(out);
}

function round(stage, all, again) {
  const list = pick(all), results = [];
  let i = 0, stop = () => { };
  const next = () => {
    if (i >= list.length) return finish();
    stop = play(stage, list[i], i, list.length, results.reduce((a, r) => a + r.points, 0), res => { results.push(res); i++; stop = reveal(stage, list[i - 1], res, i >= list.length, next); });
  };
  const finish = () => {
    const score = results.reduce((a, r) => a + r.points, 0), d = todayKey();
    let isBest = false;
    const xp = Math.min(20, 3 + Math.round(score / 15));
    store.update(s => {
      const o = (s.scam ||= {}); o.seen ||= []; o.played ||= {};
      if (score > (o.best || 0)) { o.best = score; isBest = true; }
      for (const r of results) if (!o.seen.includes(r.id)) o.seen.push(r.id);
      o.played[d] = (o.played[d] || 0) + 1;
      s.xp += xp;
    });
    G.noteArcade();
    if (isBest && score > 0) { sfx.level(); confetti(140); } else sfx.done();
    const found = results.reduce((a, r) => a + r.found, 0), total = results.reduce((a, r) => a + r.total, 0);
    stage.replaceChildren(h('div', { class: 'center stack arcade-start' },
      h('div', { class: 'game-ico big' }, icon(isBest && score > 0 ? 'trophy' : 'flag')),
      h('h1', {}, `${score} points`),
      h('p', { class: 'muted' }, isBest && score > 0 ? 'New personal best!' : `Best: ${S().best || 0}`),
      h('ul', { class: 'sc-sum' }, results.map(r => h('li', { class: r.ok ? 'ok' : 'miss' }, icon(r.ok ? 'circle-check' : 'circle-x'),
        h('span', {}, r.title), h('span', { class: 'muted' }, r.legit ? (r.ok ? 'genuine, you said fine' : 'genuine, you flagged it') : `${r.found} of ${r.total} found`)))),
      h('p', { class: 'muted small' }, `${found} of ${total} giveaways spotted. +${xp} XP`),
      h('div', { class: 'row center' }, h('button', { class: 'btn primary', onclick: again }, icon('refresh'), 'Play again'), h('a', { class: 'btn', href: '#/play' }, 'Back to Play'))));
  };
  next();
  return () => stop();
}

// One scenario: timer, taps, verdict buttons. Calls done(result) once.
function play(stage, sc, idx, n, scoreSoFar, done) {
  const flags = sc.flags || [], found = new Set();
  const [fic, fname] = FORMATS[sc.format] || FORMATS.email;
  const scoreEl = h('span', { class: 'hud-num' }, String(scoreSoFar)), timeEl = h('span', { class: 'hud-num' }, String(SECS));
  const bar = h('div', { class: 'sc-timer', role: 'progressbar', 'aria-label': 'Time left', 'aria-valuemin': '0', 'aria-valuemax': String(SECS) }, h('i'));
  const msg = h('div', { class: 'hud-combo', 'aria-live': 'polite' });
  const status = h('div', { class: 'sc-status', 'aria-live': 'polite' }, h('span', { class: 'muted' }, 'Hover or long-press a link to see where it goes.'));
  const mock = renderMock(sc);
  const counter = h('span', { class: 'chip' }, icon('target-arrow'), 'Found 0');
  stage.replaceChildren(
    h('div', { class: 'hud' }, h('div', {}, h('div', { class: 'muted tiny' }, 'Score'), scoreEl), h('h2', {}, `${idx + 1} of ${n}`), h('div', { class: 'right' }, h('div', { class: 'muted tiny' }, 'Time'), timeEl)),
    bar, msg,
    h('div', { class: 'sc-ctx' }, h('span', { class: 'chip' }, icon(fic), fname), h('span', {}, sc.context || '')),
    mock, status,
    h('div', { class: 'row center sc-actions' }, counter,
      h('button', { class: 'btn sc-fine-btn', onclick: () => end('fine') }, icon('thumb-up'), 'Looks fine'),
      h('button', { class: 'btn primary', onclick: () => end('done') }, icon('flag-check'), 'Done')));

  let left = SECS, last = performance.now(), over = false, raf = 0;
  const tick = () => {
    if (over) return;
    const now = performance.now(), dt = Math.min(.5, (now - last) / 1000); last = now;
    if (!document.hidden) left -= dt;
    draw();
    if (left <= 0) end('time');
  };
  const draw = () => {
    timeEl.textContent = String(Math.max(0, Math.ceil(left)));
    bar.firstChild.style.transform = `scaleX(${Math.max(0, left / SECS)})`;
    bar.classList.toggle('low', left < 6);
    bar.setAttribute('aria-valuenow', String(Math.max(0, Math.ceil(left))));
  };
  raf = setInterval(tick, 100);
  const onVis = () => { last = performance.now(); };
  document.addEventListener('visibilitychange', onVis);

  const say = (t, cls) => { msg.textContent = t; msg.className = 'hud-combo ' + (cls || ''); };
  const showHref = el => { const a = el?.closest?.('[data-href]'); if (!a) return; status.replaceChildren(icon('link'), h('span', {}, 'Link goes to: '), h('code', {}, a.dataset.href)); };
  const ripple = (el, cls) => { el.classList.remove('sc-ping-bad', 'sc-ping'); void el.offsetWidth; el.classList.add(cls); };

  const tap = el => {
    if (over || !el) return;
    const z = el.closest('.sc-zone'); if (!z || !mock.contains(z)) return;
    showHref(el);
    const f = el.closest('[data-flag]');
    if (f) {
      const id = f.dataset.flag;
      if (found.has(id)) return;
      found.add(id); sfx.right(); buzz(10);
      mock.querySelectorAll(`[data-flag="${id}"]`).forEach(x => x.classList.add('sc-found'));
      const fl = flags.find(x => x.id === id);
      say(fl ? fl.label : 'Found one', 'good');
      counter.replaceChildren(icon('target-arrow'), `Found ${found.size}`);
      scoreEl.textContent = String(scoreSoFar + found.size * 10);
      if (found.size >= flags.length) setTimeout(() => end('all'), 450);
      return;
    }
    const t = el.closest('.sc-t'); if (!t || !z.contains(t)) return; // padding, not text
    left = Math.max(0, left - PENALTY); draw(); sfx.wrong(); buzz([20, 40, 20]);
    say(`Not a giveaway. −${PENALTY} s`, 'bad');
    ripple(t, 'sc-ping-bad');
    if (!reduced()) { mock.classList.remove('sc-shake'); void mock.offsetWidth; mock.classList.add('sc-shake'); }
  };

  // Long-press shows a link target without counting as a tap.
  let lp = 0, longPressed = false;
  mock.addEventListener('pointerdown', e => { longPressed = false; if (e.pointerType === 'mouse') return; const a = e.target.closest('[data-href]'); if (!a) return; lp = setTimeout(() => { longPressed = true; showHref(a); buzz(8); }, 450); });
  const cancelLp = () => clearTimeout(lp);
  mock.addEventListener('pointerup', cancelLp); mock.addEventListener('pointercancel', cancelLp); mock.addEventListener('pointerleave', cancelLp);
  mock.addEventListener('contextmenu', e => { if (e.target.closest('[data-href]')) e.preventDefault(); });
  mock.addEventListener('click', e => { e.preventDefault(); if (longPressed) { longPressed = false; return; } tap(e.target); });
  mock.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') showHref(e.target); });
  mock.addEventListener('focusin', e => showHref(e.target));
  mock.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList?.contains('sc-t')) { e.preventDefault(); tap(e.target); } });

  function end(how) {
    if (over) return; over = true;
    clearInterval(raf); clearTimeout(lp);
    document.removeEventListener('visibilitychange', onVis);
    const secsLeft = Math.max(0, Math.ceil(left));
    let points, ok;
    if (sc.legit) { ok = how === 'fine'; points = ok ? 20 + secsLeft * 2 : 0; }
    else { ok = found.size === flags.length; points = found.size * 10 + (ok ? secsLeft * 2 : 0); if (how === 'fine') ok = false; }
    if (sc.legit && ok) sfx.right(); else if (!sc.legit && how === 'fine') sfx.wrong();
    done({ id: sc.id, title: sc.brand?.name ? `${sc.brand.name} ${(FORMATS[sc.format] || FORMATS.email)[1].toLowerCase()}` : sc.id, legit: !!sc.legit, how, ok, points, found: found.size, total: flags.length, foundIds: [...found], secsLeft });
  }
  return () => { over = true; clearInterval(raf); clearTimeout(lp); document.removeEventListener('visibilitychange', onVis); };
}

// After a scenario: every giveaway (or good sign) numbered on the message, with a short reason.
function reveal(stage, sc, res, last, next) {
  const items = sc.legit ? (sc.good || []) : (sc.flags || []), attr = sc.legit ? 'good' : 'flag';
  const mock = renderMock(sc);
  mock.classList.add('sc-reveal');
  mock.querySelectorAll('.sc-t').forEach(el => el.removeAttribute('tabindex'));
  items.forEach((it, k) => mock.querySelectorAll(`[data-${attr}="${it.id}"]`).forEach((el, j) => {
    el.classList.add(sc.legit ? 'sc-good' : (res.foundIds.includes(it.id) ? 'sc-found' : 'sc-miss'));
    if (j === 0) el.dataset.n = String(k + 1);
  }));
  // Show where each link really goes.
  mock.querySelectorAll('[data-href]').forEach(a => a.after(h('span', { class: 'sc-href' }, icon('arrow-right'), a.dataset.href)));
  let head;
  if (sc.legit) head = res.ok ? ['circle-check', 'good', 'Genuine, and you said so.'] : ['alert-circle', 'bad', 'This one was genuine.'];
  else if (res.how === 'fine') head = ['alert-triangle', 'bad', 'This was a scam.'];
  else head = [res.ok ? 'circle-check' : 'alert-circle', res.ok ? 'good' : 'bad', `Scam. You found ${res.found} of ${res.total} giveaways${res.ok ? '.' : (res.how === 'time' ? ' before time ran out.' : '.')}`];
  const btn = h('button', { class: 'btn primary big', onclick: next }, last ? icon('flag') : icon('arrow-right'), last ? 'See results' : 'Next message');
  stage.replaceChildren(
    h('div', { class: `sc-verdict ${head[1]}`, role: 'status' }, icon(head[0]), h('strong', {}, head[2]), h('span', { class: 'muted' }, `+${res.points}`)),
    h('div', { class: 'sc-ctx' }, h('span', { class: 'chip' }, icon((FORMATS[sc.format] || FORMATS.email)[0]), (FORMATS[sc.format] || FORMATS.email)[1]), h('span', {}, sc.context || '')),
    h('div', { class: 'sc-review' }, mock,
      h('ol', { class: 'sc-why' }, items.map((it, k) => {
        const state = sc.legit ? 'good' : (res.foundIds.includes(it.id) ? 'found' : 'miss');
        return h('li', { class: 'sc-why-' + state }, h('span', { class: 'sc-n' }, String(k + 1)),
          h('div', {}, h('strong', {}, it.label), state === 'miss' ? h('span', { class: 'sc-tag' }, 'missed') : null, h('p', {}, it.why)));
      }))),
    h('div', { class: 'row center' }, btn));
  setTimeout(() => btn.focus({ preventScroll: true }), 50);
  if (!sc.legit && res.ok && !reduced()) confetti(40);
  return () => { };
}
