// Leitner-style spaced repetition for the swipe deck.
import { store } from './store.js';
import { todayKey, addDays } from './util.js';

const INTERVALS = [0, 1, 3, 7, 14, 30, 60, 120]; // days until next review, by box

// Cards become part of the deck once the item they belong to is done.
export function ensureCards(list) {
  const s = store.get();
  let added = 0;
  for (const c of list) if (!s.cards[c.id]) { s.cards[c.id] = { box: 0, due: todayKey() }; added++; }
  if (added) store.update(() => {});
  return added;
}
export function grade(id, knew) {
  store.update(s => {
    const c = s.cards[id] || { box: 0 };
    c.box = knew ? Math.min(c.box + 1, INTERVALS.length - 1) : 0;
    c.due = addDays(todayKey(), knew ? INTERVALS[c.box] : 1);
    s.cards[id] = c;
    s.activity[todayKey()] = (s.activity[todayKey()] || 0) + 1;
    s.reviews ||= {}; s.reviews[todayKey()] = (s.reviews[todayKey()] || 0) + 1;
    if (knew) s.xp += 1;
  });
}
export function dueIds() {
  const t = todayKey(), cards = store.get().cards;
  return Object.keys(cards).filter(id => cards[id].due <= t);
}
export function deckStats() {
  const cards = store.get().cards, ids = Object.keys(cards);
  return { total: ids.length, due: dueIds().length, mastered: ids.filter(i => cards[i].box >= 4).length };
}
