// What should the learner do next? Self-paced: missing a day never breaks the plan.
import * as C from './content.js';
import { store } from './store.js';
import { todayKey, daysBetween } from './util.js';

export async function allDays() {
  const ts = await C.tracks();
  const order = store.get().settings.order;
  const sorted = [...ts].sort((a, b) => (order.indexOf(a.id) + 99) % 99 - (order.indexOf(b.id) + 99) % 99);
  return sorted.flatMap(C.trackDays);
}

export async function nextDay() {
  const days = await allDays();
  const i = days.findIndex(d => !store.isDone(d.key));
  return { day: i < 0 ? null : days[i], index: i, total: days.length, doneCount: days.filter(d => store.isDone(d.key)).length };
}

// Weekly cadence for side tracks: the next item unlocks 7 days after the previous one was finished.
function weekly(items, prefix) {
  const s = store.get();
  const next = items.find(x => !s.done[`${prefix}:${x.id}`]);
  const doneDates = items.map(x => s.done[`${prefix}:${x.id}`]).filter(Boolean).sort();
  const last = doneDates[doneDates.length - 1];
  const wait = s.settings.weeklyPace && last ? Math.max(0, 7 - daysBetween(last, todayKey())) : 0;
  return { next, wait, done: doneDates.length, total: items.length };
}
export async function paperOfWeek() { return weekly(await C.papers(), 'paper'); }
export async function investigationOfWeek() { return weekly(await C.investigations(), 'inv'); }

// Phase 2 rotation: one field per weekday once catch-up is complete.
export const ROTATION = ['history', 'ai', 'security', 'systems', 'cloud', 'finance', 'paper']; // Sun..Sat
export function rotationToday() { return ROTATION[new Date().getDay()]; }
