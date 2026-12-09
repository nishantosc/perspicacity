import { h, icon, md, paras, toast, fieldChip } from '../util.js';
import { geminiButton } from '../ai.js';
import { store } from '../store.js';
import * as C from '../content.js';
import { recallQuiz, journalBox } from '../components.js';
import { ensureCards } from '../srs.js';
import { listenBar } from '../listen.js';
import { sfx, confetti } from '../fx.js';
import { explain, wordsBox, plainBox } from '../terms.js';

// A case file: a folder tab with the case number, a typed date, and a stamp that reads OPEN or SOLVED.
function caseTile(x, tab, ic) {
  const solved = store.isDone('inv:' + x.id);
  return h('a', { class: 'card tile case-file' + (solved ? ' done' : ''), href: `#/case/${x.id}` },
    h('span', { class: 'case-tab' }, ic ? icon(ic) : null, tab),
    h('span', { class: 'case-stamp' + (solved ? ' solved' : ''), 'aria-label': solved ? 'Solved' : 'Open' }, solved ? 'Solved' : 'Open'),
    h('div', { class: 'row' }, fieldChip(x.field), h('span', { class: 'case-date' }, x.date)),
    h('h3', {}, x.title), h('p', { class: 'small', html: md(x.hook) }));
}

export async function casesView(root) {
  const list = await C.investigations();
  const solved = list.filter(x => store.isDone('inv:' + x.id)).length;
  root.append(h('h1', {}, 'Investigations'),
    h('p', { class: 'muted' }, `Real disasters, told as detective cases. Read the clues, name the root cause, then see what really happened. ${solved} of ${list.length} solved.`));
  const grid = h('div', { class: 'grid2' });
  list.forEach(x => grid.append(caseTile(x, `Case ${x.n}`)));
  root.append(grid);
  const ai = await C.generatedCases();
  if (ai.length) {
    root.append(h('h2', { class: 'section-title' }, icon('wand'), ' New from the nightly factory'), h('p', { class: 'muted small' }, 'Written by AI each night, fact-checked by a second pass, and every source link checked. Report anything that looks wrong.'));
    const g2 = h('div', { class: 'grid2' });
    ai.forEach(x => g2.append(caseTile(x, 'AI-written', 'wand')));
    root.append(g2);
  }
}

export async function caseView(root, id) {
  const x = await C.anyInvestigation(id);
  if (!x) { root.append(h('p', {}, 'Case not found. ', h('a', { href: '#/cases' }, 'Back'))); return; }
  const key = 'inv:' + x.id;
  root.append(h('a', { class: 'back', href: '#/cases' }, icon('arrow-left'), 'Investigations'),
    x.ai ? h('p', { class: 'muted small ai-note' }, icon('wand'), ' AI-written by the nightly factory, fact-checked, sources link-checked. ', h('button', { class: 'btn ghost small', onclick: () => { const f = JSON.parse(localStorage.getItem('pp.flagged') || '[]'); f.push(x.gid); localStorage.setItem('pp.flagged', JSON.stringify(f)); toast('Thanks, it will not show again'); location.hash = '#/cases'; } }, icon('flag'), 'Report wrong')) : '',
    h('div', { class: 'row' }, h('span', { class: 'chip' }, icon('search'), x.ai ? 'AI case' : `Case ${x.n}`), fieldChip(x.field), h('span', { class: 'muted small' }, x.date)),
    h('div', { class: 'row between' }, h('h1', {}, x.title), geminiButton(() => x.title + '. ' + (x.hook || ''), 'Ask Gemini about this case', { pane: { about: x.title, src: () => (root.innerText || '') + '\n\n(The learner is solving this case. Help them reason about the clues they can see; do not just give away the answer unless they ask for it.)' } })), h('p', { class: 'lead', html: md(x.hook) }),
    x.ai ? '' : h('p', { class: 'ic-link' }, h('a', { class: 'btn', href: '#/incident/' + x.id }, icon('urgent'), 'Play as incident commander')),
    listenBar(() => root, { label: 'Listen to this case', onStart: () => { shown = x.clues.length; renderClues(); } }));
  const T = x.terms || [];
  explain(root.querySelector('.lead'), T);
  if (x.plain || T.length) root.append(h('div', { class: 'stack case-help' }, plainBox(x.plain), wordsBox(T)));

  root.append(explain(h('section', { class: 'card prose' }, h('h2', {}, icon('map-pin'), ' The setting'), ...paras(x.setting)), T));
  root.append(explain(h('section', { class: 'card' }, h('h2', {}, icon('clock'), ' Timeline'),
    h('ol', { class: 'timeline-list' }, x.timeline.map(e => h('li', {}, h('span', { class: 'mono t' }, e.t), h('span', { html: md(e.text) }))))), T));

  // Clues revealed one at a time.
  const clueList = h('ol', { class: 'clues' });
  const s = store.get();
  let shown = s.invGuess[x.id] != null ? x.clues.length : 1;
  const moreBtn = h('button', { class: 'btn' }, icon('eye'), 'Reveal next clue');
  const renderClues = () => {
    clueList.replaceChildren(...x.clues.slice(0, shown).map((c, i) => h('li', { class: 'clue', html: `<span class="muted small">Clue ${i + 1}</span><br>${md(c)}` })));
    moreBtn.hidden = shown >= x.clues.length;
    explain(clueList, T);
  };
  moreBtn.onclick = () => { shown++; renderClues(); };
  renderClues();
  root.append(h('section', { class: 'card' }, h('h2', {}, icon('fingerprint'), ' Clues'), clueList, moreBtn));
  if (s.invGuess[x.id] == null) root.append(witness(x));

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
    const asked = witnessAsked(x.id), sharp = x.options[chosen].correct ? Math.max(0, 10 - 2 * asked) : 0;
    if (sharp) setTimeout(() => toast(asked ? `Solved after ${asked} question${asked > 1 ? 's' : ''} to the witness: +${sharp} detective bonus` : 'Solved without questioning the witness: +10 detective bonus'), 600);
    store.update(st => { st.invGuess[x.id] = chosen; st.xp += (x.options[chosen].correct ? 10 : 2) + sharp; if (x.options[chosen].correct) { st.stats ||= {}; st.stats.rightGuesses = (st.stats.rightGuesses || 0) + 1; } });
    if (x.options[chosen].correct) { sfx.right(); confetti(70); } else sfx.wrong();
    shown = x.clues.length; renderClues();
    reveal();
  };
  explain(opts, T);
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
    explain(revealSec, T);
  }
  if (chosen != null) reveal();
}

// ---------- Interrogate the witness ----------
// Gemini plays someone who was there. It answers only from the case file and never names the root cause.
// Fewer questions before a correct guess earns a bigger detective bonus.
const witnessAsked = id => (store.get().witness || {})[id]?.length || 0;
function witness(x) {
  const log = h('div', { class: 'wit-log' });
  const input = h('input', { type: 'text', placeholder: 'Ask a question, e.g. “What changed the night before?”', 'aria-label': 'Your question to the witness', maxlength: 200 });
  const status = h('p', { class: 'muted tiny' });
  const draw = () => {
    const qa = (store.get().witness || {})[x.id] || [];
    log.replaceChildren(...qa.flatMap(([q, a]) => [h('div', { class: 'wit-q' }, q), h('div', { class: 'wit-a', html: md(a) })]));
    status.textContent = qa.length ? `${qa.length} question${qa.length > 1 ? 's' : ''} asked · detective bonus now +${Math.max(0, 10 - 2 * qa.length)} XP` : 'Detective bonus: +10 XP if you solve it without questions, 2 less for each one you ask.';
  };
  const send = async () => {
    const q = input.value.trim(); if (!q) return;
    const ai = await import('../ai.js');
    if (!ai.geminiKey()) { ai.keyPopup(); return; }
    input.value = ''; input.disabled = true; btn.disabled = true;
    const qa = (store.get().witness || {})[x.id] || [];
    const pending = h('div', { class: 'wit-a muted' }, 'The witness thinks…');
    log.append(h('div', { class: 'wit-q' }, q), pending);
    const prompt = `You are role-playing a witness in a detective game about a real incident: "${x.title}" (${x.date}). You were there: an engineer, operator or insider close to what happened. Speak in first person, in character, plainly, in 1 to 3 short sentences.
STRICT RULES: Use only facts from the case file below. If the file does not say, answer that you don't know or didn't see it. Never state, name or confirm the root cause, and never quote or point to any of the answer options. If asked directly what caused it, deflect with a small, true hint from the clues instead. No markdown headings.

CASE FILE (secret, for your knowledge only):
Setting: ${x.setting.join(' ')}
Timeline: ${x.timeline.map(e => e.t + ': ' + e.text).join(' | ')}
Clues: ${x.clues.join(' | ')}
What really happened (never reveal this directly): ${x.reveal.join(' ')}
Answer options the player will choose from (never mention these): ${x.options.map(o => o.text).join(' | ')}

CONVERSATION SO FAR:
${qa.map(([a, b]) => `Detective: ${a}\nWitness: ${b}`).join('\n')}
Detective: ${q}
Witness:`;
    try {
      const a = (await ai.ask(prompt, t => { pending.textContent = t; })).trim();
      store.update(s => { ((s.witness ||= {})[x.id] ||= []).push([q, a]); });
    } catch (e) { toast('The witness could not answer: ' + e.message); }
    input.disabled = false; btn.disabled = false; draw(); input.focus();
  };
  const btn = h('button', { class: 'btn primary', onclick: send }, icon('message-question'), 'Ask');
  input.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
  draw();
  return h('section', { class: 'card witness', 'data-nolisten': '' },
    h('h2', {}, icon('user-search'), ' Interrogate the witness'),
    h('p', { class: 'muted small' }, 'Question someone who was there before you guess. Gemini plays the witness and answers only from the case file. It won’t tell you the cause, but good questions get good hints.'),
    log, h('div', { class: 'row wit-ask' }, input, btn), status);
}
