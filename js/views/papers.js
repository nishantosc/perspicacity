import { h, icon, md, paras, toast, fieldChip } from '../util.js';
import { geminiButton } from '../ai.js';
import { store } from '../store.js';
import * as C from '../content.js';
import { recallQuiz, quizComplete, videoBlock, journalBox } from '../components.js';
import { ensureCards } from '../srs.js';
import { listenBar } from '../listen.js';
import { sfx, confetti } from '../fx.js';
import { readingProgress, pullQuote } from '../polish.js';

export async function papersView(root) {
  const list = await C.papers();
  const done = list.filter(p => store.isDone('paper:' + p.id)).length;
  root.append(h('h1', {}, 'Landmark papers'),
    h('p', { class: 'muted' }, `One a week. The story, the big idea in plain words, and a demo to play with where one helps. ${done} of ${list.length} read.`));
  const grid = h('div', { class: 'grid2' });
  list.forEach(p => grid.append(h('a', { class: 'card tile' + (store.isDone('paper:' + p.id) ? ' done' : ''), href: `#/paper/${p.id}` },
    h('div', { class: 'row' }, h('span', { class: 'chip' }, `#${p.n}`), fieldChip(p.field), h('span', { class: 'muted small' }, String(p.year)), store.isDone('paper:' + p.id) ? h('span', { class: 'good small' }, icon('circle-check'), ' read') : null),
    h('h3', {}, p.title), h('p', { class: 'muted small' }, p.authors), h('p', { class: 'small', html: md(p.hook) }),
    p.demo ? h('p', { class: 'small accent' }, icon('hand-click'), ' Playable demo') : null)));
  root.append(grid);
}

export async function paperView(root, id) {
  const p = await C.paper(id);
  if (!p) { root.append(h('p', {}, 'Paper not found. ', h('a', { href: '#/papers' }, 'Back to papers'))); return; }
  const key = 'paper:' + p.id;
  root.append(h('a', { class: 'back', href: '#/papers' }, icon('arrow-left'), 'Papers'),
    h('div', { class: 'row' }, h('span', { class: 'chip' }, `Paper ${p.n}`), fieldChip(p.field), h('span', { class: 'muted small' }, String(p.year))),
    h('div', { class: 'row between' }, h('h1', {}, p.title), geminiButton(() => p.title + '. ' + (p.authors || '') + '. ' + (p.hook || p.story || p.why || ''), 'Ask Gemini about this paper', { pane: { about: p.title, src: () => [p.title, p.authors, p.hook, p.story, p.idea, p.why].filter(Boolean).join('\n\n') } })), h('p', { class: 'muted' }, p.authors),
    h('p', { class: 'lead', html: md(p.hook) }), listenBar(() => root, { label: 'Listen to this paper' }));

  const sec = (title, iconName, ...kids) => h('section', { class: 'card prose' }, h('h2', {}, icon(iconName), ' ', title), ...kids);
  // The story reads like an article: full width, a big first letter, and a pull quote where the story quotes someone.
  const storyParas = paras(p.story);
  const story = sec('The story', 'book', ...storyParas); story.classList.add('story-sec');
  root.append(story); pullQuote(storyParas);
  const offProgress = readingProgress(root);
  root.append(sec('The big idea', 'bulb', ...paras(p.idea)));

  let cleanup = null;
  if (p.demo) {
    const stage = h('div', { class: 'demo-stage' });
    const startBtn = h('button', { class: 'btn primary' }, icon('player-play'), 'Start the demo');
    const demoSec = sec('Play with it', 'hand-click', h('p', { class: 'muted', html: md(p.demoIntro) }), stage);
    stage.append(startBtn);
    startBtn.onclick = async () => {
      stage.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
      try {
        const mod = await import(`../../demos/${p.demo}.js`);
        stage.replaceChildren();
        cleanup = mod.mount(stage, { done: () => { if (store.markDone('demo:' + p.demo, 5)) toast('Demo complete'); } }) || null;
      } catch (e) { stage.replaceChildren(h('p', { class: 'bad' }, 'The demo failed to load. ' + e.message)); }
    };
    root.append(demoSec);
  }
  root.append(sec('Why it changed the world', 'world', ...paras(p.why)));
  const more = [];
  if (p.read) more.push(h('p', {}, h('a', { href: p.read.url, target: '_blank', rel: 'noopener' }, icon('file-text'), ' ', p.read.title), p.read.note ? h('span', { class: 'muted small', html: ' · ' + md(p.read.note) }) : null));
  (p.watch || []).forEach(v => more.push(videoBlock(v)));
  if (more.length) root.append(sec('Go further', 'compass', ...more));

  const finish = h('button', {
    class: 'btn primary', onclick: () => {
      if (!quizComplete(key, p.recall.length)) { toast('Answer the questions first'); return; }
      if (store.markDone(key, 20)) {
        sfx.done(); confetti(); const n = ensureCards(C.cardsOf(key, p.cards).map(c => ({ ...c, src: p.title }))); toast(`Paper read. ${n} cards added.`); }
      done.replaceChildren(h('p', { class: 'good' }, icon('circle-check'), ' Read. A star lit up on your map.'));
    },
  }, icon('check'), 'Mark as read');
  const done = h('div', { class: 'row' }, store.isDone(key) ? h('p', { class: 'good' }, icon('circle-check'), ' Read') : finish);
  root.append(sec('Check yourself', 'brain', recallQuiz(key, p.recall), (store.get().settings.showJournal !== false ? journalBox(key, 'What would the world look like without this paper?') : null), done));
  return () => { cleanup?.(); offProgress(); };
}
