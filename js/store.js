import { $ } from './util.js';
import { toast } from './prefs.js';

/* ============================ almacenamiento (IndexedDB) ============================ */
/*
 * Los trazos se guardan en bloques de CHUNK trazos (almacén 'chunks', clave "<nota>/<capa>/<n>").
 * Como un trazo no cambia después de terminarlo, la firma de un bloque (los ids de sus trazos)
 * basta para saber si hay que reescribirlo: al dibujar solo se guarda el último bloque de la capa.
 * El registro 'data' lleva el resto (vista, textos, imágenes) y la cabecera de cada capa.
 * Store.getData() devuelve siempre la nota entera, como antes.
 */
export const CHUNK = 256;
export function chunkSig(strokes, i, end) {
  let h = end - i;
  for (let j = i; j < end; j++) { const id = strokes[j].id; for (let k = 0; k < id.length; k++) h = (h * 31 + id.charCodeAt(k)) | 0; }
  return h;
}
export const Store = {
  sigs: new Map(), // nota → Map(bloque → firma) de lo que hay guardado
  db: null,
  mem: { meta: new Map(), data: new Map(), audio: new Map(), kv: new Map() },
  changed: () => {}, // avisos para la carpeta sincronizada (put/del sin `quiet`)
  deleted: () => {},
  listeners: new Set(), // fn('put' | 'del', id) tras CADA put/del, también los `quiet` (copia automática)
  async open() {
    try {
      this.db = await new Promise((res, rej) => {
        const r = indexedDB.open('peniwiser', 4);
        r.onupgradeneeded = () => {
          const db = r.result;
          if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('data')) db.createObjectStore('data', { keyPath: 'id' });
          // grabaciones de las notas de voz: { id, noteId, blob }
          if (!db.objectStoreNames.contains('audio')) db.createObjectStore('audio', { keyPath: 'id' }).createIndex('noteId', 'noteId');
          // ajustes que no caben en localStorage (p. ej. el handle de la carpeta de notas)
          if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'k' });
          // bloques de trazos: { k: "<nota>/<capa>/<n>", noteId, strokes }
          if (!db.objectStoreNames.contains('chunks')) db.createObjectStore('chunks', { keyPath: 'k' }).createIndex('noteId', 'noteId');
        };
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    } catch (e) {
      console.warn('IndexedDB no disponible', e);
      this.db = null;
      toast('Sin almacenamiento: las notas no se guardarán al cerrar');
    }
  },
  read(store, fn) {
    if (!this.db) return Promise.resolve(fn(this.mem[store]));
    return new Promise((res, rej) => {
      const tx = this.db.transaction(store, 'readonly');
      const r = fn(tx.objectStore(store));
      tx.oncomplete = () => res(r.result);
      tx.onerror = tx.onabort = () => rej(tx.error);
    });
  },
  allMeta() { return this.read('meta', (s) => (s instanceof Map ? [...s.values()] : s.getAll())); },
  getMeta(id) { return this.read('meta', (s) => (s instanceof Map ? s.get(id) : s.get(id))); },
  /** Solo los textos de una nota (para buscar), sin cargar sus trazos. */
  async getTexts(id) {
    const rec = await this.read('data', (s) => s.get(id));
    return rec ? rec.texts || [] : [];
  },
  async getData(id) {
    if (!this.db) return this.mem.data.get(id);
    let rec, chunks;
    await new Promise((res, rej) => {
      const tx = this.db.transaction(['data', 'chunks'], 'readonly');
      const r = tx.objectStore('data').get(id);
      const c = tx.objectStore('chunks').index('noteId').getAll(id);
      tx.oncomplete = () => { rec = r.result; chunks = c.result; res(); };
      tx.onerror = tx.onabort = () => rej(tx.error);
    });
    if (!rec || !rec.split) { this.sigs.delete(id); return rec; } // formato anterior: capas dentro de 'data'
    const byKey = new Map(chunks.map((c) => [c.k, c.strokes]));
    const sigs = new Map();
    const layers = rec.layers.map(({ chunks: n, ...head }) => {
      const strokes = [];
      for (let c = 0; c < n; c++) {
        const k = `${id}/${head.id}/${c}`, part = byKey.get(k);
        if (!part) continue;
        sigs.set(k, chunkSig(part, 0, part.length));
        for (const st of part) strokes.push(st);
      }
      return { ...head, strokes };
    });
    this.sigs.set(id, sigs);
    const { split, ...rest } = rec;
    return { ...rest, layers };
  },
  async put(meta, data, quiet) {
    if (!this.db) { this.mem.meta.set(meta.id, meta); this.mem.data.set(data.id, data); }
    else {
      const id = meta.id, old = this.sigs.get(id) || new Map(), next = new Map(), writes = [];
      const heads = (data.layers || []).map(({ strokes = [], ...head }) => {
        for (let c = 0, i = 0; i < strokes.length; c++, i += CHUNK) {
          const k = `${id}/${head.id}/${c}`, end = Math.min(strokes.length, i + CHUNK), sig = chunkSig(strokes, i, end);
          next.set(k, sig);
          if (old.get(k) !== sig) writes.push({ k, noteId: id, strokes: strokes.slice(i, end) });
        }
        return { ...head, chunks: Math.ceil(strokes.length / CHUNK) };
      });
      await new Promise((res, rej) => {
        const tx = this.db.transaction(['meta', 'data', 'chunks'], 'readwrite');
        const cs = tx.objectStore('chunks');
        tx.objectStore('meta').put(meta);
        tx.objectStore('data').put({ ...data, layers: heads, split: 1 });
        for (const w of writes) cs.put(w);
        // bloques que ya no existen (capas borradas o capas que se han quedado más cortas)
        const r = cs.index('noteId').getAllKeys(id);
        r.onsuccess = () => { for (const k of r.result) if (!next.has(k)) cs.delete(k); };
        tx.oncomplete = () => { this.sigs.set(id, next); res(); };
        tx.onerror = tx.onabort = () => { this.sigs.delete(id); rej(tx.error); };
      });
    }
    for (const f of this.listeners) f('put', meta.id);
    if (!quiet) this.changed(meta.id);
  },
  async del(id, quiet) {
    if (!this.db) { this.mem.meta.delete(id); this.mem.data.delete(id); }
    else {
      await new Promise((res, rej) => {
        const tx = this.db.transaction(['meta', 'data', 'chunks'], 'readwrite');
        tx.objectStore('meta').delete(id);
        tx.objectStore('data').delete(id);
        const cs = tx.objectStore('chunks'), r = cs.index('noteId').getAllKeys(id);
        r.onsuccess = () => { for (const k of r.result) cs.delete(k); };
        this.sigs.delete(id);
        tx.oncomplete = () => res();
        tx.onerror = tx.onabort = () => rej(tx.error);
      });
    }
    for (const f of this.listeners) f('del', id);
    if (!quiet) this.deleted(id);
  },
  async kvGet(k) {
    if (!this.db) return this.mem.kv.get(k);
    const r = await this.read('kv', (s) => s.get(k));
    return r ? r.v : undefined;
  },
  kvSet(k, v) {
    if (!this.db) { this.mem.kv.set(k, v); return Promise.resolve(); }
    return new Promise((res, rej) => {
      const tx = this.db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put({ k, v });
      tx.oncomplete = () => res();
      tx.onerror = tx.onabort = () => rej(tx.error);
    });
  },
  getAudio(id) { return this.read('audio', (s) => s.get(id)); },
  audioOfNote(noteId) {
    return this.read('audio', (s) => (s instanceof Map ? [...s.values()].filter((a) => a.noteId === noteId) : s.index('noteId').getAll(noteId)));
  },
  putAudio(rec) {
    if (!this.db) { this.mem.audio.set(rec.id, rec); return Promise.resolve(); }
    return new Promise((res, rej) => {
      const tx = this.db.transaction('audio', 'readwrite');
      tx.objectStore('audio').put(rec);
      tx.oncomplete = () => res();
      tx.onerror = tx.onabort = () => rej(tx.error);
    });
  },
  /** Borra las grabaciones de una nota, salvo las de `keep` (ids aún en uso). */
  delAudioOfNote(noteId, keep) {
    if (!this.db) {
      for (const [k, v] of this.mem.audio) if (v.noteId === noteId && !(keep && keep.has(k))) this.mem.audio.delete(k);
      return Promise.resolve();
    }
    return new Promise((res, rej) => {
      const tx = this.db.transaction('audio', 'readwrite');
      const s = tx.objectStore('audio');
      const r = s.index('noteId').getAllKeys(noteId);
      r.onsuccess = () => { for (const k of r.result) if (!keep || !keep.has(k)) s.delete(k); };
      tx.oncomplete = () => res();
      tx.onerror = tx.onabort = () => rej(tx.error);
    });
  },
};
