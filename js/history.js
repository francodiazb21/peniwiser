import { history, note, scheduleSave } from './note.js';
import { requestRender, syncLayerCanvases } from './render.js';
import { live } from './input.js';
import { clearSelection, selDrag } from './lasso.js';
import { updateToolbar, updateUndoButtons } from './toolbar.js';
import { aiming, applyTextState, placing, renderTexts, resizeDrag, selectedText, setSelectedText, tipDrag } from './texts.js';
import { imgDrag, selectImage, selectedImage, syncImgBar } from './images.js';
import { renderLayersPanel } from './layers.js';

/* ============================ deshacer / rehacer ============================ */
export function pushHistory(a) {
  history.undo.push(a);
  if (history.undo.length > 300) history.undo.shift();
  history.redo.length = 0;
  updateUndoButtons();
}
export function removeFrom(arr, item) { const i = arr.indexOf(item); if (i >= 0) arr.splice(i, 1); }
export function detachLayer(layer) {
  const i = note.layers.indexOf(layer);
  if (i < 0) return;
  note.layers.splice(i, 1);
  if (note.activeLayerId === layer.id) note.activeLayerId = note.layers[Math.max(0, i - 1)].id;
}
export function applyAction(a, forward) {
  switch (a.type) {
    case 'add':
      if (forward) a.layer.strokes.splice(Math.min(a.index, a.layer.strokes.length), 0, a.stroke);
      else removeFrom(a.layer.strokes, a.stroke);
      break;
    case 'erase':
      if (forward) for (const it of a.items) removeFrom(a.layer.strokes, it.stroke);
      else for (const it of a.items) a.layer.strokes.splice(Math.min(it.index, a.layer.strokes.length), 0, it.stroke);
      break;
    case 'clear':
      a.layer.strokes = forward ? [] : a.strokes.slice();
      break;
    case 'replace': // trazos movidos o escalados (copias con ids nuevos)
      for (const it of a.items) {
        const [from, to] = forward ? [it.old, it.neu] : [it.neu, it.old];
        const i = it.layer.strokes.indexOf(from);
        if (i >= 0) it.layer.strokes[i] = to;
      }
      break;
    case 'multi':
      for (const x of forward ? a.actions : a.actions.slice().reverse()) applyAction(x, forward);
      break;
    case 'addLayer':
    case 'deleteLayer': {
      const insert = (a.type === 'addLayer') === forward;
      if (insert) { note.layers.splice(Math.min(a.index, note.layers.length), 0, a.layer); note.activeLayerId = a.layer.id; }
      else detachLayer(a.layer);
      break;
    }
    case 'moveLayer': {
      const [from, to] = forward ? [a.from, a.to] : [a.to, a.from];
      note.layers.splice(from, 1);
      note.layers.splice(to, 0, a.layer);
      break;
    }
    case 'addText':
    case 'delText': {
      const insert = (a.type === 'addText') === forward;
      if (insert) note.texts.splice(Math.min(a.index, note.texts.length), 0, a.t);
      else { removeFrom(note.texts, a.t); if (selectedText === a.t) setSelectedText(null); }
      break;
    }
    case 'moveText': {
      const p = forward ? a.to : a.from;
      a.t.x = p.x; a.t.y = p.y;
      break;
    }
    case 'editText':
      a.t.text = forward ? a.after : a.before;
      break;
    case 'textState':
      applyTextState(a.t, forward ? a.after : a.before);
      break;
    case 'addImage':
    case 'delImage': {
      const insert = (a.type === 'addImage') === forward;
      if (insert) note.images.splice(Math.min(a.index, note.images.length), 0, a.im);
      else { removeFrom(note.images, a.im); if (selectedImage === a.im) selectImage(null); }
      break;
    }
    case 'addMirror':
    case 'delMirror': {
      const insert = (a.type === 'addMirror') === forward;
      if (insert) note.mirrors.splice(Math.min(a.index, note.mirrors.length), 0, a.m);
      else removeFrom(note.mirrors, a.m);
      break;
    }
    case 'imgState':
      Object.assign(a.im, forward ? a.after : a.before);
      if (selectedImage === a.im) syncImgBar();
      break;
  }
}
export function undo() {
  if (live || placing || aiming || resizeDrag || tipDrag || imgDrag || selDrag) return;
  const a = history.undo.pop();
  if (!a) return;
  applyAction(a, false);
  history.redo.push(a);
  afterHistory();
}
export function redo() {
  if (live || placing || aiming || resizeDrag || tipDrag || imgDrag || selDrag) return;
  const a = history.redo.pop();
  if (!a) return;
  applyAction(a, true);
  history.undo.push(a);
  afterHistory();
}
export function afterHistory() {
  clearSelection();
  syncLayerCanvases();
  renderTexts();
  renderLayersPanel();
  requestRender();
  scheduleSave(true);
  updateUndoButtons();
  updateToolbar();
}
