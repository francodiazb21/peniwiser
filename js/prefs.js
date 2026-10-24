import { $, INK_LIGHT, TOOL_INFO } from './util.js';

/* ============================ preferencias ============================ */
export const PREFS_KEY = 'peniwiser.prefs';
export const DEFAULT_PREFS = {
  tool: 'pen',
  tools: {
    pen: { color: INK_LIGHT, opacity: 1, size: 3 },
    brush: { color: '#2f6fed', opacity: 0.8, size: 18 },
    eraser: { size: 28, opacity: 1, mode: 'stroke' },
    shape: { color: INK_LIGHT, opacity: 1, size: 3, kind: 'rect' },
  },
  theme: 'light',
  bg: 'dots',
  lastNoteId: null,
  voiceLang: null,
  mic: '',            // deviceId del micrófono ('' = el predeterminado de Windows)
  micClean: true,     // reducción de ruido, eco y ganancia automática
  sttEngine: 'local', // transcripción: 'local' (Whisper en este equipo) o 'edge' (servicio de Edge)
  sttModel: 'small',  // modelo de Whisper: 'base' (rápido) o 'small' (preciso)
  penSide: 'pan',     // botón lateral del lápiz: 'pan' (mover) o 'eraser'
  smooth: 'mid',      // estabilizador del trazo
  ptrColor: '',       // color de las flechas de las notas ('' = gris según el tema)
  shapes: true,       // línea, rectángulo o círculo al mantener el lápiz quieto al final del trazo
  uiLang: 'auto',     // idioma de la interfaz: 'auto' (el del sistema), 'es' o 'en'
  welcomed: false,    // ya se mostró la bienvenida
    licenseKey: '',     // clave de Peniwiser Pro (js/license.js)
  sttAgreed: false,   // aceptó descargar el modelo de voz
  sttDevice: 'webgpu', // Whisper en la tarjeta gráfica ('webgpu', vuelve sola a la CPU si falla) o en la CPU ('wasm')
  lastBackup: null,   // fecha de la última copia de seguridad
  backupSince: null,  // primer arranque, para el recordatorio si aún no hay ninguna copia
  backupDays: 7,      // recordar hacer copia cada N días (0 = nunca)
  backupSnooze: 0,    // "más tarde": no volver a recordar antes de esta fecha
  keys: null,         // atajos: { acción: ['Ctrl+KeyZ', 'Mouse3', ...] }
};
/*
 * Atajos por defecto. Se guardan por tecla física (KeyboardEvent.code) para que
 * no dependan de Mayús ni de la distribución; "Mouse3/Mouse4" son los botones
 * atrás/adelante (los botones de la tablet pueden emitir teclas o esos botones).
 */
export const DEFAULT_KEYS = {
  'tool.pen': ['KeyP', 'Digit1'],
  'tool.brush': ['KeyB', 'Digit2'],
  'tool.eraser': ['KeyE', 'Digit3'],
  'tool.shape': ['KeyF', 'Digit4'],
  'tool.swap': ['KeyX'],
  'tool.lasso': ['KeyS'],
  'tool.hand': ['KeyH'],
  'tool.mirror': ['KeyY'],
  'hold.eraser': [],
  'size.down': ['BracketLeft'],
  'size.up': ['BracketRight'],
  'voice.record': ['KeyR'],
  'voice.dictate': ['KeyV'],
  'edit.undo': ['Ctrl+KeyZ'],
  'edit.redo': ['Ctrl+KeyY', 'Ctrl+Shift+KeyZ'],
  'hold.pan': ['Space'],
  'hold.zoomwheel': ['KeyZ'],
  'view.zoomIn': ['Ctrl+Equal', 'Ctrl+NumpadAdd', 'Ctrl+BracketRight'],
  'view.zoomOut': ['Ctrl+Minus', 'Ctrl+NumpadSubtract', 'Ctrl+Slash'],
  'view.reset': ['Ctrl+Digit0', 'Ctrl+Numpad0'],
  'view.fit': ['Shift+Digit1'],
  'note.new': [],
  'layer.new': [],
  'image.add': ['KeyI'],
  'export.png': [],
  'export.svg': [],
  'export.pdf': [],
  'ui.menu': ['KeyM'],
  'ui.layers': ['KeyL'],
  'ui.theme': [],
  'ui.settings': ['Ctrl+Comma'],
};
export function loadPrefs() {
  const p = structuredClone(DEFAULT_PREFS);
  p.keys = structuredClone(DEFAULT_KEYS);
  try {
    const s = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
    if (s) {
      for (const k of ['tool', 'theme', 'bg', 'lastNoteId', 'voiceLang', 'mic', 'micClean', 'sttEngine', 'sttModel', 'penSide', 'smooth', 'ptrColor', 'shapes', 'uiLang', 'welcomed', 'licenseKey', 'sttAgreed', 'sttDevice', 'lastBackup', 'backupSince', 'backupDays', 'backupSnooze']) if (s[k] != null) p[k] = s[k];
      if (s.uiLang == null) p.uiLang = 'es'; // quien ya usaba Peniwiser (en español) no cambia de idioma solo
      if (s.tools) for (const t of Object.keys(p.tools)) Object.assign(p.tools[t], s.tools[t] || {});
      // acciones nuevas conservan su atajo por defecto
      if (s.keys) for (const id of Object.keys(DEFAULT_KEYS)) if (Array.isArray(s.keys[id])) p.keys[id] = s.keys[id].filter((c) => typeof c === 'string');
    }
  } catch { /* sin almacenamiento: usar valores por defecto */ }
  if (!TOOL_INFO[p.tool]) p.tool = 'pen';
  return p;
}
export const prefs = loadPrefs();
export function savePrefs() {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* ignorar */ }
}

/* ============================ idioma de la interfaz ============================ */
/*
 * El texto de la interfaz está en español dentro del código; js/i18n.js tiene las traducciones.
 * Un observador traduce lo que aparece en pantalla (texto y title/placeholder/aria-label),
 * y toast/confirm traducen sus mensajes. Lo escrito por el usuario no se toca nunca.
 */
export const UI_LANG = (() => {
  const all = window.PENIWISER_I18N || {};
  if (prefs.uiLang === 'es' || all[prefs.uiLang]) return prefs.uiLang;
  const sys = (navigator.language || 'es').slice(0, 2).toLowerCase();
  return sys === 'es' || !all[sys] ? (sys === 'es' ? 'es' : all.en ? 'en' : 'es') : sys;
})();
export const I18N = UI_LANG !== 'es' && window.PENIWISER_I18N ? window.PENIWISER_I18N[UI_LANG] : null;
document.documentElement.lang = UI_LANG;
/** Traduce un texto de la interfaz (conserva los espacios de alrededor); si no hay traducción, lo deja igual. */
export function tr(s) {
  if (!I18N || typeof s !== 'string') return s;
  const k = s.trim().replace(/\s+/g, ' '); // el HTML del código parte las frases en varias líneas
  if (!k) return s;
  let r = I18N.strings[k];
  if (r === undefined) {
    for (const [re, to] of I18N.patterns) {
      const m = re.exec(k);
      if (!m) continue;
      r = typeof to === 'function' ? to(m, tr) : k.replace(re, to);
      if (r !== undefined) break; // undefined: este patrón no sabe traducirlo, probar el siguiente
    }
  }
  if (r === undefined || r === k) return s;
  return s.slice(0, s.length - s.trimStart().length) + r + s.slice(s.trimEnd().length);
}
export const ask = (msg) => confirm(tr(msg));
/** Los botones de solo icono usan su title como nombre accesible (lectores de pantalla). */
export function a11yNames(root) {
  const list = root.matches && root.matches('button') ? [root] : root.querySelectorAll ? root.querySelectorAll('button') : [];
  for (const b of list) {
    let t = b.getAttribute('title');
    if (!t && b.getAttribute('role') === 'switch') { // interruptores de Configuración: la etiqueta de su fila
      const l = b.closest('.st-row') && b.closest('.st-row').querySelector('.st-label');
      t = l && l.textContent.trim();
    }
    if (t && !b.textContent.trim() && b.getAttribute('aria-label') !== t) b.setAttribute('aria-label', t);
  }
}
new MutationObserver((list) => {
  for (const m of list) {
    if (m.type === 'childList') { for (const n of m.addedNodes) if (n.nodeType === 1) a11yNames(n); }
    else if (m.target.nodeType === 1 && m.target.matches('button')) a11yNames(m.target);
  }
}).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['title'] });
document.addEventListener('DOMContentLoaded', () => a11yNames(document.body));
// contenido del usuario: notas, nombres, lo dictado y los resultados de búsqueda
export const NO_TR = '.tn-text, .dc-text, .note-item .name, #noteTitle, .lname, .is-name, .np-hit, [contenteditable="true"], textarea';
export const TR_ATTRS = ['title', 'placeholder', 'aria-label'];
// (las traducciones de title también llegan a aria-label: a11yNames las copia)
export function trNode(n) {
  if (n.nodeType === 3) {
    const p = n.parentElement;
    if (!p || p.closest(NO_TR) || p.closest('script, style')) return;
    const v = n.nodeValue, r = tr(v);
    if (r !== v) n.nodeValue = r;
  } else if (n.nodeType === 1) {
    for (const a of TR_ATTRS) {
      const v = n.getAttribute(a);
      if (v) { const r = tr(v); if (r !== v) n.setAttribute(a, r); }
    }
    if (n.closest(NO_TR)) return;
    for (let c = n.firstChild; c; c = c.nextSibling) trNode(c);
  }
}
if (I18N) {
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'childList') for (const n of m.addedNodes) trNode(n);
      else if (m.type === 'characterData') trNode(m.target);
      else if (m.type === 'attributes') { const v = m.target.getAttribute(m.attributeName); if (v) { const r = tr(v); if (r !== v) m.target.setAttribute(m.attributeName, r); } }
    }
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: TR_ATTRS });
  document.addEventListener('DOMContentLoaded', () => trNode(document.body));
  if (document.body) trNode(document.body);
}

/* ============================ aviso ============================ */
export const toastEl = $('#toast');
export let toastTimer = 0;
export function toast(msg) {
  toastEl.textContent = tr(msg);
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
}
