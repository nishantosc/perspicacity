// Field boss: a ten-question finale at the end of each track, built from the track's own recall questions and flashcards.
// Land 7 hits before you take 4 and the boss falls. Unlocks once most of the track is done; anyone can practise earlier.
// Trophies live in store.bosses[trackId] = { won, best, date, tries, triedOn, triedToday, open } (open: unlocked in the old tracks).
import { h, icon, md, shuffle, todayKey, FIELDS, fieldChip } from '../util.js';
import { store } from '../store.js';
import * as C from '../content.js';
import { sfx, buzz, confetti } from '../fx.js';
import { howToPlay } from '../terms.js';

const BOSS_HP = 7, HEARTS = 4, MAX_Q = 10, UNLOCK = 0.8, TRIES_PER_DAY = 2, XP_WIN = 30, XP_REMATCH = 5;
const reduced = () => !!store.get().settings.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
const B = () => store.get().bosses || {};

// ---------- Data ----------
let bossesP = null, trackCache = new Map();
const loadBosses = () => (bossesP ||= fetch('data/bosses.json').then(r => r.ok ? r.json() : {}).catch(() => ({})));
async function loadTracks() { const ts = await C.tracks(); ts.forEach(t => trackCache.set(t.id, t)); return ts; }
const fallbackBoss = t => ({ name: `The ${FIELDS[t.field]?.name || t.title} Guardian`, icon: FIELDS[t.field]?.icon || 'swords', intro: `It guards the end of ${t.title}. Show it what you learned.`, win: 'The Guardian falls. The track is yours.', lose: 'The Guardian stands. Review and retry.' });
const hueOf = t => FIELDS[t?.field]?.hue || 'var(--accent)';
const coreDays = t => C.trackDays(t).filter(d => !d.catchup);

// ---------- Status ----------
// Sync. Pass the track object if you have it; otherwise it uses tracks this module has already loaded.
export function bossStatus(trackId, track) {
  const t = track || trackCache.get(trackId);
  const rec = B()[trackId] || {};
  if (!t) return { unlocked: !!rec.won, won: !!rec.won, progress: null, done: 0, total: 0, best: rec.best || 0, tries: rec.tries || 0, triesLeft: TRIES_PER_DAY };
  trackCache.set(t.id, t);
  const ds = coreDays(t), done = ds.filter(d => store.isDone(d.key)).length;
  const progress = ds.length ? done / ds.length : 0;
  const triedToday = rec.triedOn === todayKey() ? rec.triedToday || 0 : 0;
  return { unlocked: progress >= UNLOCK || !!rec.won || !!rec.open, won: !!rec.won, progress: Math.round(progress * 100) / 100, done, total: ds.length, need: Math.ceil(ds.length * UNLOCK), best: rec.best || 0, tries: rec.tries || 0, triesLeft: rec.won ? Infinity : Math.max(0, TRIES_PER_DAY - triedToday) };
}

// ---------- Question building ----------
const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/^(a|an|the) /, '');
function lev(a, b) {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
const TERM_RX = /^(?:what|who) (?:is|are|was|were) (?:an? |the )?(.+?)\??$/i;
function typeTerm(front) {
  const m = String(front).match(TERM_RX); if (!m) return null;
  const term = m[1].trim();
  if (term.length < 2 || term.length > 26 || term.split(/\s+/).length > 3 || /[,;:]/.test(term)) return null;
  if (/\b(of|for|in|to|on|with|by|about|from|like|that|this|it|do|does|mean|called)$/i.test(term)) return null;
  return term;
}
// Accepted spellings: "share (stock)" accepts "share", "stock" and "share stock".
function termVariants(term) {
  const out = new Set([norm(term)]);
  const p = term.match(/^(.*?)\s*\((.+)\)\s*$/);
  if (p) { out.add(norm(p[1])); out.add(norm(p[2])); }
  [...out].forEach(v => { if (v.endsWith('s') && v.length > 4) out.add(v.slice(0, -1)); });
  out.delete('');
  return [...out];
}
export function typedOk(input, term) {
  let a = norm(input); if (!a) return false;
  return termVariants(term).some(v => {
    const tol = v.length <= 4 ? 0 : v.length <= 8 ? 1 : 2;
    return lev(a, v) <= tol || (a.endsWith('s') && lev(a.slice(0, -1), v) <= tol);
  });
}
const escRx = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function maskTerm(text, term) {
  let out = String(text);
  const bits = [term, ...(term.match(/^(.*?)\s*\((.+)\)\s*$/)?.slice(1) || [])].map(s => s.trim()).filter(s => s.length > 1).sort((a, b) => b.length - a.length);
  for (const b of bits) out = out.replace(new RegExp(`\\b${escRx(b)}(e?s)?\\b`, 'gi'), '____');
  return out;
}

function spread(pool, n, used) {
  const out = [];
  for (const x of pool) { if (out.length >= n) break; if (!used.has(x.day)) { out.push(x); used.add(x.day); } }
  for (const x of pool) { if (out.length >= n) break; if (!out.includes(x)) out.push(x); }
  return out;
}
function nearestByLength(target, pool, n, avoid) {
  const seen = new Set([norm(target), ...avoid.map(norm)]);
  const cands = shuffle(pool).filter(s => { const k = norm(s); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 16);
  return cands.sort((a, b) => Math.abs(a.length - target.length) - Math.abs(b.length - target.length)).slice(0, n);
}

// A fresh mix every fight: ~5 recall questions, ~3 flashcards as multiple choice, 1 true or false, 1 type-the-term.
export function buildQuestions(t) {
  const days = C.trackDays(t);
  const recall = [], cards = [];
  days.forEach(d => {
    (d.recall || []).forEach(q => { if (q?.options?.length >= 2 && q.options[q.answer] != null) recall.push({ ...q, day: d.day, week: d.week, dayTitle: d.title }); });
    (d.cards || []).forEach(c => { if (c?.front && c?.back) cards.push({ ...c, day: d.day, week: d.week, dayTitle: d.title }); });
  });
  const backs = cards.map(c => c.back);
  const used = new Set(), qs = [];
  const typeCands = shuffle(cards.map(c => ({ c, term: typeTerm(c.front) })).filter(x => x.term && x.c.back.length > 20));
  const nType = typeCands.length ? 1 : 0, nTF = cards.length >= 4 ? 1 : 0;
  const nCard = Math.min(cards.length >= 4 ? 3 : 0, cards.length);
  const nRecall = Math.min(recall.length, MAX_Q - nType - nTF - nCard);

  spread(shuffle(recall), nRecall, used).forEach(q => {
    const fixed = q.options.some(o => /\b(above|of these)\b/i.test(o));
    const order = fixed ? q.options.map((_, i) => i) : shuffle(q.options.map((_, i) => i));
    qs.push({ kind: 'mc', src: 'recall', prompt: q.q, options: order.map(i => q.options[i]), answer: order.indexOf(q.answer), why: q.why, day: q.day, dayTitle: q.dayTitle });
  });
  const typeOne = nType ? typeCands.find(x => !used.has(x.c.day)) || typeCands[0] : null;
  const cardPool = shuffle(cards.filter(c => c !== typeOne?.c));
  spread(cardPool, nCard, used).forEach(c => {
    const wrong = nearestByLength(c.back, backs, 3, [c.back]);
    if (wrong.length < 2) return;
    const opts = shuffle([c.back, ...wrong]);
    qs.push({ kind: 'mc', src: 'card', prompt: c.front, options: opts, answer: opts.indexOf(c.back), why: c.back, day: c.day, dayTitle: c.dayTitle });
  });
  if (nTF) {
    const c = spread(cardPool.filter(x => !qs.some(q => q.prompt === x.front)), 1, used)[0];
    if (c) {
      const sameWeek = cards.filter(x => x.week === c.week && x !== c).map(x => x.back);
      const other = nearestByLength(c.back, sameWeek.length >= 2 ? sameWeek : backs, 1, [c.back])[0];
      const truth = !other || Math.random() < 0.5;
      qs.push({ kind: 'tf', src: 'card', prompt: c.front, claim: truth ? c.back : other, answer: truth, why: c.back, day: c.day, dayTitle: c.dayTitle });
    }
  }
  if (typeOne) {
    const { c, term } = typeOne, words = term.replace(/\s*\(.*\)\s*/, '').trim();
    qs.push({ kind: 'type', src: 'card', prompt: maskTerm(c.back, term), term, hint: `${words.split(/\s+/).length > 1 ? words.split(/\s+/).length + ' words' : words.length + ' letters'}, starts with “${words[0].toUpperCase()}”`, why: `${c.front} ${c.back}`, day: c.day, dayTitle: c.dayTitle });
    used.add(c.day);
  }
  // Top up with anything left if a small track ran short.
  const left = shuffle(recall.filter(q => !qs.some(x => x.prompt === q.q)));
  while (qs.length < MAX_Q && left.length) { const q = left.pop(); qs.push({ kind: 'mc', src: 'recall', prompt: q.q, options: q.options, answer: q.answer, why: q.why, day: q.day, dayTitle: q.dayTitle }); }
  return shuffle(qs).slice(0, MAX_Q);
}

// ---------- Views ----------
export async function bossView(root, trackId) {
  root.classList.add('boss');
  const [bosses, ts] = await Promise.all([loadBosses(), loadTracks()]);
  if (!trackId) return listView(root, bosses, ts);
  const t = ts.find(x => x.id === trackId);
  if (!t) { root.append(h('a', { class: 'back', href: '#/boss' }, icon('arrow-left'), 'All bosses'), h('p', {}, 'That boss was not found.')); return; }
  return arenaView(root, t, bosses[t.id] || fallbackBoss(t));
}

function listView(root, bosses, ts) {
  const order = store.get().settings.order;
  const sorted = [...ts].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const won = sorted.filter(t => B()[t.id]?.won).length;
  root.append(h('a', { class: 'back', href: '#/tracks' }, icon('arrow-left'), 'Tracks'), h('h1', {}, 'Field bosses'),
    h('p', { class: 'muted' }, `Every track ends with a boss built from its own questions. Finish ${Math.round(UNLOCK * 100)}% of a track to face it for a trophy, or practise any time. ${won} of ${sorted.length} defeated.`), howToPlay('boss'));
  const grid = h('div', { class: 'boss-grid' });
  sorted.forEach(t => {
    const b = bosses[t.id] || fallbackBoss(t), st = bossStatus(t.id, t);
    const state = st.won ? 'won' : st.unlocked ? 'ready' : 'locked';
    grid.append(h('a', { class: `card boss-tile boss-${state}`, href: '#/boss/' + t.id, style: { '--hue': hueOf(t) } },
      h('div', { class: 'boss-tile-top' },
        h('span', { class: 'boss-ava' }, icon(b.icon || 'swords')),
        h('div', { class: 'boss-tile-name' }, h('h3', {}, b.name), h('span', { class: 'muted small' }, t.title))),
      h('div', { class: 'bar thin' }, h('div', { style: { width: `${Math.round(100 * st.progress)}%` } })),
      h('div', { class: 'boss-tile-foot small' },
        st.won ? h('span', { class: 'boss-state good' }, icon('trophy'), 'Defeated') : st.unlocked ? h('span', { class: 'boss-state ready' }, icon('swords'), 'Ready to fight') : h('span', { class: 'boss-state muted' }, icon('lock'), `Locked · ${st.done} of ${st.need} days`),
        st.won ? h('span', { class: 'boss-hearts-mini', 'aria-label': `Best: ${st.best} of ${HEARTS} hearts left` }, heartsRow(st.best, HEARTS)) : null)));
  });
  root.append(grid);
}

const heartsRow = (n, of) => Array.from({ length: of }, (_, i) => icon(i < n ? 'heart-filled' : 'heart'));
const bestLabel = n => n >= HEARTS ? 'Flawless' : `${n} of ${HEARTS} hearts left`;

function arenaView(root, t, boss) {
  root.style.setProperty('--hue', hueOf(t));
  root.append(h('div', { class: 'row boss-crumbs' }, h('a', { class: 'back', href: '#/tracks/' + t.id }, icon('arrow-left'), t.title), h('a', { class: 'back', href: '#/boss' }, icon('swords'), 'All bosses')));
  const stage = h('div', { class: 'card boss-stage', style: { '--hue': hueOf(t) } });
  root.append(stage);
  let off = null;
  const setKeys = fn => { if (off) off(); off = null; if (!fn) return; document.addEventListener('keydown', fn); off = () => document.removeEventListener('keydown', fn); };
  const intro = () => { setKeys(null); introScreen(stage, t, boss, mode => fight(stage, t, boss, mode, setKeys, intro)); };
  intro();
  return () => setKeys(null);
}

function introScreen(stage, t, boss, start) {
  const st = bossStatus(t.id, t);
  const canReal = st.unlocked && st.triesLeft > 0;
  const lines = [];
  if (st.won) lines.push(h('p', { class: 'boss-note good' }, icon('trophy'), ` Defeated on ${B()[t.id].date}. Best: ${bestLabel(st.best)}. Rematch any time.`));
  else if (!st.unlocked) lines.push(h('p', { class: 'boss-note' }, icon('lock'), ` Finish ${st.need} of ${st.total} days to face it for real. You have done ${st.done}. Practise now with no trophy.`));
  else if (!st.triesLeft) lines.push(h('p', { class: 'boss-note' }, icon('moon'), ' You used your try and your retry today. The boss rests until tomorrow. Practice is still open.'));
  else lines.push(h('p', { class: 'boss-note' }, icon('swords'), st.triesLeft === TRIES_PER_DAY ? ' You get one try and one retry a day.' : ' One retry left today.'));
  stage.replaceChildren(h('div', { class: 'boss-intro' },
    h('div', { class: 'boss-portrait big' + (st.won ? ' beaten' : '') }, icon(boss.icon || 'swords')),
    fieldChip(t.field),
    h('h1', {}, boss.name),
    h('p', { class: 'boss-flavour' }, boss.intro),
    h('ul', { class: 'boss-rules' },
      h('li', {}, icon('target-arrow'), `Up to ${MAX_Q} questions from across the whole track.`),
      h('li', {}, icon('sword'), `Each right answer hits the boss. ${BOSS_HP} hits wins.`),
      h('li', {}, icon('heart'), `Each wrong answer costs a heart. You have ${HEARTS}.`)),
    lines,
    h('div', { class: 'row center boss-actions' },
      canReal ? h('button', { class: 'btn primary big', onclick: () => start('real') }, icon('swords'), st.won ? 'Rematch' : 'Face the boss') : null,
      h('button', { class: 'btn' + (canReal ? '' : ' primary big'), onclick: () => start('practice') }, icon('barbell'), 'Practice round'))));
  stage.querySelector('.btn.primary')?.focus({ preventScroll: true });
}

function fight(stage, t, boss, mode, setKeys, backToIntro) {
  const real = mode === 'real';
  const qs = buildQuestions(t);
  if (qs.length < 3) { stage.replaceChildren(h('p', {}, 'This track does not have enough questions for a boss yet.')); return; }
  if (real) store.update(s => {
    const r = ((s.bosses ||= {})[t.id] ||= { won: false, best: 0, date: null, tries: 0 });
    const d = todayKey(); if (r.triedOn !== d) { r.triedOn = d; r.triedToday = 0; }
    r.triedToday++; r.tries++;
  });
  let qi = 0, bossHp = BOSS_HP, hearts = HEARTS, right = 0, locked = false, over = false;
  const total = Math.min(qs.length, MAX_Q);

  const portrait = h('div', { class: 'boss-portrait' }, icon(boss.icon || 'swords'));
  const hpFill = h('div', { class: 'boss-hp-fill' });
  const hpText = h('span', { class: 'boss-hp-text' });
  const heartEl = h('div', { class: 'boss-hearts', role: 'img' });
  const arena = h('div', { class: 'boss-arena' },
    h('div', { class: 'boss-side' }, portrait, h('div', { class: 'boss-side-info' }, h('strong', { class: 'boss-name' }, boss.name),
      h('div', { class: 'boss-hp', role: 'progressbar', 'aria-label': 'Boss health', 'aria-valuemin': 0, 'aria-valuemax': BOSS_HP }, hpFill), hpText)),
    h('div', { class: 'boss-you' }, h('span', { class: 'muted small' }, real ? 'You' : 'You · practice'), heartEl));
  const meta = h('div', { class: 'boss-meta muted small', 'aria-live': 'polite' });
  const qBox = h('div', { class: 'boss-q' });
  const fb = h('div', { class: 'boss-fb', 'aria-live': 'polite' });
  const quit = h('button', { class: 'btn ghost small boss-quit', onclick: () => { if (over || confirm(real ? 'Run away? This counts as a try.' : 'Leave the practice round?')) backToIntro(); } }, icon('door-exit'), 'Run away');
  stage.replaceChildren(h('div', { class: 'boss-fight' + (real ? '' : ' practice') }, arena, meta, qBox, fb, quit));

  const drawBars = () => {
    hpFill.style.width = `${100 * bossHp / BOSS_HP}%`;
    hpFill.parentElement.setAttribute('aria-valuenow', bossHp);
    hpText.textContent = `${bossHp} / ${BOSS_HP} health`;
    heartEl.replaceChildren(...heartsRow(hearts, HEARTS));
    heartEl.setAttribute('aria-label', `${hearts} of ${HEARTS} hearts left`);
  };
  const pulse = (el, cls) => { if (reduced()) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
  const floatText = (txt, cls) => { if (reduced()) return; const f = h('span', { class: 'boss-float ' + cls, 'aria-hidden': 'true' }, txt); arena.append(f); setTimeout(() => f.remove(), 900); };

  const ask = () => {
    const q = qs[qi]; locked = false; fb.replaceChildren();
    const kindLabel = q.kind === 'tf' ? 'True or false' : q.kind === 'type' ? 'Name it' : 'Pick one';
    meta.replaceChildren(h('span', {}, `Question ${qi + 1} of ${total}`), h('span', { class: 'chip' }, kindLabel), h('span', { class: 'boss-src' }, `Day ${q.day}: ${q.dayTitle}`));
    if (q.kind === 'mc') {
      const opts = h('div', { class: 'boss-opts' }, q.options.map((o, i) => h('button', { class: 'btn opt', type: 'button', 'data-i': i, onclick: () => answer(i === q.answer, i) }, h('kbd', { 'aria-hidden': 'true' }, String(i + 1)), h('span', { html: md(o) }))));
      qBox.replaceChildren(h('p', { class: 'boss-prompt', html: md(q.prompt) }), opts);
      setKeys(e => { if (locked) return onNextKey(e); const n = +e.key; if (n >= 1 && n <= q.options.length && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); answer(n - 1 === q.answer, n - 1); } });
    } else if (q.kind === 'tf') {
      const opts = h('div', { class: 'boss-opts tf' },
        h('button', { class: 'btn opt', type: 'button', 'data-i': 1, onclick: () => answer(q.answer === true, 1) }, h('kbd', { 'aria-hidden': 'true' }, 'T'), icon('check'), 'True'),
        h('button', { class: 'btn opt', type: 'button', 'data-i': 0, onclick: () => answer(q.answer === false, 0) }, h('kbd', { 'aria-hidden': 'true' }, 'F'), icon('x'), 'False'));
      qBox.replaceChildren(h('p', { class: 'boss-prompt', html: md(q.prompt) }), h('blockquote', { class: 'boss-claim', html: md(q.claim) }), h('p', { class: 'muted small' }, 'Is this the right answer to the question?'), opts);
      setKeys(e => { if (locked) return onNextKey(e); if (e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase(); if (k === 't' || k === 'f') { e.preventDefault(); const v = k === 't'; answer(q.answer === v, v ? 1 : 0); } });
    } else {
      const inp = h('input', { class: 'boss-input', type: 'text', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'done', 'aria-label': 'Your answer', placeholder: 'Type the term' });
      const go = () => { if (locked) return; const v = inp.value.trim(); if (!v) { inp.focus(); return; } inp.disabled = true; answer(typedOk(v, q.term), v); };
      const form = h('form', { class: 'boss-type', onsubmit: e => { e.preventDefault(); go(); } }, inp, h('button', { class: 'btn primary', type: 'submit' }, icon('sword'), 'Strike'));
      qBox.replaceChildren(h('p', { class: 'muted small' }, 'Which term does this describe?'), h('blockquote', { class: 'boss-claim', html: md(q.prompt) }), h('p', { class: 'muted small' }, `Hint: ${q.hint}.`), form,
        h('button', { class: 'btn ghost small', type: 'button', onclick: () => { if (!locked) { inp.disabled = true; answer(false, null); } } }, 'I do not know'));
      setKeys(e => { if (locked) return onNextKey(e); });
      setTimeout(() => { try { inp.focus({ preventScroll: true }); } catch { } }, 30);
    }
    stage.querySelector('.boss-opts .btn')?.focus({ preventScroll: true });
  };

  let nextBtn = null;
  const onNextKey = e => { if ((e.key === 'Enter' || e.key === ' ') && nextBtn && document.activeElement?.tagName !== 'BUTTON') { e.preventDefault(); nextBtn.click(); } };

  const answer = (ok, chosen) => {
    if (locked || over) return; locked = true;
    const q = qs[qi];
    qBox.querySelectorAll('.boss-opts .btn').forEach(b => {
      b.disabled = true;
      const i = +b.dataset.i;
      const isRight = q.kind === 'tf' ? (i === 1) === q.answer : i === q.answer;
      b.classList.toggle('right', isRight);
      b.classList.toggle('wrong', i === chosen && !ok);
    });
    if (ok) {
      right++; bossHp--; sfx.right(); buzz(10); pulse(portrait, 'hit'); floatText('Hit!', 'good');
    } else {
      hearts--; sfx.wrong(); buzz([20, 30, 20]); pulse(stage, 'hurt'); floatText('Ouch', 'bad');
    }
    drawBars();
    const head = ok ? h('strong', { class: 'good' }, icon('sword'), ' Hit! ') : h('strong', { class: 'bad' }, icon('heart-broken'), ' It hits back. ');
    let body;
    if (q.kind === 'type') body = h('span', {}, ok ? `${q.term}. ` : `It was “${q.term}”. `, h('span', { class: 'muted', html: md(q.why) }));
    else if (q.kind === 'tf') body = h('span', { html: (q.answer ? 'True. ' : 'False. The real answer: ') + md(q.why) });
    else body = h('span', { html: md(q.why || '') });
    const done = bossHp <= 0 || hearts <= 0 || qi + 1 >= total;
    nextBtn = h('button', { class: 'btn primary', type: 'button', onclick: () => { if (done) end(); else { qi++; ask(); } } }, done ? (bossHp <= 0 ? icon('trophy') : icon('flag')) : icon('arrow-right'), done ? (bossHp <= 0 ? 'Finish it' : 'See how it went') : 'Next');
    fb.replaceChildren(h('p', {}, head, body), nextBtn);
    setTimeout(() => { try { nextBtn.focus({ preventScroll: true }); } catch { } }, 20);
    fb.scrollIntoView?.({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
  };

  const end = () => {
    over = true; setKeys(null);
    const won = bossHp <= 0;
    let firstWin = false, newBest = false;
    if (real) store.update(s => {
      const r = ((s.bosses ||= {})[t.id] ||= { won: false, best: 0, date: null, tries: 0 });
      if (won) {
        if (!r.won) { firstWin = true; r.won = true; r.date = todayKey(); s.xp += XP_WIN; }
        if (hearts > (r.best || 0)) { if (!firstWin) s.xp += XP_REMATCH; newBest = !firstWin; r.best = hearts; }
      }
    });
    const st = bossStatus(t.id, t);
    if (won) {
      sfx.level(); buzz([20, 40, 20, 40, 60]);
      confetti(180); setTimeout(() => confetti(120, innerWidth * 0.25, innerHeight * 0.4), 350); setTimeout(() => confetti(120, innerWidth * 0.75, innerHeight * 0.4), 600);
    } else { sfx.done(); }
    const actions = h('div', { class: 'row center boss-actions' });
    if (!won && real && st.triesLeft > 0) actions.append(h('button', { class: 'btn primary big', onclick: () => fight(stage, t, boss, 'real', setKeys, backToIntro) }, icon('refresh'), 'Use your retry'));
    if (won && !real && st.unlocked && st.triesLeft > 0) actions.append(h('button', { class: 'btn primary', onclick: () => fight(stage, t, boss, 'real', setKeys, backToIntro) }, icon('swords'), st.won ? 'Rematch for real' : 'Fight for real'));
    actions.append(h('button', { class: 'btn' + (actions.children.length ? '' : ' primary'), onclick: () => fight(stage, t, boss, 'practice', setKeys, backToIntro) }, icon('barbell'), real ? 'Practice round' : 'Practise again'),
      h('a', { class: 'btn', href: '#/tracks/' + t.id }, icon('route'), 'Back to the track'),
      h('a', { class: 'btn ghost', href: '#/boss' }, icon('swords'), 'All bosses'));
    const note = real
      ? (won ? (firstWin ? `Trophy won. +${XP_WIN} XP.` : newBest ? `New best: ${bestLabel(hearts)}. +${XP_REMATCH} XP.` : `Best stays at ${bestLabel(st.best)}.`)
        : st.triesLeft > 0 ? 'You have one retry left today.' : 'No tries left today. The boss rests until tomorrow. Practice is open.')
      : (won ? (st.unlocked ? 'Practice win. Face it for real to earn the trophy.' : `Practice win. Finish ${st.need} days of the track to fight for the trophy.`) : 'Practice round. Nothing lost.');
    stage.replaceChildren(h('div', { class: 'boss-end ' + (won ? 'win' : 'lose') },
      won ? h('div', { class: 'boss-trophy' + (real ? '' : ' practice') }, icon(real ? 'trophy' : 'barbell')) : h('div', { class: 'boss-portrait big gloat' }, icon(boss.icon || 'swords')),
      h('h1', {}, won ? `${boss.name} is defeated!` : `${boss.name} wins this round`),
      h('p', { class: 'boss-flavour' }, won ? boss.win : boss.lose),
      h('div', { class: 'boss-score' },
        h('div', {}, h('span', { class: 'hud-num' }, `${right}/${qi + 1}`), h('small', { class: 'muted' }, 'right')),
        h('div', {}, h('span', { class: 'boss-hearts' }, heartsRow(Math.max(0, hearts), HEARTS)), h('small', { class: 'muted' }, won ? bestLabel(hearts) : 'hearts left'))),
      h('p', { class: 'muted' }, note),
      actions));
    stage.querySelector('.boss-actions .btn')?.focus({ preventScroll: true });
  };

  drawBars(); ask();
}

// ---------- Trophy shelf for the You page ----------
export function trophyBadges() {
  const sec = h('section', { class: 'card boss-trophies' }, h('h2', {}, icon('trophy'), ' Boss trophies'));
  const body = h('div', { class: 'boss-shelf' });
  sec.append(body);
  Promise.all([loadBosses(), loadTracks()]).then(([bosses, ts]) => {
    const won = ts.filter(t => B()[t.id]?.won);
    if (!won.length) {
      const ready = ts.filter(t => bossStatus(t.id, t).unlocked).length;
      // Empty shelf: greyed trophy shapes waiting to be won, so the goal is visible.
      body.replaceChildren(h('div', { class: 'boss-ghosts', 'aria-hidden': 'true' }, ts.slice(0, 5).map(t => h('span', { class: 'boss-ghost', style: { '--hue': hueOf(t) } }, icon('trophy')))),
        h('p', { class: 'muted small' }, ready ? `${ready} boss${ready > 1 ? 'es are' : ' is'} ready for you. ` : 'No trophies yet. Finish most of a track to face its boss. ', h('a', { href: '#/boss' }, 'See the bosses')));
      return;
    }
    body.replaceChildren(...won.map(t => {
      const b = bosses[t.id] || fallbackBoss(t), r = B()[t.id];
      return h('a', { class: 'boss-badge', href: '#/boss/' + t.id, style: { '--hue': hueOf(t) }, title: `${b.name}, defeated ${r.date}. Best: ${bestLabel(r.best)}.` },
        h('span', { class: 'boss-badge-ico' }, icon('trophy')), h('span', { class: 'boss-badge-txt' }, h('strong', {}, b.name), h('small', { class: 'muted' }, `${FIELDS[t.field]?.name || t.title} · ${r.best >= HEARTS ? 'flawless' : r.date}`)));
    }), h('a', { class: 'boss-badge more', href: '#/boss' }, h('span', { class: 'boss-badge-txt' }, h('strong', {}, `${won.length} of ${ts.length}`), h('small', { class: 'muted' }, 'All bosses'))));
  }).catch(() => body.replaceChildren(h('a', { href: '#/boss' }, 'See the bosses')));
  return sec;
}
