/*
 * Transcripción local con Whisper (transformers.js + ONNX Runtime en WebAssembly).
 * Corre en un worker para no bloquear la pizarra. El modelo se descarga la primera
 * vez de huggingface.co y queda en la caché del navegador: después funciona sin internet.
 *
 * Mensajes de entrada:  { type: 'load', model }  ·  { type: 'transcribe', id, model, audio, lang }
 * Mensajes de salida:   { type: 'progress', loaded, total } · { type: 'ready', model }
 *                       { type: 'result', id, text } · { type: 'error', id, message }
 */
import { pipeline, env } from './vendor/transformers.min.js';

env.allowLocalModels = false;
env.useBrowserCache = true;
env.backends.onnx.wasm.wasmPaths = new URL('./vendor/', import.meta.url).href;
// varios núcleos si la página está aislada (serve.js envía COOP/COEP)
env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1)) : 1;

const MODELS = { base: 'onnx-community/whisper-base', small: 'onnx-community/whisper-small' };
let current = null; // { model, promise }

/** ¿Ya está descargado? Al leerlo de la caché, transformers.js informa igual que al descargar. */
async function isCached(id) {
  try {
    const c = await caches.open('transformers-cache');
    return (await c.keys()).some((r) => r.url.includes(id) && r.url.includes('decoder_model_merged'));
  } catch { return false; }
}

function load(model) {
  if (current && current.model === model) return current.promise;
  const id = MODELS[model] || MODELS.small;
  const files = new Map(); // progreso agregado de todos los archivos del modelo
  const promise = isCached(id).then((cached) => pipeline('automatic-speech-recognition', id, {
    device: 'wasm',
    dtype: 'q8',
    progress_callback: (p) => {
      if (!cached && p.status === 'progress' && p.total) {
        files.set(p.file, [p.loaded, p.total]);
        let loaded = 0, total = 0;
        for (const [l, t] of files.values()) { loaded += l; total += t; }
        self.postMessage({ type: 'progress', loaded, total });
      }
    },
  }));
  current = { model, promise };
  promise.then(() => self.postMessage({ type: 'ready', model }), () => { if (current && current.promise === promise) current = null; });
  return promise;
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'load') { await load(m.model); return; }
    if (m.type === 'transcribe') {
      const asr = await load(m.model);
      const out = await asr(m.audio, {
        language: m.lang,
        task: 'transcribe',
        chunk_length_s: 30,
        stride_length_s: 5,
        return_timestamps: false,
      });
      self.postMessage({ type: 'result', id: m.id, text: (Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text) || '' });
    }
  } catch (err) {
    console.error(err);
    self.postMessage({ type: 'error', id: m.id, message: String(err && err.message || err) });
  }
};
