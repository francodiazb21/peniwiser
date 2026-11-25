import { $, esc, icon } from './util.js';
import { menuBtn, menuEl, titleEl } from './dom.js';
import { UI_LANG, ask, prefs, savePrefs, toast, tr } from './prefs.js';
import { Store } from './store.js';
import { createNote, history, hydrateNote, metaCache, note, saveNow, saving, setCurrent, setMetaCache } from './note.js';
import { fitContent, layerCanvases, releaseImages, requestRender, syncLayerCanvases } from './render.js';
import { setLive } from './input.js';
import { clearSelection, sel } from './lasso.js';
import { closeFlyout, updateUndoButtons } from './toolbar.js';
import { aiming, dropPlacing, finishAim, goToText, isAudio, placing, resetTextState, textById, textEls } from './texts.js';
import { resetImgDrag, selectImage } from './images.js';
import { dict, recState, stopAudio, stopDictation, stopRecording } from './voice.js';
import { inlineRename, renderLayersPanel } from './layers.js';
import { exportPDF, exportPNG, exportSVG } from './export.js';
import { exportBackup, importBackup } from './backup.js';
import { comboLabel, setTheme } from './keys.js';
import { showWelcome } from './dialogs.js';
import { openSettings } from './settings.js';
import { renderLinkChips } from './integrations.js';

/* ============================ menú y lista de notas ============================ */
export let menuOpen = false;
export function buildMenu() {
  menuBtn.innerHTML = '<span class="bars"><i></i><i></i><i></i></span>';
  menuEl.innerHTML = `
    <div class="panel menu-options">
      <button class="mi" data-act="new">${icon('filePlus')}<span>Nueva nota</span><kbd data-key="note.new"></kbd></button>
      <button class="mi" data-act="fit">${icon('fit')}<span>Ajustar a contenido</span><kbd data-key="view.fit"></kbd></button>
      <div class="mrow"><span>Exportar</span><div class="seg small"><button data-act="png" title="Imagen PNG">PNG</button><button data-act="svg" title="Vectorial: se amplía sin perder calidad">SVG</button><button data-act="pdf" title="Documento para imprimir o enviar">PDF</button></div></div>
      <div class="msep"></div>
      <div class="mrow"><span>Fondo</span><div class="seg small" data-pref="bg"><button data-v="none">Liso</button><button data-v="dots">Puntos</button><button data-v="grid">Cuadrícula</button></div></div>
      <div class="mrow"><span>Tema</span><div class="seg small" data-pref="theme"><button data-v="light">Claro</button><button data-v="dark">Oscuro</button></div></div>
      <div class="msep"></div>
      <button class="mi" data-act="backup">${icon('download')}<span>Guardar copia de seguridad</span></button>
      <button class="mi" data-act="restore">${icon('upload')}<span>Restaurar copia</span></button>
      <div class="msep"></div>
      <button class="mi" data-act="settings">${icon('settings')}<span>Configuración</span><kbd data-key="ui.settings"></kbd></button>
      <button class="mi" data-act="help">${icon('help')}<span>Ayuda y atajos</span></button>
    </div>
    <div class="panel notes-panel">
      <div class="np-head"><span>Notas<small></small></span><button class="ibtn" data-act="new" title="Nueva nota">${icon('plus')}</button></div>
      <label class="np-search">${icon('search')}<input type="text" placeholder="Buscar en las notas"></label>
      <div class="np-list"></div>
    </div>`;
  menuBtn.addEventListener('click', () => toggleMenu(!menuOpen));
  for (const b of menuEl.querySelectorAll('[data-act]')) {
    b.addEventListener('click', () => {
      const act = b.dataset.act;
      if (act === 'new') { toggleMenu(false); newNote(); }
      else if (act === 'fit') { toggleMenu(false); fitContent(); }
      else if (act === 'png') { toggleMenu(false); exportPNG(); }
      else if (act === 'svg') { toggleMenu(false); exportSVG(); }
      else if (act === 'pdf') { toggleMenu(false); exportPDF(); }
      else if (act === 'backup') exportBackup();
      else if (act === 'restore') $('#importInput').click();
      else if (act === 'settings') { toggleMenu(false); openSettings(); }
      else if (act === 'help') { toggleMenu(false); showWelcome(); }
    });
  }
  for (const seg of menuEl.querySelectorAll('.seg[data-pref]')) {
    for (const b of seg.querySelectorAll('button')) b.addEventListener('click', () => {
      const k = seg.dataset.pref;
      if (k === 'theme') setTheme(b.dataset.v);
      else { prefs[k] = b.dataset.v; savePrefs(); requestRender(); }
      updateMenuSegs();
    });
  }
  menuEl.querySelector('.np-search input').addEventListener('input', renderNotesList);
  const list = menuEl.querySelector('.np-list');
  list.addEventListener('click', (e) => {
    const hit = e.target.closest('.np-hit');
    if (hit) { openSearchHit(hit.dataset.id, hit.dataset.t); return; }
    const item = e.target.closest('.note-item');
    if (!item || e.target.closest('input')) return;
    const id = item.dataset.id;
    if (e.target.closest('.del')) { removeNote(id); return; }
    if (e.target.closest('.ren')) {
      const nameEl = item.querySelector('.name');
      const m = id === note.id ? note : metaCache.find((x) => x.id === id);
      inlineRename(nameEl, m.name, (v) => renameNote(id, v));
      return;
    }
    if (id !== note.id) openNote(id);
    toggleMenu(false);
  });
  $('#importInput').addEventListener('change', importBackup);
  updateMenuSegs();
  updateMenuKeys();
}
export function updateMenuKeys() {
  for (const k of menuEl.querySelectorAll('kbd[data-key]')) {
    const c = (prefs.keys[k.dataset.key] || [])[0];
    k.textContent = c ? comboLabel(c) : '';
  }
}
export function updateMenuSegs() {
  for (const seg of menuEl.querySelectorAll('.seg[data-pref]')) {
    for (const b of seg.querySelectorAll('button')) b.classList.toggle('on', prefs[seg.dataset.pref] === b.dataset.v);
  }
}
export async function toggleMenu(open) {
  menuOpen = open;
  menuEl.classList.toggle('open', open);
  menuEl.setAttribute('aria-hidden', String(!open));
  menuBtn.classList.toggle('open', open);
  if (open) {
    closeFlyout();
    if (note && note.thumbStale) saveNow();
    renderNotesList();
    try { setMetaCache(await Store.allMeta()); } catch { /* usar caché */ }
    if (menuOpen) renderNotesList();
  } else {
    const s = menuEl.querySelector('.np-search input');
    if (s) s.value = '';
  }
}
export function relTime(t) {
  const diff = (Date.now() - t) / 1000;
  if (diff < 45) return tr('ahora');
  const rtf = new Intl.RelativeTimeFormat(UI_LANG, { numeric: 'auto' });
  if (diff < 3600) return rtf.format(-Math.round(diff / 60), 'minute');
  if (diff < 86400) return rtf.format(-Math.round(diff / 3600), 'hour');
  if (diff < 7 * 86400) return rtf.format(-Math.round(diff / 86400), 'day');
  return new Date(t).toLocaleDateString(UI_LANG, { day: 'numeric', month: 'short', year: 'numeric' });
}
/*
 * Búsqueda: por nombre y por el contenido de las notas de texto (también las transcritas).
 * Los textos de las notas cerradas se leen una vez (sin sus trazos) y se guardan aquí
 * hasta que la nota cambia.
 */
export const searchCache = new Map(); // id → { updated, texts: [{ id, text }] }
export let searchLoading = null;
export const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); // sin tildes ni mayúsculas
export function ensureSearchIndex() {
  if (searchLoading) return searchLoading;
  const missing = metaCache.filter((m) => m.id !== note.id && (!searchCache.has(m.id) || searchCache.get(m.id).updated !== m.updated));
  if (!missing.length) return null;
  searchLoading = (async () => {
    for (const m of missing) {
      try { searchCache.set(m.id, { updated: m.updated, texts: (await Store.getTexts(m.id)).filter((t) => t.text).map((t) => ({ id: t.id, text: t.text })) }); }
      catch { searchCache.set(m.id, { updated: m.updated, texts: [] }); }
    }
  })().finally(() => { searchLoading = null; if (menuOpen) renderNotesList(); });
  return searchLoading;
}
/** Fragmento del texto alrededor de la coincidencia, con ella resaltada. */
export function snippet(text, fq, len) {
  const i = fold(text).indexOf(fq);
  const a = Math.max(0, i - 30), b = Math.min(text.length, i + len + 50);
  return (a > 0 ? '…' : '') + esc(text.slice(a, i)) + '<mark>' + esc(text.slice(i, i + len)) + '</mark>' + esc(text.slice(i + len, b)) + (b < text.length ? '…' : '');
}
export function renderNotesList() {
  const list = menuEl.querySelector('.np-list');
  const q = menuEl.querySelector('.np-search input').value.trim();
  const fq = fold(q);
  const items = metaCache.filter((m) => m.id !== note.id);
  items.push({ id: note.id, name: note.name, updated: note.updated, thumb: note.thumb });
  items.sort((a, b) => b.updated - a.updated);
  let shown = items;
  if (fq) {
    ensureSearchIndex();
    shown = [];
    for (const m of items) {
      const texts = m.id === note.id ? note.texts.filter((t) => t.text) : (searchCache.get(m.id) || { texts: [] }).texts;
      const hits = texts.filter((t) => fold(t.text).includes(fq));
      if (hits.length || fold(m.name).includes(fq)) shown.push({ ...m, hits });
    }
  }
  menuEl.querySelector('.np-head small').textContent = ' ' + items.length;
  list.innerHTML = shown.length ? shown.map((m) => `
    <div class="note-item ${m.id === note.id ? 'current' : ''}" data-id="${m.id}">
      ${m.thumb ? `<img class="thumb" src="${m.thumb}" alt="">` : '<div class="thumb"></div>'}
      <div class="meta"><div class="name">${esc(m.name)}</div><div class="date">${m.id === note.id ? 'Abierta · ' : ''}${relTime(m.updated)}</div></div>
      <div class="acts">
        <button class="ibtn ren" title="Renombrar">${icon('edit')}</button>
        <button class="ibtn del" title="Eliminar nota">${icon('trash')}</button>
      </div>
    </div>${(m.hits || []).slice(0, 4).map((t) => `<div class="np-hit" data-id="${m.id}" data-t="${esc(t.id)}" title="Ir a esta nota de texto">${snippet(t.text, fq, q.length)}</div>`).join('')}${m.hits && m.hits.length > 4 ? `<div class="np-more">y ${m.hits.length - 4} más</div>` : ''}`).join('')
    : `<div class="np-empty">${searchLoading ? 'Buscando…' : 'No hay notas que coincidan'}</div>`;
}
/** Abre la nota (si hace falta) y lleva la vista a una de sus notas de texto. */
export async function openSearchHit(noteId, textId) {
  toggleMenu(false);
  if (noteId !== note.id && !(await openNote(noteId))) return;
  const t = textById(textId);
  if (t) goToText(t);
}

/* ---- operaciones de notas ---- */
/** Cierra lo pendiente de la nota actual antes de cambiar de nota. */
export function leaveNote() {
  if (placing) dropPlacing();
  if (aiming) finishAim(true);
  if (dict) stopDictation(true);
  if (recState) stopRecording(true);
  stopAudio();
  if (document.activeElement && document.activeElement.isContentEditable) document.activeElement.blur();
}
export function setNote(n) {
  setCurrent(n);
  setLive(null);
  history.undo.length = 0; history.redo.length = 0;
  for (const c of layerCanvases.values()) c.remove();
  layerCanvases.clear();
  for (const el of textEls.values()) el.remove();
  textEls.clear();
  resetTextState();
  resetImgDrag(); selectImage(null);
  clearSelection();
  releaseImages(n);
  syncLayerCanvases();
  renderLayersPanel();
  updateUndoButtons();
  updateTitle();
  renderLinkChips();
  prefs.lastNoteId = n.id; savePrefs();
  requestRender();
  if (menuOpen) renderNotesList();
}
export async function newNote() {
  leaveNote();
  await saveNow();
  setNote(createNote());
}
export async function openNote(id) {
  leaveNote();
  await saveNow();
  try {
    const [meta, data] = await Promise.all([Store.getMeta(id), Store.getData(id)]);
    if (!meta || !data) throw new Error('nota no encontrada');
    const n = hydrateNote(meta, data);
    setNote(n);
    if (n.newer) toast('Esta nota es de una versión más nueva de Peniwiser: los cambios no se guardarán');
    // sin historial de deshacer, las grabaciones que la nota ya no usa sobran
    Store.delAudioOfNote(n.id, new Set([...n.texts.filter(isAudio).map((t) => t.id), ...n.images.map((im) => im.id)])).catch(() => {});
    return true;
  } catch (e) {
    console.error(e);
    toast('No se pudo abrir la nota');
    return false;
  }
}
export async function renameNote(id, name) {
  if (id === note.id) { note.name = name; updateTitle(); note.dirty = true; await saveNow(); }
  else {
    const m = metaCache.find((x) => x.id === id);
    const data = await Store.getData(id);
    if (m && data) { m.name = name; await Store.put(m, data); }
  }
  renderNotesList();
}
export async function removeNote(id) {
  const m = id === note.id ? note : metaCache.find((x) => x.id === id);
  if (!m || !ask(`¿Eliminar "${m.name}"?\nEsta acción no se puede deshacer.`)) return;
  await saving;
  if (id === note.id) leaveNote();
  await Store.del(id);
  await Store.delAudioOfNote(id).catch(() => {});
  setMetaCache(metaCache.filter((x) => x.id !== id));
  if (id === note.id) {
    note.dirty = false; note.viewDirty = false; note.persisted = false;
    const next = metaCache.slice().sort((a, b) => b.updated - a.updated)[0];
    if (next) await openNote(next.id); else setNote(createNote());
  }
  renderNotesList();
}
export function updateTitle() { titleEl.textContent = note.name; document.title = note.name + ' — Peniwiser'; }
titleEl.addEventListener('click', () => {
  if (titleEl.isContentEditable) return;
  titleEl.contentEditable = 'true';
  titleEl.focus();
  const r = document.createRange(); r.selectNodeContents(titleEl);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
});
export const commitTitle = (ok) => {
  if (!titleEl.isContentEditable) return;
  titleEl.contentEditable = 'false';
  const v = titleEl.textContent.trim();
  if (ok && v && v !== note.name) renameNote(note.id, v);
  else updateTitle();
};
titleEl.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Enter') { e.preventDefault(); commitTitle(true); }
  if (e.key === 'Escape') commitTitle(false);
});
titleEl.addEventListener('blur', () => commitTitle(true));
