// DNA to protein: edit a gene, watch transcription (DNA to mRNA) and translation (mRNA to amino acids)
// through the codon table. Explore point mutations, frameshifts and stop codons, then fix broken genes.
export const meta = { id: 'dna-to-protein', title: 'From DNA to protein' };

// Standard genetic code, codons ordered T, C, A, G at each position.
const B = 'TCAG';
const AAS = 'FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG';
export const CODE = {};
for (let i = 0; i < 64; i++) CODE[B[i >> 4] + B[(i >> 2) & 3] + B[i & 3]] = AAS[i];

const NAMES = {
  A: ['Ala', 'alanine'], R: ['Arg', 'arginine'], N: ['Asn', 'asparagine'], D: ['Asp', 'aspartate'],
  C: ['Cys', 'cysteine'], Q: ['Gln', 'glutamine'], E: ['Glu', 'glutamate'], G: ['Gly', 'glycine'],
  H: ['His', 'histidine'], I: ['Ile', 'isoleucine'], L: ['Leu', 'leucine'], K: ['Lys', 'lysine'],
  M: ['Met', 'methionine (start)'], F: ['Phe', 'phenylalanine'], P: ['Pro', 'proline'], S: ['Ser', 'serine'],
  T: ['Thr', 'threonine'], W: ['Trp', 'tryptophan'], Y: ['Tyr', 'tyrosine'], V: ['Val', 'valine'], '*': ['Stop', 'stop']
};

// Translate a coding-strand DNA string. Reading starts at the first ATG and stops at the first stop codon.
export function translate(dna) {
  const start = dna.indexOf('ATG');
  const res = { start, codons: [], protein: '', stopped: false, end: start };
  if (start < 0) return res;
  let i = start;
  for (; i + 3 <= dna.length; i += 3) {
    const c = dna.slice(i, i + 3), aa = CODE[c];
    res.codons.push({ c, aa, at: i });
    if (aa === '*') { res.stopped = true; i += 3; break; }
    res.protein += aa;
  }
  res.end = i;
  return res;
}

// Describe how a mutant compares with the original, in words.
export function compare(refDna, curDna) {
  const r = translate(refDna), c = translate(curDna);
  if (refDna === curDna) return { kind: 'same', text: 'This is the original gene. Make a change and compare.' };
  if (c.start < 0) return { kind: 'bad', text: 'The start codon ATG is gone, so the ribosome never begins: no protein at all.' };
  if (r.protein === c.protein && r.stopped === c.stopped) {
    return { kind: 'good', text: 'Silent mutation. The DNA changed but the protein is identical, because several codons code for the same amino acid.' };
  }
  const diffLen = curDna.length - refDna.length;
  let k = 0;
  while (k < r.protein.length && k < c.protein.length && r.protein[k] === c.protein[k]) k++;
  if (diffLen % 3 !== 0) {
    return { kind: 'bad', text: `Frameshift. ${Math.abs(diffLen) === 1 ? 'One letter was' : Math.abs(diffLen) + ' letters were'} ${diffLen > 0 ? 'added' : 'removed'}, so from amino acid ${k + 1} on, every codon is read in the wrong groups of three. The rest of the protein is garbage${c.stopped ? ' until a stop codon appears by chance' : ''}.` };
  }
  if (c.stopped && c.protein.length < r.protein.length && r.protein.startsWith(c.protein)) {
    return { kind: 'bad', text: `Nonsense mutation. A stop codon now appears at position ${c.protein.length + 1}, so the protein is cut short at ${c.protein.length} of ${r.protein.length} amino acids. Short proteins usually do not work.` };
  }
  const changes = [];
  for (let i = 0; i < Math.min(r.protein.length, c.protein.length); i++) {
    if (r.protein[i] !== c.protein[i]) changes.push(`position ${i + 1}: ${NAMES[r.protein[i]][0]} to ${NAMES[c.protein[i]][0]}`);
  }
  if (changes.length && r.protein.length === c.protein.length && diffLen === 0) {
    return { kind: 'warn', text: `Missense mutation, ${changes.slice(0, 3).join('; ')}${changes.length > 3 ? '; and more' : ''}. One wrong amino acid can be harmless or, as in sickle cell disease, can change how a protein behaves.` };
  }
  if (!c.stopped && r.stopped) return { kind: 'bad', text: 'The stop codon is gone, so the ribosome reads on past the end of the gene, adding extra amino acids.' };
  return { kind: 'warn', text: `The protein changed: ${c.protein.length} amino acids now, ${r.protein.length} before.` };
}

const EXAMPLE = 'GCATGGAATCTTCAGCTGGAGAATAACT'; // spells M-E-S-S-A-G-E then stop
const LEVELS = [
  { target: 'MEDICINE', dna: 'CCATGGAAGTTATTTGTATTAATGAATAA', min: 1, kind: 'a missense mutation',
    hint: 'One letter in codon 3 is wrong. The protein needs D (aspartate), coded by GAT or GAC. Use Change.' },
  { target: 'MAGIC', dna: 'ATGGCTGGAATTTGATAA', min: 1, kind: 'a nonsense mutation',
    hint: 'Codon 5 has become TGA, a stop codon. Cysteine (C) is TGT or TGC. Use Change on its last letter.' },
  { target: 'MYSTERY', dna: 'ATGTATTCACTGAACGTTACTAA', min: 1, kind: 'a frameshift',
    hint: 'A letter went missing in codon 3 (it should read TCA), so everything after it is read out of frame. Use Insert just after TC.' }
];

const CSS = `
.dp .dp-tabs{display:flex;gap:6px}
.dp .dp-tabs .btn{flex:1}
.dp .dp-tabs .btn[aria-pressed=true]{background:var(--accent);border-color:var(--accent);color:#fff}
.dp .dp-tools{display:flex;gap:6px;flex-wrap:wrap}
.dp .dp-tools .btn{min-height:40px;padding:.35rem .8rem;font-size:.88rem}
.dp .dp-tools .btn[aria-pressed=true]{background:var(--accent-soft);border-color:var(--accent);color:var(--accent);font-weight:600}
.dp .dp-strip{display:flex;flex-wrap:wrap;gap:8px 6px;align-items:flex-start}
.dp .dp-col{display:flex;flex-direction:column;align-items:stretch;gap:3px;padding:4px;border-radius:10px;background:var(--surface-2);border:1px solid transparent}
.dp .dp-col.lead,.dp .dp-col.after{opacity:.55;background:transparent;border:1px dashed var(--border)}
.dp .dp-col.stop{border-color:var(--bad)}
.dp .dp-col.start{border-color:var(--good)}
.dp .dp-bases{display:flex;flex-wrap:wrap;gap:2px;max-width:84px}
.dp .dp-b{font-family:var(--mono);font-size:1rem;font-weight:600;width:26px;height:34px;display:flex;align-items:center;justify-content:center;border-radius:6px;border:1px solid var(--border);background:var(--surface);color:var(--text);padding:0;cursor:pointer;touch-action:manipulation}
.dp .dp-b.mut{border-color:var(--warn);box-shadow:0 0 0 2px var(--warn)}
.dp .dp-b.plus{color:var(--accent);border-style:dashed}
.dp .dp-rna{word-break:break-all;font-family:var(--mono);font-size:.85rem;letter-spacing:.38em;text-align:center;color:var(--accent);padding-left:.38em}
.dp .dp-aa{font-size:.78rem;text-align:center;font-weight:600;line-height:1.2;min-height:1.2em}
.dp .dp-aa.s{color:var(--bad)}
.dp .dp-aa small{display:block;font-weight:400;color:var(--muted);font-size:.68rem}
.dp .dp-legend{font-size:.75rem;display:flex;gap:.8rem;flex-wrap:wrap}
.dp .dp-legend span::before{content:"";display:inline-block;width:.7rem;height:.7rem;border-radius:3px;margin-right:.3rem;vertical-align:-1px;border:2px solid var(--border)}
.dp .dp-legend .l1::before{border-color:var(--good)}
.dp .dp-legend .l2::before{border-color:var(--bad)}
.dp .dp-legend .l3::before{border-color:var(--warn)}
.dp .dp-prot{display:flex;flex-wrap:wrap;gap:4px}
.dp .dp-p{font-family:var(--mono);font-weight:700;min-width:1.7rem;text-align:center;padding:.15rem .3rem;border-radius:6px;background:var(--surface-2);border:1px solid var(--border)}
.dp .dp-p.ok{background:var(--good);border-color:var(--good);color:#fff}
.dp .dp-p.no{background:var(--bad);border-color:var(--bad);color:#fff}
.dp .dp-p.miss{opacity:.5;border-style:dashed}
.dp .dp-msg{border-radius:var(--radius);padding:.7rem .85rem;background:var(--surface-2);border-left:3px solid var(--accent);font-size:.92rem}
.dp .dp-msg.good{border-left-color:var(--good)}
.dp .dp-msg.bad{border-left-color:var(--bad)}
.dp .dp-msg.warn{border-left-color:var(--warn)}
.dp .dp-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.dp .dp-row .btn{min-height:40px;padding:.35rem .75rem;font-size:.86rem}
.dp .dp-input{width:100%;box-sizing:border-box;font-family:var(--mono);letter-spacing:.08em;text-transform:uppercase}
.dp .dp-small{font-size:.82rem}
.dp .dp-label{font-size:.8rem;font-weight:600;color:var(--muted);margin-bottom:.15rem}
.dp details{font-size:.82rem}
.dp .dp-table{display:grid;grid-template-columns:repeat(4,1fr);gap:2px;margin-top:.4rem;font-family:var(--mono);font-size:.68rem}
.dp .dp-table div{background:var(--surface-2);border-radius:4px;padding:2px 3px;white-space:nowrap;overflow:hidden}
.dp .dp-table .st{color:var(--bad);font-weight:700}
.dp .dp-table .mt{color:var(--good);font-weight:700}
.dp .dp-win{font-weight:700;color:var(--good)}
`;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
const clean = s => s.toUpperCase().replace(/U/g, 'T').replace(/[^ACGT]/g, '').slice(0, 90);
const toRna = s => s.replace(/T/g, 'U');

export function mount(root, ctx = {}) {
  const box = el('div', 'dp stack');
  const style = el('style'); style.textContent = CSS;
  box.append(style);
  root.append(box);

  let alive = true, finished = false;
  const done = () => { if (!finished) { finished = true; try { ctx.done && ctx.done(); } catch (e) { /* ignore */ } } };

  const state = {
    mode: 'explore', tool: 'change',
    ref: EXAMPLE, cur: EXAMPLE, note: 'Tap any DNA letter to change it. Watch the mRNA and the amino acids update.',
    tried: new Set(),
    level: 0, edits: 0, won: false, hint: false, allDone: false
  };

  // Header: mode tabs
  const tabs = el('div', 'dp-tabs');
  const tExplore = el('button', 'btn', 'Explore'); tExplore.dataset.act = 'mode-explore';
  const tFix = el('button', 'btn', 'Fix the broken gene'); tFix.dataset.act = 'mode-fix';
  tabs.append(tExplore, tFix);
  const body = el('div', 'stack');
  box.append(tabs, body);

  function toolBar() {
    const wrap = el('div', 'stack');
    const lab = el('div', 'dp-label', 'What a tap on a DNA letter does');
    const t = el('div', 'dp-tools');
    [['change', 'Change letter'], ['insert', 'Insert before'], ['delete', 'Delete letter']].forEach(([k, label]) => {
      const b = el('button', 'btn', label); b.dataset.act = 'tool'; b.dataset.tool = k;
      b.setAttribute('aria-pressed', String(state.tool === k));
      t.append(b);
    });
    wrap.append(lab, t);
    return wrap;
  }

  function strip(dna, ref) {
    const tr = translate(dna);
    const s = el('div', 'dp-strip');
    const sameLen = ref && ref.length === dna.length;
    let firstDiff = -1;
    if (ref && !sameLen) { firstDiff = 0; while (firstDiff < dna.length && dna[firstDiff] === ref[firstDiff]) firstDiff++; }
    const baseBtn = i => {
      const b = el('button', 'dp-b', dna[i]);
      b.dataset.act = 'base'; b.dataset.i = String(i);
      b.setAttribute('aria-label', `Base ${i + 1}, ${dna[i]}`);
      if (ref && ((sameLen && dna[i] !== ref[i]) || (!sameLen && i === firstDiff))) b.classList.add('mut');
      return b;
    };
    const column = (from, to, cls, aa) => {
      const col = el('div', 'dp-col' + (cls ? ' ' + cls : ''));
      const bases = el('div', 'dp-bases');
      for (let i = from; i < to; i++) bases.append(baseBtn(i));
      col.append(bases, el('div', 'dp-rna', toRna(dna.slice(from, to))));
      const a = el('div', 'dp-aa' + (aa === '*' ? ' s' : ''));
      if (aa) { a.textContent = NAMES[aa][0]; const sm = el('small', null, aa === '*' ? 'end' : aa); a.append(sm); }
      else { a.textContent = cls === 'lead' ? 'not read' : cls === 'after' ? 'not read' : ''; a.classList.add('dp-small'); }
      col.append(a);
      return col;
    };
    const readFrom = tr.start < 0 ? dna.length : tr.start;
    if (tr.start < 0) {
      for (let i = 0; i < dna.length; i += 3) s.append(column(i, Math.min(i + 3, dna.length), 'lead'));
    } else {
      for (let i = 0; i < readFrom; i += 3) s.append(column(i, Math.min(i + 3, readFrom), 'lead'));
      tr.codons.forEach((cd, k) => s.append(column(cd.at, cd.at + 3, k === 0 ? 'start' : cd.aa === '*' ? 'stop' : '', cd.aa)));
      for (let i = tr.end; i < dna.length; i += 3) s.append(column(i, Math.min(i + 3, dna.length), 'after'));
    }
    if (state.tool === 'insert') {
      const col = el('div', 'dp-col after');
      const p = el('button', 'dp-b plus', '+'); p.dataset.act = 'base'; p.dataset.i = String(dna.length);
      p.setAttribute('aria-label', 'Add a letter at the end');
      col.append(p); s.append(col);
    }
    return s;
  }

  function legend() {
    const l = el('div', 'dp-legend muted');
    l.append(el('span', 'l1', 'start codon'), el('span', 'l2', 'stop codon'), el('span', 'l3', 'changed letter'));
    return l;
  }

  function codonTable() {
    const d = el('details');
    d.append(el('summary', null, 'Show the codon table (all 64 codons)'));
    const g = el('div', 'dp-table');
    for (let a = 0; a < 4; a++) for (let c = 0; c < 4; c++) for (let b = 0; b < 4; b++) {
      const cod = B[a] + B[b] + B[c], aa = CODE[cod];
      const cell = el('div', aa === '*' ? 'st' : cod === 'ATG' ? 'mt' : '', `${toRna(cod)} ${NAMES[aa][0]}`);
      g.append(cell);
    }
    d.append(g);
    return d;
  }

  function protChips(prot, target) {
    const row = el('div', 'dp-prot');
    const n = Math.max(prot.length, target ? target.length : 0);
    for (let i = 0; i < n; i++) {
      const ch = prot[i];
      const p = el('span', 'dp-p', ch || '?');
      if (target) p.classList.add(!ch ? 'miss' : ch === target[i] ? 'ok' : 'no');
      if (ch) p.title = NAMES[ch][1];
      row.append(p);
    }
    if (!n) row.append(el('span', 'muted dp-small', 'no protein'));
    return row;
  }

  function render() {
    if (!alive) return;
    tExplore.setAttribute('aria-pressed', String(state.mode === 'explore'));
    tFix.setAttribute('aria-pressed', String(state.mode === 'fix'));
    body.textContent = '';
    if (state.mode === 'explore') renderExplore(); else renderFix();
  }

  function renderExplore() {
    const inp = el('input', 'dp-input');
    inp.type = 'text'; inp.value = state.cur; inp.dataset.act = 'input';
    inp.setAttribute('aria-label', 'DNA sequence, letters A C G T');
    inp.setAttribute('autocomplete', 'off'); inp.setAttribute('spellcheck', 'false');
    const lab = el('div', 'dp-label', 'DNA (coding strand). Type your own, or edit below.');
    const btns = el('div', 'dp-row');
    [['point', 'Random point mutation'], ['frameshift', 'Delete a letter (frameshift)'], ['stop', 'Make a stop codon'], ['reset', 'Back to original'], ['example', 'Example gene'], ['setref', 'Use this as the original']]
      .forEach(([k, t]) => { const b = el('button', 'btn' + (k === 'point' ? ' primary' : ''), t); b.dataset.act = 'x-' + k; btns.append(b); });

    const tr = translate(state.cur);
    const cmp = compare(state.ref, state.cur);
    const msg = el('div', 'dp-msg ' + (cmp.kind === 'same' ? '' : cmp.kind));
    msg.append(el('div', null, state.note));
    msg.append(el('div', 'dp-small', cmp.text));

    const protLab = el('div', 'dp-label', `Protein: ${tr.protein.length} amino acids${tr.start < 0 ? '' : tr.stopped ? ', ends at a stop codon' : ', no stop codon, ran off the end'}`);
    const refLab = el('div', 'dp-label', 'Original protein');
    const progress = el('div', 'muted dp-small', `Mutation types you have made: ${['point', 'frameshift', 'stop'].filter(k => state.tried.has(k)).length} of 3 (point, frameshift, stop). Then try the challenge tab.`);

    body.append(lab, inp, toolBar(), legend(), strip(state.cur, state.ref), msg,
      protLab, protChips(tr.protein), refLab, protChips(translate(state.ref).protein), btns, progress, codonTable());
  }

  function renderFix() {
    if (state.allDone) {
      const w = el('div', 'dp-msg good');
      w.append(el('div', 'dp-win', 'All three genes fixed.'));
      w.append(el('div', 'dp-small', 'You repaired a missense mutation, a nonsense mutation and a frameshift. Gene-editing tools such as CRISPR base editors are being built to make exactly these kinds of single-letter repairs inside living cells.'));
      const again = el('button', 'btn primary', 'Play again'); again.dataset.act = 'f-restart';
      body.append(w, again);
      return;
    }
    const L = LEVELS[state.level];
    const tr = translate(state.cur);
    const head = el('div', 'dp-row');
    head.append(el('span', 'chip', `Gene ${state.level + 1} of ${LEVELS.length}`), el('span', 'muted dp-small', `Edits: ${state.edits}`));
    const task = el('div', 'dp-small', `This gene should make the protein ${L.target.split('').join('-')}, but it carries ${L.kind}. Edit the DNA so the protein matches and ends with a stop codon. Any codon that means the right amino acid counts.`);
    const tLab = el('div', 'dp-label', 'Target protein');
    const cLab = el('div', 'dp-label', 'Your protein');
    const win = tr.protein === L.target && tr.stopped;
    if (win && !state.won) state.won = true;
    const msg = el('div', 'dp-msg ' + (state.won ? 'good' : ''));
    if (state.won) {
      msg.append(el('div', 'dp-win', state.edits <= L.min ? 'Fixed, with the fewest possible edits.' : `Fixed in ${state.edits} edits (it can be done in ${L.min}).`));
      msg.append(el('div', 'dp-small', 'The ribosome now reads the right message from start to stop.'));
    } else {
      msg.append(el('div', null, state.note));
      if (state.hint) msg.append(el('div', 'dp-small', 'Hint: ' + L.hint));
    }
    const row = el('div', 'dp-row');
    if (state.won) {
      const n = el('button', 'btn primary', state.level + 1 < LEVELS.length ? 'Next gene' : 'Finish'); n.dataset.act = 'f-next'; row.append(n);
    } else {
      const h = el('button', 'btn', 'Hint'); h.dataset.act = 'f-hint';
      const r = el('button', 'btn', 'Reset gene'); r.dataset.act = 'f-reset';
      row.append(h, r);
    }
    body.append(head, task, toolBar(), legend(), strip(state.cur, L.dna), tLab, protChips(L.target), cLab, protChips(tr.protein, L.target), msg, row, codonTable());
  }

  function setLevel(i) {
    state.level = i; state.cur = LEVELS[i].dna; state.edits = 0; state.won = false; state.hint = false;
    state.note = 'Compare your protein with the target. Red letters show where it goes wrong.';
  }

  function editBase(i) {
    const s = state.cur;
    if (state.tool === 'change') {
      if (i >= s.length) return;
      const nb = 'ACGT'['ACGT'.indexOf(s[i]) + 1] || 'A';
      state.cur = s.slice(0, i) + nb + s.slice(i + 1);
      state.note = `Changed letter ${i + 1} from ${s[i]} to ${nb}. Tap again to cycle A, C, G, T.`;
    } else if (state.tool === 'insert') {
      if (s.length >= 90) { state.note = 'That is long enough for this demo.'; return; }
      state.cur = s.slice(0, i) + 'A' + s.slice(i);
      state.note = `Inserted an A before position ${i + 1}. Switch to Change if you need a different letter there.`;
    } else {
      if (s.length <= 3 || i >= s.length) return;
      state.cur = s.slice(0, i) + s.slice(i + 1);
      state.note = `Deleted letter ${i + 1} (${s[i]}). Watch the reading frame shift.`;
    }
    if (state.mode === 'fix' && !state.won) state.edits++;
    if (state.mode === 'explore') {
      if (state.tool === 'change') state.tried.add('point');
      else state.tried.add('frameshift');
    }
  }

  function onClick(e) {
    const t = e.target.closest('[data-act]');
    if (!t || !box.contains(t) || t.dataset.act === 'input') return;
    const a = t.dataset.act;
    if (a === 'mode-explore') { state.mode = 'explore'; }
    else if (a === 'mode-fix') { if (state.mode !== 'fix') { state.mode = 'fix'; if (!state.allDone) setLevel(state.level); } }
    else if (a === 'tool') { state.tool = t.dataset.tool; }
    else if (a === 'base') { if (state.mode === 'fix' && state.won) return; editBase(+t.dataset.i); }
    else if (a === 'x-point') {
      const tr = translate(state.cur);
      const lo = tr.start >= 0 ? tr.start + 3 : 0, hi = tr.start >= 0 ? Math.max(lo + 1, tr.end - 3) : state.cur.length;
      const i = Math.min(state.cur.length - 1, lo + Math.floor(Math.random() * Math.max(1, hi - lo)));
      const old = state.cur[i], opts = 'ACGT'.replace(old, '');
      const nb = opts[Math.floor(Math.random() * 3)];
      state.cur = state.cur.slice(0, i) + nb + state.cur.slice(i + 1);
      state.note = `Point mutation: letter ${i + 1} changed from ${old} to ${nb}.`;
      state.tried.add('point');
    } else if (a === 'x-frameshift') {
      const tr = translate(state.cur);
      if (state.cur.length > 6) {
        const lo = tr.start >= 0 ? tr.start + 3 : 0;
        const i = Math.min(state.cur.length - 1, lo + 3);
        state.cur = state.cur.slice(0, i) + state.cur.slice(i + 1);
        state.note = `Deleted letter ${i + 1}. Everything downstream now falls into different groups of three.`;
        state.tried.add('frameshift');
      }
    } else if (a === 'x-stop') {
      const tr = translate(state.cur);
      if (tr.start >= 0 && tr.codons.length > 2) {
        const k = 1 + Math.floor(Math.random() * Math.max(1, tr.codons.length - 2));
        const at = tr.codons[k].at;
        state.cur = state.cur.slice(0, at) + 'TAG' + state.cur.slice(at + 3);
        state.note = `Codon ${k + 1} replaced with TAG, a stop codon.`;
        state.tried.add('stop');
      } else state.note = 'Need a longer gene with a start codon first.';
    } else if (a === 'x-reset') { state.cur = state.ref; state.note = 'Back to the original gene.'; }
    else if (a === 'x-example') { state.ref = state.cur = EXAMPLE; state.note = 'The example gene spells M-E-S-S-A-G-E in one-letter amino-acid code.'; }
    else if (a === 'x-setref') { state.ref = state.cur; state.note = 'Saved as the new original. Now mutate it.'; }
    else if (a === 'f-hint') { state.hint = true; }
    else if (a === 'f-reset') { setLevel(state.level); }
    else if (a === 'f-next') {
      if (state.level + 1 < LEVELS.length) setLevel(state.level + 1);
      else { state.allDone = true; done(); }
    } else if (a === 'f-restart') { state.allDone = false; setLevel(0); }
    render();
  }

  function onInput(e) {
    const t = e.target;
    if (t.dataset.act !== 'input') return;
    const v = clean(t.value);
    state.ref = state.cur = v;
    state.note = !v.length ? 'Type some DNA using the letters A, C, G and T.' : v.includes('ATG') ? 'Your own gene. Translation starts at the first ATG.' : 'No ATG start codon yet, so the ribosome has nowhere to begin. Add ATG.';
    // Re-render everything except the input, keeping focus and caret.
    const pos = t.selectionStart;
    render();
    const ni = body.querySelector('.dp-input');
    if (ni) { ni.focus(); try { ni.setSelectionRange(Math.min(pos, v.length), Math.min(pos, v.length)); } catch (err) { /* ignore */ } }
  }

  box.addEventListener('click', onClick);
  box.addEventListener('input', onInput);
  render();

  return () => {
    alive = false;
    box.removeEventListener('click', onClick);
    box.removeEventListener('input', onInput);
    box.remove();
  };
}
