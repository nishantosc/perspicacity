// Next word: how a language model writes, one word at a time.
// A tiny model counts which word followed which (in a small built-in library of sentences), turns the counts
// into probabilities, and picks the next word. A temperature slider reshapes those probabilities.
export const meta = { id: 'next-word', title: 'Guess the next word' };

const CSS = `
.nw .nw-text{font-size:1.15rem;line-height:1.6;padding:.8rem .9rem;border-radius:var(--radius);background:var(--surface-2);min-height:3.4em}
.nw .nw-text .w{animation:nw-in .25s ease-out}
.nw .nw-text .cur{display:inline-block;width:.55em;height:1.1em;vertical-align:-.15em;background:var(--accent);margin-left:.15em;animation:nw-blink 1s steps(1) infinite}
@keyframes nw-in{from{opacity:0;transform:translateY(4px)}}
@keyframes nw-blink{50%{opacity:0}}
.nw .nw-bars{display:grid;gap:.35rem}
.nw .nw-bar{display:grid;grid-template-columns:7.5rem 1fr 3.2rem;gap:.5rem;align-items:center;font:inherit;color:var(--text);background:transparent;border:1px solid var(--border);border-radius:10px;padding:.35rem .5rem;cursor:pointer;min-height:40px;text-align:left}
.nw .nw-bar:hover{border-color:var(--accent)}
.nw .nw-bar b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nw .nw-fill{height:.7rem;border-radius:999px;background:linear-gradient(90deg,var(--accent),var(--accent-2,var(--accent)));transition:width .25s ease-out;min-width:2px}
.nw .nw-bar span:last-child{font-variant-numeric:tabular-nums;text-align:right;font-size:.85rem;color:var(--muted)}
.nw .nw-sl{display:grid;grid-template-columns:1fr auto;gap:.1rem .5rem;align-items:center;font-size:.9rem}
.nw .nw-sl .slider{grid-column:1 / -1}
.nw .nw-goal{border:1px dashed var(--border);border-radius:var(--radius);padding:.6rem .8rem;font-size:.88rem}
.nw .nw-goal ul{margin:.3rem 0 0;padding-left:1.1rem}
.nw .nw-goal li.ok{color:var(--good)}
.nw .nw-goal li.ok::marker{content:"✓  "}
.nw .nw-note{font-size:.88rem;color:var(--muted);margin:0}
.nw .nw-win{background:var(--accent-soft);border-radius:var(--radius);padding:.7rem .85rem;font-size:.9rem}
@media (max-width:420px){.nw .nw-bar{grid-template-columns:5.5rem 1fr 3rem}}
`;

// The model's whole "training set". Small on purpose: you can see why each guess is made.
const LIBRARY = [
  'the cat sat on the mat .',
  'the cat sat on the sofa .',
  'the dog sat on the mat .',
  'the dog ran to the park .',
  'the cat ran to the door .',
  'the robot sat on the shelf .',
  'the robot learned to read .',
  'the robot learned to draw .',
  'the model learned to write .',
  'the model learned to read .',
  'the model guessed the next word .',
  'the model guessed the answer .',
  'a cat sat on a wall .',
  'a dog ran to a ball .',
  'a robot ran to the door .',
  'the sun rose over the park .',
  'the sun rose over the sea .',
  'the moon rose over the sea .',
  'my dog ran to the sea .',
  'my cat learned to open the door .',
];
const STARTS = ['the', 'a', 'my'];

// Counts of which word followed each pair of words (a trigram model), with single-word counts as a fallback.
function train() {
  const tri = new Map(), bi = new Map();
  const add = (m, k, w) => { const c = m.get(k) || new Map(); c.set(w, (c.get(w) || 0) + 1); m.set(k, c); };
  for (const s of LIBRARY) {
    const w = ('<s> ' + s).split(' '); // <s> marks the start of a sentence
    for (let i = 0; i < w.length - 1; i++) {
      add(bi, w[i], w[i + 1]);
      if (i > 0) add(tri, w[i - 1] + ' ' + w[i], w[i + 1]);
    }
  }
  return { tri, bi };
}
const M = train();

function counts(words) {
  const a = words[words.length - 2], b = words[words.length - 1];
  return (a && M.tri.get(a + ' ' + b)) || M.bi.get(b) || new Map([['.', 1]]);
}
// Counts become probabilities. Temperature 0 means always the top word; higher spreads the chances out.
function probs(words, temp) {
  const c = [...counts(words)].sort((x, y) => y[1] - x[1]);
  if (temp <= 0.001) return c.map(([w], i) => [w, i === 0 ? 1 : 0]);
  const logits = c.map(([, n]) => Math.log(n) / temp), mx = Math.max(...logits);
  const ex = logits.map(l => Math.exp(l - mx)), sum = ex.reduce((s, x) => s + x, 0);
  return c.map(([w], i) => [w, ex[i] / sum]);
}

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

export function mount(root, ctx = {}) {
  const box = el('div', 'nw stack');
  const style = el('style'); style.textContent = CSS; box.append(style);
  let words = ['<s>', 'the'], temp = 0.8, finished = false, timer = 0;
  const goals = { greedy: false, varied: false, unlikely: false };
  let greedyRuns = [], hotRuns = new Set();

  const intro = el('div', 'nw-note');
  intro.textContent = 'This tiny model has read 20 short sentences. For each next word it counts what came after the last two words, turns those counts into chances, then picks one. Tap a word to choose it yourself, or let the model write.';

  const text = el('div', 'nw-text'); text.setAttribute('aria-live', 'polite');
  const bars = el('div', 'nw-bars'); bars.setAttribute('role', 'group'); bars.setAttribute('aria-label', 'Next word chances');
  const why = el('p', 'nw-note');

  const sl = el('label', 'nw-sl'); const slL = el('span', '', 'Temperature'); const slV = el('b');
  const inp = el('input', 'slider'); inp.type = 'range'; inp.min = 0; inp.max = 2; inp.step = 0.1; inp.value = temp; inp.setAttribute('aria-label', 'Temperature');
  sl.append(slL, slV, inp);
  inp.addEventListener('input', () => { temp = +inp.value; draw(); });

  const row = el('div', 'row');
  const step = el('button', 'btn', 'Next word');
  const write = el('button', 'btn primary', 'Write a sentence');
  const reset = el('button', 'btn ghost', 'Start over');
  row.append(write, step, reset);

  const goal = el('div', 'nw-goal');
  const goalT = el('b', '', 'Try this');
  const ul = el('ul');
  const gi = [
    ['greedy', 'Set temperature to 0 and write two sentences from the same start. Are they the same?'],
    ['varied', 'Set temperature to 1.5 or more and write three sentences. Do you get different ones?'],
    ['unlikely', 'Tap a word the model gave less than a 20% chance.'],
  ].map(([k, t]) => { const li = el('li', '', t); li.dataset.k = k; ul.append(li); return li; });
  goal.append(goalT, ul);
  const win = el('div', 'nw-win'); win.hidden = true;
  win.textContent = 'That is the whole trick, just enormously bigger. A real model has read trillions of words and uses a neural network instead of counts, but it still writes one word (token) at a time from a list of chances, and temperature decides how adventurous it is. Same chances plus temperature 0 gives the same answer every time.';

  box.append(intro, text, el('div', 'nw-note', 'Chances for the next word:'), bars, why, sl, row, goal, win);
  root.append(box);

  const ended = () => words[words.length - 1] === '.' || words.length > 15;
  const shown = () => words.filter(w => w !== '<s>');
  function pick(w) { words.push(w); draw(); }
  function sample() {
    const p = probs(words, temp); let r = Math.random(), w = p[0][0];
    for (const [x, q] of p) { if ((r -= q) <= 0) { w = x; break; } }
    return w;
  }
  function draw() {
    slV.textContent = temp === 0 ? '0 (always the top word)' : temp.toFixed(1);
    text.replaceChildren(...shown().map((w, i) => { const s = el('span', 'w', (i && w !== '.' ? ' ' : '') + w); return s; }));
    if (!ended()) text.append(el('span', 'cur'));
    const p = ended() ? [] : probs(words, temp);
    const raw = ended() ? [] : [...counts(words)];
    bars.replaceChildren(...p.slice(0, 6).map(([w, q]) => {
      const b = el('button', 'nw-bar'); b.type = 'button';
      const fill = el('div', 'nw-fill'); fill.style.width = Math.round(q * 100) + '%';
      const track = el('div'); track.append(fill);
      b.append(el('b', '', w === '.' ? '(end)' : w), track, el('span', '', Math.round(q * 100) + '%'));
      b.setAttribute('aria-label', `${w === '.' ? 'end of sentence' : w}, ${Math.round(q * 100)} percent`);
      b.addEventListener('click', () => { stop(); if (q < 0.2) done('unlikely'); pick(w); });
      return b;
    }));
    if (ended()) why.textContent = 'Sentence finished. Start over or write another.';
    else {
      const last2 = words.slice(-2).filter(w => w !== '<s>').join(' '), lead = words.length === 2 ? 'At the start of a sentence, after' : 'After', total = raw.reduce((s, [, n]) => s + n, 0);
      why.textContent = `${lead} “${last2}”, the library has ${total} example${total === 1 ? '' : 's'}: ` + raw.sort((a, b) => b[1] - a[1]).slice(0, 4).map(([w, n]) => `${w === '.' ? 'end' : w} ×${n}`).join(', ') + '.';
    }
    step.disabled = ended();
  }
  function stop() { clearTimeout(timer); timer = 0; write.disabled = false; }
  function done(k) {
    if (goals[k]) return;
    goals[k] = true;
    gi.forEach(li => li.classList.toggle('ok', goals[li.dataset.k]));
    if (!finished && Object.values(goals).every(Boolean)) { finished = true; win.hidden = false; ctx.done?.(); }
  }
  function writeAll() {
    stop();
    words = words.slice(0, 2); write.disabled = true;
    const start = words[1];
    const go = () => {
      if (ended()) {
        stop();
        const s = shown().join(' ');
        if (temp === 0) { greedyRuns.push(start + '|' + s); const same = greedyRuns.filter(x => x.startsWith(start + '|')); if (same.length >= 2 && same.every(x => x === same[0])) done('greedy'); }
        if (temp >= 1.5) { hotRuns.add(s); if (hotRuns.size >= 2) done('varied'); }
        return;
      }
      pick(sample());
      timer = setTimeout(go, 260);
    };
    draw(); timer = setTimeout(go, 200);
  }
  step.addEventListener('click', () => { stop(); if (!ended()) pick(sample()); });
  write.addEventListener('click', writeAll);
  reset.addEventListener('click', () => { stop(); words = ['<s>', STARTS[Math.floor(Math.random() * STARTS.length)]]; draw(); });
  draw();
  return () => { clearTimeout(timer); };
}
