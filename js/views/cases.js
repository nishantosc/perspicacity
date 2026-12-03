import { h, icon, md, paras, toast, fieldChip } from '../util.js';
import { geminiButton } from '../ai.js';
import { store } from '../store.js';
import * as C from '../content.js';
import { recallQuiz, journalBox } from '../components.js';
import { ensureCards } from '../srs.js';
import { listenBar } from '../listen.js';
import { sfx, confetti } from '../fx.js';

export async function casesView(root) {
  const list = await C.investigations();
  const solved = list.filter(x => store.isDone('inv:' + x.id)).length;
  root.append(h('h1', {}, 'Investigations'),
    h('p', { class: 'muted' }, `Real disasters, told as detective cases. Read the clues, name the root cause, then see what really happened. ${solved} of ${list.length} solved.`));
  const grid = h('div', { class: 'grid2' });
  list.forEach(x => grid.append(h('a', { class: 'card tile' + (store.isDone('inv:' + x.id) ? ' done' : ''), href: `#/case/${x.id}` },
    h('div', { class: 'row' }, h('span', { class: 'chip' }, `Case ${x.n}`), fieldChip(x.field), store.isDone('inv:' + x.id) ? h('span', { class: 'good small' }, icon('circle-check'), ' solved') : null),
    h('h3', {}, x.title), h('p', { class: 'muted small' }, x.date), h('p', { class: 'small', html: md(x.hook) }))));
  root.append(grid);
}

export async function caseView(root, id) {
  const x = await C.investigation(id);
  if (!x) { root.append(h('p', {}, 'Case not found. ', h('a', { href: '#/cases' }, 'Back'))); return; }
  const key = 'inv:' + x.id;
  root.append(h('a', { class: 'back', href: '#/cases' }, icon('arrow-left'), 'Investigations'),
    h('div', { class: 'row' }, h('span', { class: 'chip' }, icon('search'), `Case ${x.n}`), fieldChip(x.field), h('span', { class: 'muted small' }, x.date)),
    h('div', { class: 'row between' }, h('h1', {}, x.title), geminiButton(() => x.title + '. ' + (x.hook || ''), 'Ask Gemini about this case')), h('p', { class: 'lead', html: md(x.hook) }), listenBar(() => root, { label: 'Listen to this case', onStart: () => { shown = x.clues.length; renderClues(); } }));

  root.append(h('section', { class: 'card prose' }, h('h2', {}, icon('map-pin'), ' The setting'), ...paras(x.setting)));
  root.append(h('section', { class: 'card' }, h('h2', {}, icon('clock'), ' Timeline'),
    h('ol', { class: 'timeline-list' }, x.timeline.map(e => h('li', {}, h('span', { class: 'mono t' }, e.t), h('span', { html: md(e.text) }))))));

  // Clues revealed one at a time.
  const clueList = h('ol', { class: 'clues' });
  const s = store.get();
  let shown = s.invGuess[x.id] != null ? x.clues.length : 1;
  const moreBtn = h('button', { class: 'btn' }, icon('eye'), 'Reveal next clue');
  const renderClues = () => {
    clueList.replaceChildren(...x.clues.slice(0, shown).map((c, i) => h('li', { class: 'clue', html: `<span class="muted small">Clue ${i + 1}</span><br>${md(c)}` })));
    moreBtn.hidden = shown >= x.clues.length;
  };
  moreBtn.onclick = () => { shown++; renderClues(); };
  renderClues();
  root.append(h('section', { class: 'card' }, h('h2', {}, icon('fingerprint'), ' Clues'), clueList, moreBtn));

  // The guess.
  const guessSec = h('section', { class: 'card' }, h('h2', {}, icon('help-circle'), ' ', x.question));
  const opts = h('div', { class: 'stack' });
  const err = h('p', { class: 'bad small', hidden: true });
  const revealSec = h('div', { class: 'stack' });
  let chosen = s.invGuess[x.id];
  x.options.forEach((o, i) => opts.append(h('label', { class: 'opt-radio card say', 'data-say': 'Option ' + (i + 1) }, h('input', { type: 'radio', name: 'guess', value: i, checked: chosen === i, onchange: () => { chosen = i; err.hidden = true; } }), h('span', { html: md(o.text) }))));
  const submit = h('button', { class: 'btn primary' }, icon('gavel'), 'Lock in my answer');
  submit.onclick = () => {
    if (chosen == null) { err.textContent = 'Pick an answer first'; err.hidden = false; return; }
    store.update(st => { st.invGuess[x.id] = chosen; st.xp += x.options[chosen].correct ? 10 : 2; if (x.options[chosen].correct) { st.stats ||= {}; st.stats.rightGuesses = (st.stats.rightGuesses || 0) + 1; } });
    if (x.options[chosen].correct) { sfx.right(); confetti(70); } else sfx.wrong();
    shown = x.clues.length; renderClues();
    reveal();
  };
  guessSec.append(opts, err, submit, revealSec);
  root.append(guessSec);

  function reveal() {
    submit.hidden = true;
    opts.querySelectorAll('input').forEach(inp => { inp.disabled = true; });
    [...opts.children].forEach((lab, i) => { lab.classList.toggle('right', !!x.options[i].correct); lab.classList.toggle('wrong', i === chosen && !x.options[i].correct); });
    const o = x.options[chosen];
    revealSec.replaceChildren(
      h('p', { html: (o.correct ? '<strong class="good">You cracked it.</strong> ' : '<strong class="bad">Not this time.</strong> ') + md(o.feedback) }),
      h('h3', {}, 'What really happened'), ...paras(x.reveal),
      h('p', { class: 'impact' }, icon('alert-triangle'), ' ', h('span', { html: md(x.impact) })),
      h('h3', {}, 'Lessons'), h('ul', {}, x.lessons.map(l => h('li', { html: md(l) }))),
      h('h3', {}, 'Sources'), h('ul', { class: 'small' }, x.sources.map(src => h('li', {}, h('a', { href: src.url, target: '_blank', rel: 'noopener' }, src.title)))),
      h('h3', {}, 'Check yourself'), recallQuiz(key, x.recall, () => {
        if (store.markDone(key, 20)) { const n = ensureCards(C.cardsOf(key, x.cards).map(c => ({ ...c, src: x.title }))); toast(`Case closed. ${n} cards added.`); }
      }),
      (store.get().settings.showJournal !== false ? journalBox(key, 'Which lesson would you apply to your own code?') : null));
  }
  if (chosen != null) reveal();
}
