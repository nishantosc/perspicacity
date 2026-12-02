// Listen mode: reads a page's text aloud with the device's built-in voices (Web Speech API).
import { h, icon, toast } from './util.js';
import { store } from './store.js';

const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
export const canSpeak = () => !!synth && typeof SpeechSynthesisUtterance !== 'undefined';

// Make written text sound natural when spoken.
const SAY = [
  [/→|->/g, ' to '], [/←/g, ' from '], [/×/g, ' times '], [/≈|~/g, ' about '], [/≥/g, ' at least '], [/≤/g, ' at most '],
  [/\be\.g\./gi, 'for example'], [/\bi\.e\./gi, 'that is'], [/\bvs\.?\b/gi, 'versus'], [/\betc\./gi, 'and so on'],
  [/&/g, ' and '], [/[`*_#]/g, ''], [/\s*·\s*/g, '. '], [/\$(\d)/g, '$1 dollars '], [/\s+/g, ' '],
];
export const speakable = t => SAY.reduce((s, [re, rep]) => s.replace(re, rep), t).trim();

export function voices() { return canSpeak() ? synth.getVoices().filter(v => /^en/i.test(v.lang)) : []; }
function pickVoice() {
  const want = store.get().settings.voice, vs = voices();
  return vs.find(v => v.name === want) || vs.find(v => /en-IN/i.test(v.lang) && /natural|online|google/i.test(v.name))
    || vs.find(v => /natural|online/i.test(v.name)) || vs.find(v => /en-(GB|US)/i.test(v.lang)) || vs[0] || null;
}

let current = null; // the active player, so only one reads at a time
export function stopSpeaking() { if (current) current.stop(); else synth?.cancel(); }

// A player bar for a container. Reads h1–h3, p and li elements that are visible,
// skipping quizzes, buttons and anything marked data-nolisten.
export function listenBar(getRoot, { label = 'Listen', onStart } = {}) {
  if (!canSpeak()) return h('div');
  let blocks = [], i = 0, playing = false;
  const rate = () => store.get().settings.rate || 1;
  const btnPlay = h('button', { class: 'btn small primary', 'aria-label': 'Play' }, icon('player-play'), label);
  const btnBack = h('button', { class: 'btn small', 'aria-label': 'Previous paragraph' }, icon('player-skip-back'));
  const btnNext = h('button', { class: 'btn small', 'aria-label': 'Next paragraph' }, icon('player-skip-forward'));
  const btnStop = h('button', { class: 'btn small', 'aria-label': 'Stop' }, icon('player-stop'));
  const speed = h('button', { class: 'btn small', 'aria-label': 'Reading speed' }, `${rate()}×`);
  const pos = h('span', { class: 'muted small' });
  const bar = h('div', { class: 'listen-bar', role: 'region', 'aria-label': 'Read aloud' }, btnPlay, btnBack, btnNext, btnStop, speed, pos);

  const collect = () => {
    const root = getRoot();
    return [...root.querySelectorAll('h1, h2, h3, p, li, .clue, .say')].filter(el =>
      el.offsetParent !== null && (el.classList.contains('say') || !el.closest('.quiz, .listen-bar, button, [data-nolisten], .opts, .video-meta, textarea, label, .say')) && speakable(el.textContent).length > 1);
  };
  const mark = el => { document.querySelectorAll('.speaking').forEach(e => e.classList.remove('speaking')); if (el) { el.classList.add('speaking'); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } };
  const refresh = () => {
    btnPlay.replaceChildren(icon(playing ? 'player-pause' : 'player-play'), playing ? 'Pause' : (i > 0 ? 'Resume' : label));
    btnPlay.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    pos.textContent = blocks.length ? `${Math.min(i + 1, blocks.length)} / ${blocks.length}` : '';
  };
  // Chrome cuts long utterances short, so each paragraph is spoken in sentence-sized chunks.
  const chunks = text => (text.match(/[^.!?;:]+[.!?;:]*\s*/g) || [text]).reduce((acc, part) => {
    if (acc.length && (acc[acc.length - 1] + part).length < 220) acc[acc.length - 1] += part; else acc.push(part);
    return acc;
  }, []).map(x => x.trim()).filter(Boolean);
  let token = 0, lastEl = null;
  function speakFrom(k) {
    synth.cancel();
    const my = ++token;
    if (k >= blocks.length) {
      const fresh = collect();                     // content may have appeared (e.g. a case's reveal)
      const at = fresh.indexOf(blocks[blocks.length - 1]);
      if (at >= 0 && fresh.length > at + 1) { blocks = fresh; k = at + 1; }
      else { playing = false; lastEl = blocks[blocks.length - 1]; i = 0; mark(null); refresh(); return; }
    }
    i = k; const el = blocks[i]; mark(el);
    const prefix = el.dataset.say ? el.dataset.say + '. ' : '';
    const parts = chunks(prefix + speakable(el.textContent));
    const v = pickVoice();
    parts.forEach((t, j) => {
      const u = new SpeechSynthesisUtterance(t);
      if (v) { u.voice = v; u.lang = v.lang; }
      u.rate = rate();
      if (j === parts.length - 1) u.onend = () => { if (playing && my === token) speakFrom(i + 1); };
      u.onerror = e => { if (my === token && e.error !== 'interrupted' && e.error !== 'canceled') { playing = false; refresh(); toast('Speech stopped: ' + e.error); } };
      synth.speak(u);
    });
    refresh();
  }
  const player = {
    stop() { playing = false; synth.cancel(); i = 0; mark(null); refresh(); if (current === player) current = null; },
  };
  btnPlay.onclick = () => {
    if (playing) { playing = false; synth.cancel(); refresh(); return; }
    if (current && current !== player) current.stop();
    onStart?.();
    store.update(s => { s.stats ||= {}; s.stats.listens = (s.stats.listens || 0) + 1; });
    current = player; blocks = collect(); playing = true;
    if (!blocks.length) { playing = false; toast('Nothing to read here yet'); return; }
    // Finished earlier and new text has appeared since (e.g. a case's reveal)? Continue from there.
    const after = lastEl ? blocks.indexOf(lastEl) : -1;
    lastEl = null;
    if (after >= 0 && after < blocks.length - 1) speakFrom(after + 1);
    else speakFrom(Math.min(i, blocks.length - 1));
  };
  btnNext.onclick = () => { if (!blocks.length) blocks = collect(); if (playing) speakFrom(i + 1); else { i = Math.min(i + 1, blocks.length - 1); mark(blocks[i]); refresh(); } };
  btnBack.onclick = () => { if (!blocks.length) blocks = collect(); if (playing) speakFrom(Math.max(0, i - 1)); else { i = Math.max(0, i - 1); mark(blocks[i]); refresh(); } };
  btnStop.onclick = () => player.stop();
  const RATES = [0.8, 1, 1.15, 1.3, 1.5, 1.75];
  speed.onclick = () => {
    const r = RATES[(RATES.indexOf(rate()) + 1) % RATES.length] || 1;
    store.update(s => { s.settings.rate = r; }); speed.textContent = `${r}×`;
    if (playing) speakFrom(i);
  };
  // Laptop keyboard: L play/pause, J previous, K next (ignored while typing).
  const onKey = e => {
    if (!bar.isConnected) { document.removeEventListener('keydown', onKey); return; }
    if (e.target.closest && e.target.closest('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'l') { e.preventDefault(); btnPlay.click(); } else if (k === 'k') btnNext.click(); else if (k === 'j') btnBack.click();
  };
  document.addEventListener('keydown', onKey);
  bar.title = 'Keyboard: L play/pause, J previous, K next';
  refresh();
  return bar;
}

// Read one short piece of text (used on flashcards).
export function speakOnce(text) {
  if (!canSpeak()) return;
  stopSpeaking();
  const u = new SpeechSynthesisUtterance(speakable(text));
  const v = pickVoice(); if (v) { u.voice = v; u.lang = v.lang; }
  u.rate = store.get().settings.rate || 1;
  synth.speak(u);
}
