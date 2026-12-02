// Calm generative ambient music, synthesised live (no audio files, nothing copyrighted).
// Soft pad chords + a gentle pentatonic melody through a warm filter and a generated reverb.
import { store } from './store.js';

let ac = null, master = null, timer = null, playing = false, step = 0;
const S = () => store.get().settings;

// Moods follow the sky: brighter by day, deeper at night.
const MOODS = {
  dawn:  { chords: [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 67]], scale: [72, 74, 76, 79, 81, 84], bpm: 62 },
  day:   { chords: [[62, 66, 69, 73], [59, 62, 66, 69], [55, 59, 62, 66], [57, 61, 64, 69]], scale: [74, 76, 78, 81, 83, 86], bpm: 68 },
  dusk:  { chords: [[57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 62]], scale: [69, 72, 74, 76, 79, 81], bpm: 58 },
  night: { chords: [[50, 57, 60, 64], [46, 53, 57, 62], [48, 55, 58, 63], [45, 52, 55, 60]], scale: [62, 64, 67, 69, 72, 74], bpm: 52 },
};
const hz = m => 440 * Math.pow(2, (m - 69) / 12);

function impulse(c, seconds = 4.5, decay = 3) {
  const len = c.sampleRate * seconds, buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
  return buf;
}
function setup() {
  ac = new (window.AudioContext || window.webkitAudioContext)();
  master = ac.createGain(); master.gain.value = 0;
  const filt = ac.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 2400; filt.Q.value = .3;
  const verb = ac.createConvolver(); verb.buffer = impulse(ac);
  const wet = ac.createGain(); wet.gain.value = .55; const dry = ac.createGain(); dry.gain.value = .6;
  master.connect(filt); filt.connect(dry).connect(ac.destination); filt.connect(verb).connect(wet).connect(ac.destination);
}
function pad(freq, t, dur, vol) {
  for (const det of [-6, 5]) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle'; o.frequency.value = freq; o.detune.value = det;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * .35); g.gain.linearRampToValueAtTime(0, t + dur * 1.05);
    o.connect(g).connect(master); o.start(t); o.stop(t + dur * 1.1);
  }
}
function pluck(freq, t, vol) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = 'sine'; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + 2.4);
  o.connect(g).connect(master); o.start(t); o.stop(t + 2.5);
}
function schedule(mood) {
  const m = MOODS[mood] || MOODS.day, beat = 60 / m.bpm, bar = beat * 4, t = ac.currentTime + .1;
  const chord = m.chords[step % m.chords.length];
  chord.forEach(n => pad(hz(n), t, bar * 2, .035));
  pad(hz(chord[0] - 12), t, bar * 2, .03);
  for (let b = 0; b < 8; b++) if (Math.random() < .45) pluck(hz(m.scale[Math.floor(Math.random() * m.scale.length)]), t + b * beat / 2 + Math.random() * .05, .028);
  step++;
  return bar * 2 * 1000;
}

export function musicPlaying() { return playing; }
export async function startMusic(mood) {
  if (playing || S().music === false) return;
  if (!ac) setup();
  await ac.resume();
  playing = true;
  master.gain.cancelScheduledValues(ac.currentTime);
  master.gain.linearRampToValueAtTime(S().musicVolume ?? .6, ac.currentTime + 4);
  const loop = () => { if (!playing) return; timer = setTimeout(loop, schedule(typeof mood === 'function' ? mood() : mood) - 120); };
  loop();
}
export function stopMusic() {
  if (!playing || !ac) return;
  playing = false; clearTimeout(timer);
  master.gain.cancelScheduledValues(ac.currentTime);
  master.gain.linearRampToValueAtTime(0, ac.currentTime + 1.5);
}
export function setVolume(v) { if (ac && master && playing) master.gain.linearRampToValueAtTime(v, ac.currentTime + .4); }
// Duck the music while a video or the voice is playing.
export function duck(on) { if (ac && master && playing) master.gain.linearRampToValueAtTime(on ? .0001 : (S().musicVolume ?? .6), ac.currentTime + .8); }
