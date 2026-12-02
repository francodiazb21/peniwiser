import { Store } from './store.js';
import { extOf } from './backup.js';
import { isBlank, mediaIds, typeOfExt } from './sync.js';

/* ============================ copia automática en el disco ============================ */
/*
 * Las notas viven en IndexedDB, y el navegador puede borrarla (borrar datos de navegación, limpiezas,
 * falta de espacio) sin que Peniwiser se entere. Por eso cada nota guardada se escribe también en el disco,
 * a través del servidor local (serve.js → %LOCALAPPDATA%\Peniwiser\notas), y al abrir Peniwiser:
 *   - se recupera la nota que falte aquí, o que aquí esté vacía y en el disco no;
 *   - se sube al disco la que el disco no tenga (o tenga más vieja).
 * Sin el servidor de Peniwiser (p. ej. una web estática) no hace nada.
 */
const BASE = '/__peniwiser/respaldo', GAP = 8000; // como mucho una escritura por nota cada 8 s
export const autocopia = { ok: false, dir: '', ajustes: {}, last: 0, count: 0 };
const onDisk = new Map(); // id → `updated` de la versión que hay en el disco
const known = new Set(); // "nota/medio" que ya están en el disco
const timers = new Map(), lastWrite = new Map();
let chain = Promise.resolve();
const run = (fn) => (chain = chain.then(fn, fn).catch((e) => console.warn('copia automática', e)));

async function api(path, opts = {}) {
  const r = await fetch(BASE + path, { ...opts, headers: { 'X-Peniwiser': '1', ...(opts.headers || {}) } });
  if (!r.ok) throw new Error(`copia automática ${path}: ${r.status}`);
  return r;
}

/** Al arrancar, antes de abrir ninguna nota. Devuelve cuántas notas se recuperaron del disco. */
export async function autocopiaInit() {
  let list;
  try { list = await (await api('')).json(); } catch { return 0; }
  autocopia.ok = true; autocopia.dir = list.dir; autocopia.ajustes = list.ajustes || {};
  Store.listeners.add((kind, id) => (kind === 'put' ? queue(id) : remove(id)));
  const locals = new Map((await Store.allMeta()).map((m) => [m.id, m]));
  let restored = 0;
  for (const r of list.notes) {
    onDisk.set(r.id, r.updated);
    for (const f of r.media) known.add(r.id + '/' + f.replace(/\.[^.]*$/, ''));
    const L = locals.get(r.id);
    // aquí no está, o es más vieja, o está vacía (p. ej. recreada por un enlace de Cerebro) y en el disco no
    const take = !L || r.updated > L.updated || (!r.blank && r.updated !== L.updated && isBlank(await Store.getData(r.id)));
    if (!take) continue;
    try { await restore(r); locals.set(r.id, { updated: r.updated }); restored++; }
    catch (e) { console.warn('no se pudo recuperar del disco', r.id, e); }
  }
  for (const [id, L] of locals) if (onDisk.get(id) !== L.updated) queue(id, true);
  autocopia.count = locals.size;
  return restored;
}
async function restore(r) {
  const doc = await (await api('/' + r.id)).json();
  for (const mid of mediaIds(doc.data)) {
    const file = r.media.find((f) => f.replace(/\.[^.]*$/, '') === mid);
    if (!file || (await Store.getAudio(mid))) continue;
    const blob = await (await api(`/${r.id}/media/${file}`)).blob();
    await Store.putAudio({ id: mid, noteId: r.id, blob: new Blob([blob], { type: typeOfExt(file.split('.').pop()) || blob.type }) });
  }
  await Store.put(doc.meta, { ...doc.data, id: r.id }, true);
}

function queue(id, now) {
  if (!autocopia.ok || timers.has(id)) return;
  const wait = now ? 0 : Math.max(1500, (lastWrite.get(id) || 0) + GAP - Date.now());
  timers.set(id, setTimeout(() => run(async () => { timers.delete(id); await write(id); }), wait));
}
async function write(id) {
  const [meta, data] = await Promise.all([Store.getMeta(id), Store.getData(id)]);
  if (!meta || !data || onDisk.get(id) === meta.updated) return; // solo la vista cambió, o ya está
  // los medios primero: así nota.json nunca apunta a un archivo que aún no está
  for (const mid of mediaIds(data)) {
    if (known.has(id + '/' + mid)) continue;
    const rec = await Store.getAudio(mid);
    if (!rec || !rec.blob) continue;
    await api(`/${id}/media/${mid}.${extOf(rec.blob.type)}`, { method: 'PUT', body: rec.blob });
    known.add(id + '/' + mid);
  }
  await api('/' + id, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ app: 'peniwiser', version: 1, meta, data }) });
  onDisk.set(id, meta.updated); lastWrite.set(id, Date.now()); autocopia.last = Date.now();
  // el servidor quita los medios que la nota ya no usa: si vuelven (deshacer), hay que subirlos otra vez
  const used = new Set(mediaIds(data));
  for (const k of known) if (k.startsWith(id + '/') && !used.has(k.slice(id.length + 1))) known.delete(k);
}
function remove(id) {
  if (!autocopia.ok) return;
  clearTimeout(timers.get(id)); timers.delete(id);
  run(async () => { await api('/' + id, { method: 'DELETE' }); onDisk.delete(id); });
}
/** Escribe ya lo pendiente (al ocultar o cerrar la ventana). */
export function autocopiaFlush() {
  for (const [id, t] of timers) { clearTimeout(t); timers.delete(id); run(() => write(id)); }
  return chain;
}
/** Recuerda (fuera del navegador) qué carpeta sincronizada se usaba, para pedirla otra vez si el navegador la olvida. */
export function rememberFolder(name) {
  if (!autocopia.ok || (autocopia.ajustes.carpeta || null) === (name || null)) return;
  autocopia.ajustes = { ...autocopia.ajustes, carpeta: name || null };
  run(() => api('/_ajustes', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(autocopia.ajustes) }));
}
export const openAutocopiaDir = () => api('/_abrir', { method: 'POST' }).catch(() => {});
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') autocopiaFlush(); });
addEventListener('pagehide', () => autocopiaFlush());
