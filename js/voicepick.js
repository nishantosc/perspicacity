// Voice picker: choose the reading voice from any read-aloud control.
// Studio voices are Gemini's natural voices (through your own key); device voices are built into the browser.
// One choice applies everywhere: Bits, papers, cases, labs, Reels and the mini-player.
import { h, icon, toast } from './util.js';
import { store } from './store.js';
import { rankedVoices, voiceScore, engine, readText, stopSpeaking, canSpeak, sleepLeft, setSleep } from './listen.js';
import { GEMINI_VOICES, geminiVoiceReady } from './gemini-voice.js';
import { openGeminiSheet } from './ai.js';
import { recheckAwake } from './keepawake.js';

const short = n => n.replace(/^(Microsoft|Google)\s+/i, '').replace(/\s*\(.*$/, '').replace(/\s+Online.*$/i, '').replace(/\s*-\s*English.*$/i, '').trim();

// What is reading right now, in a word or two.
export function voiceName() {
  const s = store.get().settings;
  if (engine() === 'gemini') return s.geminiVoice || 'Kore';
  const v = rankedVoices().find(x => x.name === s.voice) || rankedVoices()[0];
  return v ? short(v.name) : 'Voice';
}

const changed = () => window.dispatchEvent(new Event('voicechange'));
const SAMPLE = name => `Hi, I'm ${name}. This is how I'll read to you.`;

function choose(kind, id) {
  stopSpeaking();
  store.update(s => {
    if (kind === 'studio') { s.settings.voiceEngine = 'auto'; s.settings.geminiVoice = id; }
    else { s.settings.voiceEngine = 'device'; s.settings.voice = id; }
  });
  changed();
}

// A small chip that names the current voice and opens the picker.
export function voiceChip({ cls = 'btn ghost small', compact = false } = {}) {
  const b = h('button', { type: 'button', class: cls + ' voice-chip', 'aria-label': 'Choose reading voice', title: 'Choose voice' });
  const draw = () => {
    if (!b.isConnected && b.dataset.drawn) { window.removeEventListener('voicechange', draw); return; }
    b.dataset.drawn = '1';
    b.replaceChildren(icon('microphone-2'), compact ? '' : h('span', { class: 'voice-chip-name' }, voiceName()));
    b.classList.toggle('studio', engine() === 'gemini');
  };
  b.onclick = e => { e.preventDefault(); e.stopPropagation(); openVoicePicker(); };
  window.addEventListener('voicechange', draw);
  draw();
  return b;
}

// A read-aloud button with its voice chip beside it.
export function withVoice(btn) { return h('span', { class: 'ra-group' }, btn, voiceChip({ cls: 'btn ghost small ra-voice', compact: true })); }

let openSheet = null;
export function openVoicePicker() {
  openSheet?.();
  const s = store.get().settings;
  const ready = geminiVoiceReady();
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey); window.removeEventListener('voicechange', redraw); openSheet = null; };
  const onKey = e => { if (e.key === 'Escape') close(); };
  const list = h('div', { class: 'vp-list' });
  const row = (kind, id, title, sub, on, badge) => {
    const b = h('button', { type: 'button', class: 'vp-row' + (on ? ' on' : ''), role: 'radio', 'aria-checked': String(on) },
      h('span', { class: 'vp-dot' }), h('span', { class: 'vp-txt' }, h('b', {}, title), sub ? h('small', {}, sub) : ''), badge ? h('span', { class: 'vp-badge' }, badge) : '', icon('player-play'));
    b.onclick = () => {
      if (kind === 'studio' && !ready) { close(); toast('Studio voices use your free Gemini key. Connect it, then pick a voice.'); openGeminiSheet('', 'Connect Gemini'); return; }
      choose(kind, id);
      readText(SAMPLE(kind === 'studio' ? id : short(title)));
    };
    return b;
  };
  function redraw() {
    const st = store.get().settings, studio = engine() === 'gemini';
    const dev = rankedVoices().slice(0, 10);
    const devOn = v => !studio && (st.voice ? st.voice === v.name : v === dev[0]);
    list.replaceChildren(
      h('div', { class: 'vp-head' }, icon('sparkles'), 'Studio voices', h('small', {}, ready ? 'Natural speech by Gemini' : 'Needs your free Gemini key')),
      ready ? '' : h('button', { type: 'button', class: 'btn small primary vp-connect', onclick: () => { close(); openGeminiSheet('', 'Connect Gemini'); } }, icon('plug'), 'Connect Gemini for studio voices'),
      ...GEMINI_VOICES.map(([id, label]) => row('studio', id, id, (label.match(/\((.*)\)/) || [])[1] || '', studio && (st.geminiVoice || 'Kore') === id, null)),
      h('div', { class: 'vp-head' }, icon('device-mobile'), 'On this device', h('small', {}, 'Free, works offline')),
      ...(dev.length ? dev.map(v => row('device', v.name, short(v.name), v.lang, devOn(v), voiceScore(v) >= 40 ? 'Natural' : null))
        : [h('p', { class: 'muted small vp-none' }, canSpeak() ? 'Your device voices are still loading. Open this again in a moment.' : 'This browser has no built-in voices.')]),
    );
    list.classList.toggle('locked', !ready);
  }
  const RATES = [0.8, 1, 1.15, 1.3, 1.5, 1.75];
  const speeds = h('div', { class: 'vp-speeds', role: 'group', 'aria-label': 'Reading speed' }, ...RATES.map(r => {
    const b = h('button', { type: 'button', class: 'chip-btn' + ((s.rate || 1) === r ? ' on' : '') }, `${r}×`);
    b.onclick = () => { store.update(x => { x.settings.rate = r; }); speeds.querySelectorAll('.chip-btn').forEach(c => c.classList.toggle('on', c === b)); };
    return b;
  }));
  const sleeps = h('div', { class: 'vp-speeds', role: 'group', 'aria-label': 'Sleep timer' });
  const drawSleep = () => { const left = sleepLeft(); sleeps.replaceChildren(...[0, 15, 30, 60].map(m => h('button', { type: 'button', class: 'chip-btn' + ((m ? left && left <= m && left > ({ 15: 0, 30: 15, 60: 30 })[m] : !left) ? ' on' : ''), onclick: () => { setSleep(m); drawSleep(); toast(m ? `Reading stops in ${m} min` : 'Sleep timer off'); } }, m ? `${m}m` : 'Off'))); };
  drawSleep();
  const sheet = h('div', { class: 'vp-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Reading voice' },
    h('div', { class: 'vp-grip' }),
    h('div', { class: 'vp-top' }, h('h2', {}, 'Reading voice'), h('button', { type: 'button', class: 'btn ghost small', 'aria-label': 'Close', onclick: close }, icon('x'))),
    h('p', { class: 'muted small vp-note' }, 'Tap a voice to hear it. Your choice is used for every read-aloud button, Listen bar and Reels.'),
    list, h('div', { class: 'vp-foot' }, h('span', { class: 'small muted' }, 'Speed'), speeds, h('span', { class: 'small muted' }, 'Sleep'), sleeps,
      h('label', { class: 'vp-awake small' }, h('input', { type: 'checkbox', role: 'switch', checked: s.keepAwake !== false, onchange: e => { store.update(x => { x.settings.keepAwake = e.target.checked; }); recheckAwake(); } }),
        'Keep the screen on while reading', h('span', { class: 'muted' }, 'so a long listen doesn’t stop when the phone locks'))));
  const back = h('div', { class: 'vp-back', onclick: e => { if (e.target === back) close(); } }, sheet);
  redraw();
  window.addEventListener('voicechange', redraw);
  document.addEventListener('keydown', onKey);
  document.body.append(back);
  openSheet = close;
  (sheet.querySelector('.vp-row.on') || sheet.querySelector('.vp-row'))?.focus({ preventScroll: true });
  sheet.querySelector('.vp-row.on')?.scrollIntoView({ block: 'center' });
}
