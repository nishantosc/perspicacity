// The tracks were rebuilt in December 2026: new days, new order, new videos. This keeps everything from the old ones.
// - Old progress stays exactly where it was: keys look like `day:ai:12` (a number). New days use a name: `day:ai:attention`.
//   Because the two never share a key, an old finished day can't mark a different new day as done.
// - Flashcards, questions and notes from old days read their text from data/archive/old-tracks.json.
// - A new day counts as already watched only when you had finished every one of its videos before. That is kept in
//   `credited`, apart from `done`, so XP, streaks, quests and badges are not counted twice.
import { store } from './store.js';
import * as C from './content.js';

const VERSION = 1, OLD = /^day:[\w-]+:\d+$/;
export const isOldDay = key => OLD.test(String(key || '').split('#')[0]);
const oldKeys = s => [...new Set([...Object.keys(s.done || {}), ...Object.keys(s.checks || {}), ...Object.keys(s.answers || {}), ...Object.keys(s.cards || {}).map(k => k.split('#')[0]),
  ...(s.journal || []).map(j => j.ref), ...[...Object.keys(s.bitState || {}), ...Object.keys(s.savedBits || {})].filter(k => k.startsWith('cd:')).map(k => k.slice(3).split('#')[0])])].filter(k => OLD.test(k || ''));
export const hasOld = () => oldKeys(store.get()).length > 0;

// Old days this learner touched, in the same shape as C.trackDays(). Empty (and no download) for everyone else.
let fileP = null;
export async function oldDays() {
  const mine = new Set(oldKeys(store.get()));
  if (!mine.size) return [];
  const j = await (fileP ||= fetch('data/archive/old-tracks.json').then(r => r.ok ? r.json() : Promise.reject(new Error(r.status))).catch(e => { console.warn('old tracks', e.message); fileP = null; return null; }));
  return (j?.tracks || []).flatMap(t => t.days.map(d => ({ ...d, track: t.id, trackTitle: t.title, field: t.field, old: true, key: `day:${t.id}:${d.day}` }))).filter(d => mine.has(d.key));
}
// Days whose cards and questions should still count: the new ones plus the old ones you touched.
export async function everyDay() { return [...(await C.tracks()).flatMap(C.trackDays), ...await oldDays()]; }

const sig = s => `${VERSION}:${Object.keys(s.done || {}).filter(k => OLD.test(k)).length}:${Object.entries(s.checks || {}).filter(([k]) => OLD.test(k)).reduce((a, [, v]) => a + (v || []).filter(Boolean).length, 0)}`;
export const migrationDue = () => hasOld() && store.get().tracksMoved !== sig(store.get());

// Work out which new days you have already watched in full. Safe to run again (for example after a sync brings in more).
export async function migrateTracks() {
  if (!migrationDue()) return false;
  const [ts, old] = await Promise.all([C.tracks(), oldDays()]);
  if (!ts.length || !old.length) return false;
  const s = store.get(), seen = new Map(); // video id -> the day you watched it (or true if only ticked)
  for (const d of old) (d.items || []).forEach((it, i) => {
    if (!it.yt || it.part) return; // part of a long lecture is not the whole video
    if (s.done[d.key] && !d.catchup) seen.set(it.yt, s.done[d.key]);
    else if (s.checks?.[d.key]?.[i] && !seen.has(it.yt)) seen.set(it.yt, true);
  });
  store.update(st => {
    st.credited ||= {}; st.checks ||= {}; st.bosses ||= {};
    for (const t of ts) {
      for (const d of C.trackDays(t)) {
        const got = (d.items || []).map(it => !!it.yt && seen.has(it.yt));
        if (!got.some(Boolean)) continue;
        got.forEach((g, i) => { if (g) (st.checks[d.key] ||= [])[i] = true; });
        if (got.every(Boolean) && !st.done[d.key] && !st.credited[d.key]) st.credited[d.key] = d.items.map(it => seen.get(it.yt)).filter(x => typeof x === 'string').sort().pop() || st.created;
      }
    }
    st.tracksMoved = sig(st);
  });
  return true;
}
// A boss you had already unlocked stays unlocked (80% of the old track's real days).
export async function keepBosses() {
  const s = store.get(), byTrack = {};
  for (const k of Object.keys(s.done || {})) if (OLD.test(k)) { const id = k.split(':')[1]; byTrack[id] = (byTrack[id] || 0) + 1; }
  if (!Object.keys(byTrack).length) return;
  await oldDays(); const j = await fileP; if (!j) return;
  const open = j.tracks.filter(t => { const core = t.days.filter(d => !d.catchup); return core.length && core.filter(d => s.done[`day:${t.id}:${d.day}`]).length / core.length >= .8; }).map(t => t.id);
  if (open.some(id => !s.bosses?.[id]?.open)) store.update(st => { st.bosses ||= {}; open.forEach(id => { (st.bosses[id] ||= {}).open = true; }); });
}
