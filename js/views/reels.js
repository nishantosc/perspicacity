// Reels (#/reels): one card at a time, full screen, flick to the next. Same pool, review schedule, saves,
// topics and mood as Bits (everything goes through the bits.js exports), so a card finished here is finished there.
// Only three card nodes live in the DOM (previous, current, next) and only the current card may hold a YouTube player.
import { h, icon, md, toast, FIELDS, todayKey, shuffle } from '../util.js';
import { store } from '../store.js';
import * as C from '../content.js';
import { sfx, buzz, confetti } from '../fx.js';
import * as B from './bits.js';
import { openLightbox } from '../lightbox.js';
import { readText, stopSpeaking, prefetchSpeech } from '../listen.js';
import { contentText } from '../readaloud.js';
import { voiceChip, openVoicePicker } from '../voicepick.js';
import { openGeminiSheet, toggleInline, chatPane, videoTranscript, cachedTranscript, geminiKey } from '../ai.js';

// ---------- Settings (settings.reels) ----------
// readAloud: 'off' (no voice, button hidden) | 'on' (every card is read aloud as it opens) | 'muted' (button shown, silent)
// Read aloud starts on each time Reels opens; muting with the speaker lasts for that visit. Only 'off' in Settings sticks.
const RDEF = { sound: 'muted', swipeSound: false, reminder: 0, checkpoints: true, autoScroll: false, readAloud: 'on' };
const RS = () => ({ ...RDEF, ...(store.get().settings.reels || {}) });
const setRS = (k, v) => store.update(s => { s.settings.reels = { ...(s.settings.reels || {}), [k]: v }; });
const reduced = () => !!store.get().settings.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Kinds ----------
const LONG_MINS = 6;
const isImg = b => b?.type === 'article' && /^(Image|Picture) of the day$/.test(b.a?.kind || '');
const isWord = b => b?.type === 'article' && b.a?.kind === 'Word of the day';
const kindOf = b => isImg(b) ? 'image' : isWord(b) ? 'word' : b.type === 'gstory' ? 'story' : b.type;
const VISUAL = new Set(['video', 'image', 'word', 'moment', 'otd']);
const TEXTY = new Set(['wiki', 'article', 'story', 'paper', 'case', 'note', 'toy', 'long']);
const AUTO = new Set(['moment', 'otd', 'wiki', 'article', 'image', 'word', 'note']);
const ICON = { spark: 'bolt', card: 'cards', moment: 'hourglass', otd: 'calendar-event', wiki: 'world', article: 'news', image: 'photo', word: 'speakerphone', note: 'sparkles', paper: 'file-text', case: 'fingerprint', toy: 'flask', story: 'slideshow', video: 'player-play', long: 'book-2', myth: 'scale', why: 'bulb', place: 'map-pin', chart: 'chart-line', quake: 'world' };
const labelOf = b => {
  const k = kindOf(b);
  if (k === 'article' || k === 'image' || k === 'word') return b.a.kind || 'Fresh read';
  if (k === 'video') return b.tag || 'Watch';
  if (k === 'story') return b.x?.kind === 'Investigation' ? 'Investigation' : b.x?.kind === 'Object story' ? 'Object story' : 'Story';
  if (b.k || k === 'quake') return B.revealOf(b).label;
  if (k === 'moment') return b.tday ? `This day in tech · ${b.e.when}` : b.pinned ? 'Fact of the moment' : 'Moment in history';
  return { spark: 'Spark', card: 'Flashcard', otd: 'On this day', wiki: 'Rabbit hole', note: b.n?.kind || 'Fresh bit', paper: 'Landmark paper', case: 'Unsolved mystery', toy: 'Lab', long: 'Long read' }[k] || 'Bit';
};
const titleOf = b => (b.k || b.type === 'quake') ? (B.revealOf(b).title || '') : b.s ? b.s.fact : b.c ? b.c.front : b.type === 'moment' ? b.e.title : b.type === 'otd' ? b.e.text : b.w ? b.w.t.replace(/_/g, ' ') : b.a ? b.a.title : b.n ? b.n.title : b.p ? b.p.title : b.x ? b.x.title : b.t ? b.t.title : b.v ? b.v.title : b.l ? b.l.title : '';
const hueOf = f => FIELDS[f]?.hue || 'var(--accent)';
const fieldName = f => FIELDS[f]?.name || '';
const GAMES = [
  ['hex', 'binary', 'Hex sprint, 60 s?', 'Binary, decimal and hex conversions against the clock. Streaks multiply your score.'],
  ['nback', 'brain', 'Dual n-back, two minutes?', 'Did this square, or this letter, appear N steps ago? N rises as you improve.'],
  ['bitgrid', 'grid-dots', 'One bit grid?', 'Fill the grid with 0s and 1s. No three alike in a row, half of each per line.'],
  ['estimate', 'ruler-measure', 'Estimate it?', 'A Fermi question. Being within ten times the real answer still scores well.'],
  ['gates', 'circuit-switch-closed', 'Gate keeper?', 'Flip the inputs of a logic circuit to light the bulb, in as few flips as you can.'],
  ['bugs', 'bug', 'Spot the bug?', 'A short piece of code with one bug in it. Tap the line.'],
];
const wordsIn = s => (String(s || '').trim().match(/\S+/g) || []).length;
const readSecs = text => Math.min(60, Math.max(4, Math.round(wordsIn(text) / 3.3)));
const bigger = src => (src && /upload\.wikimedia\.org\/.+\/thumb\//.test(src)) ? src.replace(/\/\d+px-([^/]+)$/, '/800px-$1') : src;
const plain = s => String(s || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/[\u0080-\u009f]/g, ' ').replace(/\s+/g, ' ').trim();
function parseWord(a) { const w = B.wordParts(a); return { ...w, ex: w.ex[0] || w.quotes[0]?.text || '' }; }

// Topics are shared with Bits through localStorage (pp.topics). Bits reads them when it loads; setSharedTopics, if bits.js
// offers it, keeps an already loaded Bits in step.
// The same categories as the Bits tabs.
const CATS = [['for', 'sparkles', 'For you'], ['curious', 'bulb', 'Curious'], ['fresh', 'flame', 'Fresh'], ['review', 'repeat', 'Review'], ['saved', 'bookmark', 'Saved'], ['watch', 'player-play', 'Watch'], ['read', 'book', 'Read'], ['images', 'photo', 'Images'], ['words', 'abc', 'Words'], ['stories', 'slideshow', 'Stories'], ['ai', 'wand', 'AI-made'], ['long', 'book-2', 'Long reads']];
const catName = k => (CATS.find(x => x[0] === k) || CATS[0])[2];
const readCat = () => { const k = localStorage.getItem('pp.reels.cat'); return CATS.some(x => x[0] === k) ? k : 'for'; };
// Mood decides which kinds of card make it into the feed. Play adds flashcards to Bits' play set.
const moodFits = (b, mood) => mood === 'play' ? ['spark', 'card', 'toy', 'myth', 'place', 'chart', 'quake'].includes(b.type) || (b.type === 'gstory' && b.x?.q) : B.moodOk(b);
const readTopics = () => { try { return new Set(JSON.parse(localStorage.getItem('pp.topics') || '[]').filter(f => FIELDS[f])); } catch { return new Set(); } };

// ---------- Where you came from, and where you were ----------
let resume = null;       // { all, gen, seq, pos, from, t, out }
let lastOutside = null;  // the last hash that was not #/reels
addEventListener('hashchange', e => { try { const o = new URL(e.oldURL).hash || '#/'; if (!/^#\/reels/.test(o)) lastOutside = o; } catch { } });
// Safety net: after leaving Reels, no Reels layer may stay on screen.
addEventListener('hashchange', () => { if (/^#\/reels/.test(location.hash)) return; setTimeout(() => { if (/^#\/reels/.test(location.hash)) return; document.querySelectorAll('body > .reels').forEach(x => x.remove()); document.body.classList.remove('reels-on'); }, 600); });
const prevEntryHash = () => { try { const nav = window.navigation, i = nav.currentEntry.index; const p = i > 0 ? nav.entries()[i - 1] : null; return p?.url ? (new URL(p.url).hash || '#/') : null; } catch { return null; } };
const cameFrom = () => { const p = prevEntryHash(); return (p && !/^#\/reels/.test(p)) ? p : (sessionStorage.getItem('pp.reelsFrom') || lastOutside || '#/'); };

// ---------- One live YouTube player at a time ----------
const yt = { frame: null, c: null, ready: false, time: 0, dur: 0, state: -1, hello: 0, rate: 1 };
function ytCmd(func, args = []) { try { yt.frame?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args, id: 'reels', channel: 'widget' }), '*'); } catch { } }
function ytStop() {
  clearInterval(yt.hello);
  if (yt.frame) { try { yt.frame.src = 'about:blank'; } catch { } yt.frame.remove(); }
  yt.c?.el.classList.remove('rl-live', 'rl-playing');
  Object.assign(yt, { frame: null, c: null, ready: false, time: 0, dur: 0, state: -1 });
  import('../music.js').then(m => m.duck?.(false)).catch(() => { });
}

// ---------- The view ----------
export async function reelsView(root) {
  root.classList.add('reels-host');
  if (RS().readAloud === 'muted') setRS('readAloud', 'on');
  const resumed = resume && Date.now() - resume.t < 30 * 60 * 1000 && resume.cat === readCat() ? resume : null;
  resume = null;
  const from = resumed?.out ? resumed.from : cameFrom();
  sessionStorage.removeItem('pp.reelsFrom');

  // ----- Session (recorded at reels.sessions[day] = { cards, secs, combo, runs }) -----
  const day = todayKey();
  const base = { ...((store.get().reels || {}).sessions || {})[day] };
  const sess = { cards: 0, secs: 0, combo: 0, finished: 0, streak: 0, lastAt: 0, hot: 0, hotBest: 0 };
  const saveSession = () => {
    if (!sess.cards && sess.secs < 5) return;
    store.update(s => {
      const r = (s.reels ||= {}), ss = (r.sessions ||= {});
      ss[day] = { cards: (base.cards || 0) + sess.cards, secs: Math.round((base.secs || 0) + sess.secs), combo: Math.max(base.combo || 0, sess.combo), runs: (base.runs || 0) + 1 };
    });
  };
  let soundOn = RS().sound === 'remember' ? !!RS().lastSound : false, soundHintShown = false;
  let dailyDone = false;
  import('./brain.js').then(m => { dailyDone = !!m.dailyDoneToday?.(); }).catch(() => { });
  let tdropDone = true;
  import('./timelinedrop.js').then(m => { tdropDone = !!m.timelineDropStatus?.().done; }).catch(() => { });

  // ----- DOM -----
  const stage = h('div', { class: 'rl-stage' });
  const strip = h('div', { class: 'rl-strip', 'aria-hidden': 'true' }, h('i'));
  const moodBtn = h('button', { class: 'rl-chip rl-mood', 'aria-haspopup': 'dialog', onclick: () => openMood() });
  const closeBtn = h('button', { class: 'rl-x', 'aria-label': 'Close Reels (Esc)', title: 'Close (Esc)', onclick: () => exit() }, icon('x'));
  const autoB = h('button', { class: 'rl-x rl-auto', 'aria-pressed': 'false', 'aria-label': 'Autoplay (A)', title: 'Autoplay: moves to the next card by itself (A)', onclick: () => toggleAuto() }, icon('player-track-next'));
  const topicsB = h('button', { class: 'rl-chip rl-topics-b', 'aria-label': 'Topics', title: 'Topics', 'aria-haspopup': 'dialog', onclick: () => openTopics() });
  const drawTopicsB = () => { const n = readTopics().size; topicsB.replaceChildren(h('span', {}, n ? `${n} topic${n > 1 ? 's' : ''}` : 'All topics'), icon('chevron-down')); tuneB.classList.toggle('dot', n > 0); };
  const voiceB = h('button', { class: 'rl-x rl-voice', 'aria-pressed': 'false', 'aria-label': 'Read every card aloud (V)', title: 'Read every card aloud (V)', onclick: () => toggleVoice() }, icon('volume-off'));
  const voiceP = voiceChip({ cls: 'rl-chip rl-voicepick' });
  // One quiet row: close, the categories as text tabs, then read aloud, autoplay and a Tune button.
  // Mood, the reading voice and topics live in the Tune popover, since they are set once rather than tapped often.
  const cats = h('div', { class: 'rl-cats', role: 'tablist', 'aria-label': 'What to show' });
  const tuneB = h('button', { class: 'rl-x rl-tune-b', 'aria-label': 'Tune: mood, voice and topics', title: 'Mood, voice and topics', 'aria-haspopup': 'true', 'aria-expanded': 'false', onclick: e => { e.stopPropagation(); toggleTune(); } }, icon('adjustments-horizontal'));
  const tune = h('div', { class: 'rl-tune', hidden: true, role: 'group', 'aria-label': 'Tune Reels' },
    h('div', { class: 'rl-tune-row' }, h('span', { class: 'rl-tune-l' }, icon('mood-smile'), 'Mood'), moodBtn),
    h('div', { class: 'rl-tune-row' }, h('span', { class: 'rl-tune-l' }, icon('microphone'), 'Voice'), voiceP),
    h('div', { class: 'rl-tune-row' }, h('span', { class: 'rl-tune-l' }, icon('filter'), 'Topics'), topicsB));
  const toggleTune = on => {
    const open = on ?? tune.hidden;
    tune.hidden = !open; tuneB.classList.toggle('on', open); tuneB.setAttribute('aria-expanded', String(open));
    if (open) { toggleCats(false); toggleDock?.(false); setTimeout(() => addEventListener('pointerdown', tuneAway, true), 0); } else removeEventListener('pointerdown', tuneAway, true);
  };
  const tuneAway = e => { if (!tune.contains(e.target) && !tuneB.contains(e.target) && !e.target.closest?.('.rl-sheet, .vp-back, .pop-wrap')) toggleTune(false); };
  [moodBtn, topicsB].forEach(b => b.addEventListener('click', () => toggleTune(false)));
  // On a laptop the tabs scroll with the wheel, by dragging, or with the small arrows that show at an edge with more.
  // Sections: one button names the current one; it opens every section at once, so any of them is one tap away.
  // On a laptop the number keys 1 to 0 switch straight to a section.
  const catPick = h('button', { class: 'rl-catpick', 'aria-haspopup': 'true', 'aria-expanded': 'false', title: 'Choose a section (1 to 0)', onclick: e => { e.stopPropagation(); toggleCats(); } });
  const catBox = h('div', { class: 'rl-catbox' }, catPick);
  cats.classList.add('rl-catmenu'); cats.hidden = true;
  const edges = () => { };
  const drawPick = () => { const c = CATS.find(x => x[0] === cat) || CATS[0]; catPick.replaceChildren(icon(c[1]), h('span', {}, c[2]), icon('chevron-down')); catPick.setAttribute('aria-label', `Section: ${c[2]}. Choose another`); };
  const toggleCats = on => {
    const open = on ?? cats.hidden;
    cats.hidden = !open; catPick.classList.toggle('on', open); catPick.setAttribute('aria-expanded', String(open));
    if (open) { toggleTune(false); toggleDock?.(false); setTimeout(() => addEventListener('pointerdown', catsAway, true), 0); (cats.querySelector('.rl-cat.on') || cats.querySelector('.rl-cat'))?.focus({ preventScroll: true }); }
    else removeEventListener('pointerdown', catsAway, true);
  };
  const catsAway = e => { if (!cats.contains(e.target) && !catPick.contains(e.target)) toggleCats(false); };
  // The dock: one button opens the app's sections, so you can leave Reels for any of them in one tap.
  const dockB = h('button', { class: 'rl-x rl-dock-b', 'aria-label': 'Go to another section', title: 'Today, Bits, Learn, Play, You, Settings', 'aria-haspopup': 'true', 'aria-expanded': 'false', onclick: e => { e.stopPropagation(); toggleDock(); } }, icon('layout-grid'));
  const DOCK = [['#/', 'sun', 'Today'], ['#/bits', 'bolt', 'Bits'], ['#/reels', 'player-play', 'Reels'], ['#/watch', 'device-tv', 'Watch'], ['#/learn', 'compass', 'Learn'], ['#/play', 'device-gamepad-2', 'Play'], ['#/you', 'stars', 'You'], ['#/settings', 'settings', 'Settings']];
  const dock = h('nav', { class: 'rl-dock', hidden: true, 'aria-label': 'Sections' }, ...DOCK.map(([href, ic, label]) => h('a', { class: 'rl-dock-i' + (href === '#/reels' ? ' on' : ''), href, 'aria-current': href === '#/reels' ? 'page' : null, onclick: e => { e.preventDefault(); toggleDock(false); if (href === '#/reels') return; outbound = true; location.hash = href; } }, icon(ic), h('span', {}, label))));
  var toggleDock = on => {
    const open = on ?? dock.hidden;
    dock.hidden = !open; dockB.classList.toggle('on', open); dockB.setAttribute('aria-expanded', String(open));
    if (open) { toggleTune(false); toggleCats(false); setTimeout(() => addEventListener('pointerdown', dockAway, true), 0); dock.querySelector('a')?.focus({ preventScroll: true }); } else removeEventListener('pointerdown', dockAway, true); removeEventListener('pointerdown', catsAway, true);
  };
  const dockAway = e => { if (!dock.contains(e.target) && !dockB.contains(e.target)) toggleDock(false); };
  const top = h('div', { class: 'rl-top' }, closeBtn, dockB, catBox, voiceB, tuneB);
  // Curious keeps one menu entry; its kinds are a slim chip strip that shows only while you are in it.
  const kinds = h('div', { class: 'rl-kinds', role: 'tablist', 'aria-label': 'Kinds of card', hidden: true });
  const drawKinds = () => {
    kinds.hidden = cat !== 'curious';
    if (kinds.hidden) return;
    const cur = B.subOf('curious');
    kinds.replaceChildren(...B.CURIOUS_GROUPS.map(([k, label]) => h('button', { class: 'rl-kindchip' + (k === cur ? ' on' : ''), role: 'tab', 'aria-selected': String(k === cur),
      onclick: e => { e.stopPropagation(); if (k === B.subOf('curious')) return; B.setSub('curious', k); sfx.tap(); drawKinds(); start(false); } }, label)));
    requestAnimationFrame(() => { const on = kinds.querySelector('.on'); if (on) kinds.scrollLeft = on.offsetLeft - (kinds.clientWidth - on.offsetWidth) / 2; });
  };
  const hud = h('div', { class: 'rl-hud', hidden: true, 'aria-live': 'polite', title: 'Answers in a row' }, icon('flame'), h('b', {}, '0'));
  const splash = h('div', { class: 'rl-splash', hidden: true, 'aria-hidden': 'true' });
  const undoPill = h('button', { class: 'rl-undo', hidden: true, onclick: () => undoFinish() }, icon('arrow-back-up'), 'Undo');
  const soundChip = h('button', { class: 'rl-sound-chip', hidden: true, onclick: () => toggleSound() }, icon('volume'), 'Tap for sound');
  const live = h('div', { class: 'rl-sr', 'aria-live': 'polite' });
  // Today's goal as a row of dashes along the top edge, filling as cards are finished.
  const dashes = h('div', { class: 'rl-dashes', 'aria-hidden': 'true' });
  // After a few seconds on a card, a small pill names what comes next.
  const upNext = h('div', { class: 'rl-upnext', 'aria-hidden': 'true' });
  // First visit: a swipe hint in the middle of the card, clear of the caption and its buttons.
  const swipeHint = h('div', { class: 'rl-hint', hidden: true, 'aria-hidden': 'true' }, icon('hand-finger'), h('span', {}, 'Swipe up'));
  const rb = (ic, label, fn, key) => h('button', { class: 'rl-rb', 'aria-label': label + (key ? ` (${key})` : ''), title: label + (key ? ` (${key})` : ''), onclick: fn }, icon(ic), h('span', {}, label));
  const gotB = rb('circle-check', 'Got it', () => gotIt(), 'G');
  gotB.classList.add('rl-got');
  // Reader: every card opens in the reader (beside the reel on a laptop, full screen on a phone), whatever its kind.
  const readB = rb('book-2', 'Reader', () => readCurrent(), 'R');
  readB.classList.add('rl-readb');
  const saveB = rb('bookmark', 'Save', () => toggleSave(), 'S');
  const listenB = rb('volume', 'Listen', () => toggleListen(), 'L');
  listenB.addEventListener('contextmenu', e => { e.preventDefault(); openVoicePicker(); });
  const askB = rb('sparkles', 'Ask', () => ask());
  const shareB = rb('share', 'Share', () => share());
  const moreB = rb('dots', 'More', () => openMore());
  moreB.setAttribute('aria-haspopup', 'dialog');
  // Keep playing: hands-free. The reel moves on by itself (and reads aloud if Listen is on) until you touch anything.
  const playB = rb('player-play', 'Keep playing', () => toggleAuto(), 'A');
  playB.classList.add('rl-keep');
  const rail = h('div', { class: 'rl-rail', role: 'toolbar', 'aria-label': 'Card actions' }, gotB, readB, saveB, listenB, askB, shareB, moreB, playB);
  const navB = (ic, label, keys, fn) => h('div', { class: 'rl-navi' }, h('button', { class: 'rl-nb', 'aria-label': label, title: label, onclick: fn }, icon(ic)), h('span', { class: 'rl-keys' }, ...keys.map(k => h('kbd', {}, k))));
  const nav = h('div', { class: 'rl-nav' }, navB('chevron-up', 'Previous card', ['↑', 'K'], () => go(-1)), navB('chevron-down', 'Next card', ['↓', 'Space'], () => go(1)), h('div', { class: 'rl-keys rl-keys-more' }, ...[['G', 'got it'], ['A', 'autoplay'], ['S', 'save'], ['M', 'video sound'], ['V', 'read aloud'], ['L', 'listen'], ['R', 'reader'], ['↵', 'open'], ['Esc', 'exit']].map(([k, t]) => h('span', {}, h('kbd', {}, k), ' ' + t))));
  const frame = h('div', { class: 'rl-frame' }, stage, strip, dashes, top, kinds, cats, tune, dock, hud, splash, undoPill, soundChip, upNext, swipeHint, rail, nav);
  const backdrop = h('div', { class: 'rl-backdrop', 'aria-hidden': 'true' });
  const holder = h('div', { class: 'rl-holder', hidden: true }); // Bits cards opened in the reader live here
  // Desktop reader: on a wide screen the reel moves to the left and the full text opens in this panel on the right,
  // with Gemini answering in the same panel, under the text. It follows the reel as you move between cards.
  const side = h('aside', { class: 'rl-side', hidden: true, 'aria-label': 'Reader' });
  // The full chat opens as a third pane: the reel folds into a slim bar on the far left, the reader moves over.
  const chatSide = h('aside', { class: 'rl-chat', hidden: true, 'aria-label': 'Gemini chat' });
  const edgeBar = h('button', { class: 'rl-edge', hidden: true, 'aria-label': 'Back to the reel', title: 'Back to the reel', onclick: () => closeChat() }, icon('chevrons-right'), h('span', {}, 'Back to the reel'));
  const wrap = h('div', { class: 'reels', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Reels. Swipe up or press the down arrow for the next card.' }, backdrop, frame, side, chatSide, edgeBar, live, holder);
  const late = () => { const hr = new Date().getHours(); return hr >= 23 || hr < 5; };
  wrap.classList.toggle('rl-late', late());
  document.body.append(wrap);
  document.body.classList.add('reels-on');

  // ----- Feed state -----
  let all = resumed?.all || [];
  const byId = new Map(all.map(b => [b.id, b]));
  let gen = resumed?.gen || null, seq = resumed?.seq || [{ t: 'load' }], pos = resumed?.pos || 0;
  const built = new Map(); // entry -> controller (only for seq[pos-1 .. pos+2])
  const slots = { prev: null, cur: null, next: null };
  let alive = true, cat = readCat();

  function makeGen(items, keep = []) {
    const st = id => B.stateOf(id);
    const topics = readTopics(), mood = B.getMood();
    let hidden; try { hidden = new Set(JSON.parse(localStorage.getItem('pp.reels.hidden') || '[]')); } catch { hidden = new Set(); }
    const own = cat === 'review' || cat === 'saved'; // your own lists ignore the mood
    const ok = b => b && !hidden.has(b.id) && (!topics.size || topics.has(b.field)) && (own || moodFits(b, mood)) && !(b.type === 'video' && mood === 'quick' && (b.v?.mins || 0) > LONG_MINS);
    const common = { ok, used: new Set(keep), last: '', textRun: 0, sinceQuiz: 0, sinceReview: 0, sinceWait: 0, quizGap: 4 + Math.floor(Math.random() * 3), count: 0, ranOut: false, toldRanOut: false, pend: [], mood };
    if (cat !== 'for') { // a Bits category: its own order, nothing mixed in
      const list = B.arrange(items, cat).filter(ok);
      return { ...common, simple: true, list, total: list.length, due: [], wait: [], fresh: [], missed: () => [] };
    }
    const arranged = B.arrange(items, 'for');
    const imgs = items.filter(b => isImg(b) && b.a.image && !st(b.id)?.done).sort((x, y) => (y.a.published || '').localeCompare(x.a.published || '')).slice(0, 3);
    const seen = new Set(), list = [];
    for (const b of [...arranged, ...imgs]) if (!seen.has(b.id) && ok(b)) { seen.add(b.id); list.push(b); }
    const due = [], wait = [], fresh = [];
    for (const b of list) { const s = st(b.id); if (B.isDue(s)) due.push(b); else if (s?.done) continue; else if (s?.seen) wait.push(b); else fresh.push(b); }
    imgs.filter(b => fresh.includes(b)).forEach(b => { fresh.splice(fresh.indexOf(b), 1); fresh.splice(Math.min(fresh.length, 3 + Math.floor(Math.random() * 8)), 0, b); });
    if (mood === 'quick') { const short = fresh.filter(b => B.estSecs(b) <= 60), slow = fresh.filter(b => B.estSecs(b) > 60); fresh.length = 0; fresh.push(...short, ...slow); }
    const pinned = list.find(b => b.pinned && !st(b.id)?.done);
    const missed = () => shuffle(items.filter(b => ok(b) && !b.id.startsWith('gn:') && st(b.id)?.done && !B.isDue(st(b.id)) && !st(b.id)?.noReview));
    return { ...common, due, wait: shuffle(wait), fresh, pinned, missed, miss: null, total: due.length + wait.length + fresh.length };
  }
  const take = (arr, pred) => { if (!arr) return null; const n = Math.min(arr.length, 60); for (let i = 0; i < n; i++) if (pred(arr[i])) return arr.splice(i, 1)[0]; return null; };
  function pickBit() {
    const g = gen;
    if (g.simple) { const b = take(g.list, x => !g.used.has(x.id)); return b ? [b, B.isDue(B.stateOf(b.id)) ? 'due' : 'new'] : null; }
    if (g.pinned && !g.used.has(g.pinned.id)) { const b = g.pinned; [g.fresh, g.wait].forEach(a => { const i = a.indexOf(b); if (i >= 0) a.splice(i, 1); }); return [b, 'new']; }
    const strict = b => !g.used.has(b.id) && kindOf(b) !== g.last && (g.textRun < 2 || VISUAL.has(kindOf(b)) || !TEXTY.has(kindOf(b)));
    const loose = b => !g.used.has(b.id) && kindOf(b) !== g.last;
    const any = b => !g.used.has(b.id);
    const order = [];
    if (g.due.length && g.sinceReview >= 6) order.push(['due', g.due]);
    if (g.wait.length && (g.count < 2 || g.sinceWait >= 4)) order.push(['wait', g.wait]);
    if (g.sinceQuiz >= g.quizGap) order.push(['quiz', null]);
    order.push(['new', g.fresh], ['wait', g.wait], ['due', g.due]);
    if (!g.fresh.length && !g.wait.length && !g.due.length) {
      g.ranOut = true;
      if (!g.miss?.length) g.miss = g.missed().filter(b => !seq.some(e => e.b === b));
      order.push(['missed', g.miss]);
    }
    for (const pass of [strict, loose, any]) for (const [src, arr] of order) {
      const b = src === 'quiz' ? (take(g.fresh, x => x.type === 'spark' && pass(x)) || take(g.wait, x => x.type === 'spark' && pass(x)) || take(g.due, x => x.type === 'spark' && pass(x))) : take(arr, pass);
      if (b) return [b, src === 'quiz' ? (B.isDue(B.stateOf(b.id)) ? 'due' : B.stateOf(b.id)?.seen ? 'wait' : 'new') : src];
    }
    return null;
  }
  function nextEntry() {
    if (!gen) return { t: 'load' };
    if (gen.pend.length) return gen.pend.shift();
    const got = pickBit();
    if (!got) return { t: 'empty' };
    const [b, src] = got, g = gen, k = kindOf(b);
    g.used.add(b.id); g.count++;
    g.textRun = TEXTY.has(k) ? g.textRun + 1 : 0; g.last = k;
    if (b.type === 'spark') { g.sinceQuiz = 0; g.quizGap = 4 + Math.floor(Math.random() * 3); } else g.sinceQuiz++;
    if (src === 'due') g.sinceReview = 0; else g.sinceReview++;
    if (src === 'wait') g.sinceWait = 0; else g.sinceWait++;
    const n = g.count;
    const play = g.mood === 'play', gap = play ? 4 : 15;
    if (n % 10 === 0 && RS().checkpoints && !play) g.pend.push({ t: 'check' });
    if (g.mood !== 'deep' && (!g.simple || play) && n % gap === 0) g.pend.push({ t: 'game', g: GAMES[Math.floor(n / gap - 1) % GAMES.length] });
    if (n % 25 === 0 && !dailyDone && !g.simple) g.pend.push({ t: 'daily' });
    if ((n === 12 && !tdropDone && !g.simple && g.mood !== 'deep') || (play && n % 10 === 6)) g.pend.push({ t: 'tdrop' });
    return { t: 'bit', b, src };
  }
  const ensure = i => { while (seq.length <= i) { const e = nextEntry(); seq.push(e); if (e.t === 'load' || e.t === 'empty') break; } return seq[i]; };

  // ----- Card controllers -----
  const ctl = i => {
    const e = ensure(i); if (!e) return null;
    let c = built.get(e);
    if (!c) { c = build(e, i); built.set(e, c); c.imgs.forEach(img => img.decode?.().catch(() => { })); }
    c.i = i; c.el.setAttribute('aria-label', `Card ${i + 1}: ${c.label}${c.title ? '. ' + c.title.slice(0, 80) : ''}`);
    return c;
  };
  const stops = e => !e || e.t === 'load' || e.t === 'empty';
  function prune() {
    const keep = new Set(seq.slice(Math.max(0, pos - 1), pos + 4));
    for (const [e, c] of built) if (!keep.has(e)) { if (c.el.parentNode) c.el.remove(); c.destroy?.(); built.delete(e); }
  }
  function prepareAhead() {
    if (!seq.slice(pos, pos + 3).some(stops)) ctl(pos + 3); // built in memory, images decoding
    for (let k = pos + 1; k <= pos + 5 && k < seq.length + 3; k++) { const e = ensure(k); if (e?.t === 'bit' && e.b.type === 'wiki') B.wikiSummary(e.b.w.t); }
    prune();
    voiceAhead();
  }
  // Studio voices take a moment to make. While read aloud is on, fetch the next cards' speech in the
  // background so each one starts the moment it opens (the device voice needs no warm-up).
  function voiceAhead() {
    if (voiceMode() !== 'on') return;
    [[pos + 1, 1]].forEach(([k, n]) => {
      const c = built.get(seq[k]);
      if (voiceFits(c)) prefetchSpeech(speechText(c), n);
    });
  }

  function build(e, i) {
    const c = { e, b: e.b || null, i, imgs: [], label: '', title: '', elapsed: 0, done: false, autoSecs: 0 };
    if (e.t === 'bit') {
      const b = e.b, k = kindOf(b);
      c.label = `${labelOf(b)}${fieldName(b.field) ? ', ' + fieldName(b.field) : ''}`; c.title = plain(titleOf(b));
      c.el = h('section', { class: `rl-card rl-t-${k}`, role: 'region', 'aria-roledescription': 'card', style: { '--hue': hueOf(b.field) } });
      const s = B.stateOf(b.id);
      c.done = !!(s?.done && !B.isDue(s));
      ({ spark: sparkCard, card: flashCard, video: videoCard, story: storyCard, paper: posterCard, case: posterCard, toy: posterCard, myth: revealCard, why: revealCard, place: revealCard, chart: revealCard, quake: revealCard }[k] || textCard)(c);
      if (AUTO.has(k) && !c.autoSecs) c.autoSecs = readSecs(contentText(c.el));
    } else {
      c.label = { check: 'Checkpoint', tdrop: 'Timeline drop', game: 'Brain game', daily: 'Daily puzzle', calm: 'Session check', empty: 'Nothing here', load: 'Loading' }[e.t];
      c.el = h('section', { class: `rl-card rl-t-${e.t} rl-special`, role: 'region', 'aria-roledescription': 'card', style: { '--hue': 'var(--accent)' } });
      ({ check: checkCard, tdrop: tdropCard, game: gameCard, daily: dailyCard, calm: calmCard, empty: emptyCard, load: loadCard }[e.t])(c);
    }
    if (c.done) c.el.classList.add('is-done');
    return c;
  }
  // The kind line: icon, kind, field, a status tag and the auto-finish ring.
  function kindLine(c, extra) {
    const b = c.b, s = B.stateOf(b.id);
    const tag = c.e.src === 'missed' ? 'Worth another look' : B.isDue(s) ? 'Review' : s?.seen && !s?.done ? 'Still waiting' : null;
    c.ring = h('span', { class: 'rl-ring', 'aria-hidden': 'true', hidden: !c.autoSecs && !AUTO.has(kindOf(b)), html: '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" class="rg-bg"/><circle cx="10" cy="10" r="8" class="rg-fg" pathLength="100" stroke-dasharray="0 100"/></svg><b>✓</b>' });
    return h('div', { class: 'rl-kind' }, icon(ICON[kindOf(b)] || 'point'), h('span', {}, labelOf(b)), fieldName(b.field) ? h('span', { class: 'rl-field' }, '· ' + fieldName(b.field)) : null, tag ? h('span', { class: 'rl-tag' }, tag) : null, extra, c.ring);
  }
  // Bottom caption: kind, big title, a few lines of text; "Read" opens the whole card in the full-screen reader.
  function caption(c, title, text, extras = []) {
    const txt = text ? h('div', { class: 'rl-text', onclick: () => { if (!c.capMore?.hidden) openCurrent(); } }, ...(Array.isArray(text) ? text : [text]).filter(Boolean).map(t => t instanceof Node ? t : h('p', { html: md(t) }))) : null;
    const more = txt ? h('button', { class: 'rl-more', 'aria-haspopup': 'dialog', onclick: () => openCurrent() }, icon('book-2'), 'Read') : null;
    const cap = h('div', { class: 'rl-cap' }, kindLine(c), title ? h('h2', { class: 'rl-title' + (String(title).length > 70 ? ' long' : '') }, title) : null, txt, more, ...extras);
    c.cap = cap; c.capMore = more; c.txt = txt;
    return cap;
  }
  const img = (c, src, cls, alt = '') => { const el = h('img', { class: cls, src, alt, decoding: 'async', draggable: 'false' }); c.imgs.push(el); el.addEventListener('error', () => { el.hidden = true; }); return el; };
  const blurBg = (c, src) => { c.bgSrc = src; return h('div', { class: 'rl-bg' }, img(c, src, 'rl-bg-img')); };
  const ext = (href, label) => href ? h('a', { class: 'rl-link', href, target: '_blank', rel: 'noopener' }, icon('external-link'), label) : null;

  function textCard(c) {
    const b = c.b, k = kindOf(b), body = h('div', { class: 'rl-body' });
    if (k === 'moment' || k === 'otd') {
      const p = b.e.pages?.[0], pic = p?.originalimage?.source && (p.originalimage.width || 0) < 2400 ? p.originalimage.source : p?.thumbnail?.source;
      if (pic) { c.el.prepend(blurBg(c, pic)); c.el.classList.add('has-bg'); c.zoom = [{ src: pic, title: p.normalizedtitle || p.title }]; }
      body.append(h('div', { class: 'rl-year' }, String(b.e.year)));
      c.el.append(body, caption(c, k === 'moment' ? b.e.title : null, k === 'moment' ? b.e.text : b.e.text, [p ? ext(p.content_urls?.mobile?.page || p.content_urls?.desktop?.page, `${p.normalizedtitle || p.title} on Wikipedia`) : b.e.url ? ext(b.e.url, 'Read more') : null]));
      if (k === 'otd') c.cap.querySelector('.rl-text')?.classList.add('rl-lead');
      c.url = p?.content_urls?.desktop?.page;
    } else if (k === 'wiki') {
      const inset = h('div', { class: 'rl-inset' }), bg = h('div', { class: 'rl-bg' });
      const t = h('h2', { class: 'rl-title' }, b.w.t.replace(/_/g, ' ')), why = h('p', { class: 'rl-why' }, b.w.why || '');
      const extract = h('p');
      const glyph = h('div', { class: 'rl-glyph' }, icon(ICON.wiki));
      c.el.prepend(bg); body.append(glyph, inset);
      const cap = caption(c, null, [why, extract], [ext(`https://en.wikipedia.org/wiki/${encodeURIComponent(b.w.t)}`, 'Explore on Wikipedia')]);
      c.longRead = true; // the Read button opens the full in-app brief
      C.wikiBrief(b.w).then(br => { if (!br) return; c.brief = true; why.textContent = br.hook || b.w.why || ''; extract.innerHTML = md(br.body?.[0] || ''); fitMore(c); }).catch(() => { });
      cap.querySelector('.rl-kind').after(t);
      c.el.append(body, cap);
      c.url = `https://en.wikipedia.org/wiki/${encodeURIComponent(b.w.t)}`;
      B.wikiSummary(b.w.t).then(s => {
        if (!s) return;
        t.textContent = s.title || t.textContent; c.title = s.title || c.title; if (!c.brief) extract.textContent = s.extract || '';
        const src = bigger(s.thumbnail?.source);
        if (src) {
          const a = img(c, src, 'rl-inset-img', s.title || ''), g = img(c, s.thumbnail.source, 'rl-bg-img');
          const show = () => { glyph.remove(); inset.append(a); bg.append(g); c.el.classList.add('has-bg'); c.bgSrc = s.thumbnail.source; c.zoom = [{ src: s.originalimage?.source || src, title: s.title }]; if (c === slots.cur) paintBackdrop(c); };
          a.decode ? a.decode().then(show, show) : show();
        }
        fitMore(c);
        c.autoSecs = readSecs(`${s.extract || ''} ${b.w.why || ''}`);
      });
    } else if (k === 'image') {
      const a = b.a;
      // The whole picture, never cropped, on a blurred copy of itself; the caption is a short panel underneath.
      // A tap hides the caption to see the picture alone; a double tap or pinch opens it full screen.
      if (a.image) { c.el.prepend(h('div', { class: 'rl-full' }, img(c, a.image, 'rl-full-bg', ''), img(c, a.image, 'rl-full-img', a.title || ''))); c.el.classList.add('has-full'); c.bgSrc = a.image; c.zoom = [{ src: a.image, title: a.title, credit: a.source }]; }
      const peek = h('button', { class: 'rl-peek', 'aria-label': 'Show the whole picture', title: 'Show the whole picture (tap the picture)', onclick: e => { e.stopPropagation(); c.tap(); } }, icon('arrows-maximize'));
      c.el.append(body, caption(c, a.title, [cleanSummary(a), a.note].filter(Boolean), [h('div', { class: 'rl-row rl-img-acts' }, ext(a.url, `On ${a.source}`), a.image ? h('button', { class: 'rl-link', onclick: e => { e.stopPropagation(); openZoom(c); } }, icon('zoom-in'), 'Full screen') : null)]), peek);
      c.url = a.url;
      c.tap = () => { const off = c.el.classList.toggle('cap-off'); peek.replaceChildren(icon(off ? 'text-caption' : 'arrows-maximize')); peek.setAttribute('aria-label', off ? 'Show the caption' : 'Show the whole picture'); };
      c.leave = () => c.el.classList.remove('cap-off');
      c.enter = () => requestAnimationFrame(() => { if (c.cap?.isConnected) c.el.style.setProperty('--caph', (c.cap.offsetHeight + 40) + 'px'); });
      c.dbl = () => openZoom(c); c.pinch = () => openZoom(c);
    } else if (k === 'word') {
      const a = b.a, w = parseWord(a);
      let audio = null;
      const ep = a.audio ? h('button', { class: 'rl-btn ghost', onclick: () => { if (!audio) { audio = new Audio(a.audio); audio.addEventListener('ended', () => ep.classList.remove('on')); } if (audio.paused) { audio.play().catch(() => { }); ep.classList.add('on'); } else { audio.pause(); ep.classList.remove('on'); } } }, icon('headphones'), 'Episode') : null;
      const say = h('button', { class: 'rl-btn', onclick: () => readText(w.word) }, icon('volume'), 'Say it');
      body.append(h('div', { class: 'rl-word' }, h('div', { class: 'rl-word-w', style: { '--len': String(Math.max(6, w.word.length)) } }, w.word), w.pron ? h('div', { class: 'rl-word-p' }, `\\${w.pron}\\`, w.pos ? h('em', {}, ' ' + w.pos) : null) : null, h('div', { class: 'rl-row' }, say, ep)));
      c.el.append(body, caption(c, null, [w.def, w.ex ? h('p', { class: 'rl-ex' }, '“' + w.ex + '”') : null], [ext(a.url, `On ${a.source.replace(/ Word of the Day$/, '')}`)]));
      c.longRead = !!(w.know.length || w.quotes.length); // the reader has the rest: more examples, a quote, Did you know?
      c.leave = () => { audio?.pause(); ep?.classList.remove('on'); };
      c.url = a.url;
    } else if (k === 'article') {
      const a = b.a;
      if (a.image) { c.el.prepend(blurBg(c, a.image)); c.el.classList.add('has-bg'); body.append(h('div', { class: 'rl-inset' }, img(c, a.image, 'rl-inset-img', a.title || ''))); c.zoom = [{ src: a.image, title: a.title }]; }
      else body.append(h('div', { class: 'rl-glyph' }, icon(ICON.article)));
      c.el.append(body, caption(c, a.title, [cleanSummary(a), a.note ? h('p', { class: 'rl-note' }, a.note) : null], [a.audio ? h('audio', { controls: true, preload: 'none', src: a.audio, class: 'rl-audio' }) : null, ext(a.url, `Read on ${a.source}`)]));
      c.url = a.url;
    } else if (k === 'long') { // a hand-picked long read: Read opens the whole card beside the reel
      const l = b.l;
      body.append(h('div', { class: 'rl-glyph' }, icon(ICON.long)));
      c.el.append(body, caption(c, l.title, [h('p', { class: 'rl-note' }, [l.by, l.source, l.year, l.mins ? `about ${l.mins} min` : ''].filter(Boolean).join(' · ')), l.hook], [ext(l.url, 'Read the full piece')]));
      c.longRead = true; c.url = l.url;
    } else { // note (AI-written) and anything new
      const n = b.n || {}, paras = String(n.body || '').split('\n').map(t => t.trim()).filter(Boolean);
      body.append(h('div', { class: 'rl-glyph' }, icon(ICON.note)));
      c.el.append(body, caption(c, n.title || titleOf(b), paras, [n.source?.url ? ext(n.source.url, 'Source: ' + (n.source.title || 'read more')) : null, h('p', { class: 'rl-fine' }, 'AI-written')]));
      c.url = n.source?.url;
    }
  }
  const cleanSummary = a => { const t = B.cleanText(a); return t && t !== a.title ? t : ''; };

  function sparkCard(c) {
    const s = c.b.s;
    const fact = h('p', { class: 'rl-fact' + (s.fact.length > 170 ? ' long' : ''), html: md(s.fact) });
    const why = h('div', { class: 'rl-why-box', hidden: true }, h('p', { html: md(s.why || '') }), s.source?.url ? ext(s.source.url, s.source.title || 'Source') : null);
    const opts = h('div', { class: 'rl-opts', role: 'group', 'aria-label': 'Answers' });
    (s.options || []).forEach((o, i) => opts.append(h('button', { class: 'rl-opt', onclick: () => choose(i) }, o)));
    const q = h('div', { class: 'rl-q', hidden: true }, h('p', { class: 'rl-qtext' }, s.q), opts, why);
    const hint = h('button', { class: 'rl-tap-hint', onclick: () => reveal() }, icon('hand-finger'), 'Tap for the question');
    const box = h('div', { class: 'rl-spark rl-scroll' }, kindLine(c), fact, hint, q);
    c.el.append(box);
    let t = 0;
    const reveal = () => { if (!q.hidden) return; clearTimeout(t); q.hidden = false; hint.hidden = true; c.el.classList.add('asked'); };
    function choose(i) {
      const right = i === s.answer;
      [...opts.children].forEach((x, j) => { x.disabled = true; x.classList.toggle('rl-ok', j === s.answer); x.classList.toggle('rl-no', j === i && !right); });
      right ? sfx.right() : sfx.wrong(); buzz(right ? 14 : 6);
      why.hidden = false; finish(c); streak(right);
      requestAnimationFrame(() => why.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' }));
    }
    c.enter = () => { clearTimeout(t); const m = B.getMood(); if (m === 'play') reveal(); else t = setTimeout(reveal, m === 'quick' ? 1100 : 2000); };
    c.leave = () => clearTimeout(t);
    c.tap = () => reveal();
    c.pause = () => clearTimeout(t);
  }

  // Myth or fact?, Why does...?, Where in the world?, Chart of the day, The planet right now: prompt, question or pause, reveal.
  function revealCard(c) {
    const r = B.revealOf(c.b), vis = r.visual?.();
    const why = h('div', { class: 'rl-why-box', hidden: true }, r.pic ? h('img', { class: 'kx-flag', src: r.pic.src, alt: r.pic.alt, decoding: 'async', draggable: 'false' }) : null,
      ...r.why.filter(Boolean).map(t => h('p', { html: md(t) })), r.source?.url ? ext(r.source.url, r.source.title || 'Source') : null);
    const show = () => { if (!why.hidden) return; vis?.reveal?.(); why.hidden = false; finish(c); requestAnimationFrame(() => why.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' })); };
    const lead = r.lead?.length ? (r.list ? h('ol', { class: 'kx-clues rl-lead' }, r.lead.map(t => h('li', { html: md(t) }))) : r.lead.map(t => h('p', { class: 'rl-lead', html: md(t) }))) : null;
    let ctl;
    if (r.options) {
      ctl = h('div', { class: 'rl-opts' + (r.options.length === 2 ? ' rl-opts-2' : ''), role: 'group', 'aria-label': 'Answers' });
      r.options.forEach((o, i) => ctl.append(h('button', { class: 'rl-opt', onclick: () => {
        const right = i === r.answer;
        [...ctl.children].forEach((x, j) => { x.disabled = true; x.classList.toggle('rl-ok', j === r.answer); x.classList.toggle('rl-no', j === i && !right); });
        right ? sfx.right() : sfx.wrong(); buzz(right ? 14 : 6); streak(right); show();
      } }, o)));
    } else ctl = h('button', { class: 'rl-btn primary', onclick: e => { e.stopPropagation(); e.currentTarget.remove(); sfx.tap(); show(); } }, icon('bulb'), r.cta || 'Show the answer');
    c.el.append(h('div', { class: 'rl-spark rl-kx rl-scroll' }, kindLine(c), r.title ? h('h2', { class: 'rl-title' + (r.title.length > 90 ? ' long' : '') }, r.title) : null, lead, vis,
      r.q ? h('p', { class: 'rl-qtext' }, r.q) : null, ctl, why));
    c.tap = () => { if (!r.options && why.hidden) { ctl.remove(); show(); } };
  }

  function flashCard(c) {
    const b = c.b, due = B.isDue(B.stateOf(b.id));
    const back = h('div', { class: 'rl-face rl-back', 'aria-hidden': 'true', 'data-nolisten': '' }, h('span', { class: 'rl-face-l' }, 'Answer'), h('p', { html: md(b.c.back) }));
    const flip = h('div', { class: 'rl-flip' }, h('div', { class: 'rl-face rl-front' }, h('span', { class: 'rl-face-l' }, 'Question'), h('p', { html: md(b.c.front) })), back);
    const grade = h('div', { class: 'rl-row rl-grade', hidden: true }, // Play mood grades every card, not only reviews
      h('button', { class: 'rl-btn', onclick: () => { B.forgotBit(b.id); c.graded = true; streak(false); grade.replaceChildren(h('p', { class: 'rl-fine' }, 'No worries, it’s back tomorrow.')); } }, icon('refresh'), 'Forgot'),
      h('button', { class: 'rl-btn primary', onclick: () => { finish(c); c.graded = true; streak(true); grade.replaceChildren(h('p', { class: 'rl-fine' }, 'Remembered. See you later.')); } }, icon('check'), 'Remembered'));
    const flipBtn = h('button', { class: 'rl-btn ghost', onclick: () => turn() }, icon('rotate'), 'Flip');
    c.el.append(h('div', { class: 'rl-cardbox rl-scroll' }, kindLine(c), flip, h('div', { class: 'rl-row' }, flipBtn), grade, b.src ? h('p', { class: 'rl-fine' }, b.src) : null));
    function turn() {
      const on = flip.classList.toggle('flipped'); c.flipped = c.flipped || on;
      back.setAttribute('aria-hidden', String(!on)); on ? back.removeAttribute('data-nolisten') : back.setAttribute('data-nolisten', '');
      if ((due || B.getMood() === 'play') && !c.graded) grade.hidden = false;
      sfx.tap(); buzz(5);
    }
    c.tap = () => turn();
  }

  function videoCard(c) {
    const v = c.b.v, long = (v.mins || 0) > LONG_MINS;
    const poster = `https://i.ytimg.com/vi/${v.yt}/hqdefault.jpg`;
    c.el.prepend(blurBg(c, poster));
    const vbox = h('div', { class: 'rl-vbox' }, img(c, poster, 'rl-poster', ''));
    const shield = h('div', { class: 'rl-shield', 'aria-hidden': 'true' });
    const play = h('div', { class: 'rl-play', 'aria-hidden': 'true' }, icon('player-play'));
    vbox.append(play, shield);
    const scrub = h('div', { class: 'rl-scrub', role: 'slider', 'aria-label': 'Video position', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0', tabindex: '-1' }, h('i'));
    scrub.addEventListener('pointerdown', e => { e.stopPropagation(); if (!yt.dur || yt.c !== c) return; const r = scrub.getBoundingClientRect(); ytCmd('seekTo', [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * yt.dur, true]); });
    c.el.append(...[h('div', { class: 'rl-body rl-vbody' }, vbox), long ? h('div', { class: 'rl-long' }, icon('clock'), `Long video · ${v.mins} min`) : null,
      caption(c, v.title, [[v.by, v.mins ? `${v.mins} min` : ''].filter(Boolean).join(' · '), v.why || (v.about ? `${v.by}: ${v.about}` : '')].filter(Boolean),
        [h('button', { class: 'rl-more rl-watchb', onclick: e => { e.stopPropagation(); openCurrent(); } }, icon('layout-sidebar-right'), 'Watch beside')]), scrub].filter(Boolean));
    c.scrub = scrub; c.vbox = vbox; c.url = `https://www.youtube.com/watch?v=${v.yt}`;
    c.enter = () => { if (sideOn) return; if (!long || c.started) startVideo(c); if (!long && !soundOn && !soundHintShown) { soundHintShown = true; soundChip.hidden = false; } };
    c.leave = () => { if (yt.c === c) ytStop(); soundChip.hidden = true; };
    c.tap = () => { if (sideOn) { openSide(c); return; } if (yt.c === c) toggleSound(); else { c.started = true; soundOn = true; if (RS().sound === 'remember') setRS('lastSound', true); startVideo(c); } };
    c.pause = () => { if (yt.c === c) ytCmd('pauseVideo'); };
    c.resume = () => { if (yt.c === c) ytCmd('playVideo'); };
    c.progress = () => (yt.c === c && yt.dur) ? yt.time / yt.dur : 0;
  }
  function startVideo(c) {
    ytStop();
    const v = c.b.v;
    const q = new URLSearchParams({ enablejsapi: '1', mute: '1', autoplay: '1', playsinline: '1', controls: '0', rel: '0', modestbranding: '1', iv_load_policy: '3', fs: '0', disablekb: '1', origin: location.origin });
    if (v.start) q.set('start', String(v.start));
    if (v.end) q.set('end', String(v.end));
    const f = h('iframe', { class: 'rl-iframe', src: `https://www.youtube-nocookie.com/embed/${v.yt}?${q}`, allow: 'autoplay; encrypted-media; picture-in-picture', title: v.title, tabindex: '-1' });
    Object.assign(yt, { frame: f, c, ready: false, time: 0, dur: 0, state: -1 });
    c.vbox.querySelector('.rl-shield').before(f);
    c.el.classList.add('rl-live');
    let n = 0;
    const hello = () => { try { f.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 'reels', channel: 'widget' }), '*'); } catch { } if (++n > 40 || yt.ready) clearInterval(yt.hello); };
    f.addEventListener('load', () => { clearInterval(yt.hello); n = 0; hello(); yt.hello = setInterval(hello, 250); });
  }
  const onMessage = e => {
    if (!yt.frame || e.source !== yt.frame.contentWindow) return;
    let d; try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
    if (!d || typeof d !== 'object') return;
    if (d.event === 'onReady' || (d.event === 'initialDelivery' && !yt.ready)) {
      yt.ready = true; clearInterval(yt.hello);
      ytCmd('addEventListener', ['onStateChange']);
      if (soundOn) { ytCmd('unMute'); import('../music.js').then(m => m.duck?.(true)).catch(() => { }); } else ytCmd('mute');
      if (yt.rate !== 1) ytCmd('setPlaybackRate', [yt.rate]);
      ytCmd('playVideo');
    }
    const info = d.info && typeof d.info === 'object' ? d.info : null;
    if (info) {
      if (typeof info.currentTime === 'number') yt.time = info.currentTime;
      if (typeof info.duration === 'number' && info.duration > 0) yt.dur = info.duration;
      if (typeof info.playerState === 'number') yt.state = info.playerState;
    }
    if (d.event === 'onStateChange' && typeof d.info === 'number') yt.state = d.info;
    const c = yt.c; if (!c) return;
    c.el.classList.toggle('rl-playing', yt.state === 1);
    if (yt.dur && !c.done && (yt.time / yt.dur >= 0.7 || yt.state === 0)) finish(c);
    if (yt.state === 0) { ytCmd('seekTo', [c.b.v.start || 0, true]); ytCmd('playVideo'); }
  };
  addEventListener('message', onMessage);
  function toggleSound() {
    soundOn = !soundOn; soundChip.hidden = true; soundHintShown = true;
    if (RS().sound === 'remember') setRS('lastSound', soundOn);
    if (yt.c) { ytCmd(soundOn ? 'unMute' : 'mute'); if (soundOn) ytCmd('playVideo'); }
    import('../music.js').then(m => m.duck?.(soundOn && !!yt.c)).catch(() => { });
    flash(soundOn ? 'volume' : 'volume-off');
  }
  const flash = ic => { if (!slots.cur) return; slots.cur.el.querySelector('.rl-flash')?.remove(); const f = h('div', { class: 'rl-flash', 'aria-hidden': 'true' }, icon(ic)); slots.cur.el.append(f); setTimeout(() => f.remove(), 700); };

  function storyCard(c) {
    const x = c.b.x, slides = x.slides || [];
    const pages = [{ cover: true }, ...slides.map(s => ({ s })), ...((x.q || x.why) ? [{ end: true }] : [])];
    let i = 0;
    const bars = h('div', { class: 'rl-bars', 'aria-hidden': 'true' }, pages.map(() => h('i')));
    const area = h('div', { class: 'rl-slide rl-scroll', 'aria-live': 'polite' });
    const answered = { v: null };
    const draw = (dir = 0) => {
      const p = pages[i];
      [...bars.children].forEach((b, k) => b.classList.toggle('on', k <= i));
      if (p.cover) area.replaceChildren(h('p', { class: 'rl-fine' }, x.date || ''), h('h2', { class: 'rl-title' }, x.title), h('p', { class: 'rl-lead', html: md(x.hook || '') }), h('p', { class: 'rl-fine rl-swipe-tip' }, icon('hand-finger'), ' Tap the right side or swipe left for the next slide'));
      else if (p.s) area.replaceChildren(h('h3', { class: 'rl-sh' }, p.s.h), h('p', { html: md(p.s.text) }));
      else {
        const box = [];
        if (x.why) box.push(h('p', { class: 'rl-lead', html: md(x.why) }));
        if (x.q) {
          const opts = h('div', { class: 'rl-opts' });
          (x.options || []).forEach((o, j) => opts.append(h('button', { class: 'rl-opt', disabled: answered.v != null, onclick: () => { answered.v = j; const right = j === x.answer; right ? sfx.right() : sfx.wrong(); buzz(right ? 14 : 6); [...opts.children].forEach((b, k) => { b.disabled = true; b.classList.toggle('rl-ok', k === x.answer); b.classList.toggle('rl-no', k === j && !right); }); finish(c); streak(right); } }, o)));
          if (answered.v != null) [...opts.children].forEach((b, k) => { b.classList.toggle('rl-ok', k === x.answer); b.classList.toggle('rl-no', k === answered.v && k !== x.answer); });
          box.push(h('p', { class: 'rl-qtext' }, x.q), opts);
        }
        if (x.sources?.length) box.push(h('p', { class: 'rl-fine' }, 'Sources: ', x.sources.map((s, k) => [k ? ' · ' : '', h('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.title)])));
        area.replaceChildren(...box);
      }
      area.scrollTop = 0;
      if (dir && !reduced()) area.animate([{ opacity: 0, transform: `translateX(${dir * 24}px)` }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'ease-out' });
    };
    const step = d => { const n = i + d; if (n < 0 || n >= pages.length) return false; i = n; sfx.tap(); buzz(4); draw(d); pageTurned(c); return true; };
    // Read aloud goes through the whole story, page by page, turning the slides as it reads.
    const txt = t => { const d = document.createElement('div'); d.innerHTML = md(t || ''); return d.textContent.replace(/\s+/g, ' ').trim(); };
    const say = (...xs) => xs.map(txt).filter(Boolean).map(t => /[.!?:;]$/.test(t) ? t : t + '.').join(' ');
    c.pages = { count: pages.length, at: () => i,
      text: k => { const p = pages[k]; return p.cover ? say(x.title, x.hook) : p.s ? say(p.s.h, p.s.text) : say(x.why, x.q); },
      go: k => { if (k === i || k < 0 || k >= pages.length) return; const d = k - i; i = k; draw(Math.sign(d)); } };
    c.el.append(h('div', { class: 'rl-story' }, bars, kindLine(c), area, h('div', { class: 'rl-row rl-story-nav' },
      h('button', { class: 'rl-btn ghost', 'aria-label': 'Previous slide', onclick: () => step(-1) }, icon('chevron-left')),
      h('button', { class: 'rl-btn ghost', 'aria-label': 'Next slide', onclick: () => step(1) }, icon('chevron-right')))));
    c.hswipe = d => { step(d); return true; };
    c.tap = (x0, y0, r) => { const fx = (x0 - r.left) / r.width; if (fx > 0.55) step(1); else if (fx < 0.3) step(-1); };
    draw();
  }

  function posterCard(c) {
    const b = c.b, t = b.type;
    const d = t === 'paper' ? { meta: `${b.p.year} · ${b.p.authors}`, title: b.p.title, hook: b.p.hook, href: `#/paper/${b.p.id}`, cta: 'Read and play', ic: 'book' }
      : t === 'case' ? { meta: b.x.date, title: b.x.title, hook: b.x.hook, href: `#/case/${b.x.id}`, cta: store.isDone('inv:' + b.x.id) ? 'Revisit the case' : 'Solve it', ic: 'search' }
        : { meta: b.t.minutes ? `${b.t.minutes} min` : '', title: b.t.title, hook: b.t.hook, href: `#/toy/${b.t.id}`, cta: 'Play', ic: 'player-play' };
    c.el.append(h('div', { class: 'rl-poster-card rl-scroll' }, kindLine(c), h('p', { class: 'rl-fine' }, d.meta || ''), h('h2', { class: 'rl-ptitle' }, d.title), h('p', { class: 'rl-lead', html: md(d.hook || '') }),
      h('a', { class: 'rl-btn primary big', href: d.href, onclick: () => leaveFor(c) }, icon(d.ic), d.cta)));
    c.open = () => { leaveFor(c); location.hash = d.href; };
  }
  // Opening a full page leaves Reels; Back returns here. Only Got it (or finishing the page itself) marks the card.
  const leaveFor = () => { outbound = true; };
  let outbound = false;

  function checkCard(c) {
    const d = todayKey(), n = (store.get().bitsDone || {})[d] || 0;
    const items = (store.get().lastDone || []).filter(x => x[1] === d).map(x => byId.get(x[0])).filter(Boolean).slice(0, 3);
    c.el.append(h('div', { class: 'rl-center rl-scroll' }, h('div', { class: 'rl-glyph' }, icon('flag-3')), h('p', { class: 'rl-kicker' }, 'Checkpoint'),
      h('h2', { class: 'rl-ptitle' }, n === 1 ? '1 thing learned today' : `${n} things learned today`),
      items.length ? h('ul', { class: 'rl-list' }, items.map(b => h('li', {}, icon(ICON[kindOf(b)] || 'point'), h('span', {}, (t => t.length > 110 ? t.slice(0, 106).replace(/\s+\S*$/, '') + '…' : t)(plain(titleOf(b))))))) : h('p', { class: 'rl-lead' }, 'Nothing finished yet. Tap Got it on a card, answer a spark or grade a flashcard and it counts here and in Bits.'),
      gen?.ranOut && !gen.toldRanOut ? h('p', { class: 'rl-note' }, icon('info-circle'), ' You’ve seen everything new for now, so Reels is showing reviews and things you might have missed.') : null,
      h('div', { class: 'rl-row' }, h('button', { class: 'rl-btn primary', onclick: () => go(1) }, icon('arrow-down'), 'Keep going'), h('button', { class: 'rl-btn', onclick: () => exit() }, icon('check'), 'Done for now'))));
    c.enter = () => { if (gen?.ranOut) gen.toldRanOut = true; if (!c.cheered) { c.cheered = true; const r = frame.getBoundingClientRect(); confetti(36, r.left + r.width / 2, r.top + r.height * 0.3); sfx.done(); } };
  }
  function gameCard(c) {
    const [id, ic, title, desc] = c.e.g;
    c.el.append(h('div', { class: 'rl-center rl-scroll' }, h('div', { class: 'rl-glyph' }, icon(ic)), h('p', { class: 'rl-kicker' }, 'Brain gym'), h('h2', { class: 'rl-ptitle' }, title), h('p', { class: 'rl-lead' }, desc),
      h('div', { class: 'rl-row' }, h('a', { class: 'rl-btn primary big', href: `#/brain/${id}`, onclick: () => { outbound = true; } }, icon('player-play'), 'Play'), h('button', { class: 'rl-btn ghost', onclick: () => go(1) }, 'Not now'))));
    c.open = () => { outbound = true; location.hash = `#/brain/${id}`; };
  }
  // Today's Timeline drop, played right in the feed. Its drags stop propagation, so they never scroll the feed.
  function tdropCard(c) {
    const box = h('div', { class: 'rl-center rl-scroll rl-tdrop' });
    c.el.append(box);
    import('./timelinedrop.js').then(m => {
      const el = m.timelineDropCard(() => { tdropDone = true; sess.finished++; });
      box.append(el); c.destroy = () => el.stop?.();
    }).catch(() => box.append(h('p', { class: 'rl-lead' }, 'Timeline drop could not load.')));
  }
  function dailyCard(c) {
    c.el.append(h('div', { class: 'rl-center rl-scroll' }, h('div', { class: 'rl-glyph' }, icon('calendar-star')), h('p', { class: 'rl-kicker' }, 'Daily puzzle'), h('h2', { class: 'rl-ptitle' }, 'Today’s puzzle is ready'), h('p', { class: 'rl-lead' }, 'The same small puzzle on every device today. One try, then share your result.'),
      h('div', { class: 'rl-row' }, h('a', { class: 'rl-btn primary big', href: '#/brain/daily', onclick: () => { outbound = true; } }, icon('player-play'), 'Play today’s puzzle'), h('button', { class: 'rl-btn ghost', onclick: () => go(1) }, 'Later'))));
    c.open = () => { outbound = true; location.hash = '#/brain/daily'; };
  }
  function calmCard(c) {
    const mins = Math.max(1, Math.round(sess.secs / 60));
    c.el.append(h('div', { class: 'rl-center rl-scroll' }, h('div', { class: 'rl-glyph' }, icon('leaf')), h('p', { class: 'rl-kicker' }, `${mins} minutes`), h('h2', { class: 'rl-ptitle' }, 'That’s a good session'),
      h('p', { class: 'rl-lead' }, `${sess.cards} cards, ${sess.finished} finished. Everything you skipped will still be here next time.`),
      h('div', { class: 'rl-row' }, h('button', { class: 'rl-btn primary', onclick: () => exit() }, icon('check'), 'Done for now'), h('button', { class: 'rl-btn', onclick: () => go(1) }, icon('arrow-down'), 'Keep going'))));
  }
  function emptyCard(c) {
    const topics = readTopics(), mood = B.getMood(), seen = gen?.count || 0;
    const [ic, title, lead] = cat === 'review' ? ['mood-happy', seen ? 'Reviews done' : 'Nothing to review', 'Finished cards come back here on a spaced schedule. Check again tomorrow.']
      : cat === 'saved' ? ['bookmark', seen ? 'That’s everything you saved' : 'Nothing saved yet', 'Double-tap any card, or tap the bookmark, to keep it here.']
        : cat !== 'for' ? ['circle-check', seen ? `You’ve seen all of ${catName(cat)}` : `Nothing in ${catName(cat)} right now`, mood || topics.size ? 'This mood or these topics narrow it down. Widen them for more.' : 'New cards arrive every week.']
          : ['mood-empty', 'Nothing here right now', mood || topics.size ? 'Nothing fits this mood and these topics. Widen them to keep going.' : 'New cards arrive every week.'];
    c.el.append(h('div', { class: 'rl-center rl-scroll' }, h('div', { class: 'rl-glyph' }, icon(ic)), h('h2', { class: 'rl-ptitle' }, title), h('p', { class: 'rl-lead' }, lead),
      h('div', { class: 'rl-row' },
        cat !== 'for' ? h('button', { class: 'rl-btn primary', onclick: () => setCat('for') }, icon('sparkles'), 'Back to For you') : null,
        mood && cat !== 'review' && cat !== 'saved' ? h('button', { class: 'rl-btn' + (cat === 'for' ? ' primary' : ''), onclick: () => setMood('') }, icon('x'), 'Clear mood') : null,
        topics.size ? h('button', { class: 'rl-btn', onclick: () => saveTopics(new Set()) }, icon('filter-off'), 'All topics') : null,
        seen ? h('button', { class: 'rl-btn ghost', onclick: () => refresh() }, icon('refresh'), 'Start over') : null)));
  }
  function loadCard(c) { c.el.append(h('div', { class: 'rl-center rl-skel', 'aria-busy': 'true' }, h('i'), h('i'), h('i', { class: 'short' }))); }

  // ----- Finishing -----
  let undoT = 0, undoCtx = null, gotT = 0;
  function snapFor(b) {
    const s = store.get(), d = todayKey();
    return JSON.stringify({ bs: s.bitState?.[b.id] ?? null, bd: s.bitsDone?.[d] ?? null, br: s.bitsReviewed?.[d] ?? null, fd: s.fieldDone?.[d]?.[b.field] ?? null, xp: s.xp, act: s.activity?.[d] ?? null, gh: s.bitsGoalHit?.[d] ?? null, cb: s.comboBest?.[d] ?? null });
  }
  function finish(c, { quiet = false, undoable = false } = {}) {
    const b = c.b; if (!b || c.done) return;
    const s = B.stateOf(b.id); if (s?.done && !B.isDue(s)) { c.done = true; c.el.classList.add('is-done'); drawRail(); return; }
    c.snap = snapFor(b);
    B.completeBit(b.id, true, b.field);
    c.done = true; c.el.classList.add('is-done', 'just-done'); setTimeout(() => c.el.classList.remove('just-done'), 900);
    sess.finished++;
    const now = Date.now(); sess.streak = now - sess.lastAt < 75000 ? sess.streak + 1 : 1; sess.lastAt = now; sess.combo = Math.max(sess.combo, sess.streak);
    if (!quiet) buzz(10);
    if (undoable) {
      undoCtx = c; undoPill.hidden = false; clearTimeout(undoT);
      undoT = setTimeout(() => { undoPill.hidden = true; undoCtx = null; }, 4000);
    }
    drawRail(); paintRing(c);
  }
  function undoFinish(c = undoCtx) {
    if (!c?.snap || !c.done) return;
    const o = JSON.parse(c.snap), d = todayKey(), b = c.b;
    c.snap = null; clearTimeout(gotT);
    if (undoCtx === c) { undoCtx = null; undoPill.hidden = true; clearTimeout(undoT); }
    store.update(s => {
      const set = (obj, k, v) => { if (!obj) return; if (v == null) delete obj[k]; else obj[k] = v; };
      set(s.bitState ||= {}, b.id, o.bs); set(s.bitsDone ||= {}, d, o.bd); set(s.bitsReviewed, d, o.br);
      set(s.fieldDone?.[d], b.field, o.fd); if (s.lastDone?.[0]?.[0] === b.id) s.lastDone.shift();
      s.xp = o.xp; set(s.activity, d, o.act); set(s.bitsGoalHit, d, o.gh); set(s.comboBest, d, o.cb);
    });
    c.done = false; c.el.classList.remove('is-done'); sess.finished = Math.max(0, sess.finished - 1); sess.streak = Math.max(0, sess.streak - 1);
    sfx.tap(); drawRail(); paintRing(c);
  }
  // Got it: the only way a plain card counts as finished. It syncs with Bits (same store), then moves on.
  function gotIt() {
    const c = slots.cur; if (!c?.b) return;
    if (c.done) { if (c.snap) { undoFinish(c); toast('Not finished after all'); } else toast('Already finished'); return; }
    finish(c, { undoable: true });
    sfx.right?.();
    if (!reduced()) gotB.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.28)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' });
    clearTimeout(gotT);
    gotT = setTimeout(() => { if (alive && slots.cur === c && !overlayOpen() && !P) go(1); }, 700);
  }
  const paintRing = c => {
    if (!c?.ring) return;
    c.ring.hidden = !c.done;
    c.ring.classList.toggle('full', !!c.done);
  };

  // ----- Engine: a native scroll-snap feed -----
  // Every entry up to a few cards ahead has a full-height cell in the scroller; only the cells next to the
  // current one hold a card. The browser does the scrolling, so it always follows the finger and never locks.
  // While a scroll is moving, only cheap work happens (which card is current, the rail, the backdrop). Starting a
  // video, marking a card seen and building cards further ahead wait until the scroll has come to rest.
  const cells = [];
  const H = () => stage.clientHeight || innerHeight;
  let settleT = 0, aim = null, aimT = 0, aheadT = 0, entered = null, lastH = 0;
  function layout() {
    let last = pos + 3;
    for (let i = pos; i <= last; i++) { const e = ensure(i); if (stops(e)) { last = e ? i : i - 1; break; } }
    let end = seq.findIndex(stops); if (end < 0) end = seq.length - 1;
    const want = Math.max(0, Math.min(end, Math.max(last, cells.length - 1)));
    while (cells.length <= want) { const cell = h('div', { class: 'rl-cell' }); cells.push(cell); stage.append(cell); }
    while (cells.length > want + 1) cells.pop().remove();
    const lo = Math.max(0, pos - 1), hi = Math.min(want, pos + 2);
    cells.forEach((cell, i) => {
      if (i >= lo && i <= hi) { const c = ctl(i); if (c && cell.firstChild !== c.el) cell.replaceChildren(c.el); }
      else if (cell.firstChild) cell.replaceChildren();
    });
    slots.prev = pos > 0 ? built.get(seq[pos - 1]) || null : null;
    slots.cur = built.get(seq[pos]) || null;
    slots.next = pos + 1 <= want ? built.get(seq[pos + 1]) || null : null;
  }
  // Only the resting card is reachable by keyboard and screen reader. Done at rest, never mid-gesture.
  function markInert() { cells.forEach((cell, i) => { const on = i === pos; if (cell.inert === on) cell.inert = !on; cell.setAttribute('aria-hidden', String(!on)); }); }
  const jump = () => { stage.scrollTop = pos * H(); lastH = H(); };
  function setPos(i) {
    if (i === pos || i < 0 || !cells[i]) return;
    stopListen(); clearTimeout(seenT); clearTimeout(gotT); clearTimeout(upT); upNext.classList.remove('on');
    if (slots.cur) slots.cur.el.style.transform = '';
    pos = i; layout();
    if (entered && entered !== slots.cur) { entered.leave?.(); entered = null; }
    const c = slots.cur; if (c) { paintBackdrop(c); drawRail(); paintDark(c); }
    buzz(6); if (RS().swipeSound) sfx.tap();
  }
  function enterNow() {
    if (entered && entered !== slots.cur) entered.leave?.();
    entered = slots.cur; enterCurrent(); markInert();
  }
  function settle() {
    clearTimeout(settleT);
    const i = Math.max(0, Math.min(cells.length - 1, Math.round(stage.scrollTop / H())));
    if (i !== pos) setPos(i);
    if (aim === pos) aim = null;
    if (slots.cur && entered !== slots.cur) enterNow(); else markInert();
    clearTimeout(aheadT); aheadT = setTimeout(() => { if (alive) prepareAhead(); }, 60);
  }
  const onScroll = () => {
    const i = Math.max(0, Math.min(cells.length - 1, Math.round(stage.scrollTop / H())));
    if (i !== pos) setPos(i);
    clearTimeout(settleT); settleT = setTimeout(settle, 150);
  };
  stage.addEventListener('scroll', onScroll, { passive: true });
  stage.addEventListener('scrollend', () => settle());
  // Buttons, keys, autoplay and the wheel move one card; repeated presses chain smoothly.
  function go(dir) {
    if (!alive) return;
    const to = (aim ?? pos) + dir;
    if (to < 0 || !cells[to]) { nudge(dir); return; }
    aim = to;
    stage.scrollTo({ top: to * H(), behavior: reduced() ? 'auto' : 'smooth' });
    clearTimeout(aimT); aimT = setTimeout(() => { aim = null; }, 1200);
  }
  function nudge(dir) {
    aim = null;
    if (reduced() || !slots.cur) return;
    slots.cur.el.animate([{ transform: 'none' }, { transform: `translate3d(0,${-dir * 22}px,0)` }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
  }
  let seenT = 0;
  function enterCurrent() {
    const c = slots.cur; if (!c) return;
    c.elapsed = 0; c.seenAt = performance.now();
    c.enter?.();
    clearTimeout(seenT);
    if (c.b) seenT = setTimeout(() => { if (slots.cur === c) { B.noteSeen(c.b.id); sess.cards++; } }, 1500);
    else if (c.e.t !== 'load') seenT = setTimeout(() => { if (slots.cur === c) sess.cards++; }, 1500);
    paintBackdrop(c); drawRail(); paintRing(c); fitMore(c); paintDark(c);
    live.textContent = c.el.getAttribute('aria-label') || '';
    readDone = null; autoSpeak(c);
    drawUpNext(); if (pos > 0) hideHint();
    if (sideOn && sideFor !== c) fillSide(c);
    maybeRemind();
  }
  // "Read" only shows when the caption text is longer than the lines it has.
  function fitMore(c) { if (!c?.capMore || !c.txt?.isConnected) return; requestAnimationFrame(() => { c.capMore.hidden = c.txt.scrollHeight <= c.txt.clientHeight + 2 && !c.longRead && B.getMood() !== 'deep'; }); }
  // Over a photo or a video the top bar turns dark glass with white icons, so it never washes out.
  const paintDark = c => wrap.classList.toggle('rl-dark', !!c?.el && (c.el.classList.contains('has-full') || c.b?.type === 'video'));
  function paintBackdrop(c) {
    backdrop.style.setProperty('--hue', c.b ? hueOf(c.b.field) : 'var(--accent)');
    backdrop.style.backgroundImage = c.bgSrc ? `url("${c.bgSrc.replace(/"/g, '%22')}")` : '';
    backdrop.classList.toggle('has-img', !!c.bgSrc);
  }
  function start(keepCurrent) {
    aim = null;
    if (keepCurrent && slots.cur) {
      seq.length = pos + 1;
      gen = makeGen(all, seq.filter(e => e.b).map(e => e.b.id));
      for (const [e, c] of built) if (!seq.includes(e)) { c.el.remove(); c.destroy?.(); built.delete(e); }
      while (cells.length > pos + 1) cells.pop().remove();
      layout(); prepareAhead();
      return;
    }
    gen = makeGen(all);
    entered?.leave?.(); entered = null; ytStop();
    for (const c of built.values()) c.destroy?.();
    built.clear(); seq = []; pos = 0;
    cells.splice(0).forEach(x => x.remove());
    layout(); jump(); enterNow(); prepareAhead();
  }
  function refresh() {
    sfx.tap(); buzz(8);
    start(false);
    if (!reduced()) stage.animate([{ opacity: 0.2, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' });
    toast('Fresh picks');
  }

  // ----- Gestures (vertical scrolling is native; these handle taps, holds, pinches and sideways swipes) -----
  const ptrs = new Map();
  let P = null, lpT = 0, tapT = 0, lastTap = null, lastDrag = 0, holding = false;
  function hold(on) {
    holding = on; wrap.classList.toggle('rl-clean', on);
    if (on) { buzz(10); slots.cur?.pause?.(); } else slots.cur?.resume?.();
  }
  const onDown = e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2) { clearTimeout(lpT); if (P && !P.axis && slots.cur?.pinch) { P = null; slots.cur.pinch(); } return; }
    if (ptrs.size > 2) return;
    const r = stage.getBoundingClientRect(), t = performance.now();
    const inter = !!e.target.closest('button, a, input, select, textarea, audio, label, .rl-scrub, [contenteditable], .td-root');
    if (autoOn && slots.cur) slots.cur.elapsed = Math.min(slots.cur.elapsed, autoSecs(slots.cur) * 0.5);
    P = { id: e.pointerId, type: e.pointerType, x: e.clientX, y: e.clientY, t, dx: 0, dy: 0, axis: null, s: [[t, e.clientX, e.clientY]], edge: e.clientX - r.left < 28, inter, r };
    clearTimeout(lpT);
    if (!inter) lpT = setTimeout(() => { if (P && !P.axis) { P.long = true; hold(true); } }, 480);
  };
  const onMove = e => {
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!P || e.pointerId !== P.id) return;
    const dx = e.clientX - P.x, dy = e.clientY - P.y, t = performance.now();
    P.s.push([t, e.clientX, e.clientY]); while (P.s.length > 2 && t - P.s[0][0] > 100) P.s.shift();
    if (!P.axis) {
      if (Math.hypot(dx, dy) < 9) return;
      clearTimeout(lpT);
      if (P.long) return;
      if (Math.abs(dy) >= Math.abs(dx)) {
        // Touch and pen: the browser scrolls. A mouse drag moves one card on release.
        if (P.type !== 'mouse' || P.inter) { P = null; return; }
        P.axis = 'my';
      } else {
        if (P.inter && !e.target.closest?.('.rl-card')) { P = null; return; }
        P.axis = 'x';
        try { stage.setPointerCapture(e.pointerId); } catch { }
      }
      getSelection()?.removeAllRanges?.();
    }
    if (e.cancelable) e.preventDefault();
    if (P.axis === 'my') { P.dy = dy; return; }
    P.dx = dx;
    const c = slots.cur; if (!c || reduced()) return;
    const k = P.edge && dx > 0 ? 0.6 : 0.22;
    c.el.style.transition = 'none'; c.el.style.transform = `translate3d(${dx * k}px,0,0)`;
  };
  const vel = p => { const a = p.s[0], b = p.s[p.s.length - 1], dt = Math.max(1, b[0] - a[0]); return [(b[1] - a[1]) / dt, (b[2] - a[2]) / dt]; };
  const onUp = e => {
    ptrs.delete(e.pointerId);
    if (!P || e.pointerId !== P.id) return;
    const p = P; P = null; clearTimeout(lpT);
    if (p.long) { hold(false); lastDrag = Date.now(); return; }
    if (!p.axis) { if (!p.inter && e.type === 'pointerup') tap(e.clientX, e.clientY, p.r); return; }
    lastDrag = Date.now();
    const [vx, vy] = vel(p);
    if (p.axis === 'my') { if (e.type === 'pointerup' && (Math.abs(p.dy) > 60 || Math.abs(vy) > 0.4)) go(p.dy < 0 ? 1 : -1); return; }
    const c = slots.cur; if (c) { c.el.style.transition = 'transform 200ms ease'; c.el.style.transform = ''; }
    const far = Math.abs(p.dx) > 70 || Math.abs(vx) > 0.35;
    if (!far || e.type !== 'pointerup') return;
    if (p.edge && p.dx > 0) exit();
    else if (c?.hswipe) c.hswipe(p.dx < 0 ? 1 : -1);
    else if (p.dx < 0) openCurrent();
  };
  function tap(x, y, r) {
    const now = performance.now();
    if (lastTap && now - lastTap.t < 300 && Math.hypot(x - lastTap.x, y - lastTap.y) < 40) { clearTimeout(tapT); lastTap = null; doubleTap(x, y); return; }
    lastTap = { t: now, x, y };
    const c = slots.cur;
    clearTimeout(tapT);
    tapT = setTimeout(() => { lastTap = null; if (slots.cur === c) c?.tap?.(x, y, r); }, 270);
  }
  function doubleTap(x, y) {
    const c = slots.cur; if (!c) return;
    if (c.dbl) { c.dbl(); return; }
    if (!c.b) return;
    const saved = !!(store.get().savedBits || {})[c.b.id];
    if (!saved) toggleSave();
    const r = wrap.getBoundingClientRect();
    const burst = h('div', { class: 'rl-burst', 'aria-hidden': 'true', style: { left: (x - r.left) + 'px', top: (y - r.top) + 'px' } }, icon('bookmark-filled'));
    wrap.append(burst); setTimeout(() => burst.remove(), 800);
    if (saved) buzz(10);
  }
  stage.addEventListener('pointerdown', onDown);
  // Swipes that start on the rail, the top bar or a pill still move the feed: you can scroll from anywhere.
  let F = null;
  frame.addEventListener('pointerdown', e => { if (stage.contains(e.target) || e.target.closest('.rl-cats, .rl-kinds') || (e.pointerType === 'mouse' && e.button !== 0)) return; F = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() }; });
  const onFrameUp = e => {
    if (!F || e.pointerId !== F.id) return;
    const dx = e.clientX - F.x, dy = e.clientY - F.y, dt = performance.now() - F.t; F = null;
    if (e.type === 'pointerup' && Math.abs(dy) > 36 && Math.abs(dy) > Math.abs(dx) * 1.3 && dt < 900) { lastDrag = Date.now(); go(dy < 0 ? 1 : -1); }
  };
  addEventListener('pointerup', onFrameUp); addEventListener('pointercancel', onFrameUp);
  addEventListener('pointermove', onMove, { passive: false });
  addEventListener('pointerup', onUp); addEventListener('pointercancel', onUp);
  stage.addEventListener('contextmenu', e => { if (!e.target.closest('a, img.rl-full-img')) e.preventDefault(); });
  stage.addEventListener('dragstart', e => e.preventDefault());
  wrap.addEventListener('click', e => { if (Date.now() - lastDrag < 350) { e.stopPropagation(); e.preventDefault(); } }, true);

  // Laptop wheel and trackpad: one flick moves one card (touch scrolling stays native). A scrollable panel under
  // the pointer scrolls first.
  const scrollerOf = (el, down) => {
    for (let n = el; n && n !== stage && n !== wrap; n = n.parentElement) {
      if (n.scrollHeight > n.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(n).overflowY)) {
        if (down ? n.scrollTop + n.clientHeight < n.scrollHeight - 1 : n.scrollTop > 0) return n;
      }
    }
    return null;
  };
  // A mouse wheel moves one card per notch (no faster than about three a second, so spinning it keeps going).
  // A trackpad flick moves one card and its inertia tail is ignored, but a new flick (after a pause, or a sudden
  // jump in speed) always moves the next one. Nothing here can stay locked: every lock expires on its own.
  let wheelLock = false, wheelT = 0, wheelAcc = 0, lockAt = 0, lastMag = 0, lastWheel = 0;
  // Only the reel pane moves the reel. With the reader or chat open, a wheel anywhere else (the panes, the gap, the
  // back bar) never changes the card, and a trackpad's momentum that drifts from a pane onto the reel is ignored too.
  let paneWheelAt = 0;
  const onWheel = e => {
    const inPane = e.target.closest?.('.rl-side, .rl-chat, .rl-edge');
    if (inPane || ((sideOn || chatOn) && !frame.contains(e.target))) { paneWheelAt = performance.now(); return; }
    if (performance.now() - paneWheelAt < 350) { paneWheelAt = performance.now(); e.preventDefault(); return; }
    if (e.ctrlKey || overlayOpen() || e.target.closest?.('.rl-sheet, .pop-wrap, .rl-cats, .rl-tune')) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    if (scrollerOf(e.target, e.deltaY > 0)) return;
    e.preventDefault();
    const now = performance.now(), mag = Math.abs(e.deltaY) * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 600 : 1);
    if (!mag) return;
    const mouse = e.deltaMode !== 0 || (Math.abs(e.wheelDeltaY || 0) >= 120 && Math.abs(e.wheelDeltaY) % 120 === 0);
    const gap = now - lastWheel; lastWheel = now;
    if (gap > 300) wheelAcc = 0;
    if (wheelLock) {
      const since = now - lockAt;
      if (gap > 140 || since > 1600 || (mouse && since > 280) || (!mouse && since > 320 && mag > lastMag * 1.8 + 8)) wheelLock = false;
    }
    lastMag = mag;
    clearTimeout(wheelT); wheelT = setTimeout(() => { wheelLock = false; wheelAcc = 0; }, 160);
    if (wheelLock) return;
    wheelAcc += Math.sign(e.deltaY) * mag;
    if (!mouse && Math.abs(wheelAcc) < 18) return;
    wheelLock = true; lockAt = now; go(wheelAcc > 0 ? 1 : -1); wheelAcc = 0;
  };
  wrap.addEventListener('wheel', onWheel, { passive: false });
  // Only real scrolling panes move (the card stack, the reader, the chat). Focusing a field or scrolling an answer into
  // view could otherwise shift the Reels frame itself, or another box that is not meant to scroll, and the whole page slid.
  const pinScroll = e => {
    const n = e.target === document ? null : e.target;
    if (!n || n === stage || !(n.scrollTop || n.scrollLeft)) return;
    if (n !== wrap && /auto|scroll/.test(getComputedStyle(n).overflowY + getComputedStyle(n).overflowX)) return;
    n.scrollTop = 0; n.scrollLeft = 0;
  };
  wrap.addEventListener('scroll', pinScroll, true);

  // Keys: ↓ J Space next · ↑ K previous · S save · M mute · L listen · Enter open · Esc exit
  const overlayOpen = () => !!document.querySelector('.reader, .pop-wrap, .lightbox, .browse, .gchat, .theatre, .rl-sheet, .overlay, .air');
  // The arrow, Page and Space keys belong to whichever pane you last clicked or focused: in the reader or chat they
  // scroll that pane; on the reel they move the card.
  let keysTo = 'reel';
  const claim = e => { if (e.target.closest?.('.rl-side, .rl-chat')) keysTo = 'pane'; else if (frame.contains(e.target) || e.target.closest?.('.rl-edge')) keysTo = 'reel'; };
  wrap.addEventListener('pointerdown', claim, true); wrap.addEventListener('focusin', claim);
  const NAV = new Set(['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', ' ', 'j', 'J', 'k', 'K', 'Home', 'End']);
  const onKey = e => {
    if (!alive || e.ctrlKey || e.metaKey || e.altKey) return;
    if (NAV.has(e.key) && (e.target.closest?.('.rl-side, .rl-chat') || (keysTo === 'pane' && (sideOn || chatOn)))) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable], .td-root')) return;
    if (overlayOpen()) return;
    if (document.querySelector('.gdrawer') && e.key === 'Escape') return;
    const k = e.key, onBtn = e.target.closest?.('button, a');
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (k === 'ArrowDown' || k === 'j' || k === 'J' || (k === ' ' && !onBtn) || k === 'PageDown') { stop(); go(1); }
    else if (k === 'ArrowUp' || k === 'k' || k === 'K' || k === 'PageUp') { stop(); go(-1); }
    else if (k === 's' || k === 'S') { stop(); toggleSave(); }
    else if (k === 'g' || k === 'G') { stop(); gotIt(); }
    else if (k === 'a' || k === 'A') { stop(); toggleAuto(); }
    else if (k === 'm' || k === 'M') { stop(); toggleSound(); }
    else if (k === 'l' || k === 'L') { stop(); toggleListen(); }
    else if (k === 'Enter' && !onBtn) { stop(); openCurrent(); }
    else if (/^[0-9]$/.test(k) && CATS[(+k + 9) % 10]) { stop(); toggleCats(false); setCat(CATS[(+k + 9) % 10][0]); }
    else if (k === '-' && CATS[10]) { stop(); toggleCats(false); setCat(CATS[10][0]); }
    else if (k === 'Escape') { stop(); if (!cats.hidden) toggleCats(false); else if (!dock.hidden) toggleDock(false); else if (chatOn) closeChat(); else if (sideOn) closeSide(); else exit(); }
    else if (k === 'v' || k === 'V') { stop(); toggleVoice(); }
    else if (k === 'r' || k === 'R') { stop(); readCurrent(); } // the reader (and it keeps the app's R shortcut out of Reels)
  };
  addEventListener('keydown', onKey, true);

  // ----- Rail actions -----
  function drawRail() {
    const c = slots.cur, b = c?.b;
    rail.classList.toggle('rl-off', !b);
    [gotB, readB, saveB, listenB, askB, shareB].forEach(x => { x.disabled = !b; });
    const reading = !!(b && sideOn && sideFor === c);
    readB.classList.toggle('on', reading); readB.setAttribute('aria-pressed', String(reading));
    const done = !!c?.done;
    gotB.classList.toggle('on', done); gotB.setAttribute('aria-pressed', String(done));
    gotB.replaceChildren(icon(done ? 'circle-check-filled' : 'circle-check'), h('span', {}, done ? 'Finished. Tap to undo' : 'Got it'));
    gotB.title = done ? (c.snap ? 'Finished. Tap to undo' : 'Finished') : 'Got it (G)';
    const saved = !!(b && (store.get().savedBits || {})[b.id]);
    saveB.classList.toggle('on', saved); saveB.replaceChildren(icon(saved ? 'bookmark-filled' : 'bookmark'), h('span', {}, saved ? 'Saved' : 'Save'));
    saveB.setAttribute('aria-pressed', String(saved));
  }
  function toggleSave() {
    const b = slots.cur?.b; if (!b) return;
    const on = !(store.get().savedBits || {})[b.id];
    store.update(x => { x.savedBits ||= {}; if (on) x.savedBits[b.id] = todayKey(); else delete x.savedBits[b.id]; });
    sfx.tap(); buzz(on ? 12 : 6); drawRail();
    if (on && !reduced()) saveB.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' });
    if (on) toast('Saved'); else { const was = b; toast('Removed from saved', { undo: () => { store.update(x => { (x.savedBits ||= {})[was.id] = todayKey(); }); drawRail(); } }); }
  }
  let listening = false, readDone = null;
  function stopListen() { if (listening) { stopSpeaking(); listening = false; listenB.classList.remove('on'); } }
  function toggleListen() {
    const c = slots.cur; if (!c?.b) return;
    if (listening) { stopListen(); return; }
    speak(c);
  }
  // What read aloud says for a card: a story's current page (it then reads on through the rest), otherwise the card's text.
  const speechText = c => c.pages ? c.pages.text(c.pages.at()) : contentText(c.el);
  function speakPages(c) {
    const k = c.pages.at(), text = c.pages.text(k);
    listening = true; listenB.classList.add('on'); readDone = null;
    readText(text || ' ', { label: c.title || undefined, album: 'Reels', onEnd: why => {
      if (slots.cur !== c || c.pages.at() !== k) return; // you turned the page yourself: that page is being read now
      if (why === 'done' && k + 1 < c.pages.count) { c.pages.go(k + 1); speakPages(c); return; }
      listening = false; listenB.classList.remove('on'); if (why === 'done') readDone = c;
    } });
    return true;
  }
  // Turning a story's page while it is being read (or with read aloud on) reads the new page from its start.
  function pageTurned(c) { if (slots.cur === c && c.pages && (listening || (voiceMode() === 'on' && voiceFits(c)))) speakPages(c); }
  function speak(c) {
    if (c.pages) return speakPages(c);
    const text = contentText(c.el); if (!text.trim()) return false;
    listening = true; listenB.classList.add('on'); readDone = null;
    readText(text, { label: c.title || undefined, album: 'Reels', onEnd: why => { if (slots.cur !== c) return; listening = false; listenB.classList.remove('on'); if (why === 'done') readDone = c; } });
    return true;
  }
  // Read aloud, like sound on a reel: when it is on, every card is read to you as it opens (videos play their own sound).
  // The speaker button in the top bar (or V) mutes and unmutes it; Settings can also hide it.
  const voiceMode = () => RS().readAloud;
  const voiceFits = c => !!c?.b && c.b.type !== 'video' && !['load', 'empty', 'game', 'tdrop', 'daily', 'calm', 'check'].includes(c.e.t);
  function drawVoice() {
    const m = voiceMode();
    voiceB.hidden = m === 'off'; voiceP.hidden = m === 'off';
    voiceB.classList.toggle('on', m === 'on'); voiceB.setAttribute('aria-pressed', String(m === 'on'));
    voiceB.replaceChildren(icon(m === 'on' ? 'volume' : 'volume-off'));
  }
  function toggleVoice() {
    const next = voiceMode() === 'on' ? 'muted' : 'on';
    setRS('readAloud', next); drawVoice(); sfx.tap(); buzz(8);
    if (next === 'on') { toast('Reading every card aloud. Tap the speaker to mute.'); if (voiceFits(slots.cur) && !listening) speak(slots.cur); voiceAhead(); }
    else { stopListen(); toast('Read aloud muted'); }
  }
  function autoSpeak(c) { if (voiceMode() === 'on' && voiceFits(c) && !listening) speak(c); }
  function ask() {
    const c = slots.cur; if (!c?.b) return;
    // Reader open (laptop): Gemini comes up as a chat beside it, context loaded. No reader: the usual pop-up.
    if (sideFits() && sideOn && sideCan(c)) { openChat(c); return; }
    openGeminiSheet(srcFor(c), 'Ask Gemini', { max: isVid(c) ? 16000 : 6000 });
  }
  async function share() {
    const c = slots.cur; if (!c?.b) return;
    const title = c.title || 'Perspicacity', url = c.url || (location.origin + location.pathname + '#/reels');
    try { if (navigator.share) { await navigator.share({ title, text: title, url }); return; } } catch (err) { if (err?.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(`${title}\n${url}`); toast('Link copied'); } catch { toast('Could not share this one'); }
  }
  function openCurrent() {
    const c = slots.cur; if (!c) return;
    if (c.open) { c.open(); return; }
    readCurrent();
  }
  // The Reader button: papers, cases and labs too (their page stays one tap away inside the reader).
  function readCurrent() {
    const c = slots.cur; if (!c) return;
    if (!c.b) { toast('Nothing to read on this card'); return; }
    if (sideFits()) { if (sideOn && sideFor === c && !chatOn) closeSide(); else openSide(c); return; }
    if (c.b.type === 'video') { fullPlayer(c); return; }
    holder.replaceChildren();
    const el = B.render(c.b, () => { const s = B.stateOf(c.b.id); if (s?.done && !B.isDue(s)) { c.done = true; c.el.classList.add('is-done'); paintRing(c); drawRail(); } });
    el.dataset.id = c.b.id; holder.append(el);
    B.openReader(el);
  }
  // ----- Desktop panes -----
  // Reader (text) or watcher (videos) on the right; the reel stays on the left, blurred until you point at it.
  // The full chat adds a third pane: the reel folds into a bar on the far left and the panes share the width.
  let sideOn = false, sideFor = null, sideEl = null, chatOn = false, chatFor = null, chatEl = null;
  const sideFits = () => innerWidth >= 1100 && innerHeight >= 560;
  const sideCan = c => !!c?.b;
  const isVid = c => c?.b?.type === 'video';
  const doneCb = c => () => { const s = B.stateOf(c.b.id); if (s?.done && !B.isDue(s)) { c.done = true; c.el.classList.add('is-done'); paintRing(c); drawRail(); } };
  // What Gemini knows: the card's text, or for a video its title, description and transcript (Gemini watches it once).
  const srcFor = c => {
    if (!isVid(c)) { const el = sideFor === c && sideEl ? sideEl : c.el; return () => contentText(el); }
    const v = c.b.v, meta = `YouTube video: “${v.title}”${v.by ? ` by ${v.by}` : ''}${v.mins ? `, ${v.mins} min` : ''}.${v.why ? ' ' + plain(v.why) : ''}`;
    return async () => {
      if (!geminiKey()) return meta;
      try { return `${meta}\n\nTranscript of the video:\n${await videoTranscript(v)}`; }
      catch { toast('Couldn’t get the transcript, so Gemini knows only the title and description'); return meta; }
    };
  };
  const askOpts = c => ({ inside: true, inline: true, max: isVid(c) ? 16000 : 6000, loading: isVid(c) && !cachedTranscript(c.b.v) ? 'Gemini is watching the video for its transcript…' : 'Reading…', onChat: last => openChat(c, last) });
  function openSide(c, thenAsk) {
    if (!sideOn && yt.c) ytStop(); // the video moves to the watcher, so the reel's own player stops
    sideOn = true; side.hidden = false; wrap.classList.add('rl-side-on'); soundChip.hidden = true;
    if (sideFor !== c) fillSide(c);
    if (thenAsk) sideAsk();
    drawRail();
  }
  function fillSide(c) {
    sideFor = c; sideEl = null; queueMicrotask(drawRail);
    const chatFollows = chatOn && chatFor !== c; // the chat follows the reader to the next card
    if (yt.c) ytStop();
    const vid = isVid(c);
    side.setAttribute('aria-label', vid ? 'Watcher' : 'Reader');
    const tool = (ic, label, fn, cls = '') => h('button', { class: 'btn ghost small rl-side-t ' + cls, 'aria-label': label, title: label, onclick: fn }, icon(ic), h('span', {}, label));
    const head = h('div', { class: 'rl-side-head' },
      h('span', { class: 'rl-side-kicker' }, icon(vid ? 'player-play' : 'book-2'), vid ? 'Watching' : 'Reader'),
      h('span', { class: 'rl-side-keys muted' }, h('kbd', {}, '↑'), h('kbd', {}, '↓'), ' next card (on the reel) · ', h('kbd', {}, 'Esc'), ' close'),
      vid ? tool('arrows-maximize', 'Full screen', () => { closeSide(); fullPlayer(c); }) : tool('volume', 'Listen', () => toggleListen()),
      tool('sparkles', 'Ask Gemini', () => openChat(c), 'rl-side-ask'),
      h('button', { class: 'btn ghost small rl-side-x', 'aria-label': 'Close', title: 'Close (Esc)', onclick: () => closeSide() }, icon('x')));
    const body = h('div', { class: 'rl-side-body' });
    if (vid) body.append(watcher(c));
    else if (sideCan(c)) {
      sideEl = B.render(c.b, doneCb(c));
      sideEl.dataset.id = c.b.id; sideEl.classList.add('open', 'in-side');
      body.append(sideEl);
    } else {
      body.append(h('div', { class: 'rl-side-empty' }, icon('arrows-vertical'), h('p', {}, 'Nothing to read on this card.'), h('p', { class: 'muted small' }, 'Move on to the next one and it opens here.')));
    }
    side.replaceChildren(head, body);
    head.querySelectorAll('.rl-side-t').forEach(b => { b.disabled = !vid && !sideEl; });
    if (!reduced()) body.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' });
    if (chatFollows) { if (sideCan(c) && (vid || sideEl)) openChat(c); else closeChat(); }
  }
  // The watcher: the video plays here with its own controls (not full screen), with its details and actions under it.
  function watcher(c) {
    const v = c.b.v;
    const q = new URLSearchParams({ autoplay: '1', playsinline: '1', rel: '0', modestbranding: '1', iv_load_policy: '3', origin: location.origin });
    if (v.start) q.set('start', String(v.start));
    if (v.end) q.set('end', String(v.end));
    const frameEl = h('iframe', { class: 'rl-watch-frame', src: `https://www.youtube-nocookie.com/embed/${v.yt}?${q}`, allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', allowfullscreen: '', title: v.title });
    const got = h('button', { class: 'btn' + (c.done ? '' : ' primary'), onclick: () => { if (!c.done) { finish(c, { undoable: true }); sfx.right?.(); } got.replaceChildren(icon('circle-check-filled'), 'Watched'); got.classList.remove('primary'); } }, icon(c.done ? 'circle-check-filled' : 'circle-check'), c.done ? 'Watched' : 'Got it');
    return h('div', { class: 'rl-watch' },
      h('div', { class: 'rl-watch-v' }, frameEl),
      h('div', { class: 'rl-watch-meta' },
        h('p', { class: 'rl-watch-kind' }, icon('player-play'), labelOf(c.b), fieldName(c.b.field) ? ' · ' + fieldName(c.b.field) : '', v.mins ? ` · ${v.mins} min` : ''),
        h('h2', { class: 'rl-watch-title' }, v.title),
        v.by ? h('p', { class: 'muted' }, v.by) : null,
        v.why ? h('p', { class: 'rl-watch-why', html: md(v.why) }) : v.about ? h('p', { class: 'rl-watch-why' }, h('strong', {}, v.by), ' · ', v.about) : null,
        h('div', { class: 'row rl-watch-acts' }, got,
          h('button', { class: 'btn ghost', onclick: () => { closeSide(); fullPlayer(c); } }, icon('arrows-maximize'), 'Full screen'),
          h('a', { class: 'btn ghost', href: c.url, target: '_blank', rel: 'noopener' }, icon('brand-youtube'), 'YouTube'))));
  }
  // Gemini opens inside the pane, right under the text or video, so reading and asking stay in one place.
  function sideAsk() {
    const c = sideFor; if (!c || (!sideEl && !isVid(c))) return;
    const body = side.querySelector('.rl-side-body');
    const card = toggleInline(body, srcFor(c), askOpts(c));
    if (card) setTimeout(() => { card.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' }); card.querySelector('textarea, input')?.focus({ preventScroll: true }); }, 60);
  }
  // The full chat, as a third pane. It keeps its conversation while it is about the same card.
  function openChat(c = sideFor, seed = null) {
    if (!c?.b) return;
    if (!sideOn || sideFor !== c) openSide(c);
    if (!chatEl || chatFor !== c || seed) {
      chatFor = c;
      const pane = chatPane({ src: srcFor(c), seed, title: 'Gemini', about: c.title || labelOf(c.b), max: isVid(c) ? 16000 : 6000, loading: isVid(c) && !cachedTranscript(c.b.v) ? 'Watching the video for its transcript…' : 'Reading the card…', onClose: () => closeChat() });
      chatEl = pane.el; chatSide.replaceChildren(chatEl); pane.focus();
    } else setTimeout(() => chatEl.querySelector('textarea')?.focus({ preventScroll: true }), 60);
    chatOn = true; chatSide.hidden = false; edgeBar.hidden = false; wrap.classList.add('rl-chat-on');
    side.querySelector(':scope .rl-side-body > .gem-inline')?.remove();
  }
  function closeChat() {
    if (!chatOn) return;
    chatOn = false; wrap.classList.remove('rl-chat-on');
    chatSide.hidden = true; edgeBar.hidden = true;
  }
  function closeSide() {
    if (!sideOn) return;
    closeChat(); chatEl = null; chatFor = null; chatSide.replaceChildren();
    sideOn = false; sideFor = null; sideEl = null;
    wrap.classList.remove('rl-side-on');
    side.hidden = true; side.replaceChildren();
    if (isVid(slots.cur)) slots.cur.enter?.(); // the reel's video picks up again
    drawRail();
  }
  const onSideResize = () => { if (sideOn && !sideFits()) closeSide(); };
  // The app's own dock slides in from the left edge on a laptop (js/edgedock.js); leaving through it keeps your place, like the Reels dock.
  const viaDock = e => { if (e.target.closest?.('.tabbar a')) outbound = true; };
  document.addEventListener('click', viaDock, true);
  addEventListener('resize', onSideResize);

  async function fullPlayer(c) {
    ytStop();
    const { openPlayer } = await import('../player.js');
    openPlayer([c.b.v], 0, { title: 'Reels', onWatched: () => finish(c) });
  }
  const openZoom = c => { if (c.zoom?.length) { c.pause?.(); openLightbox(c.zoom, 0); } };
  function openMore() {
    const c = slots.cur, b = c?.b;
    const item = (ic, label, fn) => h('button', { class: 'menu-item', onclick: () => { close(); fn(); } }, icon(ic), h('span', {}, label));
    const off = b && !!B.stateOf(b.id)?.noReview;
    const isVid = b?.type === 'video';
    const speed = isVid ? h('div', { class: 'menu-row', role: 'group', 'aria-label': 'Speed' }, h('span', { class: 'menu-label' }, 'Speed'),
      ...[1, 1.25, 1.5, 2].map(r => h('button', { class: 'btn small ' + (yt.rate === r ? 'primary' : 'ghost'), 'aria-pressed': String(yt.rate === r), onclick: () => { yt.rate = r; ytCmd('setPlaybackRate', [r]); close(); toast(`Speed ${r}×`); } }, r + '×'))) : null;
    const body = h('div', { class: 'menu-body' },
      c?.title ? h('p', { class: 'sheet-title' }, c.title.length > 90 ? c.title.slice(0, 88) + '…' : c.title) : null,
      speed,
      isVid ? item('player-play', 'Watch in the full player', () => fullPlayer(c)) : null,
      b ? item(off ? 'repeat' : 'eye-off', off ? 'Review it after all' : 'Don’t review', () => { B.setNoReview(b.id, !off); if (!off) { c.done = true; c.el.classList.add('is-done'); } toast(off ? 'It will come back for review' : 'Won’t come back for review'); drawRail(); }) : null,
      b ? item(['paper', 'case', 'toy'].includes(b.type) ? 'external-link' : 'arrows-maximize', ['paper', 'case', 'toy'].includes(b.type) ? 'Open the full page' : 'Open in reader', () => openCurrent()) : null,
      b ? item('flag', 'Report', () => report(c)) : null,
      item('refresh', 'New picks', () => refresh()),
      item('filter', 'Topics', () => openTopics()),
      item('mood-smile', 'Mood', () => openMood()));
    const close = B.popSheet(moreB, body, 'More actions');
  }
  function report(c) {
    const id = c.b.id, key = id.startsWith('gn:') ? 'pp.flagged' : 'pp.reels.hidden';
    try { const f = JSON.parse(localStorage.getItem(key) || '[]'); if (!f.includes(id)) f.push(id); localStorage.setItem(key, JSON.stringify(f)); } catch { }
    toast('Thanks. You won’t see this one again.');
    go(1);
  }

  // ----- Mood and topics -----
  const MOODS = [['', 'arrows-shuffle', 'Mixed', 'A bit of everything, picked for variety'], ['quick', 'bolt', 'Quick', 'Only short cards: sparks, flashcards, moments, words and videos under 5 minutes. Questions pop up fast'], ['deep', 'book-2', 'Deep', 'Stories, papers, cases and rabbit holes. More text on every card, a calmer page, no games'], ['play', 'puzzle', 'Play', 'Quizzes and flashcards to grade, a brain game every few cards and Timeline drop. Keep your streak going']];
  const drawMood = () => { drawHud(); const m = MOODS.find(x => x[0] === B.getMood()) || MOODS[0]; moodBtn.replaceChildren(icon(m[1]), h('span', {}, m[2]), icon('chevron-down')); moodBtn.setAttribute('aria-label', `Mood: ${m[2]}. Change mood`); };
  function openMood() {
    const cur = B.getMood();
    const body = h('div', { class: 'menu-body' }, ...MOODS.map(([k, ic, label, tip]) => h('button', { class: 'menu-item' + (k === cur ? ' on' : ''), 'aria-pressed': String(k === cur), onclick: () => { close(); setMood(k); } }, icon(ic), h('span', {}, label, h('small', { class: 'muted rl-tip' }, tip)))));
    const close = B.popSheet(moodBtn, body, 'Mood');
  }
  function setMood(m) {
    if (m === B.getMood()) return;
    B.setSharedMood(m); drawMood(); sfx.tap();
    start(false);
    const x = MOODS.find(y => y[0] === m) || MOODS[0];
    showSplash(x[1], x[2], x[3], gen?.total);
  }
  // A short full-screen title when the feed changes, so a mood or category switch feels like a real change.
  let splashT = 0;
  function showSplash(ic, title, sub, n) {
    splash.replaceChildren(h('div', { class: 'rl-splash-box' }, icon(ic), h('strong', {}, title), sub ? h('span', {}, sub) : null, n != null ? h('small', {}, n ? `${n} card${n === 1 ? '' : 's'} in this mix` : 'Nothing fits yet') : null));
    splash.hidden = false; splash.classList.remove('out'); void splash.offsetWidth; splash.classList.add('in');
    clearTimeout(splashT); splashT = setTimeout(() => { splash.classList.add('out'); splashT = setTimeout(() => { splash.hidden = true; }, 260); }, reduced() ? 900 : 1300);
  }
  // ----- Categories (same as Bits) -----
  const catBtns = {};
  // Centre a chip by scrolling only the chip strip. scrollIntoView would also scroll the reels frame sideways
  // when the chip is at the end of the strip (AI-made), leaving the screen shifted with a gap on the right.
  const centreCat = () => drawPick();
  function drawCats() {
    cats.replaceChildren(...CATS.map(([k, ic, label], i) => (catBtns[k] = h('button', { class: 'rl-cat' + (k === cat ? ' on' : ''), role: 'tab', 'aria-selected': String(k === cat), onclick: () => { toggleCats(false); setCat(k); } }, icon(ic), h('span', {}, label), h('b', { class: 'rl-cat-n', hidden: true }), h('kbd', { class: 'rl-cat-k' }, i < 10 ? String((i + 1) % 10) : '−')))));
    countCats(); drawKinds();
    requestAnimationFrame(() => { centreCat(cat, false); edges(); });
  }
  function countCats() {
    if (!all.length) return;
    const due = all.filter(b => B.isDue(B.stateOf(b.id))).length, saved = Object.keys(store.get().savedBits || {}).length;
    for (const [k, n] of [['review', due], ['saved', saved]]) { const el = catBtns[k]?.querySelector('.rl-cat-n'); if (el) { el.hidden = !n; el.textContent = n > 99 ? '99+' : String(n); } }
  }
  function setCat(k) {
    if (k === cat) { centreCat(k, true); return; }
    cat = k; localStorage.setItem('pp.reels.cat', k); sfx.tap(); buzz(6); drawKinds();
    for (const [x, b] of Object.entries(catBtns)) { b.classList.toggle('on', x === k); b.setAttribute('aria-selected', String(x === k)); }
    centreCat(k, true);
    start(false);
    const c = CATS.find(x => x[0] === k);
    showSplash(c[1], c[2], k === 'review' ? 'Cards due again, on a spaced schedule' : k === 'saved' ? 'Everything you kept' : k === 'for' ? 'A mix picked for you' : null, gen?.total);
  }
  // ----- Play mood: answers in a row -----
  function streak(right) {
    if (B.getMood() !== 'play') return;
    sess.hot = right ? sess.hot + 1 : 0; sess.hotBest = Math.max(sess.hotBest, sess.hot);
    drawHud();
    if (right && sess.hot >= 3 && sess.hot % 3 === 0 && !reduced()) { const r = hud.getBoundingClientRect(); confetti(24, r.left + r.width / 2, r.top + r.height); sfx.level?.(); }
  }
  function drawHud() {
    const on = B.getMood() === 'play';
    hud.hidden = !on; wrap.dataset.mood = B.getMood() || 'mixed';
    hud.querySelector('b').textContent = String(sess.hot);
    hud.classList.toggle('hot', sess.hot >= 3);
    hud.title = `Answers in a row: ${sess.hot}. Best this session: ${sess.hotBest}`;
  }
  function saveTopics(set) {
    localStorage.setItem('pp.topics', JSON.stringify([...set]));
    try { B.setSharedTopics?.([...set]); } catch { }
    drawTopicsB();
    start(seq[pos]?.t === 'bit');
  }
  function openTopics() {
    document.querySelector('.rl-sheet')?.remove();
    const sel = readTopics(), list = h('div', { class: 'rl-topics' });
    const draw = () => list.replaceChildren(
      h('button', { class: 'rl-topic' + (!sel.size ? ' on' : ''), 'aria-pressed': String(!sel.size), onclick: () => { sel.clear(); draw(); } }, icon('world'), 'All topics'),
      ...Object.entries(FIELDS).map(([f, v]) => h('button', { class: 'rl-topic' + (sel.has(f) ? ' on' : ''), style: { '--hue': v.hue }, 'aria-pressed': String(sel.has(f)), onclick: () => { sel.has(f) ? sel.delete(f) : sel.add(f); sfx.tap(); draw(); } }, icon(v.icon), v.name)));
    const close = save => { sheet.remove(); removeEventListener('keydown', esc, true); if (save) saveTopics(sel); };
    const esc = e => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(true); } };
    const sheet = h('div', { class: 'rl-sheet', role: 'dialog', 'aria-label': 'Topics', onclick: e => { if (e.target === sheet) close(true); } },
      h('div', { class: 'rl-sheet-box' }, h('div', { class: 'rl-sheet-head' }, h('strong', {}, 'Topics'), h('span', { class: 'rl-fine' }, 'Shared with Bits'), h('button', { class: 'rl-btn primary', onclick: () => close(true) }, 'Done')), list));
    wrap.append(sheet); draw(); addEventListener('keydown', esc, true);
    sheet.querySelector('button')?.focus({ preventScroll: true });
  }

  // ----- Ticker: progress strip, auto-finish, session time, reminder -----
  let raf = 0, lastNow = performance.now(), saveAt = Date.now(), nextRemind = (RS().reminder || 0) * 60;
  const kbdInside = () => { const a = document.activeElement; return !!(a && slots.cur?.el.contains(a) && a.matches?.(':focus-visible')); };
  const paused = () => holding || sideOn || document.hidden || overlayOpen() || !!document.querySelector('.gdrawer') || kbdInside();
  function tick(now) {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.5, (now - lastNow) / 1000); lastNow = now;
    const c = slots.cur; if (!c) return;
    const stopped = paused();
    if (!stopped) { c.elapsed += dt; if (c.e.t !== 'load') sess.secs += dt; }
    let p = c.progress ? c.progress() : 0;
    if (autoOn && !stopped && !P && seq[pos]?.t !== 'load' && seq[pos]?.t !== 'empty' && c.e.t !== 'game' && c.e.t !== 'tdrop' && c.e.t !== 'daily') {
      const need = autoSecs(c);
      let q = c.progress && c.b?.type === 'video' ? Math.max(c.progress(), c.elapsed / need) : c.elapsed / need;
      // While a card is being read aloud, autoplay waits for the voice, then moves on a moment after it ends.
      if (listening) q = Math.min(q, 0.97);
      else if (readDone === c) { c.elapsed = Math.max(c.elapsed, need - 1.2); readDone = null; q = c.elapsed / need; }
      p = Math.min(1, q);
      if (q >= 1 && aim == null && cells[pos + 1]) { c.elapsed = 0; go(1); }
    }
    strip.firstChild.style.transform = `scaleX(${(c.done && !c.progress && !autoOn ? 1 : p).toFixed(4)})`;
    if (c.vbox && c.scrub) c.scrub.firstChild.style.transform = `scaleX(${p.toFixed(4)})`;
    if (Date.now() - saveAt > 20000) { saveAt = Date.now(); saveSession(); }
  }
  // Autoplay (lean back): each card stays for its reading time, then the feed moves on. It never marks anything finished.
  let autoOn = !!RS().autoScroll;
  const autoSecs = c => {
    if (c.b?.type === 'video') return Math.min(600, Math.max(20, (c.b.v?.mins || 3) * 60));
    if (!c.b) return 7;
    const base = Math.max(7, Math.min(45, B.estSecs(c.b) || 10));
    return B.getMood() === 'deep' ? base * 1.6 : B.getMood() === 'quick' ? base * 0.8 : base;
  };
  function drawAuto() {
    autoB.classList.toggle('on', autoOn); autoB.setAttribute('aria-pressed', String(autoOn)); autoB.replaceChildren(icon(autoOn ? 'player-pause' : 'player-track-next')); wrap.classList.toggle('rl-autoplay', autoOn);
    playB.classList.toggle('on', autoOn); playB.setAttribute('aria-pressed', String(autoOn));
    playB.replaceChildren(icon(autoOn ? 'player-pause-filled' : 'player-play-filled'), h('span', {}, autoOn ? 'Playing' : 'Keep playing'));
    playB.title = playB.ariaLabel = autoOn ? 'Playing hands-free. Tap anywhere to stop (A)' : 'Keep playing: hands-free, until you tap (A)';
  }
  function toggleAuto(on = !autoOn, quiet) {
    if (on === autoOn) return;
    autoOn = on; setRS('autoScroll', autoOn); drawAuto(); sfx.tap(); buzz(8);
    if (slots.cur) slots.cur.elapsed = 0;
    if (!quiet) toast(autoOn ? 'Playing hands-free. Tap anywhere, scroll or press a key to stop.' : 'Stopped. Tap Keep playing to go on.');
  }
  // Any touch, click, scroll or key (other than the play button and A) stops hands-free play.
  const interrupt = e => {
    if (!autoOn || !alive) return;
    if (e.type === 'keydown' && (e.key === 'a' || e.key === 'A' || ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key))) return;
    if (e.target?.closest?.('.rl-keep, .rl-auto')) return;
    toggleAuto(false);
  };
  wrap.addEventListener('pointerdown', interrupt, true); wrap.addEventListener('wheel', interrupt, { capture: true, passive: true });
  addEventListener('keydown', interrupt, true);
  function maybeRemind() {
    const r = RS().reminder || 0;
    if (!r || sess.secs < nextRemind || !gen) return;
    nextRemind = sess.secs + r * 60;
    const e = { t: 'calm' };
    seq.splice(pos + 1, 0, e);
    cells.slice(pos + 1).forEach(x => x.replaceChildren());
    layout(); prepareAhead();
  }
  raf = requestAnimationFrame(tick);
  const onVis = () => { if (document.hidden) { slots.cur?.pause?.(); saveSession(); } else slots.cur?.resume?.(); };
  document.addEventListener('visibilitychange', onVis);
  // Only a real size change re-aligns the feed (phones fire resize while their toolbars move; that must never stop a scroll).
  const onResize = () => { edges(); if (Math.abs(H() - lastH) > 1) { lastH = H(); stage.scrollTop = pos * lastH; } };
  addEventListener('resize', onResize);
  const offStore = store.onChange(() => { if (alive) { drawRail(); countCats(); drawDashes(); } });

  function drawDashes() {
    const g = Math.max(1, Math.min(30, B.goalOf())), n = (store.get().bitsDone || {})[todayKey()] || 0;
    if (dashes.childElementCount !== g) dashes.replaceChildren(...Array.from({ length: g }, () => h('i')));
    [...dashes.children].forEach((d, i) => { const on = i < n; if (on && !d.classList.contains('on') && dashes.dataset.n && i >= +dashes.dataset.n) d.classList.add('pop'); d.classList.toggle('on', on); });
    dashes.dataset.n = String(n); dashes.classList.toggle('full', n >= g);
  }
  let upT = 0;
  function drawUpNext() {
    clearTimeout(upT); upNext.classList.remove('on');
    const n = slots.next; if (!n || n.e.t === 'load') return;
    const label = n.title || n.label; if (!label) return;
    upT = setTimeout(() => {
      if (!alive || slots.next !== n) return;
      upNext.replaceChildren(icon('chevron-up'), h('span', {}, 'Up next · ' + label));
      if (n.b) upNext.style.setProperty('--hue', n.el.style.getPropertyValue('--hue') || 'var(--accent)');
      upNext.classList.add('on');
    }, 4500);
  }
  function hideHint() { if (!swipeHint.hidden) { swipeHint.classList.add('out'); setTimeout(() => { swipeHint.hidden = true; }, 300); } }

  // ----- Exit -----
  function exit() {
    const target = from || '#/';
    if (!alive) { wrap.remove(); document.body.classList.remove('reels-on'); if (/^#\/reels/.test(location.hash)) location.hash = target; return; }
    // Going back keeps the history tidy, but some phones ignore it (installed apps, history the page added itself).
    // If Reels is still open a moment later, go straight to where you came from.
    if (prevEntryHash() === target) { history.back(); setTimeout(() => { if (alive && /^#\/reels/.test(location.hash)) location.hash = target; }, 350); }
    else location.hash = target;
  }

  // ----- Boot -----
  drawMood(); drawCats(); drawAuto(); drawVoice(); drawDashes(); drawTopicsB();
  if (resumed && resumed.gen && resumed.seq?.length) {
    layout(); jump(); enterNow(); prepareAhead();
  } else {
    layout(); drawRail();
    try {
      const pool = await B.bitsPool();
      if (!alive) return () => { };
      all = pool.slice(); all.forEach(b => byId.set(b.id, b));
      start(false); countCats();
    } catch (err) { console.error(err); toast('Reels could not load. Check your connection.'); }
    if (!localStorage.getItem('pp.reelsTip')) {
      localStorage.setItem('pp.reelsTip', '1');
      if (matchMedia('(pointer: coarse)').matches) { setTimeout(() => { if (alive && pos === 0) { swipeHint.hidden = false; setTimeout(hideHint, 5000); } }, 900); setTimeout(() => alive && toast('Double-tap a card to save it'), 7000); }
      else setTimeout(() => alive && toast('↓ or Space for the next card, S to save, Esc to leave'), 900);
    }
  }
  // Today's Wikipedia picks and On this day arrive from the network; they join the queue when ready.
  B.extras().then(xs => {
    if (!alive || !gen || !xs?.length || gen.simple) { if (xs?.length) xs.forEach(b => { if (!byId.has(b.id)) { byId.set(b.id, b); all.push(b); } }); return; }
    const fresh = xs.filter(b => !byId.has(b.id));
    fresh.forEach(b => { byId.set(b.id, b); all.push(b); });
    const add = fresh.filter(b => gen.ok(b) && (b.type === 'otd' || b.type === 'quake' || isImg(b) || b.a?.kind === 'Featured article' || b.a?.kind === 'Picture of the day') && !B.stateOf(b.id)?.done);
    add.forEach(b => gen.fresh.splice(Math.min(gen.fresh.length, 2 + Math.floor(Math.random() * 12)), 0, b));
  }).catch(() => { });
  setTimeout(() => wrap.focus?.({ preventScroll: true }), 0);
  wrap.tabIndex = -1;

  // Leaving must always work: whatever fails while tidying up, the Reels layer is removed at the end.
  // (A failure here used to leave a dead Reels layer on top: Close did nothing and the links changed the page beneath it.)
  return () => {
    alive = false;
    const safe = f => { try { f(); } catch (err) { console.warn('Reels cleanup', err); } };
    try {
    safe(saveSession);
    resume = { all, gen, seq, pos, from, t: Date.now(), out: outbound, cat };
    cancelAnimationFrame(raf); clearTimeout(settleT); clearTimeout(aheadT); clearTimeout(aimT); clearTimeout(splashT); clearTimeout(gotT); clearTimeout(seenT); clearTimeout(lpT); clearTimeout(tapT); clearTimeout(undoT); clearTimeout(wheelT); clearTimeout(upT); removeEventListener('pointerdown', tuneAway, true); removeEventListener('pointerdown', dockAway, true); removeEventListener('pointerdown', catsAway, true); removeEventListener('resize', onSideResize); removeEventListener('keydown', interrupt, true); document.removeEventListener('click', viaDock, true);
    removeEventListener('message', onMessage); removeEventListener('keydown', onKey, true);
    removeEventListener('pointermove', onMove); removeEventListener('pointerup', onFrameUp); removeEventListener('pointercancel', onFrameUp); removeEventListener('pointerup', onUp); removeEventListener('pointercancel', onUp);
    removeEventListener('resize', onResize); document.removeEventListener('visibilitychange', onVis); offStore();
    safe(() => slots.cur?.leave?.()); safe(ytStop); safe(stopListen);
    for (const c of built.values()) safe(() => c.destroy?.());
    built.clear();
    safe(() => document.querySelector('.pop-wrap')?._close?.());
    safe(() => document.querySelector('.reader')?.querySelector('.reader-x')?.click());
    } finally {
      wrap.remove(); document.body.classList.remove('reels-on'); root.classList.remove('reels-host');
    }
  };
}

// ---------- Settings: the Reels section ----------
export function reelsSettings() {
  const r = RS(), s = store.get().settings;
  const row = (label, hint, ctl) => h(ctl.type === 'checkbox' ? 'label' : 'div', { class: 'set-row' }, h('div', {}, h('div', {}, label), hint ? h('div', { class: 'muted small' }, hint) : null), ctl);
  const sel = (label, cur, opts, fn) => h('select', { 'aria-label': label, onchange: e => fn(e.target.value) }, opts.map(([v, t]) => h('option', { value: v, selected: String(cur) === String(v) }, t)));
  const cb = (label, on, fn) => h('input', { type: 'checkbox', role: 'switch', 'aria-label': label, checked: !!on, onchange: e => fn(e.target.checked) });
  return h('section', { class: 'card stack settings reels-settings' }, h('h2', {}, 'Reels'),
    row('Start the app in', 'What opens when you launch Perspicacity', sel('Start the app in', s.startIn || 'today', [['today', 'Today'], ['bits', 'Bits'], ['reels', 'Reels']], v => store.update(x => { x.settings.startIn = v; }))),
    row('Video sound', 'Videos play muted until you tap for sound', sel('Video sound', r.sound, [['muted', 'Start muted'], ['remember', 'Remember my choice']], v => setRS('sound', v))),
    row('Read aloud', 'Reads each card to you as it opens, like sound on a reel. It starts on every time you open Reels; the speaker in the top bar (or V) mutes it for that visit.', sel('Read aloud', r.readAloud === 'off' ? 'off' : 'on', [['on', 'On when Reels opens'], ['off', 'Off (hide the speaker)']], v => setRS('readAloud', v))),
    row('Reading voice', 'Studio (Gemini) or device voice, used by every read-aloud button', voiceChip({ cls: 'btn small' })),
    row('Swipe sound', 'A soft tick for each card (needs Sounds on)', cb('Swipe sound', r.swipeSound, v => setRS('swipeSound', v))),
    row('Session reminder', 'A calm “that’s a good session” card after a while', sel('Session reminder', r.reminder, [[0, 'Off'], [10, '10 min'], [20, '20 min'], [30, '30 min']], v => setRS('reminder', +v))),
    row('Checkpoint cards', 'Every 10 cards, a look at what you learned today', cb('Checkpoint cards', r.checkpoints, v => setRS('checkpoints', v))));
}
