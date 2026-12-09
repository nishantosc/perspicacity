// Plain-language help for newcomers: words a reader may not know get a dotted underline, and a tap shows
// what they mean (with a button to keep the word in your glossary). Terms come from the content itself
// ({ t, d, also }), so it works offline and needs no AI.
//   explain(el, terms)      marks the first use of each term inside el (call again after re-rendering el)
//   wordsBox(terms, opts)   a "Words you'll meet" list you can open before reading
//   plainBox(text)          an "In plain words" paragraph
//   howBox(intro, opts)     "Before you start": what it is, how to use it, words (labs and games)
import { h, icon, md, toast } from './util.js';
import { store } from './store.js';

const SKIP = 'a,button,code,pre,kbd,input,textarea,select,label input,.term,.no-terms,svg,h1';
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const off = () => store.get().settings?.termHints === false;

function matcher(terms) {
  const forms = [];
  terms.forEach((x, i) => [x.t, ...(x.also || [])].forEach(f => { f = String(f || '').trim(); if (f.length > 1) forms.push([f, i]); }));
  forms.sort((a, b) => b[0].length - a[0].length);
  if (!forms.length) return null;
  const byForm = new Map(forms.map(([f, i]) => [f.toLowerCase(), i]));
  // Whole words only; letters, digits and apostrophes on either side mean it is part of a longer word.
  const re = new RegExp(`(?<![\\p{L}\\p{N}'’-])(${forms.map(([f]) => esc(f)).join('|')})(?![\\p{L}\\p{N}’]|'\\p{L})`, 'giu');
  return { re, byForm };
}

/** Marks the first use of each term inside el. Returns el. */
export function explain(el, terms, { once = true } = {}) {
  if (!el || !terms?.length || off()) return el;
  const m = matcher(terms); if (!m) return el;
  const used = new Set();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement?.closest(SKIP) || !n.nodeValue.trim() ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  const nodes = []; for (let n; (n = walker.nextNode());) nodes.push(n);
  for (const node of nodes) {
    const text = node.nodeValue; m.re.lastIndex = 0;
    let last = 0, out = null, hit;
    while ((hit = m.re.exec(text))) {
      const i = m.byForm.get(hit[1].toLowerCase());
      if (i == null || (once && used.has(i))) continue;
      used.add(i);
      out ||= document.createDocumentFragment();
      out.append(text.slice(last, hit.index), termEl(hit[1], terms[i]));
      last = hit.index + hit[1].length;
    }
    if (out) { out.append(text.slice(last)); node.replaceWith(out); }
  }
  return el;
}

function termEl(shown, x) {
  const s = h('span', { class: 'term', role: 'button', tabindex: '0', 'aria-label': `${shown}: what does it mean?` }, shown);
  s._term = x;
  return s;
}

// One shared bubble. Opens on click/tap or Enter, closes on outside tap, Escape or scroll.
let pop = null, popFor = null;
function closePop() { pop?.remove(); pop = null; popFor?.setAttribute('aria-expanded', 'false'); popFor = null; }
function openPop(el) {
  if (popFor === el) { closePop(); return; }
  closePop();
  const x = el._term; if (!x) return;
  const save = h('button', { class: 'btn small ghost term-save' }, icon('bookmark-plus'), 'Keep in my glossary');
  save.onclick = async e => {
    e.stopPropagation();
    const { addTerm } = await import('./glossary.js');
    addTerm({ word: x.t, def: x.d, sentence: (el.closest('p,li,div')?.textContent || '').slice(0, 300), source: document.title.replace(/ · .*$/, ''), ref: location.hash });
    save.replaceChildren(icon('check'), 'Saved'); save.disabled = true; toast('Saved to your glossary');
  };
  pop = h('div', { class: 'term-pop', role: 'dialog', 'aria-label': x.t },
    h('strong', { class: 'term-pop-t' }, x.t), h('p', { html: md(x.d) }), save);
  document.body.append(pop);
  const r = el.getBoundingClientRect(), pw = Math.min(320, innerWidth - 24);
  pop.style.width = pw + 'px';
  pop.style.left = Math.max(12, Math.min(innerWidth - pw - 12, r.left + r.width / 2 - pw / 2)) + 'px';
  const below = r.bottom + 8, ph = pop.offsetHeight;
  pop.style.top = (below + ph < innerHeight - 8 || r.top < ph + 16 ? below : r.top - ph - 8) + 'px';
  popFor = el; el.setAttribute('aria-expanded', 'true');
}
if (typeof document !== 'undefined') {
  document.addEventListener('click', e => {
    const t = e.target.closest?.('.term');
    if (t) { e.preventDefault(); e.stopPropagation(); openPop(t); return; }
    if (pop && !e.target.closest('.term-pop')) closePop();
  }, true);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && pop) { const f = popFor; closePop(); f?.focus(); e.stopPropagation(); return; }
    const t = e.target.closest?.('.term');
    if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openPop(t); }
  }, true);
  addEventListener('scroll', () => pop && closePop(), { passive: true, capture: true });
  addEventListener('hashchange', closePop);
}

/** "Words you'll meet": every term with its meaning, folded away until opened. */
export function wordsBox(terms, { title = 'Words you’ll meet', open = false, note = 'New to this? Read these first, or tap any dotted word as you go.' } = {}) {
  if (!terms?.length) return null;
  return h('details', { class: 'card words-box no-terms', open },
    h('summary', {}, icon('vocabulary'), ` ${title} `, h('span', { class: 'muted small' }, `(${terms.length})`)),
    note ? h('p', { class: 'muted small' }, note) : null,
    h('dl', { class: 'words-list' }, terms.flatMap(x => [h('dt', {}, x.t), h('dd', { html: md(x.d) })])));
}

/** "In plain words": a short, jargon-free summary. */
export function plainBox(text, label = 'In plain words') {
  if (!text) return null;
  return h('div', { class: 'plain-box' }, h('span', { class: 'plain-k' }, icon('message-circle-2'), ' ', label), h('p', { html: md(text) }));
}

/** "Before you start" for a lab or game: { what, how: [], tip, terms: [] }. */
export function howBox(intro, { title = 'Before you start', open = true } = {}) {
  if (!intro || (!intro.what && !intro.how?.length)) return null;
  const box = h('details', { class: 'card how-box', open },
    h('summary', {}, icon('info-circle'), ` ${title}`),
    intro.what ? h('p', { class: 'how-what', html: md(intro.what) }) : null,
    intro.how?.length ? h('ol', { class: 'how-steps' }, intro.how.map(s => h('li', { html: md(s) }))) : null,
    intro.tip ? h('p', { class: 'how-tip small' }, icon('bulb'), ' ', h('span', { html: md(intro.tip) })) : null,
    intro.terms?.length ? h('div', { class: 'how-words no-terms' }, h('p', { class: 'muted small' }, 'Words you’ll meet'),
      h('dl', { class: 'words-list' }, intro.terms.flatMap(x => [h('dt', {}, x.t), h('dd', { html: md(x.d) })]))) : null);
  return box;
}

// How-to text for games lives in data/howto.json ({ games: { id: {what, how, tip, terms} } }).
let howP = null;
export const gameHow = id => (howP ||= fetch('data/howto.json').then(r => r.ok ? r.json() : {}).catch(() => { howP = null; return {}; })).then(j => j?.games?.[id] || null);

/** A "How to play" box for a game, filled in once data/howto.json arrives (empty if it has no entry). */
export function howToPlay(id, { open } = {}) {
  let seen = []; try { seen = JSON.parse(localStorage.getItem('pp.howSeen') || '[]'); } catch { }
  if (open == null) open = !seen.includes(id); // open the first time you meet a game, folded after that
  if (!seen.includes(id)) try { localStorage.setItem('pp.howSeen', JSON.stringify([...seen, id].slice(-80))); } catch { }
  const slot = h('div', { class: 'how-slot' });
  gameHow(id).then(x => { const b = x && howBox(x, { title: 'How to play', open }); if (b) slot.replaceWith(b); else slot.remove(); });
  return slot;
}
