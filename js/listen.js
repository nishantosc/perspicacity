// Listen mode: reads a page's text aloud with the device's built-in voices (Web Speech API).
import { h, icon, toast } from './util.js';
import { store } from './store.js';
import { voiceChip } from './voicepick.js';
import { keepAwake } from './keepawake.js';
import { geminiSpeak, geminiStop, geminiVoiceReady, geminiPause, geminiResume, setGeminiSpeed, geminiPrefetch } from './gemini-voice.js';
import { nowPlaying, playState, clearNowPlaying } from './nowplaying.js';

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
export const engine = () => (['auto', 'gemini'].includes(store.get().settings.voiceEngine) && geminiVoiceReady()) ? 'gemini' : 'device';
// The reader currently speaking via readText (drives the floating mini-player).
let reader = null;
const emit = () => {
  keepAwake('reader', !!reader && !reader.paused);
  if (reader) nowPlaying('reader', { title: reader.title || reader.label, album: reader.album, playing: !reader.paused,
    actions: { play: () => resumeReading(), pause: () => pauseReading(), stop: () => stopReading(), next: reader.next || null, prev: reader.prev || null } });
  else clearNowPlaying('reader');
  window.dispatchEvent(new Event('readstate'));
};
export const readerState = () => reader ? { active: true, paused: reader.paused, label: reader.label, rate: store.get().settings.rate || 1, next: reader.next, prev: reader.prev } : { active: false };
export const pauseReading = () => reader?.pause();
export const resumeReading = () => reader?.resume();
export const stopReading = () => reader?.stop();
export function setReadRate(r) { store.update(x => { x.settings.rate = r; }); reader?.rate(r); emit(); }
export function stopAll() { synth?.cancel(); geminiStop(); if (reader) { reader = null; emit(); } }

let current = null; // the active player, so only one reads at a time
export function stopSpeaking() { if (current) current.stop(); else stopAll(); }

// Sleep timer: stop whatever is reading after a set time (also counted while the screen is locked).
let sleepT = 0, sleepAt = 0;
export const sleepLeft = () => sleepAt ? Math.max(0, Math.ceil((sleepAt - Date.now()) / 60000)) : 0;
export function setSleep(min) {
  clearTimeout(sleepT); sleepAt = min ? Date.now() + min * 60000 : 0;
  if (min) sleepT = setTimeout(() => { sleepAt = 0; if (reader) reader.stop(); stopSpeaking(); toast('Sleep timer: reading stopped'); window.dispatchEvent(new Event('sleepchange')); }, min * 60000);
  window.dispatchEvent(new Event('sleepchange'));
}

// Studio voice: fetch the start of a text ahead of time so the next item starts without a pause.
const packText = (clean, max) => clean.split(/(?<=[.!?]) +/).reduce((acc, x) => { if (acc.length && (acc[acc.length - 1] + ' ' + x).length < max) acc[acc.length - 1] += ' ' + x; else acc.push(x); return acc; }, []);
export function prefetchSpeech(text, n = 2) {
  if (engine() !== 'gemini') return;
  const clean = speakable(text || ''); if (clean) geminiPrefetch(packText(clean, 700).slice(0, n), store.get().settings.geminiVoice || 'Kore');
}

// A player bar for a container. Reads h1–h3, p and li elements that are visible,
// skipping quizzes, buttons and anything marked data-nolisten.
export function listenBar(getRoot, { label = 'Listen', onStart } = {}) {
  if (!canSpeak() && !geminiVoiceReady()) return h('div');
  let blocks = [], i = 0, playing = false;
  const rate = () => store.get().settings.rate || 1;
  const btnPlay = h('button', { class: 'btn small primary', 'aria-label': 'Play' }, icon('player-play'), label);
  const btnBack = h('button', { class: 'btn small', 'aria-label': 'Previous paragraph' }, icon('player-skip-back'));
  const btnNext = h('button', { class: 'btn small', 'aria-label': 'Next paragraph' }, icon('player-skip-forward'));
  const btnStop = h('button', { class: 'btn small', 'aria-label': 'Stop' }, icon('player-stop'));
  const speed = h('button', { class: 'btn small', 'aria-label': 'Reading speed' }, `${rate()}×`);
  const pos = h('span', { class: 'muted small' });
  const help = h('a', { class: 'btn small ghost', href: '#/voice', 'aria-label': 'Voice help and test', title: 'No sound? Run the voice test' }, icon('tool'));
  // On phones the bar keeps only play, back, next and the voice button (which opens speed, sleep and voices);
  // stop, speed, help and position hide (CSS), and the mini-player has the rest.
  btnStop.classList.add('lb-wide'); speed.classList.add('lb-wide'); help.classList.add('lb-wide'); pos.classList.add('lb-wide');
  const bar = h('div', { class: 'listen-bar', role: 'region', 'aria-label': 'Read aloud' }, btnPlay, btnBack, btnNext, btnStop, speed, voiceChip({ cls: 'btn small lb-voice' }), help, pos);
  // When it sticks to the top of the screen, it gets a soft fade below so text slides under it.
  let stuckRaf = 0;
  const onStuck = () => {
    if (stuckRaf) return;
    stuckRaf = requestAnimationFrame(() => {
      stuckRaf = 0;
      if (!bar.isConnected) { removeEventListener('scroll', onStuck); return; }
      const top = parseFloat(getComputedStyle(bar).top) || 0, r = bar.getBoundingClientRect();
      bar.classList.toggle('stuck', r.top <= top + 0.5 && window.scrollY > 40);
    });
  };
  addEventListener('scroll', onStuck, { passive: true });

  const collect = () => {
    const root = getRoot();
    return [...root.querySelectorAll('h1, h2, h3, p, li, .clue, .say')].filter(el =>
      el.offsetParent !== null && (el.classList.contains('say') || !el.closest('.quiz, .listen-bar, button, [data-nolisten], .opts, .video-meta, textarea, label, .say')) && speakable(el.textContent).length > 1);
  };
  const mark = el => { document.querySelectorAll('.speaking').forEach(e => e.classList.remove('speaking')); if (el) { el.classList.add('speaking'); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } };
  const awakeId = Symbol('bar');
  const refresh = () => {
    keepAwake(awakeId, playing, () => bar.isConnected);
    if (playing) nowPlaying(awakeId, { title: speakable(blocks[i]?.textContent || label).slice(0, 90), album: label, playing: true,
      actions: { play: () => { if (!playing) btnPlay.click(); }, pause: () => { if (playing) btnPlay.click(); }, stop: () => player.stop(), next: () => btnNext.click(), prev: () => btnBack.click() } });
    else if (i > 0) playState(awakeId, false); else clearNowPlaying(awakeId);
    btnPlay.replaceChildren(icon(playing ? 'player-pause' : 'player-play'), playing ? 'Pause' : (i > 0 ? 'Resume' : label));
    btnPlay.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    pos.textContent = blocks.length ? `${Math.min(i + 1, blocks.length)} / ${blocks.length}${engine() === 'gemini' ? ' · Gemini voice' : ''}` : '';
  };
  // Chrome cuts long utterances short, so each paragraph is spoken in sentence-sized chunks.
  const chunks = text => (text.match(/[^.!?;:]+[.!?;:]*\s*/g) || [text]).reduce((acc, part) => {
    if (acc.length && (acc[acc.length - 1] + part).length < 220) acc[acc.length - 1] += part; else acc.push(part);
    return acc;
  }, []).map(x => x.trim()).filter(Boolean);
  let token = 0, lastEl = null;
  // Device voice: every remaining paragraph is queued up front, so the browser keeps reading without
  // any timers (phones block speech that is started from a timer). If nothing starts within 3 seconds,
  // it retries once with the browser's default voice, then says so.
  function speakDevice(from, my, forceDefault) {
    if (my !== token) return;
    const v = forceDefault ? null : pickVoice();
    let started = false;
    for (let b = from; b < blocks.length; b++) {
      const el2 = blocks[b];
      const ps = chunks((el2.dataset.say ? el2.dataset.say + '. ' : '') + speakable(el2.textContent));
      ps.forEach((t, j) => {
        const u = new SpeechSynthesisUtterance(t);
        if (v) u.voice = v;
        u.lang = v?.lang || 'en-US';
        u.rate = rate(); u.pitch = 1;
        u.onstart = () => { started = true; if (j === 0 && my === token) { i = b; mark(el2); refresh(); } };
        if (b === blocks.length - 1 && j === ps.length - 1) u.onend = () => { if (playing && my === token) setTimeout(() => { if (playing && my === token) speakFrom(blocks.length); }, 200); };
        u.onerror = e => { if (my === token && e.error !== 'interrupted' && e.error !== 'canceled') { started = true; playing = false; refresh(); toast(e.error === 'not-allowed' ? 'Your browser blocked sound. Tap Listen again.' : 'Speech stopped: ' + e.error); } };
        synth.speak(u);
      });
    }
    setTimeout(() => {
      if (started || my !== token || !playing) return;
      if (!forceDefault) { synth.cancel(); setTimeout(() => speakDevice(from, my, true), 120); }
      else { playing = false; refresh(); toast('No sound came out. Check the volume and silent mode, or try another browser.'); }
    }, 3000);
  }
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
    const pref = store.get().settings.voiceEngine;
    if ((pref === 'auto' || pref === 'gemini') && geminiVoiceReady()) {
      const nb = blocks[i + 1]; if (nb) geminiPrefetch(chunks(speakable(nb.textContent)).slice(0, 2), store.get().settings.geminiVoice || 'Kore');
      geminiSpeak(parts, { voice: store.get().settings.geminiVoice || 'Kore', speed: rate(), onEnd: nextBlock,
        onError: e => { if (my !== token || !playing) return; toast('Gemini voice failed (' + (e.message || e) + '). Using your device voice for now.'); speakDevice(i, my, false); } });
      refresh();
      return;
    }
    if (!canSpeak()) { playing = false; refresh(); toast('This browser cannot read aloud.'); return; }
    refresh();
    setTimeout(() => { if (synth.paused) synth.resume(); speakDevice(i, my, false); }, 80); // a short gap after cancel keeps Chrome reliable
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

// ---- Read any piece of text aloud (learning aid): Gemini voice first, device voice as the fallback ----
let readToken = 0;
export function readText(text, { onStart, onEnd, label: title, album, next, prev } = {}) {
  stopSpeaking();
  const my = ++readToken;
  const clean = speakable(text || '');
  const finish = () => { if (my !== readToken) return; reader = null; emit(); onEnd?.('done'); };
  if (!clean) { finish(); return () => { }; }
  const sentences = clean.split(/(?<=[.!?]) +/);
  const pack = max => sentences.reduce((acc, x) => { if (acc.length && (acc[acc.length - 1] + ' ' + x).length < max) acc[acc.length - 1] += ' ' + x; else acc.push(x); return acc; }, []);
  const settings = store.get().settings;
  const label = title || (clean.length > 46 ? clean.slice(0, 46) + '…' : clean);
  const extra = { title: title || clean.slice(0, 90), album, next, prev };
  const hardStop = () => { readToken++; stopAll(); onEnd?.('stop'); };
  const device = forceDefault => {
    if (!canSpeak()) { toast('This browser cannot read aloud.'); finish(); return; }
    const parts = pack(200), v = forceDefault ? null : pickVoice();
    let idx = 0, started = false;
    const queue = from => {
      synth.cancel();
      setTimeout(() => {
        if (my !== readToken) return;
        if (synth.paused) synth.resume();
        parts.slice(from).forEach((t, k) => {
          const j = from + k, u = new SpeechSynthesisUtterance(t);
          if (v) u.voice = v;
          u.lang = v?.lang || 'en-US'; u.rate = store.get().settings.rate || 1;
          u.onstart = () => { started = true; idx = j; };
          if (j === parts.length - 1) u.onend = finish;
          u.onerror = e => { if (e.error !== 'interrupted' && e.error !== 'canceled') { started = true; toast('Speech stopped: ' + e.error); finish(); } };
          synth.speak(u);
        });
      }, 80);
    };
    reader = { label, ...extra, paused: false,
      pause() { synth.pause(); this.paused = true; emit(); },
      resume() { synth.resume(); this.paused = false; emit(); },
      stop: hardStop,
      rate() { this.paused = false; queue(idx); } };
    emit(); onStart?.(); queue(0);
    setTimeout(() => {
      if (started || my !== readToken || reader?.paused) return;
      if (!forceDefault) { synth.cancel(); setTimeout(() => device(true), 120); }
      else { toast('No sound came out. Check the volume and silent mode.'); finish(); }
    }, 3000);
  };
  // After Gemini voice fails (every key busy), the device voice reads for 10 minutes instead of failing on every card.
  const geminiResting = +(localStorage.getItem('pp.gemini.voiceRest') || 0) > Date.now();
  if (['auto', 'gemini'].includes(settings.voiceEngine) && geminiVoiceReady() && !geminiResting) {
    reader = { label, ...extra, paused: false,
      pause() { geminiPause(); this.paused = true; emit(); },
      resume() { geminiResume(); this.paused = false; emit(); },
      stop: hardStop,
      rate(r) { setGeminiSpeed(r); } };
    emit(); onStart?.();
    geminiSpeak(pack(700), { voice: settings.geminiVoice || 'Kore', speed: settings.rate || 1, onEnd: finish,
      onError: e => { if (my !== readToken) return; localStorage.setItem('pp.gemini.voiceRest', String(Date.now() + 10 * 60e3)); toast('Gemini voice is busy (' + (e.message || e) + '). Using your device voice for the next 10 minutes.'); device(false); } });
  } else device(false);
  return hardStop;
}
export function speakOnce(text) { readText(text); }
