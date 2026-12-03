// Voice test page (#/voice): shows exactly what this browser does when asked to make sound.
import { h, icon, toast } from '../util.js';
import { loadStudio, studioSpeak, studioSupported } from '../studio-voice.js';
import { geminiSpeak, geminiVoiceReady } from '../gemini-voice.js';
import { geminiKey, listModels, ttsModels } from '../ai.js';

export async function voiceTestView(root) {
  const synth = window.speechSynthesis;
  const log = h('pre', { class: 'small mono vt-log', 'aria-live': 'polite' });
  const say = m => { log.append(`${new Date().toLocaleTimeString()}  ${m}\n`); log.scrollTop = log.scrollHeight; };

  root.append(
    h('a', { class: 'back', href: '#/settings' }, icon('arrow-left'), 'Settings'),
    h('h1', {}, 'Voice test'),
    h('p', { class: 'muted' }, 'Run the steps in order and read the log. If you still hear nothing, tap Copy log and send it to me.'));

  // 1. A plain beep: proves whether this tab can make any sound at all.
  const beep = async () => {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      const ac = new AC(); await ac.resume();
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = 440; g.gain.value = 0.2; o.connect(g); g.connect(ac.destination);
      o.start(); say(`beep playing (audio state: ${ac.state}). You should hear a tone for half a second.`);
      setTimeout(() => { o.stop(); ac.close(); say('beep finished'); }, 500);
    } catch (e) { say('BEEP FAILED: ' + e.message); }
  };

  // 2. Browser voices
  const speak = voice => {
    if (!synth) return say('This browser has no speech engine (speechSynthesis missing).');
    synth.cancel();
    setTimeout(() => {
      const u = new SpeechSynthesisUtterance('Hello. This is a voice test. Can you hear me?');
      if (voice) u.voice = voice; u.lang = voice?.lang || 'en-US';
      u.onstart = () => say('  start'); u.onend = () => say('  end'); u.onerror = e => say('  ERROR: ' + e.error);
      synth.speak(u); say(`speak() called with voice: ${voice?.name || 'browser default'}`);
      setTimeout(() => say(`  after 1.5s: speaking=${synth.speaking} pending=${synth.pending} paused=${synth.paused}`), 1500);
    }, 80);
  };
  const select = h('select', { 'aria-label': 'Voice' });
  const fill = () => { const vs = synth?.getVoices() || []; select.replaceChildren(...vs.map((v, i) => h('option', { value: i }, `${v.name} (${v.lang}${v.localService ? ', on device' : ', online'})`))); return vs; };
  let voices = fill();
  if (synth) synth.onvoiceschanged = () => { voices = fill(); say(`voices loaded: ${voices.length}`); };

  // 3. Studio voice
  const studio = async () => {
    if (!studioSupported()) return say('Studio voice is not supported in this browser.');
    say('Loading studio voice (about 90 MB the first time)…');
    let last = -10;
    try {
      await loadStudio(p => { if (p - last >= 10) { last = p; say(`  downloading ${p}%`); } });
      say('Studio voice loaded. Speaking…');
      studioSpeak(['Hello. This is the studio voice. Can you hear me?'], { voice: 'af_heart', speed: 1, onEnd: () => say('  studio finished'), onError: e => say('  STUDIO ERROR: ' + (e.message || e)) });
    } catch (e) { say('STUDIO FAILED: ' + (e.message || e)); }
  };

  // Gemini voice
  const gem = async () => {
    if (!geminiKey()) return say('No Gemini key saved. Open the Ask Gemini panel and press Save & test first.');
    try { say('Asking Google which speech models your key can use…'); await listModels(); } catch (e) { say('  could not list models: ' + e.message); }
    say(`  speech models found: ${ttsModels().length ? ttsModels().join(', ') : 'none'}`);
    if (!geminiVoiceReady()) return say('Your key lists no Gemini speech model, so the device voice will be used.');
    say('Generating speech…');
    geminiSpeak(['Hello. This is the Gemini voice. Can you hear me?'], { voice: 'Kore', speed: 1, onEnd: () => say('  Gemini voice finished'), onError: e => say('  GEMINI VOICE ERROR: ' + (e.message || e)) });
  };

  root.append(
    h('div', { class: 'card stack' },
      h('h3', {}, '1. Beep'), h('p', { class: 'small muted' }, 'If you hear nothing here, the tab or device is muted. Check the browser tab for a speaker icon, system volume, silent mode and Bluetooth output.'),
      h('button', { class: 'btn primary', onclick: beep }, icon('volume'), 'Play a beep')),
    h('div', { class: 'card stack' },
      h('h3', {}, '2. Device voice'), select,
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', onclick: () => speak(voices[+select.value]) }, 'Speak with this voice'),
        h('button', { class: 'btn', onclick: () => speak(null) }, 'Speak with default'))),
    h('div', { class: 'card stack' },
      h('h3', {}, '3. Gemini voice (natural)'), h('p', { class: 'small muted' }, 'Uses your Gemini key. No download, works on any device.'),
      h('button', { class: 'btn primary', onclick: gem }, 'Test Gemini voice')),
    h('div', { class: 'card stack' },
      h('h3', {}, '4. Studio voice (slow on many devices)'), h('p', { class: 'small muted' }, 'Downloads a neural voice the first time, then speaks.'),
      h('button', { class: 'btn primary', onclick: studio }, 'Test studio voice')),
    h('div', { class: 'card stack' },
      h('div', { class: 'row between' }, h('h3', {}, 'Log'), h('button', { class: 'btn small', onclick: () => navigator.clipboard?.writeText(log.textContent).then(() => toast('Log copied')) }, 'Copy log')),
      log));

  say(`browser: ${navigator.userAgent}`);
  say(`speech engine: ${synth ? 'present' : 'MISSING'}, AudioContext: ${window.AudioContext || window.webkitAudioContext ? 'present' : 'MISSING'}, studio supported: ${studioSupported()}`);
  setTimeout(() => { voices = fill(); say(`device voices found: ${voices.length}${voices.length ? ' (' + voices.filter(v => v.localService).length + ' on device)' : ''}`); }, 1500);
}
