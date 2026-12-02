// MapReduce word count across toy "machines".
export const meta = { id: 'mapreduce', title: 'MapReduce: word count on three machines' };

const DOCS = [
  { id: 'M1', text: 'the cat sat on the mat', worker: 0 },
  { id: 'M2', text: 'the dog sat', worker: 1 },
  { id: 'M3', text: 'a cat saw a dog', worker: 2 },
  { id: 'M4', text: 'the dog ran', worker: 0 },
];
const WORKERS = ['Worker 1', 'Worker 2', 'Worker 3'];
// Two reduce tasks, split by first letter: a-m and n-z.
const part = w => (w[0] <= 'm' ? 0 : 1);
const REDUCERS = [
  { name: 'Reduce task R1 (words a-m)', on: 'Worker 1', color: 'var(--accent)' },
  { name: 'Reduce task R2 (words n-z)', on: 'Worker 3', color: 'var(--warn)' },
];

const TEXT = {
  split: '**Split.** The master cuts the input into 4 pieces (map tasks M1-M4) and hands them to idle workers. At Google this was terabytes of web pages spread over thousands of machines.',
  map: '**Map.** Each worker runs your tiny map function on its piece: for every word, emit the pair (word, 1). The coloured edge shows which reduce task each pair belongs to. Tap any word to light up all its copies.',
  crash: '**A machine dies.** Worker 2 stops answering the master\'s pings. Its finished map output sat on its own local disk, so that is lost too. The master just re-runs task M2 on Worker 3. Your code never noticed.',
  shuffle: '**Shuffle.** Every pair travels over the network to the reduce task responsible for its word, and pairs with the same word are grouped together (the library sorts them by key).',
  reduce: '**Reduce.** Each reduce task runs your reduce function once per word: add up the list of 1s.',
  result: '**Done.** You wrote two tiny functions. The library did the splitting, the moving, the grouping, and survived a crash. That division of labour is the whole idea of the paper.',
};

function fmt(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

export function mount(el, ctx) {
  const root = document.createElement('div');
  root.className = 'stack';
  const uid = 'mr' + Math.random().toString(36).slice(2, 8);
  root.innerHTML = `
    <style>
      .${uid}-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.5rem}
      .${uid}-box{background:var(--surface-2);border:1px solid var(--border);border-radius:var(--radius);padding:.6rem;min-height:5rem}
      .${uid}-box.dead{border-color:var(--bad);opacity:.75}
      .${uid}-box h4{margin:0 0 .35rem;font-size:.85rem;font-weight:600}
      .${uid}-pair{display:inline-block;font-family:var(--mono);font-size:.78rem;margin:.12rem;padding:.1rem .4rem;border-radius:6px;background:var(--surface);border:1px solid var(--border);border-left-width:4px;cursor:pointer;animation:${uid}-in .35s ease both}
      .${uid}-pair.hl{background:var(--accent-soft);color:var(--accent);font-weight:600}
      .${uid}-pair.dim{opacity:.35}
      .${uid}-pair.lost{text-decoration:line-through;opacity:.45;cursor:default}
      .${uid}-task{font-size:.8rem;margin:.2rem 0}
      .${uid}-steps{display:flex;gap:.25rem;flex-wrap:wrap}
      .${uid}-steps span{font-size:.72rem;padding:.1rem .5rem;border-radius:999px;background:var(--surface-2);color:var(--muted)}
      .${uid}-steps span.on{background:var(--accent);color:#fff}
      .${uid}-res td{padding:.15rem .6rem;font-family:var(--mono);font-size:.9rem;border-bottom:1px solid var(--border)}
      .${uid}-noanim .${uid}-pair{animation:none}
      @keyframes ${uid}-in{from{opacity:0;transform:translateY(-6px)}}
    </style>
    <label style="display:flex;align-items:center;font-size:.9rem;gap:.5rem;cursor:pointer"><input type="checkbox" data-k="crash" style="width:1.2rem;height:1.2rem;flex:none;margin:0"> Crash Worker 2 mid-job (restarts the walk-through)</label>
    <div class="${uid}-steps" data-k="steps"></div>
    <p data-k="text" style="margin:0"></p>
    <div data-k="stage"></div>
    <div class="row">
      <button class="btn" data-k="back">Back</button>
      <button class="btn primary" data-k="next">Next</button>
      <button class="btn ghost" data-k="restart">Restart</button>
    </div>
    <p class="muted" style="font-size:.8rem;margin:0">map(doc): for each word w, emit (w, 1) &nbsp;|&nbsp; reduce(w, ones): emit (w, sum of ones)</p>`;
  el.appendChild(root);
  const $ = k => root.querySelector(`[data-k="${k}"]`);

  let crash = false, step = 0, selected = null, finished = false;
  const steps = () => crash ? ['split', 'map', 'crash', 'shuffle', 'reduce', 'result'] : ['split', 'map', 'shuffle', 'reduce', 'result'];

  const pairsOf = d => d.text.split(' ');

  function pairHTML(w, i, lost) {
    const cls = [`${uid}-pair`];
    if (lost) cls.push('lost');
    else if (selected) cls.push(w === selected ? 'hl' : 'dim');
    return `<span class="${cls.join(' ')}" data-w="${lost ? '' : w}" style="border-left-color:${REDUCERS[part(w)].color};animation-delay:${i * 40}ms">(${w}, 1)</span>`;
  }

  function workersView(phase) {
    return `<div class="${uid}-grid">` + WORKERS.map((name, wi) => {
      const dead = phase === 'crash' && wi === 1;
      let body = '';
      let k = 0;
      for (const d of DOCS) {
        let owner = d.worker;
        const moved = phase === 'crash' && d.id === 'M2';
        if (moved) owner = 2;
        if (owner === wi || (dead && d.worker === 1)) {
          const lost = dead && d.worker === 1;
          body += `<div class="${uid}-task"><span class="chip">${d.id}</span> <span class="mono">"${d.text}"</span>${moved && !lost ? ' <span class="muted">(re-run here)</span>' : ''}</div>`;
          if (phase !== 'split') body += '<div>' + pairsOf(d).map(w => pairHTML(w, k++, lost)).join('') + '</div>';
        }
      }
      return `<div class="${uid}-box${dead ? ' dead' : ''}"><h4>${name}${dead ? ' <span style="color:var(--bad)">- not responding</span>' : ''}</h4>${body || '<span class="muted" style="font-size:.8rem">idle</span>'}</div>`;
    }).join('') + '</div>';
  }

  function groups() {
    const g = [new Map(), new Map()];
    for (const d of DOCS) for (const w of pairsOf(d)) {
      const m = g[part(w)];
      m.set(w, (m.get(w) || 0) + 1);
    }
    return g.map(m => [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])));
  }

  function reducersView(phase) {
    const g = groups();
    let k = 0;
    return `<div class="${uid}-grid">` + REDUCERS.map((r, ri) => {
      const rows = g[ri].map(([w, n]) => {
        const hl = selected ? (w === selected ? 'hl' : 'dim') : '';
        const ones = Array(n).fill('1').join(', ');
        const val = phase === 'shuffle' ? `[${ones}]` : `${n}`;
        return `<div class="${uid}-pair ${hl}" data-w="${w}" style="border-left-color:${r.color};animation-delay:${(k++) * 60}ms;display:block">${w} &rarr; ${val}</div>`;
      }).join('');
      return `<div class="${uid}-box"><h4>${r.name}<br><span class="muted" style="font-weight:400">running on ${r.on}</span></h4>${rows}</div>`;
    }).join('') + '</div>';
  }

  function resultView() {
    const all = groups().flat().sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    return `<div class="card" style="padding:.75rem"><strong style="font-size:.9rem">Final word counts</strong>
      <table class="${uid}-res" style="border-collapse:collapse;margin-top:.4rem"><tbody>${all.map(([w, n]) => `<tr><td>${w}</td><td>${n}</td></tr>`).join('')}</tbody></table>
      ${crash ? '<p class="muted" style="font-size:.85rem;margin:.5rem 0 0">Same answer as with no crash: re-running a map task is safe because map has no side effects.</p>' : ''}</div>`;
  }

  function render(anim = true) {
    root.classList.toggle(uid + '-noanim', !anim);
    const s = steps();
    const phase = s[step];
    $('steps').innerHTML = s.map((n, i) => `<span class="${i === step ? 'on' : ''}">${i + 1}. ${n}</span>`).join('');
    $('text').innerHTML = fmt(TEXT[phase]);
    let html;
    if (phase === 'split' || phase === 'map' || phase === 'crash') html = workersView(phase);
    else if (phase === 'result') html = reducersView('reduce') + '<div style="height:.5rem"></div>' + resultView();
    else html = reducersView(phase);
    $('stage').innerHTML = html;
    $('back').disabled = step === 0;
    $('next').disabled = step === s.length - 1;
    if (phase === 'result' && !finished) { finished = true; try { ctx && ctx.done && ctx.done(); } catch (e) { /* ignore */ } }
  }

  const onClick = e => {
    const t = e.target.closest('[data-k],[data-w]');
    if (!t || !root.contains(t)) return;
    const k = t.dataset.k;
    if (k === 'next') { step = Math.min(step + 1, steps().length - 1); selected = null; render(); }
    else if (k === 'back') { step = Math.max(step - 1, 0); selected = null; render(); }
    else if (k === 'restart') { step = 0; selected = null; render(); }
    else if (t.dataset.w !== undefined && t.dataset.w) { selected = selected === t.dataset.w ? null : t.dataset.w; render(false); }
  };
  const onChange = e => {
    if (e.target.dataset.k === 'crash') { crash = e.target.checked; step = 0; selected = null; render(); }
  };
  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
  render();

  return () => {
    root.removeEventListener('click', onClick);
    root.removeEventListener('change', onChange);
    root.remove();
  };
}
