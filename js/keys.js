import { $, INK_DARK, INK_LIGHT, SIZE_MAX, SIZE_MIN, TOOL_INFO, clamp } from './util.js';
import { board, cursorEl } from './dom.js';
import { prefs, savePrefs, toast, tr } from './prefs.js';
import { note } from './note.js';
import { colors, fitContent, readColors, requestRender, resetZoom, wheelDown, wheelUp, zoomAt } from './render.js';
import { redo, undo } from './history.js';
import { moveCursor, setPanKey } from './input.js';
import { clearSelection, deleteSelection, duplicateSelection, lassoMode, sel, setLasso } from './lasso.js';
import { buildToolbar, closeFlyout, flyoutTool, openFlyout, prevTool, rangeToSize, refreshFlyout, selectTool, sizeToRange, updateToolbar, updateUndoButtons } from './toolbar.js';
import { aiming, deleteText, dropPlacing, finishAim, lastPointer, placing, selectedText } from './texts.js';
import { deleteImage, pickImage, selectImage, selectedImage } from './images.js';
import { dict, recState, stopDictation, stopRecording, voiceDown, voiceUp } from './voice.js';
import { addLayer, layersOpen, setLayersOpen } from './layers.js';
import { mirrorMode, setMirrorMode } from './mirror.js';
import { handMode, setHandMode } from './hand.js';
import { menuOpen, newNote, toggleMenu, updateMenuKeys, updateMenuSegs } from './notes.js';
import { exportPDF, exportPNG, exportSVG } from './export.js';
import { closeDialog, dialogOpen } from './dialogs.js';
import { closeSettings, openSettings, renderKeysTab, settingsOpen, settingsTab } from './settings.js';

/* ============================ tema ============================ */
export function setTheme(t) {
  const prev = prefs.theme;
  prefs.theme = t;
  // la tinta por defecto cambia con el fondo para seguir siendo visible
  if (prev !== t) {
    const from = t === 'dark' ? INK_LIGHT : INK_DARK, to = t === 'dark' ? INK_DARK : INK_LIGHT;
    for (const k of ['pen', 'brush', 'shape']) if (prefs.tools[k].color.toLowerCase() === from) prefs.tools[k].color = to;
  }
  savePrefs();
  applyTheme();
}
export function applyTheme() {
  document.documentElement.dataset.theme = prefs.theme;
  // color elegido para las flechas (si no, el gris del tema que define el CSS)
  if (prefs.ptrColor) document.documentElement.style.setProperty('--ptr', prefs.ptrColor);
  else document.documentElement.style.removeProperty('--ptr');
  readColors();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = colors.board;
  if (note) { updateToolbar(); requestRender(); note.thumbStale = true; }
}

/* ============================ teclado ============================ */
/*
 * Todo lo que se puede asignar a una tecla o a un botón (de la tablet, del ratón…).
 * Las acciones "hold" duran mientras se mantiene pulsado: down() al pulsar, up() al soltar.
 */
export const center = () => [innerWidth / 2, innerHeight / 2];
export let holdEraserPrev = null;
export const ACTIONS = [
  { id: 'tool.pen', group: 'Herramientas', label: 'Lápiz', run: () => pickTool('pen') },
  { id: 'tool.brush', group: 'Herramientas', label: 'Pincel', run: () => pickTool('brush') },
  { id: 'tool.eraser', group: 'Herramientas', label: 'Borrador', run: () => pickTool('eraser') },
  { id: 'tool.shape', group: 'Herramientas', label: 'Formas', run: () => pickTool('shape') },
  { id: 'tool.lasso', group: 'Herramientas', label: 'Selección con lazo (mover, escalar, copiar)', run: () => setLasso(!lassoMode) },
  { id: 'tool.hand', group: 'Herramientas', label: 'Mano (mover trazos y formas)', run: () => setHandMode(!handMode) },
  { id: 'tool.mirror', group: 'Herramientas', label: 'Espejo (trazar un eje de simetría)', run: () => setMirrorMode(!mirrorMode) },
  { id: 'tool.swap', group: 'Herramientas', label: 'Volver a la herramienta anterior', run: () => pickTool(prevTool && prevTool !== prefs.tool ? prevTool : prefs.tool === 'pen' ? 'eraser' : 'pen') },
  {
    id: 'hold.eraser', group: 'Herramientas', label: 'Borrador mientras se mantiene', hold: true,
    down: () => { if (prefs.tool !== 'eraser') { holdEraserPrev = prefs.tool; pickTool('eraser'); } },
    up: () => { if (holdEraserPrev && prefs.tool === 'eraser') pickTool(holdEraserPrev); holdEraserPrev = null; },
  },
  { id: 'size.down', group: 'Herramientas', label: 'Reducir diámetro', repeat: true, run: () => changeSize(-1) },
  { id: 'size.up', group: 'Herramientas', label: 'Aumentar diámetro', repeat: true, run: () => changeSize(1) },
  { id: 'voice.record', group: 'Voz', label: 'Nota de voz (mantén pulsado, o toca para el panel)', hold: true, down: () => voiceDown('record'), up: () => voiceUp('record') },
  { id: 'voice.dictate', group: 'Voz', label: 'Transcribir voz (mantén pulsado, o toca para el panel)', hold: true, down: () => voiceDown('dictate'), up: () => voiceUp('dictate') },
  { id: 'edit.undo', group: 'Edición', label: 'Deshacer', repeat: true, run: undo },
  { id: 'edit.redo', group: 'Edición', label: 'Rehacer', repeat: true, run: redo },
  {
    id: 'hold.zoomwheel', group: 'Vista', label: 'Rueda de zoom mientras se mantiene (gira el lápiz alrededor)', hold: true,
    down: () => wheelDown(lastPointer.x, lastPointer.y), up: () => wheelUp(),
  },
  {
    id: 'hold.pan', group: 'Vista', label: 'Mover la pizarra mientras se mantiene', hold: true,
    down: () => { setPanKey(true); board.classList.add('pan-ready'); cursorEl.hidden = true; },
    up: () => { setPanKey(false); board.classList.remove('pan-ready'); },
  },
  { id: 'view.zoomIn', group: 'Vista', label: 'Acercar', repeat: true, run: () => zoomAt(...center(), 1.25) },
  { id: 'view.zoomOut', group: 'Vista', label: 'Alejar', repeat: true, run: () => zoomAt(...center(), 0.8) },
  { id: 'view.reset', group: 'Vista', label: 'Zoom al 100 %', run: resetZoom },
  { id: 'view.fit', group: 'Vista', label: 'Ajustar a contenido', run: fitContent },
  { id: 'note.new', group: 'Notas y capas', label: 'Nueva nota', run: () => newNote() },
  { id: 'layer.new', group: 'Notas y capas', label: 'Nueva capa', run: addLayer },
  { id: 'image.add', group: 'Notas y capas', label: 'Agregar imagen', run: pickImage },
  { id: 'export.png', group: 'Notas y capas', label: 'Exportar como imagen (PNG)', run: exportPNG },
  { id: 'export.svg', group: 'Notas y capas', label: 'Exportar como vectorial (SVG)', run: exportSVG },
  { id: 'export.pdf', group: 'Notas y capas', label: 'Exportar como PDF', run: exportPDF },
  { id: 'ui.menu', group: 'Interfaz', label: 'Abrir / cerrar el menú', run: () => toggleMenu(!menuOpen) },
  { id: 'ui.layers', group: 'Interfaz', label: 'Abrir / cerrar el panel de capas', run: () => setLayersOpen(!layersOpen) },
  { id: 'ui.theme', group: 'Interfaz', label: 'Cambiar tema claro / oscuro', run: () => { setTheme(prefs.theme === 'dark' ? 'light' : 'dark'); updateMenuSegs(); } },
  { id: 'ui.settings', group: 'Interfaz', label: 'Configuración', run: () => openSettings() },
];
export const ACTION_BY_ID = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));

export function pickTool(t) {
  selectTool(t);
  if (flyoutTool) openFlyout(t);
  if (!cursorEl.hidden) moveCursor(lastPointer.x, lastPointer.y);
}
export function changeSize(dir) {
  const s = prefs.tools[prefs.tool];
  s.size = clamp(rangeToSize(sizeToRange(s.size) + dir * 60), SIZE_MIN, SIZE_MAX);
  savePrefs(); refreshFlyout();
  if (!cursorEl.hidden) moveCursor(lastPointer.x, lastPointer.y);
  toast(`${TOOL_INFO[prefs.tool].label}: ${s.size} px`);
}

/* ---- combinaciones: "Ctrl+Alt+Shift+KeyZ", "Mouse3"… ---- */
export const MOD_CODES = /^(Control|Shift|Alt|Meta|OS)(Left|Right)?$|^AltGraph$/;
export function comboOf(e, code) {
  const m = [];
  if (e.ctrlKey) m.push('Ctrl');
  if (e.altKey) m.push('Alt');
  if (e.shiftKey) m.push('Shift');
  if (e.metaKey) m.push('Win');
  m.push(code);
  return m.join('+');
}
export let keyIndex = new Map();
export function rebuildKeyIndex() {
  keyIndex = new Map();
  for (const a of ACTIONS) for (const c of prefs.keys[a.id] || []) keyIndex.set(c, a.id);
}
export let layoutMap = null; // carácter real de cada tecla según la distribución del teclado
if (navigator.keyboard && navigator.keyboard.getLayoutMap) {
  navigator.keyboard.getLayoutMap().then((m) => { layoutMap = m; refreshKeyHints(); }).catch(() => {});
}
export const KEY_NAMES = {
  Space: 'Espacio', Enter: 'Intro', Backspace: 'Retroceso', Delete: 'Supr', Insert: 'Insert', Home: 'Inicio', End: 'Fin',
  PageUp: 'RePág', PageDown: 'AvPág', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Tab: 'Tab',
  Escape: 'Esc', CapsLock: 'Bloq Mayús', ContextMenu: 'Menú', Pause: 'Pausa', ScrollLock: 'Bloq Despl', PrintScreen: 'Impr Pant',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num −', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadEnter: 'Num Intro', NumpadDecimal: 'Num .',
  Mouse3: 'Botón Atrás', Mouse4: 'Botón Adelante',
};
export const US_PUNCT = { Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backquote: '`', IntlBackslash: '<' };
export function keyName(code) {
  if (KEY_NAMES[code]) return tr(KEY_NAMES[code]);
  let m;
  if ((m = /^Numpad(\d)$/.exec(code))) return 'Num ' + m[1];
  if (/^F\d+$/.test(code)) return code;
  const ch = layoutMap && layoutMap.get(code);
  if (ch && ch.trim()) return ch.toUpperCase();
  if ((m = /^(Key|Digit)(.)$/.exec(code))) return m[2];
  return US_PUNCT[code] || code;
}
export const comboLabel = (c) => c.split('+').map((p) => (p === 'Ctrl' || p === 'Alt' || p === 'Shift' || p === 'Win' ? p : keyName(p))).join('+');
export const keyHint = (id) => { const c = (prefs.keys[id] || [])[0]; return c ? ` (${comboLabel(c)})` : ''; };
export function refreshKeyHints() {
  buildToolbar();
  updateUndoButtons();
  updateMenuKeys();
  if (settingsOpen && settingsTab === 'keys') renderKeysTab();
}

/* ---- ejecución ---- */
export const holds = new Map(); // combinación mantenida -> acción
export function runAction(id, combo, repeat) {
  const a = ACTION_BY_ID[id];
  if (!a) return;
  if (a.hold) {
    if (holds.has(combo)) return;
    holds.set(combo, a);
    a.down();
  } else if (!repeat || a.repeat) a.run();
}
/** Suelta las acciones mantenidas con esa tecla/botón (aunque ya se soltaran los modificadores). */
export function releaseHolds(code) {
  for (const [c, a] of holds) {
    if (code && c.split('+').pop() !== code) continue;
    holds.delete(c);
    a.up();
  }
}

export const typing = (e) => e.target.isContentEditable || (e.target.closest && e.target.closest('input, textarea, select'));
addEventListener('keydown', (e) => {
  if (dialogOpen) {
    if (e.key === 'Escape') { e.preventDefault(); closeDialog(); }
    return;
  }
  if (settingsOpen) {
    if (e.key === 'Escape' && !typing(e)) { e.preventDefault(); closeSettings(); }
    return;
  }
  if (typing(e)) return;
  const k = e.key.toLowerCase();
  if (recState) {
    if (k === 'escape') { e.preventDefault(); stopRecording(true); return; }
    if (k === 'enter') { e.preventDefault(); stopRecording(false); return; }
  }
  if (dict) {
    if (k === 'escape') { e.preventDefault(); stopDictation(true); return; }
    if (k === 'enter') { e.preventDefault(); stopDictation(false); return; }
  }
  if (aiming && (k === 'escape' || k === 'enter')) { e.preventDefault(); finishAim(k === 'escape'); return; }
  if (placing && (k === 'escape' || k === 'enter')) { e.preventDefault(); dropPlacing(); return; }
  if (selectedImage && (k === 'delete' || k === 'backspace')) { e.preventDefault(); deleteImage(selectedImage); return; }
  if (selectedImage && (k === 'escape' || k === 'enter')) { e.preventDefault(); selectImage(null); return; }
  if (selectedText && (k === 'delete' || k === 'backspace')) { e.preventDefault(); deleteText(selectedText); return; }
  if (sel && (k === 'delete' || k === 'backspace')) { e.preventDefault(); deleteSelection(); return; }
  if (sel && k === 'escape') { e.preventDefault(); clearSelection(); return; }
  if (mirrorMode && k === 'escape') { e.preventDefault(); setMirrorMode(false); return; }
  if (handMode && k === 'escape') { e.preventDefault(); setHandMode(false); return; }
  if (sel && e.ctrlKey && e.code === 'KeyD') { e.preventDefault(); duplicateSelection(); return; }
  if (MOD_CODES.test(e.code)) return;
  const combo = comboOf(e, e.code);
  const id = keyIndex.get(combo);
  if (id) { e.preventDefault(); runAction(id, combo, e.repeat); return; }
  if (k === 'escape') { closeFlyout(); toggleMenu(false); setLayersOpen(false); }
});
addEventListener('keyup', (e) => releaseHolds(e.code));
addEventListener('blur', () => releaseHolds(null));

// botones Atrás/Adelante (muchas tablets y ratones los usan): asignables, sin navegar
addEventListener('mousedown', (e) => {
  if (e.button !== 3 && e.button !== 4) return;
  e.preventDefault();
  if (settingsOpen) return;
  const combo = comboOf(e, 'Mouse' + e.button);
  const id = keyIndex.get(combo);
  if (id) runAction(id, combo, false);
}, true);
addEventListener('mouseup', (e) => {
  if (e.button !== 3 && e.button !== 4) return;
  e.preventDefault();
  releaseHolds('Mouse' + e.button);
}, true);
