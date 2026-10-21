/*
 * Transcripción local con Whisper (transformers.js + ONNX Runtime en WebAssembly).
 * Corre en un worker para no bloquear la pizarra. El modelo se descarga la primera
 * vez de huggingface.co y queda en la caché del navegador: después funciona sin internet.
 *
 * Con device 'webgpu' usa la tarjeta gráfica (otra versión del modelo: codificador fp32 y
 * decodificador q4); si falla, vuelve sola a la CPU (WASM, q8) y lo avisa con 'fallback'.
 *
 * Mensajes de entrada:  { type: 'load', model, device }  ·  { type: 'transcribe', id, model, device, audio, lang }
 * Mensajes de salida:   { type: 'progress', loaded, total } · { type: 'ready', model, device }
 *                       { type: 'fallback', message } · { type: 'result', id, text, ms }
 *                       { type: 'error', id, message }
 */
import { pipeline, env } from './vendor/transformers.min.js';

env.allowLocalModels = false;
env.useBrowserCache = true;
env.backends.onnx.wasm.wasmPaths = new URL('./vendor/', import.meta.url).href;
// varios núcleos si la página está aislada (serve.js envía COOP/COEP)
env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1)) : 1;

const MODELS = { base: 'onnx-community/whisper-base', small: 'onnx-community/whisper-small' };
let current = null; // { key, device, promise }

/** Sufijo del decodificador de cada variante (transformers.js: q8 → _quantized, q4 → _q4). */
const DECODER = { wasm: 'decoder_model_merged_quantized', webgpu: 'decoder_model_merged_q4' };

/** ¿Ya está descargado? Al leerlo de la caché, transformers.js informa igual que al descargar. */
async function isCached(id, device) {
  try {
    const c = await caches.open('transformers-cache');
    return (await c.keys()).some((r) => r.url.includes(id) && r.url.includes(DECODER[device]));
  } catch { return false; }
}

async function webgpuDtype() {
  const adapter = navigator.gpu && await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error('sin WebGPU');
  // codificador siempre en fp32: en fp16 entiende mucho peor la voz con ruido o baja (75 % de
  // palabras frente a 96 % en las pruebas), aunque la voz limpia salga igual
  return { encoder_model: 'fp32', decoder_model_merged: 'q4' };
}

function load(model, device = 'wasm', dtype = null) { // dtype: solo para pruebas (comparar variantes)
  const key = model + '/' + device + (dtype ? '/' + JSON.stringify(dtype) : '');
  if (current && (current.key === key || (current.device === 'wasm' && current.fellBack && current.model === model))) return current.promise;
  const id = MODELS[model] || MODELS.small;
  const files = new Map(); // progreso agregado de todos los archivos del modelo
  const make = async (dev) => pipeline('automatic-speech-recognition', id, {
    device: dev,
    dtype: dtype || (dev === 'webgpu' ? await webgpuDtype() : 'q8'),
    progress_callback: (p) => {
      if (!cached && p.status === 'progress' && p.total) {
        files.set(p.file, [p.loaded, p.total]);
        let loaded = 0, total = 0;
        for (const [l, t] of files.values()) { loaded += l; total += t; }
        self.postMessage({ type: 'progress', loaded, total });
      }
    },
  });
  let cached = false;
  const entry = { key, model, device, fellBack: false };
  entry.promise = (async () => {
    cached = await isCached(id, device);
    if (device !== 'webgpu') return make('wasm');
    try {
      const asr = await make('webgpu');
      await asr(new Float32Array(16000), { language: 'es' }); // comprobar que de verdad funciona
      return asr;
    } catch (err) {
      console.warn('WebGPU no disponible, se usa la CPU', err);
      self.postMessage({ type: 'fallback', message: String(err && err.message || err) });
      entry.device = 'wasm'; entry.fellBack = true; files.clear();
      cached = await isCached(id, 'wasm');
      return make('wasm');
    }
  })();
  // liberar el modelo anterior (otro tamaño u otro procesador)
  if (current) current.promise.then((asr) => asr.dispose && asr.dispose(), () => {});
  current = entry;
  const promise = entry.promise;
  promise.then(() => self.postMessage({ type: 'ready', model, device: entry.device }), () => { if (current === entry) current = null; });
  return promise;
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'load') { await load(m.model, m.device, m.dtype); return; }
    if (m.type === 'transcribe') {
      const asr = await load(m.model, m.device, m.dtype);
      const t0 = performance.now();
      const out = await asr(m.audio, {
        language: m.lang,
        task: 'transcribe',
        chunk_length_s: 30,
        stride_length_s: 5,
        return_timestamps: false,
      });
      self.postMessage({ type: 'result', id: m.id, ms: performance.now() - t0, device: current && current.device, text: (Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text) || '' });
    }
  } catch (err) {
    console.error(err);
    self.postMessage({ type: 'error', id: m.id, message: String(err && err.message || err) });
  }
};
