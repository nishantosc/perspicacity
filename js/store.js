// All learner progress lives in localStorage on this device only.
import { todayKey, daysBetween, addDays } from './util.js';

const KEY = 'perspicacity.v1';
const DEFAULT = () => ({
  v: 1,
  created: todayKey(),
  settings: {
    theme: 'time', textSize: 'normal', reduceMotion: false, ambience: 'full', sound: true, haptics: true,
    order: ['ai', 'security', 'systems', 'cloud', 'finance', 'money', 'biotech', 'space', 'econ', 'mind', 'energy', 'ideas', 'math', 'health', 'philosophy', 'design', 'history', 'physics', 'hardware', 'startups', 'robotics'], skipFields: [],
    missionsPerDay: 1, papersPerWeek: 1, casesPerWeek: 1,
    requireRecall: true, showJournal: true, showSide: true,
    autoplay: true, videoSpeed: 1, autoMarkWatched: true, theatre: true, videoFullscreen: true, autoplayNext: true,
    music: true, musicVolume: 0.6, splash: true, name: '',
    sessionSize: 20, bitsGoal: 10, rate: 1, voice: '', voiceEngine: 'auto',
    rotation: null,
  },
  done: {},        // itemKey -> date done. Keys: day:<track>:<day id> (day:<track>:<n> for days of the old tracks), paper:<id>, inv:<id>, lib:<field>:<kind>:<i>, feed:<id>, demo:<id>
  checks: {},      // per-day item checkboxes: day:<track>:<n> -> [true,false,...]
  answers: {},     // recall answers: <ownerKey> -> [chosenIndex,...]
  invGuess: {},    // inv:<id> -> chosen option index
  video: {},       // yt id -> seconds watched (resume point)
  cards: {},       // cardId -> { box, due }
  journal: [],     // { id, date, ref, text }
  activity: {},    // date -> count of actions
  xp: 0,
});

let state = load();
// The XP you had when each day started, so recaps can show XP gained per day.
{ const d = todayKey(); state.xpStart ||= {}; if (state.xpStart[d] == null) state.xpStart[d] = state.xp; }
const listeners = new Set();

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (raw && raw.v === 1) {
      const st = { ...DEFAULT(), ...raw, settings: { ...DEFAULT().settings, ...raw.settings } };
      for (const f of DEFAULT().settings.order) if (!st.settings.order.includes(f)) st.settings.order.push(f); // new fields join the end of a saved order
      if (st.settings.voiceEngine === 'ask') st.settings.voiceEngine = 'device';
      if (!st.settings.voiceV2) { st.settings.voiceEngine = 'auto'; st.settings.voiceV2 = true; } // Gemini voice first, device voice as the fallback
      if (raw.settings?.weeklyPace === false && raw.settings.papersPerWeek == null) { st.settings.papersPerWeek = 0; st.settings.casesPerWeek = 0; }
      return st;
    }
  } catch { /* fall through */ }
  return DEFAULT();
}
// Listeners hear about every change at once; the write to localStorage is batched (at most every 300 ms), so a burst
// of taps or swipes doesn't rewrite the whole record each time. Leaving or hiding the page writes straight away.
let saveT = 0;
function write() {
  clearTimeout(saveT); saveT = 0;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { window.dispatchEvent(new Event('storagefull')); }
}
function save() {
  if (!saveT) saveT = setTimeout(write, 300);
  listeners.forEach(fn => fn(state));
}
addEventListener('pagehide', () => { if (saveT) write(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && saveT) write(); });

export const store = {
  get: () => state,
  onChange: fn => { listeners.add(fn); return () => listeners.delete(fn); },
  update(fn) { fn(state); save(); },

  // `credited`: rebuilt track days whose videos you had already watched in the old tracks (js/oldtracks.js).
  isDone: key => !!state.done[key] || !!state.credited?.[key],
  markDone(key, xp = 10) {
    if (state.done[key]) return false;
    state.done[key] = todayKey();
    state.xp += xp;
    bump();
    save();
    return true;
  },
  undo(key) { delete state.done[key]; save(); },
  touch() { bump(); save(); },

  streak() {
    let n = 0, d = todayKey();
    const on = x => state.activity[x] || state.frozen?.[x];
    if (!on(d)) d = addDays(d, -1);   // today not yet counted: streak continues from yesterday
    while (on(d)) { n++; d = addDays(d, -1); }
    return n;
  },
  // Streak freezes: earn one for every 7 days in a row (hold up to 2). A missed day uses one automatically.
  freezes: () => state.freezes || 0,
  applyFreezes() {
    const t = todayKey(), y = addDays(t, -1);
    if (state.activity[y] || state.frozen?.[y] || !(state.freezes > 0)) return 0;
    // Find the gap back to the last active day; only fill it if the freezes cover all of it.
    let gap = [], d = y;
    while (!state.activity[d] && !state.frozen?.[d] && gap.length <= state.freezes) { gap.push(d); d = addDays(d, -1); }
    if (gap.length > state.freezes || !(state.activity[d] || state.frozen?.[d])) return 0;
    state.frozen ||= {}; gap.forEach(x => { state.frozen[x] = true; }); state.freezes -= gap.length; save();
    return gap.length;
  },
  bestStreak() {
    const days = Object.keys(state.activity).sort();
    let best = 0, cur = 0, prev = null;
    for (const d of days) { cur = prev && daysBetween(prev, d) === 1 ? cur + 1 : 1; best = Math.max(best, cur); prev = d; }
    return best;
  },
  level() { const xp = state.xp; const lvl = Math.floor(Math.sqrt(xp / 25)) + 1; const lo = 25 * (lvl - 1) ** 2, hi = 25 * lvl ** 2; return { lvl, xp, into: xp - lo, need: hi - lo }; },

  exportCode() { return btoa(unescape(encodeURIComponent(JSON.stringify(state)))); },
  importCode(code) {
    const obj = JSON.parse(decodeURIComponent(escape(atob(code.trim()))));
    if (!obj || obj.v !== 1) throw new Error('Not a Perspicacity progress code');
    state = { ...DEFAULT(), ...obj, settings: { ...DEFAULT().settings, ...obj.settings } };
    save();
  },
  reset() { state = DEFAULT(); save(); },
  // Write now (before a reload, an export or handing the record to another module).
  flush() { if (saveT) write(); },
  // A full copy, and putting one back: used by Undo.
  snapshot: () => JSON.stringify(state),
  restore(json) { state = JSON.parse(json); save(); },
  defaults: DEFAULT,
};

function bump() {
  const d = todayKey(), first = !state.activity[d];
  state.activity[d] = (state.activity[d] || 0) + 1;
  if (first) { const n = store.streak(); if (n > 0 && n % 7 === 0 && (state.freezes || 0) < 2) state.freezes = (state.freezes || 0) + 1; }
}
