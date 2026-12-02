/*
 * Peniwiser — pizarra infinita para notas rápidas con lápiz.
 *
 * Coordenadas: los trazos se guardan en "mundo" (doble precisión).
 *   pantalla = mundo * view.scale + (view.x, view.y)
 * Cada trazo guarda su propio origen (ox, oy) y su Path2D en coordenadas
 * locales, para que el zoom extremo no pierda precisión en el lienzo.
 */

import { dpr } from './util.js';
import { loadLicense } from './license.js';
import { UI_LANG, prefs, savePrefs, toast, tr } from './prefs.js';
import { Store } from './store.js';
import { buildStroke } from './strokes.js';
import { createNote, metaCache, note, saveNow, setMetaCache, view } from './note.js';
import { bgCanvas, buildZoomBox, composeNote, contentBounds, fitView, imgCanvas, layerCanvases, makeThumb, renderStats, rendered, requestRender, sizeCanvas, zoomAt } from './render.js';
import { redo, undo } from './history.js';
import { recognizeShape } from './input.js';
import { copySelection, deleteSelection, duplicateSelection, pasteStrokes, sel, setLasso } from './lasso.js';
import { buildToolbar, flyoutTool, positionFlyout } from './toolbar.js';
import { createTextNote, dropPlacing } from './texts.js';
import { insertImageFile, selectImage, selectedImage } from './images.js';
import { defaultVoiceLang, refreshMicDevices, startDictation, stt, toggleAudio, toggleRecording } from './voice.js';
import { addLayer, buildLayersPanel } from './layers.js';
import { buildMenu, openNote, openSearchHit, setNote, toggleMenu } from './notes.js';
import { exportPDF, exportPNG, exportSVG } from './export.js';
import { checkBackupReminder, exportBackup, importBackup, protectStorage } from './backup.js';
import { folderFail, folderFlush, folderInit, folderScan, folderState, folderStatus, useFolder } from './sync.js';
import { applyTheme, rebuildKeyIndex } from './keys.js';
import { refreshSttCached, showWelcome } from './dialogs.js';
import { openSettings } from './settings.js';
import { handleRequest, initIntegrations } from './integrations.js';
import { autocopiaInit } from './autocopia.js';

/* ============================ arranque ============================ */
export function onResize() {
  sizeCanvas(bgCanvas); sizeCanvas(imgCanvas);
  for (const c of layerCanvases.values()) sizeCanvas(c);
  if (flyoutTool) positionFlyout(flyoutTool);
  requestRender();
}
addEventListener('resize', onResize);

export async function init() {
  if (!prefs.voiceLang) prefs.voiceLang = defaultVoiceLang();
  rebuildKeyIndex();
  applyTheme();
  sizeCanvas(bgCanvas); sizeCanvas(imgCanvas);
  buildToolbar();
  buildLayersPanel();
  buildMenu();
  buildZoomBox();
  await Store.open();
  // antes de abrir nada: recuperar del disco lo que el navegador haya perdido (autocopia.js)
  const restored = await autocopiaInit().catch((e) => { console.warn('copia automática', e); return 0; });
  try { setMetaCache(await Store.allMeta()); } catch { setMetaCache([]); }
  const byRecent = metaCache.slice().sort((a, b) => b.updated - a.updated);
  const target = metaCache.find((m) => m.id === prefs.lastNoteId) || byRecent[0];
  if (!(target && await openNote(target.id))) setNote(createNote());
  if (restored) toast(restored === 1 ? 'Se recuperó una nota de la copia automática de este equipo' : `Se recuperaron ${restored} notas de la copia automática de este equipo`);
  initIntegrations(); // peticiones de otras apps (Cerebro…): #abrir?… y /__peniwiser/eventos
  // la pantalla de alta densidad puede cambiar al mover la ventana entre monitores
  let lastDpr = dpr();
  setInterval(() => { if (dpr() !== lastDpr) { lastDpr = dpr(); onResize(); } }, 1000);
  refreshMicDevices();
  protectStorage();
  // abrir sin conexión e instalarla como app (sw.js: primero la red, la caché si no hay)
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((e) => console.warn('service worker', e));
  loadLicense();
  refreshSttCached();
  // bienvenida solo la primera vez y sin notas (quien ya usaba Peniwiser no la necesita)
  if (!prefs.welcomed) {
    if (!metaCache.length && !window.peniwiserTest) showWelcome();
    prefs.welcomed = true; savePrefs();
  }
  folderInit().catch(folderFail).finally(checkBackupReminder);
  setInterval(checkBackupReminder, 3600000);
  if (window.peniwiserTest) window.peniwiserTest({ get note() { return note; }, get view() { return view; }, prefs, undo, redo, addLayer, saveNow, exportPNG, exportSVG, exportPDF, recognizeShape, composeNote, contentBounds, fitView, toggleRecording, toggleAudio, openSettings, Store, exportBackup, importBackup, useFolder, folderScan: () => folderScan(true), folderFlush, get folderState() { return folderState; }, get folderStatus() { return folderStatus; }, openNote, makeThumb, createTextNote, dropPlacing, insertImageFile, selectImage, get selectedImage() { return selectedImage; }, setLasso, get sel() { return sel; }, deleteSelection, duplicateSelection, copySelection, pasteStrokes, toggleMenu, openSearchHit, tr, UI_LANG, showWelcome, startDictation, get stt() { return stt; }, buildStroke, requestRender, zoomAt, renderStats, get rendered() { return rendered; }, handleRequest });
}
init();
