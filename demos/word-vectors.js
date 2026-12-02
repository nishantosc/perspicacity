// Word vectors, hand-made: about sixty words placed in a small meaning space so that word arithmetic
// (king minus man plus woman) works, nearest neighbours make sense, and odd-one-out can be played.
// The numbers are illustrative, written by hand; real word2vec learns ~300 numbers per word from text.
export const meta = { id: 'word-vectors', title: 'Word arithmetic in a tiny meaning space' };

const NS = 'http://www.w3.org/2000/svg';
const DIMS = ['royal', 'male', 'young', 'person', 'family', 'animal', 'canine', 'feline', 'cattle', 'horse', 'wild',
  'country', 'capital', 'food', 'france', 'italy', 'japan', 'germany', 'spain',
  'verb', 'past', 'walk', 'swim', 'run', 'eat', 'vehicle', 'big', 'fruit', 'colour', 'warm'];
const W = {
  // people
  king: { royal: 1, male: 1, person: 1 }, queen: { royal: 1, male: -1, person: 1 },
  prince: { royal: 1, male: 1, young: .7, person: 1 }, princess: { royal: 1, male: -1, young: .7, person: 1 },
  man: { male: 1, person: 1 }, woman: { male: -1, person: 1 },
  boy: { male: 1, young: 1, person: 1 }, girl: { male: -1, young: 1, person: 1 },
  father: { male: 1, person: 1, family: 1 }, mother: { male: -1, person: 1, family: 1 },
  son: { male: 1, young: .6, person: 1, family: 1 }, daughter: { male: -1, young: .6, person: 1, family: 1 },
  uncle: { male: 1, person: 1, family: .4, young: -.3 }, aunt: { male: -1, person: 1, family: .4, young: -.3 },
  // animals
  dog: { animal: 1, canine: 1 }, puppy: { animal: 1, canine: 1, young: 1 },
  cat: { animal: 1, feline: 1 }, kitten: { animal: 1, feline: 1, young: 1 },
  cow: { animal: 1, cattle: 1, big: .5 }, calf: { animal: 1, cattle: 1, young: 1, big: .2 },
  horse: { animal: 1, horse: 1, big: .6 }, foal: { animal: 1, horse: 1, young: 1, big: .3 },
  wolf: { animal: 1, canine: .9, wild: 1 }, tiger: { animal: 1, feline: .9, wild: 1, big: .5 },
  // places
  France: { country: 1, france: 1 }, Paris: { capital: 1, france: 1 },
  Italy: { country: 1, italy: 1 }, Rome: { capital: 1, italy: 1 },
  Japan: { country: 1, japan: 1 }, Tokyo: { capital: 1, japan: 1 },
  Germany: { country: 1, germany: 1 }, Berlin: { capital: 1, germany: 1 },
  Spain: { country: 1, spain: 1 }, Madrid: { capital: 1, spain: 1 },
  // foods
  croissant: { food: 1, france: .8 }, pizza: { food: 1, italy: .8 }, sushi: { food: 1, japan: .8 },
  pretzel: { food: 1, germany: .8 }, paella: { food: 1, spain: .8 },
  // verbs
  walk: { verb: 1, walk: 1 }, walked: { verb: 1, walk: 1, past: 1 },
  swim: { verb: 1, swim: 1 }, swam: { verb: 1, swim: 1, past: 1 },
  run: { verb: 1, run: 1 }, ran: { verb: 1, run: 1, past: 1 },
  eat: { verb: 1, eat: 1, food: .3 }, ate: { verb: 1, eat: 1, food: .3, past: 1 },
  // vehicles
  car: { vehicle: 1 }, bus: { vehicle: 1, big: .8 }, bicycle: { vehicle: 1, big: -.4 }, train: { vehicle: 1, big: 1 },
  // fruit and colours
  apple: { fruit: 1, food: .5 }, banana: { fruit: 1, food: .5 }, orange: { fruit: 1, food: .5, colour: .5, warm: .4 }, grape: { fruit: 1, food: .5 },
  red: { colour: 1, warm: 1 }, green: { colour: 1, warm: -.6 }, blue: { colour: 1, warm: -1 }, yellow: { colour: 1, warm: .7 }
};
const GROUPS = [
  ['People', ['king', 'queen', 'prince', 'princess', 'man', 'woman', 'boy', 'girl', 'father', 'mother', 'son', 'daughter', 'uncle', 'aunt']],
  ['Animals', ['dog', 'puppy', 'cat', 'kitten', 'cow', 'calf', 'horse', 'foal', 'wolf', 'tiger']],
  ['Places', ['France', 'Paris', 'Italy', 'Rome', 'Japan', 'Tokyo', 'Germany', 'Berlin', 'Spain', 'Madrid']],
  ['Food', ['croissant', 'pizza', 'sushi', 'pretzel', 'paella', 'apple', 'banana', 'orange', 'grape']],
  ['Verbs', ['walk', 'walked', 'swim', 'swam', 'run', 'ran', 'eat', 'ate']],
  ['Other', ['car', 'bus', 'bicycle', 'train', 'red', 'green', 'blue', 'yellow']]
];
const PRESETS = [['king', 'man', 'woman'], ['Paris', 'France', 'Japan'], ['puppy', 'dog', 'cat'], ['walked', 'walk', 'swim'], ['pizza', 'Italy', 'Japan'], ['uncle', 'man', 'woman']];
const ODD = [
  ['cat', 'dog', 'horse', 'Paris'], ['red', 'blue', 'banana', 'green'], ['Tokyo', 'Berlin', 'Madrid', 'sushi'],
  ['puppy', 'kitten', 'foal', 'cow'], ['father', 'uncle', 'son', 'aunt'], ['walked', 'swam', 'ran', 'eat'],
  ['bus', 'train', 'car', 'tiger'], ['Paris', 'Rome', 'Tokyo', 'Japan']
];

// Small deterministic jitter so the space is not perfectly tidy, like a real learned one.
function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
const VEC = (() => {
  const r = rng(7), out = {};
  for (const w in W) out[w] = DIMS.map(d => (W[w][d] || 0) + (r() - .5) * .16);
  return out;
})();
const WORDS = Object.keys(VEC);
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const norm = a => Math.sqrt(dot(a, a)) || 1;
export const cosine = (a, b) => dot(a, b) / (norm(a) * norm(b));
export function nearest(v, exclude = [], k = 5) {
  return WORDS.filter(w => !exclude.includes(w)).map(w => [w, cosine(v, VEC[w])]).sort((a, b) => b[1] - a[1]).slice(0, k);
}
export function analogy(a, b, c) { const v = VEC[a].map((x, i) => x - VEC[b][i] + VEC[c][i]); return { v, top: nearest(v, [a, b, c], 3) }; }
export function oddOne(words) {
  const sc = words.map(w => words.filter(x => x !== w).reduce((s, x) => s + cosine(VEC[w], VEC[x]), 0) / (words.length - 1));
  return { pick: words[sc.indexOf(Math.min(...sc))], sc };
}
// 2D picture of some vectors: principal component analysis by power iteration.
function pca2(vs) {
  const n = vs.length, d = vs[0].length;
  const mean = Array(d).fill(0); vs.forEach(v => v.forEach((x, i) => { mean[i] += x / n; }));
  const X = vs.map(v => v.map((x, i) => x - mean[i]));
  const comps = [];
  for (let c = 0; c < 2; c++) {
    let u = Array.from({ length: d }, (_, i) => Math.sin(i * 1.7 + c * 3.1 + 1));
    for (let it = 0; it < 60; it++) {
      const s = X.map(x => dot(x, u));
      const nu = Array(d).fill(0); X.forEach((x, k) => x.forEach((xi, i) => { nu[i] += xi * s[k]; }));
      comps.forEach(p => { const pr = dot(nu, p); nu.forEach((_, i) => { nu[i] -= pr * p[i]; }); });
      const nn = norm(nu); u = nu.map(x => x / nn);
    }
    comps.push(u);
  }
  return X.map(x => [dot(x, comps[0]), dot(x, comps[1])]);
}

const CSS = `
.wv .wv-hint{background:var(--surface-2);border-radius:var(--radius);padding:.7rem .9rem}
.wv .wv-hint p{margin:0}
.wv .wv-tabs{display:flex;gap:.35rem}
.wv .wv-tab{font:inherit;font-size:.85rem;padding:.35rem .9rem;border-radius:999px;border:1px solid var(--border);background:var(--surface);color:var(--text);cursor:pointer;min-height:40px}
.wv .wv-tab.on{background:var(--accent);border-color:var(--accent);color:#fff}
.wv .wv-eq{display:flex;flex-wrap:wrap;gap:.4rem;align-items:center;font-size:.95rem}
.wv select{font:inherit;font-size:.95rem;min-height:44px;padding:.3rem .5rem;border-radius:10px;border:1px solid var(--border);background:var(--surface);color:var(--text);max-width:9.5rem}
.wv .wv-chips{display:flex;flex-wrap:wrap;gap:.35rem}
.wv .wv-chips .chip{cursor:pointer;border:none;font:inherit;font-size:.8rem;min-height:34px}
.wv .wv-ans{font-size:1.05rem}
.wv .wv-ans b{color:var(--accent);font-size:1.3rem}
.wv svg{width:100%;max-width:520px;display:block;margin:0 auto;touch-action:manipulation;user-select:none;-webkit-user-select:none;background:var(--surface-2);border-radius:var(--radius)}
.wv .wv-nb{display:grid;grid-template-columns:auto 1fr 3rem;gap:.25rem .6rem;align-items:center;font-size:.85rem}
.wv .wv-track{height:.7rem;background:var(--surface-2);border-radius:6px;overflow:hidden}
.wv .wv-fill{height:100%;background:var(--accent);border-radius:6px}
.wv .wv-odd{display:grid;grid-template-columns:1fr 1fr;gap:.5rem}
.wv .wv-odd .btn{font-size:1.05rem;min-height:56px}
.wv .wv-odd .btn.right{background:var(--good);border-color:var(--good);color:#fff}
.wv .wv-odd .btn.wrong{background:var(--bad);border-color:var(--bad);color:#fff}
.wv .wv-small{font-size:.8rem}
.wv .wv-fb{min-height:1.3rem;font-size:.9rem}
`;
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function sv(tag, attrs) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }
const shuffle = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

export function mount(root, ctx = {}) {
  const box = el('div', 'wv stack');
  const style = el('style'); style.textContent = CSS; box.append(style);
  let tab = 0, alive = true, finished = false;
  const tried = new Set();
  let rounds = shuffle(ODD).slice(0, 5), round = 0, scoreOdd = 0, answered = false, gameOver = false;

  const tabs = el('div', 'wv-tabs');
  const t1 = el('button', 'wv-tab', 'Word arithmetic'), t2 = el('button', 'wv-tab', 'Odd one out');
  tabs.append(t1, t2);
  const hint = el('div', 'wv-hint'); const hintP = el('p'); hint.append(hintP);
  const body = el('div', 'stack');
  const foot = el('p', 'muted wv-small', `Illustrative only: these ${WORDS.length} words and their 30 numbers each were placed by hand, with a little random wobble, so the ideas are easy to see. Real word2vec learns around 300 numbers per word, for millions of words, just by predicting neighbours in text. The map squashes 30 dimensions into 2, so distances on it are only approximate.`);
  box.append(tabs, hint, body, foot);
  root.append(box);

  function maybeDone() {
    if (!finished && tried.size >= 3 && gameOver) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } }
  }

  // ---------- map
  function drawMap(svg, words, opts = {}) {
    svg.textContent = '';
    const pts = pca2(words.map(w => opts.vecs && opts.vecs[w] ? opts.vecs[w] : VEC[w]));
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const W0 = 340, H0 = 240, pad = 34;
    const minx = Math.min(...xs), maxx = Math.max(...xs), miny = Math.min(...ys), maxy = Math.max(...ys);
    const sx = (W0 - 2 * pad) / ((maxx - minx) || 1), sy = (H0 - 2 * pad) / ((maxy - miny) || 1);
    const P = pts.map(([x, y]) => [pad + (x - minx) * sx, pad + (y - miny) * sy]);
    const idx = w => words.indexOf(w);
    const defs = sv('defs');
    const mk = sv('marker', { id: 'wv-ar', viewBox: '0 0 10 10', refX: '9', refY: '5', markerWidth: '6', markerHeight: '6', orient: 'auto-start-reverse' });
    mk.append(sv('path', { d: 'M0 0 L10 5 L0 10 z', style: 'fill:var(--warn)' }));
    defs.append(mk); svg.append(defs);
    (opts.arrows || []).forEach(([a, b]) => {
      const i = idx(a), j = idx(b); if (i < 0 || j < 0) return;
      const [x1, y1] = P[i], [x2, y2] = P[j];
      const len = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / len, uy = (y2 - y1) / len;
      svg.append(sv('line', { x1: x1 + ux * 6, y1: y1 + uy * 6, x2: x2 - ux * 8, y2: y2 - uy * 8, style: 'stroke:var(--warn);stroke-width:2', 'marker-end': 'url(#wv-ar)' }));
    });
    words.forEach((w, i) => {
      const hl = (opts.highlight || []).includes(w), main = w === opts.focus;
      const g = sv('g', { 'data-w': w, style: 'cursor:pointer' });
      g.append(sv('circle', { cx: P[i][0], cy: P[i][1], r: 14, style: 'fill:transparent' }));
      g.append(sv('circle', { cx: P[i][0], cy: P[i][1], r: main ? 6 : hl ? 5 : 3.5, style: `fill:${main ? 'var(--accent)' : hl ? 'var(--warn)' : 'var(--muted)'}` }));
      const t = sv('text', { x: P[i][0] + 7, y: P[i][1] - 6, style: `fill:var(--text);font-size:${main || hl ? 12 : 10.5}px;font-weight:${main || hl ? 700 : 400};pointer-events:none` });
      t.textContent = w === '?' ? 'you land here' : w;
      g.append(t);
      svg.append(g);
    });
  }

  // ---------- arithmetic tab
  let selA, selB, selC, ans, nbBox, svg, mapNote;
  function wordSelect(val) {
    const s = el('select');
    GROUPS.forEach(([name, ws]) => { const og = document.createElement('optgroup'); og.label = name; ws.forEach(w => { const o = el('option', '', w); o.value = w; og.append(o); }); s.append(og); });
    s.value = val; return s;
  }
  function arithView() {
    const v = el('div', 'stack');
    const eq = el('div', 'wv-eq');
    selA = wordSelect('king'); selB = wordSelect('man'); selC = wordSelect('woman');
    eq.append(selA, el('span', '', 'minus'), selB, el('span', '', 'plus'), selC);
    [selA, selB, selC].forEach(s => s.addEventListener('change', compute));
    const chips = el('div', 'wv-chips');
    PRESETS.forEach(p => { const c = el('button', 'chip', `${p[0]} - ${p[1]} + ${p[2]}`); c.addEventListener('click', () => { selA.value = p[0]; selB.value = p[1]; selC.value = p[2]; compute(); }); chips.append(c); });
    ans = el('div', 'wv-ans');
    svg = sv('svg', { viewBox: '0 0 340 240', role: 'img', 'aria-label': 'Map of word vectors' });
    svg.addEventListener('click', onMapClick);
    mapNote = el('div', 'muted wv-small');
    nbBox = el('div', 'wv-nb');
    v.append(eq, el('div', 'muted wv-small', 'Try one of these:'), chips, ans, svg, mapNote, nbBox);
    return v;
  }
  function compute() {
    const a = selA.value, b = selB.value, c = selC.value;
    const { v, top } = analogy(a, b, c);
    tried.add(a + b + c);
    ans.textContent = '';
    ans.append(document.createTextNode(`${a} minus ${b} plus ${c} lands nearest to `), el('b', '', top[0][0]));
    ans.append(el('div', 'muted wv-small', `Runners-up: ${top.slice(1).map(([w, s]) => `${w} (${s.toFixed(2)})`).join(', ')}. The three starting words are left out, as in the paper.`));
    const ws = [a, b, c, top[0][0]];
    const extra = nearest(v, ws, 3).map(x => x[0]);
    const words = [...new Set([...ws, ...extra])];
    drawMap(svg, words, { arrows: [[b, a], [c, top[0][0]]], highlight: [a, b, c], focus: top[0][0] });
    mapNote.textContent = `The two arrows show the same step: from ${b} to ${a}, and from ${c} to ${top[0][0]}. In a good space they point the same way and have the same length. Tap any word to see its nearest neighbours.`;
    showNeighbours(top[0][0]);
    hintP.textContent = tried.size < 3
      ? `Words are points in a space. Subtracting ${b} from ${a} leaves "what makes ${a} different from ${b}"; adding that to ${c} carries the difference across. Try ${3 - tried.size} more combination${3 - tried.size > 1 ? 's' : ''}, including one of your own, then play Odd one out.`
      : 'Nice. Notice how relationships like male to female, country to capital, or present to past each act like a fixed direction. Now try the Odd one out game.';
    maybeDone();
  }
  function showNeighbours(w) {
    nbBox.textContent = '';
    const h = el('div', 'wv-small'); h.style.gridColumn = '1 / -1'; h.append(document.createTextNode('Nearest neighbours of '), el('b', '', w), document.createTextNode(' (1.00 would mean pointing exactly the same way):'));
    nbBox.append(h);
    nearest(VEC[w], [w], 5).forEach(([x, s]) => {
      const t = el('div', 'wv-track'); const f = el('div', 'wv-fill'); f.style.width = Math.max(0, s * 100) + '%'; t.append(f);
      nbBox.append(el('span', '', x), t, el('span', 'mono muted', s.toFixed(2)));
    });
  }
  function onMapClick(e) {
    const g = e.target.closest && e.target.closest('[data-w]');
    if (!g) return;
    const w = g.getAttribute('data-w');
    if (!VEC[w]) return;
    showNeighbours(w);
    const nb = nearest(VEC[w], [w], 6).map(x => x[0]);
    drawMap(svg, [w, ...nb], { focus: w });
    mapNote.textContent = `${w} and its six nearest neighbours. Press a preset or change a word to go back to arithmetic.`;
  }

  // ---------- odd one out tab
  function oddView() {
    const v = el('div', 'stack');
    if (gameOver) {
      v.append(el('div', 'wv-ans', `You scored ${scoreOdd} out of ${rounds.length}.`));
      v.append(el('p', 'wv-small', 'The space picks the odd word by finding the one whose vector points away from the others: the lowest average similarity. Real embeddings do the same for search engines that match meaning instead of exact words.'));
      const again = el('button', 'btn primary', 'Play again');
      again.addEventListener('click', () => { rounds = shuffle(ODD).slice(0, 5); round = 0; scoreOdd = 0; answered = false; gameOver = false; render(); });
      v.append(again);
      hintP.textContent = 'Game over. You and the vector space mostly agree, which is the point: meaning has become geometry.';
      return v;
    }
    const set = rounds[round];
    const shown = shuffle(set);
    v.append(el('div', 'wv-small', `Round ${round + 1} of ${rounds.length}. Score ${scoreOdd}. Which word does not belong?`));
    const grid = el('div', 'wv-odd');
    const fb = el('div', 'wv-fb');
    const nb = el('div', 'wv-nb');
    const next = el('button', 'btn primary', round + 1 < rounds.length ? 'Next round' : 'See score'); next.hidden = true;
    const btns = shown.map(w => {
      const b = el('button', 'btn', w);
      b.addEventListener('click', () => {
        if (answered) return;
        answered = true;
        const { pick, sc } = oddOne(set);
        if (w === pick) scoreOdd++;
        btns.forEach(x => { if (x.textContent === pick) x.classList.add('right'); else if (x === b) x.classList.add('wrong'); });
        fb.style.color = w === pick ? 'var(--good)' : 'var(--bad)';
        fb.textContent = w === pick ? `Agreed: the space also picks ${pick}.` : `The space picks ${pick}.`;
        nb.textContent = '';
        const h = el('div', 'wv-small'); h.style.gridColumn = '1 / -1'; h.textContent = 'Average similarity of each word to the other three:'; nb.append(h);
        set.map((x, i) => [x, sc[i]]).sort((a2, b2) => b2[1] - a2[1]).forEach(([x, s]) => {
          const t = el('div', 'wv-track'); const f = el('div', 'wv-fill'); f.style.width = Math.max(2, s * 100) + '%'; if (x === pick) f.style.background = 'var(--bad)'; t.append(f);
          nb.append(el('span', '', x), t, el('span', 'mono muted', s.toFixed(2)));
        });
        next.hidden = false;
      });
      grid.append(b); return b;
    });
    next.addEventListener('click', () => {
      round++; answered = false;
      if (round >= rounds.length) { gameOver = true; maybeDone(); }
      render();
    });
    v.append(grid, fb, nb, next);
    hintP.textContent = 'Four words, one misfit. Tap the one you think does not belong, then see which one the vector space picks by measuring how similar each word is to the rest.';
    return v;
  }

  function render() {
    t1.classList.toggle('on', tab === 0); t2.classList.toggle('on', tab === 1);
    body.textContent = '';
    if (tab === 0) { body.append(arithView()); compute(); } else body.append(oddView());
  }
  const on1 = () => { tab = 0; render(); }, on2 = () => { tab = 1; render(); };
  t1.addEventListener('click', on1); t2.addEventListener('click', on2);
  render();

  return () => {
    alive = false;
    t1.removeEventListener('click', on1); t2.removeEventListener('click', on2);
    box.remove();
  };
}
