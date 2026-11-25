import { uid } from './util.js';
import { UI_LANG, toast, tr } from './prefs.js';
import { Store } from './store.js';
import { buildStroke } from './strokes.js';
import { makeThumb } from './render.js';
import { migratePtrs } from './texts.js';
import { menuOpen, renderNotesList } from './notes.js';
import { folderFlush } from './sync.js';
import { serMirror } from './mirror.js';

/* ============================ modelo de nota ============================ */
export let note = null;   // nota abierta
export let view = { x: 0, y: 0, scale: 1 };
export let metaCache = [];
// (al dividir en módulos, solo el dueño de una variable puede reasignarla)
export function setCurrent(n) { note = n; view = n.view; }
export function setMetaCache(list) { metaCache = list; }
export const history = { undo: [], redo: [] };

export const fmtName = new Intl.DateTimeFormat(UI_LANG, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export function makeLayer(name) { return { id: uid(), name, visible: true, opacity: 1, strokes: [] }; }
export function createNote() {
  const now = Date.now();
  const layer = makeLayer(tr('Capa') + ' 1');
  return {
    id: uid(), name: tr('Nota') + ' ' + fmtName.format(now), created: now, updated: now,
    view: { x: innerWidth / 2, y: innerHeight / 2, scale: 1 },
    layers: [layer], texts: [], images: [], mirrors: [], links: [], activeLayerId: layer.id, persisted: false, dirty: false, thumb: null,
  };
}
export const activeLayer = () => note.layers.find((l) => l.id === note.activeLayerId) || note.layers[note.layers.length - 1];
export const noteIsEmpty = (n) => n.layers.every((l) => l.strokes.length === 0) && !n.texts.length && !n.images.length && !n.mirrors.length;
/*
 * Imágenes (lienzo o referencia): rectángulo en coordenadas de mundo bajo todas las capas.
 * El archivo va en el almacén de medios de IndexedDB (el mismo de los audios), por id.
 */
export const serImage = (im) => ({ id: im.id, name: im.name, x: im.x, y: im.y, w: im.w, h: im.h, iw: im.iw, ih: im.ih, opacity: im.opacity, visible: im.visible });

export const serStroke = (s) => ({ id: s.id, tool: s.tool, color: s.color, opacity: s.opacity, size: s.size, pts: s.pts });
export const serText = (t) => ({
  id: t.id, text: t.text, x: t.x, y: t.y, fs: t.fs, mw: t.mw, w: t.w, h: t.h, visible: t.visible,
  ...(t.bw ? { bw: t.bw, bh: t.bh || 0 } : {}),
  ...(t.ptrs && t.ptrs.length ? { ptrs: t.ptrs.map((p) => ({ c: p.c, x: p.x, y: p.y })) } : {}),
  ...(t.kind === 'audio' ? { kind: 'audio', dur: t.dur, peaks: t.peaks } : {}),
});
/*
 * Versión del formato de los datos de una nota (`v`). Cada cambio futuro que no sea
 * compatible sube NOTE_FORMAT y añade una función a MIGRATIONS que convierte de la versión
 * anterior: así las notas antiguas (también las de copias y carpetas) se abren siempre.
 * Una nota de una versión más nueva de Peniwiser se abre, pero no se sobrescribe.
 */
export const NOTE_FORMAT = 1;
export const MIGRATIONS = [
  (d) => d, // 0 → 1: el formato de siempre, ahora con número de versión
];
export function migrateData(data) {
  let d = data, v = data.v || 0;
  while (v < NOTE_FORMAT) { d = MIGRATIONS[v](d); v++; }
  return { ...d, v: Math.max(v, data.v || 0) };
}
export function noteData(n) {
  return {
    id: n.id, v: NOTE_FORMAT, view: { ...n.view }, activeLayerId: n.activeLayerId,
    layers: n.layers.map((l) => ({ id: l.id, name: l.name, visible: l.visible, opacity: l.opacity, strokes: l.strokes.map(serStroke) })),
    texts: n.texts.filter((t) => !t._placing).map(serText),
    images: n.images.map(serImage),
    mirrors: n.mirrors.map(serMirror),
  };
}
export function hydrateNote(meta, raw) {
  const data = migrateData(raw);
  const layers = (data.layers || []).map((l) => ({
    id: l.id || uid(), name: l.name || 'Capa', visible: l.visible !== false, opacity: l.opacity ?? 1,
    strokes: (l.strokes || []).filter((s) => s.pts && s.pts.length >= 3).map((s) => {
      const st = { id: s.id || uid(), tool: s.tool, color: s.color, opacity: s.opacity ?? 1, size: s.size, pts: Array.from(s.pts) };
      buildStroke(st, true);
      return st;
    }),
  }));
  if (!layers.length) layers.push(makeLayer('Capa 1'));
  const v = data.view && isFinite(data.view.scale) && data.view.scale > 0 ? data.view : { x: innerWidth / 2, y: innerHeight / 2, scale: 1 };
  return {
    id: meta.id, name: meta.name, created: meta.created, updated: meta.updated, thumb: meta.thumb || null,
    links: Array.isArray(meta.links) ? meta.links.filter((l) => l && l.app && l.ref) : [],
    view: { x: v.x, y: v.y, scale: v.scale }, layers,
    texts: (data.texts || []).filter((t) => t && t.fs > 0 && (t.kind === 'audio' ? t.id : typeof t.text === 'string')).map((t) => ({
      id: t.id || uid(), text: t.text || '', x: t.x, y: t.y, fs: t.fs, mw: t.mw || t.fs * 16, w: t.w || 0, h: t.h || 0, visible: t.visible !== false,
      bw: t.bw > 0 ? t.bw : 0, bh: t.bh > 0 ? t.bh : 0,
      ptrs: Array.isArray(t.ptrs) ? migratePtrs(t, t.ptrs) : [],
      ...(t.kind === 'audio' ? { kind: 'audio', dur: t.dur || 0, peaks: Array.isArray(t.peaks) ? t.peaks : [] } : {}),
    })),
    images: (data.images || []).filter((im) => im && im.id && im.w > 0 && im.h > 0).map((im) => ({
      id: im.id, name: im.name || 'Imagen', x: im.x, y: im.y, w: im.w, h: im.h, iw: im.iw || 0, ih: im.ih || 0,
      opacity: im.opacity ?? 1, visible: im.visible !== false,
    })),
    mirrors: (data.mirrors || []).filter((m) => m && [m.x1, m.y1, m.x2, m.y2].every(isFinite) && (m.x1 !== m.x2 || m.y1 !== m.y2)).map((m) => ({
      id: m.id || uid(), name: m.name || 'Eje', x1: m.x1, y1: m.y1, x2: m.x2, y2: m.y2, visible: m.visible !== false,
    })),
    activeLayerId: layers.some((l) => l.id === data.activeLayerId) ? data.activeLayerId : layers[layers.length - 1].id,
    persisted: true, dirty: false, newer: data.v > NOTE_FORMAT,
  };
}

/* ============================ guardado ============================ */
export let saveTimer = 0, saving = Promise.resolve();
export function scheduleSave(content) {
  if (content) { note.dirty = true; note.updated = Date.now(); }
  note.viewDirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveNow(false), content ? 900 : 1500);
}
/** `thumb`: rehacer también la miniatura (cuesta tanto como pintar la nota entera). */
export function saveNow(thumb = true) {
  clearTimeout(saveTimer);
  const n = note;
  if (!n || (!n.dirty && !n.viewDirty && !(thumb && n.thumbStale))) return saving;
  if (!n.persisted && noteIsEmpty(n) && !(n.links && n.links.length)) return saving; // no guardar notas vacías nunca usadas (salvo las vinculadas desde otra app)
  if (n.newer) return saving; // de una versión más nueva: guardarla perdería lo que esta no entiende
  if (n.dirty) n.thumbStale = true;
  if (!n.thumb || (thumb && n.thumbStale)) { n.thumb = makeThumb(n); n.thumbStale = false; }
  n.dirty = false; n.viewDirty = false;
  // links: vínculos con otras apps (integrations.js); van en meta para que la carpeta y las copias los conserven
  const meta = { id: n.id, name: n.name, created: n.created, updated: n.updated, thumb: n.thumb, ...(n.links && n.links.length ? { links: n.links } : {}) };
  const data = noteData(n);
  saving = saving.then(() => Store.put(meta, data)).then(() => {
    n.persisted = true;
    const i = metaCache.findIndex((m) => m.id === meta.id);
    if (i >= 0) metaCache[i] = meta; else metaCache.push(meta);
    if (menuOpen) renderNotesList();
  }).catch((e) => { console.error(e); toast('No se pudo guardar la nota'); });
  return saving;
}
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });
addEventListener('pagehide', () => { saveNow(); folderFlush(); });
