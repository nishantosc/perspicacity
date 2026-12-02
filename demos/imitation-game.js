// The imitation game: spot the machine in pairs of answers, then see what the test does and does not measure.
// All answers are hand-written for this demo (no network, no live model). "Machine" answers imitate the style of
// real systems from different eras.
export const meta = { id: 'imitation-game', title: 'The imitation game' };

const ROUNDS = [
  {
    q: "I've been feeling pretty stressed about exams.",
    human: "ugh same. I've got two on Thursday and I haven't even opened the stats notes. what are yours?",
    machine: 'Why do you say you have been feeling pretty stressed about exams?',
    era: '1960s pattern matching',
    tell: 'This is the trick of ELIZA (1966): grab your own words, flip "I" to "you", and hand them back as a question. No understanding needed, yet some people who used ELIZA confided in it.'
  },
  {
    q: 'Add 34957 to 70764.',
    human: '105721. Had to do it on paper, carrying the ones.',
    machine: '(pauses for about 30 seconds) 105621.',
    era: "Turing's own 1950 example",
    tell: 'A trick round. The slow, wrong answer (the real sum is 105721) comes straight from Turing\'s paper. He argued a machine playing well would hide its "deadly accuracy" and add deliberate slips. Imitating human flaws is part of the game.'
  },
  {
    q: "What's your favourite smell?",
    human: "Petrol, which I know is weird. Also my nan's kitchen on a Sunday when the roast potatoes were in.",
    machine: "What a lovely question! Many people adore the smell of rain on dry earth, known as petrichor, or freshly baked bread. Personally, I find the scent of morning coffee wonderfully comforting.",
    era: '2020s assistant style',
    tell: 'Polished, upbeat, explains a word nobody asked about, and picks the most popular possible answer. A chatbot trained to be helpful drifts toward the average. The human answer is odd and specific, tied to a real memory.'
  },
  {
    q: 'Can you explain how a rainbow forms?',
    human: 'Sunlight enters a raindrop, bends, bounces off the back and bends again on the way out. Each colour bends by a slightly different amount, so they fan out. That\'s why the sun has to be behind you.',
    machine: 'lol no idea, something about light and water? I failed physics tbh',
    era: 'Persona-prompted chatbot',
    tell: 'The clear, correct explanation was the human. Modern models can be told to play a casual, slightly clueless character, and pretending not to know things is an old trick: in 2014 a bot called "Eugene Goostman" posed as a 13-year-old boy to excuse its gaps.'
  },
  {
    q: "The trophy didn't fit in the suitcase because it was too big. What was too big?",
    human: 'The trophy. Obviously? Is this a trick question',
    machine: 'The suitcase was too big. Do you like to travel?',
    era: '1990s chatbot',
    tell: 'Working out what "it" means needs knowledge of the world (big things do not fit in small things). Older chatbots failed these "Winograd" puzzles and changed the subject. Today\'s large language models usually get them right, so this tell has mostly vanished.'
  },
  {
    q: 'Would you rather fight one horse-sized duck or a hundred duck-sized horses?',
    human: "100 tiny horses. They'd be kind of cute and I could just run away. A horse-sized duck is a nightmare, geese are bad enough.",
    machine: 'Great question! Both options have pros and cons. A horse-sized duck would be a single powerful opponent, while a hundred duck-sized horses could overwhelm you with numbers. Ultimately, it depends on your strategy!',
    era: '2020s assistant style',
    tell: 'Refusing to pick a side, a neat list of pros and cons, and a cheerful wrap-up. That is the house style of assistant chatbots, not of a person being silly with a friend.'
  },
  {
    q: "What's something you've changed your mind about?",
    human: 'Olives. Hated them until I was about 20, now I eat them straight out of the jar.',
    machine: "I used to believe that being busy meant being productive, but I've come to see that rest and reflection are just as important for meaningful work.",
    era: '2020s assistant style',
    tell: 'A tidy life lesson that could hang on an office wall. Plenty of humans say things like this too, so this is a weak clue. Notice how much your guesses rely on style and vibes, not on evidence of thinking.'
  },
];

const CSS = `
.ig .ig-q{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .9rem}
.ig .ig-q small{display:block;color:var(--muted);font-size:.78rem}
.ig .ig-ans{text-align:left;justify-content:flex-start;align-items:flex-start;flex-direction:column;gap:.2rem;width:100%;line-height:1.45;padding:.7rem .9rem}
.ig .ig-ans b{font-size:.78rem;color:var(--muted);font-weight:600}
.ig .ig-ans.machine{border-color:var(--accent);background:var(--accent-soft)}
.ig .ig-ans.picked.right{outline:2px solid var(--good)}
.ig .ig-ans.picked.wrong{outline:2px solid var(--bad)}
.ig .ig-ans:disabled{opacity:1;cursor:default}
.ig .ig-fb{border-left:3px solid var(--accent);padding:.2rem 0 .2rem .8rem}
.ig .ig-fb p{margin:0 0 .4rem}
.ig .ig-dots{gap:.3rem}
.ig .ig-dot{width:.7rem;height:.7rem;border-radius:50%;background:var(--surface-2);border:1px solid var(--border)}
.ig .ig-dot.right{background:var(--good);border-color:var(--good)}
.ig .ig-dot.wrong{background:var(--bad);border-color:var(--bad)}
.ig .ig-dot.now{border-color:var(--accent);border-width:2px}
.ig h3{margin:.2rem 0 .3rem}
.ig ul{margin:0;padding-left:1.2rem}
.ig li{margin:.25rem 0}
`;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function shuffle(a) {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}

export function mount(root, ctx = {}) {
  const box = el('div', 'ig stack');
  const style = el('style'); style.textContent = CSS;
  const body = el('div', 'stack');
  box.append(style, body);
  root.append(box);

  let order, idx, results, finished = false, alive = true;
  const listeners = [];
  const on = (node, ev, fn) => { node.addEventListener(ev, fn); listeners.push([node, ev, fn]); };
  const clearListeners = () => { for (const [n, e, f] of listeners.splice(0)) n.removeEventListener(e, f); };
  const done = () => { if (!finished) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } } };

  function start() {
    order = ROUNDS.map((r, i) => ({ r, machineFirst: Math.random() < 0.5, i }));
    // keep the trick round out of the first slot so the learner sees the basic idea first
    order = [order[0], ...shuffle(order.slice(1))];
    idx = 0; results = [];
    intro();
  }

  function intro() {
    clearListeners(); body.textContent = '';
    body.append(el('h3', '', 'Spot the machine'));
    body.append(el('p', '', 'In 1950 Turing proposed a game: an interrogator types questions to two hidden players, one human and one machine, and must say which is which. Here you are the interrogator. Each round shows one question and two answers. Tap the one you think came from a machine.'));
    body.append(el('p', 'muted', `${ROUNDS.length} rounds. Every answer was hand-written for this demo; the "machine" ones copy the style of real systems from different decades.`));
    const go = el('button', 'btn primary', 'Start');
    on(go, 'click', () => round());
    body.append(go);
  }

  function dots() {
    const d = el('div', 'row ig-dots');
    order.forEach((_, i) => {
      const c = el('span', 'ig-dot');
      if (i < results.length) c.classList.add(results[i] ? 'right' : 'wrong');
      if (i === idx) c.classList.add('now');
      d.append(c);
    });
    return d;
  }

  function round() {
    clearListeners(); body.textContent = '';
    const { r, machineFirst } = order[idx];
    body.append(dots());
    const q = el('div', 'ig-q');
    q.append(el('small', '', `Round ${idx + 1} of ${order.length}. The interrogator asks:`), document.createTextNode(r.q));
    body.append(q);
    const answers = machineFirst ? [['machine', r.machine], ['human', r.human]] : [['human', r.human], ['machine', r.machine]];
    const btns = answers.map(([who, text], i) => {
      const b = el('button', 'btn ig-ans');
      b.append(el('b', '', i === 0 ? 'Player X' : 'Player Y'), el('span', '', text));
      b.dataset.who = who;
      body.append(b);
      return b;
    });
    const fb = el('div', 'ig-fb'); fb.style.display = 'none';
    body.append(fb);
    btns.forEach(b => on(b, 'click', () => {
      if (b.disabled) return;
      const right = b.dataset.who === 'machine';
      results.push(right);
      btns.forEach(x => {
        x.disabled = true;
        if (x.dataset.who === 'machine') { x.classList.add('machine'); x.querySelector('b').textContent += ' · machine'; }
        else x.querySelector('b').textContent += ' · human';
      });
      b.classList.add('picked', right ? 'right' : 'wrong');
      fb.style.display = '';
      fb.append(el('p', '', right ? 'You spotted it.' : 'Fooled you.'));
      const era = el('p'); era.append(el('span', 'chip', r.era)); fb.append(era);
      fb.append(el('p', '', r.tell));
      const nx = el('button', 'btn primary', idx + 1 < order.length ? 'Next round' : 'See what this means');
      on(nx, 'click', () => { idx++; if (idx < order.length) round(); else summary(); });
      fb.append(nx);
      if (alive && nx.scrollIntoView) try { nx.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* ignore */ }
    }));
  }

  function section(title, items) {
    const s = el('div', 'stack'); s.style.gap = '.2rem';
    s.append(el('h3', '', title));
    const ul = el('ul');
    items.forEach(t => ul.append(el('li', '', t)));
    s.append(ul);
    return s;
  }

  function summary() {
    clearListeners(); body.textContent = '';
    const score = results.filter(Boolean).length;
    body.append(dots());
    body.append(el('h3', '', `You spotted ${score} of ${order.length} machines`));
    body.append(el('p', 'muted', 'Look back at how you decided: almost every clue was about style (too polite, too tidy, too generic) rather than about whether anyone was actually thinking.'));
    body.append(section('What the test measures', [
      'Whether a machine\'s conversation can be told apart from a person\'s, by a particular judge, in a limited time.',
      'It replaces the fuzzy question "can machines think?" with something you can actually run and score. That was Turing\'s real move.',
    ]));
    body.append(section('What it does not measure', [
      'Understanding, truthfulness or consciousness. A system can sound human while being confidently wrong.',
      'General ability: the test rewards imitation, so a machine may do best by hiding skills (fast maths) and faking flaws (typos, ignorance).',
      'It depends heavily on the judge. People have been fooled by very simple programs, and real humans sometimes get labelled as machines.',
    ]));
    body.append(section('How large language models changed the game', [
      'Fluent, on-topic text is now cheap. The old tells (changing the subject, failing simple puzzles) have mostly disappeared.',
      'In a 2025 study at UC San Diego, people chatting for five minutes picked GPT-4.5, told to play a persona, as the human more often than the real human.',
      'So researchers now lean on other tests: benchmarks of reasoning, coding and honesty, and checks for what a model does, not just how it sounds.',
    ]));
    const again = el('button', 'btn', 'Play again');
    on(again, 'click', () => start());
    body.append(again);
    done();
  }

  start();
  return () => { alive = false; clearListeners(); box.remove(); };
}
