import { $, esc, uid } from './util.js';
import { ask, toast, tr } from './prefs.js';
import { Store } from './store.js';
import { createNote, hydrateNote, note, saveNow, setMetaCache, view } from './note.js';
import { isAudio } from './texts.js';
import { leaveNote, openNote, relTime, renderNotesList, setNote } from './notes.js';
import { MEDIA_EXT, extOf, hideBackupReminder } from './backup.js';
import { settingsEl, settingsOpen, settingsTab } from './settings.js';
import { autocopia, rememberFolder } from './autocopia.js';
import { dropboxAccount, dropboxConnect, dropboxDisconnect, dropboxHandleRedirect, dropboxKey, dropboxLoad, dropboxRoot } from './dropbox.js';

/* ============================ carpeta sincronizada ============================ */
/*
 * El usuario elige una carpeta (mejor dentro de OneDrive, Google Drive o Dropbox) y Peniwiser
 * guarda allí una copia de cada nota; el programa de sincronización la lleva a los otros equipos.
 * O conecta su cuenta de Dropbox (dropbox.js): un objeto con la misma forma que una carpeta,
 * así que todo lo de abajo sirve igual para los dos.
 * IndexedDB sigue siendo lo principal: la carpeta se actualiza unos segundos después.
 *   index.json                 ← lista de notas (solo informativa: manda lo que hay en las carpetas)
 *   <idNota>/nota.json         ← { app, version, meta, data }
 *   <idNota>/media/<id>.<ext>  ← audios e imágenes (se escriben una vez; no cambian)
 *   _borradas/<idNota>         ← marca de nota borrada, para borrarla también en los otros equipos
 * `folderState[id] = { mod, updated }` recuerda cómo estaban el archivo y la nota en la última
 * sincronización: así se distingue quién cambió qué y no se sobrescribe nada en silencio.
 */
export const FOLDER_GAP = 4000; // como mucho una escritura por nota cada 4 s (no saturar OneDrive)
/** Tipo MIME de una extensión (la tabla inversa de MEDIA_EXT). */
export const typeOfExt = (ext) => (Object.entries(MEDIA_EXT).find(([, e]) => e === ext) || [])[0];
export const folderEl = $('#folderBanner');
export let folder = null, folderOk = false, folderState = {}, folderStatus = 'off', folderErr = '', folderLast = 0;
export let folderChain = Promise.resolve(), indexTimer = 0, stateTimer = 0, lastScan = 0;
export const folderTimers = new Map(), folderWritten = new Map(), folderMedia = new Set();
export const inFolder = (fn) => (folderChain = folderChain.then(fn, fn).catch(folderFail));
export const mediaIds = (data) => [...(data.texts || []).filter(isAudio).map((t) => t.id), ...(data.images || []).map((im) => im.id)];
export const isNotFound = (e) => e && (e.name === 'NotFoundError' || e.name === 'TypeMismatchError');
/** Identidad de la versión de un archivo: su fecha, o la revisión en Dropbox (que la sabe sin descargarlo). */
export const modOf = async (fh) => (fh.modified ? fh.modified() : (await fh.getFile()).lastModified);
const syncDot = $('#syncDot');
const STATUS_TEXT = { ok: 'Sincronizada', pending: 'Guardando cambios…', offline: 'Sin conexión: se sincronizará al volver', error: 'Error al sincronizar', perm: 'Falta el permiso de la carpeta' };

export async function writeFile(dir, name, content) {
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable(); // escribe en un archivo aparte y lo sustituye entero al cerrar
  await w.write(content);
  await w.close();
  return fh;
}
export async function tryFile(dir, name) { try { return await dir.getFileHandle(name); } catch (e) { if (isNotFound(e)) return null; throw e; } }
export async function tryDir(dir, name) { try { return await dir.getDirectoryHandle(name); } catch (e) { if (isNotFound(e)) return null; throw e; } }

export function setFolderStatus(s, err = '') {
  folderStatus = s; folderErr = err;
  if (s === 'ok') folderLast = Date.now();
  // punto junto al título: sincronizada / guardando / sin conexión / error
  syncDot.hidden = s === 'off';
  syncDot.className = 'sd-' + s;
  syncDot.title = tr(STATUS_TEXT[s] || '') + (folder ? ' · ' + folder.name : '');
  if (s === 'perm' || s === 'error') {
    folderEl.innerHTML = s === 'perm'
      ? `<span>Peniwiser necesita permiso para usar la carpeta «${esc(folder.name)}».</span><button class="btn primary" data-a="go">Reconectar</button>`
      : `<span>${esc(err)}</span><button class="btn primary" data-a="go">Reintentar</button>`;
    folderEl.querySelector('[data-a="go"]').addEventListener('click', reconnectFolder);
    folderEl.hidden = false;
  } else { folderEl.hidden = true; folderEl.innerHTML = ''; }
  if (settingsOpen && settingsTab === 'data') renderFolderRow();
}
export function folderFail(e) {
  console.error('carpeta', e);
  if (!folder) return;
  if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) { folderOk = false; setFolderStatus('perm'); }
  else if ((e && e.name === 'NetworkError') || !navigator.onLine) setFolderStatus('offline');
  else if (isNotFound(e)) setFolderStatus('error', `No se encuentra la carpeta «${folder.name}». ¿La has movido o borrado?`);
  else setFolderStatus('error', `No se pudo sincronizar con la carpeta «${folder.name}».`);
}
export function saveFolderState() { clearTimeout(stateTimer); stateTimer = setTimeout(() => Store.kvSet('folderState', folderState).catch(() => {}), 500); }

export async function folderInit() {
  // ¿vuelve de conectar Dropbox?
  try {
    if (await dropboxHandleRedirect()) { await useFolder(dropboxRoot()); return; }
  } catch (e) { console.error(e); toast('No se pudo conectar con Dropbox'); }
  try {
    folder = (await Store.kvGet('folder')) || null;
    folderState = (await Store.kvGet('folderState')) || {};
  } catch { folder = null; }
  if (folder && folder.dropbox && !folder.entries) folder = (await dropboxLoad().catch(() => false)) ? dropboxRoot() : null;
  if (!folder || (!folder.dropbox && !window.showDirectoryPicker)) { folder = null; lostFolderHint(); return; }
  rememberFolder(folder.dropbox ? null : folder.name);
  // Edge y Chrome recuerdan el permiso si se eligió "Permitir en todas las visitas"
  try {
    if ((await folder.queryPermission({ mode: 'readwrite' })) === 'granted') { folderOk = true; await folderScan(true); }
    else setFolderStatus('perm');
  } catch (e) { folderFail(e); }
}
/** El navegador olvidó la carpeta (se borraron sus datos), pero la copia automática la recuerda: pedirla otra vez. */
function lostFolderHint() {
  const name = autocopia.ajustes && autocopia.ajustes.carpeta;
  if (!name || !window.showDirectoryPicker) return;
  folderEl.innerHTML = `<span>${esc(tr('Peniwiser guardaba tus notas también en la carpeta'))} «${esc(name)}». ${esc(tr('Vuelve a elegirla para seguir sincronizando.'))}</span><button class="btn primary" data-a="go">${esc(tr('Elegir carpeta'))}</button><button class="btn" data-a="no">${esc(tr('Ya no la uso'))}</button>`;
  folderEl.querySelector('[data-a="go"]').addEventListener('click', chooseFolder);
  folderEl.querySelector('[data-a="no"]').addEventListener('click', () => { rememberFolder(null); folderEl.hidden = true; folderEl.innerHTML = ''; });
  folderEl.hidden = false;
}
export async function reconnectFolder() {
  if (!folder) return;
  try {
    if ((await folder.requestPermission({ mode: 'readwrite' })) !== 'granted') { toast('Sin permiso no se puede usar la carpeta'); return; }
  } catch (e) { folderFail(e); return; }
  folderOk = true;
  await folderScan(true);
}
export async function chooseFolder() {
  let h;
  try { h = await window.showDirectoryPicker({ id: 'peniwiser', mode: 'readwrite', startIn: 'desktop' }); }
  catch (e) {
    if (e.name !== 'AbortError') toast('El navegador no deja usar esa carpeta. Prueba con una subcarpeta, p. ej. Escritorio\\Peniwiser.');
    return;
  }
  try {
    // si no es ya una carpeta de Peniwiser y tiene otras cosas, mejor una subcarpeta propia
    if (h.name.toLowerCase() !== 'peniwiser' && !(await tryFile(h, 'index.json'))) {
      let other = false;
      for await (const _ of h.keys()) { other = true; break; }
      if (other && ask(`«${h.name}» ya tiene otros archivos.\n¿Crear dentro una carpeta «Peniwiser» para las notas?`)) h = await h.getDirectoryHandle('Peniwiser', { create: true });
    }
  } catch (e) { console.error(e); toast('No se pudo usar esa carpeta'); return; }
  await useFolder(h);
}
export async function useFolder(h) {
  for (const t of folderTimers.values()) clearTimeout(t);
  folderTimers.clear(); folderMedia.clear(); folderWritten.clear();
  folder = h; folderOk = true; folderState = {};
  rememberFolder(h.dropbox ? null : h.name);
  // Dropbox no se puede guardar como handle: basta con una marca (los tokens van aparte)
  await Store.kvSet('folder', h.dropbox ? { dropbox: true } : h).catch(() => {});
  await Store.kvSet('folderState', folderState).catch(() => {});
  hideBackupReminder();
  await folderScan(true);
  if (folderStatus === 'ok') toast(`Las notas se guardan también en «${h.name}»`);
}
export async function forgetFolder() {
  await folderChain;
  if (folder && folder.dropbox) await dropboxDisconnect();
  for (const t of folderTimers.values()) clearTimeout(t);
  folderTimers.clear();
  folder = null; folderOk = false; folderState = {};
  rememberFolder(null);
  await Store.kvSet('folder', null).catch(() => {});
  await Store.kvSet('folderState', {}).catch(() => {});
  setFolderStatus('off');
}

/* ---- escritura ---- */
export function folderQueue(id) {
  if (!folder || !folderOk || folderTimers.has(id)) return;
  const wait = Math.max(1000, (folderWritten.get(id) || 0) + FOLDER_GAP - Date.now());
  folderTimers.set(id, setTimeout(() => inFolder(async () => {
    folderTimers.delete(id);
    try { await writeNote(id); }
    catch (e) {
      // Dropbox rechazó la subida porque otro equipo la cambió: repasar (resuelve el conflicto)
      if (e.name !== 'ConflictError') throw e;
      await scanFolder();
    }
    scheduleIndex();
    if (!folderTimers.size) setFolderStatus('ok');
  }), wait));
  if (folderStatus === 'ok') setFolderStatus('pending');
}
/** Antes de cerrar o cambiar de carpeta: escribir ya lo pendiente. */
export function folderFlush() {
  for (const [id, t] of folderTimers) { clearTimeout(t); folderTimers.delete(id); inFolder(() => writeNote(id)); }
  return inFolder(() => (folderStatus === 'pending' ? setFolderStatus('ok') : null));
}
export async function writeNote(id) {
  if (!folder || !folderOk) return;
  const [meta, data] = await Promise.all([Store.getMeta(id), Store.getData(id)]);
  if (!meta || !data) return;
  const dir = await folder.getDirectoryHandle(id, { create: true });
  // los medios primero: así nota.json nunca apunta a un archivo que aún no está
  const ids = mediaIds(data);
  let md = await tryDir(dir, 'media');
  if (!md && ids.length) md = await dir.getDirectoryHandle('media', { create: true });
  for (const mid of ids) {
    if (folderMedia.has(id + '/' + mid)) continue;
    const rec = await Store.getAudio(mid);
    if (!rec || !rec.blob) continue;
    const name = `${mid}.${extOf(rec.blob.type)}`;
    if (!(await tryFile(md, name))) await writeFile(md, name, rec.blob);
    folderMedia.add(id + '/' + mid);
  }
  // medios que la nota ya no usa (solo con la nota cerrada: deshacer podría recuperarlos)
  if (md && id !== note.id) {
    const keep = new Set(ids);
    for await (const name of md.keys()) if (!keep.has(name.replace(/\.[^.]*$/, ''))) await md.removeEntry(name).catch(() => {});
  }
  const fh = await writeFile(dir, 'nota.json', JSON.stringify({ app: 'peniwiser', version: 1, meta, data }));
  folderState[id] = { mod: await modOf(fh), updated: meta.updated };
  folderWritten.set(id, Date.now());
  saveFolderState();
}
export function folderDelete(id) {
  if (!folder || !folderOk) return;
  clearTimeout(folderTimers.get(id)); folderTimers.delete(id);
  inFolder(async () => {
    await folder.removeEntry(id, { recursive: true }).catch((e) => { if (!isNotFound(e)) throw e; });
    await writeFile(await folder.getDirectoryHandle('_borradas', { create: true }), id, '');
    delete folderState[id];
    saveFolderState();
    scheduleIndex();
  });
}
export function scheduleIndex() {
  clearTimeout(indexTimer);
  indexTimer = setTimeout(() => inFolder(async () => {
    if (!folder || !folderOk) return;
    const notes = (await Store.allMeta()).map(({ id, name, created, updated }) => ({ id, name, created, updated }));
    await writeFile(folder, 'index.json', JSON.stringify({ app: 'peniwiser', version: 1, updated: Date.now(), notes }, null, 1));
  }), 5000);
}
Store.changed = folderQueue;
Store.deleted = folderDelete;

/* ---- lectura: cambios hechos desde otros equipos ---- */
export function folderScan(force) {
  if (!folder || !folderOk) return Promise.resolve();
  if (!force && Date.now() - lastScan < 5000) return folderChain;
  lastScan = Date.now();
  return inFolder(scanFolder);
}
export async function readDoc(fh) {
  const doc = JSON.parse(await (await fh.getFile()).text());
  if (!doc || doc.app !== 'peniwiser' || !doc.meta || !doc.data) throw new Error('nota.json no válida');
  return doc;
}
/** ¿La nota no tiene nada dibujado ni escrito? */
export const isBlank = (data) => !data || (!(data.texts || []).length && !(data.images || []).length &&
  (data.layers || []).every((l) => !(l.strokes || []).length && !l.chunks));
/** Ids nuevos para los audios e imágenes de una copia (no deben pisar los de la original). */
export function freshMediaIds(data) {
  const remap = new Map();
  const fresh = (o) => { const nid = uid(); remap.set(o.id, nid); return { ...o, id: nid }; };
  data.texts = (data.texts || []).map((t) => (isAudio(t) ? fresh(t) : t));
  data.images = (data.images || []).map(fresh);
  return remap;
}
/** Guarda en local una nota leída de la carpeta. Con `asCopy`, como nota nueva "(conflicto)". */
export async function importDoc(dir, doc, mod, asCopy) {
  const id = asCopy ? uid() : doc.meta.id;
  const meta = { ...doc.meta, id }, data = { ...doc.data, id };
  const remap = asCopy ? freshMediaIds(data) : new Map();
  if (asCopy) meta.name += ' ' + tr('(conflicto)');
  const md = await tryDir(dir, 'media');
  if (md) {
    const files = new Map();
    for await (const [name, fh] of md.entries()) if (fh.kind === 'file') files.set(name.replace(/\.[^.]*$/, ''), fh);
    for (const oid of mediaIds(doc.data)) {
      const nid = remap.get(oid) || oid, fh = files.get(oid);
      if (!fh || (await Store.getAudio(nid))) continue;
      const f = await fh.getFile();
      const type = typeOfExt(f.name.split('.').pop().toLowerCase()) || f.type;
      await Store.putAudio({ id: nid, noteId: id, blob: new Blob([await f.arrayBuffer()], { type }) });
    }
  }
  await Store.put(meta, data, true);
  if (asCopy) { await writeNote(id); return id; }
  folderState[id] = { mod, updated: meta.updated };
  saveFolderState();
  // la nota abierta se recarga con la versión nueva, en la misma vista
  if (note && note.id === id) {
    const v = { ...view };
    const n = hydrateNote(meta, data);
    n.view = v;
    leaveNote();
    setNote(n);
    toast('Nota actualizada con los cambios de otro equipo');
  }
  return id;
}
/** Copia la versión local como nota nueva "(conflicto)", con sus medios. */
export async function copyLocalAsConflict(id) {
  const [meta, data] = await Promise.all([Store.getMeta(id), Store.getData(id)]);
  const nid = uid(), d = { ...structuredClone(data), id: nid };
  const remap = freshMediaIds(d);
  for (const [oid, mid] of remap) { const rec = await Store.getAudio(oid); if (rec && rec.blob) await Store.putAudio({ id: mid, noteId: nid, blob: rec.blob }); }
  await Store.put({ ...meta, id: nid, name: meta.name + ' ' + tr('(conflicto)') }, d, true);
  await writeNote(nid);
}
export async function scanFolder() {
  if (!folder || !folderOk) return;
  const slow = setTimeout(() => toast('Leyendo las notas de la carpeta…'), 1500);
  let changed = false, conflicts = 0, failed = 0, retry = false;
  try {
    await saveNow(false);
    if (folder.refresh) await folder.refresh(); // Dropbox: traer la lista de cambios
    const dirs = new Map(), tomb = new Set();
    for await (const [name, h] of folder.entries()) {
      if (h.kind !== 'directory') continue;
      if (name === '_borradas') { for await (const k of h.keys()) tomb.add(k); } else dirs.set(name, h);
    }
    const locals = new Map((await Store.allMeta()).map((m) => [m.id, m]));
    for (const [name, dir] of dirs) {
      try {
        // copias en conflicto de OneDrive o Drive: "nota-NOMBREPC.json", "nota (1).json"
        let main = null;
        for await (const [n, fh] of dir.entries()) {
          if (fh.kind !== 'file' || !/^nota.*\.json$/i.test(n)) continue;
          if (n === 'nota.json') { main = fh; continue; }
          await importDoc(dir, await readDoc(fh), 0, true);
          await dir.removeEntry(n);
          changed = true; conflicts++;
        }
        if (!main) continue;
        const mod = await modOf(main);
        const st = folderState[name], L = locals.get(name);
        if (st && mod === st.mod) {
          if (L && L.updated !== st.updated) await writeNote(name); // solo cambió lo local
          continue;
        }
        const doc = await readDoc(main);
        const R = doc.meta;
        if (R.id !== name) { // carpeta duplicada por la sincronización ("id (1)")
          await importDoc(dir, doc, 0, true);
          await folder.removeEntry(name, { recursive: true });
          changed = true; conflicts++;
          continue;
        }
        if (!L) { await importDoc(dir, doc, mod); changed = true; continue; }
        if (R.updated === L.updated) { folderState[name] = { mod, updated: L.updated }; saveFolderState(); continue; }
        const localChanged = !st || L.updated !== st.updated, remoteChanged = !st || R.updated !== st.updated;
        const openDirty = note && note.id === name && note.dirty;
        // una nota local vacía con el mismo id (p. ej. creada por un enlace de Cerebro antes de conectar
        // la carpeta) no es un conflicto: manda la de la carpeta. Y al revés, una vacía en la carpeta no pisa la local.
        const blankLocal = localChanged && remoteChanged && !openDirty && isBlank(await Store.getData(name));
        const blankRemote = localChanged && remoteChanged && !blankLocal && isBlank(doc.data);
        if ((!localChanged && !openDirty) || blankLocal) { await importDoc(dir, doc, mod); changed = true; }
        else if (blankRemote) await writeNote(name);
        else if (!remoteChanged) await writeNote(name);
        else {
          // las dos versiones cambiaron: se queda la más reciente y la otra se guarda aparte
          if (R.updated > L.updated && !openDirty) { await copyLocalAsConflict(name); await importDoc(dir, doc, mod); }
          else { await importDoc(dir, doc, 0, true); await writeNote(name); }
          changed = true; conflicts++;
        }
      } catch (e) {
        if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError' || e.name === 'NetworkError')) throw e;
        if (e && e.name === 'ConflictError') { retry = true; continue; } // cambió mientras tanto: otra vuelta
        console.warn('nota de la carpeta no leída', name, e);
        failed++;
      }
    }
    for (const [id, L] of locals) {
      if (dirs.has(id)) continue;
      const st = folderState[id];
      if (tomb.has(id) && st && L.updated === st.updated) {
        // borrada en otro equipo y sin cambios aquí desde entonces
        await Store.del(id, true);
        await Store.delAudioOfNote(id).catch(() => {});
        delete folderState[id];
        changed = true;
        if (note && note.id === id) {
          note.dirty = false; note.viewDirty = false; note.persisted = false;
          leaveNote();
          const next = [...locals.values()].filter((m) => m.id !== id && dirs.has(m.id)).sort((a, b) => b.updated - a.updated)[0];
          if (!(next && await openNote(next.id))) setNote(createNote());
          toast('La nota se borró en otro equipo');
        }
      } else {
        if (tomb.has(id)) await (await folder.getDirectoryHandle('_borradas')).removeEntry(id).catch(() => {});
        await writeNote(id);
      }
    }
    saveFolderState();
    scheduleIndex();
    if (changed) { setMetaCache(await Store.allMeta()); renderNotesList(); }
    if (conflicts) toast(conflicts === 1 ? 'Una nota se editó en dos equipos: la otra versión está como "(conflicto)"' : `${conflicts} notas en conflicto: busca "(conflicto)" en la lista`);
    if (retry) setTimeout(() => folderScan(true), 1500);
    if (failed) setFolderStatus('error', `${failed === 1 ? 'Una nota' : failed + ' notas'} de «${folder.name}» no se ${failed === 1 ? 'pudo' : 'pudieron'} leer. ¿Sin conexión?`);
    else setFolderStatus(folderTimers.size ? 'pending' : 'ok');
  } finally { clearTimeout(slow); }
}
addEventListener('focus', () => folderScan());
addEventListener('online', () => { if (folderStatus === 'offline') folderScan(true); });
addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') folderScan();
  else folderFlush();
});

/* ---- configuración ---- */
export function renderFolderRow() {
  const row = settingsEl.querySelector('[data-f="folder"]');
  if (!row) return;
  const sub = row.querySelector('.st-sub'), btns = row.querySelector('.st-btns');
  const picker = !!window.showDirectoryPicker, dbx = !!dropboxKey();
  const dbxBtn = dbx ? '<button class="btn st-btn" data-a="dropbox">Conectar Dropbox</button>' : '';
  if (!folder) {
    if (!picker && !dbx) { sub.textContent = 'Este navegador no permite elegir carpetas. Usa Edge o Chrome de escritorio.'; btns.innerHTML = ''; return; }
    sub.innerHTML = picker
      ? 'Ninguna. Elige una carpeta dentro de OneDrive, Google Drive o Dropbox (p. ej. <b>Escritorio\\Peniwiser</b>) para tener las notas en todos tus equipos.'
      : 'Ninguna. Conecta tu Dropbox para tener las notas en todos tus equipos.';
    btns.innerHTML = dbxBtn + (picker ? '<button class="btn primary" data-a="pick">Elegir carpeta</button>' : '');
  } else {
    const st = { ok: 'sincronizada ' + relTime(folderLast), pending: 'guardando cambios…', perm: 'falta el permiso', offline: 'sin conexión', error: folderErr, off: '' }[folderStatus];
    const who = folder.dropbox && dropboxAccount() ? ` (${esc(dropboxAccount())})` : '';
    sub.innerHTML = `<b>${esc(folder.name)}</b>${who} · ${esc(st)}`;
    btns.innerHTML = folder.dropbox ? '<button class="btn st-btn" data-a="forget">Desconectar</button>'
      : (folderOk ? '' : '<button class="btn primary" data-a="reconnect">Reconectar</button>') +
        '<button class="btn st-btn" data-a="forget">Dejar de usar</button><button class="btn st-btn" data-a="pick">Cambiar</button>' + dbxBtn;
  }
  const on = (a, fn) => { const b = btns.querySelector(`[data-a="${a}"]`); if (b) b.addEventListener('click', fn); };
  on('pick', chooseFolder);
  on('reconnect', reconnectFolder);
  on('dropbox', async () => {
    if (folder && !ask(`Las notas dejarán de guardarse en «${folder.name}» y pasarán a tu Dropbox. ¿Continuar?`)) return;
    await saveNow();
    dropboxConnect(); // va a dropbox.com y vuelve a Peniwiser con ?code=…
  });
  on('forget', () => {
    const msg = folder.dropbox ? '¿Desconectar Dropbox?\nLas notas siguen en este navegador y en tu Dropbox.' : `¿Dejar de guardar en «${folder.name}»?\nLas notas siguen en este navegador y en la carpeta.`;
    if (ask(msg)) forgetFolder();
  });
}
