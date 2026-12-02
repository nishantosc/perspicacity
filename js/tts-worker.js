// Runs the Kokoro neural voice off the main thread so the page never blocks the audio.
const LIB = 'https://cdn.jsdelivr.net/npm/kokoro-js@1/+esm';
const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
let tts = null, device = null, loading = null, cfg = '';

// engine: 'cpu' (default, reliable) or 'gpu'. quality: 'q8' (about 90 MB) or 'fp32' (about 330 MB, cleanest sound).
async function load(engine = 'cpu', quality = 'q8') {
  const { KokoroTTS } = await import(LIB);
  const files = {};
  const progress_callback = p => {
    if (p.status === 'progress' && p.total) {
      files[p.file] = [p.loaded, p.total];
      const v = Object.values(files);
      postMessage({ type: 'progress', pct: Math.round(100 * v.reduce((a, x) => a + x[0], 0) / v.reduce((a, x) => a + x[1], 0)) });
    }
  };
  if (engine === 'gpu' && navigator.gpu) {
    try { tts = await KokoroTTS.from_pretrained(MODEL, { dtype: 'fp32', device: 'webgpu', progress_callback }); device = 'gpu'; cfg = engine + quality; return; }
    catch { /* fall back to the processor */ }
  }
  tts = await KokoroTTS.from_pretrained(MODEL, { dtype: quality === 'fp32' ? 'fp32' : 'q8', device: 'wasm', progress_callback });
  device = 'cpu'; cfg = engine + quality;
}
function ensure(engine, quality) {
  if (!loading || cfg && cfg !== engine + quality) loading = load(engine, quality);
  return loading;
}

onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') {
      await ensure(data.engine, data.quality);
      postMessage({ type: 'ready', device });
    } else if (data.type === 'gen') {
      await ensure(data.engine, data.quality);
      const t0 = performance.now();
      const a = await tts.generate(data.text, { voice: data.voice, speed: data.speed });
      const audio = a.audio instanceof Float32Array ? a.audio.slice() : Float32Array.from(a.audio);
      postMessage({ type: 'audio', id: data.id, audio, sr: a.sampling_rate, genMs: performance.now() - t0, device }, [audio.buffer]);
    }
  } catch (e) {
    postMessage({ type: 'error', id: data.id, message: String(e?.message || e) });
  }
};
