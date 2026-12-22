import { h, icon, todayKey } from '../util.js';
import { store } from '../store.js';
import * as C from '../content.js';
import { swipeDeck } from '../components.js';
import { dueIds } from '../srs.js';
import { everyDay } from '../oldtracks.js';
import { glossaryCardList, syncGlossaryCards } from '../glossary.js';

// Rebuild the card text from content (only ids live in storage).
async function allCards() {
  const map = new Map();
  const add = (key, cards, src) => C.cardsOf(key, cards).forEach(c => map.set(c.id, { ...c, src }));
  const titles = new Map((await C.tracks()).map(t => [t.id, t.title]));
  for (const d of await everyDay()) add(d.key, d.cards || [], `${titles.get(d.track) || d.trackTitle} · ${d.title}`);
  for (const p of await C.papers()) add('paper:' + p.id, p.cards, p.title);
  for (const x of await C.investigations()) add('inv:' + x.id, x.cards, x.title);
  // Your glossary words (only while the Glossary flashcards setting is on).
  for (const c of glossaryCardList()) map.set(c.id, c);
  return map;
}

export async function recallView(root) {
  syncGlossaryCards();
  const cards = await allCards();
  // Glossary cards are hidden while the setting is off (or their word was deleted), so leave them out of the counts too.
  const all = store.get().cards, today = todayKey();
  const ids = Object.keys(all).filter(id => !id.startsWith('gl:') || cards.has(id));
  const st = { total: ids.length, due: ids.filter(id => all[id].due <= today).length, mastered: ids.filter(id => all[id].box >= 4).length };
  root.append(h('h1', {}, 'Recall'),
    h('div', { class: 'stats3' },
      h('div', { class: 'stat' }, h('span', {}, String(st.due)), h('small', {}, 'due today')),
      h('div', { class: 'stat' }, h('span', {}, String(st.total)), h('small', {}, 'in deck')),
      h('div', { class: 'stat' }, h('span', {}, String(st.mastered)), h('small', {}, 'mastered'))));
  const due = dueIds().map(id => cards.get(id)).filter(Boolean);
  if (!st.total) { root.append(h('div', { class: 'card center' }, icon('cards'), h('p', {}, 'Your deck is empty. Finishing a day, a paper or a case adds its cards here, and so does every word you add to your glossary.'), h('a', { class: 'btn primary', href: '#/' }, 'Go to today'))); return; }
  if (!due.length) {
    root.append(h('div', { class: 'card center' }, icon('mood-happy'), h('p', {}, 'Nothing due. Come back tomorrow, or practise anyway.'),
      h('button', { class: 'btn', onclick: () => { root.querySelector('.card.center')?.replaceWith(swipeDeck([...cards.values()].filter(c => store.get().cards[c.id]).slice(0, 20))); } }, icon('refresh'), 'Practise 20 cards')));
    return;
  }
  const size = store.get().settings.sessionSize || 0;
  if (size && due.length > size) root.append(h('p', { class: 'muted small' }, `Showing ${size} of ${due.length} due cards (change the session size in Settings).`));
  root.append(swipeDeck(size ? due.slice(0, size) : due));
}
