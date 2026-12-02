import { h, icon } from '../util.js';
import { store } from '../store.js';
import * as C from '../content.js';
import { swipeDeck } from '../components.js';
import { dueIds, deckStats } from '../srs.js';

// Rebuild the card text from content (only ids live in storage).
async function allCards() {
  const map = new Map();
  const add = (key, cards, src) => C.cardsOf(key, cards).forEach(c => map.set(c.id, { ...c, src }));
  for (const t of await C.tracks()) for (const d of C.trackDays(t)) add(d.key, d.cards || [], `${t.title} · ${d.title}`);
  for (const p of await C.papers()) add('paper:' + p.id, p.cards, p.title);
  for (const x of await C.investigations()) add('inv:' + x.id, x.cards, x.title);
  return map;
}

export async function recallView(root) {
  const st = deckStats();
  root.append(h('h1', {}, 'Recall'),
    h('div', { class: 'stats3' },
      h('div', { class: 'stat' }, h('span', {}, String(st.due)), h('small', {}, 'due today')),
      h('div', { class: 'stat' }, h('span', {}, String(st.total)), h('small', {}, 'in deck')),
      h('div', { class: 'stat' }, h('span', {}, String(st.mastered)), h('small', {}, 'mastered'))));
  const cards = await allCards();
  const due = dueIds().map(id => cards.get(id)).filter(Boolean);
  if (!st.total) { root.append(h('div', { class: 'card center' }, icon('cards'), h('p', {}, 'Your deck is empty. Finishing a day, a paper or a case adds its cards here.'), h('a', { class: 'btn primary', href: '#/' }, 'Go to today'))); return; }
  if (!due.length) {
    root.append(h('div', { class: 'card center' }, icon('mood-happy'), h('p', {}, 'Nothing due. Come back tomorrow, or practise anyway.'),
      h('button', { class: 'btn', onclick: () => { root.querySelector('.card.center')?.replaceWith(swipeDeck([...cards.values()].filter(c => store.get().cards[c.id]).slice(0, 20))); } }, icon('refresh'), 'Practise 20 cards')));
    return;
  }
  const size = store.get().settings.sessionSize || 0;
  if (size && due.length > size) root.append(h('p', { class: 'muted small' }, `Showing ${size} of ${due.length} due cards (change the session size in Settings).`));
  root.append(swipeDeck(size ? due.slice(0, size) : due));
}
