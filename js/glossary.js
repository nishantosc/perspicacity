// Your personal glossary: words you defined or quoted while reading. Lives in the main store state
// (store.get().glossary, keyed by lower-case word), so it is part of sync and backup codes.
// Deleting keeps a small tombstone (`del` timestamp) so a sync merge can't bring the word back;
// adding the word again later (`at` newer than `del`) revives it.
import { h, icon, toast, todayKey } from './util.js';
import { store } from './store.js';
import { ensureCards } from './srs.js';
import { ask, geminiKey } from './ai.js';

const DEF_CACHE = 'pp.define.cache';
export const termKey = w => String(w || '').trim().replace(/\s+/g, ' ').toLowerCase();
export const cardId = w => 'gl:' + termKey(w);
const alive = t => t && t.word && (!t.del || (t.at && t.at > t.del));
export const glossaryCardsOn = () => store.get().settings.glossaryCards !== false;

/** All live terms, sorted A to Z. */
export function terms() {
  return Object.values(store.get().glossary || {}).filter(alive)
    .sort((a, b) => a.word.localeCompare(b.word, undefined, { sensitivity: 'base' }));
}
export const getTerm = w => { const t = (store.get().glossary || {})[termKey(w)]; return alive(t) ? t : null; };

/** Adds (or refreshes) a term. Keeps an existing definition and note unless a new definition is given. */
export function addTerm({ word, def = '', sentence = '', source = '', ref = '' }) {
  const k = termKey(word);
  if (!k || k.length > 80) return null;
  let out;
  store.update(s => {
    s.glossary ||= {};
    const old = alive(s.glossary[k]) ? s.glossary[k] : null;
    out = s.glossary[k] = {
      ...(s.glossary[k] || {}),
      word: old?.word || String(word).trim().replace(/\s+/g, ' '),
      def: def || old?.def || '',
      sentence: old?.sentence || sentence || '',
      source: old?.source || source || '',
      ref: old?.ref || ref || '',
      note: old?.note || '',
      date: old?.date || todayKey(),
      at: old?.at || new Date().toISOString(),
    };
    if (!old) delete out.del;
  });
  if (glossaryCardsOn()) ensureCards([{ id: cardId(k) }]);
  return out;
}
export function updateTerm(word, patch) {
  const k = termKey(word);
  store.update(s => { if (s.glossary?.[k]) Object.assign(s.glossary[k], patch); });
}
export function removeTerm(word) {
  const k = termKey(word);
  store.update(s => {
    if (s.glossary?.[k]) s.glossary[k].del = new Date().toISOString();
    delete s.cards[cardId(k)];
  });
}

/** Flashcards for the recall deck (empty when the setting is off). */
export function glossaryCardList() {
  if (!glossaryCardsOn()) return [];
  return terms().map(t => {
    const sent = (t.sentence || '').replace(/\*/g, '').trim();
    const back = [t.def || 'No definition yet. Add one in your glossary.', sent ? `*“${sent}”*` : ''].filter(Boolean).join(' — ');
    return { id: cardId(t.word), front: t.word, back, src: 'Glossary' + (t.source ? ' · ' + t.source : '') };
  });
}
/** Makes sure every live term has a card (used after turning the setting back on). */
export function syncGlossaryCards() {
  if (!glossaryCardsOn()) return 0;
  return ensureCards(terms().map(t => ({ id: cardId(t.word) })));
}

// ---- Definitions in context (Gemini), cached per word + sentence ----
const hash = s => { let x = 5381; for (let i = 0; i < s.length; i++) x = (x * 33 ^ s.charCodeAt(i)) | 0; return (x >>> 0).toString(36); };
const readCache = () => { try { return JSON.parse(localStorage.getItem(DEF_CACHE) || '{}'); } catch { return {}; } };
export const cachedDefinition = (word, sentence = '') => readCache()[hash(termKey(word) + '|' + sentence)] || '';
export async function defineWord(word, sentence = '', onStatus) {
  const k = hash(termKey(word) + '|' + sentence), hit = readCache()[k];
  if (hit) return hit;
  const prompt = `Define "${word}" as it is used in the sentence below, in one plain sentence of at most 25 words. Reply with only the definition: no preamble, no quotes, no markdown.` +
    (sentence ? `\n\nSentence: "${sentence}"` : '');
  const raw = await ask(prompt, onStatus);
  const def = (raw.split('\n').map(x => x.trim()).find(Boolean) || '').replace(/^\*+|\*+$/g, '').replace(/^["“]|["”]$/g, '').replace(/^definition:\s*/i, '').trim();
  const c = readCache(); c[k] = def;
  const ks = Object.keys(c); if (ks.length > 300) delete c[ks[0]];
  try { localStorage.setItem(DEF_CACHE, JSON.stringify(c)); } catch { }
  return def;
}

// ---- Settings row (placed by the Settings page) ----
export function glossarySettings() {
  const cb = h('input', { type: 'checkbox', role: 'switch', checked: glossaryCardsOn(), onchange: e => {
    store.update(s => { s.settings.glossaryCards = e.target.checked; });
    if (e.target.checked) syncGlossaryCards();
  } });
  return h('label', { class: 'set-row' }, h('div', {}, h('div', {}, 'Glossary flashcards'),
    h('div', { class: 'muted small' }, 'Words in your glossary join your recall deck on the same review schedule.')), cb);
}

// ---- #/glossary ----
const letterOf = w => { const c = w.normalize('NFD').replace(/[̀-ͯ]/g, '').charAt(0).toUpperCase(); return /[A-Z]/.test(c) ? c : '#'; };
export const refHref = ref => !ref ? '' : ref.startsWith('#') ? ref : '#/bits';

function marked(sentence, word) {
  const i = sentence.toLowerCase().indexOf(word.toLowerCase());
  if (i < 0) return [sentence];
  return [sentence.slice(0, i), h('mark', {}, sentence.slice(i, i + word.length)), sentence.slice(i + word.length)];
}

function entry(t, redraw) {
  const el = h('article', { class: 'card gl-entry', 'data-word': termKey(t.word) });
  const draw = () => {
    const defP = h('p', { class: 'gl-def' + (t.def ? '' : ' muted') }, t.def || 'No definition yet.');
    const editor = (field, label, after) => {
      const ta = h('textarea', { rows: 2, 'aria-label': label, class: 'gl-edit' }, t[field] || '');
      const save = () => { updateTerm(t.word, { [field]: ta.value.trim() }); t[field] = ta.value.trim(); draw(); toast('Saved'); };
      const box = h('div', { class: 'stack gl-editor' }, ta, h('div', { class: 'row' },
        h('button', { class: 'btn small primary', onclick: save }, 'Save'), h('button', { class: 'btn small ghost', onclick: draw }, 'Cancel')));
      after.replaceWith(box); ta.focus();
    };
    const noteP = t.note ? h('p', { class: 'gl-note small' }, icon('note'), ' ', t.note) : null;
    let delArmed = false;
    const del = h('button', { class: 'btn small ghost gl-del', onclick: () => {
      if (!delArmed) { delArmed = true; del.textContent = 'Tap again to delete'; setTimeout(() => { delArmed = false; del.replaceChildren(icon('trash'), 'Delete'); }, 3000); return; }
      { const before = JSON.stringify(store.get().glossary?.[termKey(t.word)] || null), card = store.get().cards[cardId(termKey(t.word))]; removeTerm(t.word); redraw(); toast(`Removed “${t.word}”`, { undo: () => { store.update(s => { const k = termKey(t.word); s.glossary[k] = JSON.parse(before); if (card) s.cards[cardId(k)] = card; }); redraw(); } }); }
    } }, icon('trash'), 'Delete');
    const defineBtn = !t.def && geminiKey() ? h('button', { class: 'btn small', onclick: async e => {
      const b = e.currentTarget; b.disabled = true; b.textContent = 'Thinking…';
      try { const d = await defineWord(t.word, t.sentence); updateTerm(t.word, { def: d }); t.def = d; draw(); }
      catch (err) { toast(err.message); b.disabled = false; b.textContent = 'Define with Gemini'; }
    } }, icon('sparkles'), 'Define with Gemini') : null;
    const href = refHref(t.ref);
    const actions = h('div', { class: 'row gl-actions' },
      h('button', { class: 'btn small ghost', onclick: () => editor('def', 'Definition', defP) }, icon('pencil'), 'Edit definition'),
      h('button', { class: 'btn small ghost', onclick: () => editor('note', 'Your note', actions) }, icon('note'), t.note ? 'Edit note' : 'Add note'),
      defineBtn, del);
    el.replaceChildren(...[
      h('h3', { class: 'gl-word' }, t.word),
      defP, noteP,
      t.sentence ? h('blockquote', { class: 'gl-sentence small' }, marked(t.sentence, t.word)) : null,
      h('p', { class: 'muted tiny gl-meta' },
        t.source ? (href ? h('a', { href }, icon('arrow-back-up'), ' ', t.source) : t.source) : null,
        t.source ? ' · ' : null, t.date || ''),
      actions].filter(Boolean));
  };
  draw();
  return el;
}

export function glossaryView(root) {
  const q = h('input', { type: 'search', placeholder: 'Search your glossary', 'aria-label': 'Search glossary', class: 'gl-search' });
  const count = h('p', { class: 'muted small' });
  const letters = h('nav', { class: 'gl-letters', 'aria-label': 'Jump to letter' });
  const list = h('div', { class: 'gl-list stack' });
  const draw = () => {
    const all = terms(), term = q.value.trim().toLowerCase();
    const items = all.filter(t => !term || [t.word, t.def, t.note, t.sentence, t.source].some(x => (x || '').toLowerCase().includes(term)));
    count.textContent = all.length ? `${all.length} word${all.length === 1 ? '' : 's'}${term ? ` · ${items.length} shown` : ''}` : '';
    const groups = new Map();
    items.forEach(t => { const L = letterOf(t.word); if (!groups.has(L)) groups.set(L, []); groups.get(L).push(t); });
    const heads = new Map();
    list.replaceChildren(...[...groups].map(([L, ts]) => {
      const hd = h('h2', { class: 'gl-letter-head' }, L); heads.set(L, hd);
      return h('section', { class: 'gl-group' }, hd, ts.map(t => entry(t, draw)));
    }));
    letters.replaceChildren(...[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '#'].map(L => h('button', {
      class: 'gl-jump', disabled: !heads.has(L), 'aria-label': `Jump to ${L}`,
      onclick: () => heads.get(L)?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    }, L)));
    letters.hidden = !items.length;
    if (!items.length) list.append(h('div', { class: 'card center gl-empty' }, icon('vocabulary'),
      h('p', {}, all.length ? 'No matches.' : 'Your glossary is empty. Select a word in any card and tap Define, or save a short quote, and it lands here.')));
  };
  q.oninput = draw;
  root.append(h('a', { class: 'back', href: '#/you' }, icon('arrow-left'), 'You'), h('h1', {}, 'Glossary'), count, q, letters, list);
  draw();
}
