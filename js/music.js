// Calm generative ambient music, synthesised live (no audio files, nothing copyrighted).
// Soft pad chords + a gentle pentatonic melody through a warm filter and a generated reverb.
// The key and tempo follow the time of day; an optional activity mood (quick, deep, play) reshapes the arrangement.
import { store } from './store.js';
import { period } from './fx.js';

let ac = null, master = null, filt = null, verb = null, wetG = null, noiseBuf = null, timer = null, playing = false, step = 0;
let moodSrc = null, musicMood = null, lastTod = null, buses = [];
const S = () => store.get().settings;

// Moods follow the sky: brighter by day, deeper at night.
const MOODS = {
  dawn:  { chords: [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 67]], scale: [72, 74, 76, 79, 81, 84], bpm: 62 },
  day:   { chords: [[62, 66, 69, 73], [59, 62, 66, 69], [55, 59, 62, 66], [57, 61, 64, 69]], scale: [74, 76, 78, 81, 83, 86], bpm: 68 },
  dusk:  { chords: [[57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 62]], scale: [69, 72, 74, 76, 79, 81], bpm: 58 },
  night: { chords: [[50, 57, 60, 64], [46, 53, 57, 62], [48, 55, 58, 63], [45, 52, 55, 60]], scale: [62, 64, 67, 69, 72, 74], bpm: 52 },
};
// Each look has its own band: harmony, tempo, instruments, filter, reverb and an ambient texture.
// Sky keeps the time-of-day moods above. Turning off "look sounds" in Settings also brings back the sky music.
const LOOK_MUSIC = {
  obsidian:  { chords: [[50, 54, 57, 61, 64], [47, 50, 54, 57, 61], [55, 59, 62, 66, 69], [52, 56, 59, 62, 66]], scale: [69, 71, 73, 74, 76, 78, 81], bpm: 60, pad: 'sine', pluck: 'ep', cut: 2600, wet: .6, tex: 'brush' },
  neon:      { chords: [[57, 60, 64, 69], [53, 57, 60, 65], [48, 52, 55, 60], [55, 59, 62, 67]], scale: [69, 72, 74, 76, 79, 81], bpm: 84, pad: 'sawtooth', pluck: 'square', cut: 1500, wet: .45, tex: 'arp' },
  nebula:    { chords: [[53, 57, 60, 64, 71], [55, 59, 62, 66], [52, 55, 59, 62], [53, 57, 60, 64]], scale: [65, 67, 69, 71, 72, 76, 79], bpm: 44, pad: 'triangle', pluck: 'sine', cut: 2000, wet: .8, det: [-14, 12], tex: 'shimmer' },
  studio:    { chords: [[60, 64, 67, 72], [57, 60, 64, 69], [53, 57, 60, 65], [55, 59, 62, 67]], scale: [72, 74, 76, 79, 81, 84, 86], bpm: 76, pad: 'sine', pluck: 'marimba', cut: 3600, wet: .35, tex: null },
  blueprint: { chords: [[52, 59, 64, 66], [57, 61, 64, 68], [49, 56, 61, 64], [54, 61, 64, 68]], scale: [76, 78, 80, 83, 85, 88], bpm: 66, pad: 'triangle', pluck: 'sine', cut: 3000, wet: .45, tex: 'ruler' },
  terminal:  { chords: [[57, 60, 64, 66], [55, 59, 62, 66], [53, 57, 60, 64], [55, 58, 62, 65]], scale: [69, 71, 72, 74, 76, 78, 81], bpm: 72, pad: 'square', pluck: 'square', cut: 1100, wet: .35, tex: 'bleeps' },
  aurora:    { chords: [[49, 56, 61, 64], [45, 52, 57, 61], [52, 59, 64, 66], [47, 54, 59, 63]], scale: [73, 75, 76, 80, 83, 85], bpm: 50, pad: 'sine', pluck: 'sine', cut: 2200, wet: .8, det: [-10, 9], tex: 'shimmer' },
  ocean:     { chords: [[50, 57, 62, 64], [47, 54, 59, 62], [43, 50, 55, 62], [45, 52, 57, 61]], scale: [62, 64, 66, 69, 71, 74], bpm: 46, pad: 'sine', pluck: 'sine', cut: 1500, wet: .75, tex: 'waves' },
  ember:     { chords: [[55, 58, 62, 65], [51, 55, 58, 62], [53, 57, 60, 63], [50, 54, 57, 60]], scale: [67, 70, 72, 74, 77, 79], bpm: 56, pad: 'triangle', pluck: 'triangle', cut: 1700, wet: .55, tex: 'crackle' },
  forest:    { chords: [[55, 59, 62, 67], [52, 55, 59, 64], [48, 52, 55, 62], [50, 54, 57, 62]], scale: [67, 69, 71, 74, 76, 79], bpm: 60, pad: 'triangle', pluck: 'marimba', cut: 2400, wet: .5, tex: 'crickets' },
  mono:      { chords: [[48, 55, 63], [44, 51, 60], [46, 53, 62], [43, 50, 59]], scale: [60, 62, 63, 67, 68, 72], bpm: 50, pad: 'sine', pluck: 'sine', cut: 2000, wet: .6, sparse: true, tex: null },
  paper:     { chords: [[53, 57, 60, 64], [50, 53, 57, 60], [46, 50, 53, 57], [48, 52, 55, 58]], scale: [65, 67, 69, 72, 74, 77], bpm: 58, pad: 'triangle', pluck: 'felt', cut: 1600, wet: .4, tex: 'paper' },
  dune:      { chords: [[52, 55, 59, 64], [53, 57, 60, 65], [50, 53, 57, 62], [52, 56, 59, 64]], scale: [64, 65, 68, 69, 71, 72, 76], bpm: 54, pad: 'triangle', pluck: 'triangle', cut: 1800, wet: .6, tex: 'wind' },
};
const lookId = () => { if (S().lookSounds === false) return 'sky'; try { return localStorage.getItem('pp.look') || 'sky'; } catch { return 'sky'; } };
const lookMusic = () => LOOK_MUSIC[lookId()] || null;
let curLook = null;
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
  const wet = ac.createGain(); wet.gain.value = .55; const dry = ac.createGain(); dry.gain.value = .6; wetG = wet;
  master.connect(filt); filt.connect(dry).connect(ac.destination); filt.connect(verb).connect(wet).connect(ac.destination);
  applyTone(0);
}
// The filter and reverb for the current look and activity mood.
function cutoff() { const L = lookMusic(); return L ? L.cut * CUTOFF[musicMood] / 2400 : CUTOFF[musicMood]; }
function applyTone(glide = .8) {
  if (!ac || !filt) return;
  const now = ac.currentTime, L = lookMusic();
  try {
    filt.frequency.cancelScheduledValues(now); filt.frequency.setTargetAtTime(cutoff(), now, glide || .01);
    wetG.gain.cancelScheduledValues(now); wetG.gain.setTargetAtTime(L ? L.wet : .55, now, glide || .01);
  } catch { }
}
function pad(out, freq, t, dur, vol) {
  const L = lookMusic(), type = L?.pad || 'triangle';
  // Bright waves are much louder than a triangle at the same gain.
  if (type === 'sawtooth' || type === 'square') vol *= .32;
  for (const det of L?.det || [-6, 5]) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = freq; o.detune.value = det;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * .35); g.gain.linearRampToValueAtTime(0, t + dur * 1.05);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur * 1.1);
  }
}
function osc(out, type, freq, t, vol, decay, attack = .02) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + decay);
  o.connect(g).connect(out); o.start(t); o.stop(t + decay + .1);
}
// A plucked note in the look's instrument: sine bell, electric piano, marimba, felt piano or a soft chip square.
function pluck(out, freq, t, vol, decay = 2.4) {
  const kind = lookMusic()?.pluck || 'sine';
  if (kind === 'ep') { osc(out, 'sine', freq, t, vol, decay, .008); osc(out, 'sine', freq * 2, t, vol * .22, decay * .35, .005); osc(out, 'triangle', freq * 1.003, t, vol * .3, decay * .8, .01); }
  else if (kind === 'marimba') { osc(out, 'sine', freq, t, vol, Math.min(decay, .9), .004); osc(out, 'sine', freq * 4, t, vol * .22, .12, .003); }
  else if (kind === 'felt') { osc(out, 'triangle', freq, t, vol * .9, decay * .8, .03); osc(out, 'sine', freq * 2, t, vol * .12, decay * .3, .02); }
  else if (kind === 'square') osc(out, 'square', freq, t, vol * .3, Math.min(decay, .5), .005);
  else if (kind === 'triangle') osc(out, 'triangle', freq, t, vol, decay);
  else osc(out, 'sine', freq, t, vol, decay);
}
function hiss(out, t, dur, vol, { type = 'bandpass', f = 1000, to = 0, q = 1, attack = .3 } = {}) {
  if (!noiseBuf) { const len = ac.sampleRate * 2; noiseBuf = ac.createBuffer(1, len, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; }
  const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; s.loop = true; fl.type = type; fl.Q.value = q;
  fl.frequency.setValueAtTime(f, t); if (to) fl.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * attack); g.gain.linearRampToValueAtTime(0, t + dur);
  s.connect(fl).connect(g).connect(out); s.start(t, Math.random() * 1.5); s.stop(t + dur + .05);
}
// The look's ambient texture for one block: waves, embers, crickets, wind, chip bleeps and so on.
function texture(out, kind, t, len, beat, chord, scale) {
  if (!kind) return;
  if (kind === 'waves') { for (let w = 0; w < len; w += 4 + Math.random() * 2) hiss(out, t + w, 5.5, .05, { type: 'lowpass', f: 300, to: 900, q: .3, attack: .45 }); }
  else if (kind === 'wind') { hiss(out, t, len, .03, { f: 500, to: 1400 + Math.random() * 600, q: 4, attack: .5 }); }
  else if (kind === 'crackle') { for (let i = 0; i < len * 3; i++) if (Math.random() < .5) hiss(out, t + Math.random() * len, .02 + Math.random() * .03, .03 + Math.random() * .04, { type: 'highpass', f: 2500 + Math.random() * 3000, q: .7, attack: .05 }); }
  else if (kind === 'brush') { for (let b = 0; b < len / beat; b++) hiss(out, t + b * beat, beat * .9, b % 2 ? .012 : .007, { f: 4500, q: .6, attack: .2 }); }
  else if (kind === 'paper') { for (let i = 0; i < 3; i++) if (Math.random() < .5) hiss(out, t + Math.random() * len, .4, .01, { f: 3500, to: 5000, q: 1, attack: .3 }); }
  else if (kind === 'crickets') {
    for (let c = 0; c < len; c += 1.2 + Math.random()) for (let k = 0; k < 3; k++) osc(out, 'sine', 4200 + Math.random() * 300, t + c + k * .06, .006, .045, .005);
    if (Math.random() < .6) { const at = t + Math.random() * len, f0 = 2400 + Math.random() * 800; for (let k = 0; k < 3; k++) { const o = ac.createOscillator(), g = ac.createGain(), s0 = at + k * .14; o.frequency.setValueAtTime(f0, s0); o.frequency.exponentialRampToValueAtTime(f0 * 1.5, s0 + .09); g.gain.setValueAtTime(0, s0); g.gain.linearRampToValueAtTime(.012, s0 + .02); g.gain.exponentialRampToValueAtTime(.0001, s0 + .12); o.connect(g).connect(out); o.start(s0); o.stop(s0 + .15); } }
  }
  else if (kind === 'shimmer') { for (let i = 0; i < 4; i++) if (Math.random() < .7) osc(out, 'sine', hz(rnd(scale) + 12), t + Math.random() * len, .012, 3.5, .4); }
  else if (kind === 'ruler') { for (let i = 0; i < 4; i++) if (Math.random() < .5) { const at = t + Math.floor(Math.random() * len / beat) * beat; osc(out, 'sine', hz(rnd(scale) + 12), at, .012, .3, .002); } }
  else if (kind === 'bleeps') { for (let e = 0; e < len / (beat / 2); e++) if (Math.random() < .45) osc(out, 'square', hz(chord[e % chord.length] + 24), t + e * beat / 2, .004, .08, .003); }
  else if (kind === 'arp') {
    for (let e = 0; e < len / (beat / 2); e++) osc(out, 'sawtooth', hz(chord[[0, 1, 2, 1][e % 4]] + 12), t + e * beat / 2, .007, .2, .004);
    for (let b = 0; b < len / beat; b++) { const o = ac.createOscillator(), g = ac.createGain(), s0 = t + b * beat; o.frequency.setValueAtTime(110, s0); o.frequency.exponentialRampToValueAtTime(45, s0 + .18); g.gain.setValueAtTime(0, s0); g.gain.linearRampToValueAtTime(.05, s0 + .005); g.gain.exponentialRampToValueAtTime(.0001, s0 + .3); o.connect(g).connect(out); o.start(s0); o.stop(s0 + .32); }
  }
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
  const L = lookMusic(); curLook = lookId();
  const m = L || MOODS[lastTod], t = ac.currentTime + .1;
  const chord = m.chords[step % m.chords.length];
  step++;
  if (L) { const beat = 60 / (m.bpm * (musicMood === 'quick' ? 1.3 : musicMood === 'deep' ? .72 : musicMood === 'play' ? 1.2 : 1)); texture(newBus(t, fadeIn, beat * 8 + 6), musicMood === 'deep' && L.tex === 'arp' ? null : L.tex, t, beat * 8, beat, chord, m.scale); }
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
  for (let b = 0; b < 8; b++) if (Math.random() < (m.sparse ? .22 : .45)) pluck(out, hz(m.scale[Math.floor(Math.random() * m.scale.length)]), t + b * beat / 2 + Math.random() * .05, .028);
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
  crossfade();
}
// Fade the playing block out and start the new arrangement (or just retune the filter when nothing is playing).
function crossfade() {
  if (!ac || !playing) { applyTone(0); return; }
  try {
    const now = ac.currentTime;
    applyTone(.8);
    for (const b of buses) { b.g.gain.cancelScheduledValues(now); b.g.gain.setValueAtTime(b.g.gain.value, now); b.g.gain.linearRampToValueAtTime(0, now + 2.5); b.end = Math.min(b.end, now + 2.6); }
    clearTimeout(timer);
    loop(2.2);
  } catch { }
}

// The look changed: switch to its band with a crossfade.
export function setMusicLook() { if (lookId() === curLook) return; curLook = lookId(); crossfade(); }
document.addEventListener('looks:changed', () => setMusicLook());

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
        const s = lookMusic()?.scale || MOODS[lastTod || period()]?.scale || MOODS.day.scale, t = ac.currentTime + .05;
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
