// Calm generative ambient music, synthesised live (no audio files, nothing copyrighted).
// Soft pad chords + a gentle pentatonic melody through a warm filter and a generated reverb.
// The key and tempo follow the time of day; an optional activity mood (quick, deep, play) reshapes the arrangement.
import { store } from './store.js';
import { period } from './fx.js';

let ac = null, master = null, filt = null, verb = null, timer = null, playing = false, step = 0;
let moodSrc = null, musicMood = null, lastTod = null, buses = [];
const S = () => store.get().settings;

// Moods follow the sky: brighter by day, deeper at night.
const MOODS = {
  dawn:  { chords: [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 67]], scale: [72, 74, 76, 79, 81, 84], bpm: 62 },
  day:   { chords: [[62, 66, 69, 73], [59, 62, 66, 69], [55, 59, 62, 66], [57, 61, 64, 69]], scale: [74, 76, 78, 81, 83, 86], bpm: 68 },
  dusk:  { chords: [[57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 62]], scale: [69, 72, 74, 76, 79, 81], bpm: 58 },
  night: { chords: [[50, 57, 60, 64], [46, 53, 57, 62], [48, 55, 58, 63], [45, 52, 55, 60]], scale: [62, 64, 67, 69, 72, 74], bpm: 52 },
};
// Filter cutoff per activity mood (null = the original sound).
const CUTOFF = { null: 2400, quick: 3400, deep: 1300, play: 2800 };
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
const rnd = a => a[Math.floor(Math.random() * a.length)];

function impulse(c, seconds = 4.5, decay = 3) {
  const len = c.sampleRate * seconds, buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
  return buf;
}
function setup() {
  ac = new (window.AudioContext || window.webkitAudioContext)();
  master = ac.createGain(); master.gain.value = 0;
  filt = ac.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = CUTOFF[musicMood]; filt.Q.value = .3;
  verb = ac.createConvolver(); verb.buffer = impulse(ac);
  const wet = ac.createGain(); wet.gain.value = .55; const dry = ac.createGain(); dry.gain.value = .6;
  master.connect(filt); filt.connect(dry).connect(ac.destination); filt.connect(verb).connect(wet).connect(ac.destination);
}
function pad(out, freq, t, dur, vol) {
  for (const det of [-6, 5]) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle'; o.frequency.value = freq; o.detune.value = det;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * .35); g.gain.linearRampToValueAtTime(0, t + dur * 1.05);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur * 1.1);
  }
}
function pluck(out, freq, t, vol, decay = 2.4) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = 'sine'; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + decay);
  o.connect(g).connect(out); o.start(t); o.stop(t + decay + .1);
}

// Each scheduled block plays into its own bus, so a mood change can fade the old block out while the new one fades in.
function newBus(t, fadeIn, life) {
  const now = ac.currentTime;
  buses = buses.filter(b => { if (b.end < now) { try { b.g.disconnect(); } catch { } return false; } return true; });
  const g = ac.createGain(); g.connect(master);
  if (fadeIn) { g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(1, t + fadeIn); } else g.gain.value = 1;
  buses.push({ g, end: t + life });
  return g;
}

function schedule(tod, fadeIn = 0) {
  lastTod = MOODS[tod] ? tod : 'day';
  const m = MOODS[lastTod], t = ac.currentTime + .1;
  const chord = m.chords[step % m.chords.length];
  step++;
  if (musicMood === 'quick') {
    // Brighter and lighter: a touch faster, no sub bass, a gentle rising arpeggio an octave up.
    const beat = 60 / (m.bpm * 1.3), bar = beat * 4, len = bar * 2, out = newBus(t, fadeIn, len + 4);
    chord.forEach(n => pad(out, hz(n), t, len, .026));
    const arp = [0, 1, 2, 3, 2, 1, 2, 3], shift = step % 2;
    for (let i = 0; i < 16; i++) pluck(out, hz(chord[(arp[i % 8] + shift) % chord.length] + 12), t + i * beat / 2, i % 4 === 0 ? .022 : .016, 1.1);
    for (let b = 0; b < 4; b++) if (Math.random() < .35) pluck(out, hz(rnd(m.scale)), t + b * beat * 2 + beat + Math.random() * .04, .02, 1.6);
    return len * 1000;
  }
  if (musicMood === 'deep') {
    // Slower, warmer, sparser: lower voicing, long notes, lots of space.
    const beat = 60 / (m.bpm * .72), bar = beat * 4, len = bar * 2, out = newBus(t, fadeIn, len + 6);
    chord.forEach((n, i) => pad(out, hz(i > 1 ? n - 12 : n), t, len, .036));
    pad(out, hz(chord[0] - 12), t, len, .034);
    for (let b = 0; b < 4; b++) if (Math.random() < .3) pluck(out, hz(rnd(m.scale) - 12), t + b * bar / 2 + Math.random() * .1, .026, 4.2);
    return len * 1000;
  }
  if (musicMood === 'play') {
    // Rhythmic and playful: a soft pulse on the beat and bouncy leaps in the melody.
    const beat = 60 / (m.bpm * 1.2), bar = beat * 4, len = bar * 2, out = newBus(t, fadeIn, len + 4);
    for (let k = 0; k < 2; k++) chord.forEach(n => pad(out, hz(n), t + k * bar, bar, .022));
    for (let b = 0; b < 8; b++) pluck(out, hz((b % 2 ? chord[2] : chord[0]) - 12), t + b * beat, b % 4 === 0 ? .03 : .022, .28);
    let i = Math.floor(Math.random() * 3);
    for (let e = 0; e < 16; e++) {
      if (Math.random() < .55) pluck(out, hz(m.scale[i]), t + e * beat / 2 + (e % 2 ? beat * .08 : 0), .022, .4);
      i = Math.max(0, Math.min(m.scale.length - 1, i + (e % 2 ? rnd([-3, -2, 2, 3]) : rnd([-1, 1, 2]))));
    }
    return len * 1000;
  }
  // Default (no activity mood): exactly the original arrangement.
  const beat = 60 / m.bpm, bar = beat * 4, out = newBus(t, fadeIn, bar * 2 + 4);
  chord.forEach(n => pad(out, hz(n), t, bar * 2, .035));
  pad(out, hz(chord[0] - 12), t, bar * 2, .03);
  for (let b = 0; b < 8; b++) if (Math.random() < .45) pluck(out, hz(m.scale[Math.floor(Math.random() * m.scale.length)]), t + b * beat / 2 + Math.random() * .05, .028);
  return bar * 2 * 1000;
}
function loop(fadeIn = 0) {
  if (!playing) return;
  timer = setTimeout(loop, schedule(typeof moodSrc === 'function' ? moodSrc() : moodSrc, fadeIn) - 120);
}

export function musicPlaying() { return playing; }
export async function startMusic(mood) {
  if (playing || S().music === false) return;
  if (!ac) setup();
  await ac.resume();
  playing = true; moodSrc = mood;
  master.gain.cancelScheduledValues(ac.currentTime);
  master.gain.linearRampToValueAtTime(S().musicVolume ?? .6, ac.currentTime + 4);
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

// Activity mood: null (follow the time of day, as before) | 'quick' | 'deep' | 'play'.
// While playing, the current block fades out and the new arrangement fades in; otherwise it is just remembered.
export function setMusicMood(mood) {
  const next = mood === 'quick' || mood === 'deep' || mood === 'play' ? mood : null;
  if (next === musicMood) return;
  musicMood = next;
  if (!ac || !playing) { if (filt && ac) try { filt.frequency.setValueAtTime(CUTOFF[musicMood], ac.currentTime); } catch { } return; }
  try {
    const now = ac.currentTime;
    filt.frequency.cancelScheduledValues(now); filt.frequency.setTargetAtTime(CUTOFF[musicMood], now, .8);
    for (const b of buses) { b.g.gain.cancelScheduledValues(now); b.g.gain.setValueAtTime(b.g.gain.value, now); b.g.gain.linearRampToValueAtTime(0, now + 2.5); b.end = Math.min(b.end, now + 2.6); }
    clearTimeout(timer);
    loop(2.2);
  } catch { }
}

// Goal phrases: 25 / 50 / 75 play a short rising phrase (each a step higher), 100 a resolving cadence.
// Plays even when the background music is off; silent when Sounds is off. Under 2 s, quiet.
let chimeBus = null;
export function goalChime(pct) {
  if (S().sound === false) return;
  const p = Number(pct);
  if (![25, 50, 75].includes(p) && !(p >= 100)) return;
  try {
    if (!ac) setup();
    if (!chimeBus) {
      chimeBus = ac.createGain(); chimeBus.gain.value = 1; chimeBus.connect(ac.destination);
      const send = ac.createGain(); send.gain.value = .3; chimeBus.connect(send).connect(verb);
    }
    const go = () => {
      try {
        const s = MOODS[lastTod || period()]?.scale || MOODS.day.scale, t = ac.currentTime + .05;
        const note = (m, at, vol = .03, dur = 1.1) => {
          const o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain(), g2 = ac.createGain();
          o.type = 'sine'; o.frequency.value = hz(m); o2.type = 'sine'; o2.frequency.value = hz(m) * 2;
          g.gain.setValueAtTime(0, t + at); g.gain.linearRampToValueAtTime(vol, t + at + .015); g.gain.exponentialRampToValueAtTime(.0001, t + at + dur);
          g2.gain.setValueAtTime(0, t + at); g2.gain.linearRampToValueAtTime(vol * .15, t + at + .01); g2.gain.exponentialRampToValueAtTime(.0001, t + at + dur * .4);
          o.connect(g).connect(chimeBus); o2.connect(g2).connect(chimeBus);
          o.start(t + at); o2.start(t + at); o.stop(t + at + dur + .05); o2.stop(t + at + dur + .05);
        };
        if (p >= 100) {
          [s[4], s[3], s[1]].forEach((m, i) => note(m, i * .12, .026, .6));
          [s[0], s[0] + 7, s[0] + 12].forEach(m => note(m, .4, .018, 1.3));
          note(s[0] - 12, .4, .02, 1.3);
        } else {
          const k = p / 25 - 1; // 0, 1, 2: each phrase starts a step higher
          [s[k], s[k + 1], s[k + 2]].forEach((m, i) => note(m, i * .13, i === 2 ? .03 : .024, i === 2 ? 1.2 : .6));
        }
      } catch { }
    };
    if (ac.state === 'suspended') ac.resume().then(go, () => { }); else go();
  } catch { }
}
