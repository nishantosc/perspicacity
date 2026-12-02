// Studio voice: the Kokoro-82M neural voice (open source, Apache-2.0), running in a background
// worker. Audio is scheduled back to back with tiny fades, so it plays without gaps or clicks.
import { store } from './store.js';

export const STUDIO_VOICES = [
  ['af_heart', 'Heart (US, warm)'], ['af_bella', 'Bella (US, bright)'], ['af_nicole', 'Nicole (US, soft)'],
  ['am_michael', 'Michael (US, calm)'], ['am_fenrir', 'Fenrir (US, deep)'],
  ['bf_emma', 'Emma (UK)'], ['bm_george', 'George (UK)'], ['bm_fable', 'Fable (UK, storyteller)'],
];

let worker = null, ready = false, readyP = null, progressCb = null, nextId = 1;
const pending = new Map();
let ac = null, out = null, token = 0, sources = [];

export const studioReady = () => ready;
export const studioSupported = () => typeof Worker !== 'undefined' && typeof WebAssembly === 'object' && 'AudioContext' in window;

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./tts-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.type === 'progress') progressCb?.(data.pct);
    else if (data.type === 'switched') store.update(s => { s.settings.studioDevice = 'cpu'; });
    else if (data.type === 'audio' || data.type === 'error') { const p = pending.get(data.id); pending.delete(data.id); data.type === 'audio' ? p?.res(data) : p?.rej(new Error(data.message)); }
  };
  worker.onerror = e => { for (const p of pending.values()) p.rej(new Error(e.message || 'voice worker failed')); pending.clear(); };
  return worker;
}
const engine = () => store.get().settings.studioDevice || 'auto';

export function loadStudio(onProgress) {
  progressCb = onProgress;
  if (readyP) return readyP;
  readyP = new Promise((res, rej) => {
    const w = getWorker();
    const onMsg = ({ data }) => {
      if (data.type === 'ready') { ready = true; w.removeEventListener('message', onMsg); res(); }
      if (data.type === 'error' && !data.id) { w.removeEventListener('message', onMsg); readyP = null; rej(new Error(data.message)); }
    };
    w.addEventListener('message', onMsg);
    w.postMessage({ type: 'load', engine: engine() });
  });
  return readyP;
}
function gen(text, voice, speed) {
  const id = nextId++;
  return new Promise((res, rej) => { pending.set(id, { res, rej }); getWorker().postMessage({ type: 'gen', id, text, voice, speed, engine: engine() }); });
}

function ctx() {
  if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' }); out = ac.createGain(); out.connect(ac.destination); }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}

// Speak sentence-sized parts. Keeps several sentences generated ahead and schedules them gaplessly.
export async function studioSpeak(parts, { voice = 'af_heart', speed = 1, onEnd, onError } = {}) {
  const my = ++token;
  stopSources();
  try {
    await loadStudio();
    const c = ctx();
    const sentences = parts.flatMap(p => p.match(/[^.!?]+[.!?]*\s*/g) || [p]).map(x => x.trim()).filter(Boolean);
    const AHEAD = 3;
    const queue = sentences.slice(0, AHEAD).map(t => gen(t, voice, speed));
    let at = 0;
    for (let j = 0; j < sentences.length; j++) {
      const a = await queue[j];
      if (my !== token) return;
      if (j + AHEAD < sentences.length) queue.push(gen(sentences[j + AHEAD], voice, speed));
      // Start the first sentence after a small buffer; schedule the rest right after the previous one.
      if (!at || at < c.currentTime + .05) at = c.currentTime + (j === 0 ? .15 : .05);
      at = schedule(a.audio, a.sr, at) + (/[.!?]$/.test(sentences[j]) ? .12 : .04);
    }
    const wait = Math.max(0, (at - c.currentTime) * 1000);
    setTimeout(() => { if (my === token) onEnd?.(); }, wait);
  } catch (e) { if (my === token) onError?.(e); }
}
function schedule(x, sr, at) {
  const c = ctx();
  // 8 ms fades at both ends remove clicks between sentences.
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
