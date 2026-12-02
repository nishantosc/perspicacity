// Studio voice: the Kokoro-82M neural voice (open source, Apache-2.0) in a background worker.
// Plays without gaps: if your device generates speech slower than real time, it buffers the
// whole paragraph first instead of stuttering.
import { store } from './store.js';

export const STUDIO_VOICES = [
  ['af_heart', 'Heart (US, warm)'], ['af_bella', 'Bella (US, bright)'], ['af_nicole', 'Nicole (US, soft)'],
  ['am_michael', 'Michael (US, calm)'], ['am_fenrir', 'Fenrir (US, deep)'],
  ['bf_emma', 'Emma (UK)'], ['bm_george', 'George (UK)'], ['bm_fable', 'Fable (UK, storyteller)'],
];

let worker = null, ready = false, readyP = null, progressCb = null, nextId = 1, readyCfg = '';
const pending = new Map();
let ac = null, out = null, token = 0, sources = [];
let rtf = null; // generation time ÷ audio length, measured on this device (below 1 means faster than real time)

export const studioReady = () => ready;
export const studioSpeed = () => rtf;
export const studioSupported = () => typeof Worker !== 'undefined' && typeof WebAssembly === 'object' && 'AudioContext' in window;
const S = () => store.get().settings;
const engine = () => S().studioDevice === 'gpu' ? 'gpu' : 'cpu';
const quality = () => S().studioQuality === 'fp32' ? 'fp32' : 'q8';

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./tts-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.type === 'progress') progressCb?.(data.pct);
    else if (data.type === 'audio' || data.type === 'error') { const p = pending.get(data.id); pending.delete(data.id); data.type === 'audio' ? p?.res(data) : p?.rej(new Error(data.message)); }
  };
  worker.onerror = e => { for (const p of pending.values()) p.rej(new Error(e.message || 'voice worker failed')); pending.clear(); readyP = null; };
  return worker;
}

export function loadStudio(onProgress) {
  progressCb = onProgress;
  const cfg = engine() + quality();
  if (readyP && readyCfg === cfg) return readyP;
  readyCfg = cfg; ready = false;
  readyP = new Promise((res, rej) => {
    const w = getWorker();
    const onMsg = ({ data }) => {
      if (data.type === 'ready') { ready = true; w.removeEventListener('message', onMsg); res(data.device); }
      if (data.type === 'error' && !data.id) { w.removeEventListener('message', onMsg); readyP = null; rej(new Error(data.message)); }
    };
    w.addEventListener('message', onMsg);
    w.postMessage({ type: 'load', engine: engine(), quality: quality() });
  });
  return readyP;
}
function gen(text, voice, speed) {
  const id = nextId++;
  return new Promise((res, rej) => {
    pending.set(id, { res: d => { const sec = d.audio.length / d.sr; if (sec > .3) rtf = rtf == null ? d.genMs / 1000 / sec : rtf * .6 + (d.genMs / 1000 / sec) * .4; res(d); }, rej });
    getWorker().postMessage({ type: 'gen', id, text, voice, speed, engine: engine(), quality: quality() });
  });
}

function ctx() {
  if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' }); out = ac.createGain(); out.connect(ac.destination); }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}

export async function studioSpeak(parts, { voice = 'af_heart', speed = 1, onEnd, onError } = {}) {
  const my = ++token;
  stopSources();
  try {
    await loadStudio();
    const c = ctx();
    const sentences = parts.flatMap(p => p.match(/[^.!?]+[.!?]*\s*/g) || [p]).map(x => x.trim()).filter(Boolean);
    // Slow device (or not measured yet)? Generate the whole paragraph before speaking: no stutter.
    const slow = rtf == null || rtf > .75;
    const AHEAD = slow ? sentences.length : 3;
    const queue = sentences.slice(0, AHEAD).map(t => gen(t, voice, speed));
    await queue[0];
    // Too slow to ever play smoothly here: say so instead of stuttering.
    if (rtf != null && rtf > 1.15) throw new Error(`this device makes speech about ${(1 / rtf).toFixed(1)}× real time, too slow for smooth playback`);
    if (slow) await Promise.all(queue);
    let at = 0;
    for (let j = 0; j < sentences.length; j++) {
      const a = await queue[j];
      if (my !== token) return;
      if (j + AHEAD < sentences.length) queue.push(gen(sentences[j + AHEAD], voice, speed));
      if (!at || at < c.currentTime + .05) at = c.currentTime + (j === 0 ? .12 : .05);
      at = schedule(a.audio, a.sr, at) + (/[.!?]$/.test(sentences[j]) ? .14 : .05);
    }
    setTimeout(() => { if (my === token) onEnd?.(); }, Math.max(0, (at - c.currentTime) * 1000));
  } catch (e) { if (my === token) onError?.(e); }
}
function schedule(x, sr, at) {
  const c = ctx();
  const f = Math.min(Math.floor(sr * .008), x.length >> 2);
  for (let i = 0; i < f; i++) { const g = i / f; x[i] *= g; x[x.length - 1 - i] *= g; }
  const buf = c.createBuffer(1, x.length, sr);
  buf.copyToChannel(x, 0);
  const s = c.createBufferSource(); s.buffer = buf; s.connect(out); s.start(at);
  sources.push(s); s.onended = () => { sources = sources.filter(y => y !== s); };
  return at + buf.duration;
}
function stopSources() { sources.forEach(s => { try { s.stop(); } catch { } }); sources = []; }
export function studioStop() { token++; stopSources(); }

// For Settings: speak a sample and report how fast this device generates speech.
export async function studioTest(onStatus) {
  const t0 = performance.now();
  onStatus?.('Loading the voice…');
  const device = await loadStudio(p => onStatus?.(`Downloading ${p}% (one time only)`));
  onStatus?.('Generating…');
  await new Promise((res, rej) => studioSpeak(['Hello! This is the studio voice. If this sounds smooth and natural, you are all set.'], { voice: S().studioVoice || 'af_heart', speed: S().rate || 1, onEnd: res, onError: rej }));
  return { device, rtf, totalSec: (performance.now() - t0) / 1000 };
}
