import { activateKey, hasLicense } from './license.js';
import { $, uid } from './util.js';
import { prefs, savePrefs, toast, tr } from './prefs.js';
import { Store } from './store.js';
import { metaCache, note, saveNow, setMetaCache } from './note.js';
import { isAudio } from './texts.js';
import { renderNotesList } from './notes.js';
import { download } from './export.js';
import { folder, folderOk, freshMediaIds } from './sync.js';
import { settingsOpen, settingsTab, showSettingsTab } from './settings.js';

/*
 * Copia de seguridad .peniwiser: un zip con la misma estructura que la carpeta sincronizada
 *   index.json                  ← { app, version, exported, notes: [{ meta, media: [{ id, file, type }] }] }
 *   <idNota>/nota.json          ← trazos, capas, textos, flechas, vista
 *   <idNota>/media/<id>.<ext>   ← audios e imágenes, tal cual (sin base64)
 * Los medios se guardan sin comprimir (ya lo están) y el JSON con deflate.
 * El zip se arma con trozos de Blob, así que los audios no se cargan en memoria.
 */
export const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
export function crc32(buf, crc = 0) {
  crc = ~crc;
  for (let i = 0; i < buf.length; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 255] ^ (crc >>> 8);
  return ~crc >>> 0;
}
export async function crcOfBlob(blob) {
  const r = blob.stream().getReader();
  let c = 0;
  for (;;) { const { done, value } = await r.read(); if (done) return c; c = crc32(value, c); }
}
export async function deflateRaw(bytes) {
  try { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); }
  catch { return null; } // sin CompressionStream: se guarda sin comprimir
}
export function zipWriter() {
  const parts = [], central = [], enc = new TextEncoder();
  let offset = 0, count = 0;
  const d = new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return {
    /** `data`: texto (se comprime) o Blob (se guarda tal cual). */
    async add(name, data) {
      const nb = enc.encode(name);
      let body, method = 0, crc, size;
      if (typeof data === 'string') {
        const raw = enc.encode(data);
        crc = crc32(raw); size = raw.length;
        const z = await deflateRaw(raw);
        if (z && z.length < size) { body = z; method = 8; } else body = raw;
      } else { crc = await crcOfBlob(data); size = data.size; body = data; }
      const csize = body.size ?? body.length;
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, method, true);
      h.setUint16(10, time, true); h.setUint16(12, date, true); h.setUint32(14, crc, true);
      h.setUint32(18, csize, true); h.setUint32(22, size, true); h.setUint16(26, nb.length, true);
      parts.push(h.buffer, nb, body);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, method, true);
      c.setUint16(12, time, true); c.setUint16(14, date, true); c.setUint32(16, crc, true);
      c.setUint32(20, csize, true); c.setUint32(24, size, true); c.setUint16(28, nb.length, true); c.setUint32(42, offset, true);
      central.push(c.buffer, nb);
      offset += 30 + nb.length + csize;
      count++;
    },
    finish() {
      const cdSize = central.reduce((s, p) => s + p.byteLength, 0);
      const e = new DataView(new ArrayBuffer(22));
      e.setUint32(0, 0x06054b50, true); e.setUint16(8, count, true); e.setUint16(10, count, true);
      e.setUint32(12, cdSize, true); e.setUint32(16, offset, true);
      return new Blob([...parts, ...central, e.buffer], { type: 'application/zip' });
    },
  };
}
/** Lee un zip por trozos: solo carga cada archivo cuando se pide. */
export async function zipReader(file) {
  const tailLen = Math.min(file.size, 22 + 65535);
  const tail = new DataView(await file.slice(file.size - tailLen).arrayBuffer());
  let eo = -1;
  for (let i = tailLen - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eo = i; break; }
  if (eo < 0) throw new Error('zip sin directorio');
  const count = tail.getUint16(eo + 10, true), cdSize = tail.getUint32(eo + 12, true), cdOff = tail.getUint32(eo + 16, true);
  const cd = new DataView(await file.slice(cdOff, cdOff + cdSize).arrayBuffer());
  const dec = new TextDecoder(), entries = new Map();
  for (let i = 0, p = 0; i < count; i++) {
    if (cd.getUint32(p, true) !== 0x02014b50) throw new Error('zip dañado');
    const nl = cd.getUint16(p + 28, true);
    entries.set(dec.decode(new Uint8Array(cd.buffer, p + 46, nl)), {
      method: cd.getUint16(p + 10, true), crc: cd.getUint32(p + 16, true), csize: cd.getUint32(p + 20, true), off: cd.getUint32(p + 42, true),
    });
    p += 46 + nl + cd.getUint16(p + 30, true) + cd.getUint16(p + 32, true);
  }
  async function blob(name, type = '') {
    const e = entries.get(name);
    if (!e) throw new Error('falta ' + name);
    const h = new DataView(await file.slice(e.off, e.off + 30).arrayBuffer());
    const start = e.off + 30 + h.getUint16(26, true) + h.getUint16(28, true);
    const raw = file.slice(start, start + e.csize, type);
    if (e.method === 0) return raw;
    if (e.method === 8) return new Blob([await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob()], { type });
    throw new Error('compresión no admitida');
  }
  return {
    blob,
    async json(name) {
      const bytes = new Uint8Array(await (await blob(name)).arrayBuffer());
      if (crc32(bytes) !== entries.get(name).crc) throw new Error('dañado ' + name);
      return JSON.parse(dec.decode(bytes));
    },
  };
}
export const MEDIA_EXT = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/bmp': 'bmp', 'image/avif': 'avif' };
export const extOf = (type) => MEDIA_EXT[String(type).split(';')[0].trim().toLowerCase()] || 'bin';
export const dateStamp = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export let backingUp = false;
export async function exportBackup() {
  if (backingUp) return;
  backingUp = true;
  toast('Preparando la copia…');
  try {
    await saveNow();
    const zip = zipWriter(), index = [];
    for (const m of await Store.allMeta()) {
      const data = await Store.getData(m.id);
      if (!data) continue;
      const used = new Set([...(data.texts || []).filter(isAudio).map((t) => t.id), ...(data.images || []).map((im) => im.id)]);
      const media = [];
      for (const a of await Store.audioOfNote(m.id)) {
        if (!used.has(a.id) || !a.blob) continue;
        const file = `${m.id}/media/${a.id}.${extOf(a.blob.type)}`;
        await zip.add(file, a.blob);
        media.push({ id: a.id, file, type: a.blob.type });
      }
      await zip.add(`${m.id}/nota.json`, JSON.stringify({ app: 'peniwiser', version: 1, meta: m, data }));
      index.push({ meta: m, media });
    }
    // la clave de Pro va en la copia: así no se pierde al cambiar de equipo
    await zip.add('index.json', JSON.stringify({ app: 'peniwiser', version: 3, exported: Date.now(), license: prefs.licenseKey || undefined, notes: index }));
    download(zip.finish(), `peniwiser-copia-${dateStamp()}.peniwiser`);
    prefs.lastBackup = Date.now(); prefs.backupSnooze = 0; savePrefs();
    hideBackupReminder();
    if (settingsOpen && settingsTab === 'data') showSettingsTab('data');
    toast(`Copia guardada (${index.length} notas)`);
  } catch (err) {
    console.error(err);
    toast('No se pudo guardar la copia');
  } finally { backingUp = false; }
}
export async function importBackup(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let items;
  try {
    const sig = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    if (sig[0] === 0x50 && sig[1] === 0x4b && sig[2] === 3 && sig[3] === 4) {
      const z = await zipReader(file);
      const idx = await z.json('index.json');
      if (idx.app !== 'peniwiser' || !Array.isArray(idx.notes)) throw new Error('formato');
      if (idx.license && !hasLicense()) await activateKey(idx.license);
      items = idx.notes.map(({ meta, media }) => ({
        meta, data: async () => { const j = await z.json(`${meta.id}/nota.json`); return j.app === 'peniwiser' && j.data ? j.data : j; },
        media: (media || []).map((x) => ({ id: x.id, blob: () => z.blob(x.file, x.type) })),
      }));
    } else {
      // copias .json antiguas (versión 2): medios en base64 dentro del JSON
      const json = JSON.parse(await file.text());
      if (json.app !== 'peniwiser') throw new Error('formato');
      // archivos de una carpeta sincronizada: la lista (index.json) o una nota suelta (<id>/nota.json)
      if (Array.isArray(json.notes) && json.notes.length && !json.notes.some((n) => n && n.meta)) {
        toast('Ese archivo es la lista de una carpeta sincronizada: elige la carpeta entera en Configuración → Datos y copias → Elegir carpeta');
        return;
      }
      if (json.meta && json.data && !json.notes) json.notes = [{ meta: json.meta, data: json.data }];
      if (!Array.isArray(json.notes)) throw new Error('formato');
      items = json.notes.map(({ meta, data, audio }) => ({
        meta, data: async () => data,
        media: (audio || []).map((a) => ({ id: a.id, blob: async () => (await fetch(a.data)).blob() })),
      }));
    }
  } catch (err) {
    console.error(err);
    toast('El archivo no es una copia válida de Peniwiser');
    return;
  }
  await saveNow();
  const existing = new Set((await Store.allMeta()).map((m) => m.id));
  let count = 0, failed = 0;
  for (const { meta, data: getData, media } of items) {
    try {
      const data = meta && await getData();
      if (!data) continue;
      let id = meta.id, remap = new Map();
      // al duplicar una nota existente, sus audios e imágenes necesitan ids nuevos
      if (existing.has(id)) { id = uid(); meta.name += ' ' + tr('(restaurada)'); remap = freshMediaIds(data); }
      await Store.put({ ...meta, id }, { ...data, id });
      for (const a of media) {
        try { await Store.putAudio({ id: remap.get(a.id) || a.id, noteId: id, blob: await a.blob() }); }
        catch (err) { console.warn('medio no restaurado', err); failed++; }
      }
      count++;
    } catch (err) { console.warn('nota no restaurada', err); failed++; }
  }
  setMetaCache(await Store.allMeta());
  renderNotesList();
  toast(failed ? `${count} notas restauradas (${failed} elementos dañados)` : `${count} notas restauradas`);
}

/* ---- protección del almacenamiento y recordatorio de copia ---- */
export const DAY = 86400000;
export async function protectStorage() {
  try {
    if (!navigator.storage || !navigator.storage.persist) return false;
    // Edge y Chrome lo conceden sin preguntar si la web se usa a menudo (o está instalada)
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch { return false; }
}
export const fmtBytes = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : n < 1024 ** 3 ? `${(n / 1024 ** 2).toFixed(1).replace('.', ',')} MB` : `${(n / 1024 ** 3).toFixed(1).replace('.', ',')} GB`);
export const backupEl = $('#backupReminder');
export function checkBackupReminder() {
  const now = Date.now();
  if (!prefs.backupSince) { prefs.backupSince = now; savePrefs(); }
  const lastEdit = metaCache.reduce((t, m) => Math.max(t, m.updated || 0), note ? note.updated || 0 : 0);
  const since = prefs.lastBackup || prefs.backupSince;
  const due = !(folder && folderOk) && prefs.backupDays > 0 && lastEdit > (prefs.lastBackup || 0) && now - since > prefs.backupDays * DAY && now > prefs.backupSnooze;
  if (!due) { hideBackupReminder(); return; }
  const days = Math.floor((now - since) / DAY);
  backupEl.innerHTML = `
    <span>${prefs.lastBackup ? `Tu última copia de seguridad es de hace ${days} días.` : 'Aún no has guardado ninguna copia de seguridad.'}</span>
    <button class="btn primary" data-a="save">Guardar copia</button>
    <button class="btn ghost" data-a="later">Más tarde</button>`;
  backupEl.querySelector('[data-a="save"]').addEventListener('click', exportBackup);
  backupEl.querySelector('[data-a="later"]').addEventListener('click', () => { prefs.backupSnooze = now + DAY; savePrefs(); hideBackupReminder(); });
  backupEl.hidden = false;
}
export function hideBackupReminder() { backupEl.hidden = true; backupEl.innerHTML = ''; }
