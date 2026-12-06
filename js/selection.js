// Text-selection toolbar: select text in a card or the reader to save it as a quote, define it, ask Gemini or copy it.
// Laptop: drag (or double-click a word). Phone: long-press and drag the handles. Plain taps never show anything.
import { h, icon, toast, todayKey } from './util.js';
import { store } from './store.js';
import { geminiKey, openGeminiSheet, keyPopup } from './ai.js';
import { addTerm, updateTerm, defineWord, cachedDefinition, getTerm } from './glossary.js';

const SCOPE = '.bit, .card, .reader';
const NEVER = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), .sel-bar, .sel-pop, .gchat, .gdrawer, .flash';
const GAP = 10, EDGE = 8;

let bar = null, pop = null, cur = null, mouseDown = false, touchSel = false, timer = 0, scrollTimer = 0, pressingBar = false;

const wordCount = t => t.split(/\s+/).filter(Boolean).length;
const canDefine = t => t.length <= 60 && wordCount(t) >= 1 && wordCount(t) <= 3 && /\p{L}/u.test(t);
const clean = t => t.replace(/\s+/g, ' ').trim();
const el = n => (n?.nodeType === 1 ? n : n?.parentElement) || null;

// Reads the live selection; returns null unless it's real text inside a card or the reader.
function capture() {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const text = clean(sel.toString());
  if (!text) return null;
  const ae = document.activeElement;
  if (ae && ae.matches?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return null;
  const range = sel.getRangeAt(0);
  const a = el(sel.anchorNode), f = el(sel.focusNode), common = el(range.commonAncestorContainer);
  if (!a || !f || !common || a.closest(NEVER) || f.closest(NEVER) || common.closest(NEVER)) return null;
  const host = common.closest(SCOPE);
  if (!host) return null;
  const rects = [...range.getClientRects()].filter(r => r.width || r.height);
  const rect = range.getBoundingClientRect();
  if (!rects.length && !rect.width && !rect.height) return null;
  const card = common.closest('.bit, .card') || host.querySelector('.bit') || host;
  return { text, range: range.cloneRange(), rect, first: rects[0] || rect, last: rects[rects.length - 1] || rect, card, block: el(range.startContainer) };
}

// Card details for quotes and glossary entries.
function cardInfo(card) {
  const bit = card.closest('.bit') || card.querySelector?.('.bit');
  const titleEl = (bit || card).querySelector('.bit-big, h1, h2, h3, h4, strong');
  const title = clean(titleEl?.textContent || document.querySelector('main h1, #app h1')?.textContent || document.title || '').slice(0, 140);
  const kind = clean(bit?.querySelector('.bit-kind')?.textContent || '');
  const link = [...(bit || card).querySelectorAll('a[href^="http"]')].find(a => { try { return new URL(a.href).host !== location.host; } catch { return false; } });
  const ref = bit?.dataset.id || location.hash || '#/';
  return { title, kind, url: link?.href || '', ref };
}

// The sentence around the selection, from the nearest block of text.
function sentenceOf(info) {
  const block = info.block?.closest('p, li, blockquote, h1, h2, h3, h4, td, dd, figcaption, .bit-body, .card, .bit') || info.card;
  const all = clean(block?.innerText || block?.textContent || '');
  const i = all.toLowerCase().indexOf(info.text.toLowerCase());
  if (i < 0) return all.slice(0, 300);
  const before = all.slice(0, i), after = all.slice(i + info.text.length);
  const start = Math.max(before.search(/[^.!?]*$/), 0);
  const endM = after.match(/^[^.!?]*[.!?]?/);
  let s = (before.slice(start) + info.text + (endM ? endM[0] : '')).trim();
  if (s.length > 400) s = all.slice(Math.max(0, i - 160), i + info.text.length + 160).trim();
  return s;
}

// Fixed-position placement: above the selection (below on touch, where the phone's own menu sits above), kept on screen.
function place(node, info, preferBelow) {
  node.style.visibility = 'hidden'; node.style.left = '0px'; node.style.top = '0px';
  const w = node.offsetWidth, ht = node.offsetHeight, vw = document.documentElement.clientWidth, vh = window.innerHeight;
  const handle = touchSel ? 26 : 0;
  const above = info.first.top - ht - GAP, below = info.last.bottom + GAP + handle;
  let top = preferBelow ? (below + ht <= vh - EDGE ? below : above) : (above >= EDGE ? above : below);
  top = Math.min(Math.max(top, EDGE), vh - ht - EDGE);
  const anchor = preferBelow ? info.last : info.first;
  const cx = anchor.left + anchor.width / 2;
  const left = Math.min(Math.max(cx - w / 2, EDGE), Math.max(EDGE, vw - w - EDGE));
  node.style.left = left + 'px'; node.style.top = top + 'px'; node.style.visibility = '';
}

function hideBar() { bar?.remove(); bar = null; }
function hidePop() { pop?.remove(); pop = null; }
export function hideSelectionUi() { hideBar(); hidePop(); cur = null; }

const btn = (ic, label, fn, disabled, title) => h('button', {
  type: 'button', class: 'sel-btn', disabled: disabled || null, title: title || label, 'aria-label': title || label,
  onclick: e => { e.preventDefault(); e.stopPropagation(); fn(); },
}, icon(ic), h('span', { class: 'sel-lbl' }, label));

function showBar(info) {
  hideBar();
  cur = info;
  const def = canDefine(info.text);
  bar = h('div', { class: 'sel-bar', role: 'toolbar', 'aria-label': 'Selected text' },
    btn('quote', 'Save quote', () => saveQuote(info)),
    btn('vocabulary', 'Define', () => define(info), !def, def ? 'Define' : 'Define works on 1 to 3 words'),
    btn('sparkles', 'Ask', () => askAbout(info), false, 'Ask Gemini about this'),
    btn('copy', 'Copy', () => copy(info)));
  // Keep the selection alive while pressing a button (desktop), and don't treat the press as "selection cleared" (phone).
  bar.addEventListener('mousedown', e => e.preventDefault());
  bar.addEventListener('pointerdown', () => { pressingBar = true; });
  bar.addEventListener('pointerup', () => setTimeout(() => { pressingBar = false; }, 400));
  bar.addEventListener('pointercancel', () => { pressingBar = false; });
  document.body.append(bar);
  place(bar, info, touchSel);
}

function clearSelection() { try { window.getSelection()?.removeAllRanges(); } catch { } }
const aboveReader = d => { if (d && document.querySelector('.reader')) d.style.zIndex = '75'; return d; };

function saveQuote(info) {
  const c = cardInfo(info.card), text = info.text;
  store.update(s => s.journal.unshift({ id: Date.now(), date: todayKey(), type: 'quote', text, source: c.title, kind: c.kind, url: c.url, ref: 'quote:' + c.ref }));
  if (canDefine(text)) {
    const sentence = sentenceOf(info);
    addTerm({ word: text, sentence, source: c.title, ref: c.ref });
    if (geminiKey() && !getTerm(text)?.def) defineWord(text, sentence).then(d => { if (d && !getTerm(text)?.def) updateTerm(text, { def: d }); }).catch(() => { });
  }
  toast('Saved to your journal');
  hideSelectionUi(); clearSelection();
}

function askAbout(info) {
  const c = cardInfo(info.card);
  aboveReader(openGeminiSheet(`> ${info.text}\n\n(from “${c.title}”)`, 'Ask Gemini'));
  hideSelectionUi();
}

function copy(info) {
  const done = () => toast('Copied');
  const fallback = () => { try { document.execCommand('copy'); done(); } catch { toast('Could not copy'); } };
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(info.text).then(done, fallback); else fallback();
  hideSelectionUi(); clearSelection();
}

function define(info) {
  if (!canDefine(info.text)) return;
  const word = info.text, c = cardInfo(info.card), sentence = sentenceOf(info);
  addTerm({ word, sentence, source: c.title, ref: c.ref });
  hideBar(); hidePop();
  const body = h('p', { class: 'sel-def', 'aria-live': 'polite' });
  const foot = h('div', { class: 'row sel-pop-foot' });
  pop = h('div', { class: 'sel-pop', role: 'dialog', 'aria-label': `Definition of ${word}` },
    h('div', { class: 'row between sel-pop-head' }, h('strong', { class: 'sel-word' }, word),
      h('button', { type: 'button', class: 'btn small ghost sel-x', 'aria-label': 'Close', onclick: () => hidePop() }, icon('x'))),
    body, foot);
  pop.addEventListener('mousedown', e => { if (!e.target.closest('a, button')) e.preventDefault(); });
  const saved = h('a', { class: 'tiny muted sel-saved', href: '#/glossary', onclick: () => hidePop() }, icon('check'), ' In your glossary');
  const more = h('button', { type: 'button', class: 'btn small', onclick: () => {
    aboveReader(openGeminiSheet(`The word or phrase “${word}” as used in this sentence:\n> ${sentence}\n\n(from “${c.title}”)`, `Define “${word}”`));
    hidePop();
  } }, icon('sparkles'), 'More');
  const wiki = h('a', { class: 'btn small', href: 'https://en.wikipedia.org/w/index.php?search=' + encodeURIComponent(word), target: '_blank', rel: 'noopener' }, icon('world'), 'Wikipedia');
  document.body.append(pop);
  const anchor = info;
  const fill = (def, tone) => { body.className = 'sel-def' + (tone ? ' ' + tone : ''); body.textContent = def; if (pop) place(pop, anchor, touchSel); };

  if (!geminiKey()) {
    fill('Connect Gemini to get short definitions in context. Meanwhile, look it up:', 'muted');
    foot.replaceChildren(wiki, h('button', { type: 'button', class: 'btn small primary', onclick: () => { keyPopup(); aboveReader(document.querySelector('.gdrawer')); hidePop(); } }, icon('plug'), 'Connect Gemini'), saved || '');
    place(pop, anchor, touchSel);
    return;
  }
  foot.replaceChildren(more, saved || '');
  const hit = cachedDefinition(word, sentence);
  if (hit) { fill(hit); if (!getTerm(word)?.def) updateTerm(word, { def: hit }); return; }
  fill('Thinking…', 'muted');
  const mine = pop;
  defineWord(word, sentence, m => { if (pop === mine) fill(m, 'muted'); })
    .then(d => { if (!getTerm(word)?.def) updateTerm(word, { def: d }); if (pop === mine) fill(d); })
    .catch(e => { if (pop === mine) { fill(e.message, 'bad'); foot.replaceChildren(wiki, more, saved || ''); place(pop, anchor, touchSel); } });
}

function evaluate() {
  if (mouseDown) return;
  const info = capture();
  if (!info) { if (!pressingBar) hideBar(); return; }
  if (pop) return; // a definition is open: leave it until closed
  if (bar && cur && cur.text === info.text && cur.card === info.card) { cur = info; place(bar, info, touchSel); return; }
  showBar(info);
}
const later = ms => { clearTimeout(timer); timer = setTimeout(evaluate, ms); };

export function initSelection() {
  if (initSelection.done) return;
  initSelection.done = true;
  document.addEventListener('pointerdown', e => {
    if (e.target.closest?.('.sel-bar')) return;
    if (pop && !e.target.closest?.('.sel-pop, .gdrawer')) hidePop();
    touchSel = e.pointerType !== 'mouse';
    if (e.pointerType === 'mouse' && e.button === 0) mouseDown = true;
  }, true);
  document.addEventListener('pointerup', e => {
    if (e.pointerType !== 'mouse') return;
    mouseDown = false; later(10);
  }, true);
  document.addEventListener('pointercancel', () => { mouseDown = false; }, true);
  // Phones adjust the selection with handles, so wait for it to settle.
  document.addEventListener('selectionchange', () => later(touchSel ? 350 : 120));
  // A click that ends a drag-selection inside a card shouldn't also count as a tap on the card (e.g. opening the reader).
  document.addEventListener('click', e => {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim() && e.target.closest?.('.bit, .card') && !e.target.closest('button, a, input, textarea, select, label, .sel-bar, .sel-pop')) e.stopPropagation();
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && (bar || pop)) { const hadBar = !!bar; hideSelectionUi(); if (hadBar) clearSelection(); } });
  document.addEventListener('scroll', e => {
    if (e.target?.closest?.('.sel-pop')) return;
    if (bar) hideBar();
    if (pop) hidePop();
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => { if (!pop) evaluate(); }, 400); // bring the toolbar back once scrolling stops, if text is still selected
  }, { capture: true, passive: true });
  window.addEventListener('resize', () => { hideBar(); hidePop(); later(400); }, { passive: true });
  window.addEventListener('blur', () => { mouseDown = false; });
  window.addEventListener('hashchange', () => hideSelectionUi());
}
