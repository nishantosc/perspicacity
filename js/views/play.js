// Play: today's spark, weekly quests, arcade games, playground toys, achievements.
import { h, icon, md, paras, toast, shuffle, fieldChip, FIELDS, todayKey } from '../util.js';
import { store } from '../store.js';
import * as C from '../content.js';
import * as G from '../game.js';
import { sfx, buzz, confetti, rankTitle } from '../fx.js';
import { ensureCards } from '../srs.js';
import { listenBar } from '../listen.js';
import { howToPlay, howBox, explain } from '../terms.js';

export async function playView(root) {
  const lv = store.level();
  root.append(h('section', { class: 'play-hero card' },
    h('div', { class: 'row' }, h('span', { class: 'level-badge sm' }, String(lv.lvl)), h('div', {}, h('strong', {}, rankTitle(lv.lvl)), h('div', { class: 'muted small' }, `${lv.into} / ${lv.need} XP to level ${lv.lvl + 1}`))),
    h('div', { class: 'bar' }, h('div', { style: { width: `${Math.round(100 * lv.into / lv.need)}%` } }))));

  const sparks = await C.sparks();
  const sp = G.sparkOfDay(sparks);
  if (sp) root.append(sparkCard(sp));

  root.append(h('div', { class: 'row center' }, h('button', { class: 'btn surprise-btn big', onclick: async () => (await import('./random.js')).surprise() }, icon('dice-5'), 'Surprise me')));
  { // Brain gym: today's puzzle up front, the games one tap away
    const { dailyDoneToday, dailyStreak } = await import('./brain.js');
    const done = dailyDoneToday();
    root.append(h('a', { class: 'card tile brain-tile', href: done ? '#/brain' : '#/brain/daily' },
      h('div', { class: 'row between' }, h('span', { class: 'chip' }, icon('puzzle'), 'Brain gym'), h('span', { class: 'muted small' }, `Daily streak ${dailyStreak()}`)),
      h('h3', {}, done ? 'Today’s puzzle is solved. Six brain games are waiting.' : 'Today’s daily puzzle is ready'),
      h('p', { class: 'muted small' }, 'Bit grid, Gate keeper, Dual n-back, Hex sprint, Estimate it and Spot the bug, plus your brain profile.')));
  }
  try { // Crossword of the week
    const { crosswordStatus } = await import('./crossword.js');
    const cw = crosswordStatus(), mm = x => `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`;
    root.append(h('a', { class: 'card tile', href: '#/crossword' }, h('div', { class: 'row between' }, h('span', { class: 'chip' }, icon('grid-pattern'), 'Crossword of the week'), cw.best ? h('span', { class: 'muted small' }, `Best ${mm(cw.best)}`) : null),
      h('h3', {}, cw.solved ? 'Solved this week. A new grid arrives on Monday.' : cw.started ? 'Pick up where you left off' : 'This week’s crossword is ready'),
      h('p', { class: 'muted small' }, 'Built from the words and ideas you met last week. No AI, just your own reading.')));
  } catch (e) { console.warn(e); }
  { // Daily word and time games, plus the incident desk
    const daily = h('div', { class: 'grid2 daily-games' });
    const tile = (href, ic, chip, title, sub, done) => daily.append(h('a', { class: 'card tile' + (done ? ' done' : ''), href },
      h('div', { class: 'row between' }, h('span', { class: 'chip' }, icon(ic), chip), done ? h('span', { class: 'good small' }, icon('circle-check'), ' Done today') : null),
      h('h3', {}, title), h('p', { class: 'muted small' }, sub)));
    try { const { connectionsStatus } = await import('./connections.js'); const s = connectionsStatus(); tile('#/connections', 'layout-grid', 'Connections', s.done ? (s.won ? 'Grid solved. A new one tomorrow.' : 'Out of guesses. A new grid tomorrow.') : 'Sixteen terms, four hidden groups', `${s.label}${s.streak ? ` · Streak ${s.streak}` : ''}`, s.done); } catch (e) { console.warn(e); }
    try { const { timelineDropStatus } = await import('./timelinedrop.js'); const s = timelineDropStatus(); tile('#/timeline-drop', 'timeline-event', 'Timeline drop', s.done ? `Today: ${s.score} / 100` : 'Five events. Drag them into order.', s.label, s.done); } catch (e) { console.warn(e); }
    try { const { incidentStatus } = await import('./incident.js'); const s = incidentStatus(); tile('#/incident', 'urgent', 'Incident commander', 'You’re on call for a real disaster', s.label, s.done); } catch (e) { console.warn(e); }
    try { tile('#/boss', 'swords', 'Field bosses', 'Ten questions to finish a track', 'A finale per track, with a health bar and one retry. Win a trophy for your map.', false); } catch (e) { console.warn(e); }
    if (daily.children.length) root.append(h('h2', { class: 'section-title' }, icon('calendar-star'), ' Daily games'), daily);
  }
  root.append(h('a', { class: 'card tile', href: '#/recall' }, h('div', { class: 'row' }, h('span', { class: 'chip' }, icon('cards'), 'Recall deck')), h('p', { class: 'muted small' }, 'Swipe through the cards that are due today.')));
  root.append(questsCard());

  root.append(h('h2', { class: 'section-title' }, icon('device-gamepad-2'), ' Arcade'));
  const arcade = h('div', { class: 'grid2' });
  const best = store.get().stats || {};
  const games = [
    ['blitz', 'bolt', 'Spark blitz', '60 seconds. Answer as many quick-fire questions as you can. Streaks multiply your score.', `Best: ${best.blitzBest || 0}`, sparks.length >= 8],
    ['truefalse', 'checks', 'True or false', '45 seconds of true-or-false from everything you’ve learned. Gut instinct, fast.', `Best: ${best.tfBest || 0}`, true],
    ['year', 'clock-bolt', 'Guess the year', 'Five moments in computing history. Slide to the year. Closer means more points.', `Best: ${best.yearBest || 0}`, true],
    ['rootcause', 'fingerprint', 'Root-cause rapid', 'Cases you’ve solved, shuffled. Name the cause in seconds.', `Best: ${best.rcBest || 0}`, true],
    ['duel', 'swords', 'Head to head', 'Two players, one phone. Take turns on the same kind of question; fast right answers score more.', `Duels: ${best.duels || 0}`, sparks.length >= 20],
  ];
  const extra = [];
  try { const { scamStatus } = await import('./scam.js'); const s = scamStatus(); extra.push(['#/scam', 'fish-hook', 'Spot the scam', 'A fake email, text, login page or invoice. Tap every giveaway before time runs out.', `Best: ${s.best || 0}`]); } catch (e) { console.warn(e); }
  try { const { logicRushStatus } = await import('./logicrush.js'); const s = logicRushStatus(); extra.push(['#/logicrush', 'circuit-switch-open', 'Logic rush', 'Gates fall. Flip the inputs so each output lights up before it lands. Faster and faster.', `Best: ${s.best || 0}`]); } catch (e) { console.warn(e); }
  games.forEach(([id, ic, t, d, b, ok]) => arcade.append(h('a', { class: 'card tile game-tile', href: ok ? `#/arcade/${id}` : null, 'aria-disabled': ok ? null : 'true' },
    h('div', { class: 'game-ico' }, icon(ic)), h('h3', {}, t), h('p', { class: 'muted small' }, ok ? d : 'Unlocks once sparks are published.'), h('span', { class: 'chip' }, icon('trophy'), b))));
  extra.forEach(([href, ic, t, d, b]) => arcade.append(h('a', { class: 'card tile game-tile', href }, h('div', { class: 'game-ico' }, icon(ic)), h('h3', {}, t), h('p', { class: 'muted small' }, d), h('span', { class: 'chip' }, icon('trophy'), b))));
  root.append(arcade);

  const toys = await C.playground();
  root.append(h('h2', { class: 'section-title' }, icon('hand-click'), ' Playground'));
  if (!toys.length) root.append(h('p', { class: 'muted' }, 'Toys are being built. Meanwhile, every paper with a demo is a toy too: ', h('a', { href: '#/papers' }, 'open papers'), '.'));
  else {
    const grid = h('div', { class: 'grid2' });
    toys.forEach(t => grid.append(h('a', { class: 'card tile toy-tile' + (store.isDone('toy:' + t.id) ? ' done' : ''), href: `#/toy/${t.id}`, style: { '--hue': FIELDS[t.field]?.hue } },
      h('div', { class: 'row' }, fieldChip(t.field), h('span', { class: 'muted small' }, `${t.minutes || 5} min`), store.isDone('toy:' + t.id) ? h('span', { class: 'good small' }, icon('circle-check')) : null),
      h('h3', {}, t.title), h('p', { class: 'small', html: md(t.hook) }))));
    root.append(grid);
  }

  root.append(h('h2', { class: 'section-title' }, icon('award'), ' Achievements'), badgesGrid());
}

function sparkCard(sp) {
  const done = store.isDone('spark:' + sp.id);
  const card = h('section', { class: 'card spark' },
    h('div', { class: 'row' }, h('span', { class: 'chip spark-chip' }, icon('bolt'), 'Today’s spark'), fieldChip(sp.field)),
    h('p', { class: 'spark-fact', html: md(sp.fact) }));
  const opts = h('div', { class: 'stack opts' }); const why = h('p', { class: 'muted small', hidden: true });
  const reveal = chosen => {
    [...opts.children].forEach((b, i) => { b.disabled = true; b.classList.toggle('right', i === sp.answer); b.classList.toggle('wrong', i === chosen && chosen !== sp.answer); });
    why.hidden = false; why.innerHTML = md(sp.why) + (sp.source ? ` <a href="${sp.source.url}" target="_blank" rel="noopener">Source</a>` : '');
  };
  card.append(h('p', { class: 'q' }, sp.q), opts, why);
  sp.options.forEach((o, i) => opts.append(h('button', { class: 'btn opt', onclick: () => {
    const right = i === sp.answer;
    right ? (sfx.right(), buzz(8)) : sfx.wrong();
    store.markDone('spark:' + sp.id, right ? 8 : 3);
    store.update(s => { (s.answers['spark:' + sp.id] ||= [])[0] = i; });
    reveal(i);
  } }, o)));
  if (done) reveal(store.get().answers['spark:' + sp.id]?.[0] ?? sp.answer);
  return card;
}

function questsCard() {
  const qs = G.quests();
  const card = h('section', { class: 'card quests' }, h('div', { class: 'row between' }, h('h2', {}, icon('target-arrow'), ' This week’s quests'), h('span', { class: 'muted small' }, 'Resets Monday')));
  qs.forEach(q => {
    const btn = q.complete && !q.claimed ? h('button', { class: 'btn small primary claim', onclick: e => { G.claimQuest(q); sfx.done(); confetti(80, e.clientX, e.clientY); e.currentTarget.replaceWith(h('span', { class: 'good small' }, icon('circle-check'), ' Claimed')); } }, icon('gift'), `+${q.reward}`) :
      q.claimed ? h('span', { class: 'good small' }, icon('circle-check'), ' Claimed') : h('span', { class: 'muted small' }, `+${q.reward} XP`);
    card.append(h('div', { class: 'quest' + (q.complete ? ' complete' : '') },
      h('span', { class: 'quest-ico' }, icon(q.icon)),
      h('div', { class: 'grow' }, h('div', {}, q.title), h('div', { class: 'bar thin' }, h('div', { style: { width: `${Math.round(100 * q.have / q.n)}%` } })), h('div', { class: 'muted small' }, `${q.have} / ${q.n}`)),
      btn));
  });
  return card;
}

function badgesGrid() {
  const got = store.get().badges || {};
  const n = G.BADGES.filter(b => got[b.id]).length;
  return h('div', {}, h('p', { class: 'muted small' }, `${n} of ${G.BADGES.length} unlocked`),
    h('div', { class: 'badges' }, G.BADGES.map(b => h('div', { class: 'badge-cell' + (got[b.id] ? ' got' : ''), title: `${b.title}: ${b.desc}` },
      h('span', { class: 'badge-ico' }, icon(got[b.id] ? b.icon : 'lock')), h('strong', { class: 'small' }, b.title), h('span', { class: 'muted tiny' }, b.desc)))));
}

// ---------- Toy page ----------
export async function toyView(root, id) {
  const t = (await C.playground()).find(x => x.id === id);
  if (!t) { root.append(h('p', {}, 'Toy not found. ', h('a', { href: '#/play' }, 'Back to Play'))); return; }
  const key = 'toy:' + t.id;
  root.append(h('a', { class: 'back', href: '#/play' }, icon('arrow-left'), 'Play'),
    h('div', { class: 'row' }, fieldChip(t.field), h('span', { class: 'muted small' }, `${t.minutes || 5} min`)),
    h('h1', {}, t.title), h('p', { class: 'lead', html: md(t.hook) }));
  const TT = t.intro?.terms || [];
  explain(root.querySelector('.lead'), TT);
  const how = howBox(t.intro, { open: !store.isDone(key) });
  if (how) root.append(how);
  const stage = h('div', { class: 'card demo-stage toy-stage' });
  root.append(stage);
  let cleanup = null;
  try {
    const mod = await import(`../../demos/${t.demo}.js`);
    cleanup = mod.mount(stage, { done: () => {
      if (store.markDone(key, 15)) { sfx.done(); confetti(); const n = ensureCards(C.cardsOf(key, t.cards || []).map(c => ({ ...c, src: t.title }))); toast(n ? `Nice! ${n} cards added to your deck.` : 'Nice!'); }
    } }) || null;
  } catch (e) { stage.replaceChildren(h('p', { class: 'bad' }, 'This toy failed to load. ' + e.message)); }
  const learn = explain(h('section', { class: 'card prose' }, h('h2', {}, icon('bulb'), ' What you just played with'), ...paras(t.learn)), TT);
  root.append(listenBar(() => learn, { label: 'Listen' }), learn, explainBack(t));
  return () => cleanup?.();
}

// Explain it back: say what the lab showed in your own words, then check it against the key ideas (or ask Gemini).
// Putting an idea into your own words is one of the strongest ways to make it stick.
function explainBack(t) {
  const key = 'explain:' + t.id;
  const prompt = t.explain?.prompt || `In two or three sentences, explain to a friend what “${t.title}” showed you and why it matters.`;
  const points = t.explain?.points || (t.cards || []).map(c => c.back);
  const ta = h('textarea', { rows: 4, placeholder: 'Write it as if you were telling someone over coffee…', 'aria-label': 'Your explanation' });
  ta.value = store.get().explained?.[t.id] || '';
  const out = h('div', { class: 'stack explain-out' });
  const saveText = () => store.update(s => { (s.explained ||= {})[t.id] = ta.value.trim(); });
  const reward = () => {
    if (store.isDone(key)) return;
    store.markDone(key, 5);
    store.update(s => { s.journal ||= []; s.journal.unshift({ id: 'ex-' + Date.now(), date: todayKey(), ref: 'toy:' + t.id, text: `Explained “${t.title}”: ${ta.value.trim()}` }); });
    sfx.right(); toast('Nice explaining. Saved to your journal.');
  };
  const tooShort = () => { if (ta.value.trim().length >= 15) return false; toast('Write a sentence or two first.'); ta.focus(); return true; };
  const compare = () => {
    if (tooShort()) return;
    saveText();
    let ticked = 0;
    const list = h('ul', { class: 'explain-points' }, points.map(p => {
      const cb = h('input', { type: 'checkbox', onchange: () => { ticked += cb.checked ? 1 : -1; if (ticked >= Math.ceil(points.length / 2)) reward(); } });
      return h('li', {}, h('label', { class: 'explain-pt' }, cb, h('span', { html: md(p) })));
    }));
    out.replaceChildren(h('p', { class: 'muted small' }, 'Tick the ideas your explanation covered:'), list);
  };
  const askAI = async btn => {
    if (tooShort()) return;
    saveText(); btn.disabled = true;
    const status = h('p', { class: 'muted small' }, 'Asking Gemini…'); out.replaceChildren(status);
    try {
      const { ask } = await import('../ai.js');
      const q = `A learner just used an interactive lab called "${t.title}". The key ideas are:\n- ${points.join('\n- ')}\n\nThe prompt was: ${prompt}\nTheir explanation: «${ta.value.trim()}»\n\nIn under 90 words, kindly say what they got right, gently correct anything wrong, and name the one key idea they missed (if any). Plain English, no headings.`;
      const reply = await ask(q, m => { status.textContent = m; });
      out.replaceChildren(h('div', { class: 'prose', html: md(reply) }));
      reward();
    } catch (e) { out.replaceChildren(h('p', { class: 'bad small' }, 'Gemini could not answer: ' + (e.message || e)), h('button', { class: 'btn small', onclick: compare }, 'Compare with the key ideas instead')); }
    btn.disabled = false;
  };
  const row = h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: compare }, icon('list-check'), 'Compare with the key ideas'));
  import('../ai.js').then(m => { if (m.geminiKey()) { const b = h('button', { class: 'btn', onclick: () => askAI(b) }, icon('sparkles'), 'Ask Gemini for feedback'); row.append(b); } }).catch(() => { });
  return h('section', { class: 'card stack explain-back' + (store.isDone(key) ? ' done' : '') },
    h('h2', {}, icon('message-2'), ' Explain it back'), h('p', { class: 'muted' }, prompt), ta, row, out);
}

// ---------- Arcade games ----------
export async function arcadeView(root, id) {
  root.append(h('a', { class: 'back', href: '#/play' }, icon('arrow-left'), 'Play'), howToPlay(id));
  const stage = h('div', { class: 'arcade card' });
  root.append(stage);
  const games = { blitz, truefalse, year, rootcause, duel };
  if (!games[id]) { stage.append(h('p', {}, 'Game not found.')); return; }
  return games[id](stage);
}

function hud(stage, title, seconds) {
  const score = h('span', { class: 'hud-num' }, '0'), timer = h('span', { class: 'hud-num' }, String(seconds)), combo = h('span', { class: 'hud-combo' });
  stage.append(h('div', { class: 'hud' }, h('div', {}, h('div', { class: 'muted tiny' }, 'Score'), score), h('h2', {}, title), h('div', { class: 'right' }, h('div', { class: 'muted tiny' }, 'Time'), timer)), combo);
  return { score, timer, combo };
}
function startScreen(stage, title, desc, ic, go) {
  stage.replaceChildren(h('div', { class: 'center stack arcade-start' }, h('div', { class: 'game-ico big' }, icon(ic)), h('h1', {}, title), h('p', { class: 'muted' }, desc),
    h('button', { class: 'btn primary big', onclick: go }, icon('player-play'), 'Start')));
}
function endScreen(stage, title, score, statKey, again) {
  const isBest = G.bestStat(statKey, score);
  G.noteArcade();
  store.update(s => { s.xp += Math.min(30, Math.round(score / 2)); });
  if (isBest && score > 0) { sfx.level(); confetti(140); } else sfx.done();
  stage.replaceChildren(h('div', { class: 'center stack arcade-start' }, h('div', { class: 'game-ico big' }, icon(isBest && score > 0 ? 'trophy' : 'flag')),
    h('h1', {}, `${score} points`), h('p', { class: 'muted' }, isBest && score > 0 ? 'New personal best!' : `Best: ${store.get().stats?.[statKey] || 0}`),
    h('div', { class: 'row center' }, h('button', { class: 'btn primary', onclick: again }, icon('refresh'), 'Play again'), h('a', { class: 'btn', href: '#/play' }, 'Back to Play'))));
}
function countdown(sec, tick, end) {
  let left = sec; const iv = setInterval(() => { left--; tick(left); if (left <= 0) { clearInterval(iv); end(); } }, 1000);
  return () => clearInterval(iv);
}

async function blitz(stage) {
  const all = await C.sparks();
  let stop = () => { };
  const go = () => {
    stage.replaceChildren(); const H = hud(stage, 'Spark blitz', 60); const box = h('div', { class: 'stack' }); stage.append(box);
    let score = 0, streak = 0; const deck = shuffle(all);
    const next = () => {
      const q = deck.pop(); if (!q) return finish();
      box.replaceChildren(h('p', { class: 'blitz-fact small muted', html: md(q.fact) }), h('p', { class: 'q' }, q.q),
        h('div', { class: 'stack opts' }, q.options.map((o, i) => h('button', { class: 'btn opt', onclick: e => {
          const ok = i === q.answer; e.currentTarget.classList.add(ok ? 'right' : 'wrong');
          if (ok) { streak++; score += Math.min(3, 1 + Math.floor(streak / 3)); sfx.right(); buzz(6); } else { streak = 0; sfx.wrong(); }
          H.score.textContent = score; H.combo.textContent = streak >= 3 ? `${streak} in a row · ×${Math.min(3, 1 + Math.floor(streak / 3))}` : '';
          setTimeout(next, ok ? 250 : 650);
        } }, o))));
    };
    const finish = () => { stop(); endScreen(stage, 'Spark blitz', score, 'blitzBest', go); };
    stop = countdown(60, l => { H.timer.textContent = l; }, finish);
    next();
  };
  startScreen(stage, 'Spark blitz', '60 seconds of quick-fire questions. Three right in a row doubles your points; six triples them.', 'bolt', go);
  return () => stop();
}

// Head to head: two players share one device. Each round both get a question from the same field, one after the
// other, with a hand-over screen in between so nobody sees the other's question. A right answer scores 10 points
// plus up to 10 more for speed.
async function duel(stage) {
  const all = (await C.sparks()).filter(q => q.q && q.options?.length >= 3);
  const saved = store.get().duelNames || ['Player 1', 'Player 2'];
  const names = [...saved];
  let rounds = 5, field = 'mix';
  const setup = () => {
    const nameIn = i => { const inp = h('input', { value: names[i], maxlength: 18, 'aria-label': `Player ${i + 1} name`, oninput: () => { names[i] = inp.value.trim() || `Player ${i + 1}`; } }); return inp; };
    const fields = ['mix', ...new Set(all.map(q => q.field))].filter(f => f === 'mix' || all.filter(q => q.field === f).length >= 12);
    const fieldSel = h('select', { 'aria-label': 'Topic', onchange: () => { field = fieldSel.value; } }, fields.map(f => h('option', { value: f, selected: f === field }, f === 'mix' ? 'Everything, mixed' : FIELDS[f]?.name || f)));
    const roundSel = h('select', { 'aria-label': 'Rounds', onchange: () => { rounds = +roundSel.value; } }, [3, 5, 7, 10].map(n => h('option', { value: n, selected: n === rounds }, `${n} rounds`)));
    stage.replaceChildren(h('div', { class: 'stack duel-setup' },
      h('div', { class: 'center' }, h('div', { class: 'game-ico big' }, icon('swords')), h('h1', {}, 'Head to head'), h('p', { class: 'muted' }, 'Two players, one device. Pass it back and forth; nobody sees the other’s question. Right answers score 10, plus up to 10 for speed.')),
      h('div', { class: 'duel-names' }, h('label', { class: 'stack' }, h('span', { class: 'muted small' }, 'Player 1'), nameIn(0)), h('span', { class: 'duel-vs' }, 'vs'), h('label', { class: 'stack' }, h('span', { class: 'muted small' }, 'Player 2'), nameIn(1))),
      h('div', { class: 'row' }, fieldSel, roundSel),
      h('button', { class: 'btn primary big', onclick: start }, icon('player-play'), 'Start the duel')));
  };
  let deck = [], score = [0, 0], right = [0, 0], round = 0, turn = 0, timerStop = () => { };
  function start() {
    store.update(s => { s.duelNames = [...names]; });
    const pool = field === 'mix' ? all : all.filter(q => q.field === field);
    deck = shuffle(pool); score = [0, 0]; right = [0, 0]; round = 0; turn = 0;
    handover();
  }
  const scoreBar = () => h('div', { class: 'duel-score' }, [0, 1].map(i => h('div', { class: 'duel-p' + (i === turn ? ' on' : '') }, h('span', { class: 'muted small' }, names[i]), h('b', {}, String(score[i])))), h('span', { class: 'muted small duel-round' }, `Round ${Math.min(round + 1, rounds)} of ${rounds}`));
  function handover() {
    stage.replaceChildren(h('div', { class: 'center stack duel-hand' }, scoreBar(), h('div', { class: 'game-ico big' }, icon('hand-finger')), h('h2', {}, `Pass to ${names[turn]}`), h('p', { class: 'muted' }, `${names[turn]}, tap when you’re ready. The clock starts straight away.`),
      h('button', { class: 'btn primary big', onclick: ask }, 'I’m ready')));
  }
  function ask() {
    const q = deck.pop(); if (!q) return finish();
    const t0 = performance.now(), LIMIT = 15;
    const timer = h('span', { class: 'hud-num' }, String(LIMIT));
    let answered = false;
    const opts = h('div', { class: 'stack opts' }, q.options.map((o, i) => h('button', { class: 'btn opt', onclick: e => pick(i, e.currentTarget) }, o)));
    stage.replaceChildren(h('div', { class: 'stack' }, scoreBar(), h('div', { class: 'row between' }, h('b', {}, names[turn]), h('span', {}, icon('clock'), ' ', timer)), h('p', { class: 'q' }, q.q), opts));
    timerStop = countdown(LIMIT, l => { timer.textContent = l; }, () => pick(-1, null));
    function pick(i, btn) {
      if (answered) return; answered = true; timerStop();
      const ok = i === q.answer, secs = (performance.now() - t0) / 1000;
      const pts = ok ? 10 + Math.max(0, Math.round(10 * (1 - secs / LIMIT))) : 0;
      score[turn] += pts; if (ok) right[turn]++;
      opts.querySelectorAll('button').forEach((b, k) => { b.disabled = true; if (k === q.answer) b.classList.add('right'); });
      if (btn && !ok) btn.classList.add('wrong');
      ok ? sfx.right() : sfx.wrong();
      opts.after(h('div', { class: 'card duel-why' }, h('p', {}, h('b', {}, ok ? `Right! +${pts}` : i < 0 ? 'Out of time.' : 'Not quite.'), ' ', q.why || ''), h('p', { class: 'muted small', html: md(q.fact || '') }),
        h('button', { class: 'btn primary', onclick: next }, turn === 1 && round + 1 >= rounds ? 'See who won' : 'Next')));
    }
  }
  function next() {
    if (turn === 1) round++;
    turn = 1 - turn;
    if (round >= rounds) return finish();
    handover();
  }
  function finish() {
    timerStop();
    const w = score[0] === score[1] ? -1 : score[0] > score[1] ? 0 : 1;
    store.update(s => { s.stats ||= {}; s.stats.duels = (s.stats.duels || 0) + 1; s.xp += 10; });
    G.noteArcade?.();
    sfx.level(); confetti(140);
    const text = `Perspicacity head to head: ${names[0]} ${score[0]} – ${score[1]} ${names[1]}${w < 0 ? ' (a draw!)' : `, ${names[w]} wins`}.`;
    stage.replaceChildren(h('div', { class: 'center stack arcade-start' }, h('div', { class: 'game-ico big' }, icon(w < 0 ? 'scale' : 'trophy')),
      h('h1', {}, w < 0 ? 'A draw!' : `${names[w]} wins!`),
      h('div', { class: 'duel-final' }, [0, 1].map(i => h('div', { class: 'duel-p' + (i === w ? ' on' : '') }, h('span', {}, names[i]), h('b', {}, String(score[i])), h('span', { class: 'muted small' }, `${right[i]} of ${rounds} right`)))),
      h('div', { class: 'row center' }, h('button', { class: 'btn primary', onclick: start }, icon('refresh'), 'Rematch'),
        h('button', { class: 'btn', onclick: async () => { try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast('Result copied'); } } catch { } } }, icon('share'), 'Share'),
        h('button', { class: 'btn ghost', onclick: setup }, 'Change players'))));
  }
  setup();
  return () => timerStop();
}

async function truefalse(stage) {
  const pool = [];
  const { everyDay } = await import('../oldtracks.js');
  for (const d of await everyDay()) if (store.isDone(d.key)) (d.recall || []).forEach(r => pool.push(r));
  for (const p of await C.papers()) if (store.isDone('paper:' + p.id)) p.recall.forEach(r => pool.push(r));
  for (const x of await C.investigations()) if (store.isDone('inv:' + x.id)) x.recall.forEach(r => pool.push(r));
  const source = pool.length >= 10 ? pool : (await C.papers()).flatMap(p => p.recall);
  let stop = () => { };
  const go = () => {
    stage.replaceChildren(); const H = hud(stage, 'True or false', 45); const box = h('div', { class: 'stack' }); stage.append(box);
    let score = 0, streak = 0; const deck = shuffle(source);
    const next = () => {
      const q = deck.pop(); if (!q) return finish();
      const showRight = Math.random() < .5; const shown = showRight ? q.answer : shuffle(q.options.map((_, i) => i).filter(i => i !== q.answer))[0];
      const answer = yes => {
        const ok = yes === showRight;
        if (ok) { streak++; score += streak >= 5 ? 2 : 1; sfx.right(); buzz(6); } else { streak = 0; sfx.wrong(); buzz([15, 25, 15]); }
        H.score.textContent = score; H.combo.textContent = streak >= 5 ? `${streak} streak · double points` : '';
        box.classList.add(ok ? 'flash-good' : 'flash-bad'); setTimeout(() => { box.classList.remove('flash-good', 'flash-bad'); next(); }, 300);
      };
      box.replaceChildren(h('p', { class: 'q' }, q.q), h('div', { class: 'tf-claim card' }, md(q.options[shown]).replace(/<[^>]+>/g, '')),
        h('div', { class: 'row center' }, h('button', { class: 'btn big tf-no', onclick: () => answer(false) }, icon('x'), 'False'), h('button', { class: 'btn big primary tf-yes', onclick: () => answer(true) }, icon('check'), 'True')));
    };
    const finish = () => { stop(); endScreen(stage, 'True or false', score, 'tfBest', go); };
    stop = countdown(45, l => { H.timer.textContent = l; }, finish);
    next();
  };
  startScreen(stage, 'True or false', 'Is this the right answer to the question? Decide fast. Questions come from what you’ve finished (or the papers, if you’re new).', 'checks', go);
  return () => stop();
}

async function year(stage) {
  const ev = await C.timeline();
  const go = () => {
    if (ev.length < 5) { stage.replaceChildren(h('p', { class: 'muted' }, 'The timeline is still being written. Come back soon.')); return; }
    const rounds = shuffle(ev).slice(0, 5); let r = 0, score = 0;
    const play = () => {
      const e = rounds[r];
      const out = h('output', { class: 'year-out' }, '1990');
      const slider = h('input', { type: 'range', class: 'slider', min: 1930, max: 2026, value: 1990, 'aria-label': 'Year', oninput: () => { out.textContent = slider.value; } });
      stage.replaceChildren(h('div', { class: 'hud' }, h('div', {}, h('div', { class: 'muted tiny' }, 'Score'), h('span', { class: 'hud-num' }, String(score))), h('h2', {}, 'Guess the year'), h('div', { class: 'right' }, h('div', { class: 'muted tiny' }, 'Round'), h('span', { class: 'hud-num' }, `${r + 1}/5`))),
        h('div', { class: 'stack center' }, fieldChip(e.field), h('h2', {}, e.title), out, slider,
          h('button', { class: 'btn primary big', onclick: () => {
            const diff = Math.abs(+slider.value - e.year), pts = Math.max(0, 100 - diff * 10); score += pts;
            pts >= 70 ? sfx.right() : pts > 0 ? sfx.tap() : sfx.wrong();
            stage.querySelector('.stack.center').append(h('div', { class: 'card' }, h('p', {}, h('strong', {}, `${e.year}`), diff ? ` · you were ${diff} year${diff > 1 ? 's' : ''} off` : ' · exactly right!', ` · +${pts}`), h('p', { class: 'muted small', html: md(e.text) }),
              h('button', { class: 'btn', onclick: () => { r++; r < 5 ? play() : endScreen(stage, 'Guess the year', score, 'yearBest', go); } }, r < 4 ? 'Next' : 'See score')));
          } }, icon('target'), 'Lock it in')));
    };
    play();
  };
  startScreen(stage, 'Guess the year', 'Five moments from the history of computing. Up to 100 points each, minus 10 for every year you’re off.', 'clock-bolt', go);
}

async function rootcause(stage) {
  const solved = (await C.investigations()).filter(x => store.isDone('inv:' + x.id));
  let stop = () => { };
  const go = () => {
    if (solved.length < 3) { stage.replaceChildren(h('div', { class: 'center stack' }, h('p', {}, 'Solve at least 3 cases to unlock this game (it only uses cases you’ve already seen, so nothing gets spoiled).'), h('a', { class: 'btn primary', href: '#/cases' }, 'Open cases'))); return; }
    stage.replaceChildren(); const H = hud(stage, 'Root-cause rapid', 40); const box = h('div', { class: 'stack' }); stage.append(box);
    let score = 0; const deck = shuffle([...solved, ...solved]);
    const next = () => {
      const x = deck.pop(); if (!x) return finish();
      box.replaceChildren(h('h3', {}, x.title), h('p', { class: 'muted small' }, x.question),
        h('div', { class: 'stack opts' }, shuffle(x.options).map(o => h('button', { class: 'btn opt', onclick: e => {
          e.currentTarget.classList.add(o.correct ? 'right' : 'wrong'); if (o.correct) { score += 2; sfx.right(); } else { sfx.wrong(); }
          H.score.textContent = score; setTimeout(next, o.correct ? 250 : 700);
        } }, h('span', { html: md(o.text) })))));
    };
    const finish = () => { stop(); endScreen(stage, 'Root-cause rapid', score, 'rcBest', go); };
    stop = countdown(40, l => { H.timer.textContent = l; }, finish);
    next();
  };
  startScreen(stage, 'Root-cause rapid', '40 seconds. Cases you’ve solved, shuffled with their options. Name the root cause.', 'fingerprint', go);
  return () => stop();
}

// ---------- Learn hub ----------
export async function learnView(root) {
  const [papers, cases, tracks, toys] = await Promise.all([C.papers(), C.investigations(), C.tracks(), C.playground()]);
  const pd = papers.filter(p => store.isDone('paper:' + p.id)).length, cd = cases.filter(x => store.isDone('inv:' + x.id)).length;
  root.append(h('h1', {}, 'Learn'), h('p', { class: 'muted' }, 'Everything in one place. Pick a door.'));
  // Each door has its own colour, a large faded icon as art, and a progress ring where there is something to finish.
  const doors = [
    ['#/papers', 'file-text', 'Landmark papers', `${pd} of ${papers.length} read`, 'The ideas that built computing, each with a story and often a demo.', '#6366f1', pd / (papers.length || 1)],
    ['#/cases', 'search', 'Investigations', `${cd} of ${cases.length} solved`, 'Real disasters as detective cases. Find the root cause.', '#e11d48', cd / (cases.length || 1)],
    ['#/tracks', 'route', 'Tracks', `${tracks.length} fields`, 'Day-by-day video journeys through each field.', '#0d9488'],
    ['#/watch', 'player-play', 'Watch', 'Picked for you', 'Great videos beyond the tracks, from your channels and new finds.', '#dc2626'],
    ['#/play', 'hand-click', 'Playground', `${toys.length} toys`, 'Interactive toys and arcade games.', '#d97706'],
    ['#/library', 'books', 'Library', 'Books, podcasts, blogs', 'Hand-picked, story-driven and worth your time.', '#7c3aed'],
    ['#/timeline', 'timeline', 'Timeline', 'From 1936 to now', 'The history of computing, plus an ordering game.', '#0284c7'],
  ];
  const ring = f => { const r = 17, L = 2 * Math.PI * r; const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 40 40'); svg.setAttribute('class', 'door-ring'); svg.innerHTML = `<circle cx="20" cy="20" r="${r}" class="door-ring-bg"/><circle cx="20" cy="20" r="${r}" class="door-ring-fg" stroke-dasharray="${L}" stroke-dashoffset="${L * (1 - Math.min(1, f))}"/>`; return svg; };
  root.append(h('div', { class: 'grid2 doors' }, doors.map(([href, ic, t, meta, d, hue, f]) => h('a', { class: 'card tile door', href, style: { '--door': hue } },
    h('span', { class: 'door-art', 'aria-hidden': 'true' }, icon(ic)),
    h('div', { class: 'door-head' }, h('div', { class: 'door-ico' }, icon(ic), f != null ? ring(f) : null)), h('h3', {}, t), h('p', { class: 'small door-meta' }, meta), h('p', { class: 'muted small' }, d)))));
}
