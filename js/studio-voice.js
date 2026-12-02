// Studio voice: a neural text-to-speech model (Kokoro-82M, open source, Apache-2.0) running
// entirely in the browser. Downloaded once (about 90 MB), cached by the browser, then works offline.
const LIB = 'https://cdn.jsdelivr.net/npm/kokoro-js@1/+esm';
const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';

export const STUDIO_VOICES = [
  ['af_heart', 'Heart (US, warm)'], ['af_bella', 'Bella (US, bright)'], ['af_nicole', 'Nicole (US, soft)'],
  ['am_michael', 'Michael (US, calm)'], ['am_fenrir', 'Fenrir (US, deep)'],
  ['bf_emma', 'Emma (UK)'], ['bm_george', 'George (UK)'], ['bm_fable', 'Fable (UK, storyteller)'],
];

let ttsP = null, ready = false, ac = null, source = null, token = 0;
export const studioReady = () => ready;
export const studioSupported = () => typeof WebAssembly === 'object' && 'AudioContext' in window;

export function loadStudio(onProgress) {
  if (ttsP) return ttsP;
  ttsP = (async () => {
    const { KokoroTTS } = await import(LIB);
    const gpu = !!navigator.gpu && !/Android|iPhone|iPad/i.test(navigator.userAgent);
    const files = {};
    const tts = await KokoroTTS.from_pretrained(MODEL, {
      dtype: gpu ? 'fp32' : 'q8', device: gpu ? 'webgpu' : 'wasm',
      progress_callback: p => {
        if (p.status === 'progress' && p.total) { files[p.file] = [p.loaded, p.total]; const v = Object.values(files); onProgress?.(Math.round(100 * v.reduce((a, x) => a + x[0], 0) / v.reduce((a, x) => a + x[1], 0))); }
      },
    });
    ready = true;
    return tts;
  })();
  ttsP.catch(() => { ttsP = null; });
  return ttsP;
}

function ctx() { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac; }

// Speak sentence-sized parts in order. Generates the next part while the current one plays.
export async function studioSpeak(parts, { voice = 'af_heart', speed = 1, onEnd, onError } = {}) {
  const my = ++token;
  try {
    const tts = await loadStudio();
    // Speak sentence by sentence so the first words start quickly, keeping two sentences generated ahead.
    const sentences = parts.flatMap(p => p.match(/[^.!?]+[.!?]*\s*/g) || [p]).map(x => x.trim()).filter(Boolean);
    const gen = t => tts.generate(t, { voice, speed });
    const queue = sentences.slice(0, 2).map(gen);
    for (let j = 0; j < sentences.length; j++) {
      const audio = await queue[j];
      if (my !== token) return;
      if (j + 2 < sentences.length) queue.push(gen(sentences[j + 2]));
      await play(audio, my);
      if (my !== token) return;
    }
    onEnd?.();
  } catch (e) { if (my === token) onError?.(e); }
}
function play(audio, my) {
  return new Promise(res => {
    if (my !== token) return res();
    const c = ctx();
    const buf = c.createBuffer(1, audio.audio.length, audio.sampling_rate);
    buf.copyToChannel(audio.audio, 0);
    source = c.createBufferSource(); source.buffer = buf; source.connect(c.destination);
    source.onended = () => res();
    source.start();
  });
}
export function studioStop() { token++; try { source?.stop(); } catch { } source = null; }
