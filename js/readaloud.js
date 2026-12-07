// Read aloud as a learning aid: only the content you are studying is spoken.
// Links, buttons, chips, quizzes, videos, tags, navigation and the page layout are never read.
import { h, icon } from './util.js';
import { readText, stopSpeaking } from './listen.js';
import { openVoicePicker, withVoice } from './voicepick.js';

// Everything in this list is page furniture, not content.
const DROP = 'a.btn, button, .chip, .bit-tag, .bit-meta, .bit-dots, .swipe-tags, .bit-act, .bit-side, .bit-foot, .listen-bar, .gem-inline, .gem-panel, .gdrawer, .ra-btn, video, iframe, .video-block, .quiz, .opts, textarea, input, select, label, nav, .badge, .bar, [data-nolisten], [hidden], .video-meta, .tiny, script, style';

// The readable text of an element: headings, paragraphs and list items, nothing else.
export function contentText(el) {
  if (!el) return '';
  const c = el.cloneNode(true);
  c.querySelectorAll(DROP).forEach(n => n.remove());
  // A link inside a sentence is part of the sentence; a standalone link ("Source", "Read more") is dropped.
  c.querySelectorAll('a').forEach(a => {
    const t = a.textContent.trim(), p = a.parentElement;
    const inline = p && /^(P|LI|SPAN|EM|STRONG|BLOCKQUOTE)$/.test(p.tagName) && t.length >= 25 && p.textContent.trim().length > t.length + 20;
    a.replaceWith(inline ? document.createTextNode(t) : '');
  });
  const clean = n => n.textContent.replace(/\s+/g, ' ').trim();
  const parts = [...c.querySelectorAll('h1, h2, h3, h4, p, li, blockquote, figcaption')]
    .filter(n => !n.parentElement.closest('li, blockquote')).map(clean).filter(t => t.length > 1);
  const out = parts.length ? parts : [clean(c)];
  return out.filter(Boolean).map(t => /[.!?:;]$/.test(t) ? t : t + '.').join(' ');
}

// A small speaker button that toggles reading `getText()`. Only one thing reads at a time.
let resetPrev = null;
export function readAloudButton(getText, label = 'Read aloud') {
  const btn = h('button', { class: 'btn ghost small ra-btn', 'aria-label': label, title: label, 'aria-pressed': 'false' }, icon('volume'));
  let playing = false;
  const set = on => { playing = on; btn.replaceChildren(icon(on ? 'player-stop' : 'volume')); btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', String(on)); };
  // Press and hold (or right-click) for the voice picker.
  let held = false, holdT = 0;
  btn.title = label + ' (hold to choose the voice)';
  btn.addEventListener('pointerdown', () => { held = false; clearTimeout(holdT); holdT = setTimeout(() => { held = true; openVoicePicker(); }, 550); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => btn.addEventListener(ev, () => clearTimeout(holdT)));
  btn.addEventListener('contextmenu', e => { e.preventDefault(); clearTimeout(holdT); if (!held) openVoicePicker(); held = true; });
  btn.onclick = e => {
    e.preventDefault(); e.stopPropagation();
    if (held) { held = false; return; }
    if (playing) { stopSpeaking(); set(false); return; }
    const text = typeof getText === 'function' ? getText() : getText;
    if (!text || !text.trim()) return;
    resetPrev?.(); resetPrev = () => set(false);
    set(true);
    readText(text, { onEnd: () => set(false) });
  };
  return btn;
}

// Puts a speaker button on every text card that has real content and no reader of its own.
const SKIP = '.listen-bar, .gem-panel, .gem-inline, .gdrawer, .gchat, .quiz, .tabbar, .topbar, .settings, .theatre, .overlay, .arcade, .demo-stage, .recap-card, .cw-wrap, .cw-grid, .glossary, [data-nolisten]';
export function decorate(root) {
  root.querySelectorAll('.card, .spark, .story-slide').forEach(el => {
    if (el.tagName === 'A' || el.matches('.tile, .door, .stat') || el.closest(SKIP)) return;
    if (el.querySelector('.ra-btn, .listen-bar, .bit-side') || el.querySelector(':scope .card')) return;
    if (contentText(el).length < 90) return;
    el.classList.add('ra-host');
    el.prepend(withVoice(readAloudButton(() => contentText(el))));
  });
}

// Content appears later too (case reveals, loaded cards), so keep it up to date.
export function watchReadAloud(main) {
  let timer = 0;
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(() => decorate(main), 350); }).observe(main, { childList: true, subtree: true });
}
