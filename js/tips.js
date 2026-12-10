// Discovery tips: the first time someone opens a screen, a few small bubbles point at its main buttons and say what they do.
// One tour per screen, shown once (seen ids live in localStorage pp.tipsSeen). Settings can turn tips off or show them again.
// showTip(id, el, {title, text}) shows a single tip for a button that appears later (the incident hint, for example).
import { h, icon } from './util.js';
import { store } from './store.js';

const SEEN = 'pp.tipsSeen';
const seen = () => { try { return new Set(JSON.parse(localStorage.getItem(SEEN) || '[]')); } catch { return new Set(); } };
const markSeen = id => { const s = seen(); s.add(id); localStorage.setItem(SEEN, JSON.stringify([...s])); };
export const tipsOff = () => store.get().settings?.tips === false;
export function resetTips() { localStorage.removeItem(SEEN); }

const byText = (sel, re) => () => [...document.querySelectorAll(sel)].find(e => re.test(e.textContent.trim()));

// Each tour: the route it belongs to and its steps. A step whose button is missing or hidden is skipped.
const TOURS = [
  { id: 'today', re: /^\/?$/, steps: [
    { sel: '.tabbar', title: 'Getting around', text: '**Today** is your plan for the day. **Bits** is a feed of short things to read. **Reels** shows one card at a time, full screen. **Learn** holds papers, investigations and study tracks. **Play** has games and hands-on labs. **You** shows your progress.' },
    { sel: '#dice', title: 'Surprise me', text: 'Not sure what to do? This opens something random: a story, a game, a lab or a case.' },
    { sel: '#gem-top', title: 'Ask Gemini', text: 'Ask a question about anything you are reading and get a plain answer. It needs a free Gemini key, which this button walks you through.' },
    { sel: '#look-top', title: 'Change the look', text: 'Pick colours and a theme you like.' },
    { sel: '.today-aside', title: 'Your day', text: 'What is left to do today, and how your week is going.' },
  ] },
  { id: 'bits', re: /^\/bits$/, steps: [
    { sel: '.bits-modes', title: 'Your feeds', text: '**For you** mixes everything. **Fresh** is what is new today. **Review** brings back things you have seen, so they stick. **Saved** is what you bookmarked.' },
    { sel: '.mood-seg', title: 'Mood', text: 'Pick what you are in the mood for: quick bites, one longer read, or something to play.' },
    { sel: '.topic-btn', title: 'Topics', text: 'Only show the subjects you care about, such as security, AI or history.' },
    { sel: '.goal-ring', title: 'Daily goal', text: 'Fills up as you finish bits. Tap it to change how many you aim for each day.' },
    { sel: '.bits-reader-btn', title: 'Reader', text: 'Opens a panel beside the feed so you can read a whole piece without losing your place.' },
    { sel: '.bits-feed .bit-dots', title: 'On every card', text: 'Each card has buttons to save it, hear it read aloud, ask Gemini about it, or open it in full. This **⋯** button has the rest.' },
  ] },
  { id: 'reels', re: /^\/reels$/, steps: [
    { sel: '.rl-voice', title: 'Read aloud is on', text: 'Every card is read to you as it opens, like sound on a video. Tap here to mute it for this visit.' },
    { sel: '.rl-catpick', title: 'Sections', text: 'Switch what you see: a mix for you, videos, stories, games and more.' },
    { sel: '.rl-rail', title: 'Card buttons', text: '**Got it** marks a card done. **Reader** opens the full text. **Save** keeps it for later. **Listen** reads just this card. **Keep playing** moves on by itself until you tap.' },
    { sel: '.rl-nav', title: 'Next card', text: 'Swipe up, or use these arrows. On a keyboard, ↓ or Space goes forward and ↑ goes back.' },
    { sel: '.rl-tune-b', title: 'Tune', text: 'Choose a mood, a reading voice and the topics you want to see.' },
    { sel: '.rl-dock-b', title: 'Go somewhere else', text: 'Jump straight to another part of the app. The **✕** closes Reels and takes you back.' },
  ] },
  { id: 'learn', re: /^\/learn$/, steps: [
    { sel: '.doors', title: 'Pick a door', text: '**Landmark papers**: the famous papers that built computing, told as stories. **Investigations**: real disasters you solve like a detective. **Tracks**: day-by-day study plans. **Playground**: hands-on labs. **Library**: books and podcasts worth your time. **Timeline**: the history of computing.' },
  ] },
  { id: 'play', re: /^\/play$/, steps: [
    { sel: '.brain-tile', title: 'Brain gym', text: 'Short daily puzzles for memory, logic and speed. Your scores build a brain profile on the You page.' },
    { sel: '.daily-games', title: 'Daily games', text: 'A fresh round every day. Each game opens with a **How to play** box, so you never have to guess the rules.' },
    { sel: '.quests', title: 'Weekly quests', text: 'Small goals that reset every Monday. Finishing them earns extra XP (experience points).' },
    { sel: byText('#main h2.section-title', /^Playground/), title: 'Playground', text: 'Hands-on labs. Move the sliders and press the buttons to see how things like bits, sorting and networks actually work.' },
  ] },
  { id: 'you', re: /^\/you$/, steps: [
    { sel: '.stats3', title: 'Your numbers', text: '**Level** goes up as you earn XP, the points you get for finishing things. **Streak** is how many days in a row you have learned something.' },
    { sel: '.brain-profile', title: 'Brain profile', text: 'How you are doing in each kind of brain game, from your recent scores.' },
    { sel: 'header a[href="#/settings"]', title: 'Settings', text: 'Sound, reading voice, your Gemini key, these tips, and the dotted hard-word hints all live here.' },
  ] },
  { id: 'watch', re: /^\/watch$/, steps: [
    { sel: '.wt-seg', title: 'Two kinds of watching', text: 'Discover has new videos picked for you. From your tracks has the videos from your day-by-day tracks, starting where you are.' },
    { sel: '.wt-tabs', title: 'Categories', text: 'Jump to a category or topic, such as Career or Space, to see all of its videos, best first.' },
    { sel: '.wt-search', title: 'Search', text: 'Search YouTube from here. Shorts and videos already in your tracks are left out.' },
    { sel: '.wt-budget', title: 'Short on time?', text: 'Pick a length and every row shows only videos up to that long. Tap it again for any length.' },
    { sel: '.wt-explore', title: 'Comfort or surprise', text: 'Slide left for more of what you already like, right for channels and topics you haven’t tried.' },
    { sel: '.wt-more', title: 'Teach it your taste', text: 'Each video’s **⋮** menu shows what you’ll get from it, and has Watch later, Already know this, Not interested and Less from this channel.' },
    { sel: '.wt-chans', title: 'Your channels', text: 'Paste a channel link or @handle. Its newest videos join Watch, Bits and Reels.' },
  ] },
  { id: 'case', re: /^\/case\//, steps: [
    { sel: '.case-help', title: 'Start here', text: '**In plain words** sets the scene without jargon. **Words you’ll meet** explains the technical terms before you start.' },
    { sel: '#main .term', title: 'Dotted words', text: 'Tap any word with a dotted underline to see what it means. You can keep it in your glossary.' },
  ] },
  { id: 'toy', re: /^\/toy\//, steps: [
    { sel: '.how-box', title: 'Before you start', text: 'What this lab shows, what to try with its controls, and the words you will meet.' },
  ] },
];

// ---------- The bubble ----------
// Got it, Skip, Esc or a tap elsewhere ends a tour and marks it seen; leaving the page first does not, so it shows next time.
let cur = null; // { box, target, close }

function place(box, target) {
  const r = target.getBoundingClientRect(), vw = innerWidth, vh = innerHeight, m = 10;
  const bw = box.offsetWidth, bh = box.offsetHeight;
  const below = r.bottom + bh + m + 8 < vh || r.top < bh + m + 8;
  let top = below ? r.bottom + 10 : r.top - bh - 10;
  top = Math.max(m, Math.min(vh - bh - m, top));
  const cx = r.left + r.width / 2;
  const left = Math.max(m, Math.min(vw - bw - m, cx - bw / 2));
  box.style.top = `${top}px`; box.style.left = `${left}px`;
  box.classList.toggle('up', !below);
  box.style.setProperty('--ax', `${Math.max(16, Math.min(bw - 16, cx - left))}px`);
}

const visible = el => { if (!el?.isConnected) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
const find = s => typeof s.sel === 'function' ? s.sel() : document.querySelector(s.sel);
const inline = t => t.split(/\*\*(.+?)\*\*/).map((p, i) => i % 2 ? h('b', {}, p) : p);

function open(steps, i, onEnd) {
  close();
  const s = steps[i], target = s.el;
  const last = i === steps.length - 1;
  const r0 = target.getBoundingClientRect();
  if (r0.top < 0 || r0.bottom > innerHeight) target.scrollIntoView({ block: 'center', behavior: 'instant' });
  const end = () => { close(); onEnd?.(); };
  const box = h('div', { class: 'tip-pop', role: 'dialog', 'aria-label': s.title },
    h('div', { class: 'tip-head' }, icon('bulb'), h('b', {}, s.title), steps.length > 1 ? h('span', { class: 'tip-count' }, `${i + 1} of ${steps.length}`) : null),
    h('p', {}, ...inline(s.text)),
    h('div', { class: 'tip-foot' },
      last ? h('span') : h('button', { class: 'btn ghost small tip-skip', onclick: () => end() }, 'Skip'),
      h('button', { class: 'btn primary small tip-next', onclick: () => last ? end() : open(steps, i + 1, onEnd) }, last ? 'Got it' : 'Next')));
  target.classList.add('tip-target');
  document.body.append(box);
  place(box, target);
  const re = () => { if (!visible(target)) return close(); place(box, target); };
  const key = e => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); end(); } };
  const away = e => { if (!box.contains(e.target)) end(); };
  addEventListener('resize', re); addEventListener('scroll', re, true); addEventListener('keydown', key, true);
  const t = setTimeout(() => addEventListener('pointerdown', away, true), 50);
  cur = { box, target, close: () => { clearTimeout(t); removeEventListener('resize', re); removeEventListener('scroll', re, true); removeEventListener('keydown', key, true); removeEventListener('pointerdown', away, true); target.classList.remove('tip-target'); box.remove(); } };
  box.querySelector('.tip-next').focus({ preventScroll: true });
}

function close() { cur?.close(); cur = null; }
addEventListener('hashchange', close);

// Something else open on top (welcome, a sheet, a dialog) waits; the tour starts once it closes.
const blocked = first => [...document.querySelectorAll('.splash, [aria-modal="true"], dialog[open]')].some(m => visible(m) && !m.contains(first));

let runId = 0;
export function runTips(path) {
  const id = ++runId;
  if (tipsOff()) return;
  const tour = TOURS.find(t => t.re.test(path));
  if (!tour || seen().has(tour.id)) return;
  let tries = 0;
  const attempt = () => {
    if (id !== runId || tipsOff() || cur) return;
    const steps = tour.steps.map(s => ({ ...s, el: find(s) })).filter(s => visible(s.el));
    if (!steps.length || blocked(steps[0].el)) { if (++tries < 40) setTimeout(attempt, 1000); return; }
    open(steps, 0, () => markSeen(tour.id));
  };
  setTimeout(attempt, 1200);
}

export function showTip(id, el, { title, text }) {
  if (tipsOff() || seen().has(id) || cur || !visible(el)) return;
  open([{ el, title, text }], 0, () => markSeen(id));
}
