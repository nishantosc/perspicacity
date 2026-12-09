// Incident commander: each real-disaster case becomes a short playable level.
// The incident unfolds in timestamped steps (dashboards, logs, chat). At each step you make one call.
// Calls move three meters (time to recovery, impact, trust). At the end you see what really happened,
// the real timeline, your calls next to the real responders' calls, and a score for how close you came.
// Scenarios live in data/incidents.json, keyed by case id. Facts come from data/investigations/*.json.
import { h, icon, md, paras, todayKey, fieldChip, FIELDS, shuffle } from '../util.js';
import { store } from '../store.js';
import * as C from '../content.js';
import { sfx, buzz, confetti, xpPop } from '../fx.js';
import { explain, wordsBox, plainBox, howToPlay } from '../terms.js';
import { showTip } from '../tips.js';

let dataP = null;
const loadIncidents = () => (dataP ||= fetch('data/incidents.json').then(r => r.ok ? r.json() : null).then(d => d?.incidents || {}).catch(() => { dataP = null; return {}; }));
let TOTAL = 57; // refreshed once the scenarios load

const I = () => store.get().incident || {};
const bests = () => I().best || {};
const reduced = () => store.get().settings?.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const SHIFT = 8; // levels per shift in the picker
const XP_FIRST = 15, XP_REPLAY = 5;

const METERS = [
  { k: 'ttr', name: 'Time to recovery', short: 'Recovery', icon: 'clock-hour-4', good: 'low' },
  { k: 'impact', name: 'Impact', icon: 'users', good: 'low' },
  { k: 'trust', name: 'Trust', icon: 'heart-handshake', good: 'high' },
];
const TAG_ICON = { investigate: 'search', rollback: 'arrow-back-up', scale: 'arrows-maximize', page: 'phone-call', comms: 'speakerphone', freeze: 'snowflake', failover: 'switch-horizontal', mitigate: 'shield-half', shutdown: 'power', wait: 'hourglass', escalate: 'arrow-big-up-lines', patch: 'tool', isolate: 'plug-connected-x', restore: 'restore', test: 'flask', ignore: 'eye-off', legal: 'scale', other: 'point' };
const FEED_ICON = { metric: 'chart-line', log: 'terminal-2', chat: 'message-circle', alert: 'alert-triangle', news: 'news', note: 'notes' };

export function rating(score) {
  if (score >= 90) return { label: 'Calm hands', icon: 'trophy' };
  if (score >= 75) return { label: 'Solid commander', icon: 'medal' };
  if (score >= 55) return { label: 'Shaky, but you got there', icon: 'flag' };
  return { label: 'Rough shift', icon: 'mood-sad' };
}

// For a Play tile.
export function incidentStatus() {
  const b = bests(), n = Object.keys(b).length, today = I().played?.[todayKey()] || 0;
  const avg = n ? Math.round(Object.values(b).reduce((a, x) => a + x, 0) / n) : 0;
  return { done: today > 0, played: n, total: TOTAL, today, avg,
    label: today ? `Played ${today} today · ${n} of ${TOTAL} levels` : n ? `${n} of ${TOTAL} levels · average best ${avg}` : `${TOTAL} real disasters to command` };
}

// A compact link for a case page: "Play as incident commander", with your best score if any.
export function incidentLink(caseId) {
  const b = bests()[caseId];
  return h('a', { class: 'btn ic-link', href: `#/incident/${caseId}` }, icon('urgent'), 'Play as incident commander',
    b != null ? h('span', { class: 'chip' }, `Best ${b}`) : null);
}

export async function incidentView(root, caseId) {
  const [inc, cases] = await Promise.all([loadIncidents(), C.investigations().catch(() => [])]);
  const list = cases.filter(x => inc[x.id]);
  if (list.length) TOTAL = list.length;
  const wrap = h('div', { class: 'ic' });
  root.append(wrap);
  if (!list.length) { wrap.append(h('div', { class: 'card' }, h('p', {}, 'The incident levels could not load. Check your connection and try again.'))); return; }
  if (!caseId) { picker(wrap, list); return; }
  const x = list.find(c => c.id === caseId);
  if (!x) { wrap.append(h('a', { class: 'back', href: '#/incident' }, icon('arrow-left'), 'Incident commander'), h('div', { class: 'card' }, h('p', {}, 'That level was not found. '), h('a', { class: 'btn', href: '#/incident' }, 'All levels'))); return; }
  return level(wrap, x, inc[x.id], list);
}

// ---------- Picker ----------
function picker(wrap, list) {
  const b = bests(), played = list.filter(x => b[x.id] != null).length;
  const next = list.find(x => b[x.id] == null);
  wrap.append(h('a', { class: 'back', href: '#/play' }, icon('arrow-left'), 'Play'),
    h('h1', {}, 'Incident commander'),
    h('p', { class: 'muted' }, `Real disasters, replayed as live incidents. Read the feed, make the call, then see how the real responders did. About five minutes each. ${played} of ${list.length} played.`), howToPlay('incident'));
  if (next) {
    wrap.append(h('a', { class: 'card ic-next', href: `#/incident/${next.id}`, style: { '--hue': FIELDS[next.field]?.hue || 'var(--accent)' } },
      h('div', { class: 'ic-next-ico', 'aria-hidden': 'true' }, icon('urgent')),
      h('div', { class: 'ic-next-body' }, h('span', { class: 'muted small' }, played ? 'Next on call' : 'Your first shift'), h('strong', {}, next.title), h('span', { class: 'muted small' }, next.date)),
      h('span', { class: 'btn primary', 'aria-hidden': 'true' }, icon('player-play'), 'Start')));
  }
  // Shifts: groups of levels. A shift unseals once you have played 3 in the one before, but every level stays open.
  for (let i = 0; i < list.length; i += SHIFT) {
    const group = list.slice(i, i + SHIFT), si = i / SHIFT;
    const prev = si ? list.slice(i - SHIFT, i) : [];
    const prevPlayed = prev.filter(x => b[x.id] != null).length;
    const sealed = si > 0 && prevPlayed < 3 && !group.some(x => b[x.id] != null);
    const sec = h('section', { class: 'ic-shift' + (sealed ? ' sealed' : '') },
      h('div', { class: 'row between ic-shift-head' },
        h('h2', {}, icon(sealed ? 'lock' : 'lock-open'), ` Shift ${si + 1}`),
        h('span', { class: 'muted small' }, sealed ? `Sealed. Play ${3 - prevPlayed} more in shift ${si} to unseal, or open any level now.` : `${group.filter(x => b[x.id] != null).length} of ${group.length} played`)));
    const grid = h('div', { class: 'grid2 ic-grid' });
    group.forEach(x => {
      const best = b[x.id];
      grid.append(h('a', { class: 'card tile ic-tile' + (best != null ? ' done' : ''), href: `#/incident/${x.id}`, style: { '--hue': FIELDS[x.field]?.hue || 'var(--accent)' } },
        h('div', { class: 'row' }, h('span', { class: 'chip' }, `Case ${x.n}`), fieldChip(x.field)),
        h('h3', {}, x.title),
        h('div', { class: 'row between ic-tile-foot' }, h('span', { class: 'muted small' }, x.date),
          best != null ? h('span', { class: 'ic-best' }, icon(rating(best).icon), ` ${best}`) : h('span', { class: 'muted small' }, sealed ? 'Sealed' : 'Not played'))));
    });
    sec.append(grid);
    wrap.append(sec);
  }
}

// ---------- Level ----------
function level(wrap, x, sc, list) {
  let timers = [], keyH = null, alive = true;
  const later = (fn, ms) => { const t = setTimeout(() => { if (alive && wrap.isConnected) fn(); }, ms); timers.push(t); };
  const cleanup = () => { alive = false; timers.forEach(clearTimeout); timers = []; if (keyH) removeEventListener('keydown', keyH); keyH = null; };
  const onKey = fn => { if (keyH) removeEventListener('keydown', keyH); keyH = e => { if (!wrap.isConnected) { cleanup(); return; } if (e.target.closest?.('input,textarea,select,[contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return; fn(e); }; addEventListener('keydown', keyH); };

  wrap.style.setProperty('--hue', FIELDS[x.field]?.hue || 'var(--accent)');
  wrap.append(h('a', { class: 'back', href: '#/incident' }, icon('arrow-left'), 'Incident commander'),
    h('div', { class: 'row' }, h('span', { class: 'chip' }, icon('urgent'), `Case ${x.n}`), fieldChip(x.field), h('span', { class: 'muted small' }, x.date)),
    h('h1', {}, x.title));
  const stage = h('div', { class: 'card ic-stage', 'data-nolisten': '' });
  wrap.append(stage);

  let st, picks;
  const T = x.terms || [];
  const intro = () => {
    const best = bests()[x.id];
    stage.replaceChildren(h('div', { class: 'stack ic-intro' },
      h('p', { class: 'ic-role' }, icon('id-badge-2'), ' ', h('span', { html: md(sc.role) })),
      h('p', { class: 'lead', html: md(sc.brief) }),
      plainBox(sc.brief_plain),
      h('ul', { class: 'ic-howto muted small' },
        h('li', {}, `${sc.steps.length} decisions. Read the feed, then pick one call. Keys 1 to ${Math.max(...sc.steps.map(s => s.options.length))} work too.`),
        h('li', {}, 'Each call moves time to recovery, impact and trust.'),
        h('li', {}, 'Stuck on a word? Tap anything with a dotted underline. Each decision also has a hint (key H) that explains what the feed means.'),
        h('li', {}, 'At the end: the real timeline, the real responders’ calls, and your score.')),
      wordsBox(T),
      best != null ? h('p', { class: 'muted small' }, icon(rating(best).icon), ` Your best: ${best}`) : null,
      h('div', { class: 'row' }, h('button', { class: 'btn primary big', onclick: start }, icon('player-play'), 'Take command'))));
    onKey(e => { if (e.key === 'Enter') { e.preventDefault(); start(); } });
    explain(stage.querySelector('.ic-intro'), T);
    stage.querySelector('.btn.primary')?.focus({ preventScroll: true });
  };
  const start = () => {
    sfx.tap();
    st = { ttr: sc.start?.ttr ?? 50, impact: sc.start?.impact ?? 30, trust: sc.start?.trust ?? 70 };
    picks = [];
    step(0);
  };

  // HUD with the three meters.
  const meterEls = {};
  const hud = () => h('div', { class: 'ic-meters', role: 'group', 'aria-label': 'Incident state' },
    METERS.map(m => {
      const bar = h('i', { class: 'ic-bar-fill' }), val = h('span', { class: 'ic-val' }), delta = h('span', { class: 'ic-delta', 'aria-hidden': 'true' });
      const el = h('div', { class: `ic-meter ic-m-${m.k}` }, h('div', { class: 'ic-meter-top' }, h('span', { class: 'ic-mname' }, icon(m.icon), ' ', h('span', { class: 'ic-long' }, m.name), m.short ? h('span', { class: 'ic-short', 'aria-hidden': 'true' }, m.short) : null), h('span', {}, delta, val)), h('div', { class: 'ic-bar' }, bar));
      meterEls[m.k] = { el, bar, val, delta };
      return el;
    }));
  const paint = (fx = {}) => {
    for (const m of METERS) {
      const e = meterEls[m.k]; if (!e) continue;
      const v = Math.round(st[m.k]);
      e.bar.style.width = v + '%';
      e.val.textContent = v;
      const healthy = m.good === 'low' ? v <= 40 : v >= 60, poor = m.good === 'low' ? v >= 70 : v <= 35;
      e.el.classList.toggle('poor', poor); e.el.classList.toggle('healthy', healthy);
      const d = fx[m.k] || 0;
      if (d) {
        const better = m.good === 'low' ? d < 0 : d > 0;
        e.delta.textContent = (d > 0 ? '+' : '') + d;
        e.delta.className = 'ic-delta show ' + (better ? 'up' : 'down');
      } else { e.delta.textContent = ''; e.delta.className = 'ic-delta'; }
      e.el.setAttribute('aria-label', `${m.name} ${v} of 100`);
    }
  };

  const feedItem = it => {
    const k = it.k;
    const head = k === 'metric' ? it.label : k === 'chat' || k === 'news' ? it.who : k === 'alert' ? 'Alert' : k === 'log' ? 'Log' : 'Note';
    const body = k === 'metric' ? h('span', { class: 'ic-metric-v' + (it.bad ? ' bad' : it.good ? ' good' : '') }, it.value) : h('span', { html: md(it.text || '') });
    return h('li', { class: `ic-feed-item k-${k}` }, h('span', { class: 'ic-feed-ico', 'aria-hidden': 'true' }, icon(FEED_ICON[k] || 'point')),
      h('div', { class: 'ic-feed-body' }, h('span', { class: 'ic-feed-head' }, head), body));
  };

  const step = i => {
    const s = sc.steps[i];
    const opts = shuffle(s.options.map((o, j) => ({ ...o, j })));
    const feed = h('ol', { class: 'ic-feed', 'aria-live': 'polite' });
    const choices = h('div', { class: 'ic-opts stack', role: 'group', 'aria-label': s.prompt });
    const result = h('div', { class: 'ic-result', 'aria-live': 'polite' });
    const hintText = sc.hints?.[i] || s.hint;
    const hintBody = hintText ? h('div', { class: 'ic-hint-body', hidden: true }, h('p', { html: md(hintText) })) : null;
    const hintBtn = hintText ? h('button', { class: 'btn ghost small ic-hint-btn', 'aria-expanded': 'false' }, icon('help-circle'), 'What’s going on here?', h('kbd', { 'aria-hidden': 'true' }, 'H')) : null;
    const toggleHint = () => { if (!hintBody) return; hintBody.hidden = !hintBody.hidden; hintBtn.setAttribute('aria-expanded', String(!hintBody.hidden)); if (!hintBody.hidden && !hintBody._x) { hintBody._x = 1; explain(hintBody, T); } };
    if (hintBtn) hintBtn.onclick = toggleHint;
    stage.replaceChildren(
      h('div', { class: 'ic-top' },
        h('div', { class: 'ic-clock' }, h('span', { class: 'ic-live', 'aria-hidden': 'true' }), h('span', { class: 'mono' }, s.t)),
        h('span', { class: 'muted small' }, `Decision ${i + 1} of ${sc.steps.length}`)),
      hud(),
      feed,
      h('h2', { class: 'ic-prompt' }, s.prompt),
      hintBtn ? h('div', { class: 'ic-hint' }, hintBtn, hintBody) : null,
      choices, result);
    paint();
    if (hintBtn) setTimeout(() => showTip('incident-hint', hintBtn, { title: 'Stuck?', text: 'Tap **What’s going on here?** (or press H) for a plain explanation of what the feed is telling you and what a good commander weighs right now. It never gives away the answer.' }), 700);
    const btns = opts.map((o, n) => h('button', { class: 'btn opt ic-opt', 'data-n': n + 1, onclick: () => choose(o) },
      h('kbd', { 'aria-hidden': 'true' }, n + 1), icon(TAG_ICON[o.tag] || 'point'), h('span', { html: md(o.text) })));
    choices.append(...btns);
    // Feed items arrive one by one, like a real incident channel.
    const quick = reduced();
    s.feed.forEach((it, n) => { const el = feedItem(it); if (!quick) el.classList.add('enter'); feed.append(el); if (!quick) later(() => el.classList.add('in'), 120 + n * 260); });
    explain(feed, T); explain(stage.querySelector('.ic-prompt'), T);
    let chosen = false;
    const choose = o => {
      if (chosen) return; chosen = true;
      sfx.tap(); buzz(10);
      for (const m of METERS) st[m.k] = clamp(st[m.k] + (o.fx?.[m.k] || 0), 0, 100);
      picks.push({ i, j: o.j });
      btns.forEach((b, n) => { b.disabled = true; if (opts[n] === o) b.classList.add('picked'); });
      paint(o.fx || {});
      later(() => (o.grade >= 2 ? sfx.right : sfx.wrong)(), 160);
      const last = i === sc.steps.length - 1;
      const go = () => last ? finish() : step(i + 1);
      const nextBtn = h('button', { class: 'btn primary', onclick: go }, last ? icon('flag') : icon('arrow-right'), last ? 'See what really happened' : 'Next');
      result.replaceChildren(h('div', { class: 'ic-outcome g' + o.grade },
        h('p', { class: 'ic-res' }, icon(o.grade >= 3 ? 'circle-check' : o.grade === 2 ? 'circle-half-2' : 'alert-circle'), ' ', h('span', { html: md(o.result) })),
        h('p', { class: 'ic-why muted' }, h('strong', {}, 'Why: '), h('span', { html: md(o.why) }))),
        h('div', { class: 'row' }, nextBtn));
      explain(result, T);
      nextBtn.focus({ preventScroll: true });
      if (!quick) result.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
      onKey(e => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') { if (document.activeElement !== nextBtn) { e.preventDefault(); go(); } } });
    };
    onKey(e => { if ((e.key === 'h' || e.key === 'H') && hintBtn) { e.preventDefault(); toggleHint(); return; } const n = +e.key; if (n >= 1 && n <= opts.length) { e.preventDefault(); choose(opts[n - 1]); } });
    if (i > 0) stage.scrollIntoView?.({ block: 'start', behavior: quick ? 'auto' : 'smooth' });
  };

  const finish = () => {
    onKey(() => {});
    const n = sc.steps.length;
    const gradeSum = picks.reduce((a, p) => a + (sc.steps[p.i].options[p.j].grade || 0), 0);
    const gradePct = gradeSum / (3 * n) * 100;
    const meterPct = ((100 - st.ttr) + (100 - st.impact) + st.trust) / 3;
    const score = Math.round(clamp(0.7 * gradePct + 0.3 * meterPct, 0, 100));
    const realSteps = sc.steps.map(s => s.options.findIndex(o => o.real));
    const matchable = realSteps.filter(r => r >= 0).length;
    const matched = picks.filter(p => realSteps[p.i] === p.j).length;
    const prevBest = bests()[x.id];
    const first = prevBest == null, isBest = first || score > prevBest;
    const xp = first ? XP_FIRST : XP_REPLAY;
    store.update(s => {
      const o = (s.incident ||= {}); o.best ||= {}; o.played ||= {};
      if (isBest) o.best[x.id] = score;
      const d = todayKey(); o.played[d] = (o.played[d] || 0) + 1;
      s.xp += xp;
    });
    xpPop(xp);
    if (score >= 80) { sfx.level(); confetti(120); } else sfx.done();
    const r = rating(score);
    const idx = list.findIndex(c => c.id === x.id), nextCase = list[idx + 1] || list.find(c => bests()[c.id] == null && c.id !== x.id);

    const compare = h('ol', { class: 'ic-compare' }, sc.steps.map((s, si) => {
      const p = picks.find(q => q.i === si), mine = s.options[p.j], ri = realSteps[si], same = ri === p.j;
      return h('li', { class: 'ic-cmp' + (same ? ' same' : '') },
        h('div', { class: 'ic-cmp-t mono' }, s.t),
        h('div', { class: 'ic-cmp-row' }, h('span', { class: 'ic-cmp-k' }, 'You'), h('span', { class: 'ic-cmp-v g' + mine.grade }, h('span', { html: md(mine.text) }), ' ', gradeChip(mine.grade))),
        h('div', { class: 'ic-cmp-row' }, h('span', { class: 'ic-cmp-k' }, 'Real'), h('span', { class: 'ic-cmp-v' },
          ri >= 0 ? [h('span', { html: md(s.options[ri].text) }), ' ', gradeChip(s.options[ri].grade), same ? h('span', { class: 'chip ic-same' }, icon('check'), 'Same call') : null] : null,
          h('span', { class: 'muted small ic-real-note', html: md(s.real) }))));
    }));

    stage.replaceChildren(h('div', { class: 'stack ic-end' },
      h('div', { class: 'ic-score' },
        h('div', { class: 'ic-score-ring', style: { '--p': score }, role: 'img', 'aria-label': `Score ${score} out of 100` }, h('strong', {}, score), h('span', { class: 'small muted' }, 'of 100')),
        h('div', { class: 'stack ic-score-txt' },
          h('h2', {}, icon(r.icon), ' ', r.label),
          h('p', { class: 'muted' }, isBest && !first ? `New best, up from ${prevBest}.` : first ? 'First run on this level.' : `Your best is still ${prevBest}.`, ` +${xp} XP.`),
          h('p', { class: 'small' }, matchable ? `You made the same call as the real responders ${matched} of ${matchable} times.` : 'The case file does not record the real responders’ calls step by step.',
            ' Score is 70% decision quality in hindsight, 30% how the meters ended.'))),
      hud(),
      h('section', {}, h('h2', {}, icon('git-compare'), ' Your calls and the real ones'), compare),
      h('section', { class: 'ic-debrief' }, h('h2', {}, icon('message-2'), ' Debrief'), h('p', { html: md(sc.debrief) }),
        h('p', { class: 'muted small ic-recon' }, icon('info-circle'), ' ', h('strong', {}, 'Reconstruction note: '), h('span', { html: md(sc.reconstruction) }))),
      h('section', {}, h('h2', {}, icon('bulb'), ' What really happened'), ...paras(x.reveal),
        x.impact ? h('p', { class: 'ic-impact' }, icon('alert-triangle'), ' ', h('span', { html: md(x.impact) })) : null),
      h('section', {}, h('h2', {}, icon('clock'), ' The real timeline'),
        h('ol', { class: 'ic-timeline' }, x.timeline.map(e => h('li', {}, h('span', { class: 'mono ic-tl-t' }, e.t), h('span', { html: md(e.text) }))))),
      h('div', { class: 'row ic-end-actions' },
        h('button', { class: 'btn primary', onclick: () => { start(); stage.scrollIntoView?.({ block: 'start' }); } }, icon('refresh'), 'Play again'),
        nextCase ? h('a', { class: 'btn', href: `#/incident/${nextCase.id}` }, icon('arrow-right'), 'Next level') : null,
        h('a', { class: 'btn', href: `#/case/${x.id}` }, icon('search'), 'Read the full case'),
        h('a', { class: 'btn ghost', href: '#/incident' }, icon('list'), 'All levels'))));
    paint();
    explain(stage.querySelector('.ic-end'), T);
    stage.scrollIntoView?.({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' });
  };

  intro();
  return cleanup;
}

const GRADE = ['Harmful', 'Weak', 'Decent', 'Best'];
const gradeChip = g => h('span', { class: 'ic-grade g' + g }, GRADE[g] ?? '');
