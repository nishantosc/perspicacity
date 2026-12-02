// Attention: tap a word to see where it "looks"; then play with Q.K -> softmax -> weighted mix.
export const meta = { id: 'attention', title: 'Attention: who is "it"?' };

// Hand-made, illustrative attention patterns (NOT from a real model).
// links[query word index] = { key word index: extra affinity }.
const SENTENCES = [
  {
    label: '...too tired',
    words: ['The', 'animal', "didn't", 'cross', 'the', 'street', 'because', 'it', 'was', 'too', 'tired'],
    links: { 0: { 1: 5 }, 1: { 0: 3, 3: 3, 10: 3 }, 2: { 3: 6, 1: 2 }, 3: { 1: 5, 5: 6, 2: 3 }, 4: { 5: 5 }, 5: { 4: 3, 3: 5 },
      6: { 10: 3, 3: 3, 2: 2 }, 7: { 1: 14, 10: 3 }, 8: { 7: 5, 10: 4 }, 9: { 10: 7 }, 10: { 1: 8, 7: 6 } },
    focus: 7,
    note: '"Tired" describes animals, not streets, so "it" puts most of its attention on **animal**.',
  },
  {
    label: '...too wide',
    words: ['The', 'animal', "didn't", 'cross', 'the', 'street', 'because', 'it', 'was', 'too', 'wide'],
    links: { 0: { 1: 5 }, 1: { 0: 3, 3: 3 }, 2: { 3: 6, 1: 2 }, 3: { 1: 5, 5: 6, 2: 3 }, 4: { 5: 5 }, 5: { 4: 3, 3: 5, 10: 3 },
      6: { 10: 3, 3: 3, 2: 2 }, 7: { 5: 14, 10: 3 }, 8: { 7: 5, 10: 4 }, 9: { 10: 7 }, 10: { 5: 8, 7: 6 } },
    focus: 7,
    note: 'Change one word at the end and "it" now leans on **street**: streets are wide, animals usually are not. The meaning of "it" depends on context.',
  },
  {
    label: 'trophy / suitcase',
    words: ['The', 'trophy', "didn't", 'fit', 'in', 'the', 'suitcase', 'because', 'it', 'was', 'too', 'big'],
    links: { 0: { 1: 5 }, 1: { 0: 3, 3: 4, 11: 3 }, 2: { 3: 6 }, 3: { 1: 5, 6: 5, 4: 3 }, 4: { 6: 5, 3: 3 }, 5: { 6: 5 },
      6: { 5: 3, 4: 4, 3: 3 }, 7: { 11: 3, 3: 3 }, 8: { 1: 14, 11: 3 }, 9: { 8: 5, 11: 4 }, 10: { 11: 7 }, 11: { 1: 8, 8: 6 } },
    focus: 8,
    note: 'Something "too big" to fit is the thing going in, so "it" attends to **trophy**. (Swap "big" for "small" and a good model would switch to suitcase.)',
  },
];

function weights(s) {
  const n = s.words.length;
  return s.words.map((_, i) => {
    const row = s.words.map((__, j) => 1 + (i === j ? 1 : 0) + (Math.abs(i - j) === 1 ? 0.5 : 0) + ((s.links[i] || {})[j] || 0));
    const sum = row.reduce((a, b) => a + b, 0);
    return row.map(v => v / sum);
  }).slice(0, n);
}

const KEYS = [
  { word: 'animal', v: [0.8, 0.3], color: 'var(--accent)' },
  { word: 'street', v: [-0.4, 0.75], color: 'var(--good)' },
  { word: 'tired', v: [0.5, -0.72], color: 'var(--warn)' },
];

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const fmt = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

export function mount(el, ctx) {
  const root = document.createElement('div');
  root.className = 'stack';
  const uid = 'att' + Math.random().toString(36).slice(2, 8);
  let sIdx = 0, q = 7, finished = false, dragged = false;
  const itSeen = new Set();
  let q2 = [0.3, 0.6], scale = 3, dragging = false;

  root.innerHTML = `
    <style>
      .${uid}-w{position:relative;font:inherit;font-size:1rem;padding:.35rem .55rem;border-radius:8px;border:1px solid var(--border);background:var(--surface);color:var(--text);cursor:pointer;min-height:40px;overflow:hidden;touch-action:manipulation}
      .${uid}-w .bg{position:absolute;inset:0;background:var(--accent);pointer-events:none;transition:opacity .25s}
      .${uid}-w .t{position:relative}
      .${uid}-w.sel{outline:2px solid var(--text);outline-offset:1px}
      .${uid}-bar{height:.6rem;border-radius:4px;background:var(--accent);transition:width .25s}
      .${uid}-row{display:grid;grid-template-columns:5.5rem 1fr 3rem;gap:.5rem;align-items:center;font-size:.85rem}
    </style>
    <div class="row" data-k="sents"></div>
    <p class="muted" style="font-size:.85rem;margin:0">Tap any word. The shading on the other words shows how much attention it pays to each of them.</p>
    <div class="row" data-k="words" style="gap:.35rem"></div>
    <div class="card" style="padding:.75rem" data-k="bars"></div>
    <p data-k="note" style="margin:0"></p>
    <p class="muted" style="font-size:.8rem;margin:0">These weights are <strong>hand-made for illustration</strong>, not read out of a real model. A real transformer has many attention "heads" in every layer, each learning its own pattern from data.</p>
    <hr style="border:none;border-top:1px solid var(--border);width:100%;margin:.5rem 0">
    <h3 style="margin:0">Under the hood: query, key, softmax, mix</h3>
    <p style="margin:0;font-size:.95rem">Each word gets a <strong>query</strong> ("what am I looking for?") and a <strong>key</strong> ("what do I offer?"). Drag the <strong>query</strong> arrow for "it" (the one with the round handle). Its score with each key is their dot product (big when they point the same way). Softmax turns scores into weights that add to 100%. The output (dashed red line) is the weighted mix: it swings toward whichever key wins.</p>
    <div class="row" style="align-items:flex-start;gap:1rem">
      <svg data-k="svg" viewBox="-1.25 -1.25 2.5 2.5" style="width:100%;max-width:300px;aspect-ratio:1;touch-action:none;background:var(--surface-2);border-radius:var(--radius);cursor:crosshair" role="img" aria-label="Drag to move the query vector"></svg>
      <div class="stack" style="flex:1 1 200px;gap:.4rem">
        <div data-k="tbl" class="stack" style="gap:.35rem"></div>
        <label style="font-size:.85rem">Sharpness (scale of scores): <strong data-k="sclab"></strong>
          <input type="range" class="slider" min="0.5" max="10" step="0.5" value="3" data-k="scale"></label>
        <p class="muted" style="font-size:.8rem;margin:0">To keep it simple, each word's value (what it passes on) is drawn the same as its key. Real models use separate learned value vectors, with hundreds of dimensions, not 2.</p>
      </div>
    </div>`;
  el.appendChild(root);
  const $ = k => root.querySelector(`[data-k="${k}"]`);

  function renderTop() {
    const s = SENTENCES[sIdx];
    const W = weights(s);
    $('sents').innerHTML = SENTENCES.map((x, i) => `<button class="btn${i === sIdx ? ' primary' : ''}" data-s="${i}">${esc(x.label)}</button>`).join('');
    const row = W[q];
    const max = Math.max(...row);
    $('words').innerHTML = s.words.map((w, j) => `<button class="${uid}-w${j === q ? ' sel' : ''}" data-w="${j}"><span class="bg" style="opacity:${j === q ? 0 : (0.08 + 0.8 * row[j] / max).toFixed(2)}"></span><span class="t">${esc(w)}</span></button>`).join('');
    const ranked = row.map((v, j) => [j, v]).sort((a, b) => b[1] - a[1]).slice(0, 4);
    $('bars').innerHTML = `<div style="font-size:.85rem;margin-bottom:.35rem">Where <strong>"${esc(s.words[q])}"</strong> looks (top 4):</div>` +
      ranked.map(([j, v]) => `<div class="${uid}-row"><span class="mono">${esc(s.words[j])}</span><div class="${uid}-bar" style="width:${(v / max * 100).toFixed(0)}%"></div><span class="mono">${(v * 100).toFixed(0)}%</span></div>`).join('');
    $('note').innerHTML = q === s.focus ? fmt(s.note) : `<span class="muted">Tip: tap <strong>"it"</strong> to see the interesting part.</span>`;
  }

  function softmax(xs) {
    const m = Math.max(...xs);
    const e = xs.map(x => Math.exp(x - m));
    const s = e.reduce((a, b) => a + b, 0);
    return e.map(x => x / s);
  }

  function renderBottom() {
    const scores = KEYS.map(k => (k.v[0] * q2[0] + k.v[1] * q2[1]));
    const w = softmax(scores.map(x => x * scale));
    const out = [0, 1].map(d => KEYS.reduce((a, k, i) => a + w[i] * k.v[d], 0));
    const Y = y => -y;
    const arrow = (v, style, label, dash) => `<line x1="0" y1="0" x2="${v[0]}" y2="${Y(v[1])}" style="${style};stroke-width:.035;stroke-linecap:round" ${dash ? 'stroke-dasharray=".08 .06"' : ''}/>` +
      (label ? `<text x="${Math.max(-0.82, Math.min(0.82, v[0] * 1.1))}" y="${Y(v[1]) * 1.15 + 0.04}" style="fill:var(--text);font-size:.12px;font-family:var(--font)" text-anchor="middle">${label}</text>` : '');
    let g = `<line x1="-1.2" y1="0" x2="1.2" y2="0" style="stroke:var(--border);stroke-width:.01"/><line x1="0" y1="-1.2" x2="0" y2="1.2" style="stroke:var(--border);stroke-width:.01"/>`;
    KEYS.forEach((k, i) => {
      g += arrow(k.v, `stroke:${k.color};opacity:${(0.35 + 0.65 * w[i]).toFixed(2)}`, `${k.word} ${(w[i] * 100).toFixed(0)}%`);
      g += `<circle cx="${k.v[0]}" cy="${Y(k.v[1])}" r=".04" style="fill:${k.color}"/>`;
    });
    g += arrow(out, 'stroke:var(--bad)', '', true) + `<circle cx="${out[0]}" cy="${Y(out[1])}" r=".045" style="fill:var(--bad)"/>`;
        g += arrow(q2, 'stroke:var(--text)', '') + `<circle cx="${q2[0]}" cy="${Y(q2[1])}" r=".075" style="fill:var(--surface);stroke:var(--text);stroke-width:.03"/>`;
    g += `<text x="${q2[0]}" y="${Y(q2[1]) + 0.2}" style="fill:var(--text);font-size:.12px;font-weight:600;font-family:var(--font)" text-anchor="middle">query "it"</text>`;
    $('svg').innerHTML = g;
    $('tbl').innerHTML = `<div class="${uid}-row muted" style="font-size:.75rem"><span>key</span><span>q&middot;k score &rarr; softmax weight</span><span></span></div>` +
      KEYS.map((k, i) => `<div class="${uid}-row"><span class="mono">${k.word} <span class="muted">${scores[i].toFixed(2)}</span></span><div class="${uid}-bar" style="width:${(w[i] * 100).toFixed(0)}%;background:${k.color}"></div><span class="mono">${(w[i] * 100).toFixed(0)}%</span></div>`).join('');
    $('sclab').textContent = scale;
  }

  function maybeDone() {
    if (finished) return;
    if (itSeen.size >= 2 || (dragged && itSeen.size >= 1)) {
      finished = true;
      try { ctx && ctx.done && ctx.done(); } catch (e) { /* ignore */ }
    }
  }

  const onClick = e => {
    const sb = e.target.closest('[data-s]');
    if (sb) { sIdx = +sb.dataset.s; q = SENTENCES[sIdx].focus; itSeen.add(sIdx); renderTop(); maybeDone(); return; }
    const wb = e.target.closest('[data-w]');
    if (wb) { q = +wb.dataset.w; if (q === SENTENCES[sIdx].focus) itSeen.add(sIdx); renderTop(); maybeDone(); }
  };
  const onInput = e => { if (e.target.dataset.k === 'scale') { scale = +e.target.value; renderBottom(); } };

  const svg = $('svg');
  function setFromEvent(e) {
    const r = svg.getBoundingClientRect();
    if (!r.width) return;
    let x = ((e.clientX - r.left) / r.width) * 2.5 - 1.25;
    let y = -(((e.clientY - r.top) / r.height) * 2.5 - 1.25);
    const len = Math.hypot(x, y);
    if (len > 1.1) { x *= 1.1 / len; y *= 1.1 / len; }
    q2 = [x, y];
    renderBottom();
  }
  const onDown = e => { dragging = true; try { svg.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } setFromEvent(e); e.preventDefault(); };
  const onMove = e => { if (dragging) setFromEvent(e); };
  const onUp = () => { if (dragging) { dragging = false; dragged = true; maybeDone(); } };
  svg.addEventListener('pointerdown', onDown);
  svg.addEventListener('pointermove', onMove);
  svg.addEventListener('pointerup', onUp);
  svg.addEventListener('pointercancel', onUp);
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);

  itSeen.add(0);
  renderTop();
  renderBottom();

  return () => {
    svg.removeEventListener('pointerdown', onDown);
    svg.removeEventListener('pointermove', onMove);
    svg.removeEventListener('pointerup', onUp);
    svg.removeEventListener('pointercancel', onUp);
    root.removeEventListener('click', onClick);
    root.removeEventListener('input', onInput);
    root.remove();
  };
}
