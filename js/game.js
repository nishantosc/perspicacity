// Game layer: achievements, weekly quests, daily sparks. All derived from saved progress.
import { store } from './store.js';
import { todayKey, addDays, daysBetween, shuffle } from './util.js';

// ---------- Counting helpers ----------
const doneWith = (prefix, s = store.get()) => Object.entries(s.done).filter(([k]) => k.startsWith(prefix));
export function counts(s = store.get()) {
  const mastered = Object.values(s.cards).filter(c => c.box >= 4).length;
  const fields = new Set(doneWith('day:', s).map(([k]) => k.split(':')[1]));
  return {
    days: doneWith('day:', s).length, papers: doneWith('paper:', s).length, cases: doneWith('inv:', s).length,
    toys: doneWith('toy:', s).length, demos: doneWith('demo:', s).length, sparks: doneWith('spark:', s).length,
    cards: Object.keys(s.cards).length, mastered, journal: s.journal.length, fields: fields.size,
    streak: store.streak(), best: store.bestStreak(), level: store.level().lvl,
    rightCases: Object.entries(s.invGuess || {}).length, stats: s.stats || {},
  };
}

// ---------- Achievements ----------
export const BADGES = [
  ['first-step', 'First step', 'Finish your first daily mission', 'shoe', c => c.days >= 1],
  ['week-one', 'One week in', 'Finish 7 missions', 'calendar-week', c => c.days >= 7],
  ['month-of-missions', 'Thirty missions', 'Finish 30 missions', 'calendar-stats', c => c.days >= 30],
  ['centurion', 'Centurion', 'Finish 100 missions', 'shield-star', c => c.days >= 100],
  ['streak-3', 'Warming up', 'A 3-day streak', 'flame', c => c.best >= 3],
  ['streak-7', 'On fire', 'A 7-day streak', 'flame', c => c.best >= 7],
  ['streak-30', 'Unstoppable', 'A 30-day streak', 'meteor', c => c.best >= 30],
  ['streak-100', 'Habit forged', 'A 100-day streak', 'crown', c => c.best >= 100],
  ['first-paper', 'Reader', 'Read your first landmark paper', 'file-text', c => c.papers >= 1],
  ['ten-papers', 'Scholar', 'Read 10 papers', 'books', c => c.papers >= 10],
  ['all-the-papers', 'Library of Alexandria', 'Read 40 papers', 'building-bank', c => c.papers >= 40],
  ['first-case', 'Detective', 'Solve your first case', 'search', c => c.cases >= 1],
  ['ten-cases', 'Inspector', 'Solve 10 cases', 'fingerprint', c => c.cases >= 10],
  ['sharp-eye', 'Sharp eye', 'Name the root cause correctly 5 times', 'eye-check', c => (c.stats.rightGuesses || 0) >= 5],
  ['sherlock', 'Sherlock', 'Name the root cause correctly 20 times', 'zoom-check', c => (c.stats.rightGuesses || 0) >= 20],
  ['tinkerer', 'Tinkerer', 'Finish 5 interactive demos or toys', 'hand-click', c => c.demos + c.toys >= 5],
  ['mad-scientist', 'Mad scientist', 'Finish 20 demos or toys', 'flask', c => c.demos + c.toys >= 20],
  ['deck-50', 'Card collector', 'Have 50 cards in your deck', 'cards', c => c.cards >= 50],
  ['mastery-25', 'Memory palace', 'Master 25 cards', 'brain', c => c.mastered >= 25],
  ['mastery-200', 'Total recall', 'Master 200 cards', 'atom-2', c => c.mastered >= 200],
  ['sparks-10', 'Spark plug', 'Answer 10 daily sparks', 'bolt', c => c.sparks >= 10],
  ['sparks-100', 'Lightning rod', 'Answer 100 sparks', 'bolts', c => c.sparks >= 100],
  ['journal-10', 'Note taker', 'Write 10 journal lines', 'notebook', c => c.journal >= 10],
  ['journal-50', 'Chronicler', 'Write 50 journal lines', 'feather', c => c.journal >= 50],
  ['two-fields', 'Crossing over', 'Finish missions in 2 different fields', 'arrows-cross', c => c.fields >= 2],
  ['polymath', 'Polymath', 'Finish missions in all 5 fields', 'stars', c => c.fields >= 5],
  ['night-owl', 'Night owl', 'Learn something after 11 pm', 'moon', c => !!c.stats.nightOwl],
  ['early-bird', 'Early bird', 'Learn something before 7 am', 'sunrise', c => !!c.stats.earlyBird],
  ['listener', 'All ears', 'Use Listen mode 5 times', 'headphones', c => (c.stats.listens || 0) >= 5],
  ['blitz-10', 'Quick thinker', 'Score 10 in Spark blitz', 'bolt', c => (c.stats.blitzBest || 0) >= 10],
  ['blitz-25', 'Synapse storm', 'Score 25 in Spark blitz', 'brand-speedtest', c => (c.stats.blitzBest || 0) >= 25],
  ['time-traveller', 'Time traveller', 'Score 400+ in Guess the year', 'clock-bolt', c => (c.stats.yearBest || 0) >= 400],
  ['quester', 'Quester', 'Complete 5 weekly quests', 'trophy', c => (c.stats.quests || 0) >= 5],
  ['level-5', 'Rising', 'Reach level 5', 'trending-up', c => c.level >= 5],
  ['level-10', 'Perspicacious', 'Reach level 10', 'diamond', c => c.level >= 10],
].map(([id, title, desc, icon, test]) => ({ id, title, desc, icon, test }));

// Returns newly unlocked badges (and records them).
export function checkBadges() {
  const s = store.get(); s.badges ||= {};
  const c = counts(s), fresh = [];
  for (const b of BADGES) if (!s.badges[b.id] && b.test(c)) { s.badges[b.id] = todayKey(); fresh.push(b); }
  if (fresh.length) store.update(() => { });
  return fresh;
}

// Time-of-day achievements: record when the learner is active.
export function noteTimeOfDay() {
  const hr = new Date().getHours();
  store.update(s => { s.stats ||= {}; if (hr >= 23 || hr < 4) s.stats.nightOwl = true; if (hr >= 4 && hr < 7) s.stats.earlyBird = true; });
}
export function bumpStat(k, n = 1) { store.update(s => { s.stats ||= {}; s.stats[k] = (s.stats[k] || 0) + n; }); }
export function bestStat(k, v) { let up = false; store.update(s => { s.stats ||= {}; if (v > (s.stats[k] || 0)) { s.stats[k] = v; up = true; } }); return up; }

// ---------- Weekly quests ----------
export function weekStart(d = todayKey()) { const dt = new Date(d + 'T00:00:00'); const dow = (dt.getDay() + 6) % 7; return addDays(d, -dow); }
const inWeek = (date, ws) => date && date >= ws && date <= addDays(ws, 6);
const QUEST_POOL = [
  { id: 'missions', title: n => `Finish ${n} daily missions`, n: [3, 4, 5], icon: 'sun', count: (s, ws) => Object.entries(s.done).filter(([k, d]) => k.startsWith('day:') && inWeek(d, ws)).length },
  { id: 'paper', title: n => n > 1 ? `Read ${n} papers` : 'Read a landmark paper', n: [1, 2], icon: 'file-text', count: (s, ws) => Object.entries(s.done).filter(([k, d]) => k.startsWith('paper:') && inWeek(d, ws)).length },
  { id: 'case', title: n => n > 1 ? `Solve ${n} cases` : 'Solve an investigation', n: [1, 2], icon: 'search', count: (s, ws) => Object.entries(s.done).filter(([k, d]) => k.startsWith('inv:') && inWeek(d, ws)).length },
  { id: 'cards', title: n => `Review ${n} flashcards`, n: [25, 40, 60], icon: 'cards', count: (s, ws) => Object.entries(s.reviews || {}).filter(([d]) => inWeek(d, ws)).reduce((a, [, v]) => a + v, 0) },
  { id: 'toys', title: n => `Play ${n} playground toys`, n: [1, 2, 3], icon: 'hand-click', count: (s, ws) => Object.entries(s.done).filter(([k, d]) => (k.startsWith('toy:') || k.startsWith('demo:')) && inWeek(d, ws)).length },
  { id: 'sparks', title: n => `Answer ${n} daily sparks`, n: [3, 5], icon: 'bolt', count: (s, ws) => Object.entries(s.done).filter(([k, d]) => k.startsWith('spark:') && inWeek(d, ws)).length },
  { id: 'active', title: n => `Show up on ${n} different days`, n: [4, 5, 6], icon: 'flame', count: (s, ws) => Object.keys(s.activity).filter(d => inWeek(d, ws)).length },
  { id: 'journal', title: n => `Write ${n} journal lines`, n: [2, 3, 4], icon: 'notebook', count: (s, ws) => s.journal.filter(j => inWeek(j.date, ws)).length },
  { id: 'arcade', title: n => `Play ${n} arcade rounds`, n: [2, 3], icon: 'device-gamepad-2', count: (s, ws) => Object.entries(s.arcade || {}).filter(([d]) => inWeek(d, ws)).reduce((a, [, v]) => a + v, 0) },
];
export function quests() {
  const s = store.get(), ws = weekStart();
  const seed = Number(ws.replace(/-/g, '')) % 100000;
  const picks = shuffle(QUEST_POOL, seed).slice(0, 4);
  return picks.map((q, i) => {
    const n = q.n[(seed + i) % q.n.length];
    const have = Math.min(n, q.count(s, ws));
    const key = `${ws}:${q.id}`;
    return { key, icon: q.icon, title: q.title(n), n, have, complete: have >= n, claimed: !!(s.claimed || {})[key], reward: 40 + 10 * i };
  });
}
export function claimQuest(q) {
  store.update(s => { s.claimed ||= {}; if (s.claimed[q.key]) return; s.claimed[q.key] = todayKey(); s.xp += q.reward; s.stats ||= {}; s.stats.quests = (s.stats.quests || 0) + 1; s.activity[todayKey()] = (s.activity[todayKey()] || 0) + 1; });
}
export function noteArcade() { store.update(s => { s.arcade ||= {}; const d = todayKey(); s.arcade[d] = (s.arcade[d] || 0) + 1; s.activity[d] = (s.activity[d] || 0) + 1; }); }

// ---------- Sparks: one new spark per day, deterministic ----------
export function sparkOfDay(all) {
  if (!all.length) return null;
  const s = store.get(), today = todayKey();
  s.sparkLog ||= {};
  if (s.sparkLog[today]) return all.find(x => x.id === s.sparkLog[today]) || null;
  const fresh = all.filter(x => !s.done['spark:' + x.id]);
  if (!fresh.length) return null;
  const pick = fresh[daysBetween('2026-01-01', today) * 7919 % fresh.length];
  store.update(st => { st.sparkLog ||= {}; st.sparkLog[today] = pick.id; });
  return pick;
}
