// First run: a short welcome that explains what Perspicacity is, lets you pick your first track, and make it yours.
// Also the track picker used by Today (for anyone who skipped) and the "Change track" sheet.
import { h, icon, FIELDS } from './util.js';
import { store } from './store.js';
import * as C from './content.js';
import * as P from './plan.js';
import { sfx, period } from './fx.js';
import { LOOKS, getLook, setLook } from './looks.js';

const still = () => store.get().settings.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
const short = s => { const t = (s || '').replace(/\s+/g, ' ').trim(); const cut = t.split(/(?<=[.:])\s/)[0]; return cut.length > 120 ? cut.slice(0, 117).replace(/\s+\S*$/, '') + '…' : cut; };

// ---------- Track picker ----------
// A grid of every track: icon and colour of its field, how long it is, one line on what it covers.
// `selected` marks the current pick; `onPick(id)` runs on tap.
export async function trackPicker({ selected = null, onPick } = {}) {
  const ts = await C.tracks();
  const order = store.get().settings.order || [];
  const sorted = [...ts].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const grid = h('div', { class: 'tp-grid', role: 'radiogroup', 'aria-label': 'Tracks' });
  let cur = selected;
  const draw = () => grid.replaceChildren(...sorted.map(t => {
    const f = FIELDS[t.field] || {}, days = C.trackDays(t).length, on = t.id === cur;
    const done = C.trackDays(t).filter(d => store.isDone(d.key)).length;
    return h('button', { class: 'tp-card' + (on ? ' on' : ''), role: 'radio', 'aria-checked': String(on), style: { '--hue': f.hue || 'var(--accent)' },
      onclick: () => { cur = t.id; draw(); sfx.tap?.(); onPick?.(t.id, t); } },
      h('span', { class: 'tp-ico' }, icon(f.icon || 'route')),
      h('span', { class: 'tp-txt' }, h('b', {}, t.title), h('small', {}, short(t.blurb))),
      h('span', { class: 'tp-meta' }, `${Math.round(days / 7)} wk`, done ? h('em', {}, `${done}/${days}`) : null),
      h('span', { class: 'tp-check', 'aria-hidden': 'true' }, icon('check')));
  }));
  draw();
  return grid;
}

// A sheet with the picker, for "Change track". Calls onDone after a pick.
export async function openTrackSheet(onDone) {
  const close = () => { back.remove(); document.removeEventListener('keydown', esc); };
  const esc = e => { if (e.key === 'Escape') close(); };
  const sheet = h('div', { class: 'tp-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Choose a track' },
    h('div', { class: 'tp-sheet-top' }, h('h2', {}, icon('route'), ' Choose your track'), h('button', { class: 'btn ghost', 'aria-label': 'Close', onclick: close }, icon('x'))),
    h('p', { class: 'muted small' }, 'Today’s mission comes from this track. What you have finished in other tracks is kept.'));
  const back = h('div', { class: 'overlay tp-back', onclick: e => { if (e.target === back) close(); } }, sheet);
  sheet.append(await trackPicker({ selected: P.pickedTrack(), onPick: id => { P.chooseTrack(id); sfx.done?.(); setTimeout(() => { close(); onDone?.(id); }, 220); } }));
  document.body.append(back);
  document.addEventListener('keydown', esc);
}

// ---------- First-run welcome ----------
const HOW = [
  ['sun', 'Today', 'One short mission a day from your track: a video or two from the best explainers, then a quick check.'],
  ['bolt', 'Bits & Reels', 'Bite-size facts, flashcards, pictures and true stories. Scroll Bits, or swipe Reels like a feed.'],
  ['compass', 'Learn', 'Landmark papers told as stories, and real tech disasters to solve as a detective.'],
  ['device-gamepad-2', 'Play', 'Hands-on labs, a daily puzzle and quick brain games that train what you learned.'],
];
const TOOLS = [
  ['sparkles', 'A tutor on every page', 'Ask Gemini about anything you are reading or watching, even a video. Bring a free Gemini key; it stays on this device.'],
  ['volume', 'Read to you', 'Any card or page read aloud, in your device voice or a natural studio voice.'],
  ['repeat', 'Remembers for you', 'Finished cards come back just before you would forget them, so it sticks.'],
  ['layout-columns', 'Room to think on a laptop', 'Tabs for several pages, and readers, videos and chat side by side.'],
  ['flame', 'Gentle streaks', 'XP, levels and stars on your map. Miss a day and your plan simply waits.'],
  ['wifi-off', 'Works offline', 'Install it from your browser and use it like an app, even without a connection.'],
];
// Looks that suit this person right now: the time of day, the system's light or dark setting, and the first track's field.
const FIELD_LOOK = { security: 'terminal', systems: 'blueprint', hardware: 'blueprint', cloud: 'ocean', space: 'nebula', physics: 'nebula', ai: 'neon', robotics: 'neon', biotech: 'forest', health: 'forest', energy: 'ember', history: 'dune', philosophy: 'paper', ideas: 'paper', design: 'studio', math: 'mono', finance: 'obsidian', money: 'obsidian', econ: 'dune', mind: 'aurora', startups: 'ember' };
async function recommendLooks(trackId) {
  const dark = matchMedia('(prefers-color-scheme: dark)').matches, hr = new Date().getHours(), night = hr >= 19 || hr < 6;
  const out = [['sky', 'It changes with the time of day']];
  if (dark || night) out.push(['obsidian', night ? 'Easy on the eyes tonight' : 'Matches your dark system theme']);
  else out.push(['paper', 'Best for long reading in daylight']);
  try {
    const t = trackId ? await C.track(trackId) : null, f = t && FIELD_LOOK[t.field];
    if (f && !out.some(x => x[0] === f)) out.push([f, `Fits your ${(FIELDS[t.field]?.name || 'track').toLowerCase()} track`]);
  } catch { }
  if (out.length < 3) out.push(dark || night ? ['nebula', 'Calm and dark'] : ['studio', 'Bright and clean']);
  return out.slice(0, 3);
}

export function showWelcome() {
  return new Promise(resolve => {
    const s = store.get().settings;
    let step = 0, track = P.pickedTrack(), name = s.name || '';
    const steps = 5;
    const dots = h('div', { class: 'ob-dots', 'aria-hidden': 'true' });
    const body = h('div', { class: 'ob-body' });
    const backBtn = h('button', { class: 'btn ghost ob-back', onclick: () => go(step - 1) }, icon('arrow-left'), 'Back');
    const nextBtn = h('button', { class: 'btn primary big ob-next' });
    const skip = h('button', { class: 'btn ghost small ob-skip', onclick: () => finish(true) }, 'Skip for now');
    const card = h('div', { class: 'ob-card' }, h('div', { class: 'ob-top' }, dots, skip), body, h('div', { class: 'ob-foot' }, backBtn, nextBtn));
    const wrap = h('div', { class: 'ob splash', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Welcome to Perspicacity' },
      h('div', { class: 'splash-orbs', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), card);

    const finish = skipped => {
      const nm = (body.querySelector('.ob-name')?.value ?? name).trim();
      store.update(st => { st.settings.onboarded = true; if (nm) st.settings.name = nm; });
      if (track) P.chooseTrack(track);
      if (!skipped && store.get().settings.music !== false) import('./music.js').then(m => m.startMusic(() => period())).catch(() => { });
      sfx.done?.();
      wrap.classList.add('out');
      setTimeout(() => { wrap.remove(); resolve(); }, still() ? 0 : 600);
      document.getElementById('main')?.dispatchEvent(new CustomEvent('rerender')); // Today now shows the picked track
    };

    // What is inside, counted from the real content.
    const inside = () => {
      const row = h('div', { class: 'ob-stats', 'aria-label': 'What is inside' });
      Promise.all([C.tracks(), C.papers(), C.investigations(), C.sparks()].map(p => p.catch(() => []))).then(([t, p, x, sp]) => {
        const stat = (n, label, ic) => n ? h('div', { class: 'ob-stat' }, icon(ic), h('b', {}, String(n)), h('span', {}, label)) : null;
        row.replaceChildren(...[stat(t.length, 'tracks', 'route'), stat(p.length, 'landmark papers', 'file-text'), stat(x.length, 'investigations', 'fingerprint'), stat(sp.length, 'quick facts', 'bolt'), h('div', { class: 'ob-stat' }, icon('calendar-plus'), h('b', {}, 'Daily'), h('span', {}, 'new reads'))].filter(Boolean));
      });
      return row;
    };
    // One real spark to try: a fact, then a question about it.
    const tryOne = () => {
      const box = h('div', { class: 'ob-try' }, h('p', { class: 'muted small' }, 'Loading a sample…'));
      C.sparks().then(list => {
        const pool = list.filter(x => x.q && x.options?.length >= 3 && (x.fact || '').length < 190);
        const sp = pool[Math.floor(Math.random() * pool.length)]; if (!sp) { box.remove(); return; }
        const why = h('p', { class: 'ob-try-why small', hidden: true }, sp.why || '');
        const opts = h('div', { class: 'ob-try-opts' }, sp.options.map((o, i) => h('button', { class: 'btn small', onclick: () => {
          [...opts.children].forEach((b, j) => { b.disabled = true; b.classList.toggle('right', j === sp.answer); b.classList.toggle('wrong', j === i && i !== sp.answer); });
          i === sp.answer ? sfx.right?.() : sfx.wrong?.(); why.hidden = !sp.why;
        } }, o)));
        box.replaceChildren(h('p', { class: 'ob-try-k' }, icon('bolt'), 'Try one: a spark from Bits'), h('p', { class: 'ob-try-fact' }, sp.fact), h('p', { class: 'ob-try-q' }, sp.q), opts, why);
      }).catch(() => box.remove());
      return box;
    };

    const screens = [
      // 1. What this is
      () => {
        const nm = h('input', { class: 'ob-name', placeholder: 'Your first name (optional)', 'aria-label': 'Your name', maxlength: 30, value: name, oninput: e => { name = e.target.value; } });
        nm.addEventListener('keydown', e => { if (e.key === 'Enter') go(1); });
        return [h('div', { class: 'ob-hero' },
          h('img', { class: 'ob-logo', src: 'icon.svg', alt: '', width: 64, height: 64 }),
          h('p', { class: 'ob-kicker' }, 'Welcome to'),
          h('h1', { class: 'ob-title' }, 'Perspicacity'),
          h('p', { class: 'ob-lead' }, 'A few minutes a day to really understand how technology, science and the world work.'),
          h('ul', { class: 'ob-points' },
            h('li', {}, icon('player-play'), 'Learn from the best videos, stories and papers, picked for you'),
            h('li', {}, icon('target-arrow'), 'Follow a track, day by day, from AI and security to space and money'),
            h('li', {}, icon('repeat'), 'It brings things back right before you would forget them'),
            h('li', {}, icon('lock'), 'Free and no account needed. Your progress is saved on this device'))),
          nm];
      },
      // 2. How it works
      () => [h('h2', { class: 'ob-h' }, 'How it works'), h('p', { class: 'muted ob-sub' }, 'Four doors, one habit. Start with Today; wander anywhere else when you are curious.'),
        h('div', { class: 'ob-how' }, HOW.map(([ic, t, d], i) => h('div', { class: 'ob-how-item', style: { '--i': i } }, h('span', { class: 'ob-how-ico' }, icon(ic)), h('div', {}, h('b', {}, t), h('p', {}, d))))),
        inside()],
      // 3. Tools, and one sample to try
      () => [h('h2', { class: 'ob-h' }, 'Built to help it stick'), h('p', { class: 'muted ob-sub' }, 'Small tools that make a few minutes count.'),
        h('div', { class: 'ob-tools' }, TOOLS.map(([ic, t, d], i) => h('div', { class: 'ob-tool', style: { '--i': i } }, icon(ic), h('div', {}, h('b', {}, t), h('p', {}, d))))),
        tryOne()],
      // 4. Pick a track
      () => {
        const holder = h('div', { class: 'ob-tracks' }, h('p', { class: 'muted' }, 'Loading tracks…'));
        trackPicker({ selected: track, onPick: id => { track = id; paint(); } }).then(g => holder.replaceChildren(g));
        return [h('h2', { class: 'ob-h' }, 'What do you want to learn first?'), h('p', { class: 'muted ob-sub' }, 'Each track is a day-by-day path of short videos and checks. You can switch any time.'), holder];
      },
      // 5. Make it yours: the best looks for this person first, then all the others. A tap tries it on.
      () => {
        const best = h('div', { class: 'ob-looks ob-best', role: 'radiogroup', 'aria-label': 'Recommended looks' });
        const rest = h('div', { class: 'ob-looks', role: 'radiogroup', 'aria-label': 'All looks' });
        const note = h('p', { class: 'ob-look-note muted small', 'aria-live': 'polite' });
        let recs = [];
        const btn = (l, why) => h('button', { class: 'splash-look' + (l.id === getLook() ? ' on' : '') + (why ? ' rec' : ''), role: 'radio', 'aria-checked': String(l.id === getLook()), title: l.note,
          onclick: () => { setLook(l.id); sfx.tap?.(); drawLooks(); } }, h('span', { class: 'look-sw', 'data-sw': l.id, 'aria-hidden': 'true' }), h('span', {}, l.name), why ? h('small', {}, why) : null);
        const drawLooks = () => {
          const ids = recs.map(r => r[0]);
          best.replaceChildren(...recs.map(([id, why]) => LOOKS.find(l => l.id === id)).filter(Boolean).map((l, i) => btn(l, recs[i][1])));
          rest.replaceChildren(...LOOKS.filter(l => !ids.includes(l.id)).map(l => btn(l)));
          const cur = LOOKS.find(l => l.id === getLook()); note.textContent = cur ? `${cur.name}: ${cur.note}.` : '';
        };
        recommendLooks(track).then(r => { recs = r; drawLooks(); });
        drawLooks();
        const t = track ? null : h('p', { class: 'ob-warn small' }, icon('info-circle'), 'No track picked yet. Today will ask you to choose one.');
        const music = h('label', { class: 'tick ob-music' }, h('input', { type: 'checkbox', checked: store.get().settings.music !== false, onchange: e => store.update(st => { st.settings.music = e.target.checked; }) }), 'Play calm music while I learn');
        return [h('h2', { class: 'ob-h' }, 'Make it yours'), h('p', { class: 'muted ob-sub' }, 'Each look has its own background, type and music. Tap one to try it on; change it any time with the palette button at the top.'),
          h('p', { class: 'ob-look-h' }, icon('star'), 'Best for you'), best, h('p', { class: 'ob-look-h' }, icon('palette'), 'All looks'), rest, note, music, t];
      },
    ];

    function paint() {
      dots.replaceChildren(...Array.from({ length: steps }, (_, i) => h('i', { class: i === step ? 'on' : i < step ? 'done' : '' })));
      backBtn.style.visibility = step ? 'visible' : 'hidden';
      const last = step === steps - 1, pick = step === 3;
      nextBtn.replaceChildren(...(last ? [icon('sparkles'), 'Start learning'] : pick && !track ? ['Pick a track', icon('arrow-right')] : ['Next', icon('arrow-right')]));
      nextBtn.disabled = pick && !track;
      skip.hidden = last;
    }
    function go(n) {
      if (n < 0 || n >= steps) return;
      const dir = n > step ? 1 : -1;
      step = n;
      body.replaceChildren(...screens[step]().filter(Boolean));
      body.style.setProperty('--dir', dir);
      body.classList.remove('ob-in'); void body.offsetWidth; body.classList.add('ob-in');
      body.scrollTop = 0;
      paint();
      if (step === 0) setTimeout(() => body.querySelector('.ob-name')?.focus({ preventScroll: true }), 400);
    }
    nextBtn.onclick = () => { if (step === steps - 1) finish(false); else go(step + 1); };
    wrap.addEventListener('keydown', e => { if (e.key === 'Escape') finish(true); });
    document.body.append(wrap);
    go(0);
  });
}
