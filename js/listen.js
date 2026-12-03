// Listen mode: reads a page's text aloud with the device's built-in voices (Web Speech API).
import { h, icon, toast } from './util.js';
import { store } from './store.js';
import { loadStudio, studioSpeak, studioStop, studioReady, studioSupported } from './studio-voice.js';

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
// Rank device voices: modern neural/online voices first, old robotic desktop voices last.
export function voiceScore(v) {
  const n = v.name;
  let s = 0;
  if (/natural|neural/i.test(n)) s += 60;
  if (/online/i.test(n)) s += 30;
  if (/premium|enhanced|siri/i.test(n)) s += 45;
  if (/google/i.test(n)) s += 55; // Chrome's online Google voices: the most natural free option in Chromium
  if (/google (uk|us) english/i.test(n)) s += 5;
  if (/samantha|ava|allison|serena|daniel|karen|moira|rishi|veena/i.test(n)) s += 15;
  if (/desktop|espeak|zira|david|mark|hazel|george|susan/i.test(n) && !/natural|online/i.test(n)) s -= 40;
  if (/en-(IN|GB|US|AU)/i.test(v.lang)) s += 6;
  if (/en-IN/i.test(v.lang)) s += 4;
  return s;
}
export const rankedVoices = () => voices().slice().sort((a, b) => voiceScore(b) - voiceScore(a));
function pickVoice() {
  const want = store.get().settings.voice;
  return voices().find(v => v.name === want) || rankedVoices()[0] || null;
}
export const engine = () => (store.get().settings.voiceEngine === 'studio' && studioSupported()) ? 'studio' : 'device';
export function stopAll() { synth?.cancel(); studioStop(); }

let current = null; // the active player, so only one reads at a time
export function stopSpeaking() { if (current) current.stop(); else stopAll(); }

// A player bar for a container. Reads h1–h3, p and li elements that are visible,
// skipping quizzes, buttons and anything marked data-nolisten.
export function listenBar(getRoot, { label = 'Listen', onStart } = {}) {
  if (!canSpeak() && !studioSupported()) return h('div');
  let blocks = [], i = 0, playing = false;
  const rate = () => store.get().settings.rate || 1;
  const btnPlay = h('button', { class: 'btn small primary', 'aria-label': 'Play' }, icon('player-play'), label);
  const btnBack = h('button', { class: 'btn small', 'aria-label': 'Previous paragraph' }, icon('player-skip-back'));
  const btnNext = h('button', { class: 'btn small', 'aria-label': 'Next paragraph' }, icon('player-skip-forward'));
  const btnStop = h('button', { class: 'btn small', 'aria-label': 'Stop' }, icon('player-stop'));
  const speed = h('button', { class: 'btn small', 'aria-label': 'Reading speed' }, `${rate()}×`);
  const pos = h('span', { class: 'muted small' });
  const upgrade = h('button', { class: 'btn small studio-btn', title: 'A natural-sounding neural voice that runs on your device (one-time download, about 90 MB)' }, icon('sparkles'), 'Studio voice');
  upgrade.hidden = true; // Studio voice stays available in Settings
  upgrade.onclick = () => { store.update(s => { s.settings.voiceEngine = 'studio'; }); upgrade.hidden = true; if (playing) speakFrom(i); else btnPlay.click(); };
  const bar = h('div', { class: 'listen-bar', role: 'region', 'aria-label': 'Read aloud' }, btnPlay, btnBack, btnNext, btnStop, speed, upgrade, pos);

  const collect = () => {
    const root = getRoot();
    return [...root.querySelectorAll('h1, h2, h3, p, li, .clue, .say')].filter(el =>
      el.offsetParent !== null && (el.classList.contains('say') || !el.closest('.quiz, .listen-bar, button, [data-nolisten], .opts, .video-meta, textarea, label, .say')) && speakable(el.textContent).length > 1);
  };
  const mark = el => { document.querySelectorAll('.speaking').forEach(e => e.classList.remove('speaking')); if (el) { el.classList.add('speaking'); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } };
  const refresh = () => {
    btnPlay.replaceChildren(icon(playing ? 'player-pause' : 'player-play'), playing ? 'Pause' : (i > 0 ? 'Resume' : label));
    btnPlay.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    pos.textContent = blocks.length ? `${Math.min(i + 1, blocks.length)} / ${blocks.length}${engine() === 'studio' ? ' · studio' : ''}` : '';
  };
  // Chrome cuts long utterances short, so each paragraph is spoken in sentence-sized chunks.
  const chunks = text => (text.match(/[^.!?;:]+[.!?;:]*\s*/g) || [text]).reduce((acc, part) => {
    if (acc.length && (acc[acc.length - 1] + part).length < 220) acc[acc.length - 1] += part; else acc.push(part);
    return acc;
  }, []).map(x => x.trim()).filter(Boolean);
  let token = 0, lastEl = null;
  function speakFrom(k) {
    stopAll();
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
    const nextBlock = () => { if (playing && my === token) setTimeout(() => { if (playing && my === token) speakFrom(i + 1); }, /^H/.test(el.tagName) ? 450 : 220); };
    if (engine() === 'studio') {
      if (!studioReady()) pos.textContent = 'Preparing studio voice…';
      loadStudio(pct => { if (my === token) pos.textContent = `Downloading studio voice ${pct}% (one time only)`; })
        .then(() => { if (my !== token) return; refresh(); studioSpeak(parts, { voice: store.get().settings.studioVoice || 'af_heart', speed: rate(), onEnd: nextBlock,
          onError: e => { toast('Switched to your device voice: ' + (e.message || e) + '. Tip: Microsoft Edge has natural-sounding voices.'); store.update(s => { s.settings.voiceEngine = 'device'; }); if (playing && my === token) speakFrom(i); } }); })
        .catch(e => { if (my !== token) return; toast('Could not load the studio voice (' + (e.message || 'network') + '). Using your device voice.'); store.update(s => { s.settings.voiceEngine = 'device'; }); speakFrom(i); });
      refresh();
      return;
    }
    const v = pickVoice();
    if (synth.paused) synth.resume(); // some browsers pause speech after a cancel
    parts.forEach((t, j) => {
      const u = new SpeechSynthesisUtterance(t);
      if (v) u.voice = v;
      u.lang = v?.lang || 'en-US'; // still speaks, with the browser's default voice, when the list is empty
      u.rate = rate();
      u.pitch = 1; if (j === parts.length - 1) u.onend = nextBlock;
      u.onerror = e => { if (my === token && e.error !== 'interrupted' && e.error !== 'canceled') { playing = false; refresh(); toast('Speech stopped: ' + e.error); } };
      synth.speak(u);
    });
    refresh();
  }
  const player = {
    stop() { playing = false; stopAll(); i = 0; mark(null); refresh(); if (current === player) current = null; },
  };
  btnPlay.onclick = () => {
    if (playing) { playing = false; token++; stopAll(); refresh(); return; }
    if (current && current !== player) current.stop();
    onStart?.();
    store.update(s => { s.stats ||= {}; s.stats.listens = (s.stats.listens || 0) + 1; });
    if (engine() === 'device' && !store.get().settings.voiceTipShown && !rankedVoices().some(v => voiceScore(v) >= 40)) {
      store.update(s => { s.settings.voiceTipShown = true; });
      toast(/Edg\//.test(navigator.userAgent) ? 'Tip: pick an Online (Natural) voice in Settings for the best sound.' : 'Tip: open this site in Microsoft Edge for free, natural-sounding voices.');
    }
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
  stopSpeaking();
  if (engine() === 'studio') { studioSpeak([speakable(text)], { voice: store.get().settings.studioVoice || 'af_heart', speed: store.get().settings.rate || 1, onError: () => { } }); return; }
  if (!canSpeak()) return;
  const u = new SpeechSynthesisUtterance(speakable(text));
  const v = pickVoice(); if (v) { u.voice = v; u.lang = v.lang; }
  u.rate = store.get().settings.rate || 1;
  synth.speak(u);
}
