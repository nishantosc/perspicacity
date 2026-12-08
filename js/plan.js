// What should the learner do next? Self-paced: missing a day never breaks the plan.
// Every pace rule here reads from Settings, so the learner controls it.
import * as C from './content.js';
import { store } from './store.js';
import { todayKey, daysBetween } from './util.js';

const set = () => store.get().settings;

export async function allDays() {
  const ts = await C.tracks();
  const { order, skipFields = [] } = set();
  const rank = id => { const i = order.indexOf(id); return i < 0 ? 99 : i; };
  return [...ts].filter(t => !skipFields.includes(t.field)).sort((a, b) => rank(a.id) - rank(b.id)).flatMap(C.trackDays);
}

export async function nextDay() {
  const days = await allDays();
  const i = days.findIndex(d => !store.isDone(d.key));
  const today = todayKey();
  const doneToday = days.filter(d => store.get().done[d.key] === today && !d.catchup).length;
  const limit = set().missionsPerDay || 1;
  return {
    day: i < 0 ? null : days[i], index: i, total: days.length,
    doneCount: days.filter(d => store.isDone(d.key)).length,
    doneToday, limitReached: doneToday >= limit && !sessionStorage.getItem('pp.more.' + today),
  };
}
// A new learner picks their first track instead of being handed one. Someone who has already finished a track day
// (from before this existed) counts as having picked.
export const pickedTrack = () => set().track || null;
export const needsTrack = () => !set().track && !Object.keys(store.get().done || {}).some(k => k.startsWith('day:'));
// Picking a track puts it first in the order, so its next day becomes Today's mission. Progress elsewhere is kept.
export function chooseTrack(id) {
  store.update(s => { s.settings.track = id; const o = s.settings.order || []; s.settings.order = [id, ...o.filter(x => x !== id)]; });
}

export function allowMoreToday() { sessionStorage.setItem('pp.more.' + todayKey(), '1'); }

// Side series (papers, cases): N per rolling 7 days, set in Settings. 0 means "no limit".
function weekly(items, prefix, perWeek) {
  const s = store.get();
  const pool = items.filter(x => !(s.settings.skipFields || []).includes(x.field) || s.done[`${prefix}:${x.id}`]);
  const next = pool.find(x => !s.done[`${prefix}:${x.id}`]);
  const doneDates = pool.map(x => s.done[`${prefix}:${x.id}`]).filter(Boolean).sort();
  const today = todayKey();
  const recent = doneDates.filter(d => daysBetween(d, today) < 7);
  let wait = 0;
  if (perWeek > 0 && recent.length >= perWeek) wait = Math.max(1, 7 - daysBetween(recent[recent.length - perWeek], today));
  return { next, wait, done: doneDates.length, total: pool.length, perWeek };
}
export async function paperOfWeek() { return weekly(await C.papers(), 'paper', set().papersPerWeek ?? 1); }
export async function investigationOfWeek() { return weekly(await C.investigations(), 'inv', set().casesPerWeek ?? 1); }

// Phase 2 rotation: one field per weekday once catch-up is complete (editable in Settings).
export const DEFAULT_ROTATION = ['history', 'ai', 'security', 'systems', 'cloud', 'finance', 'paper']; // Sun..Sat
export function rotationToday() { return (set().rotation || DEFAULT_ROTATION)[new Date().getDay()]; }
