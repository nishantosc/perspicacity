// Runs the Kokoro neural voice off the main thread so the page never blocks the audio.
const LIB = 'https://cdn.jsdelivr.net/npm/kokoro-js@1/+esm';
const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
let tts = null, device = null, loading = null;

async function load(want) {
  const { KokoroTTS } = await import(LIB);
  const tryGpu = want !== 'cpu' && typeof navigator !== 'undefined' && !!navigator.gpu;
  const files = {};
  const progress_callback = p => {
    if (p.status === 'progress' && p.total) {
      files[p.file] = [p.loaded, p.total];
      const v = Object.values(files);
      postMessage({ type: 'progress', pct: Math.round(100 * v.reduce((a, x) => a + x[0], 0) / v.reduce((a, x) => a + x[1], 0)) });
    }
  };
  if (tryGpu && want !== 'cpu') {
    try { tts = await KokoroTTS.from_pretrained(MODEL, { dtype: 'fp32', device: 'webgpu', progress_callback }); device = 'gpu'; return; }
    catch { /* fall back to CPU */ }
  }
  tts = await KokoroTTS.from_pretrained(MODEL, { dtype: 'q8', device: 'wasm', progress_callback });
  device = 'cpu';
}

// Detect broken output (static): NaNs, clipping everywhere, or noise-like zero-crossing rates.
function looksBroken(x) {
  if (!x.length) return true;
  let zc = 0, clip = 0, sum = 0, nan = 0;
  for (let i = 1; i < x.length; i++) { const v = x[i]; if (Number.isNaN(v)) { nan++; continue; } if ((v >= 0) !== (x[i - 1] >= 0)) zc++; if (Math.abs(v) > .98) clip++; sum += v * v; }
  const zcr = zc / x.length, rms = Math.sqrt(sum / x.length);
  return nan > 0 || clip / x.length > .01 || zcr > .32 || rms > .45 || rms < .002;
}

onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') {
      loading ||= load(data.engine).then(() => postMessage({ type: 'ready', device }));
      await loading;
    } else if (data.type === 'gen') {
      if (!tts) { loading ||= load(data.engine); await loading; }
      let a = await tts.generate(data.text, { voice: data.voice, speed: data.speed });
      if (device === 'gpu' && looksBroken(a.audio)) {
        // This GPU produces static with the model: switch to the reliable CPU path for good.
        postMessage({ type: 'switched', device: 'cpu' });
        tts = null; loading = load('cpu'); await loading;
        a = await tts.generate(data.text, { voice: data.voice, speed: data.speed });
      }
      const audio = a.audio instanceof Float32Array ? a.audio : Float32Array.from(a.audio);
      postMessage({ type: 'audio', id: data.id, audio, sr: a.sampling_rate }, [audio.buffer]);
    }
  } catch (e) {
    postMessage({ type: 'error', id: data.id, message: String(e?.message || e) });
  }
};
