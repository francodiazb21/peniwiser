'use strict';
/*
 * Peniwiser — pizarra infinita para notas rápidas con lápiz.
 *
 * Coordenadas: los trazos se guardan en "mundo" (doble precisión).
 *   pantalla = mundo * view.scale + (view.x, view.y)
 * Cada trazo guarda su propio origen (ox, oy) y su Path2D en coordenadas
 * locales, para que el zoom extremo no pierda precisión en el lienzo.
 */
(() => {
  /* ============================ utilidades ============================ */
  const $ = (s, r = document) => r.querySelector(s);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dpr = () => window.devicePixelRatio || 1;
  const TAU = Math.PI * 2;

  const MIN_SCALE = 1e-12, MAX_SCALE = 1e12;
  const SIZE_MIN = 1, SIZE_MAX = 150;
  const HOLD_MS = 380;
  const PALETTE = [
    '#1f2328', '#f8f9fa', '#868e96', '#e03131', '#f76707', '#f59f00', '#2f9e44',
    '#0c8599', '#1971c2', '#2f6fed', '#6741d9', '#c2255c', '#8d5524',
  ];
  const INK_LIGHT = '#1f2328', INK_DARK = '#f8f9fa';

  const ICONS = {
    pen: '<path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/><path d="m14.5 5.5 3 3"/>',
    brush: '<path d="m9.06 11.9 8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08"/><path d="M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z"/>',
    eraser: '<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
    undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
    redo: '<path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7"/>',
    layers: '<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
    eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><path d="m2 2 20 20"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    up: '<path d="m18 15-6-6-6 6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    filePlus: '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5Z"/><path d="M14 2v6h6"/><path d="M12 12v6"/><path d="M9 15h6"/>',
    fit: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
    lasso: '<path d="M7 22a5 5 0 0 1-2-4"/><path d="M3.3 14A6.8 6.8 0 0 1 2 10c0-4.4 4.5-8 10-8s10 3.6 10 8-4.5 8-10 8a12 12 0 0 1-5-1"/><circle cx="5" cy="16" r="2"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
    minus: '<path d="M5 12h14"/>',
    broom: '<path d="M3 21h18"/><path d="M5 21v-4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4"/><path d="M12 15V3"/>',
    mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M19 10v1a7 7 0 0 1-14 0v-1"/><path d="M12 18v4"/>',
    type: '<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>',
    transcribe: '<rect x="2.5" y="3" width="6" height="10" rx="3"/><path d="M1 10a4.5 4.5 0 0 0 9 0"/><path d="M5.5 14.5V18"/><path d="M14 6h7"/><path d="M14 11h7"/><path d="M14 16h4"/>',
    play: '<path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5Z" fill="currentColor"/>',
    pause: '<rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor"/>',
    settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  };
  const icon = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;

  const TOOL_INFO = {
    pen: { label: 'Lápiz', key: 'P' },
    brush: { label: 'Pincel', key: 'B' },
    eraser: { label: 'Borrador', key: 'E' },
  };

  /* ============================ preferencias ============================ */
  const PREFS_KEY = 'peniwiser.prefs';
  const DEFAULT_PREFS = {
    tool: 'pen',
    tools: {
      pen: { color: INK_LIGHT, opacity: 1, size: 3 },
      brush: { color: '#2f6fed', opacity: 0.8, size: 18 },
      eraser: { size: 28, opacity: 1, mode: 'stroke' },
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
  const DEFAULT_KEYS = {
    'tool.pen': ['KeyP', 'Digit1'],
    'tool.brush': ['KeyB', 'Digit2'],
    'tool.eraser': ['KeyE', 'Digit3'],
    'tool.swap': ['KeyX'],
    'tool.lasso': ['KeyS'],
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
  function loadPrefs() {
    const p = structuredClone(DEFAULT_PREFS);
    p.keys = structuredClone(DEFAULT_KEYS);
    try {
      const s = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
      if (s) {
        for (const k of ['tool', 'theme', 'bg', 'lastNoteId', 'voiceLang', 'mic', 'micClean', 'sttEngine', 'sttModel', 'penSide', 'smooth', 'ptrColor', 'shapes', 'uiLang', 'welcomed', 'sttAgreed', 'sttDevice', 'lastBackup', 'backupSince', 'backupDays', 'backupSnooze']) if (s[k] != null) p[k] = s[k];
        if (s.uiLang == null) p.uiLang = 'es'; // quien ya usaba Peniwiser (en español) no cambia de idioma solo
        if (s.tools) for (const t of Object.keys(p.tools)) Object.assign(p.tools[t], s.tools[t] || {});
        // acciones nuevas conservan su atajo por defecto
        if (s.keys) for (const id of Object.keys(DEFAULT_KEYS)) if (Array.isArray(s.keys[id])) p.keys[id] = s.keys[id].filter((c) => typeof c === 'string');
      }
    } catch { /* sin almacenamiento: usar valores por defecto */ }
    if (!TOOL_INFO[p.tool]) p.tool = 'pen';
    return p;
  }
  const prefs = loadPrefs();
  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* ignorar */ }
  }

  /* ============================ idioma de la interfaz ============================ */
  /*
   * El texto de la interfaz está en español dentro del código; js/i18n.js tiene las traducciones.
   * Un observador traduce lo que aparece en pantalla (texto y title/placeholder/aria-label),
   * y toast/confirm traducen sus mensajes. Lo escrito por el usuario no se toca nunca.
   */
  const UI_LANG = (() => {
    const all = window.PENIWISER_I18N || {};
    if (prefs.uiLang === 'es' || all[prefs.uiLang]) return prefs.uiLang;
    const sys = (navigator.language || 'es').slice(0, 2).toLowerCase();
    return sys === 'es' || !all[sys] ? (sys === 'es' ? 'es' : all.en ? 'en' : 'es') : sys;
  })();
  const I18N = UI_LANG !== 'es' && window.PENIWISER_I18N ? window.PENIWISER_I18N[UI_LANG] : null;
  document.documentElement.lang = UI_LANG;
  /** Traduce un texto de la interfaz (conserva los espacios de alrededor); si no hay traducción, lo deja igual. */
  function tr(s) {
    if (!I18N || typeof s !== 'string') return s;
    const k = s.trim().replace(/\s+/g, ' '); // el HTML del código parte las frases en varias líneas
    if (!k) return s;
    let r = I18N.strings[k];
    if (r === undefined) {
      for (const [re, to] of I18N.patterns) {
        const m = re.exec(k);
        if (m) { r = typeof to === 'function' ? to(m, tr) : k.replace(re, to); break; }
      }
    }
    if (r === undefined || r === k) return s;
    return s.slice(0, s.length - s.trimStart().length) + r + s.slice(s.trimEnd().length);
  }
  const ask = (msg) => confirm(tr(msg));
  /** Los botones de solo icono usan su title como nombre accesible (lectores de pantalla). */
  function a11yNames(root) {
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
  const NO_TR = '.tn-text, .dc-text, .note-item .name, #noteTitle, .lname, .is-name, .np-hit, [contenteditable="true"], textarea';
  const TR_ATTRS = ['title', 'placeholder', 'aria-label'];
  // (las traducciones de title también llegan a aria-label: a11yNames las copia)
  function trNode(n) {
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

  /* ============================ almacenamiento (IndexedDB) ============================ */
  /*
   * Los trazos se guardan en bloques de CHUNK trazos (almacén 'chunks', clave "<nota>/<capa>/<n>").
   * Como un trazo no cambia después de terminarlo, la firma de un bloque (los ids de sus trazos)
   * basta para saber si hay que reescribirlo: al dibujar solo se guarda el último bloque de la capa.
   * El registro 'data' lleva el resto (vista, textos, imágenes) y la cabecera de cada capa.
   * Store.getData() devuelve siempre la nota entera, como antes.
   */
  const CHUNK = 256;
  function chunkSig(strokes, i, end) {
    let h = end - i;
    for (let j = i; j < end; j++) { const id = strokes[j].id; for (let k = 0; k < id.length; k++) h = (h * 31 + id.charCodeAt(k)) | 0; }
    return h;
  }
  const Store = {
    sigs: new Map(), // nota → Map(bloque → firma) de lo que hay guardado
    db: null,
    mem: { meta: new Map(), data: new Map(), audio: new Map(), kv: new Map() },
    changed: () => {}, // avisos para la carpeta sincronizada (put/del sin `quiet`)
    deleted: () => {},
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

  /* ============================ geometría de trazos ============================ */
  function pressureRadius(tool, R, p) {
    if (tool === 'pen') return R * (0.4 + 0.6 * p);
    if (tool === 'brush') return R * (0.08 + 0.92 * Math.pow(p, 1.3));
    return R;
  }

  /*
   * Un trazo se dibuja como la unión de círculos y envolventes tangentes entre
   * círculos consecutivos, todos con la misma orientación (regla nonzero => unión
   * limpia, sin oscurecer solapes). Se construye en flujo para poder dibujarlo de
   * forma incremental mientras se traza: el coste por fotograma no crece con la
   * longitud del trazo.
   */
  const THIN = 0.35; // distancia mínima entre puntos, relativa al radio

  function newBuilder() {
    return { P: [], L: 0, lx: 0, ly: 0, committed: 0, em: newEmitter(), bb: [Infinity, Infinity, -Infinity, -Infinity], path: new Path2D() };
  }
  /** Añade un punto (coordenadas de mundo). Devuelve false si se descarta por estar demasiado cerca. */
  function builderPush(st, b, wx, wy, p, force) {
    const R = st.size / 2, x = wx - st.ox, y = wy - st.oy;
    if (b.P.length) {
      const dx = x - b.lx, dy = y - b.ly, d2 = dx * dx + dy * dy, md = R * THIN;
      if (!force && d2 < md * md) return false;
      b.L += Math.sqrt(d2);
    }
    let r = pressureRadius(st.tool, R, p);
    if (st.tool === 'brush') { const ts = R * 2.2; if (b.L < ts) r *= 0.3 + 0.7 * Math.sqrt(b.L / ts); }
    b.P.push(x, y, Math.max(r, R * 0.03));
    b.lx = x; b.ly = y;
    return true;
  }
  /** Muestras Catmull-Rom del segmento i (t en [0,1)), subdividido según su curvatura. */
  function segSamples(P, m, i, out) {
    const a = Math.max(i - 1, 0) * 3, b = i * 3, c = (i + 1) * 3, d = Math.min(i + 2, m - 1) * 3;
    const x0 = P[a], y0 = P[a + 1], x1 = P[b], y1 = P[b + 1], r1 = P[b + 2];
    const x2 = P[c], y2 = P[c + 1], r2 = P[c + 2], x3 = P[d], y3 = P[d + 1];
    const ax = -x0 + x2, ay = -y0 + y2;
    const bx = 2 * x0 - 5 * x1 + 4 * x2 - x3, by = 2 * y0 - 5 * y1 + 4 * y2 - y3;
    const cx = -x0 + 3 * x1 - 3 * x2 + x3, cy = -y0 + 3 * y1 - 3 * y2 + y3;
    // desviación de la curva respecto a la cuerda en t = 0.5
    const mx = 0.5 * (2 * x1 + ax * 0.5 + bx * 0.25 + cx * 0.125), my = 0.5 * (2 * y1 + ay * 0.5 + by * 0.25 + cy * 0.125);
    const dev = Math.hypot(mx - (x1 + x2) / 2, my - (y1 + y2) / 2);
    const tol = Math.min(r1, r2) * 0.08;
    const steps = dev <= tol ? 1 : Math.min(12, Math.ceil(Math.sqrt(dev / tol)));
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      out.push(0.5 * (2 * x1 + ax * t + bx * t2 + cx * t3), 0.5 * (2 * y1 + ay * t + by * t2 + cy * t3), r1 + (r2 - r1) * t);
    }
  }

  function newEmitter() { return { n: 0, px: 0, py: 0, pr: 0, pc: false, dx: 0, dy: 0, pa: 0, hasDir: false }; }
  function circle(path, x, y, r) { path.moveTo(x + r, y); path.arc(x, y, r, 0, TAU); }
  /** Emite un punto del trazo: envolvente desde el anterior y, si hace falta, círculo de unión. */
  function emit(em, path, bb, x, y, r) {
    if (x - r < bb[0]) bb[0] = x - r;
    if (y - r < bb[1]) bb[1] = y - r;
    if (x + r > bb[2]) bb[2] = x + r;
    if (y + r > bb[3]) bb[3] = y + r;
    if (em.n === 0) {
      circle(path, x, y, r);
      em.px = x; em.py = y; em.pr = r; em.pc = true; em.n = 1;
      return;
    }
    const px = em.px, py = em.py, pr = em.pr;
    const dx = x - px, dy = y - py, d = Math.hypot(dx, dy);
    if (d <= Math.abs(pr - r) || d === 0) {
      // un círculo contiene al otro
      if (r > pr) { circle(path, x, y, r); em.px = x; em.py = y; em.pr = r; em.pc = true; em.hasDir = false; }
      else if (!em.pc) { circle(path, px, py, pr); em.pc = true; }
      return;
    }
    const ux = dx / d, uy = dy / d, a = (pr - r) / d;
    // círculo en la unión anterior solo si gira o cambia el grosor de golpe
    if (!em.pc && (!em.hasDir || ux * em.dx + uy * em.dy < 0.985 || Math.abs(a - em.pa) > 0.06)) circle(path, px, py, pr);
    const b = Math.sqrt(Math.max(0, 1 - a * a));
    const v1x = a * ux - b * uy, v1y = a * uy + b * ux;
    const v2x = a * ux + b * uy, v2y = a * uy - b * ux;
    // Si no hay círculo en la unión, la envolvente retrocede un poco para solaparse con
    // la anterior: dos polígonos que solo se tocan dejan una costura visible al suavizar.
    const back = em.hasDir ? Math.min(pr * 0.3, d * 0.5) : 0;
    const qx = px - ux * back, qy = py - uy * back;
    const Ax = qx + pr * v1x, Ay = qy + pr * v1y, Bx = x + r * v1x, By = y + r * v1y;
    const Cx = x + r * v2x, Cy = y + r * v2y, Dx = qx + pr * v2x, Dy = qy + pr * v2y;
    // misma orientación que los círculos (positiva con y hacia abajo)
    if ((Bx - Ax) * (Cy - Ay) - (By - Ay) * (Cx - Ax) >= 0) {
      path.moveTo(Ax, Ay); path.lineTo(Bx, By); path.lineTo(Cx, Cy); path.lineTo(Dx, Dy);
    } else {
      path.moveTo(Ax, Ay); path.lineTo(Dx, Dy); path.lineTo(Cx, Cy); path.lineTo(Bx, By);
    }
    path.closePath();
    em.dx = ux; em.dy = uy; em.pa = a; em.hasDir = true;
    em.px = x; em.py = y; em.pr = r; em.pc = false; em.n++;
  }
  function finishEmit(em, path) { if (em.n && !em.pc) circle(path, em.px, em.py, em.pr); }
  /** Emite los segmentos [from, to) del trazo. */
  function emitSegments(P, path, em, bb, from, to) {
    const m = P.length / 3, tmp = [];
    for (let i = from; i < to; i++) {
      tmp.length = 0;
      segSamples(P, m, i, tmp);
      for (let k = 0; k < tmp.length; k += 3) emit(em, path, bb, tmp[k], tmp[k + 1], tmp[k + 2]);
    }
  }
  function emitTail(P, path, em, bb, from) {
    const m = P.length / 3;
    emitSegments(P, path, em, bb, from, m - 1);
    emit(em, path, bb, P[(m - 1) * 3], P[(m - 1) * 3 + 1], P[(m - 1) * 3 + 2]);
    finishEmit(em, path);
  }

  /** Construcción completa del trazo (al terminarlo o al cargar una nota). Con `out`, solo
   *  emite su contorno en ese objeto (para exportar a SVG) sin tocar el trazo. */
  function buildStroke(st, final, out) {
    const raw = st.pts, n = raw.length / 3;
    st.ox = raw[0]; st.oy = raw[1];
    const b = newBuilder();
    for (let i = 0; i < n; i++) builderPush(st, b, raw[i * 3], raw[i * 3 + 1], raw[i * 3 + 2], i === n - 1);
    const P = b.P, m = P.length / 3, R = st.size / 2;
    if (final && st.tool === 'brush' && m > 2) {
      // afinado de la punta final del pincel
      const te = R * 3.2;
      let dist = 0;
      for (let k = m - 1; k >= 0; k--) {
        if (k < m - 1) dist += Math.hypot(P[k * 3 + 3] - P[k * 3], P[k * 3 + 4] - P[k * 3 + 1]);
        if (dist >= te) break;
        P[k * 3 + 2] = Math.max(P[k * 3 + 2] * (0.12 + 0.88 * Math.sqrt(dist / te)), R * 0.03);
      }
    }
    const path = out || new Path2D();
    emitTail(P, path, b.em, b.bb, 0);
    if (out) return;
    st.path = path;
    st.bbox = [st.ox + b.bb[0], st.oy + b.bb[1], st.ox + b.bb[2], st.oy + b.bb[3]];
  }

  /**
   * Avance incremental del trazo en curso: los segmentos que ya no pueden cambiar
   * (Catmull-Rom solo depende de 4 puntos) se emiten una única vez; la punta se
   * recalcula en cada fotograma. Devuelve el Path2D recién consolidado (o null).
   */
  function builderAdvance(b) {
    const m = b.P.length / 3;
    let fresh = null;
    if (b.committed <= m - 3) {
      fresh = new Path2D();
      emitSegments(b.P, fresh, b.em, b.bb, b.committed, m - 2);
      b.committed = m - 2;
      b.path.addPath(fresh);
    }
    const tail = new Path2D();
    if (m) emitTail(b.P, tail, { ...b.em }, b.bb.slice(), b.committed);
    return { fresh, tail };
  }

  /** r (opcional): solo los trazos que tocan ese rectángulo de pantalla [x0, y0, x1, y1]. */
  function drawStrokes(ctx, strokes, v, W, H, d, r) {
    const s = v.scale;
    const x0 = ((r ? r[0] : 0) - v.x) / s, y0 = ((r ? r[1] : 0) - v.y) / s;
    const x1 = ((r ? r[2] : W) - v.x) / s, y1 = ((r ? r[3] : H) - v.y) / s;
    const k = s * d;
    for (const st of strokes) {
      if (st._erased || !st.path) continue;
      const X = st._xf; // selección que se está moviendo o escalando
      let b = st.bbox, ox = st.ox, oy = st.oy, kk = k;
      if (X) {
        const fx = (u) => X.cx + (u - X.cx) * X.k + X.dx, fy = (u) => X.cy + (u - X.cy) * X.k + X.dy;
        b = [fx(b[0]), fy(b[1]), fx(b[2]), fy(b[3])];
        ox = fx(ox); oy = fy(oy); kk = k * X.k;
      }
      if (b[2] < x0 || b[0] > x1 || b[3] < y0 || b[1] > y1) continue;
      if ((b[2] - b[0]) * s < 0.15 && (b[3] - b[1]) * s < 0.15) continue; // invisible a este zoom
      ctx.globalCompositeOperation = st.tool === 'eraser' ? 'destination-out' : 'source-over';
      ctx.globalAlpha = st.opacity;
      ctx.fillStyle = st.tool === 'eraser' ? '#000' : st.color;
      ctx.setTransform(kk, 0, 0, kk, (ox * s + v.x) * d, (oy * s + v.y) * d);
      ctx.fill(st.path);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function distPointSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    t = clamp(t, 0, 1);
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }
  function segSegDist(ax, ay, bx, by, cx, cy, dx, dy) {
    const o = (px, py, qx, qy, rx, ry) => (qx - px) * (ry - py) - (qy - py) * (rx - px);
    const d1 = o(ax, ay, bx, by, cx, cy), d2 = o(ax, ay, bx, by, dx, dy);
    const d3 = o(cx, cy, dx, dy, ax, ay), d4 = o(cx, cy, dx, dy, bx, by);
    if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
    return Math.min(
      distPointSeg(ax, ay, cx, cy, dx, dy), distPointSeg(bx, by, cx, cy, dx, dy),
      distPointSeg(cx, cy, ax, ay, bx, by), distPointSeg(dx, dy, ax, ay, bx, by),
    );
  }
  function strokeHit(st, ax, ay, bx, by, re) {
    const b = st.bbox;
    if (Math.max(ax, bx) + re < b[0] || Math.min(ax, bx) - re > b[2] || Math.max(ay, by) + re < b[1] || Math.min(ay, by) - re > b[3]) return false;
    const p = st.pts, n = p.length / 3, R = st.size / 2;
    if (n === 1) return distPointSeg(p[0], p[1], ax, ay, bx, by) < re + pressureRadius(st.tool, R, p[2]);
    for (let i = 0; i < n - 1; i++) {
      const r = pressureRadius(st.tool, R, Math.max(p[i * 3 + 2], p[i * 3 + 5]));
      if (segSegDist(p[i * 3], p[i * 3 + 1], p[i * 3 + 3], p[i * 3 + 4], ax, ay, bx, by) < re + r) return true;
    }
    return false;
  }

  /* ============================ modelo de nota ============================ */
  let note = null;   // nota abierta
  let view = { x: 0, y: 0, scale: 1 };
  let metaCache = [];
  // (al dividir en módulos, solo el dueño de una variable puede reasignarla)
  function setCurrent(n) { note = n; view = n.view; }
  function setMetaCache(list) { metaCache = list; }
  const history = { undo: [], redo: [] };

  const fmtName = new Intl.DateTimeFormat(UI_LANG, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  function makeLayer(name) { return { id: uid(), name, visible: true, opacity: 1, strokes: [] }; }
  function createNote() {
    const now = Date.now();
    const layer = makeLayer(tr('Capa') + ' 1');
    return {
      id: uid(), name: tr('Nota') + ' ' + fmtName.format(now), created: now, updated: now,
      view: { x: innerWidth / 2, y: innerHeight / 2, scale: 1 },
      layers: [layer], texts: [], images: [], activeLayerId: layer.id, persisted: false, dirty: false, thumb: null,
    };
  }
  const activeLayer = () => note.layers.find((l) => l.id === note.activeLayerId) || note.layers[note.layers.length - 1];
  const noteIsEmpty = (n) => n.layers.every((l) => l.strokes.length === 0) && !n.texts.length && !n.images.length;
  /*
   * Imágenes (lienzo o referencia): rectángulo en coordenadas de mundo bajo todas las capas.
   * El archivo va en el almacén de medios de IndexedDB (el mismo de los audios), por id.
   */
  const serImage = (im) => ({ id: im.id, name: im.name, x: im.x, y: im.y, w: im.w, h: im.h, iw: im.iw, ih: im.ih, opacity: im.opacity, visible: im.visible });

  const serStroke = (s) => ({ id: s.id, tool: s.tool, color: s.color, opacity: s.opacity, size: s.size, pts: s.pts });
  const serText = (t) => ({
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
  const NOTE_FORMAT = 1;
  const MIGRATIONS = [
    (d) => d, // 0 → 1: el formato de siempre, ahora con número de versión
  ];
  function migrateData(data) {
    let d = data, v = data.v || 0;
    while (v < NOTE_FORMAT) { d = MIGRATIONS[v](d); v++; }
    return { ...d, v: Math.max(v, data.v || 0) };
  }
  function noteData(n) {
    return {
      id: n.id, v: NOTE_FORMAT, view: { ...n.view }, activeLayerId: n.activeLayerId,
      layers: n.layers.map((l) => ({ id: l.id, name: l.name, visible: l.visible, opacity: l.opacity, strokes: l.strokes.map(serStroke) })),
      texts: n.texts.filter((t) => !t._placing).map(serText),
      images: n.images.map(serImage),
    };
  }
  function hydrateNote(meta, raw) {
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
      activeLayerId: layers.some((l) => l.id === data.activeLayerId) ? data.activeLayerId : layers[layers.length - 1].id,
      persisted: true, dirty: false, newer: data.v > NOTE_FORMAT,
    };
  }

  /* ============================ guardado ============================ */
  let saveTimer = 0, saving = Promise.resolve();
  function scheduleSave(content) {
    if (content) { note.dirty = true; note.updated = Date.now(); }
    note.viewDirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveNow(false), content ? 900 : 1500);
  }
  /** `thumb`: rehacer también la miniatura (cuesta tanto como pintar la nota entera). */
  function saveNow(thumb = true) {
    clearTimeout(saveTimer);
    const n = note;
    if (!n || (!n.dirty && !n.viewDirty && !(thumb && n.thumbStale))) return saving;
    if (!n.persisted && noteIsEmpty(n)) return saving; // no guardar notas vacías nunca usadas
    if (n.newer) return saving; // de una versión más nueva: guardarla perdería lo que esta no entiende
    if (n.dirty) n.thumbStale = true;
    if (!n.thumb || (thumb && n.thumbStale)) { n.thumb = makeThumb(n); n.thumbStale = false; }
    n.dirty = false; n.viewDirty = false;
    const meta = { id: n.id, name: n.name, created: n.created, updated: n.updated, thumb: n.thumb };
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

  /* ============================ DOM y lienzos ============================ */
  const board = $('#board');
  const cursorEl = $('#cursor');
  const toolbar = $('#toolbar');
  const flyout = $('#flyout');
  const layersEl = $('#layers');
  const menuEl = $('#menu');
  const menuBtn = $('#menuBtn');
  const titleEl = $('#noteTitle');
  const zoomBox = $('#zoomBox');
  const toastEl = $('#toast');

  const bgCanvas = document.createElement('canvas');
  board.appendChild(bgCanvas);
  const imgCanvas = document.createElement('canvas'); // imágenes: entre el fondo y las capas
  board.appendChild(imgCanvas);
  const layerCanvases = new Map();
  const liveCache = document.createElement('canvas');   // capa activa sin el trazo en curso
  const liveStroke = document.createElement('canvas');  // parte consolidada del trazo en curso
  const liveTmp = document.createElement('canvas');     // composición por fotograma
  let liveCacheValid = false;

  function sizeCanvas(c) {
    const d = dpr();
    c.width = Math.max(1, Math.round(innerWidth * d));
    c.height = Math.max(1, Math.round(innerHeight * d));
    c.style.width = innerWidth + 'px';
    c.style.height = innerHeight + 'px';
  }
  function syncLayerCanvases() {
    const ids = new Set(note.layers.map((l) => l.id));
    for (const [id, c] of layerCanvases) if (!ids.has(id)) { c.remove(); layerCanvases.delete(id); }
    for (const l of note.layers) {
      let c = layerCanvases.get(l.id);
      if (!c) { c = document.createElement('canvas'); sizeCanvas(c); layerCanvases.set(l.id, c); }
      board.appendChild(c); // reordena según el orden de capas
      c.style.opacity = l.opacity;
      c.style.display = l.visible ? '' : 'none';
    }
  }

  let colors = {};
  function readColors() {
    const cs = getComputedStyle(document.documentElement);
    const v = (k) => cs.getPropertyValue(k).trim();
    colors = { board: v('--board'), dot: v('--dot'), line: v('--line'), noteBg: v('--note-bg'), noteBorder: v('--note-border'), noteInk: v('--note-ink'), ptr: v('--ptr') };
  }

  /* ============================ render ============================ */
  /*
   * Mover y hacer zoom sin redibujar miles de trazos en cada fotograma:
   *  - `rendered` es la vista con la que están pintados los lienzos de capas e imágenes.
   *  - Mover (mismo zoom): se desplaza lo ya pintado y solo se dibujan las franjas que
   *    entran en pantalla.
   *  - Zoom: la tarjeta gráfica escala lo ya pintado (transform CSS) y, al parar, se
   *    redibuja nítido. El fondo, las notas y las flechas siempre van a la vista actual.
   * Cualquier cambio de contenido (requestRender) obliga a redibujar todo.
   */
  let raf = 0, needAll = false, contentDirty = true, rendered = null, settleTimer = 0, lastFull = 0;
  const dirtyLayers = new Set();
  const SETTLE_MS = 140;
  const renderStats = { full: 0, shift: 0, zoom: 0, why: {} }; // para las pruebas de fluidez
  function schedule() { if (!raf) raf = requestAnimationFrame(flush); }
  function requestRender() { needAll = true; contentDirty = true; liveCacheValid = false; schedule(); }
  /** Pinta ya todo con la vista actual (antes de empezar un trazo). */
  function renderNow() { contentDirty = true; needAll = true; flush(); }
  function invalidateLive() { liveCacheValid = false; }
  /** Solo cambió la vista (mover / zoom). */
  function requestView() { needAll = true; schedule(); }
  function requestLayer(l) { dirtyLayers.add(l); schedule(); }
  const renderedIsView = () => rendered && !rendered.zoomed && !refreshing && rendered.x === view.x && rendered.y === view.y && rendered.scale === view.scale;
  const paintCanvases = () => [imgCanvas, ...note.layers.filter((l) => l.visible).map((l) => layerCanvases.get(l.id)).filter(Boolean)];

  function flush() {
    raf = 0;
    if (needAll) {
      needAll = false;
      renderBg();
      const sized = rendered && rendered.w === imgCanvas.width && rendered.h === imgCanvas.height;
      const drawing = live && live.kind !== 'pan'; // trazo o borrado en curso
      if (contentDirty || !sized || drawing || dirtyLayers.size) {
        const why = contentDirty ? 'content' : !sized ? 'size' : drawing ? 'live' : 'layer';
        renderStats.why[why] = (renderStats.why[why] || 0) + 1;
        fullRender();
      }
      else if (view.scale === rendered.scale && !rendered.zoomed) shiftRender();
      else zoomPreview();
      renderTexts();
      positionImgSel();
      positionSel();
      updateZoom();
    } else if (dirtyLayers.size) {
      // una capa cambió (trazo nuevo, borrado…): si los lienzos no están en la vista actual, todo
      if (!renderedIsView()) fullRender();
      else { for (const l of dirtyLayers) if (l.visible && note.layers.includes(l)) renderLayer(l); dirtyLayers.clear(); }
    }
    if (layersOpen) scheduleLayerThumbs();
  }
  // cada lienzo recuerda con qué vista está pintado (_rv): así se pueden refrescar de a uno
  const snap = () => ({ x: view.x, y: view.y, scale: view.scale });
  let refreshing = null; // cola de lienzos por redibujar nítidos, uno por fotograma
  function paintOne(c) {
    if (c === imgCanvas) renderImages();
    else { const l = note.layers.find((x) => layerCanvases.get(x.id) === c); if (l) renderLayer(l); }
    c._rv = snap();
  }
  function fullRender() {
    renderStats.full++;
    if (!live) snapView(); // < medio píxel: invisible, y desplazar después queda exacto
    clearTimeout(settleTimer);
    refreshing = null;
    contentDirty = false;
    dirtyLayers.clear();
    rendered = { ...snap(), w: imgCanvas.width, h: imgCanvas.height, zoomed: false };
    for (const c of [imgCanvas, ...layerCanvases.values()]) c._rv = snap();
    renderImages();
    for (const l of note.layers) if (l.visible) renderLayer(l);
    applyXform();
    lastFull = performance.now();
  }
  /** Transform CSS de cada lienzo: lleva lo pintado con su vista a la vista actual. */
  function applyXform() {
    for (const c of [imgCanvas, ...layerCanvases.values()]) {
      const rv = c._rv || rendered;
      const k = view.scale / rv.scale, tx = view.x - rv.x * k, ty = view.y - rv.y * k;
      const t = k === 1 && tx === 0 && ty === 0 ? '' : `translate(${tx}px, ${ty}px) scale(${k})`;
      if (c.style.transform !== t) c.style.transform = t;
    }
  }
  function shiftRender() {
    const d = dpr(), W = rendered.w, H = rendered.h;
    // desplazamiento en píxeles enteros del lienzo (sin remuestrear: nítido); el resto, por CSS
    const dx = Math.round((view.x - rendered.x) * d), dy = Math.round((view.y - rendered.y) * d);
    renderStats.shift++;
    if (!dx && !dy) { applyXform(); return; }
    if (Math.abs(dx) >= W * 0.5 || Math.abs(dy) >= H * 0.5) { fullRender(); return; }
    const canvases = paintCanvases();
    for (const c of canvases) {
      const ctx = c.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'copy'; // copia desplazada y deja vacío lo que entra
      ctx.drawImage(c, dx, dy);
      ctx.globalCompositeOperation = 'source-over';
    }
    rendered.x += dx / d; rendered.y += dy / d;
    if (Math.abs(rendered.x - view.x) < 1e-7) rendered.x = view.x;
    if (Math.abs(rendered.y - view.y) < 1e-7) rendered.y = view.y;
    for (const c of canvases) c._rv = { x: rendered.x, y: rendered.y, scale: rendered.scale };
    // franjas nuevas, en píxeles enteros del lienzo (+2 de margen para el suavizado)
    const strips = [];
    if (dx > 0) strips.push([0, 0, dx + 2, H]); else if (dx < 0) strips.push([W + dx - 2, 0, W, H]);
    if (dy > 0) strips.push([0, 0, W, dy + 2]); else if (dy < 0) strips.push([0, H + dy - 2, W, H]);
    const rv = { x: rendered.x, y: rendered.y, scale: rendered.scale }, cw = W / d, ch = H / d;
    for (const [x0, y0, x1, y1] of strips) {
      const clip = (ctx) => { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.beginPath(); ctx.rect(x0, y0, x1 - x0, y1 - y0); ctx.clip(); ctx.clearRect(x0, y0, x1 - x0, y1 - y0); };
      const r = [x0 / d, y0 / d, x1 / d, y1 / d]; // en píxeles de pantalla, para descartar trazos
      const ic = imgCanvas.getContext('2d');
      clip(ic); drawImages(ic, note.images, rv, cw, ch, d); ic.restore();
      for (const l of note.layers) {
        const c = l.visible && layerCanvases.get(l.id);
        if (!c) continue;
        const ctx = c.getContext('2d');
        clip(ctx); drawStrokes(ctx, l.strokes, rv, cw, ch, d, r); ctx.restore();
      }
    }
    applyXform();
  }
  function zoomPreview() {
    renderStats.zoom++;
    rendered.zoomed = true;
    applyXform();
    // al parar se redibuja nítido; con un zoom muy distinto, también durante el gesto
    clearTimeout(settleTimer);
    const k = view.scale / rendered.scale;
    if ((k > 2 || k < 0.5) && !refreshing) startRefresh();
    settleTimer = setTimeout(startRefresh, SETTLE_MS);
  }
  /** Redibuja nítidos los lienzos visibles de a uno por fotograma (sin un tirón al parar). */
  function startRefresh() {
    clearTimeout(settleTimer);
    if (refreshing) { refreshing.again = true; return; }
    snapView(); requestView(); // la vista queda en píxeles enteros (lo que se pinta ahora y lo que se mueva después)
    refreshing = { queue: paintCanvases().reverse(), again: false }; // de arriba abajo; las imágenes al final
    requestAnimationFrame(refreshStep);
  }
  function refreshStep() {
    const r = refreshing;
    if (!r || !rendered) return;
    const c = r.queue.shift();
    if (c) paintOne(c);
    applyXform();
    if (r.queue.length) { requestAnimationFrame(refreshStep); return; }
    refreshing = null;
    const cs = paintCanvases();
    if (cs.every((x) => x._rv && x._rv.x === view.x && x._rv.y === view.y && x._rv.scale === view.scale)) {
      rendered = { ...snap(), w: rendered.w, h: rendered.h, zoomed: false }; // todo alineado: se puede volver a desplazar
      lastFull = performance.now();
    } else settleTimer = setTimeout(startRefresh, SETTLE_MS); // la vista siguió cambiando: otra pasada al parar
  }

  function renderLayer(l) {
    const c = layerCanvases.get(l.id);
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    const isLive = live && live.kind === 'draw' && live.layer === l;
    if (!isLive) { drawStrokes(ctx, l.strokes, view, innerWidth, innerHeight, dpr()); return; }

    // Trazo en curso: capa sin el trazo (caché) + trazo consolidado (lienzo propio,
    // se rellena de forma incremental) + punta. Se componen con la opacidad del
    // trazo de una sola vez para que los solapes no se oscurezcan.
    if (!liveCacheValid) {
      drawStrokes(ctx, l.strokes, view, innerWidth, innerHeight, dpr());
      matchSize(liveCache, c);
      const cc = liveCache.getContext('2d');
      cc.clearRect(0, 0, liveCache.width, liveCache.height);
      cc.drawImage(c, 0, 0);
      matchSize(liveStroke, c);
      liveStroke.getContext('2d').clearRect(0, 0, liveStroke.width, liveStroke.height);
      fillLive(liveStroke, live.b.path);
      liveCacheValid = true;
    } else {
      ctx.drawImage(liveCache, 0, 0);
    }
    matchSize(liveTmp, c);
    const tc = liveTmp.getContext('2d');
    tc.clearRect(0, 0, liveTmp.width, liveTmp.height);
    tc.drawImage(liveStroke, 0, 0);
    if (live.tail) fillLive(liveTmp, live.tail);
    ctx.globalAlpha = live.stroke.opacity;
    ctx.globalCompositeOperation = live.stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
    ctx.drawImage(liveTmp, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
  function matchSize(dst, src) {
    if (dst.width !== src.width || dst.height !== src.height) { dst.width = src.width; dst.height = src.height; }
  }
  /** Rellena un Path2D del trazo en curso (coordenadas locales) en el lienzo dado, opaco. */
  function fillLive(canvas, path) {
    const st = live.stroke, s = view.scale, d = dpr();
    const ctx = canvas.getContext('2d');
    ctx.setTransform(s * d, 0, 0, s * d, (st.ox * s + view.x) * d, (st.oy * s + view.y) * d);
    ctx.fillStyle = st.tool === 'eraser' ? '#000' : st.color;
    ctx.fill(path);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  function renderBg() {
    const d = dpr(), W = innerWidth, H = innerHeight;
    const ctx = bgCanvas.getContext('2d');
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.fillStyle = colors.board;
    ctx.fillRect(0, 0, W, H);
    if (prefs.bg === 'none') return;
    const grid = prefs.bg === 'grid';
    const s = view.scale, target = grid ? 22 : 20;
    // Rejilla en potencias de 5: el nivel "mayor" de un zoom es el "menor" del siguiente => sin saltos.
    let sp = Math.pow(5, Math.ceil(Math.log(target / s) / Math.log(5)));
    if (sp * s < target) sp *= 5;
    const fade = clamp((sp * s - target) / (target * 4), 0, 1);
    const i0 = Math.floor(-view.x / s / sp), i1 = Math.ceil((W - view.x) / s / sp);
    const j0 = Math.floor(-view.y / s / sp), j1 = Math.ceil((H - view.y) / s / sp);
    const mod5 = (i) => ((i % 5) + 5) % 5;
    if (grid) {
      ctx.lineWidth = 1;
      for (const major of [false, true]) {
        ctx.globalAlpha = major ? 1 : fade;
        ctx.strokeStyle = colors.line;
        ctx.beginPath();
        for (let i = i0; i <= i1; i++) {
          if ((mod5(i) === 0) !== major) continue;
          const x = Math.round(i * sp * s + view.x) + 0.5;
          ctx.moveTo(x, 0); ctx.lineTo(x, H);
        }
        for (let j = j0; j <= j1; j++) {
          if ((mod5(j) === 0) !== major) continue;
          const y = Math.round(j * sp * s + view.y) + 0.5;
          ctx.moveTo(0, y); ctx.lineTo(W, y);
        }
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = colors.dot;
      for (const major of [false, true]) {
        ctx.globalAlpha = major ? 1 : fade;
        ctx.beginPath();
        for (let i = i0; i <= i1; i++) {
          const x = i * sp * s + view.x, mi = mod5(i) === 0;
          for (let j = j0; j <= j1; j++) {
            if ((mi && mod5(j) === 0) !== major) continue;
            const y = j * sp * s + view.y;
            ctx.rect(x - 0.9, y - 0.9, 1.8, 1.8);
          }
        }
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function contentBounds(n, onlyVisible = true) {
    let b = null;
    for (const l of n.layers) {
      if (onlyVisible && !l.visible) continue;
      for (const st of l.strokes) {
        if (st.tool === 'eraser' || st._erased || !st.bbox) continue;
        const s = st.bbox;
        if (!b) b = s.slice();
        else { b[0] = Math.min(b[0], s[0]); b[1] = Math.min(b[1], s[1]); b[2] = Math.max(b[2], s[2]); b[3] = Math.max(b[3], s[3]); }
      }
    }
    // notas e imágenes cuentan para encuadrar/exportar, no para las miniaturas de capa
    if (onlyVisible) {
      for (const im of n.images) {
        if (!im.visible) continue;
        const s = [im.x, im.y, im.x + im.w, im.y + im.h];
        if (!b) b = s;
        else { b[0] = Math.min(b[0], s[0]); b[1] = Math.min(b[1], s[1]); b[2] = Math.max(b[2], s[2]); b[3] = Math.max(b[3], s[3]); }
      }
      for (const t of n.texts) {
        if (!t.visible || t._placing || !t.w) continue;
        const s = [t.x, t.y, t.x + t.w, t.y + t.h];
        for (const p of t.ptrs || []) { s[0] = Math.min(s[0], p.x); s[1] = Math.min(s[1], p.y); s[2] = Math.max(s[2], p.x); s[3] = Math.max(s[3], p.y); }
        if (!b) b = s;
        else { b[0] = Math.min(b[0], s[0]); b[1] = Math.min(b[1], s[1]); b[2] = Math.max(b[2], s[2]); b[3] = Math.max(b[3], s[3]); }
      }
    }
    return b;
  }
  /*
   * Dibuja las imágenes recortando a la parte visible: así funciona con cualquier zoom
   * (una imagen ampliada un millón de veces solo copia el trocito que se ve).
   */
  const imgCache = new Map(); // id -> { bmp } | { loading: Promise } | { missing: true }
  function drawImages(ctx, images, v, W, H, d) {
    const s = v.scale;
    for (const im of images) {
      if (!im.visible || im.opacity <= 0) continue;
      const c = imgCache.get(im.id);
      if (!c || !c.bmp) { if (!c) loadImage(im.id); continue; }
      const X = im.x * s + v.x, Y = im.y * s + v.y, Wd = im.w * s, Hd = im.h * s;
      const x0 = Math.max(X, 0), y0 = Math.max(Y, 0), x1 = Math.min(X + Wd, W), y1 = Math.min(Y + Hd, H);
      if (x1 <= x0 || y1 <= y0) continue;
      const bw = c.bmp.width, bh = c.bmp.height;
      const sx = ((x0 - X) / Wd) * bw, sy = ((y0 - Y) / Hd) * bh, sw = ((x1 - x0) / Wd) * bw, sh = ((y1 - y0) / Hd) * bh;
      ctx.globalAlpha = im.opacity;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(c.bmp, sx, sy, sw, sh, x0 * d, y0 * d, (x1 - x0) * d, (y1 - y0) * d);
    }
    ctx.globalAlpha = 1;
  }
  function renderImages() {
    const ctx = imgCanvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, imgCanvas.width, imgCanvas.height);
    if (note.images.length) drawImages(ctx, note.images, view, innerWidth, innerHeight, dpr());
  }
  /** Decodifica una imagen (también SVG, que createImageBitmap no siempre acepta). */
  async function decodeImage(blob) {
    try { return await createImageBitmap(blob); } catch { /* probar con <img> */ }
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return await createImageBitmap(img, { resizeWidth: img.naturalWidth || 1024, resizeHeight: img.naturalHeight || 1024 });
    } finally { URL.revokeObjectURL(url); }
  }
  function loadImage(id) {
    const c = imgCache.get(id);
    if (c) return c.loading || Promise.resolve();
    const loading = Store.getAudio(id).then(async (rec) => {
      if (!rec || !rec.blob) throw new Error('sin archivo');
      const bmp = await decodeImage(rec.blob);
      // si mientras tanto se cambió de nota, no guardarla en memoria
      if (!note || !note.images.some((im) => im.id === id)) { bmp.close(); imgCache.delete(id); return; }
      imgCache.set(id, { bmp });
      if (note && note.images.some((im) => im.id === id)) note.thumbStale = true; // rehacer la miniatura con la imagen (al salir de la nota)
      requestRender();
      if (layersOpen) renderLayersPanel();
    }).catch((e) => { console.warn('imagen', id, e); imgCache.set(id, { missing: true }); });
    imgCache.set(id, { loading });
    return loading;
  }
  const loadAllImages = (n) => Promise.all(n.images.map((im) => loadImage(im.id)));
  /** Libera los mapas de bits de las imágenes que la nota `n` no usa (las de notas cerradas). */
  function releaseImages(n) {
    const keep = new Set(n.images.map((im) => im.id));
    for (const [id, c] of imgCache) {
      if (keep.has(id) || c.loading) continue;
      if (c.bmp) c.bmp.close();
      imgCache.delete(id);
    }
  }

  function fitView(b, W, H, margin) {
    const bw = Math.max(b[2] - b[0], 1e-300), bh = Math.max(b[3] - b[1], 1e-300);
    const s = clamp(Math.min((W - 2 * margin) / bw, (H - 2 * margin) / bh), MIN_SCALE, MAX_SCALE);
    return { scale: s, x: W / 2 - ((b[0] + b[2]) / 2) * s, y: H / 2 - ((b[1] + b[3]) / 2) * s };
  }
  /** Compone la nota entera (capas visibles) en ctx con la vista dada. */
  function composeNote(n, ctx, v, W, H, bg, layerFilter) {
    if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H); }
    if (!layerFilter) drawImages(ctx, n.images, v, W, H, 1);
    const tmp = document.createElement('canvas');
    tmp.width = W; tmp.height = H;
    const tc = tmp.getContext('2d');
    for (const l of n.layers) {
      if (layerFilter ? !layerFilter(l) : !l.visible) continue;
      tc.setTransform(1, 0, 0, 1, 0, 0);
      tc.clearRect(0, 0, W, H);
      drawStrokes(tc, l.strokes, v, W, H, 1);
      ctx.globalAlpha = l.opacity;
      ctx.drawImage(tmp, 0, 0);
      ctx.globalAlpha = 1;
    }
    if (!layerFilter) drawTexts(ctx, n.texts, v);
  }
  function makeThumb(n) {
    const W = 192, H = 132;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    const b = contentBounds(n);
    if (!b) { ctx.fillStyle = colors.board; ctx.fillRect(0, 0, W, H); }
    else composeNote(n, ctx, fitView(b, W, H, 10), W, H, colors.board);
    return c.toDataURL('image/webp', 0.8);
  }

  /* ============================ vista / zoom ============================ */
  function zoomAt(sx, sy, f) {
    const ns = clamp(view.scale * f, MIN_SCALE, MAX_SCALE);
    const k = ns / view.scale;
    view.x = sx - (sx - view.x) * k;
    view.y = sy - (sy - view.y) * k;
    view.scale = ns;
    requestView();
    scheduleSave(false);
  }
  function setView(v) { view.x = v.x; view.y = v.y; view.scale = v.scale; requestView(); scheduleSave(false); }
  /** Al mover sin zoom, la vista cae en píxeles enteros de la pantalla: lo desplazado queda nítido. */
  function snapView() { const d = dpr(); view.x = Math.round(view.x * d) / d; view.y = Math.round(view.y * d) / d; }
  function fitContent() {
    const b = contentBounds(note);
    if (!b) { resetZoom(); return; }
    setView(fitView(b, innerWidth, innerHeight, 90));
  }
  function resetZoom() { zoomAt(innerWidth / 2, innerHeight / 2, 1 / view.scale); }
  function fmtZoom(s) {
    const p = s * 100;
    if (p >= 1e5 || p < 0.01) return p.toExponential(1).replace('e+', 'e') + '%';
    if (p >= 10) return Math.round(p) + '%';
    if (p >= 1) return p.toFixed(1).replace(/\.0$/, '') + '%';
    return p.toPrecision(2) + '%';
  }
  const screenToWorld = (x, y) => ({ x: (x - view.x) / view.scale, y: (y - view.y) / view.scale });

  /* ============================ entrada: lápiz / ratón / táctil ============================ */
  let live = null;           // gesto en curso
  let panKey = false;        // atajo "mover la pizarra" mantenido (Espacio por defecto)
  let swallowDown = false;   // el clic que cierra un menú no dibuja
  const touches = new Map();
  function setLive(v) { live = v; }
  function setPanKey(v) { panKey = v; }
  function swallowNextDown() { swallowDown = true; }

  // cuánto sigue el trazo al lápiz en cada punto [lápiz, pincel]: menos = más suavizado
  const SMOOTH = { low: [0.82, 0.72], mid: [0.62, 0.5], high: [0.4, 0.32] };

  function pressureOf(e) {
    if (e.pointerType === 'pen') return e.pressure > 0 ? e.pressure : 0.02;
    return 1; // ratón: trazo completo
  }

  board.addEventListener('pointerdown', (e) => {
    if (swallowDown) { swallowDown = false; return; }
    if (e.pointerType === 'touch') { touchDown(e); return; }
    if (live) return;
    board.setPointerCapture(e.pointerId);
    // botón lateral del lápiz (llega como botón derecho)
    if (e.pointerType === 'pen' && e.button === 2 && prefs.penSide === 'eraser' && !panKey) { startStroke(e, 'eraser'); return; }
    if (e.pointerType === 'pen' && e.button === 2 && prefs.penSide === 'zoom') { wheelFromPen(e); return; }
    if (e.button === 1 || e.button === 2 || panKey) {
      live = { kind: 'pan', id: e.pointerId, x: e.clientX, y: e.clientY };
      board.classList.add('panning');
      cursorEl.hidden = true;
      return;
    }
    if (e.button !== 0 && e.button !== 5) return;
    const eraserEnd = e.button === 5 || (e.buttons & 32);
    if (lassoMode && !eraserEnd) { lassoDown(e); return; }
    startStroke(e, eraserEnd ? 'eraser' : prefs.tool);
  });

  board.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') { touchMove(e); return; }
    const sideEraser = (e.buttons & 32) || (e.pointerType === 'pen' && (e.buttons & 2) && prefs.penSide === 'eraser');
    if (!live || live.kind !== 'pan') moveCursor(e.clientX, e.clientY, sideEraser ? 'eraser' : null);
    if (!live || e.pointerId !== live.id) return;
    if (live.kind === 'pan') {
      view.x += e.clientX - live.x; view.y += e.clientY - live.y;
      live.x = e.clientX; live.y = e.clientY;
      snapView(); requestView(); scheduleSave(false);
      return;
    }
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    const list = evs.length ? evs : [e];
    if (live.kind === 'draw') {
      if (live.snapped) { adjustShape(e); return; }
      for (const ev of list) addPoint(ev);
      advanceLive();
      shapeWatch(e);
    } else if (live.kind === 'erase') {
      for (const ev of list) eraseTo(ev);
    } else if (live.kind === 'lasso') {
      for (const ev of list) lassoMove(ev);
    }
  });

  const endPointer = (e) => {
    if (e.pointerType === 'touch') { touchUp(e); return; }
    if (!live || e.pointerId !== live.id) return;
    if (live.kind === 'pan') { board.classList.remove('panning'); live = null; moveCursor(e.clientX, e.clientY); return; }
    if (live.kind === 'draw') finishStroke(e);
    else if (live.kind === 'erase') finishErase();
    else if (live.kind === 'lasso') lassoUp();
  };
  board.addEventListener('pointerup', endPointer);
  board.addEventListener('pointercancel', endPointer);
  board.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch' && !live) cursorEl.hidden = true; });
  board.addEventListener('contextmenu', (e) => e.preventDefault());
  const onWheel = (e) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    const dy = e.deltaY * unit;
    if (e.shiftKey && !e.ctrlKey) { view.x -= dy; view.y -= e.deltaX * unit; snapView(); requestView(); scheduleSave(false); return; }
    zoomAt(e.clientX, e.clientY, Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)));
  };
  board.addEventListener('wheel', onWheel, { passive: false });
  $('#texts').addEventListener('wheel', onWheel, { passive: false }); // zoom también sobre las notas

  /* ---- táctil: 1 dedo mueve, 2 dedos zoom ---- */
  function touchCentroid() {
    let cx = 0, cy = 0;
    for (const p of touches.values()) { cx += p.x; cy += p.y; }
    cx /= touches.size; cy /= touches.size;
    let d = 0;
    if (touches.size >= 2) { const [a, b] = touches.values(); d = Math.hypot(a.x - b.x, a.y - b.y); }
    return { cx, cy, d };
  }
  function touchDown(e) {
    if (live && live.kind !== 'pan') return; // palma mientras se dibuja con lápiz
    board.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }
  function touchMove(e) {
    const p = touches.get(e.pointerId);
    if (!p) return;
    const a = touchCentroid();
    p.x = e.clientX; p.y = e.clientY;
    const b = touchCentroid();
    view.x += b.cx - a.cx; view.y += b.cy - a.cy;
    if (touches.size >= 2 && a.d > 0) zoomAt(b.cx, b.cy, b.d / a.d);
    else { snapView(); requestView(); scheduleSave(false); }
  }
  function touchUp(e) { touches.delete(e.pointerId); }

  /* ---- dibujo ---- */
  function startStroke(e, toolName) {
    // los lienzos deben estar pintados exactamente con la vista actual antes de dibujar
    if (!renderedIsView()) renderNow();
    const layer = activeLayer();
    if (!layer.visible) { layer.visible = true; syncLayerCanvases(); renderLayersPanel(); requestRender(); }
    const t = prefs.tools[toolName];
    const w = screenToWorld(e.clientX, e.clientY);
    if (toolName === 'eraser' && t.mode === 'stroke') {
      live = { kind: 'erase', id: e.pointerId, layer, erased: [], last: w, re: t.size / 2 / view.scale };
      eraseTo(e);
      return;
    }
    const stroke = {
      id: uid(), tool: toolName,
      color: toolName === 'eraser' ? '#000000' : t.color,
      opacity: t.opacity, size: t.size / view.scale, pts: [],
    };
    shapeStop();
    live = { kind: 'draw', id: e.pointerId, layer, stroke, sm: null, b: newBuilder(), tail: null };
    invalidateLive();
    addPoint(e);
    advanceLive();
  }
  function addPoint(e) {
    const w = screenToWorld(e.clientX, e.clientY);
    const p = pressureOf(e);
    const st = live.stroke;
    let sm = live.sm;
    if (!sm) {
      sm = live.sm = { x: w.x, y: w.y, p };
      st.ox = w.x; st.oy = w.y;
    } else {
      const k = (SMOOTH[prefs.smooth] || SMOOTH.mid)[st.tool === 'brush' ? 1 : 0]; // estabilizador
      sm.x += (w.x - sm.x) * k; sm.y += (w.y - sm.y) * k; sm.p += (p - sm.p) * 0.35;
    }
    st.pts.push(sm.x, sm.y, sm.p);
    builderPush(st, live.b, sm.x, sm.y, sm.p, false);
    live.lastRaw = w;
  }
  /** Consolida lo que ya no cambia del trazo en curso y pide redibujar solo esa capa. */
  function advanceLive() {
    const { fresh, tail } = builderAdvance(live.b);
    live.tail = tail;
    // lo recién consolidado se pinta una sola vez; si la caché no es válida, se repintará entero
    if (fresh && liveCacheValid) fillLive(liveStroke, fresh);
    requestLayer(live.layer);
  }
  /* ---- formas: mantener el lápiz quieto al final del trazo ---- */
  /*
   * Si el lápiz se queda quieto SHAPE_HOLD_MS sin levantarlo, el trazo se convierte en una línea
   * recta, un rectángulo, un círculo o una elipse (si se parece lo bastante). Sin levantar el
   * lápiz, la forma se ajusta: la línea sigue a la punta y las cerradas cambian de tamaño.
   */
  const SHAPE_HOLD_MS = 550;
  const SHAPE_NAMES = { line: 'Línea recta', rect: 'Rectángulo', circle: 'Círculo', ellipse: 'Elipse' };
  let shapeTimer = 0, shapeAnchor = null;
  function shapeWatch(e) {
    if (!prefs.shapes || !live || live.kind !== 'draw' || live.snapped || live.stroke.tool === 'eraser') return;
    if (shapeAnchor && Math.hypot(e.clientX - shapeAnchor.x, e.clientY - shapeAnchor.y) < 4) return; // temblor de la mano
    shapeAnchor = { x: e.clientX, y: e.clientY };
    clearTimeout(shapeTimer);
    shapeTimer = setTimeout(snapShape, SHAPE_HOLD_MS);
  }
  function shapeStop() { clearTimeout(shapeTimer); shapeTimer = 0; shapeAnchor = null; }

  /** Reconoce la forma de los puntos [x, y, p, …] (mundo). Devuelve null si no se parece a ninguna. */
  function recognizeShape(pts) {
    const n = pts.length / 3;
    if (n < 4) return null;
    let L = 0, pr = 0;
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++) {
      const x = pts[i * 3], y = pts[i * 3 + 1];
      if (i) L += Math.hypot(x - pts[i * 3 - 3], y - pts[i * 3 - 2]);
      pr += pts[i * 3 + 2];
      b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y);
    }
    pr /= n;
    if (L * view.scale < 30) return null; // demasiado pequeño
    const sx = pts[0], sy = pts[1], ex = pts[(n - 1) * 3], ey = pts[(n - 1) * 3 + 1];
    const chord = Math.hypot(ex - sx, ey - sy);
    // línea: casi tan larga como el recorrido y sin desviarse
    if (chord > L * 0.9) {
      let dev = 0;
      for (let i = 0; i < n; i++) dev = Math.max(dev, distPointSeg(pts[i * 3], pts[i * 3 + 1], sx, sy, ex, ey));
      if (dev < chord * 0.08) return { kind: 'line', p: pr, sx, sy, ex, ey };
    }
    // cerradas: termina cerca de donde empezó
    const w = b[2] - b[0], h = b[3] - b[1], diag = Math.hypot(w, h);
    if (chord > diag * 0.3 || L < diag * 1.8 || Math.min(w, h) < diag * 0.12) return null;
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, rx = w / 2, ry = h / 2, rm = Math.min(rx, ry);
    let eErr = 0, rErr = 0;
    for (let i = 0; i < n; i++) {
      const x = pts[i * 3], y = pts[i * 3 + 1];
      eErr += Math.abs(Math.hypot((x - cx) / rx, (y - cy) / ry) - 1);
      rErr += Math.min(x - b[0], b[2] - x, y - b[1], b[3] - y) / rm;
    }
    eErr /= n; rErr /= n;
    if (Math.min(eErr, rErr) > 0.13) return null;
    if (rErr < eErr) return { kind: 'rect', p: pr, cx, cy, rx, ry };
    if (Math.abs(rx / ry - 1) < 0.2) { const r = (rx + ry) / 2; return { kind: 'circle', p: pr, cx, cy, rx: r, ry: r }; }
    return { kind: 'ellipse', p: pr, cx, cy, rx, ry };
  }
  function shapePoints(s) {
    const out = [], P = (x, y) => out.push(x, y, s.p);
    if (s.kind === 'line') {
      for (let i = 0; i <= 16; i++) P(s.sx + ((s.ex - s.sx) * i) / 16, s.sy + ((s.ey - s.sy) * i) / 16);
    } else if (s.kind === 'rect') {
      const c = [[s.cx - s.rx, s.cy - s.ry], [s.cx + s.rx, s.cy - s.ry], [s.cx + s.rx, s.cy + s.ry], [s.cx - s.rx, s.cy + s.ry]];
      for (let e = 0; e < 4; e++) {
        const [ax, ay] = c[e], [bx, by] = c[(e + 1) % 4];
        // puntos más juntos cerca de las esquinas: así quedan casi en ángulo recto
        for (const t of [0, 0.01, 0.03, 0.25, 0.5, 0.75, 0.97, 0.99]) P(ax + (bx - ax) * t, ay + (by - ay) * t);
      }
      P(c[0][0], c[0][1]); P(c[0][0] + (c[1][0] - c[0][0]) * 0.01, c[0][1]);
    } else {
      for (let i = 0; i <= 72; i++) { const a = (i / 72) * TAU - Math.PI / 2; P(s.cx + Math.cos(a) * s.rx, s.cy + Math.sin(a) * s.ry); }
      P(s.cx + Math.cos(TAU / 72 - Math.PI / 2) * s.rx, s.cy + Math.sin(TAU / 72 - Math.PI / 2) * s.ry); // solapar el cierre
    }
    return out;
  }
  /** Sustituye los puntos del trazo en curso y reconstruye su dibujo. */
  function setLivePoints(pts) {
    const st = live.stroke, n = pts.length / 3;
    st.pts = pts; st.ox = pts[0]; st.oy = pts[1];
    const b = newBuilder();
    for (let i = 0; i < n; i++) builderPush(st, b, pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2], true);
    live.b = b; live.tail = null;
    invalidateLive();
    advanceLive();
  }
  function snapShape() {
    shapeTimer = 0;
    if (!live || live.kind !== 'draw' || live.snapped) return;
    const s = recognizeShape(live.stroke.pts);
    if (!s) return;
    live.snapped = s;
    live.snapFrom = { ...lastPointer }; // para ajustar el tamaño sin levantar el lápiz
    live.snapBase = { rx: s.rx, ry: s.ry };
    setLivePoints(shapePoints(s));
    toast(SHAPE_NAMES[s.kind] + ' · mueve el lápiz para ajustarla');
  }
  function adjustShape(e) {
    const s = live.snapped, w = screenToWorld(e.clientX, e.clientY);
    if (s.kind === 'line') { s.ex = w.x; s.ey = w.y; }
    else {
      const f = screenToWorld(live.snapFrom.x, live.snapFrom.y);
      const d0 = Math.hypot(f.x - s.cx, f.y - s.cy) || 1e-9;
      const k = clamp(Math.hypot(w.x - s.cx, w.y - s.cy) / d0, 0.05, 20);
      s.rx = live.snapBase.rx * k; s.ry = live.snapBase.ry * k;
    }
    setLivePoints(shapePoints(s));
  }

  function finishStroke() {
    shapeStop();
    const { stroke, layer } = live;
    const pts = stroke.pts;
    // terminar exactamente donde se levantó el lápiz (salvo si se convirtió en forma)
    if (live.lastRaw && pts.length >= 3 && !live.snapped) {
      const lx = pts[pts.length - 3], ly = pts[pts.length - 2];
      if (lx !== live.lastRaw.x || ly !== live.lastRaw.y) pts.push(live.lastRaw.x, live.lastRaw.y, pts[pts.length - 1]);
    }
    live = null;
    invalidateLive();
    if (!pts.length) return;
    buildStroke(stroke, true);
    const index = layer.strokes.length;
    layer.strokes.push(stroke);
    pushHistory({ type: 'add', layer, stroke, index });
    requestLayer(layer);
    scheduleSave(true);
  }

  /* ---- borrador de trazos ---- */
  function eraseTo(e) {
    const w = screenToWorld(e.clientX, e.clientY);
    const a = live.last;
    let hit = false;
    for (const st of live.layer.strokes) {
      if (st._erased || st.tool === 'eraser') continue;
      if (strokeHit(st, a.x, a.y, w.x, w.y, live.re)) { st._erased = true; live.erased.push(st); hit = true; }
    }
    live.last = w;
    if (hit) requestLayer(live.layer);
  }
  function finishErase() {
    const { layer, erased } = live;
    live = null;
    if (!erased.length) return;
    const items = erased.map((st) => ({ stroke: st, index: layer.strokes.indexOf(st) })).sort((a, b) => a.index - b.index);
    layer.strokes = layer.strokes.filter((st) => !st._erased);
    for (const it of items) delete it.stroke._erased;
    pushHistory({ type: 'erase', layer, items });
    requestLayer(layer);
    scheduleSave(true);
  }

  /* ---- cursor ---- */
  function moveCursor(x, y, forceTool) {
    if (lassoMode && !forceTool) { cursorEl.hidden = true; return; }
    const t = forceTool || prefs.tool;
    const size = Math.max(prefs.tools[t].size, 5);
    cursorEl.style.width = cursorEl.style.height = size + 'px';
    cursorEl.style.transform = `translate(${x - size / 2}px, ${y - size / 2}px)`;
    cursorEl.classList.toggle('eraser', t === 'eraser');
    cursorEl.hidden = panKey;
  }

  /* ============================ deshacer / rehacer ============================ */
  function pushHistory(a) {
    history.undo.push(a);
    if (history.undo.length > 300) history.undo.shift();
    history.redo.length = 0;
    updateUndoButtons();
  }
  function removeFrom(arr, item) { const i = arr.indexOf(item); if (i >= 0) arr.splice(i, 1); }
  function detachLayer(layer) {
    const i = note.layers.indexOf(layer);
    if (i < 0) return;
    note.layers.splice(i, 1);
    if (note.activeLayerId === layer.id) note.activeLayerId = note.layers[Math.max(0, i - 1)].id;
  }
  function applyAction(a, forward) {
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
      case 'imgState':
        Object.assign(a.im, forward ? a.after : a.before);
        if (selectedImage === a.im) syncImgBar();
        break;
    }
  }
  function undo() {
    if (live || placing || aiming || resizeDrag || tipDrag || imgDrag || selDrag) return;
    const a = history.undo.pop();
    if (!a) return;
    applyAction(a, false);
    history.redo.push(a);
    afterHistory();
  }
  function redo() {
    if (live || placing || aiming || resizeDrag || tipDrag || imgDrag || selDrag) return;
    const a = history.redo.pop();
    if (!a) return;
    applyAction(a, true);
    history.undo.push(a);
    afterHistory();
  }
  function afterHistory() {
    clearSelection();
    syncLayerCanvases();
    renderTexts();
    renderLayersPanel();
    requestRender();
    scheduleSave(true);
    updateUndoButtons();
  }

  /* ============================ selección con lazo ============================ */
  /*
   * Con el lazo se rodean trazos de las capas visibles. La selección se mueve arrastrando el marco
   * y se escala (proporcional) desde las esquinas. Mientras se arrastra, los trazos se pintan con una
   * transformación (st._xf) sin reconstruirlos; al soltar se sustituyen por copias transformadas
   * con ids nuevos (un trazo no cambia nunca después de creado: el guardado por bloques lo exige).
   */
  const lassoSelEl = $('#lassoSel');
  let lassoMode = false;
  let sel = null;       // { items: [{ layer, stroke }], bbox: [x0, y0, x1, y1] en mundo }
  let selDrag = null;   // { id, xf, c?, ax, ay, px, py, d0 }
  let strokeClip = null; // { tag, strokes: [serializados], bbox }

  function setLasso(on) {
    lassoMode = on;
    if (!on) clearSelection();
    board.classList.toggle('lasso', on);
    if (on) { closeFlyout(); cursorEl.hidden = true; }
    updateToolbar();
  }
  const selValid = () => sel && sel.items.every((it) => note.layers.includes(it.layer) && it.layer.strokes.includes(it.stroke));
  function selBBox(items) {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const { stroke: st } of items) {
      const r = st.size / 2; // el bbox del trazo ya incluye el grosor; margen por si acaso
      b[0] = Math.min(b[0], st.bbox[0] - r * 0.1); b[1] = Math.min(b[1], st.bbox[1] - r * 0.1);
      b[2] = Math.max(b[2], st.bbox[2] + r * 0.1); b[3] = Math.max(b[3], st.bbox[3] + r * 0.1);
    }
    return b;
  }
  function setSelection(items) {
    if (!items.length) { clearSelection(); return; }
    if (selectedImage) selectImage(null);
    sel = { items, bbox: selBBox(items) };
    lassoSelEl.innerHTML = `
      <div class="is-box">${CORNERS.map((c) => `<i class="tn-rz" data-c="${c}" title="Arrastra para cambiar el tamaño"></i>`).join('')}</div>
      <div class="is-bar panel">
        <span class="is-lbl">${items.length === 1 ? '1 trazo' : items.length + ' trazos'}</span>
        <button class="ibtn" data-a="dup" title="Duplicar (Ctrl+D)">${icon('copy')}</button>
        <button class="ibtn" data-a="del" title="Borrar (Supr)">${icon('trash')}</button>
        <button class="btn primary" data-a="done">Listo</button>
      </div>`;
    lassoSelEl.querySelector('[data-a="dup"]').addEventListener('click', duplicateSelection);
    lassoSelEl.querySelector('[data-a="del"]').addEventListener('click', deleteSelection);
    lassoSelEl.querySelector('[data-a="done"]').addEventListener('click', clearSelection);
    lassoSelEl.hidden = false;
    positionSel();
  }
  function clearSelection() {
    if (!sel && lassoSelEl.hidden) return;
    if (sel) for (const it of sel.items) delete it.stroke._xf;
    sel = null; selDrag = null;
    lassoSelEl.hidden = true; lassoSelEl.innerHTML = '';
  }
  /** Caja de la selección en pantalla, con la transformación del arrastre en curso. */
  function positionSel() {
    if (!sel || lassoSelEl.hidden) return;
    if (!selDrag && !selValid()) { clearSelection(); return; }
    const box = lassoSelEl.querySelector('.is-box');
    if (!box) return;
    let [x0, y0, x1, y1] = sel.bbox;
    if (selDrag) {
      const X = selDrag.xf, f = (v, c, d) => c + (v - c) * X.k + d;
      x0 = f(x0, X.cx, X.dx); x1 = f(x1, X.cx, X.dx); y0 = f(y0, X.cy, X.dy); y1 = f(y1, X.cy, X.dy);
    }
    const s = view.scale, L = 4000;
    const sx0 = clamp(x0 * s + view.x, -L, innerWidth + L), sy0 = clamp(y0 * s + view.y, -L, innerHeight + L);
    const sx1 = clamp(x1 * s + view.x, -L, innerWidth + L), sy1 = clamp(y1 * s + view.y, -L, innerHeight + L);
    Object.assign(box.style, { left: sx0 - 6 + 'px', top: sy0 - 6 + 'px', width: Math.max(0, sx1 - sx0) + 12 + 'px', height: Math.max(0, sy1 - sy0) + 12 + 'px' });
    const bar = lassoSelEl.querySelector('.is-bar');
    bar.hidden = !!selDrag;
    const bw = bar.offsetWidth, bh = bar.offsetHeight;
    bar.style.left = clamp(sx0, 70, innerWidth - bw - 70) + 'px';
    bar.style.top = (sy0 - bh - 18 > 60 ? sy0 - bh - 18 : clamp(sy1 + 18, 60, innerHeight - bh - 70)) + 'px';
  }

  /* ---- dibujar el lazo ---- */
  function pointInPoly(x, y, P) {
    let inside = false;
    for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) {
      const xi = P[i], yi = P[i + 1], xj = P[j], yj = P[j + 1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function lassoDown(e) {
    clearSelection();
    setLive({ kind: 'lasso', id: e.pointerId, pts: [e.clientX, e.clientY] });
    lassoSelEl.innerHTML = '<svg class="ls-path"><path/></svg>';
    lassoSelEl.hidden = false;
  }
  function lassoMove(e) {
    const P = live.pts;
    if (Math.hypot(e.clientX - P[P.length - 2], e.clientY - P[P.length - 1]) < 3) return;
    P.push(e.clientX, e.clientY);
    let d = `M${P[0]} ${P[1]}`;
    for (let i = 2; i < P.length; i += 2) d += `L${P[i]} ${P[i + 1]}`;
    lassoSelEl.querySelector('.ls-path path').setAttribute('d', d + 'Z');
  }
  function lassoUp() {
    const P = live.pts;
    setLive(null);
    lassoSelEl.hidden = true; lassoSelEl.innerHTML = '';
    if (P.length < 8) return; // un toque, no un lazo
    // polígono en mundo y su caja
    const W = [], pb = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length; i += 2) {
      const w = screenToWorld(P[i], P[i + 1]);
      W.push(w.x, w.y);
      pb[0] = Math.min(pb[0], w.x); pb[1] = Math.min(pb[1], w.y); pb[2] = Math.max(pb[2], w.x); pb[3] = Math.max(pb[3], w.y);
    }
    const items = [];
    for (const layer of note.layers) {
      if (!layer.visible) continue;
      for (const st of layer.strokes) {
        const b = st.bbox;
        if (b[2] < pb[0] || b[0] > pb[2] || b[3] < pb[1] || b[1] > pb[3]) continue;
        // dentro si lo está al menos la mitad de sus puntos (hasta 24 muestras)
        const n = st.pts.length / 3, step = Math.max(1, Math.floor(n / 24));
        let inside = 0, total = 0;
        for (let i = 0; i < n; i += step, total++) if (pointInPoly(st.pts[i * 3], st.pts[i * 3 + 1], W)) inside++;
        if (inside * 2 >= total) items.push({ layer, stroke: st });
      }
    }
    setSelection(items);
  }

  /* ---- mover y escalar ---- */
  lassoSelEl.addEventListener('pointerdown', (e) => {
    if (!sel || !e.target.closest('.is-box')) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault(); e.stopPropagation();
    e.target.setPointerCapture(e.pointerId);
    const h = e.target.closest('.tn-rz');
    const p = screenToWorld(e.clientX, e.clientY);
    const [x0, y0, x1, y1] = sel.bbox;
    selDrag = { id: e.pointerId, px: p.x, py: p.y, xf: { cx: 0, cy: 0, k: 1, dx: 0, dy: 0 } };
    if (h) {
      // escalar desde la esquina contraria
      const c = h.dataset.c;
      selDrag.ax = c[1] === 'l' ? x1 : x0; selDrag.ay = c[0] === 't' ? y1 : y0;
      selDrag.d0 = Math.hypot(p.x - selDrag.ax, p.y - selDrag.ay) || 1e-9;
      selDrag.xf.cx = selDrag.ax; selDrag.xf.cy = selDrag.ay;
      lassoSelEl.classList.add('resizing');
    }
    for (const it of sel.items) it.stroke._xf = selDrag.xf;
  });
  lassoSelEl.addEventListener('pointermove', (e) => {
    if (!selDrag || e.pointerId !== selDrag.id) return;
    const p = screenToWorld(e.clientX, e.clientY), X = selDrag.xf;
    if (selDrag.d0) X.k = clamp(Math.hypot(p.x - selDrag.ax, p.y - selDrag.ay) / selDrag.d0, 0.02, 50);
    else { X.dx = p.x - selDrag.px; X.dy = p.y - selDrag.py; }
    for (const l of new Set(sel.items.map((it) => it.layer))) requestLayer(l);
    positionSel();
  });
  const endSelDrag = (e) => {
    if (!selDrag || e.pointerId !== selDrag.id) return;
    const X = selDrag.xf;
    selDrag = null;
    lassoSelEl.classList.remove('resizing');
    for (const it of sel.items) delete it.stroke._xf;
    const s = view.scale;
    if (Math.abs(X.k - 1) < 1e-3 && Math.hypot(X.dx, X.dy) * s < 1) { positionSel(); return; }
    transformSelection(X);
  };
  lassoSelEl.addEventListener('pointerup', endSelDrag);
  lassoSelEl.addEventListener('pointercancel', endSelDrag);

  function transformedStroke(st, X) {
    const pts = st.pts.slice();
    for (let i = 0; i < pts.length; i += 3) { pts[i] = X.cx + (pts[i] - X.cx) * X.k + X.dx; pts[i + 1] = X.cy + (pts[i + 1] - X.cy) * X.k + X.dy; }
    const n = { id: uid(), tool: st.tool, color: st.color, opacity: st.opacity, size: st.size * X.k, pts };
    buildStroke(n, true);
    return n;
  }
  function transformSelection(X) {
    const items = sel.items.map((it) => ({ layer: it.layer, old: it.stroke, neu: transformedStroke(it.stroke, X) }));
    const a = { type: 'replace', items };
    applyAction(a, true);
    pushHistory(a);
    sel.items = items.map((it) => ({ layer: it.layer, stroke: it.neu }));
    sel.bbox = selBBox(sel.items);
    for (const l of new Set(items.map((it) => it.layer))) requestLayer(l);
    positionSel();
    scheduleSave(true);
  }
  /** Añade trazos nuevos (copias) a sus capas, con una sola entrada en el historial. */
  function addStrokes(pairs) {
    const actions = pairs.map(({ layer, stroke }) => ({ type: 'add', layer, stroke, index: 0 }));
    for (const a of actions) { a.index = a.layer.strokes.length; a.layer.strokes.push(a.stroke); }
    pushHistory({ type: 'multi', actions });
    for (const l of new Set(pairs.map((p) => p.layer))) requestLayer(l);
    renderLayersPanel();
    scheduleSave(true);
    setSelection(pairs);
  }
  function duplicateSelection() {
    if (!selValid()) return clearSelection();
    const off = 24 / view.scale, X = { cx: 0, cy: 0, k: 1, dx: off, dy: off };
    addStrokes(sel.items.map((it) => ({ layer: it.layer, stroke: transformedStroke(it.stroke, X) })));
  }
  function deleteSelection() {
    if (!selValid()) return clearSelection();
    const byLayer = new Map();
    for (const it of sel.items) {
      if (!byLayer.has(it.layer)) byLayer.set(it.layer, []);
      byLayer.get(it.layer).push({ stroke: it.stroke, index: it.layer.strokes.indexOf(it.stroke) });
    }
    const actions = [...byLayer].map(([layer, items]) => ({ type: 'erase', layer, items: items.sort((a, b) => a.index - b.index) }));
    const a = { type: 'multi', actions };
    applyAction(a, true);
    pushHistory(a);
    for (const l of byLayer.keys()) requestLayer(l);
    clearSelection();
    renderLayersPanel();
    scheduleSave(true);
  }

  /* ---- copiar, cortar y pegar (también entre notas) ---- */
  function copySelection() {
    if (!selValid()) return false;
    strokeClip = { tag: 'peniwiser:trazos:' + uid(), strokes: sel.items.map((it) => serStroke(it.stroke)), bbox: sel.bbox.slice() };
    return true;
  }
  function pasteStrokes() {
    if (!strokeClip) return;
    const [x0, y0, x1, y1] = strokeClip.bbox;
    const c = screenToWorld(lastPointer.x, lastPointer.y);
    const X = { cx: 0, cy: 0, k: 1, dx: c.x - (x0 + x1) / 2, dy: c.y - (y0 + y1) / 2 };
    const layer = activeLayer();
    if (!layer.visible) { layer.visible = true; syncLayerCanvases(); }
    if (!lassoMode) setLasso(true);
    addStrokes(strokeClip.strokes.map((st) => ({ layer, stroke: transformedStroke(st, X) })));
  }
  addEventListener('copy', (e) => {
    if (typing(e) || !sel || !copySelection()) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', strokeClip.tag);
    toast('Trazos copiados · Ctrl+V para pegar');
  });
  addEventListener('cut', (e) => {
    if (typing(e) || !sel || !copySelection()) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', strokeClip.tag);
    deleteSelection();
  });

  /* ============================ barra de herramientas ============================ */
  let holdTimer = 0, press = null;
  function buildToolbar() {
    toolbar.innerHTML = Object.entries(TOOL_INFO).map(([t, info]) =>
      `<button class="tbtn" data-tool="${t}" title="${info.label}${keyHint('tool.' + t)} — mantén pulsado para opciones">${icon(t)}<span class="hold"></span>${t !== 'eraser' ? '<span class="dot"></span>' : ''}</button>`,
    ).join('') +
      `<button class="tbtn" data-act="lasso" title="Selección con lazo${keyHint('tool.lasso')}: rodea trazos para moverlos, escalarlos, copiarlos o borrarlos">${icon('lasso')}</button>` +
      '<div class="tsep"></div>' +
      `<button class="tbtn" data-act="image" title="Agregar imagen (lienzo o referencia)${keyHint('image.add')}">${icon('image')}</button>` +
      `<button class="tbtn" data-act="record" title="">${icon('mic')}</button>` +
      `<button class="tbtn" data-act="dictate" title="">${icon('transcribe')}</button>` +
      '<div class="tsep"></div>' +
      `<button class="tbtn" data-act="undo" title="Deshacer${keyHint('edit.undo')}">${icon('undo')}</button>` +
      `<button class="tbtn" data-act="redo" title="Rehacer${keyHint('edit.redo')}">${icon('redo')}</button>`;

    for (const btn of toolbar.querySelectorAll('[data-tool]')) {
      const t = btn.dataset.tool;
      btn.addEventListener('pointerdown', (e) => {
        if (e.button === 2) return;
        press = { t, wasActive: prefs.tool === t, flyoutWasOpen: flyoutTool === t, otherFlyout: flyoutTool && flyoutTool !== t };
        selectTool(t);
        clearTimeout(holdTimer);
        holdTimer = setTimeout(() => { holdTimer = 0; openFlyout(t); }, HOLD_MS);
      });
      btn.addEventListener('pointerup', () => {
        if (!holdTimer || !press) return;
        clearTimeout(holdTimer); holdTimer = 0;
        if (press.flyoutWasOpen) closeFlyout();
        else if (press.wasActive || press.otherFlyout) openFlyout(t);
        press = null;
      });
      btn.addEventListener('pointerleave', () => { if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; } });
      btn.addEventListener('contextmenu', (e) => { e.preventDefault(); selectTool(t); openFlyout(t); });
    }
    toolbar.querySelector('[data-act="lasso"]').addEventListener('click', () => setLasso(!lassoMode));
    toolbar.querySelector('[data-act="image"]').addEventListener('click', pickImage);
    bindHoldButton(toolbar.querySelector('[data-act="record"]'), 'record');
    bindHoldButton(toolbar.querySelector('[data-act="dictate"]'), 'dictate');
    toolbar.querySelector('[data-act="undo"]').addEventListener('click', undo);
    toolbar.querySelector('[data-act="redo"]').addEventListener('click', redo);
    updateToolbar();
    updateVoiceButton();
  }
  function updateToolbar() {
    for (const btn of toolbar.querySelectorAll('[data-tool]')) {
      const t = btn.dataset.tool;
      btn.classList.toggle('active', t === prefs.tool && !lassoMode);
      const dot = btn.querySelector('.dot');
      if (dot) { dot.style.background = prefs.tools[t].color; dot.style.opacity = Math.max(0.25, prefs.tools[t].opacity); }
    }
    const lb = toolbar.querySelector('[data-act="lasso"]');
    if (lb) lb.classList.toggle('active', lassoMode);
  }
  function updateUndoButtons() {
    toolbar.querySelector('[data-act="undo"]').disabled = !history.undo.length;
    toolbar.querySelector('[data-act="redo"]').disabled = !history.redo.length;
  }
  let prevTool = null;
  function selectTool(t) {
    if (lassoMode) setLasso(false);
    if (t !== prefs.tool) prevTool = prefs.tool;
    prefs.tool = t;
    savePrefs();
    updateToolbar();
  }

  /* ---- submenú (color, opacidad, diámetro) ---- */
  let flyoutTool = null;
  const sizeToRange = (s) => Math.round((Math.log(s / SIZE_MIN) / Math.log(SIZE_MAX / SIZE_MIN)) * 1000);
  const rangeToSize = (v) => {
    const s = SIZE_MIN * Math.pow(SIZE_MAX / SIZE_MIN, v / 1000);
    return s < 10 ? Math.round(s * 2) / 2 : Math.round(s);
  };
  function setRangeFill(r) { r.style.setProperty('--p', ((r.value - r.min) / (r.max - r.min)) * 100 + '%'); }

  function openFlyout(t) {
    flyoutTool = t;
    const s = prefs.tools[t];
    const isEraser = t === 'eraser';
    flyout.innerHTML = `
      <div class="fly-head"><span>${TOOL_INFO[t].label}</span></div>
      <canvas class="fly-preview"></canvas>
      ${isEraser ? `
        <div class="fly-label">Modo</div>
        <div class="seg" data-k="mode">
          <button data-v="stroke">Trazos completos</button><button data-v="area">Área</button>
        </div>
        <div class="hint"></div>` : `
        <div class="fly-label">Color</div>
        <div class="swatches">
          ${PALETTE.map((c) => `<button class="sw" data-c="${c}" style="--c:${c}" title="${c}"></button>`).join('')}
          <label class="sw custom" title="Color personalizado"><input type="color" value="${s.color}"></label>
        </div>`}
      <div class="fly-row"><span class="fly-label">Diámetro</span><span class="val" data-out="size"></span></div>
      <input type="range" class="range" data-k="size" min="0" max="1000">
      <div class="op-wrap">
        <div class="fly-row"><span class="fly-label">${isEraser ? 'Fuerza' : 'Opacidad'}</span><span class="val" data-out="opacity"></span></div>
        <input type="range" class="range" data-k="opacity" min="5" max="100">
      </div>`;
    const sizeR = flyout.querySelector('[data-k="size"]');
    const opR = flyout.querySelector('[data-k="opacity"]');
    sizeR.value = sizeToRange(s.size);
    opR.value = Math.round(s.opacity * 100);
    sizeR.addEventListener('input', () => { s.size = rangeToSize(+sizeR.value); changed(); });
    opR.addEventListener('input', () => { s.opacity = +opR.value / 100; changed(); });
    for (const b of flyout.querySelectorAll('.sw[data-c]')) b.addEventListener('click', () => { s.color = b.dataset.c; changed(); });
    const custom = flyout.querySelector('.sw.custom input');
    if (custom) custom.addEventListener('input', () => { s.color = custom.value; changed(); });
    for (const b of flyout.querySelectorAll('.seg[data-k="mode"] button')) b.addEventListener('click', () => { s.mode = b.dataset.v; changed(); });

    function changed() { savePrefs(); updateToolbar(); refreshFlyout(); }
    flyout.hidden = false;
    refreshFlyout();
    positionFlyout(t);
  }
  function refreshFlyout() {
    const t = flyoutTool;
    if (!t) return;
    const s = prefs.tools[t];
    flyout.querySelector('[data-out="size"]').textContent = s.size + ' px';
    flyout.querySelector('[data-out="opacity"]').textContent = Math.round(s.opacity * 100) + '%';
    for (const r of flyout.querySelectorAll('.range')) setRangeFill(r);
    for (const b of flyout.querySelectorAll('.sw[data-c]')) b.classList.toggle('on', b.dataset.c.toLowerCase() === String(s.color).toLowerCase());
    const custom = flyout.querySelector('.sw.custom');
    if (custom) {
      const inPalette = PALETTE.some((c) => c.toLowerCase() === String(s.color).toLowerCase());
      custom.classList.toggle('on', !inPalette);
      if (!inPalette) custom.style.background = s.color;
      else custom.style.background = '';
    }
    if (t === 'eraser') {
      for (const b of flyout.querySelectorAll('.seg[data-k="mode"] button')) b.classList.toggle('on', b.dataset.v === s.mode);
      flyout.querySelector('.hint').textContent = s.mode === 'stroke'
        ? 'Toca una línea para borrarla entera.'
        : 'Borra como una goma, solo donde pasas.';
      flyout.querySelector('.op-wrap').hidden = s.mode === 'stroke';
    }
    drawPreview();
  }
  function positionFlyout(t) {
    const btn = toolbar.querySelector(`[data-tool="${t}"]`);
    const tr = toolbar.getBoundingClientRect(), br = btn.getBoundingClientRect();
    flyout.style.left = tr.right + 10 + 'px';
    const h = flyout.offsetHeight;
    flyout.style.top = clamp(br.top + br.height / 2 - h / 2, 10, innerHeight - h - 10) + 'px';
  }
  function closeFlyout() { flyoutTool = null; flyout.hidden = true; }

  function drawPreview() {
    const c = flyout.querySelector('.fly-preview');
    if (!c) return;
    const d = dpr(), W = c.clientWidth || 218, H = c.clientHeight || 64;
    c.width = W * d; c.height = H * d;
    const ctx = c.getContext('2d');
    const t = flyoutTool, s = prefs.tools[t];
    const v = { x: 0, y: 0, scale: 1 };
    if (t === 'eraser') {
      // trazo de muestra + goma encima
      const sample = { id: 'p', tool: 'pen', color: getComputedStyle(document.documentElement).getPropertyValue('--muted').trim(), opacity: 1, size: 5, pts: [] };
      for (let i = 0; i <= 40; i++) { const k = i / 40; sample.pts.push(18 + k * (W - 36), H / 2 + Math.sin(k * TAU * 1.5) * 14, 1); }
      buildStroke(sample, true);
      const er = { id: 'e', tool: 'eraser', color: '#000', opacity: s.mode === 'stroke' ? 1 : s.opacity, size: Math.min(s.size, H - 12), pts: [] };
      for (let i = 0; i <= 10; i++) er.pts.push(W / 2 + 6 * Math.sin(i), 4 + (i / 10) * (H - 8), 1);
      buildStroke(er, true);
      drawStrokes(ctx, s.mode === 'stroke' ? [] : [sample, er], v, W, H, d);
      if (s.mode === 'stroke') {
        // modo trazos: la línea se muestra "fantasma"
        ctx.globalAlpha = 0.25; drawStrokes(ctx, [sample], v, W, H, d); ctx.globalAlpha = 1;
      }
      return;
    }
    const size = Math.min(s.size, H - 14);
    const st = { id: 'p', tool: t, color: s.color, opacity: s.opacity, size, pts: [] };
    const N = 60;
    for (let i = 0; i <= N; i++) {
      const k = i / N;
      st.pts.push(16 + size / 2 + k * (W - 32 - size), H / 2 + Math.sin(k * TAU) * (H / 2 - size / 2 - 6) * 0.8, Math.pow(Math.sin(Math.PI * clamp(k * 1.05, 0, 1)), 0.6) * 0.85 + 0.15);
    }
    buildStroke(st, true);
    drawStrokes(ctx, [st], v, W, H, d);
  }

  /* ============================ notas de texto ============================ */
  function setSelectedText(t) { selectedText = t; }
  /** Al cambiar de nota: ninguna nota de texto seleccionada, colocándose, arrastrándose… */
  function resetTextState() { selectedText = null; placing = null; textDrag = null; aiming = null; resizeDrag = null; tipDrag = null; }
  /*
   * Cada nota de texto vive en el mundo: x, y (esquina superior izquierda), fs
   * (tamaño de letra) y mw (ancho máximo) en unidades de mundo, así escala con el
   * zoom igual que el dibujo. w y h se miden del DOM y se usan para límites,
   * miniaturas y exportación.
   */
  const textsEl = $('#texts');
  const textEls = new Map();
  let selectedText = null;
  let placing = null;        // nota recién dictada que sigue al puntero hasta colocarla
  let textDrag = null;
  const lastPointer = { x: innerWidth / 2, y: innerHeight / 2 };
  const TEXT_FS = 20, TEXT_MW = 320; // px de pantalla al crearla

  const isAudio = (t) => t.kind === 'audio';
  const fmtDur = (s) => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const AUDIO_BARS = 24;

  /*
   * Controles de cada nota: en las esquinas, un arco para redimensionar (sigue la curva);
   * en el centro de cada lado, un punto rojo que crea una flecha hacia el dibujo desde ahí.
   */
  const CORNERS = ['tl', 'tr', 'bl', 'br'];
  const SIDES = ['t', 'r', 'b', 'l'];
  const SIDE_NORMAL = { t: [0, -1], r: [1, 0], b: [0, 1], l: [-1, 0] };
  const handlesHtml = () => `<div class="tn-h">${
    CORNERS.map((c) => `<i class="tn-rz" data-c="${c}" title="Arrastra para cambiar el tamaño"></i>`).join('')}${
    SIDES.map((c) => `<i class="tn-pt" data-c="${c}" title="Señalar un punto del dibujo"></i>`).join('')}</div>`;
  /** Las flechas antiguas salían de las esquinas: pasan al lado que mejor mira hacia su punta. */
  function sideFor(t, p, taken) {
    const w = t.w || t.mw, h = t.h || t.fs * 2;
    const dx = p.x - (t.x + w / 2), dy = p.y - (t.y + h / 2);
    return SIDES.filter((c) => !taken.has(c))
      .sort((a, b) => (SIDE_NORMAL[b][0] * dx + SIDE_NORMAL[b][1] * dy) - (SIDE_NORMAL[a][0] * dx + SIDE_NORMAL[a][1] * dy))[0];
  }
  function migratePtrs(t, ptrs) {
    const out = [], taken = new Set();
    for (const p of ptrs) {
      if (!isFinite(p.x) || !isFinite(p.y)) continue;
      const c = SIDES.includes(p.c) && !taken.has(p.c) ? p.c : sideFor(t, p, taken);
      if (!c) continue;
      taken.add(c);
      out.push({ c, x: p.x, y: p.y });
    }
    return out;
  }

  function makeTextEl(t) {
    const el = document.createElement('div');
    el.className = 'tnote';
    el.dataset.id = t.id;
    if (isAudio(t)) {
      el.classList.add('anote');
      const peaks = t.peaks && t.peaks.length ? t.peaks : Array(AUDIO_BARS).fill(3);
      el.innerHTML = `
        <div class="tn-bar"><div class="panel">
          <button class="ibtn del" data-a="del" title="Eliminar nota de voz">${icon('trash')}</button>
        </div></div>
        <button class="an-play" data-a="play" title="Reproducir">${icon('play')}</button>
        <div class="an-wave">${peaks.map((p) => `<i style="height:${Math.round(clamp(p, 1, 10) * 10)}%"></i>`).join('')}</div>
        <span class="an-time">${fmtDur(t.dur)}</span>${handlesHtml()}`;
      el._measure = true;
      return el;
    }
    el.innerHTML = `
      <div class="tn-bar"><div class="panel">
        <button class="ibtn" data-a="dict" title="Dictar más texto">${icon('transcribe')}</button>
        <button class="ibtn" data-a="edit" title="Editar con teclado">${icon('edit')}</button>
        <button class="ibtn tsz" data-a="smaller" title="Letra más pequeña">A<small>−</small></button>
        <button class="ibtn tsz" data-a="bigger" title="Letra más grande">A<small>+</small></button>
        <button class="ibtn del" data-a="del" title="Eliminar nota">${icon('trash')}</button>
      </div></div>
      <div class="tn-text"></div>${handlesHtml()}`;
    return el;
  }

  /* ---- estado editable de una nota (para deshacer tamaño y punteros) ---- */
  const textState = (t) => ({ x: t.x, y: t.y, fs: t.fs, mw: t.mw, bw: t.bw || 0, bh: t.bh || 0, ptrs: (t.ptrs || []).map((p) => ({ ...p })) });
  function applyTextState(t, st) {
    Object.assign(t, st, { ptrs: st.ptrs.map((p) => ({ ...p })) });
    const el = textEls.get(t.id);
    if (el) el._measure = true;
  }
  /** Registra en el historial el cambio desde `before` (si lo hubo). */
  function commitTextState(t, before) {
    const after = textState(t);
    if (JSON.stringify(after) === JSON.stringify(before)) return;
    pushHistory({ type: 'textState', t, before, after });
    scheduleSave(true);
  }
  /** Centro del lado c en coordenadas de mundo, y hacia dónde mira ese lado: de ahí sale la flecha. */
  function anchorPoint(t, c) {
    const w = t.w || t.mw, h = t.h || t.fs * 2, [nx, ny] = SIDE_NORMAL[c];
    return { x: t.x + w / 2 + (nx * w) / 2, y: t.y + h / 2 + (ny * h) / 2, nx, ny };
  }
  function scaleText(t, f) {
    const before = textState(t);
    const fs = clamp(t.fs * f, t.fs * 0.2, t.fs * 5);
    const k = fs / t.fs;
    t.fs = fs; t.mw *= k;
    if (t.bw) { t.bw *= k; t.bh *= k; }
    textEls.get(t.id)._measure = true;
    renderTexts();
    commitTextState(t, before);
  }
  function renderTexts() {
    if (!note) return;
    const ids = new Set();
    for (const t of note.texts) {
      ids.add(t.id);
      let el = textEls.get(t.id);
      if (!el) { el = makeTextEl(t); textEls.set(t.id, el); textsEl.appendChild(el); }
      if (!isAudio(t) && el._text !== t.text && !el.classList.contains('editing')) {
        el.querySelector('.tn-text').textContent = t.text;
        el._text = t.text;
        el._measure = true;
      }
      el.classList.toggle('placing', !!t._placing);
      el.classList.toggle('selected', t === selectedText);
      for (const pt of el.querySelectorAll('.tn-pt')) pt.classList.toggle('on', !!(t.ptrs && t.ptrs.some((p) => p.c === pt.dataset.c)));
      positionText(t, el);
    }
    for (const [id, el] of textEls) if (!ids.has(id)) { el.remove(); textEls.delete(id); }
    renderPointers();
  }
  function positionText(t, el) {
    const s = view.scale, fs = t.fs * s;
    const x = t.x * s + view.x, y = t.y * s + view.y;
    const w = (t.w || t.mw) * s, h = (t.h || t.fs * 2) * s;
    const off = !t.visible || fs < 2 || fs > 3000 || x > innerWidth || y > innerHeight || x + w < 0 || y + h < 0;
    if (off && !t._placing && !el.classList.contains('editing')) { el.style.display = 'none'; return; }
    el.style.display = '';
    el.style.fontSize = fs + 'px';
    // tamaño elegido al redimensionar (bw/bh); si no, el texto define el ancho hasta mw
    el.style.width = t.bw ? t.bw * s + 'px' : '';
    el.style.maxWidth = t.bw ? '' : t.mw * s + 'px';
    el.style.minHeight = t.bh && !isAudio(t) ? t.bh * s + 'px' : '';
    el.style.transform = `translate(${x}px, ${y}px)`;
    if (el._measure) {
      el._measure = false;
      t.w = el.offsetWidth / s;
      t.h = el.offsetHeight / s;
    }
  }
  function textById(id) { return note.texts.find((t) => t.id === id); }

  /* ---- punteros: línea desde la esquina de la nota hasta un punto del dibujo ---- */
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ptrSvg = document.createElementNS(SVG_NS, 'svg');
  ptrSvg.id = 'tptrs';
  textsEl.prepend(ptrSvg); // debajo de las notas: la línea "sale" de detrás de la esquina
  const ptrEls = new Map(); // "idNota:esquina" -> { g, line, ring, dot, hit }
  let aiming = null;        // puntero recién creado cuya punta sigue al lápiz: { t, p, before }
  let tipDrag = null, resizeDrag = null;

  /*
   * Flecha curva del lado de la nota (a, que mira hacia n) a la punta (b): sale perpendicular
   * al lado y se curva hacia donde apunta (recta si apunta de frente). Curva cuadrática con
   * punta de flecha alineada con la llegada. head = largo de la punta.
   */
  function arrowGeom(ax, ay, nx, ny, bx, by, head) {
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const out = len * 0.45; // cuánto sale "de frente" antes de girar
    const cx = ax + nx * out, cy = ay + ny * out;
    // dirección de llegada = tangente al final de la curva
    let ux = bx - cx, uy = by - cy;
    const ul = Math.hypot(ux, uy) || 1;
    ux /= ul; uy /= ul;
    const h = Math.min(head, len * 0.4), hw = h * 0.5;
    const baseX = bx - ux * h, baseY = by - uy * h;
    return {
      cx, cy,
      endX: bx - ux * h * 0.7, endY: by - uy * h * 0.7, // la línea termina dentro de la punta
      head: [[bx, by], [baseX - uy * hw, baseY + ux * hw], [baseX + uy * hw, baseY - ux * hw]],
    };
  }

  function renderPointers() {
    if (!note) return;
    const s = view.scale, seen = new Set();
    for (const t of note.texts) {
      if (!t.visible || !t.ptrs || !t.ptrs.length || !t.w || t._placing) continue;
      for (const p of t.ptrs) {
        const k = t.id + ':' + p.c;
        seen.add(k);
        let e = ptrEls.get(k);
        if (!e) {
          const g = document.createElementNS(SVG_NS, 'g');
          g.innerHTML = '<path class="tp-line"/><path class="tp-head"/><circle class="tp-ring" r="9"/><circle class="tp-hit" r="13"/>';
          ptrSvg.appendChild(g);
          e = { g, line: g.children[0], head: g.children[1], ring: g.children[2], hit: g.children[3] };
          e.hit.dataset.id = t.id; e.hit.dataset.c = p.c;
          ptrEls.set(k, e);
        }
        const a = anchorPoint(t, p.c);
        const ax = a.x * s + view.x, ay = a.y * s + view.y, bx = p.x * s + view.x, by = p.y * s + view.y;
        const g = arrowGeom(ax, ay, a.nx, a.ny, bx, by, 11);
        e.line.setAttribute('d', `M${ax},${ay}Q${g.cx},${g.cy} ${g.endX},${g.endY}`);
        e.head.setAttribute('d', `M${g.head.map((q) => q.join(',')).join('L')}Z`);
        for (const c of [e.ring, e.hit]) { c.setAttribute('cx', bx); c.setAttribute('cy', by); }
        e.g.classList.toggle('aiming', !!(aiming && aiming.p === p));
        e.g.classList.toggle('sel', t === selectedText);
      }
    }
    for (const [k, e] of ptrEls) if (!seen.has(k)) { e.g.remove(); ptrEls.delete(k); }
  }
  function ptrOf(t, c) { return (t.ptrs || []).find((p) => p.c === c); }
  /** Punto rojo de un lado: crea una flecha (la punta sigue al lápiz) o quita la que hay. */
  function togglePointer(t, c) {
    const before = textState(t);
    t.ptrs = t.ptrs || [];
    const old = ptrOf(t, c);
    if (old) {
      t.ptrs.splice(t.ptrs.indexOf(old), 1);
      renderTexts();
      commitTextState(t, before);
      toast('Flecha quitada · Ctrl+Z para deshacer');
      return;
    }
    const a = anchorPoint(t, c);
    const d = 70 / view.scale;
    const p = { c, x: a.x + a.nx * d, y: a.y + a.ny * d };
    t.ptrs.push(p);
    aiming = { t, p, before };
    selectedText = t;
    renderTexts();
    toast('Toca el punto del dibujo al que debe apuntar (Esc cancela)');
  }
  function aimAt(sx, sy) {
    const w = screenToWorld(sx, sy);
    aiming.p.x = w.x; aiming.p.y = w.y;
    renderPointers();
  }
  function finishAim(cancel) {
    const { t, p, before } = aiming;
    aiming = null;
    if (cancel) t.ptrs.splice(t.ptrs.indexOf(p), 1);
    else commitTextState(t, before);
    renderTexts();
  }

  /* ---- redimensionar desde una esquina (la opuesta queda fija) ---- */
  function startResize(e, t, el, c) {
    // distancia entre donde se agarra el arco y la esquina real: así la nota no "salta"
    const p = screenToWorld(e.clientX, e.clientY);
    const gx = p.x - (c[1] === 'l' ? t.x : t.x + t.w), gy = p.y - (c[0] === 't' ? t.y : t.y + t.h);
    resizeDrag = {
      t, el, c, id: e.pointerId, before: textState(t), x0: t.x, y0: t.y, w0: t.w, h0: t.h, fs0: t.fs, gx, gy,
      mw0: t.mw, bw0: t.bw || t.w, bh0: isAudio(t) ? 0 : t.bh || 0,
    };
    selectedText = t;
    el.classList.add('resizing');
    renderTexts();
  }
  function moveResize(e) {
    const { t, el, c, x0, y0, w0, h0, fs0, gx, gy, mw0, bw0, bh0 } = resizeDrag;
    const left = c[1] === 'l', top = c[0] === 't';
    const ax = left ? x0 + w0 : x0, ay = top ? y0 + h0 : y0; // esquina opuesta
    const p = screenToWorld(e.clientX, e.clientY);
    p.x -= gx; p.y -= gy;
    const w = left ? ax - p.x : p.x - ax, h = top ? ay - p.y : p.y - ay;
    // escala proporcional: la esquina arrastrada proyectada sobre la diagonal de la nota.
    // Caja y letra crecen juntas, así el texto conserva sus saltos de línea.
    const minK = 7 / (fs0 * view.scale); // la letra no baja de ~7 px en pantalla
    const k = Math.max(minK, (w * w0 + h * h0) / (w0 * w0 + h0 * h0));
    t.fs = fs0 * k;
    t.mw = mw0 * k;
    t.bw = bw0 * k;
    t.bh = bh0 * k;
    el._measure = true;
    t.x = left ? ax - t.bw : ax;
    positionText(t, el); // mide el alto real
    t.y = top ? ay - t.h : ay;
    positionText(t, el);
    renderPointers();
  }
  function endResize() {
    const { t, el, before } = resizeDrag;
    resizeDrag = null;
    el.classList.remove('resizing');
    commitTextState(t, before);
  }

  function createTextNote(text, extra) {
    const s = view.scale;
    const t = { id: uid(), text, x: 0, y: 0, fs: TEXT_FS / s, mw: TEXT_MW / s, w: 0, h: 0, visible: true, _placing: true, ...extra };
    note.texts.push(t);
    selectedText = null;
    renderTexts();
    placing = t;
    placeAt(lastPointer.x, lastPointer.y);
    toast('Toca donde quieras colocar la nota');
    return t;
  }
  function placeAt(sx, sy) {
    const t = placing;
    const w = screenToWorld(sx, sy);
    t.x = w.x - (t.w || t.mw) / 2;
    t.y = w.y - (t.h || t.fs * 2) / 2;
    positionText(t, textEls.get(t.id));
  }
  function dropPlacing() {
    const t = placing;
    placing = null;
    delete t._placing;
    pushHistory({ type: 'addText', t, index: note.texts.indexOf(t) });
    renderTexts();
    renderLayersPanel();
    scheduleSave(true);
  }
  function deleteText(t) {
    const index = note.texts.indexOf(t);
    if (index < 0) return;
    note.texts.splice(index, 1);
    if (selectedText === t) selectedText = null;
    if (player && player.t === t) stopAudio();
    pushHistory({ type: 'delText', t, index });
    renderTexts(); renderLayersPanel(); scheduleSave(true);
    toast('Nota eliminada · Ctrl+Z para deshacer');
  }
  function setTextContent(t, text) {
    const before = t.text;
    if (text === before) return;
    t.text = text;
    pushHistory({ type: 'editText', t, before, after: text });
    renderTexts(); renderLayersPanel(); scheduleSave(true);
  }
  function editTextKeyboard(t) {
    if (isAudio(t)) return;
    const el = textEls.get(t.id);
    const tx = el.querySelector('.tn-text');
    el.classList.add('editing');
    tx.contentEditable = 'plaintext-only';
    tx.focus();
    const r = document.createRange(); r.selectNodeContents(tx); r.collapse(false);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    const done = () => {
      tx.removeEventListener('blur', done);
      tx.contentEditable = 'false';
      el.classList.remove('editing');
      const v = tx.textContent.replace(/\s+$/, '');
      el._text = null; // forzar refresco y nueva medida
      if (!v.trim()) { el._text = t.text; tx.textContent = t.text; deleteText(t); return; }
      if (v !== t.text) setTextContent(t, v); else renderTexts();
    };
    tx.addEventListener('blur', done);
    tx.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) tx.blur();
    });
  }
  function goToText(t) {
    let s = view.scale;
    const px = t.fs * s;
    if (px < 12 || px > 60) s = TEXT_FS / t.fs;
    const cx = t.x + (t.w || t.mw) / 2, cy = t.y + (t.h || t.fs * 2) / 2;
    if (!t.visible) { t.visible = true; renderLayersPanel(); scheduleSave(true); }
    setView({ scale: s, x: innerWidth / 2 - cx * s, y: innerHeight / 2 - cy * s });
    requestAnimationFrame(() => {
      renderTexts();
      const el = textEls.get(t.id);
      if (el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
    });
  }

  /* ---- arrastrar / seleccionar / botones ---- */
  textsEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    // punta de un puntero: se arrastra para apuntar a otro sitio
    const hit = e.target.closest('.tp-hit');
    if (hit) {
      const t = textById(hit.dataset.id), p = t && ptrOf(t, hit.dataset.c);
      if (!p) return;
      e.preventDefault();
      hit.setPointerCapture(e.pointerId);
      tipDrag = { t, p, id: e.pointerId, before: textState(t) };
      selectedText = t;
      renderTexts();
      return;
    }
    const el = e.target.closest('.tnote');
    if (!el || el.classList.contains('editing') || e.target.closest('.tn-bar, .an-play')) return;
    const t = textById(el.dataset.id);
    if (!t) return;
    const h = e.target.closest('.tn-rz, .tn-pt');
    if (h) {
      e.preventDefault();
      if (h.classList.contains('tn-rz')) { h.setPointerCapture(e.pointerId); startResize(e, t, el, h.dataset.c); }
      else togglePointer(t, h.dataset.c);
      return;
    }
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    textDrag = { t, el, id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: t.x, oy: t.y, moved: false };
  });
  textsEl.addEventListener('pointermove', (e) => {
    if (resizeDrag && e.pointerId === resizeDrag.id) { moveResize(e); return; }
    if (tipDrag && e.pointerId === tipDrag.id) {
      const w = screenToWorld(e.clientX, e.clientY);
      tipDrag.p.x = w.x; tipDrag.p.y = w.y;
      renderPointers();
      return;
    }
    if (!textDrag || e.pointerId !== textDrag.id) return;
    const dx = e.clientX - textDrag.sx, dy = e.clientY - textDrag.sy;
    if (!textDrag.moved && Math.hypot(dx, dy) < 4) return;
    textDrag.moved = true;
    const t = textDrag.t;
    t.x = textDrag.ox + dx / view.scale;
    t.y = textDrag.oy + dy / view.scale;
    positionText(t, textDrag.el);
    renderPointers();
  });
  const endTextDrag = (e) => {
    if (resizeDrag && e.pointerId === resizeDrag.id) { endResize(); return; }
    if (tipDrag && e.pointerId === tipDrag.id) {
      const { t, before } = tipDrag;
      tipDrag = null;
      commitTextState(t, before);
      return;
    }
    if (!textDrag || e.pointerId !== textDrag.id) return;
    const { t, moved, ox, oy } = textDrag;
    textDrag = null;
    if (moved) {
      pushHistory({ type: 'moveText', t, from: { x: ox, y: oy }, to: { x: t.x, y: t.y } });
      scheduleSave(true);
    } else {
      selectedText = selectedText === t ? null : t;
      renderTexts();
    }
  };
  textsEl.addEventListener('pointerup', endTextDrag);
  textsEl.addEventListener('pointercancel', endTextDrag);
  textsEl.addEventListener('dblclick', (e) => {
    const el = e.target.closest('.tnote');
    if (el && !e.target.closest('.tn-bar')) { const t = textById(el.dataset.id); if (t) editTextKeyboard(t); }
  });
  textsEl.addEventListener('click', (e) => {
    const b = e.target.closest('.tnote [data-a]');
    if (!b) return;
    const t = textById(b.closest('.tnote').dataset.id);
    if (!t) return;
    if (b.dataset.a === 'play') toggleAudio(t);
    else if (b.dataset.a === 'dict') startDictation(t);
    else if (b.dataset.a === 'edit') editTextKeyboard(t);
    else if (b.dataset.a === 'smaller') scaleText(t, 1 / 1.2);
    else if (b.dataset.a === 'bigger') scaleText(t, 1.2);
    else if (b.dataset.a === 'del') deleteText(t);
  });
  textsEl.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('pointermove', (e) => {
    lastPointer.x = e.clientX; lastPointer.y = e.clientY;
    if (placing) placeAt(e.clientX, e.clientY);
    if (aiming) aimAt(e.clientX, e.clientY);
  }, true);

  /** Dibuja las notas de texto en un canvas (miniaturas y exportación). */
  function drawTexts(ctx, texts, v) {
    // punteros primero: quedan por debajo de las notas, como en pantalla
    for (const t of texts) {
      if (!t.visible || !t.w || !t.ptrs || !t.ptrs.length) continue;
      const s = v.scale, fs = t.fs * s;
      ctx.strokeStyle = ctx.fillStyle = colors.ptr;
      ctx.lineWidth = clamp(fs * 0.09, 0.6, 2);
      ctx.lineCap = ctx.lineJoin = 'round';
      for (const p of t.ptrs) {
        const a = anchorPoint(t, p.c), ax = a.x * s + v.x, ay = a.y * s + v.y, bx = p.x * s + v.x, by = p.y * s + v.y;
        const g = arrowGeom(ax, ay, a.nx, a.ny, bx, by, clamp(fs * 0.55, 3, 11));
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(g.cx, g.cy, g.endX, g.endY); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(...g.head[0]); ctx.lineTo(...g.head[1]); ctx.lineTo(...g.head[2]); ctx.closePath();
        ctx.fill(); ctx.stroke();
      }
    }
    for (const t of texts) {
      if (!t.visible || !t.w || (!t.text && !isAudio(t))) continue;
      const s = v.scale, fs = t.fs * s;
      const x = t.x * s + v.x, y = t.y * s + v.y, w = t.w * s, h = t.h * s;
      if (isAudio(t)) { drawAudioNote(ctx, t, x, y, w, h, fs); continue; }
      ctx.fillStyle = colors.noteBg;
      ctx.strokeStyle = colors.noteBorder;
      ctx.lineWidth = Math.max(0.5, Math.min(1, fs / 20));
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, fs * 0.45);
      ctx.fill(); ctx.stroke();
      if (fs < 1.5) continue; // demasiado pequeño para leerse
      ctx.fillStyle = colors.noteInk;
      ctx.font = `${fs}px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`;
      ctx.textBaseline = 'middle';
      const lh = fs * 1.4, padX = fs * 0.7, padY = fs * 0.55;
      const lines = wrapText(ctx, t.text, w - padX * 2 - 2 * ctx.lineWidth); // descontar el borde
      lines.forEach((ln, i) => ctx.fillText(ln, x + padX, y + padY + lh * i + lh / 2));
    }
  }
  /** Nota de voz en canvas: píldora con botón, forma de onda y duración (igual que en el DOM). */
  function drawAudioNote(ctx, t, x, y, w, h, fs) {
    ctx.fillStyle = colors.noteBg;
    ctx.strokeStyle = colors.noteBorder;
    ctx.lineWidth = Math.max(0.5, Math.min(1, fs / 20));
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, h / 2);
    ctx.fill(); ctx.stroke();
    if (fs < 1.5) return;
    const cy = y + h / 2, r = fs, cx = x + fs * 0.4 + r;
    ctx.fillStyle = colors.noteInk;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
    ctx.fillStyle = colors.noteBg;
    ctx.beginPath(); ctx.moveTo(cx - r * 0.3, cy - r * 0.42); ctx.lineTo(cx + r * 0.45, cy); ctx.lineTo(cx - r * 0.3, cy + r * 0.42); ctx.fill();
    const peaks = t.peaks && t.peaks.length ? t.peaks : Array(AUDIO_BARS).fill(3);
    ctx.font = `${fs * 0.8}px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`;
    const label = fmtDur(t.dur), tw = ctx.measureText(label).width;
    // la forma de onda ocupa el ancho que quede (la nota puede estar redimensionada)
    const wx = cx + r + fs * 0.5, ww = Math.max(fs * 2, x + w - fs * 0.8 - tw - fs * 0.5 - wx), bw = ww / peaks.length;
    ctx.fillStyle = colors.noteInk;
    ctx.globalAlpha = 0.35;
    peaks.forEach((p, i) => {
      const bh = Math.max(fs * 0.15, fs * 1.6 * clamp(p, 1, 10) / 10);
      ctx.fillRect(wx + i * bw + bw * 0.15, cy - bh / 2, bw * 0.7, bh);
    });
    ctx.globalAlpha = 0.75;
    ctx.textBaseline = 'middle';
    ctx.fillText(label, wx + ww + fs * 0.5, cy);
    ctx.globalAlpha = 1;
  }
  function wrapText(ctx, text, maxW) {
    const out = [];
    for (const para of text.split('\n')) {
      let line = '';
      for (const word of para.split(/(\s+)/)) {
        const test = line + word;
        if (line && ctx.measureText(test).width > maxW && word.trim()) { out.push(line.trimEnd()); line = word.trimStart(); }
        else line = test;
      }
      out.push(line);
    }
    return out;
  }

  /* ============================ imágenes ============================ */
  /*
   * Para no moverlas por accidente al dibujar encima, una imagen solo se mueve,
   * redimensiona o cambia de opacidad mientras está seleccionada (al insertarla o
   * desde el panel de capas). Seleccionada muestra un marco con arcos en las esquinas.
   */
  const imgSelEl = $('#imgSel');
  let selectedImage = null, imgDrag = null;
  function resetImgDrag() { imgDrag = null; }
  const IMG_MAX = 4096; // lado máximo guardado: suficiente como referencia y no satura la memoria
  const imgState = (im) => ({ x: im.x, y: im.y, w: im.w, h: im.h, opacity: im.opacity, visible: im.visible });
  function commitImgState(im, before) {
    const after = imgState(im);
    if (JSON.stringify(after) === JSON.stringify(before)) return;
    pushHistory({ type: 'imgState', im, before, after });
    scheduleSave(true);
    renderLayersPanel();
  }

  async function insertImageFile(file, sx = innerWidth / 2, sy = innerHeight / 2) {
    if (!file || !/^image\//.test(file.type)) { toast('Ese archivo no es una imagen'); return; }
    let bmp, blob = file;
    try { bmp = await decodeImage(file); } catch { toast('No se pudo abrir la imagen'); return; }
    const iw = bmp.width, ih = bmp.height;
    if (Math.max(iw, ih) > IMG_MAX) {
      const k = IMG_MAX / Math.max(iw, ih);
      const c = document.createElement('canvas');
      c.width = Math.round(iw * k); c.height = Math.round(ih * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      blob = await new Promise((r) => c.toBlob(r, 'image/webp', 0.92));
      bmp = await createImageBitmap(c);
    }
    const id = uid();
    try { await Store.putAudio({ id, noteId: note.id, blob }); } catch (e) { console.error(e); toast('No se pudo guardar la imagen'); return; }
    imgCache.set(id, { bmp });
    // tamaño inicial: que ocupe como mucho el 60 % de la pantalla, al zoom actual
    const fit = Math.min((innerWidth * 0.6) / iw, (innerHeight * 0.6) / ih, 1);
    const w = (iw * fit) / view.scale, h = (ih * fit) / view.scale;
    const c = screenToWorld(sx, sy);
    const im = { id, name: (file.name || 'Imagen').replace(/\.[^.]+$/, ''), x: c.x - w / 2, y: c.y - h / 2, w, h, iw, ih, opacity: 1, visible: true };
    note.images.push(im);
    pushHistory({ type: 'addImage', im, index: note.images.length - 1 });
    selectImage(im);
    requestRender(); renderLayersPanel(); scheduleSave(true);
    toast('Muévela o cambia su tamaño; pulsa Listo para dibujar encima');
  }
  function deleteImage(im) {
    const index = note.images.indexOf(im);
    if (index < 0) return;
    note.images.splice(index, 1);
    if (selectedImage === im) selectImage(null);
    pushHistory({ type: 'delImage', im, index });
    requestRender(); renderLayersPanel(); scheduleSave(true);
    toast('Imagen eliminada · Ctrl+Z para deshacer');
  }

  function selectImage(im) {
    selectedImage = im;
    if (!im) { imgSelEl.hidden = true; imgSelEl.innerHTML = ''; renderLayersPanel(); return; }
    if (placing) dropPlacing();
    setSelectedText(null); renderTexts();
    imgSelEl.innerHTML = `
      <div class="is-box">${CORNERS.map((c) => `<i class="tn-rz" data-c="${c}" title="Arrastra para cambiar el tamaño"></i>`).join('')}</div>
      <div class="is-bar panel">
        <span class="is-name"></span>
        <span class="is-lbl">Opacidad</span>
        <input type="range" class="range" min="5" max="100">
        <span class="val"></span>
        <button class="ibtn" data-a="del" title="Eliminar imagen">${icon('trash')}</button>
        <button class="btn primary" data-a="done">Listo</button>
      </div>`;
    const op = imgSelEl.querySelector('.range');
    let opBefore = null;
    op.value = Math.round(im.opacity * 100);
    op.addEventListener('pointerdown', () => { opBefore = imgState(im); });
    op.addEventListener('input', () => { if (!opBefore) opBefore = imgState(im); im.opacity = op.value / 100; syncImgBar(); requestRender(); });
    op.addEventListener('change', () => { if (opBefore) commitImgState(im, opBefore); opBefore = null; });
    imgSelEl.querySelector('[data-a="del"]').addEventListener('click', () => deleteImage(im));
    imgSelEl.querySelector('[data-a="done"]').addEventListener('click', () => selectImage(null));
    imgSelEl.hidden = false;
    syncImgBar();
    positionImgSel();
    renderLayersPanel();
  }
  function syncImgBar() {
    const im = selectedImage;
    if (!im) return;
    imgSelEl.querySelector('.is-name').textContent = im.name;
    const op = imgSelEl.querySelector('.range');
    op.value = Math.round(im.opacity * 100);
    setRangeFill(op);
    imgSelEl.querySelector('.val').textContent = op.value + '%';
  }
  function positionImgSel() {
    const im = selectedImage;
    if (!im || imgSelEl.hidden) return;
    const s = view.scale, L = 4000; // recortar el marco para que siga siendo manejable con zoom extremo
    const X = im.x * s + view.x, Y = im.y * s + view.y;
    const x0 = clamp(X, -L, innerWidth + L), y0 = clamp(Y, -L, innerHeight + L);
    const x1 = clamp(X + im.w * s, -L, innerWidth + L), y1 = clamp(Y + im.h * s, -L, innerHeight + L);
    const box = imgSelEl.querySelector('.is-box');
    Object.assign(box.style, { left: x0 + 'px', top: y0 + 'px', width: Math.max(0, x1 - x0) + 'px', height: Math.max(0, y1 - y0) + 'px' });
    const bar = imgSelEl.querySelector('.is-bar');
    const bw = bar.offsetWidth, bh = bar.offsetHeight;
    bar.style.left = clamp(x0, 70, innerWidth - bw - 70) + 'px';
    bar.style.top = (y0 - bh - 14 > 60 ? y0 - bh - 14 : clamp(y1 + 14, 60, innerHeight - bh - 70)) + 'px';
  }
  function goToImage(im) {
    const s = view.scale, X = im.x * s + view.x, Y = im.y * s + view.y;
    const inView = X < innerWidth && Y < innerHeight && X + im.w * s > 0 && Y + im.h * s > 0 && im.w * s > 40;
    if (!inView) setView(fitView([im.x, im.y, im.x + im.w, im.y + im.h], innerWidth, innerHeight, 120));
  }

  /* ---- mover y redimensionar ---- */
  imgSelEl.addEventListener('pointerdown', (e) => {
    const im = selectedImage;
    if (!im || !e.target.closest('.is-box')) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.target.setPointerCapture(e.pointerId);
    const h = e.target.closest('.tn-rz');
    const p = screenToWorld(e.clientX, e.clientY);
    imgDrag = { im, id: e.pointerId, before: imgState(im), c: h ? h.dataset.c : null, px: p.x, py: p.y };
    if (h) {
      const c = h.dataset.c;
      imgDrag.gx = p.x - (c[1] === 'l' ? im.x : im.x + im.w);
      imgDrag.gy = p.y - (c[0] === 't' ? im.y : im.y + im.h);
      imgSelEl.classList.add('resizing');
    }
  });
  imgSelEl.addEventListener('pointermove', (e) => {
    if (!imgDrag || e.pointerId !== imgDrag.id) return;
    const { im, before: b, c } = imgDrag;
    const p = screenToWorld(e.clientX, e.clientY);
    if (!c) {
      im.x = b.x + p.x - imgDrag.px; im.y = b.y + p.y - imgDrag.py;
    } else {
      // proporcional, con la esquina opuesta fija (como las notas)
      const left = c[1] === 'l', top = c[0] === 't';
      const ax = left ? b.x + b.w : b.x, ay = top ? b.y + b.h : b.y;
      const qx = p.x - imgDrag.gx, qy = p.y - imgDrag.gy;
      const w = left ? ax - qx : qx - ax, h = top ? ay - qy : qy - ay;
      const k = Math.max(12 / (Math.min(b.w, b.h) * view.scale), (w * b.w + h * b.h) / (b.w * b.w + b.h * b.h));
      im.w = b.w * k; im.h = b.h * k;
      im.x = left ? ax - im.w : ax; im.y = top ? ay - im.h : ay;
    }
    requestRender();
  });
  const endImgDrag = (e) => {
    if (!imgDrag || e.pointerId !== imgDrag.id) return;
    const { im, before } = imgDrag;
    imgDrag = null;
    imgSelEl.classList.remove('resizing');
    commitImgState(im, before);
  };
  imgSelEl.addEventListener('pointerup', endImgDrag);
  imgSelEl.addEventListener('pointercancel', endImgDrag);
  imgSelEl.addEventListener('wheel', (e) => onWheel(e), { passive: false });
  imgSelEl.addEventListener('contextmenu', (e) => e.preventDefault());

  /* ---- entrada de archivos: botón, pegar y soltar ---- */
  $('#imageInput').addEventListener('change', (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) insertImageFile(f);
  });
  function pickImage() { $('#imageInput').click(); }
  addEventListener('paste', (e) => {
    if (typing(e) || settingsOpen) return;
    const item = [...(e.clipboardData ? e.clipboardData.items : [])].find((i) => i.kind === 'file' && /^image\//.test(i.type));
    if (!item) {
      // trazos copiados con el lazo (si lo último copiado sigue siendo eso)
      if (strokeClip && e.clipboardData && e.clipboardData.getData('text/plain') === strokeClip.tag) { e.preventDefault(); pasteStrokes(); }
      return;
    }
    e.preventDefault();
    insertImageFile(item.getAsFile(), lastPointer.x, lastPointer.y);
  });
  addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  addEventListener('drop', (e) => {
    const f = [...(e.dataTransfer ? e.dataTransfer.files : [])].find((x) => /^image\//.test(x.type));
    if (!f) return;
    e.preventDefault();
    insertImageFile(f, e.clientX, e.clientY);
  });

  /* ============================ dictado por voz ============================ */
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  // Código BCP-47 (el servicio de Edge distingue variantes; Whisper solo usa el idioma) y nombre propio
  const VOICE_LANGS = [
    ['es-ES', 'Español (España)'], ['es-MX', 'Español (México)'], ['es-AR', 'Español (Argentina)'],
    ['es-CL', 'Español (Chile)'], ['es-CO', 'Español (Colombia)'], ['es-US', 'Español (EE. UU.)'],
    ['en-US', 'English (US)'], ['en-GB', 'English (UK)'],
    ['pt-BR', 'Português (Brasil)'], ['pt-PT', 'Português (Portugal)'], ['fr-FR', 'Français'], ['it-IT', 'Italiano'],
    ['de-DE', 'Deutsch'], ['ca-ES', 'Català'], ['gl-ES', 'Galego'], ['eu-ES', 'Euskara'], ['nl-NL', 'Nederlands'],
    ['sv-SE', 'Svenska'], ['nb-NO', 'Norsk'], ['da-DK', 'Dansk'], ['fi-FI', 'Suomi'], ['pl-PL', 'Polski'],
    ['cs-CZ', 'Čeština'], ['ro-RO', 'Română'], ['hu-HU', 'Magyar'], ['el-GR', 'Ελληνικά'], ['tr-TR', 'Türkçe'],
    ['ru-RU', 'Русский'], ['uk-UA', 'Українська'], ['he-IL', 'עברית'], ['ar-SA', 'العربية'], ['hi-IN', 'हिन्दी'],
    ['id-ID', 'Bahasa Indonesia'], ['vi-VN', 'Tiếng Việt'], ['th-TH', 'ไทย'], ['zh-CN', '中文 (简体)'],
    ['ja-JP', '日本語'], ['ko-KR', '한국어'],
  ];
  const dictEl = $('#dictation');
  let dict = null;

  function defaultVoiceLang() {
    const langs = navigator.languages || [navigator.language || ''];
    // el idioma del sistema si está en la lista (exacto o, si no, la primera variante); si no, español
    for (const l of langs) {
      const exact = VOICE_LANGS.find(([c]) => c.toLowerCase() === l.toLowerCase());
      if (exact) return exact[0];
      const same = VOICE_LANGS.find(([c]) => c.split('-')[0] === l.split('-')[0].toLowerCase());
      if (same) return same[0];
    }
    return 'es-ES';
  }
  const joinText = (a, b) => {
    b = b.trim();
    if (!b) return a;
    if (!a) return b;
    return a + (/\n$/.test(a) ? '' : ' ') + b;
  };
  /** Comandos hablados sencillos y mayúsculas al inicio de frase. */
  function tidySpoken(s) {
    s = s
      .replace(/\s*\bpunto y aparte\b[.,]?\s*/gi, '.\n')
      .replace(/\s*\b(nueva l[ií]nea|salto de l[ií]nea)\b[.,]?\s*/gi, '\n')
      .replace(/\s*\bpunto y seguido\b[.,]?\s*/gi, '. ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\.\./g, '.')
      .trim();
    return s.replace(/(^|[.!?¡¿]\s+|\n)(\p{Ll})/gu, (m, p, c) => p + c.toUpperCase());
  }
  const dictFullText = () => tidySpoken(joinText(joinText(dict.base, dict.session), dict.interim));

  function toggleDictation() { if (dict) stopDictation(false); else startDictation(null); }

  /*
   * Dos motores:
   *  - 'local': graba con el micrófono elegido y, al pulsar Listo, Whisper lo pasa a texto
   *    en este equipo (js/stt-worker.js). No depende de ningún servicio externo.
   *  - 'edge': reconocimiento en vivo del servicio de voz de Edge (Web Speech API).
   */
  function startDictation(target, quick = false) {
    if (dict) { stopDictation(false); return; }
    if (recState) { toast('Termina primero la grabación'); return; }
    const engine = prefs.sttEngine === 'edge' && SpeechRec ? 'edge' : 'local';
    if (engine === 'local' && (!window.MediaRecorder || !window.Worker)) { toast('Este navegador no puede transcribir'); return; }
    if (engine === 'local' && !sttConsent(() => startDictation(target))) return;
    if (placing) dropPlacing();
    if (aiming) finishAim(true);
    closeFlyout();
    if (menuOpen) toggleMenu(false);
    const d = dict = {
      engine, quick, rec: null, base: '', session: '', interim: '', target, stopping: false, cancelled: false, error: null, timer: 0,
      stream: null, micLabel: '', mr: null, chunks: [], levels: [], stopMeter: null, t0: 0, tick: 0, phase: 'opening',
    };
    if (!quick) buildDictationPanel();
    updateVoiceButton();
    if (engine === 'local') sttWarm(); // el modelo se carga mientras hablas
    if (engine === 'edge' && !prefs.mic) { beginRecognition(); return; }
    getMicStream().then((stream) => {
      if (dict !== d || d.stopping) { stopStream(stream); if (dict === d) finishDictation(); return; }
      d.stream = stream;
      d.micLabel = trackLabel(stream);
      if (engine === 'local') beginLocalListening(d);
      else { renderDictation(); beginRecognition(); } // Edge/Chrome 135+ escuchan esa pista
    }, (err) => {
      if (dict !== d) return;
      d.error = 'mic';
      toast(micErrorMsg(err));
      finishDictation();
    });
  }

  /* ---- motor local ---- */
  function beginLocalListening(d) {
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported(m));
    d.mr = new MediaRecorder(d.stream, mime ? { mimeType: mime } : undefined);
    d.mr.ondataavailable = (e) => { if (e.data && e.data.size) d.chunks.push(e.data); };
    d.mr.onstop = () => transcribeLocal(d);
    d.mr.start(1000);
    d.t0 = performance.now();
    d.phase = 'listening';
    d.stopMeter = createMeter(d.stream, (lv) => { d.levels.push(lv); if (dict === d && d.phase === 'listening') drawMeter(d.levels); });
    d.tick = setInterval(() => { if (dict === d) renderDictTime(d); }, 200);
    renderDictation();
  }
  async function transcribeLocal(d) {
    if (dict !== d || d.cancelled) return;
    stopStream(d.stream); d.stream = null;
    if (d.stopMeter) { d.stopMeter(); d.stopMeter = null; }
    clearInterval(d.tick);
    // casi silencio: Whisper "inventa" frases con el silencio, mejor no transcribir
    if (!d.chunks.length || Math.max(0, ...d.levels) < 0.12) { finishDictation(); return; }
    d.phase = 'transcribing';
    renderDictation();
    try {
      const audio = await decodeTo16k(new Blob(d.chunks, { type: d.mr.mimeType || 'audio/webm' }));
      if (dict !== d || d.cancelled) return;
      const text = await sttTranscribe(audio, prefs.voiceLang);
      if (dict !== d || d.cancelled) return;
      d.base = cleanWhisper(text);
    } catch (err) {
      console.error(err);
      if (dict !== d) return;
      d.error = 'stt';
      toast('No se pudo transcribir: ' + (/fetch|network|Failed to/i.test(err.message) ? 'la primera vez hace falta internet para descargar el modelo de voz' : err.message));
    }
    finishDictation();
  }
  /** Audio grabado -> muestras mono a 16 kHz (lo que espera Whisper). */
  async function decodeTo16k(blob) {
    const ac = new OfflineAudioContext(1, 16000, 16000);
    const buf = await ac.decodeAudioData(await blob.arrayBuffer());
    if (buf.numberOfChannels === 1) return buf.getChannelData(0).slice();
    const a = buf.getChannelData(0), b = buf.getChannelData(1), out = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) out[i] = (a[i] + b[i]) / 2;
    return out;
  }
  // frases que Whisper suele inventar en los silencios (vienen de subtítulos de vídeos)
  const WHISPER_JUNK = /[^.!?¡¿]*(subt[ií]tulos? (realizados|por|de)|amara\.org|gracias por ver|suscr[ií]bete)[^.!?]*[.!?]*/gi;
  function cleanWhisper(s) {
    return s.replace(WHISPER_JUNK, ' ').replace(/\s+/g, ' ').trim();
  }

  /* ---- Whisper en un worker ---- */
  let sttWorker = null, sttSeq = 0;
  const sttPending = new Map();
  const stt = { ready: null, progress: null, failed: null, gpuFailed: null, last: null }; // modelo listo, descarga en curso, último error
  // WebGPU solo si el navegador lo tiene y no ha fallado ya en esta sesión
  const sttDevice = () => (prefs.sttDevice === 'webgpu' && navigator.gpu && !stt.gpuFailed ? 'webgpu' : 'wasm');
  const sttKey = () => prefs.sttModel + '/' + sttDevice();
  // Whisper usa el código de dos letras ("es", "fr"…); el noruego es "no"
  const WHISPER_LANG = (code) => { const l = String(code || 'es').split('-')[0].toLowerCase(); return l === 'nb' ? 'no' : l; };
  const STT_MODELS = { base: { label: 'Rápido', size: 80 }, small: { label: 'Preciso', size: 250 } };
  function sttGetWorker() {
    if (sttWorker) return sttWorker;
    sttWorker = new Worker('js/stt-worker.js', { type: 'module' });
    sttWorker.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'progress') stt.progress = m;
      else if (m.type === 'ready') { stt.ready = m.model + '/' + m.device; stt.progress = null; stt.failed = null; }
      else if (m.type === 'fallback') { stt.gpuFailed = m.message; stt.progress = null; }
      else if (m.type === 'error') {
        stt.progress = null;
        if (!m.id) stt.failed = m.message;
      }
      const p = m.id && sttPending.get(m.id);
      if (p) { sttPending.delete(m.id); m.type === 'result' ? p.res(m.text, m) : p.rej(new Error(m.message)); }
      if (dict && dict.engine === 'local') renderDictation();
      if (settingsOpen && settingsTab === 'mic') renderSttStatus();
    };
    sttWorker.onerror = (e) => {
      console.error('stt-worker', e);
      for (const p of sttPending.values()) p.rej(new Error(e.message || 'el motor de voz falló'));
      sttPending.clear();
      sttWorker.terminate();
      sttWorker = null;
      stt.progress = null;
      stt.failed = e.message || 'el motor de voz falló';
      if (settingsOpen && settingsTab === 'mic') renderSttStatus();
    };
    return sttWorker;
  }
  function sttWarm() {
    if (stt.ready === sttKey()) return;
    stt.failed = null;
    sttGetWorker().postMessage({ type: 'load', model: prefs.sttModel, device: sttDevice() });
  }
  function sttTranscribe(audio, lang) {
    return new Promise((res, rej) => {
      const id = ++sttSeq;
      const secs = audio.length / 16000;
      sttPending.set(id, { res: (text, m) => { stt.last = { secs, ms: m.ms, device: m.device }; res(text); }, rej });
      sttGetWorker().postMessage({ type: 'transcribe', id, model: prefs.sttModel, device: sttDevice(), audio, lang: WHISPER_LANG(lang) }, [audio.buffer]);
    });
  }
  /** ¿Está el modelo en la caché del navegador? (transformers.js usa "transformers-cache") */
  async function sttCached(model, device = sttDevice()) {
    if (stt.ready === model + '/' + device) return true;
    try {
      const c = await caches.open('transformers-cache');
      const dec = device === 'webgpu' ? 'decoder_model_merged_q4' : 'decoder_model_merged_quantized';
      return (await c.keys()).some((r) => r.url.includes('whisper-' + model) && r.url.includes(dec));
    } catch { return false; }
  }
  const pct = (p) => (p && p.total ? Math.floor((p.loaded / p.total) * 100) : 0);

  /* ---- motor de Edge ---- */
  function beginRecognition() {
    const rec = new SpeechRec();
    rec.lang = prefs.voiceLang;
    rec.continuous = true;
    rec.interimResults = true;
    dict.rec = rec;
    rec.onresult = (e) => {
      if (!dict || dict.rec !== rec) return;
      let fin = '', interim = '';
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) fin = joinText(fin, r[0].transcript);
        else interim = joinText(interim, r[0].transcript);
      }
      dict.session = fin; dict.interim = interim;
      renderDictation();
    };
    rec.onerror = (e) => {
      if (!dict || dict.rec !== rec || e.error === 'no-speech' || e.error === 'aborted') return;
      dict.error = e.error;
      const msg = {
        'not-allowed': 'Permite el acceso al micrófono para dictar',
        'service-not-allowed': 'Permite el acceso al micrófono para dictar',
        'audio-capture': 'No se encontró ningún micrófono',
        network: 'El servicio de voz de Edge no responde. Usa la transcripción «En este equipo» (☰ → Configuración)',
        'language-not-supported': 'Idioma no disponible para dictado',
      }[e.error] || 'Error de dictado: ' + e.error;
      toast(msg);
    };
    rec.onend = () => {
      if (!dict || dict.rec !== rec) return;
      // los navegadores cortan tras un silencio: seguimos escuchando hasta pulsar "Listo"
      dict.base = joinText(dict.base, dict.session);
      dict.session = '';
      if (!dict.stopping && !dict.error) {
        dict.interim = '';
        try { beginRecognition(); return; } catch { /* terminar */ }
      }
      dict.base = joinText(dict.base, dict.interim);
      dict.interim = '';
      finishDictation();
    };
    const track = dict.stream && dict.stream.getAudioTracks()[0];
    try {
      if (track && track.readyState === 'live') {
        try { rec.start(track); } catch (err) { if (err.name !== 'TypeError') throw err; rec.start(); }
      } else rec.start();
    } catch (err) { console.error(err); dict.error = 'start'; toast('No se pudo iniciar el dictado'); finishDictation(); }
  }
  function stopDictation(cancel) {
    if (!dict) return;
    if (dict.stopping) { if (cancel) { dict.cancelled = true; finishDictation(); } return; } // cancelar mientras transcribe
    dict.stopping = true;
    dict.cancelled = cancel;
    if (dict.engine === 'local') {
      if (cancel || !dict.mr) { finishDictation(); return; }
      renderDictation();
      dict.mr.stop(); // onstop -> transcribeLocal
      return;
    }
    renderDictation();
    if (!dict.rec) { finishDictation(); return; } // aún esperando el micrófono
    try { cancel ? dict.rec.abort() : dict.rec.stop(); } catch { /* ya terminado */ }
    // por si el servicio nunca responde
    dict.timer = setTimeout(() => { if (dict) { dict.base = joinText(joinText(dict.base, dict.session), dict.interim); dict.session = dict.interim = ''; finishDictation(); } }, 3000);
  }
  function finishDictation() {
    if (!dict) return;
    const d = dict;
    dict = null;
    clearTimeout(d.timer);
    clearInterval(d.tick);
    if (d.stopMeter) d.stopMeter();
    if (d.mr && d.mr.state !== 'inactive') { d.mr.onstop = null; d.mr.stop(); }
    stopStream(d.stream);
    if (!d.quick) dictEl.hidden = true;
    updateVoiceButton();
    if (d.cancelled) return;
    const text = tidySpoken(d.base);
    if (!text) { if (!d.error) toast('No se escuchó nada'); return; }
    // lo dictado después se añade en una línea nueva
    if (d.target && note.texts.includes(d.target)) setTextContent(d.target, d.target.text.replace(/\s+$/, '') + '\n' + text);
    else createTextNote(text);
  }
  function buildDictationPanel() {
    const local = dict.engine === 'local';
    dictEl.innerHTML = `
      <div class="dc-head">
        <span class="dc-pulse"></span><span class="dc-status"></span>${local ? '<span class="rc-time">0:00</span>' : ''}
        <span class="dc-mic" title="Cámbialo en ☰ → Configuración"></span>
        <select class="dc-lang" title="Idioma del dictado">${VOICE_LANGS.map(([c, n]) => `<option value="${c}">${n}</option>`).join('')}</select>
      </div>
      ${local ? `<div class="rc-meter">${'<i></i>'.repeat(REC_BARS)}</div><div class="dc-sub"></div>` : '<div class="dc-text"></div>'}
      <div class="dc-actions">
        <button class="btn ghost" data-a="cancel">Cancelar</button>
        <button class="btn primary" data-a="ok">Listo</button>
      </div>`;
    const sel = dictEl.querySelector('.dc-lang');
    sel.value = prefs.voiceLang;
    sel.addEventListener('change', () => {
      prefs.voiceLang = sel.value; savePrefs();
      // Edge: reiniciar el reconocimiento con el nuevo idioma (onend lo vuelve a abrir)
      if (dict && dict.rec && !dict.stopping) try { dict.rec.stop(); } catch { /* nada */ }
    });
    dictEl.querySelector('[data-a="cancel"]').addEventListener('click', () => stopDictation(true));
    dictEl.querySelector('[data-a="ok"]').addEventListener('click', () => stopDictation(false));
    dictEl.hidden = false;
    renderDictation();
  }
  function renderDictation() {
    if (!dict) return;
    if (dict.quick) { renderHud(); return; }
    if (dict.engine === 'local') { renderLocalDictation(dict); return; }
    dictEl.querySelector('.dc-status').textContent = dict.stopping ? 'Terminando…'
      : !dict.rec ? 'Abriendo el micrófono…'
      : dict.target ? 'Transcribiendo · se añadirá a la nota' : 'Transcribiendo…';
    dictEl.querySelector('.dc-mic').innerHTML = icon('mic') + `<span>${esc(dict.micLabel || micName(prefs.mic))}</span>`;
    dictEl.querySelector('.dc-pulse').classList.toggle('off', dict.stopping);
    const fin = tidySpoken(joinText(dict.base, dict.session));
    const box = dictEl.querySelector('.dc-text');
    box.innerHTML = fin || dict.interim
      ? `<span>${esc(fin)}</span>${dict.interim ? `<span class="interim">${fin ? ' ' : ''}${esc(dict.interim)}</span>` : ''}`
      : '<span class="ph">Habla ahora… di «punto y aparte» o «nueva línea» para saltar de línea.</span>';
    box.scrollTop = box.scrollHeight;
  }
  function renderLocalDictation(d) {
    const q = (s) => dictEl.querySelector(s);
    const transcribing = d.phase === 'transcribing';
    q('.dc-status').textContent = transcribing ? 'Convirtiendo a texto…'
      : d.phase === 'opening' ? 'Abriendo el micrófono…'
      : d.stopping ? 'Terminando…'
      : d.target ? 'Escuchando · se añadirá a la nota' : 'Escuchando…';
    q('.dc-pulse').classList.toggle('off', d.phase !== 'listening' || d.stopping);
    q('.dc-pulse').classList.toggle('busy', transcribing);
    q('.dc-mic').innerHTML = icon('mic') + `<span>${esc(d.micLabel || micName(prefs.mic))}</span>`;
    q('.rc-meter').classList.toggle('dim', transcribing);
    const ok = q('[data-a="ok"]');
    ok.disabled = d.stopping;
    let sub;
    if (stt.progress && stt.ready !== sttKey()) {
      sub = `Descargando el modelo de voz (solo la primera vez)… ${pct(stt.progress)} % de ${Math.round(stt.progress.total / 1e6)} MB`;
    } else if (transcribing) {
      sub = stt.ready === sttKey() ? 'Transcribiendo en este equipo…' : 'Preparando el modelo de voz…';
    } else {
      sub = 'Habla con calma; al pulsar <b>Listo</b> se convierte en texto. Di «punto y aparte» para saltar de línea.';
    }
    q('.dc-sub').innerHTML = sub;
    renderDictTime(d);
  }
  function renderDictTime(d) {
    if (d.quick) { renderHud(); return; }
    const el = dictEl.querySelector('.rc-time');
    if (!el || !d.t0) return;
    const end = d.phase === 'listening' && !d.stopping ? performance.now() : (d.tStop ||= performance.now());
    el.textContent = fmtDur((end - d.t0) / 1000);
  }
  /** Barras del medidor de nivel del panel inferior (últimos valores a la derecha). */
  function drawMeter(lv) {
    const cur = recState || dict;
    if (cur && cur.quick) { hudLevels(lv); return; }
    const bars = dictEl.querySelectorAll('.rc-meter i');
    for (let i = 0; i < bars.length; i++) bars[i].style.height = Math.max(4, (lv[lv.length - bars.length + i] || 0) * 100) + '%';
  }

  /*
   * Mantener pulsado (botón de la barra, tecla o botón de la tablet): graba mientras se
   * mantiene y al soltar crea la nota. Un toque corto abre el panel de siempre.
   */
  const HOLD_TAP_MS = 350;
  const hudEl = $('#voiceHud');
  let voicePress = null; // { kind, t0 }
  const voiceActive = (kind) => (kind === 'record' ? recState : dict);
  function voiceDown(kind) {
    const cur = voiceActive(kind);
    if (cur) { // ya en marcha (panel abierto): esta pulsación la termina
      voicePress = null;
      if (!cur.stopping) kind === 'record' ? stopRecording(false) : stopDictation(false);
      return;
    }
    voicePress = { kind, t0: performance.now() };
    if (kind === 'record') startRecording(true); else startDictation(null, true);
    if (!voiceActive(kind)) voicePress = null; // no pudo empezar
  }
  function voiceUp(kind) {
    const p = voicePress;
    if (!p || p.kind !== kind) return;
    voicePress = null;
    const cur = voiceActive(kind);
    if (!cur || !cur.quick || cur.stopping) return;
    if (performance.now() - p.t0 < HOLD_TAP_MS) {
      // toque corto: seguir con el panel para hablar sin mantener pulsado
      cur.quick = false;
      renderHud();
      if (kind === 'record') { buildRecordPanel(); } else { buildDictationPanel(); }
      updateVoiceButton();
    } else if (kind === 'record') stopRecording(false);
    else stopDictation(false);
  }
  function bindHoldButton(btn, kind) {
    let pid = null;
    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      pid = e.pointerId;
      btn.setPointerCapture(pid);
      voiceDown(kind);
    });
    const up = (e) => { if (e.pointerId !== pid) return; pid = null; voiceUp(kind); };
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Indicador junto al botón mientras se graba/transcribe en modo "mantener pulsado". */
  function renderHud() {
    const cur = recState || dict;
    const kind = recState ? 'record' : 'dictate';
    for (const b of toolbar.querySelectorAll('[data-act="record"], [data-act="dictate"]')) {
      const on = !!(cur && cur.quick && b.dataset.act === kind);
      b.classList.toggle('holding', on && !(dict && dict.phase === 'transcribing'));
      b.classList.toggle('busy', on && !!(dict && dict.phase === 'transcribing'));
    }
    if (!cur || !cur.quick) { hudEl.hidden = true; return; }
    const btn = toolbar.querySelector(`[data-act="${kind}"]`);
    if (hudEl.hidden || hudEl.dataset.kind !== kind) {
      hudEl.dataset.kind = kind;
      hudEl.innerHTML = '<span class="vh-dot"></span><span class="vh-time"></span><span class="vh-lv">' + '<i></i>'.repeat(7) + '</span><span class="vh-txt"></span>';
      hudEl.hidden = false;
      const br = btn.getBoundingClientRect();
      hudEl.style.left = toolbar.getBoundingClientRect().right + 10 + 'px';
      hudEl.style.top = br.top + br.height / 2 + 'px';
    }
    const transcribing = dict && dict.phase === 'transcribing';
    hudEl.classList.toggle('busy', !!transcribing);
    let time = '', txt;
    if (transcribing) {
      txt = stt.progress && stt.ready !== sttKey() ? `Descargando el modelo de voz… ${pct(stt.progress)} %` : 'Convirtiendo a texto…';
    } else if (!cur.t0) txt = 'Abriendo el micrófono…';
    else if (cur.stopping) txt = 'Guardando…';
    else {
      time = fmtDur((performance.now() - cur.t0) / 1000);
      txt = kind === 'record' ? 'Suelta para guardar' : 'Suelta para transcribir';
    }
    hudEl.querySelector('.vh-time').textContent = time;
    hudEl.querySelector('.vh-txt').textContent = txt;
  }
  function hudLevels(lv) {
    const bars = hudEl.querySelectorAll('.vh-lv i');
    for (let i = 0; i < bars.length; i++) bars[i].style.height = Math.max(12, (lv[lv.length - bars.length + i] || 0) * 100) + '%';
    const btn = toolbar.querySelector('.tbtn.holding');
    if (btn) btn.style.setProperty('--lv', (lv[lv.length - 1] || 0).toFixed(3));
  }
  function updateVoiceButton() {
    const r = toolbar.querySelector('[data-act="record"]');
    if (r) {
      r.classList.toggle('rec', !!recState && !recState.quick);
      r.title = recState ? 'Terminar la grabación' : `Nota de voz${keyHint('voice.record')} — mantén pulsado mientras hablas, o toca para abrir el panel`;
    }
    const d = toolbar.querySelector('[data-act="dictate"]');
    if (d) {
      d.classList.toggle('rec', !!dict && !dict.quick);
      d.title = dict ? 'Terminar la transcripción' : `Transcribir voz a texto${keyHint('voice.dictate')} — mantén pulsado mientras hablas, o toca para abrir el panel`;
    }
    if (r && d) renderHud();
  }

  /* ============================ micrófono ============================ */
  let micDevices = [];   // entradas de audio conocidas (con nombre si hay permiso)
  const stopStream = (s) => { if (s) for (const tr of s.getTracks()) tr.stop(); };
  const trackLabel = (s) => { const tr = s && s.getAudioTracks()[0]; return (tr && tr.label) || ''; };
  const micConstraints = (id) => ({
    audio: {
      ...(id ? { deviceId: { exact: id } } : {}),
      echoCancellation: prefs.micClean, noiseSuppression: prefs.micClean, autoGainControl: prefs.micClean,
    },
  });
  /** Abre el micrófono elegido; si ya no está conectado, avisa y usa el predeterminado. */
  async function getMicStream(id = prefs.mic) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error('sin micrófono'), { name: 'NotSupportedError' });
    try {
      const s = await navigator.mediaDevices.getUserMedia(micConstraints(id));
      refreshMicDevices();
      return s;
    } catch (err) {
      if (!id || (err.name !== 'OverconstrainedError' && err.name !== 'NotFoundError')) throw err;
      toast('El micrófono elegido no está conectado: se usa el predeterminado');
      return getMicStream('');
    }
  }
  function micErrorMsg(err) {
    return {
      NotAllowedError: 'Permite el acceso al micrófono (icono del candado en la barra de Edge)',
      SecurityError: 'Permite el acceso al micrófono',
      NotFoundError: 'No se encontró ningún micrófono',
      NotReadableError: 'El micrófono está ocupado por otra aplicación',
      NotSupportedError: 'Este navegador no permite usar el micrófono',
    }[err && err.name] || 'No se pudo abrir el micrófono';
  }
  async function refreshMicDevices() {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      micDevices = all.filter((d) => d.kind === 'audioinput');
    } catch { micDevices = []; }
    if (settingsOpen && settingsTab === 'mic') renderMicOptions();
  }
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', refreshMicDevices);
  /** Nombre legible del micrófono (Windows antepone "Predeterminado - " al dispositivo por defecto). */
  function micName(id) {
    if (!id) {
      const def = micDevices.find((d) => d.deviceId === 'default');
      const name = def && def.label.replace(/^(Predeterminado|Default)\s*-\s*/i, '');
      return name ? 'Predeterminado: ' + name : 'Micrófono predeterminado';
    }
    const d = micDevices.find((x) => x.deviceId === id);
    return d && d.label ? d.label : 'Micrófono elegido';
  }
  /** Medidor de nivel (0–1) en vivo de un stream; devuelve la función para pararlo. */
  function createMeter(stream, cb) {
    let ac;
    try { ac = new AudioContext(); } catch { return () => {}; }
    const an = ac.createAnalyser();
    an.fftSize = 1024;
    ac.createMediaStreamSource(stream).connect(an);
    const buf = new Float32Array(an.fftSize);
    let alive = true, raf = 0;
    const tick = () => {
      if (!alive) return;
      an.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const db = 20 * Math.log10(Math.sqrt(sum / buf.length) + 1e-8);
      cb(clamp((db + 58) / 52, 0, 1));
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => { alive = false; cancelAnimationFrame(raf); ac.close().catch(() => {}); };
  }

  /* ============================ notas de voz (grabación) ============================ */
  let recState = null;
  const REC_BARS = 48;

  function toggleRecording() { if (recState) stopRecording(false); else startRecording(); }

  /** quick: grabación "mientras se mantiene pulsado" (sin panel, solo la animación del botón). */
  async function startRecording(quick = false) {
    if (recState) return;
    if (dict) { toast('Termina primero la transcripción'); return; }
    if (!window.MediaRecorder) { toast('Este navegador no puede grabar audio'); return; }
    if (placing) dropPlacing();
    if (aiming) finishAim(true);
    closeFlyout();
    if (menuOpen) toggleMenu(false);
    const r = recState = { quick, stream: null, mr: null, chunks: [], levels: [], t0: 0, dur: 0, stopMeter: null, timer: 0, stopping: false, cancelled: false };
    if (!quick) buildRecordPanel();
    updateVoiceButton();
    try {
      r.stream = await getMicStream();
    } catch (err) {
      if (recState === r) { toast(micErrorMsg(err)); r.cancelled = true; finishRecording(r); }
      return;
    }
    if (recState !== r || r.stopping) { stopStream(r.stream); if (recState === r) finishRecording(r); return; }
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported(m));
    r.mr = new MediaRecorder(r.stream, mime ? { mimeType: mime, audioBitsPerSecond: 64000 } : undefined);
    r.mr.ondataavailable = (e) => { if (e.data && e.data.size) r.chunks.push(e.data); };
    r.mr.onstop = () => finishRecording(r);
    r.mr.start(1000);
    r.t0 = performance.now();
    r.stopMeter = createMeter(r.stream, (lv) => { r.levels.push(lv); renderRecordMeter(r); });
    r.timer = setInterval(() => renderRecordTime(r), 200);
    renderRecordPanel(r);
  }
  function stopRecording(cancel) {
    const r = recState;
    if (!r || r.stopping) return;
    r.stopping = true;
    r.cancelled = cancel;
    r.dur = r.t0 ? (performance.now() - r.t0) / 1000 : 0;
    renderRecordPanel(r);
    if (r.mr && r.mr.state !== 'inactive') r.mr.stop();
    else finishRecording(r); // aún esperando el micrófono: startRecording cerrará el stream
  }
  function finishRecording(r) {
    if (recState !== r) return;
    recState = null;
    clearInterval(r.timer);
    if (r.stopMeter) r.stopMeter();
    stopStream(r.stream);
    if (!r.quick) dictEl.hidden = true;
    updateVoiceButton();
    if (r.cancelled || !r.chunks.length) return;
    if (r.dur < 0.5) { toast('La grabación es demasiado corta'); return; }
    const blob = new Blob(r.chunks, { type: (r.mr && r.mr.mimeType) || 'audio/webm' });
    const t = createTextNote('', { kind: 'audio', dur: r.dur, peaks: peaksOf(r.levels) });
    t.mw = t.fs * 13;
    Store.putAudio({ id: t.id, noteId: note.id, blob }).catch((e) => { console.error(e); toast('No se pudo guardar el audio'); });
  }
  /** Reduce los niveles grabados a AUDIO_BARS barras (1–10) para dibujar la forma de onda. */
  function peaksOf(levels) {
    if (!levels.length) return Array(AUDIO_BARS).fill(3);
    const out = [];
    for (let i = 0; i < AUDIO_BARS; i++) {
      const a = Math.floor((i * levels.length) / AUDIO_BARS), b = Math.max(a + 1, Math.floor(((i + 1) * levels.length) / AUDIO_BARS));
      let m = 0;
      for (let k = a; k < b && k < levels.length; k++) m = Math.max(m, levels[k]);
      out.push(m);
    }
    const top = Math.max(...out, 0.05);
    return out.map((v) => Math.max(1, Math.round((v / top) * 10)));
  }
  function buildRecordPanel() {
    dictEl.innerHTML = `
      <div class="dc-head">
        <span class="dc-pulse"></span><span class="dc-status"></span><span class="rc-time">0:00</span>
        <span class="dc-mic" title="Cámbialo en ☰ → Configuración"></span>
      </div>
      <div class="rc-meter">${'<i></i>'.repeat(REC_BARS)}</div>
      <div class="dc-actions">
        <button class="btn ghost" data-a="cancel">Cancelar</button>
        <button class="btn primary" data-a="ok">Listo</button>
      </div>`;
    dictEl.querySelector('[data-a="cancel"]').addEventListener('click', () => stopRecording(true));
    dictEl.querySelector('[data-a="ok"]').addEventListener('click', () => stopRecording(false));
    dictEl.hidden = false;
    renderRecordPanel(recState);
  }
  function renderRecordPanel(r) {
    if (!r || recState !== r) return;
    if (r.quick) { renderHud(); return; }
    dictEl.querySelector('.dc-status').textContent = r.stopping ? 'Guardando…' : r.t0 ? 'Grabando nota de voz' : 'Abriendo el micrófono…';
    dictEl.querySelector('.dc-pulse').classList.toggle('off', r.stopping || !r.t0);
    dictEl.querySelector('.dc-mic').innerHTML = icon('mic') + `<span>${esc(trackLabel(r.stream) || micName(prefs.mic))}</span>`;
    renderRecordTime(r);
  }
  function renderRecordTime(r) {
    if (recState !== r) return;
    if (r.quick) { renderHud(); return; }
    dictEl.querySelector('.rc-time').textContent = fmtDur(r.stopping ? r.dur : r.t0 ? (performance.now() - r.t0) / 1000 : 0);
  }
  function renderRecordMeter(r) {
    if (recState === r && !r.stopping) drawMeter(r.levels);
  }

  /* ---- reproducción ---- */
  let player = null; // { t, audio, url, raf }
  async function toggleAudio(t) {
    if (player && player.t === t) {
      if (player.audio.paused) player.audio.play().catch(() => {}); else player.audio.pause();
      return;
    }
    stopAudio();
    let rec = null;
    try { rec = await Store.getAudio(t.id); } catch { /* sin audio */ }
    if (!rec || !rec.blob) { toast('No se encontró el audio de esta nota'); return; }
    const url = URL.createObjectURL(rec.blob);
    const audio = new Audio(url);
    const p = player = { t, audio, url, raf: 0 };
    const tick = () => { if (player !== p) return; renderPlayer(); p.raf = requestAnimationFrame(tick); };
    audio.addEventListener('play', () => { cancelAnimationFrame(p.raf); tick(); });
    audio.addEventListener('pause', () => { cancelAnimationFrame(p.raf); renderPlayer(); });
    audio.addEventListener('ended', () => { if (player === p) stopAudio(); });
    audio.play().catch((e) => { console.error(e); toast('No se pudo reproducir el audio'); stopAudio(); });
  }
  function stopAudio() {
    const p = player;
    if (!p) return;
    player = null;
    cancelAnimationFrame(p.raf);
    p.audio.pause();
    URL.revokeObjectURL(p.url);
    renderPlayer(p.t);
  }
  /** Pinta el estado de reproducción (botón, barras recorridas y tiempo) de una nota de voz. */
  function renderPlayer(t = player && player.t) {
    const el = t && textEls.get(t.id);
    if (!el) return;
    const active = player && player.t === t;
    const playing = active && !player.audio.paused;
    const cur = active ? player.audio.currentTime : 0;
    const prog = active && t.dur ? clamp(cur / t.dur, 0, 1) : 0;
    const btn = el.querySelector('.an-play');
    if (btn.dataset.state !== String(playing)) {
      btn.dataset.state = String(playing);
      btn.innerHTML = icon(playing ? 'pause' : 'play');
      btn.title = playing ? 'Pausar' : 'Reproducir';
    }
    const bars = el.querySelectorAll('.an-wave i');
    bars.forEach((b, i) => b.classList.toggle('on', active && (i + 0.5) / bars.length <= prog));
    el.querySelector('.an-time').textContent = active ? fmtDur(cur) + ' / ' + fmtDur(t.dur) : fmtDur(t.dur);
  }

  /* ============================ panel de capas ============================ */
  let layersOpen = false, layersTimer = 0, renamingLayer = false;
  function buildLayersPanel() {
    layersEl.innerHTML = `
      <div class="layers-tab panel" title="Capas">${icon('layers')}<div class="bars"></div><span class="count"></span><span class="tcount" hidden></span></div>
      <div class="layers-body panel">
        <div class="lb-head"><span>Capas</span><button class="ibtn" data-act="add" title="Nueva capa de dibujo">${icon('plus')}</button></div>
        <div class="lb-section"><span>Notas de texto y voz</span><span class="lb-sbtns">
          <button class="ibtn" data-act="trec" title="Grabar nota de voz">${icon('mic')}</button>
          <button class="ibtn" data-act="tvoice" title="Transcribir voz a texto">${icon('transcribe')}</button>
        </span></div>
        <div class="lb-texts"></div>
        <div class="lb-section"><span>Dibujo</span></div>
        <div class="lb-list"></div>
        <div class="lb-foot">
          <div class="fly-row"><span class="fly-label">Opacidad de la capa</span><span class="val" data-out="lop"></span></div>
          <input type="range" class="range" data-k="lop" min="0" max="100">
          <div class="lb-actions">
            <button class="ibtn" data-act="up" title="Subir capa">${icon('up')}</button>
            <button class="ibtn" data-act="down" title="Bajar capa">${icon('down')}</button>
            <button class="ibtn" data-act="clear" title="Vaciar capa">${icon('broom')}</button>
            <button class="ibtn" data-act="del" title="Eliminar capa">${icon('trash')}</button>
          </div>
        </div>
        <div class="lb-section"><span>Imágenes · debajo del dibujo</span><button class="ibtn" data-act="addimg" title="Agregar imagen">${icon('plus')}</button></div>
        <div class="lb-imgs"></div>
      </div>`;
    layersEl.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') { clearTimeout(layersTimer); setLayersOpen(true); } });
    layersEl.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'touch') return;
      clearTimeout(layersTimer);
      layersTimer = setTimeout(() => { if (!renamingLayer) setLayersOpen(false); }, 380);
    });
    layersEl.querySelector('.layers-tab').addEventListener('click', () => setLayersOpen(true));
    const body = layersEl.querySelector('.layers-body');
    body.querySelector('[data-act="add"]').addEventListener('click', addLayer);
    body.querySelector('[data-act="tvoice"]').addEventListener('click', () => { setLayersOpen(false); startDictation(null); });
    body.querySelector('[data-act="trec"]').addEventListener('click', () => { setLayersOpen(false); startRecording(); });
    body.querySelector('[data-act="addimg"]').addEventListener('click', pickImage);
    body.querySelector('.lb-imgs').addEventListener('click', (e) => {
      const row = e.target.closest('.irow');
      const im = row && note.images.find((x) => x.id === row.dataset.id);
      if (!im) return;
      if (e.target.closest('.ieye')) {
        const before = imgState(im);
        im.visible = !im.visible;
        if (!im.visible && selectedImage === im) selectImage(null);
        requestRender();
        commitImgState(im, before);
      } else if (e.target.closest('.idel')) deleteImage(im);
      else {
        // seleccionar para moverla, redimensionarla o cambiar su opacidad
        if (!im.visible) { const before = imgState(im); im.visible = true; commitImgState(im, before); requestRender(); }
        goToImage(im);
        selectImage(selectedImage === im ? null : im);
      }
    });
    body.querySelector('.lb-texts').addEventListener('click', (e) => {
      const row = e.target.closest('.trow');
      if (!row) return;
      const t = textById(row.dataset.id);
      if (!t) return;
      if (e.target.closest('.teye')) {
        t.visible = !t.visible;
        if (!t.visible && selectedText === t) setSelectedText(null);
        renderTexts(); renderLayersPanel(); scheduleSave(true);
      } else if (e.target.closest('.tdel')) deleteText(t);
      else goToText(t);
    });
    body.querySelector('[data-act="up"]').addEventListener('click', () => moveLayer(1));
    body.querySelector('[data-act="down"]').addEventListener('click', () => moveLayer(-1));
    body.querySelector('[data-act="clear"]').addEventListener('click', clearLayer);
    body.querySelector('[data-act="del"]').addEventListener('click', () => deleteLayer(activeLayer()));
    const lop = body.querySelector('[data-k="lop"]');
    lop.addEventListener('input', () => {
      const l = activeLayer();
      l.opacity = +lop.value / 100;
      layerCanvases.get(l.id).style.opacity = l.opacity;
      body.querySelector('[data-out="lop"]').textContent = lop.value + '%';
      setRangeFill(lop);
      scheduleSave(true);
    });
    const list = body.querySelector('.lb-list');
    list.addEventListener('click', (e) => {
      const row = e.target.closest('.layer');
      if (!row) return;
      const l = note.layers.find((x) => x.id === row.dataset.id);
      if (!l) return;
      if (e.target.closest('.eye')) {
        l.visible = !l.visible;
        syncLayerCanvases(); requestRender(); scheduleSave(true);
      } else if (e.target.closest('.ldel')) {
        deleteLayer(l); return;
      } else if (!e.target.closest('input')) {
        note.activeLayerId = l.id; scheduleSave(false);
      }
      renderLayersPanel();
    });
    list.addEventListener('dblclick', (e) => {
      const name = e.target.closest('.lname');
      if (!name) return;
      const l = note.layers.find((x) => x.id === name.closest('.layer').dataset.id);
      inlineRename(name, l.name, (v) => { l.name = v; scheduleSave(true); renderLayersPanel(); }, (on) => { renamingLayer = on; });
    });
  }
  function setLayersOpen(open) {
    if (layersOpen === open) return;
    layersOpen = open;
    layersEl.classList.toggle('open', open);
    if (open) { renderLayersPanel(); }
  }
  function renderLayersPanel() {
    if (!note) return;
    const active = activeLayer();
    // pestaña plegada
    const bars = layersEl.querySelector('.layers-tab .bars');
    bars.innerHTML = note.layers.slice(-8).map((l) => `<i class="${l === active ? 'on' : ''} ${l.visible ? '' : 'off'}"></i>`).join('');
    layersEl.querySelector('.layers-tab .count').textContent = note.layers.length;
    const texts = note.texts.filter((t) => !t._placing);
    const tcount = layersEl.querySelector('.layers-tab .tcount');
    tcount.hidden = !texts.length;
    tcount.innerHTML = icon('type') + texts.length;
    // notas de texto (más recientes arriba: se dibujan por encima de todo)
    layersEl.querySelector('.lb-texts').innerHTML = texts.length ? texts.slice().reverse().map((t) => `
      <div class="trow ${t.visible ? '' : 'off'}" data-id="${t.id}" title="Ir a la nota">
        <button class="ibtn teye" title="${t.visible ? 'Ocultar' : 'Mostrar'}">${icon(t.visible ? 'eye' : 'eyeOff')}</button>
        <span class="tchip">${icon(isAudio(t) ? 'mic' : 'type')}</span>
        <span class="tsnip">${isAudio(t) ? 'Nota de voz · ' + fmtDur(t.dur) : esc(t.text.replace(/\s+/g, ' '))}</span>
        <button class="ibtn tdel" title="Eliminar nota">${icon('trash')}</button>
      </div>`).join('')
      : '<div class="lb-hint">Graba una nota de voz o transcribe lo que digas.</div>';
    // lista de capas de dibujo
    const list = layersEl.querySelector('.lb-list');
    list.innerHTML = note.layers.slice().reverse().map((l) => `
      <div class="layer ${l === active ? 'active' : ''} ${l.visible ? '' : 'hidden-layer'}" data-id="${l.id}">
        <button class="ibtn eye" title="${l.visible ? 'Ocultar' : 'Mostrar'}">${icon(l.visible ? 'eye' : 'eyeOff')}</button>
        <canvas class="lthumb"></canvas>
        <span class="lname" title="Doble clic para renombrar">${esc(l.name)}</span>
        <button class="ibtn ldel" title="Eliminar capa" ${note.layers.length < 2 ? 'disabled' : ''}>${icon('trash')}</button>
      </div>`).join('');
    // imágenes (la de arriba de la lista se dibuja encima de las demás)
    const imgs = layersEl.querySelector('.lb-imgs');
    imgs.innerHTML = note.images.length ? note.images.slice().reverse().map((im) => `
      <div class="layer irow ${im === selectedImage ? 'active' : ''} ${im.visible ? '' : 'hidden-layer'}" data-id="${im.id}" title="Tocar para mover, redimensionar o cambiar la opacidad">
        <button class="ibtn ieye" title="${im.visible ? 'Ocultar' : 'Mostrar'}">${icon(im.visible ? 'eye' : 'eyeOff')}</button>
        <canvas class="lthumb ithumb"></canvas>
        <span class="lname">${esc(im.name)}<small>${Math.round(im.opacity * 100)} %</small></span>
        <button class="ibtn ldel idel" title="Eliminar imagen">${icon('trash')}</button>
      </div>`).join('')
      : '<div class="lb-hint">Agrega una imagen para usarla como lienzo o referencia.</div>';
    for (const c of imgs.querySelectorAll('.ithumb')) {
      const im = note.images.find((x) => x.id === c.closest('.irow').dataset.id), d = dpr();
      c.width = 46 * d; c.height = 32 * d;
      const cached = im && imgCache.get(im.id);
      if (!cached || !cached.bmp) { if (im && !cached) loadImage(im.id); continue; }
      const k = Math.min((46 * d) / cached.bmp.width, (32 * d) / cached.bmp.height);
      const w = cached.bmp.width * k, h = cached.bmp.height * k;
      c.getContext('2d').drawImage(cached.bmp, (46 * d - w) / 2, (32 * d - h) / 2, w, h);
    }
    const body = layersEl.querySelector('.layers-body');
    const lop = body.querySelector('[data-k="lop"]');
    lop.value = Math.round(active.opacity * 100);
    body.querySelector('[data-out="lop"]').textContent = lop.value + '%';
    setRangeFill(lop);
    const idx = note.layers.indexOf(active);
    body.querySelector('[data-act="up"]').disabled = idx >= note.layers.length - 1;
    body.querySelector('[data-act="down"]').disabled = idx <= 0;
    body.querySelector('[data-act="del"]').disabled = note.layers.length < 2;
    body.querySelector('[data-act="clear"]').disabled = !active.strokes.length;
    if (layersOpen) drawLayerThumbs();
  }
  let thumbsTimer = 0;
  function scheduleLayerThumbs() { clearTimeout(thumbsTimer); thumbsTimer = setTimeout(drawLayerThumbs, 250); }
  function drawLayerThumbs() {
    if (!layersOpen || !note) return;
    const b = contentBounds(note, false);
    const d = dpr();
    for (const c of layersEl.querySelectorAll('.lb-list .lthumb')) {
      const l = note.layers.find((x) => x.id === c.closest('.layer').dataset.id);
      const W = 46, H = 32;
      c.width = W * d; c.height = H * d;
      if (!l || !b) continue;
      const ctx = c.getContext('2d');
      drawStrokes(ctx, l.strokes, fitView(b, W, H, 3), W, H, d);
    }
  }
  function nextLayerName() {
    let n = note.layers.length + 1;
    const re = new RegExp('^' + tr('Capa') + ' (\\d+)$');
    for (const l of note.layers) { const m = re.exec(l.name); if (m) n = Math.max(n, +m[1] + 1); }
    return tr('Capa') + ' ' + n;
  }
  function addLayer() {
    const layer = makeLayer(nextLayerName());
    const index = note.layers.indexOf(activeLayer()) + 1;
    note.layers.splice(index, 0, layer);
    note.activeLayerId = layer.id;
    pushHistory({ type: 'addLayer', layer, index });
    syncLayerCanvases(); renderLayersPanel(); requestRender(); scheduleSave(true);
  }
  function deleteLayer(layer) {
    if (note.layers.length < 2) { toast('Debe quedar al menos una capa'); return; }
    const index = note.layers.indexOf(layer);
    detachLayer(layer);
    pushHistory({ type: 'deleteLayer', layer, index });
    syncLayerCanvases(); renderLayersPanel(); requestRender(); scheduleSave(true);
    toast(`"${layer.name}" eliminada · Ctrl+Z para deshacer`);
  }
  function clearLayer() {
    const layer = activeLayer();
    if (!layer.strokes.length) return;
    pushHistory({ type: 'clear', layer, strokes: layer.strokes.slice() });
    layer.strokes = [];
    renderLayersPanel(); requestLayer(layer); scheduleSave(true);
    toast('Capa vaciada · Ctrl+Z para deshacer');
  }
  function moveLayer(dir) {
    const layer = activeLayer();
    const from = note.layers.indexOf(layer), to = from + dir;
    if (to < 0 || to >= note.layers.length) return;
    note.layers.splice(from, 1);
    note.layers.splice(to, 0, layer);
    pushHistory({ type: 'moveLayer', layer, from, to });
    syncLayerCanvases(); renderLayersPanel(); scheduleSave(true);
  }

  /* ============================ renombrar en línea ============================ */
  function inlineRename(el, value, commit, onState) {
    const input = document.createElement('input');
    input.className = 'rename';
    input.value = value;
    el.replaceWith(input);
    onState && onState(true);
    input.focus(); input.select();
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      onState && onState(false);
      const v = input.value.trim();
      if (ok && v && v !== value) commit(v);
      else input.replaceWith(el);
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('click', (e) => e.stopPropagation());
  }

  /* ============================ menú y lista de notas ============================ */
  let menuOpen = false;
  function buildMenu() {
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
  function updateMenuKeys() {
    for (const k of menuEl.querySelectorAll('kbd[data-key]')) {
      const c = (prefs.keys[k.dataset.key] || [])[0];
      k.textContent = c ? comboLabel(c) : '';
    }
  }
  function updateMenuSegs() {
    for (const seg of menuEl.querySelectorAll('.seg[data-pref]')) {
      for (const b of seg.querySelectorAll('button')) b.classList.toggle('on', prefs[seg.dataset.pref] === b.dataset.v);
    }
  }
  async function toggleMenu(open) {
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
  function relTime(t) {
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
  const searchCache = new Map(); // id → { updated, texts: [{ id, text }] }
  let searchLoading = null;
  const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); // sin tildes ni mayúsculas
  function ensureSearchIndex() {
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
  function snippet(text, fq, len) {
    const i = fold(text).indexOf(fq);
    const a = Math.max(0, i - 30), b = Math.min(text.length, i + len + 50);
    return (a > 0 ? '…' : '') + esc(text.slice(a, i)) + '<mark>' + esc(text.slice(i, i + len)) + '</mark>' + esc(text.slice(i + len, b)) + (b < text.length ? '…' : '');
  }
  function renderNotesList() {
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
  async function openSearchHit(noteId, textId) {
    toggleMenu(false);
    if (noteId !== note.id && !(await openNote(noteId))) return;
    const t = textById(textId);
    if (t) goToText(t);
  }

  /* ---- operaciones de notas ---- */
  /** Cierra lo pendiente de la nota actual antes de cambiar de nota. */
  function leaveNote() {
    if (placing) dropPlacing();
    if (aiming) finishAim(true);
    if (dict) stopDictation(true);
    if (recState) stopRecording(true);
    stopAudio();
    if (document.activeElement && document.activeElement.isContentEditable) document.activeElement.blur();
  }
  function setNote(n) {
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
    prefs.lastNoteId = n.id; savePrefs();
    requestRender();
    if (menuOpen) renderNotesList();
  }
  async function newNote() {
    leaveNote();
    await saveNow();
    setNote(createNote());
  }
  async function openNote(id) {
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
  async function renameNote(id, name) {
    if (id === note.id) { note.name = name; updateTitle(); note.dirty = true; await saveNow(); }
    else {
      const m = metaCache.find((x) => x.id === id);
      const data = await Store.getData(id);
      if (m && data) { m.name = name; await Store.put(m, data); }
    }
    renderNotesList();
  }
  async function removeNote(id) {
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
  function updateTitle() { titleEl.textContent = note.name; document.title = note.name + ' — Peniwiser'; }
  titleEl.addEventListener('click', () => {
    if (titleEl.isContentEditable) return;
    titleEl.contentEditable = 'true';
    titleEl.focus();
    const r = document.createRange(); r.selectNodeContents(titleEl);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  });
  const commitTitle = (ok) => {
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

  /* ---- exportar / copias ---- */
  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const blobToDataURL = (blob) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
  const safeName = (s) => s.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'nota';
  /** Encuadre común de las exportaciones: contenido visible + margen, a 2× el zoom actual. */
  function exportFrame(n, maxSide = 8192) {
    const b = contentBounds(n);
    if (!b) return null;
    const pad = 48, bw = b[2] - b[0], bh = b[3] - b[1];
    const s = Math.min(view.scale * 2, (maxSide - 2 * pad) / Math.max(bw, bh, 1e-300));
    return { b, s, W: Math.max(1, Math.ceil(bw * s + 2 * pad)), H: Math.max(1, Math.ceil(bh * s + 2 * pad)), v: { scale: s, x: pad - b[0] * s, y: pad - b[1] * s } };
  }
  async function renderExport() {
    await loadAllImages(note);
    const f = exportFrame(note);
    if (!f) { toast('La nota está vacía'); return null; }
    const c = document.createElement('canvas');
    c.width = f.W; c.height = f.H;
    composeNote(note, c.getContext('2d'), f.v, f.W, f.H, colors.board);
    return c;
  }
  async function exportPNG() {
    const c = await renderExport();
    if (c) c.toBlob((blob) => blob ? download(blob, safeName(note.name) + '.png') : toast('No se pudo exportar'), 'image/png');
  }

  /* ---- PDF: una página del tamaño del contenido con la imagen en alta resolución ---- */
  function pdfFromJpeg(jpeg, W, H, title) {
    // la imagen está a 2×: la página mide lo que se ve a 1× (1 px = 0,75 pt), como mucho 200 pulgadas
    const k = Math.min(0.375, 14400 / W, 14400 / H), pw = +(W * k).toFixed(2), ph = +(H * k).toFixed(2);
    const enc = new TextEncoder(), parts = [], offsets = [];
    let len = 0;
    const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
    const obj = (i, body) => { offsets[i] = len; put(`${i} 0 obj\n${body}\nendobj\n`); };
    // título en UTF-16BE (admite tildes y eñes)
    let hex = 'FEFF';
    for (const ch of title) { const c = ch.charCodeAt(0); hex += c.toString(16).padStart(4, '0').toUpperCase(); }
    put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
    obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
    offsets[4] = len;
    put(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
    put(jpeg);
    put('\nendstream\nendobj\n');
    const content = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
    obj(5, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    obj(6, `<< /Title <${hex}> /Producer (Peniwiser) >>`);
    const xref = len;
    let x = 'xref\n0 7\n0000000000 65535 f \n';
    for (let i = 1; i <= 6; i++) x += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    put(x + `trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }
  async function exportPDF() {
    const c = await renderExport();
    if (!c) return;
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
    if (!blob) { toast('No se pudo exportar'); return; }
    download(pdfFromJpeg(new Uint8Array(await blob.arrayBuffer()), c.width, c.height, note.name), safeName(note.name) + '.pdf');
  }

  /* ---- SVG vectorial ---- */
  const n2 = (v) => +v.toFixed(2);
  const circleD = (x, y, r) => `M${n2(x + r)} ${n2(y)}A${n2(r)} ${n2(r)} 0 1 1 ${n2(x - r)} ${n2(y)}A${n2(r)} ${n2(r)} 0 1 1 ${n2(x + r)} ${n2(y)}Z`;
  /** Trazado SVG de un trazo: repite su construcción sobre un objeto que imita a Path2D. */
  function strokeD(st, v) {
    const s = v.scale, ox = st.ox * s + v.x, oy = st.oy * s + v.y;
    const X = (x) => n2(ox + x * s), Y = (y) => n2(oy + y * s);
    const rec = {
      d: '',
      moveTo(x, y) { this.d += `M${X(x)} ${Y(y)}`; },
      lineTo(x, y) { this.d += `L${X(x)} ${Y(y)}`; },
      arc(x, y, r) { this.d = this.d.replace(/M[^MLAZ]*$/, '') + circleD(ox + x * s, oy + y * s, r * s); }, // siempre círculos completos
      closePath() { this.d += 'Z'; },
    };
    buildStroke(st, true, rec);
    return rec.d;
  }
  /** Contexto 2D mínimo que escribe SVG: para reutilizar drawTexts (notas, flechas, audios). */
  function svgContext(out) {
    const m = document.createElement('canvas').getContext('2d');
    let d = '';
    const ctx = {
      fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', font: '10px sans-serif', textBaseline: 'alphabetic', globalAlpha: 1,
      beginPath() { d = ''; },
      moveTo(x, y) { d += `M${n2(x)} ${n2(y)}`; },
      lineTo(x, y) { d += `L${n2(x)} ${n2(y)}`; },
      quadraticCurveTo(cx, cy, x, y) { d += `Q${n2(cx)} ${n2(cy)} ${n2(x)} ${n2(y)}`; },
      closePath() { d += 'Z'; },
      arc(x, y, r) { d += circleD(x, y, r); },
      roundRect(x, y, w, h, r) {
        r = Math.min(r, w / 2, h / 2);
        d += `M${n2(x + r)} ${n2(y)}H${n2(x + w - r)}A${n2(r)} ${n2(r)} 0 0 1 ${n2(x + w)} ${n2(y + r)}V${n2(y + h - r)}A${n2(r)} ${n2(r)} 0 0 1 ${n2(x + w - r)} ${n2(y + h)}H${n2(x + r)}A${n2(r)} ${n2(r)} 0 0 1 ${n2(x)} ${n2(y + h - r)}V${n2(y + r)}A${n2(r)} ${n2(r)} 0 0 1 ${n2(x + r)} ${n2(y)}Z`;
      },
      fill() { out.push(`<path d="${d}" fill="${esc(ctx.fillStyle)}"${alpha()}/>`); },
      stroke() { out.push(`<path d="${d}" fill="none" stroke="${esc(ctx.strokeStyle)}" stroke-width="${n2(ctx.lineWidth)}" stroke-linecap="${ctx.lineCap}" stroke-linejoin="${ctx.lineJoin}"${alpha()}/>`); },
      fillRect(x, y, w, h) { out.push(`<rect x="${n2(x)}" y="${n2(y)}" width="${n2(w)}" height="${n2(h)}" fill="${esc(ctx.fillStyle)}"${alpha()}/>`); },
      fillText(t, x, y) {
        const mm = /([\d.]+)px\s+(.*)$/.exec(ctx.font) || [0, 10, 'sans-serif'];
        out.push(`<text x="${n2(x)}" y="${n2(y)}" font-size="${n2(+mm[1])}" font-family="${esc(mm[2])}" fill="${esc(ctx.fillStyle)}"${ctx.textBaseline === 'middle' ? ' dominant-baseline="central"' : ''}${alpha()} xml:space="preserve">${esc(t)}</text>`);
      },
      measureText(t) { m.font = ctx.font; return m.measureText(t); },
    };
    const alpha = () => (ctx.globalAlpha < 1 ? ` opacity="${n2(ctx.globalAlpha)}"` : '');
    return ctx;
  }
  async function exportSVG() {
    const f = exportFrame(note, 1e6); // sin límite de píxeles: es vectorial
    if (!f) { toast('La nota está vacía'); return; }
    const { W, H, v } = f, out = [], defs = [];
    out.push(`<rect width="${W}" height="${H}" fill="${esc(colors.board)}"/>`);
    // imágenes (debajo de todas las capas)
    for (const im of note.images) {
      if (!im.visible || im.opacity <= 0) continue;
      const rec = await Store.getAudio(im.id).catch(() => null);
      if (!rec || !rec.blob) continue;
      out.push(`<image href="${await blobToDataURL(rec.blob)}" x="${n2(im.x * v.scale + v.x)}" y="${n2(im.y * v.scale + v.y)}" width="${n2(im.w * v.scale)}" height="${n2(im.h * v.scale)}" preserveAspectRatio="none"${im.opacity < 1 ? ` opacity="${n2(im.opacity)}"` : ''}/>`);
    }
    // capas: el borrador solo borra lo que había debajo en su capa → una máscara por cada tanda de borrados
    let mid = 0;
    for (const l of note.layers) {
      if (!l.visible) continue;
      let body = '', erase = [];
      const flushErase = () => {
        if (!erase.length) return;
        const id = 'b' + mid++;
        defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${erase.join('')}</mask>`);
        body = `<g mask="url(#${id})">${body}</g>`;
        erase = [];
      };
      for (const st of l.strokes) {
        if (!st.pts || st.pts.length < 3) continue;
        if (st.tool === 'eraser') { erase.push(`<path d="${strokeD(st, v)}" fill="#000"${st.opacity < 1 ? ` fill-opacity="${n2(st.opacity)}"` : ''}/>`); continue; }
        flushErase();
        body += `<path d="${strokeD(st, v)}" fill="${esc(st.color)}"${st.opacity < 1 ? ` fill-opacity="${n2(st.opacity)}"` : ''}/>`;
      }
      flushErase();
      if (body) out.push(`<g id="${esc(l.name.replace(/\s+/g, '_'))}"${l.opacity < 1 ? ` opacity="${n2(l.opacity)}"` : ''}>${body}</g>`);
    }
    drawTexts(svgContext(out), note.texts, v);
    const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${W / 2}" height="${H / 2}" viewBox="0 0 ${W} ${H}">\n<title>${esc(note.name)}</title>\n${defs.length ? `<defs>${defs.join('')}</defs>\n` : ''}${out.join('\n')}\n</svg>\n`;
    download(new Blob([svg], { type: 'image/svg+xml' }), safeName(note.name) + '.svg');
  }
  /*
   * Copia de seguridad .peniwiser: un zip con la misma estructura que la carpeta sincronizada
   *   index.json                  ← { app, version, exported, notes: [{ meta, media: [{ id, file, type }] }] }
   *   <idNota>/nota.json          ← trazos, capas, textos, flechas, vista
   *   <idNota>/media/<id>.<ext>   ← audios e imágenes, tal cual (sin base64)
   * Los medios se guardan sin comprimir (ya lo están) y el JSON con deflate.
   * El zip se arma con trozos de Blob, así que los audios no se cargan en memoria.
   */
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(buf, crc = 0) {
    crc = ~crc;
    for (let i = 0; i < buf.length; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 255] ^ (crc >>> 8);
    return ~crc >>> 0;
  }
  async function crcOfBlob(blob) {
    const r = blob.stream().getReader();
    let c = 0;
    for (;;) { const { done, value } = await r.read(); if (done) return c; c = crc32(value, c); }
  }
  async function deflateRaw(bytes) {
    try { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); }
    catch { return null; } // sin CompressionStream: se guarda sin comprimir
  }
  function zipWriter() {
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
  async function zipReader(file) {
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
  const MEDIA_EXT = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/bmp': 'bmp', 'image/avif': 'avif' };
  const extOf = (type) => MEDIA_EXT[String(type).split(';')[0].trim().toLowerCase()] || 'bin';
  const dateStamp = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  let backingUp = false;
  async function exportBackup() {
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
      await zip.add('index.json', JSON.stringify({ app: 'peniwiser', version: 3, exported: Date.now(), notes: index }));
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
  async function importBackup(e) {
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
        items = idx.notes.map(({ meta, media }) => ({
          meta, data: async () => { const j = await z.json(`${meta.id}/nota.json`); return j.app === 'peniwiser' && j.data ? j.data : j; },
          media: (media || []).map((x) => ({ id: x.id, blob: () => z.blob(x.file, x.type) })),
        }));
      } else {
        // copias .json antiguas (versión 2): medios en base64 dentro del JSON
        const json = JSON.parse(await file.text());
        if (json.app !== 'peniwiser' || !Array.isArray(json.notes)) throw new Error('formato');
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
  const DAY = 86400000;
  async function protectStorage() {
    try {
      if (!navigator.storage || !navigator.storage.persist) return false;
      // Edge y Chrome lo conceden sin preguntar si la web se usa a menudo (o está instalada)
      return (await navigator.storage.persisted()) || (await navigator.storage.persist());
    } catch { return false; }
  }
  const fmtBytes = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : n < 1024 ** 3 ? `${(n / 1024 ** 2).toFixed(1).replace('.', ',')} MB` : `${(n / 1024 ** 3).toFixed(1).replace('.', ',')} GB`);
  const backupEl = $('#backupReminder');
  function checkBackupReminder() {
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
  function hideBackupReminder() { backupEl.hidden = true; backupEl.innerHTML = ''; }

  /* ============================ carpeta sincronizada ============================ */
  /*
   * El usuario elige una carpeta (mejor dentro de OneDrive, Google Drive o Dropbox) y Peniwiser
   * guarda allí una copia de cada nota; el programa de sincronización la lleva a los otros equipos.
   * IndexedDB sigue siendo lo principal: la carpeta se actualiza unos segundos después.
   *   index.json                 ← lista de notas (solo informativa: manda lo que hay en las carpetas)
   *   <idNota>/nota.json         ← { app, version, meta, data }
   *   <idNota>/media/<id>.<ext>  ← audios e imágenes (se escriben una vez; no cambian)
   *   _borradas/<idNota>         ← marca de nota borrada, para borrarla también en los otros equipos
   * `folderState[id] = { mod, updated }` recuerda cómo estaban el archivo y la nota en la última
   * sincronización: así se distingue quién cambió qué y no se sobrescribe nada en silencio.
   */
  const FOLDER_GAP = 4000; // como mucho una escritura por nota cada 4 s (no saturar OneDrive)
  const EXT_TYPE = Object.fromEntries(Object.entries(MEDIA_EXT).map(([t, e]) => [e, t]));
  const folderEl = $('#folderBanner');
  let folder = null, folderOk = false, folderState = {}, folderStatus = 'off', folderErr = '', folderLast = 0;
  let folderChain = Promise.resolve(), indexTimer = 0, stateTimer = 0, lastScan = 0;
  const folderTimers = new Map(), folderWritten = new Map(), folderMedia = new Set();
  const inFolder = (fn) => (folderChain = folderChain.then(fn, fn).catch(folderFail));
  const mediaIds = (data) => [...(data.texts || []).filter(isAudio).map((t) => t.id), ...(data.images || []).map((im) => im.id)];
  const isNotFound = (e) => e && (e.name === 'NotFoundError' || e.name === 'TypeMismatchError');

  async function writeFile(dir, name, content) {
    const fh = await dir.getFileHandle(name, { create: true });
    const w = await fh.createWritable(); // escribe en un archivo aparte y lo sustituye entero al cerrar
    await w.write(content);
    await w.close();
    return fh;
  }
  async function tryFile(dir, name) { try { return await dir.getFileHandle(name); } catch (e) { if (isNotFound(e)) return null; throw e; } }
  async function tryDir(dir, name) { try { return await dir.getDirectoryHandle(name); } catch (e) { if (isNotFound(e)) return null; throw e; } }

  function setFolderStatus(s, err = '') {
    folderStatus = s; folderErr = err;
    if (s === 'ok') folderLast = Date.now();
    if (s === 'perm' || s === 'error') {
      folderEl.innerHTML = s === 'perm'
        ? `<span>Peniwiser necesita permiso para usar la carpeta «${esc(folder.name)}».</span><button class="btn primary" data-a="go">Reconectar</button>`
        : `<span>${esc(err)}</span><button class="btn primary" data-a="go">Reintentar</button>`;
      folderEl.querySelector('[data-a="go"]').addEventListener('click', reconnectFolder);
      folderEl.hidden = false;
    } else { folderEl.hidden = true; folderEl.innerHTML = ''; }
    if (settingsOpen && settingsTab === 'data') renderFolderRow();
  }
  function folderFail(e) {
    console.error('carpeta', e);
    if (!folder) return;
    if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) { folderOk = false; setFolderStatus('perm'); }
    else if (isNotFound(e)) setFolderStatus('error', `No se encuentra la carpeta «${folder.name}». ¿La has movido o borrado?`);
    else setFolderStatus('error', `No se pudo sincronizar con la carpeta «${folder.name}».`);
  }
  function saveFolderState() { clearTimeout(stateTimer); stateTimer = setTimeout(() => Store.kvSet('folderState', folderState).catch(() => {}), 500); }

  async function folderInit() {
    if (!window.showDirectoryPicker) return;
    try {
      folder = (await Store.kvGet('folder')) || null;
      folderState = (await Store.kvGet('folderState')) || {};
    } catch { folder = null; }
    if (!folder) return;
    // Edge y Chrome recuerdan el permiso si se eligió "Permitir en todas las visitas"
    try {
      if ((await folder.queryPermission({ mode: 'readwrite' })) === 'granted') { folderOk = true; await folderScan(true); }
      else setFolderStatus('perm');
    } catch (e) { folderFail(e); }
  }
  async function reconnectFolder() {
    if (!folder) return;
    try {
      if ((await folder.requestPermission({ mode: 'readwrite' })) !== 'granted') { toast('Sin permiso no se puede usar la carpeta'); return; }
    } catch (e) { folderFail(e); return; }
    folderOk = true;
    await folderScan(true);
  }
  async function chooseFolder() {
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
  async function useFolder(h) {
    for (const t of folderTimers.values()) clearTimeout(t);
    folderTimers.clear(); folderMedia.clear(); folderWritten.clear();
    folder = h; folderOk = true; folderState = {};
    await Store.kvSet('folder', h).catch(() => {});
    await Store.kvSet('folderState', folderState).catch(() => {});
    hideBackupReminder();
    await folderScan(true);
    if (folderStatus === 'ok') toast(`Las notas se guardan también en «${h.name}»`);
  }
  async function forgetFolder() {
    await folderChain;
    for (const t of folderTimers.values()) clearTimeout(t);
    folderTimers.clear();
    folder = null; folderOk = false; folderState = {};
    await Store.kvSet('folder', null).catch(() => {});
    await Store.kvSet('folderState', {}).catch(() => {});
    setFolderStatus('off');
  }

  /* ---- escritura ---- */
  function folderQueue(id) {
    if (!folder || !folderOk || folderTimers.has(id)) return;
    const wait = Math.max(1000, (folderWritten.get(id) || 0) + FOLDER_GAP - Date.now());
    folderTimers.set(id, setTimeout(() => inFolder(async () => {
      folderTimers.delete(id);
      await writeNote(id);
      scheduleIndex();
      if (!folderTimers.size) setFolderStatus('ok');
    }), wait));
    if (folderStatus === 'ok') setFolderStatus('pending');
  }
  /** Antes de cerrar o cambiar de carpeta: escribir ya lo pendiente. */
  function folderFlush() {
    for (const [id, t] of folderTimers) { clearTimeout(t); folderTimers.delete(id); inFolder(() => writeNote(id)); }
    return inFolder(() => (folderStatus === 'pending' ? setFolderStatus('ok') : null));
  }
  async function writeNote(id) {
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
    folderState[id] = { mod: (await fh.getFile()).lastModified, updated: meta.updated };
    folderWritten.set(id, Date.now());
    saveFolderState();
  }
  function folderDelete(id) {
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
  function scheduleIndex() {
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
  function folderScan(force) {
    if (!folder || !folderOk) return Promise.resolve();
    if (!force && Date.now() - lastScan < 5000) return folderChain;
    lastScan = Date.now();
    return inFolder(scanFolder);
  }
  async function readDoc(fh) {
    const doc = JSON.parse(await (await fh.getFile()).text());
    if (!doc || doc.app !== 'peniwiser' || !doc.meta || !doc.data) throw new Error('nota.json no válida');
    return doc;
  }
  /** Ids nuevos para los audios e imágenes de una copia (no deben pisar los de la original). */
  function freshMediaIds(data) {
    const remap = new Map();
    const fresh = (o) => { const nid = uid(); remap.set(o.id, nid); return { ...o, id: nid }; };
    data.texts = (data.texts || []).map((t) => (isAudio(t) ? fresh(t) : t));
    data.images = (data.images || []).map(fresh);
    return remap;
  }
  /** Guarda en local una nota leída de la carpeta. Con `asCopy`, como nota nueva "(conflicto)". */
  async function importDoc(dir, doc, mod, asCopy) {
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
        const type = EXT_TYPE[f.name.split('.').pop().toLowerCase()] || f.type;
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
  async function copyLocalAsConflict(id) {
    const [meta, data] = await Promise.all([Store.getMeta(id), Store.getData(id)]);
    const nid = uid(), d = { ...structuredClone(data), id: nid };
    const remap = freshMediaIds(d);
    for (const [oid, mid] of remap) { const rec = await Store.getAudio(oid); if (rec && rec.blob) await Store.putAudio({ id: mid, noteId: nid, blob: rec.blob }); }
    await Store.put({ ...meta, id: nid, name: meta.name + ' ' + tr('(conflicto)') }, d, true);
    await writeNote(nid);
  }
  async function scanFolder() {
    if (!folder || !folderOk) return;
    const slow = setTimeout(() => toast('Leyendo las notas de la carpeta…'), 1500);
    let changed = false, conflicts = 0, failed = 0;
    try {
      await saveNow(false);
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
          const file = await main.getFile();
          const st = folderState[name], L = locals.get(name);
          if (st && file.lastModified === st.mod) {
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
          if (!L) { await importDoc(dir, doc, file.lastModified); changed = true; continue; }
          if (R.updated === L.updated) { folderState[name] = { mod: file.lastModified, updated: L.updated }; saveFolderState(); continue; }
          const localChanged = !st || L.updated !== st.updated, remoteChanged = !st || R.updated !== st.updated;
          const openDirty = note && note.id === name && note.dirty;
          if (!localChanged && !openDirty) { await importDoc(dir, doc, file.lastModified); changed = true; }
          else if (!remoteChanged) await writeNote(name);
          else {
            // las dos versiones cambiaron: se queda la más reciente y la otra se guarda aparte
            if (R.updated > L.updated && !openDirty) { await copyLocalAsConflict(name); await importDoc(dir, doc, file.lastModified); }
            else { await importDoc(dir, doc, 0, true); await writeNote(name); }
            changed = true; conflicts++;
          }
        } catch (e) {
          if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) throw e;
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
      if (failed) setFolderStatus('error', `${failed === 1 ? 'Una nota' : failed + ' notas'} de «${folder.name}» no se ${failed === 1 ? 'pudo' : 'pudieron'} leer. ¿Sin conexión?`);
      else setFolderStatus(folderTimers.size ? 'pending' : 'ok');
    } finally { clearTimeout(slow); }
  }
  addEventListener('focus', () => folderScan());
  addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') folderScan();
    else folderFlush();
  });

  /* ---- configuración ---- */
  function renderFolderRow() {
    const row = settingsEl.querySelector('[data-f="folder"]');
    if (!row) return;
    const sub = row.querySelector('.st-sub'), btns = row.querySelector('.st-btns');
    if (!window.showDirectoryPicker) {
      sub.textContent = 'Este navegador no permite elegir carpetas. Usa Edge o Chrome de escritorio.';
      btns.innerHTML = '';
      return;
    }
    if (!folder) {
      sub.innerHTML = 'Ninguna. Elige una carpeta dentro de OneDrive, Google Drive o Dropbox (p. ej. <b>Escritorio\\Peniwiser</b>) para tener las notas en todos tus equipos.';
      btns.innerHTML = '<button class="btn primary" data-a="pick">Elegir carpeta</button>';
    } else {
      const st = { ok: 'sincronizada ' + relTime(folderLast), pending: 'guardando cambios…', perm: 'falta el permiso', error: folderErr, off: '' }[folderStatus];
      sub.innerHTML = `<b>${esc(folder.name)}</b> · ${esc(st)}`;
      btns.innerHTML = (folderOk ? '' : '<button class="btn primary" data-a="reconnect">Reconectar</button>') +
        '<button class="btn st-btn" data-a="forget">Dejar de usar</button><button class="btn st-btn" data-a="pick">Cambiar</button>';
    }
    const on = (a, fn) => { const b = btns.querySelector(`[data-a="${a}"]`); if (b) b.addEventListener('click', fn); };
    on('pick', chooseFolder);
    on('reconnect', reconnectFolder);
    on('forget', () => { if (ask(`¿Dejar de guardar en «${folder.name}»?\nLas notas siguen en este navegador y en la carpeta.`)) forgetFolder(); });
  }

  /* ============================ tema ============================ */
  function setTheme(t) {
    const prev = prefs.theme;
    prefs.theme = t;
    // la tinta por defecto cambia con el fondo para seguir siendo visible
    if (prev !== t) {
      const from = t === 'dark' ? INK_LIGHT : INK_DARK, to = t === 'dark' ? INK_DARK : INK_LIGHT;
      for (const k of ['pen', 'brush']) if (prefs.tools[k].color.toLowerCase() === from) prefs.tools[k].color = to;
    }
    savePrefs();
    applyTheme();
  }
  function applyTheme() {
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
  const center = () => [innerWidth / 2, innerHeight / 2];
  let holdEraserPrev = null;
  const ACTIONS = [
    { id: 'tool.pen', group: 'Herramientas', label: 'Lápiz', run: () => pickTool('pen') },
    { id: 'tool.brush', group: 'Herramientas', label: 'Pincel', run: () => pickTool('brush') },
    { id: 'tool.eraser', group: 'Herramientas', label: 'Borrador', run: () => pickTool('eraser') },
    { id: 'tool.lasso', group: 'Herramientas', label: 'Selección con lazo (mover, escalar, copiar)', run: () => setLasso(!lassoMode) },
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
  const ACTION_BY_ID = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));

  function pickTool(t) {
    selectTool(t);
    if (flyoutTool) openFlyout(t);
    if (!cursorEl.hidden) moveCursor(lastPointer.x, lastPointer.y);
  }
  function changeSize(dir) {
    const s = prefs.tools[prefs.tool];
    s.size = clamp(rangeToSize(sizeToRange(s.size) + dir * 60), SIZE_MIN, SIZE_MAX);
    savePrefs(); refreshFlyout();
    if (!cursorEl.hidden) moveCursor(lastPointer.x, lastPointer.y);
    toast(`${TOOL_INFO[prefs.tool].label}: ${s.size} px`);
  }

  /* ---- combinaciones: "Ctrl+Alt+Shift+KeyZ", "Mouse3"… ---- */
  const MOD_CODES = /^(Control|Shift|Alt|Meta|OS)(Left|Right)?$|^AltGraph$/;
  function comboOf(e, code) {
    const m = [];
    if (e.ctrlKey) m.push('Ctrl');
    if (e.altKey) m.push('Alt');
    if (e.shiftKey) m.push('Shift');
    if (e.metaKey) m.push('Win');
    m.push(code);
    return m.join('+');
  }
  let keyIndex = new Map();
  function rebuildKeyIndex() {
    keyIndex = new Map();
    for (const a of ACTIONS) for (const c of prefs.keys[a.id] || []) keyIndex.set(c, a.id);
  }
  let layoutMap = null; // carácter real de cada tecla según la distribución del teclado
  if (navigator.keyboard && navigator.keyboard.getLayoutMap) {
    navigator.keyboard.getLayoutMap().then((m) => { layoutMap = m; refreshKeyHints(); }).catch(() => {});
  }
  const KEY_NAMES = {
    Space: 'Espacio', Enter: 'Intro', Backspace: 'Retroceso', Delete: 'Supr', Insert: 'Insert', Home: 'Inicio', End: 'Fin',
    PageUp: 'RePág', PageDown: 'AvPág', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Tab: 'Tab',
    Escape: 'Esc', CapsLock: 'Bloq Mayús', ContextMenu: 'Menú', Pause: 'Pausa', ScrollLock: 'Bloq Despl', PrintScreen: 'Impr Pant',
    NumpadAdd: 'Num +', NumpadSubtract: 'Num −', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadEnter: 'Num Intro', NumpadDecimal: 'Num .',
    Mouse3: 'Botón Atrás', Mouse4: 'Botón Adelante',
  };
  const US_PUNCT = { Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backquote: '`', IntlBackslash: '<' };
  function keyName(code) {
    if (KEY_NAMES[code]) return tr(KEY_NAMES[code]);
    let m;
    if ((m = /^Numpad(\d)$/.exec(code))) return 'Num ' + m[1];
    if (/^F\d+$/.test(code)) return code;
    const ch = layoutMap && layoutMap.get(code);
    if (ch && ch.trim()) return ch.toUpperCase();
    if ((m = /^(Key|Digit)(.)$/.exec(code))) return m[2];
    return US_PUNCT[code] || code;
  }
  const comboLabel = (c) => c.split('+').map((p) => (p === 'Ctrl' || p === 'Alt' || p === 'Shift' || p === 'Win' ? p : keyName(p))).join('+');
  const keyHint = (id) => { const c = (prefs.keys[id] || [])[0]; return c ? ` (${comboLabel(c)})` : ''; };
  function refreshKeyHints() {
    buildToolbar();
    updateUndoButtons();
    updateMenuKeys();
    if (settingsOpen && settingsTab === 'keys') renderKeysTab();
  }

  /* ---- ejecución ---- */
  const holds = new Map(); // combinación mantenida -> acción
  function runAction(id, combo, repeat) {
    const a = ACTION_BY_ID[id];
    if (!a) return;
    if (a.hold) {
      if (holds.has(combo)) return;
      holds.set(combo, a);
      a.down();
    } else if (!repeat || a.repeat) a.run();
  }
  /** Suelta las acciones mantenidas con esa tecla/botón (aunque ya se soltaran los modificadores). */
  function releaseHolds(code) {
    for (const [c, a] of holds) {
      if (code && c.split('+').pop() !== code) continue;
      holds.delete(c);
      a.up();
    }
  }

  const typing = (e) => e.target.isContentEditable || (e.target.closest && e.target.closest('input, textarea, select'));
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

  /* ============================ diálogos: bienvenida y aviso de descarga ============================ */
  const dialogEl = $('#dialog');
  let dialogOpen = null; // función que lo cierra
  /** Diálogo sencillo: { title, html, wide, buttons: [{ label, primary, run }] }. Esc o fuera = cerrar. */
  function showDialog({ title, html, wide, buttons = [] }) {
    closeDialog();
    if (menuOpen) toggleMenu(false);
    closeFlyout();
    dialogEl.innerHTML = `
      <div class="st-backdrop"></div>
      <div class="dlg-panel panel${wide ? ' wide' : ''}" role="dialog" aria-label="${esc(title)}">
        <div class="st-head"><span>${esc(title)}</span><button class="ibtn" data-a="close" title="Cerrar (Esc)" aria-label="Cerrar">${icon('x')}</button></div>
        <div class="dlg-body">${html}</div>
        <div class="dlg-foot">${buttons.map((b, i) => `<button class="btn ${b.primary ? 'primary' : 'st-btn'}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div>
      </div>`;
    const close = () => { dialogEl.hidden = true; dialogEl.innerHTML = ''; dialogOpen = null; };
    dialogOpen = close;
    dialogEl.querySelector('.st-backdrop').addEventListener('click', close);
    dialogEl.querySelector('[data-a="close"]').addEventListener('click', close);
    for (const b of dialogEl.querySelectorAll('[data-i]')) b.addEventListener('click', () => { close(); const f = buttons[b.dataset.i].run; if (f) f(); });
    dialogEl.hidden = false;
    const primary = dialogEl.querySelector('.btn.primary');
    if (primary) primary.focus();
  }
  function closeDialog() { if (dialogOpen) dialogOpen(); }

  const kbdOf = (id) => { const c = (prefs.keys[id] || [])[0]; return c ? `<kbd>${esc(comboLabel(c))}</kbd>` : ''; };
  function showWelcome() {
    const row = (ic, title, text) => `<div class="wl-row"><span class="wl-ic">${icon(ic)}</span><div><div class="wl-t">${title}</div><div class="wl-s">${text}</div></div></div>`;
    showDialog({
      title: 'Te damos la bienvenida a Peniwiser',
      wide: true,
      html: `<p class="wl-intro">Una pizarra infinita para tomar notas a mano, con tu voz y con imágenes. Todo se guarda solo.</p>
        <div class="wl-grid">
          ${row('pen', 'Dibujar', `Lápiz ${kbdOf('tool.pen')} · Pincel ${kbdOf('tool.brush')} · Borrador ${kbdOf('tool.eraser')}. Mantén pulsada una herramienta para cambiar color y tamaño.`)}
          ${row('lasso', 'Seleccionar', `Lazo ${kbdOf('tool.lasso')}: rodea trazos para moverlos, escalarlos o copiarlos.`)}
          ${row('fit', 'Moverse', `Mantén ${kbdOf('hold.pan')} y arrastra (o el botón lateral del lápiz). Rueda del ratón: zoom. ${kbdOf('hold.zoomwheel')}: rueda de zoom.`)}
          ${row('mic', 'Voz', `${kbdOf('voice.record')} graba una nota de voz y ${kbdOf('voice.dictate')} la convierte en texto. Mantén pulsado para hablar.`)}
          ${row('edit', 'Formas', 'Al final de un trazo, deja el lápiz quieto: se vuelve línea recta, rectángulo o círculo.')}
          ${row('settings', 'Configuración', `${kbdOf('ui.settings')}: micrófono, botones de la tablet y una carpeta de OneDrive o Dropbox para tener las notas en todos tus equipos.`)}
        </div>
        <p class="wl-foot">Puedes volver a ver esto en ☰ → Ayuda y atajos.</p>`,
      buttons: [
        { label: 'Configurar la tablet', run: () => openSettings('keys') },
        { label: 'Empezar', primary: true },
      ],
    });
  }

  /**
   * Antes de la primera transcripción local: avisar de la descarga del modelo (y dar alternativas).
   * Devuelve true si se puede empezar ya.
   */
  function sttConsent(onGo) {
    if (prefs.sttAgreed || stt.cachedNow || stt.ready === sttKey()) return true;
    const m = STT_MODELS[prefs.sttModel];
    const buttons = [{ label: 'Cancelar' }];
    if (SpeechRec) buttons.push({ label: 'Usar el servicio de Edge', run: () => { prefs.sttEngine = 'edge'; savePrefs(); onGo(); } });
    if (prefs.sttModel !== 'base') buttons.push({ label: `Modelo rápido (${STT_MODELS.base.size} MB)`, run: () => { prefs.sttModel = 'base'; prefs.sttAgreed = true; savePrefs(); onGo(); } });
    buttons.push({ label: 'Descargar y empezar', primary: true, run: () => { prefs.sttAgreed = true; savePrefs(); onGo(); } });
    showDialog({
      title: 'Descargar el modelo de voz',
      html: `<p>Para convertir tu voz en texto <b>en este equipo</b> (privado, sin enviar nada a internet), Peniwiser descarga
        una sola vez el modelo Whisper <b>«${m.label}»</b>: unos <b>${m.size} MB</b>${sttDevice() === 'webgpu' ? ', en su versión para la tarjeta gráfica' : ''}.</p>
        <p>Después funciona sin conexión. Mientras se descarga ya puedes hablar: verás el progreso en el panel.</p>`,
      buttons,
    });
    return false;
  }
  /** Al arrancar y al cambiar de modelo: ¿ya está descargado? (para no preguntar sin motivo) */
  async function refreshSttCached() { stt.cachedNow = await sttCached(prefs.sttModel); }

  /* ============================ configuración ============================ */
  const settingsEl = $('#settings');
  let settingsOpen = false, settingsTab = 'mic', capture = null, stopTest = null, testStream = null;

  function openSettings(tab) {
    if (placing) dropPlacing();
    closeFlyout();
    if (menuOpen) toggleMenu(false);
    setLayersOpen(false);
    releaseHolds(null);
    settingsOpen = true;
    settingsEl.innerHTML = `
      <div class="st-backdrop"></div>
      <div class="st-panel panel" role="dialog" aria-label="Configuración">
        <div class="st-head"><span>Configuración</span><button class="ibtn" data-a="close" title="Cerrar (Esc)">${icon('x')}</button></div>
        <div class="seg st-tabs">
          <button data-tab="mic">Micrófono y voz</button><button data-tab="keys">Atajos y botones</button><button data-tab="pen">Lápiz y notas</button><button data-tab="data">Datos y copias</button>
        </div>
        <div class="st-body"></div>
      </div>`;
    settingsEl.querySelector('.st-backdrop').addEventListener('click', closeSettings);
    settingsEl.querySelector('[data-a="close"]').addEventListener('click', closeSettings);
    for (const b of settingsEl.querySelectorAll('[data-tab]')) b.addEventListener('click', () => showSettingsTab(b.dataset.tab));
    settingsEl.hidden = false;
    showSettingsTab(tab || settingsTab);
  }
  function closeSettings() {
    if (!settingsOpen) return;
    endCapture();
    stopMicTest();
    settingsOpen = false;
    settingsEl.hidden = true;
    settingsEl.innerHTML = '';
  }
  function showSettingsTab(tab) {
    endCapture();
    stopMicTest();
    settingsTab = tab;
    for (const b of settingsEl.querySelectorAll('[data-tab]')) b.classList.toggle('on', b.dataset.tab === tab);
    const body = settingsEl.querySelector('.st-body');
    body.scrollTop = 0;
    if (tab === 'mic') buildMicTab(body);
    else if (tab === 'keys') renderKeysTab();
    else if (tab === 'data') buildDataTab(body);
    else buildPenTab(body);
  }
  const switchHtml = (k, on) => `<button class="switch ${on ? 'on' : ''}" data-switch="${k}" role="switch" aria-checked="${on}"><i></i></button>`;

  /* ---- micrófono y voz ---- */
  function buildMicTab(body) {
    body.innerHTML = `
      <div class="st-row">
        <div class="st-txt"><div class="st-label">Micrófono</div><div class="st-sub">Para las notas de voz y la transcripción.</div></div>
        <select class="st-select" data-k="mic"></select>
      </div>
      <div class="st-row st-col">
        <div class="st-line">
          <div class="st-txt"><div class="st-label">Prueba</div><div class="st-sub st-test-sub">Pulsa «Probar» y habla: la barra debe moverse.</div></div>
          <button class="btn ghost st-btn" data-a="test">Probar</button>
        </div>
        <div class="st-meter"><i></i></div>
      </div>
      <div class="st-row">
        <div class="st-txt"><div class="st-label">Reducción de ruido</div><div class="st-sub">Quita eco y ruido de fondo y ajusta el volumen solo.</div></div>
        ${switchHtml('micClean', prefs.micClean)}
      </div>
      <div class="st-row">
        <div class="st-txt"><div class="st-label">Idioma de la transcripción</div></div>
        <select class="st-select" data-k="voiceLang">${VOICE_LANGS.map(([c, n]) => `<option value="${c}">${n}</option>`).join('')}</select>
      </div>
      <div class="st-row">
        <div class="st-txt"><div class="st-label">Transcribir con</div><div class="st-sub st-engine-sub"></div></div>
        <div class="seg" data-pref="sttEngine"><button data-v="local">Este equipo</button><button data-v="edge">Servicio de Edge</button></div>
      </div>
      <div class="st-row st-col st-model">
        <div class="st-line">
          <div class="st-txt"><div class="st-label">Modelo de voz</div><div class="st-sub st-model-sub"></div></div>
          <div class="seg" data-pref="sttModel">${Object.entries(STT_MODELS).map(([k, m]) => `<button data-v="${k}">${m.label} · ${m.size} MB</button>`).join('')}</div>
        </div>
        <div class="st-line"><div class="st-meter st-dl"><i></i></div><button class="btn ghost st-btn" data-a="dl">Descargar ahora</button></div>
      </div>
      <div class="st-row st-device"${navigator.gpu ? '' : ' hidden'}>
        <div class="st-txt"><div class="st-label">Procesar la voz con</div><div class="st-sub st-device-sub"></div></div>
        <div class="seg" data-pref="sttDevice"><button data-v="wasm">Procesador</button><button data-v="webgpu">Tarjeta gráfica</button></div>
      </div>`;
    for (const seg of body.querySelectorAll('.seg[data-pref]')) {
      for (const b of seg.querySelectorAll('button')) b.addEventListener('click', () => {
        prefs[seg.dataset.pref] = b.dataset.v; savePrefs();
        refreshSttCached();
        renderSttStatus();
      });
    }
    body.querySelector('[data-a="dl"]').addEventListener('click', () => { sttWarm(); renderSttStatus(); });
    renderSttStatus();
    const micSel = body.querySelector('[data-k="mic"]');
    micSel.addEventListener('change', () => {
      prefs.mic = micSel.value; savePrefs();
      if (stopTest) startMicTest();
    });
    const lang = body.querySelector('[data-k="voiceLang"]');
    lang.value = prefs.voiceLang;
    lang.addEventListener('change', () => { prefs.voiceLang = lang.value; savePrefs(); });
    body.querySelector('[data-switch="micClean"]').addEventListener('click', (e) => {
      prefs.micClean = !prefs.micClean; savePrefs();
      setSwitch(e.currentTarget, prefs.micClean);
      if (stopTest) startMicTest();
    });
    body.querySelector('[data-a="test"]').addEventListener('click', () => (stopTest ? stopMicTest() : startMicTest()));
    renderMicOptions();
    refreshMicDevices();
  }
  /** Estado del motor de transcripción en la pestaña de micrófono. */
  async function renderSttStatus() {
    const body = settingsEl.querySelector('.st-body');
    if (!body || !body.querySelector('.st-model')) return;
    for (const seg of body.querySelectorAll('.seg[data-pref]')) {
      for (const b of seg.querySelectorAll('button')) b.classList.toggle('on', prefs[seg.dataset.pref] === b.dataset.v);
    }
    const local = prefs.sttEngine === 'local';
    body.querySelector('.st-engine-sub').textContent = local
      ? 'Whisper, en tu ordenador: privado y sin depender de internet. Escucha mientras hablas y escribe al pulsar Listo.'
      : 'Texto en vivo mientras hablas, pero depende del servicio online de Edge (puede fallar).';
    body.querySelector('.st-model').hidden = !local;
    const sub = body.querySelector('.st-model-sub');
    const bar = body.querySelector('.st-dl i');
    const btn = body.querySelector('[data-a="dl"]');
    const devSub = body.querySelector('.st-device-sub');
    body.querySelector('.st-device').hidden = !local || !navigator.gpu;
    const last = stt.last ? ` Última: ${stt.last.secs.toFixed(1).replace('.', ',')} s de voz en ${(stt.last.ms / 1000).toFixed(1).replace('.', ',')} s (${stt.last.device === 'webgpu' ? 'tarjeta gráfica' : 'procesador'}).` : '';
    devSub.textContent = (stt.gpuFailed ? 'La tarjeta gráfica no funcionó con Whisper; se usa el procesador.'
      : prefs.sttDevice === 'webgpu' ? 'WebGPU: suele ser más rápido; descarga otra versión del modelo.'
      : 'Funciona en cualquier equipo.') + last;
    const model = prefs.sttModel, key = sttKey();
    const loading = stt.progress && stt.ready !== key;
    const cached = !loading && await sttCached(model);
    if (key !== sttKey()) return; // cambió mientras se consultaba la caché
    bar.parentElement.hidden = !loading;
    bar.style.width = pct(stt.progress) + '%';
    btn.hidden = cached || loading;
    sub.textContent = loading ? `Descargando… ${pct(stt.progress)} %`
      : stt.failed ? 'No se pudo descargar: ' + stt.failed
      : cached ? 'Descargado ✓ · funciona sin internet'
      : `Se descarga una sola vez (unos ${STT_MODELS[model].size} MB) la primera vez que transcribas.`;
  }
  function setSwitch(el, on) { el.classList.toggle('on', on); el.setAttribute('aria-checked', String(on)); }
  function renderMicOptions() {
    const sel = settingsEl.querySelector('[data-k="mic"]');
    if (!sel) return;
    const real = micDevices.filter((d) => d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
    const named = real.some((d) => d.label);
    let html = `<option value="">${esc(micName(''))}</option>`;
    real.forEach((d, i) => { html += `<option value="${esc(d.deviceId)}">${esc(d.label || 'Micrófono ' + (i + 1))}</option>`; });
    if (prefs.mic && !real.some((d) => d.deviceId === prefs.mic)) html += `<option value="${esc(prefs.mic)}">Micrófono elegido (no conectado)</option>`;
    sel.innerHTML = html;
    sel.value = prefs.mic;
    const sub = settingsEl.querySelector('.st-test-sub');
    if (sub && !named && !stopTest) sub.textContent = 'Pulsa «Probar» y permite el micrófono para ver los nombres de cada uno.';
  }
  async function startMicTest() {
    stopMicTest();
    const btn = settingsEl.querySelector('[data-a="test"]');
    const bar = settingsEl.querySelector('.st-meter i');
    const sub = settingsEl.querySelector('.st-test-sub');
    if (!btn) return;
    btn.textContent = 'Parar';
    const token = {};
    stopTest = token; // marcador mientras se abre
    let stream;
    try { stream = await getMicStream(); } catch (err) {
      if (stopTest === token) { stopTest = null; btn.textContent = 'Probar'; }
      sub.textContent = micErrorMsg(err);
      return;
    }
    if (stopTest !== token || !settingsOpen) { stopStream(stream); return; }
    testStream = stream;
    sub.textContent = 'Escuchando: ' + (trackLabel(stream) || micName(prefs.mic));
    const stopMeter = createMeter(stream, (lv) => { bar.style.width = (lv * 100).toFixed(1) + '%'; });
    stopTest = () => { stopMeter(); bar.style.width = '0'; };
  }
  function stopMicTest() {
    if (typeof stopTest === 'function') stopTest();
    stopTest = null;
    stopStream(testStream);
    testStream = null;
    const btn = settingsEl.querySelector('[data-a="test"]');
    if (btn) btn.textContent = 'Probar';
  }

  /* ---- atajos y botones ---- */
  function renderKeysTab() {
    const body = settingsEl.querySelector('.st-body');
    if (!body) return;
    const top = body.scrollTop;
    const groups = [...new Set(ACTIONS.map((a) => a.group))];
    body.innerHTML = `
      <div class="st-note">
        <b>Botones de la tablet:</b> en el programa <i>HuionTablet</i> → <i>Teclas de acceso directo</i>, asigna a cada botón
        una combinación de teclas que no uses (por ejemplo <b>Ctrl+Alt+1</b>, <b>Ctrl+Alt+2</b>…). Luego pulsa <b>+</b>
        junto a la función que quieras y presiona ese botón de la tablet. También sirven los botones Atrás/Adelante del ratón.
      </div>
      ${groups.map((g) => `
        <div class="kb-group">${g}</div>
        ${ACTIONS.filter((a) => a.group === g).map((a) => `
          <div class="kb-row ${capture && capture.id === a.id ? 'capturing' : ''}" data-id="${a.id}">
            <span class="kb-name">${a.label}</span>
            <span class="kb-chips">
              ${(prefs.keys[a.id] || []).map((c) => `<span class="kchip">${esc(comboLabel(c))}<button data-del="${esc(c)}" title="Quitar">${icon('x')}</button></span>`).join('')}
              ${capture && capture.id === a.id ? '<span class="kcap">Pulsa una tecla o botón… <small>(Esc cancela)</small></span>' : ''}
            </span>
            <button class="ibtn kadd" title="Asignar tecla o botón">${icon('plus')}</button>
          </div>`).join('')}`).join('')}
      <div class="st-foot"><button class="btn ghost" data-a="reset">Restablecer atajos</button></div>`;
    body.scrollTop = top;
    body.querySelector('[data-a="reset"]').addEventListener('click', () => {
      if (!ask('¿Volver a los atajos de fábrica?')) return;
      prefs.keys = structuredClone(DEFAULT_KEYS);
      keysChanged();
    });
    for (const row of body.querySelectorAll('.kb-row')) {
      const id = row.dataset.id;
      row.querySelector('.kadd').addEventListener('click', () => (capture && capture.id === id ? endCapture() : startCapture(id)));
      for (const b of row.querySelectorAll('[data-del]')) b.addEventListener('click', () => {
        prefs.keys[id] = prefs.keys[id].filter((c) => c !== b.dataset.del);
        keysChanged();
      });
    }
  }
  function keysChanged() { savePrefs(); rebuildKeyIndex(); refreshKeyHints(); }

  function startCapture(id) {
    endCapture();
    const onKey = (e) => {
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.repeat || MOD_CODES.test(e.code)) return; // esperar a la tecla principal
      if (e.code === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey) { endCapture(); renderKeysTab(); return; }
      if (!e.code) { toast('Esa tecla no se puede asignar'); return; }
      assignCombo(id, comboOf(e, e.code));
    };
    const onMouse = (e) => {
      if (e.button !== 3 && e.button !== 4) return;
      e.preventDefault(); e.stopImmediatePropagation();
      assignCombo(id, comboOf(e, 'Mouse' + e.button));
    };
    capture = { id, onKey, onMouse };
    addEventListener('keydown', onKey, true);
    addEventListener('mousedown', onMouse, true);
    renderKeysTab();
  }
  function endCapture() {
    if (!capture) return;
    removeEventListener('keydown', capture.onKey, true);
    removeEventListener('mousedown', capture.onMouse, true);
    capture = null;
  }
  function assignCombo(id, combo) {
    endCapture();
    const other = keyIndex.get(combo);
    if (other && other !== id) {
      prefs.keys[other] = prefs.keys[other].filter((c) => c !== combo);
      toast(`${comboLabel(combo)} ya no hace «${ACTION_BY_ID[other].label}»`);
    }
    const list = prefs.keys[id] || (prefs.keys[id] = []);
    if (!list.includes(combo)) list.push(combo);
    keysChanged();
  }

  /* ---- lápiz ---- */
  function buildPenTab(body) {
    body.innerHTML = `
      <div class="st-row">
        <div class="st-txt"><div class="st-label">Botón lateral del lápiz</div><div class="st-sub">Lo que hace al mantenerlo pulsado mientras tocas la pantalla.</div></div>
        <div class="seg" data-pref="penSide"><button data-v="pan">Mover la pizarra</button><button data-v="eraser">Borrar</button><button data-v="zoom">Rueda de zoom</button></div>
      </div>
      <div class="st-row">
        <div class="st-txt"><div class="st-label">Estabilizador del trazo</div><div class="st-sub">Más suavizado = líneas más limpias, pero siguen al lápiz con algo de retraso.</div></div>
        <div class="seg" data-pref="smooth"><button data-v="low">Bajo</button><button data-v="mid">Medio</button><button data-v="high">Alto</button></div>
      </div>
      <div class="st-row">
        <div class="st-txt"><div class="st-label">Formas al mantener el lápiz quieto</div><div class="st-sub">Al final del trazo, sin levantarlo: línea recta, rectángulo, círculo o elipse.</div></div>
        ${switchHtml('shapes', prefs.shapes)}
      </div>
      <div class="st-row">
        <div class="st-txt"><div class="st-label">Color de las flechas</div><div class="st-sub">Las que salen de las notas para señalar el dibujo.</div></div>
        <div class="st-swatches">
          <button class="sw auto" data-c="" title="Automático (gris según el tema)"></button>
          ${PTR_COLORS.map((c) => `<button class="sw" data-c="${c}" style="--c:${c}" title="${c}"></button>`).join('')}
          <label class="sw custom" title="Otro color"><input type="color"></label>
        </div>
      </div>
      <div class="st-row">
        <div class="st-txt"><div class="st-label">Idioma de la interfaz</div><div class="st-sub">Se aplica al volver a abrir la ventana.</div></div>
        <div class="seg" data-pref="uiLang"><button data-v="auto">Automático</button><button data-v="es">Español</button><button data-v="en">English</button></div>
      </div>
      <div class="st-note">Si el botón lateral abre el menú del clic derecho de Windows, desactívalo en
        Configuración de Windows → Bluetooth y dispositivos → Lápiz y Windows Ink. Los botones de la tablet se asignan en
        la pestaña <b>Atajos y botones</b>.</div>`;
    for (const seg of body.querySelectorAll('.seg[data-pref]')) {
      const k = seg.dataset.pref;
      const sync = () => { for (const b of seg.querySelectorAll('button')) b.classList.toggle('on', prefs[k] === b.dataset.v); };
      for (const b of seg.querySelectorAll('button')) b.addEventListener('click', () => {
        const changed = prefs[k] !== b.dataset.v;
        prefs[k] = b.dataset.v; savePrefs(); sync();
        if (k === 'uiLang' && changed) saveNow().then(() => location.reload()); // los textos se traducen al cargar
      });
      sync();
    }
    body.querySelector('[data-switch="shapes"]').addEventListener('click', (e) => {
      prefs.shapes = !prefs.shapes; savePrefs();
      setSwitch(e.currentTarget, prefs.shapes);
    });
    const sw = body.querySelector('.st-swatches');
    const custom = sw.querySelector('.custom input');
    const setPtrColor = (c) => {
      prefs.ptrColor = c; savePrefs();
      applyTheme();
      if (note) { note.thumbStale = true; }
      syncPtr();
    };
    const syncPtr = () => {
      const cur = String(prefs.ptrColor).toLowerCase();
      for (const b of sw.querySelectorAll('.sw[data-c]')) b.classList.toggle('on', b.dataset.c.toLowerCase() === cur);
      const other = !!cur && !PTR_COLORS.includes(cur);
      sw.querySelector('.custom').classList.toggle('on', other);
      sw.querySelector('.custom').style.background = other ? prefs.ptrColor : '';
      custom.value = /^#[0-9a-f]{6}$/i.test(prefs.ptrColor) ? prefs.ptrColor : '#5b6470';
    };
    for (const b of sw.querySelectorAll('.sw[data-c]')) b.addEventListener('click', () => setPtrColor(b.dataset.c));
    custom.addEventListener('input', () => setPtrColor(custom.value));
    syncPtr();
  }
  /* ---- datos y copias ---- */
  async function buildDataTab(body) {
    body.innerHTML = `
      <div class="st-row" data-f="folder">
        <div class="st-txt"><div class="st-label">Carpeta de notas</div><div class="st-sub"></div></div>
        <div class="st-btns"></div>
      </div>
      <div class="st-row">
        <div class="st-txt"><div class="st-label">Espacio usado</div><div class="st-sub" data-f="usage">Calculando…</div></div>
      </div>
      <div class="st-row">
        <div class="st-txt"><div class="st-label">Protección de las notas</div><div class="st-sub" data-f="persist">Comprobando…</div></div>
        <button class="btn st-btn" data-a="persist" hidden>Proteger</button>
      </div>
      <div class="st-row">
        <div class="st-txt"><div class="st-label">Copia de seguridad</div><div class="st-sub">${prefs.lastBackup ? 'Última copia: ' + relTime(prefs.lastBackup) : 'Aún no has guardado ninguna copia.'}</div></div>
        <div class="st-btns"><button class="btn st-btn" data-a="restore">Restaurar</button><button class="btn primary" data-a="backup">Guardar copia</button></div>
      </div>
      <div class="st-row">
        <div class="st-txt"><div class="st-label">Recordarme hacer copia</div><div class="st-sub">Solo si has cambiado algo desde la última y no usas una carpeta de notas.</div></div>
        <div class="seg" data-pref="backupDays"><button data-v="0">Nunca</button><button data-v="3">Cada 3 días</button><button data-v="7">Cada semana</button><button data-v="30">Cada mes</button></div>
      </div>
      <div class="st-note">Las notas se guardan en este navegador. La copia (<b>.peniwiser</b>) reúne todas las notas,
        con sus audios e imágenes, en un solo archivo: guárdala en una carpeta de OneDrive, Google Drive o Dropbox.
        También se pueden restaurar las copias <b>.json</b> antiguas.</div>`;
    renderFolderRow();
    body.querySelector('[data-a="backup"]').addEventListener('click', exportBackup);
    body.querySelector('[data-a="restore"]').addEventListener('click', () => $('#importInput').click());
    const seg = body.querySelector('[data-pref="backupDays"]');
    const sync = () => { for (const b of seg.querySelectorAll('button')) b.classList.toggle('on', prefs.backupDays === Number(b.dataset.v)); };
    for (const b of seg.querySelectorAll('button')) b.addEventListener('click', () => { prefs.backupDays = Number(b.dataset.v); savePrefs(); sync(); checkBackupReminder(); });
    sync();
    const persistSub = body.querySelector('[data-f="persist"]'), persistBtn = body.querySelector('[data-a="persist"]');
    const showPersist = (on) => {
      persistSub.textContent = on
        ? 'Protegidas: el navegador no las borrará aunque falte espacio en el disco.'
        : 'Sin proteger: si el disco se llena, el navegador podría borrarlas. Haz copias a menudo.';
      persistBtn.hidden = on;
    };
    persistBtn.addEventListener('click', async () => {
      const on = await protectStorage();
      showPersist(on);
      if (!on) toast('El navegador no lo ha permitido todavía. Se concede al usar Peniwiser a menudo.');
    });
    try {
      showPersist(navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : false);
      const { usage = 0, quota = 0 } = navigator.storage ? await navigator.storage.estimate() : {};
      const n = metaCache.length + (metaCache.some((m) => m.id === note.id) ? 0 : 1);
      body.querySelector('[data-f="usage"]').textContent = `${fmtBytes(usage)} en ${n} ${n === 1 ? 'nota' : 'notas'}` + (quota ? ` · quedan ${fmtBytes(Math.max(0, quota - usage))} libres para Peniwiser` : '');
    } catch { body.querySelector('[data-f="usage"]').textContent = 'No disponible en este navegador.'; }
  }
  const PTR_COLORS = ['#1f2328', '#e03131', '#f76707', '#f59f00', '#2f9e44', '#1971c2', '#6741d9', '#c2255c'];

  /* ---- cerrar menús al pulsar fuera ---- */
  const isUi = (t) => [toolbar, flyout, layersEl, menuEl, $('#topbar'), zoomBox, $('#dictation'), settingsEl, hudEl, imgSelEl, wheelEl, backupEl, folderEl, lassoSelEl, dialogEl].some((el) => el.contains(t));
  document.addEventListener('pointerdown', (e) => {
    const t = e.target;
    // fijar la punta del puntero donde se toque
    if (aiming && !isUi(t)) {
      e.preventDefault(); e.stopPropagation();
      aimAt(e.clientX, e.clientY);
      finishAim(false);
      return;
    }
    // colocar la nota dictada donde se toque
    if (placing && !isUi(t)) {
      e.preventDefault(); e.stopPropagation();
      placeAt(e.clientX, e.clientY);
      dropPlacing();
      return;
    }
    if (selectedText) {
      const el = textEls.get(selectedText.id);
      if (!el || !el.contains(t)) { setSelectedText(null); renderTexts(); }
    }
    let closed = false;
    // tocar fuera de la imagen seleccionada la suelta (sin dibujar con ese toque)
    if (selectedImage && !isUi(t)) { selectImage(null); closed = true; }
    if (flyoutTool && !flyout.contains(t) && !toolbar.contains(t)) { closeFlyout(); closed = true; }
    if (menuOpen && !menuEl.contains(t) && !menuBtn.contains(t)) { toggleMenu(false); closed = true; }
    if (layersOpen && e.pointerType === 'touch' && !layersEl.contains(t)) setLayersOpen(false);
    if (titleEl.isContentEditable && t !== titleEl) titleEl.blur();
    if (closed && board.contains(t)) swallowNextDown();
  }, true);

  /* ============================ rueda de zoom ============================ */
  /*
   * Mientras se mantiene su tecla (o el botón lateral del lápiz, si así se configura)
   * aparece una rueda donde está el puntero. Al tocar y girar alrededor del círculo
   * central la pizarra se acerca (horario, "+") o se aleja (antihorario, "−") hacia ese punto.
   */
  const wheelEl = $('#zoomWheel');
  const WHEEL_R = 62, WHEEL_K = Math.log(4) / TAU; // una vuelta completa = ×4
  let wheel = null; // { cx, cy, rot, drag, fromPen }
  const polar = (a, r = WHEEL_R) => [Math.cos(a) * r, Math.sin(a) * r];
  const deg = (d) => (d * Math.PI) / 180;

  /** Arco de a0 a a1 (en grados, sentido de pantalla) con punta de flecha al final. */
  function wheelArc(a0, a1, cw, gid, label) {
    const [x0, y0] = polar(deg(a0)), [x1, y1] = polar(deg(a1));
    const t = deg(a1), dir = cw ? 1 : -1;
    const tx = -Math.sin(t) * dir, ty = Math.cos(t) * dir; // tangente en la punta
    const head = (sgn) => {
      const a = Math.atan2(-ty, -tx) + sgn * deg(32);
      return `M${x1},${y1}l${Math.cos(a) * 13},${Math.sin(a) * 13}`;
    };
    const [lx, ly] = polar(deg(a1) + dir * deg(-14), WHEEL_R + 20);
    return `
      <linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}">
        <stop offset="0" stop-color="var(--accent)" stop-opacity="0"/><stop offset="1" stop-color="var(--accent)" stop-opacity=".85"/>
      </linearGradient>
      <path class="zw-arc" stroke="url(#${gid})" d="M${x0},${y0}A${WHEEL_R},${WHEEL_R} 0 0 ${cw ? 1 : 0} ${x1},${y1}"/>
      <path class="zw-head" d="${head(1)}${head(-1)}"/>
      <text class="zw-lbl" x="${lx}" y="${ly}">${label}</text>`;
  }
  function wheelDown(x, y) {
    if (wheel || settingsOpen || live) return;
    wheel = { cx: x, cy: y, rot: 0, drag: null, fromPen: false };
    const S = (WHEEL_R + 40) * 2;
    wheelEl.innerHTML = `
      <svg class="zw" viewBox="${-S / 2} ${-S / 2} ${S} ${S}" style="left:${x - S / 2}px;top:${y - S / 2}px;width:${S}px;height:${S}px">
        <g class="zw-rot">${wheelArc(200, 330, true, 'zwa', '+')}${wheelArc(150, 20, false, 'zwb', '−')}</g>
        <circle class="zw-ring" r="17"/><circle class="zw-dot" r="3"/>
        <text class="zw-val" y="40"></text>
      </svg>`;
    wheelEl.hidden = false;
    cursorEl.hidden = true;
  }
  function wheelUp() {
    if (!wheel) return;
    wheel = null;
    wheelEl.hidden = true;
    wheelEl.classList.remove('turning');
    wheelEl.innerHTML = '';
  }
  const wheelAngle = (e) => Math.atan2(e.clientY - wheel.cy, e.clientX - wheel.cx);
  function wheelGrab(e) {
    wheelEl.setPointerCapture(e.pointerId);
    wheel.drag = { id: e.pointerId, a: wheelAngle(e) };
    wheelEl.classList.add('turning');
  }
  /** Botón lateral del lápiz: la rueda aparece donde toca y se gira sin soltar. */
  function wheelFromPen(e) {
    wheelDown(e.clientX, e.clientY);
    if (!wheel) return;
    wheel.fromPen = true;
    wheelGrab(e);
  }
  wheelEl.addEventListener('pointerdown', (e) => {
    if (!wheel) return;
    e.preventDefault();
    wheelGrab(e);
  });
  wheelEl.addEventListener('pointermove', (e) => {
    lastPointer.x = e.clientX; lastPointer.y = e.clientY;
    const d0 = wheel && wheel.drag;
    if (!d0 || e.pointerId !== d0.id) return;
    const a = wheelAngle(e);
    // cerca del centro el ángulo es inestable: solo se actualiza la referencia
    if (Math.hypot(e.clientX - wheel.cx, e.clientY - wheel.cy) < 14) { d0.a = a; return; }
    let da = a - d0.a;
    if (da > Math.PI) da -= TAU; else if (da < -Math.PI) da += TAU;
    d0.a = a;
    wheel.rot += da;
    zoomAt(wheel.cx, wheel.cy, Math.exp(da * WHEEL_K));
    wheelEl.querySelector('.zw-rot').style.transform = `rotate(${wheel.rot}rad)`;
    wheelEl.querySelector('.zw-val').textContent = fmtZoom(view.scale);
  });
  const wheelRelease = (e) => {
    if (!wheel || !wheel.drag || e.pointerId !== wheel.drag.id) return;
    wheel.drag = null;
    wheelEl.classList.remove('turning');
    if (wheel.fromPen) wheelUp();
  };
  wheelEl.addEventListener('pointerup', wheelRelease);
  wheelEl.addEventListener('pointercancel', wheelRelease);
  wheelEl.addEventListener('contextmenu', (e) => e.preventDefault());
  wheelEl.addEventListener('wheel', (e) => onWheel(e), { passive: false });

  /* ============================ zoom (esquina) ============================ */
  function buildZoomBox() {
    zoomBox.innerHTML = `
      <button class="ibtn" data-z="out" title="Alejar (Ctrl −)">${icon('minus')}</button>
      <button class="zval" title="Volver a 100% (Ctrl+0)"></button>
      <button class="ibtn" data-z="in" title="Acercar (Ctrl +)">${icon('plus')}</button>
      <button class="ibtn" data-z="fit" title="Ajustar a contenido (Shift+1)">${icon('fit')}</button>`;
    zoomBox.querySelector('[data-z="out"]').addEventListener('click', () => zoomAt(innerWidth / 2, innerHeight / 2, 1 / 1.25));
    zoomBox.querySelector('[data-z="in"]').addEventListener('click', () => zoomAt(innerWidth / 2, innerHeight / 2, 1.25));
    zoomBox.querySelector('[data-z="fit"]').addEventListener('click', fitContent);
    zoomBox.querySelector('.zval').addEventListener('click', resetZoom);
  }
  function updateZoom() { zoomBox.querySelector('.zval').textContent = fmtZoom(view.scale); }

  /* ============================ aviso ============================ */
  let toastTimer = 0;
  function toast(msg) {
    toastEl.textContent = tr(msg);
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
  }

  /* ============================ arranque ============================ */
  function onResize() {
    sizeCanvas(bgCanvas); sizeCanvas(imgCanvas);
    for (const c of layerCanvases.values()) sizeCanvas(c);
    if (flyoutTool) positionFlyout(flyoutTool);
    requestRender();
  }
  addEventListener('resize', onResize);

  async function init() {
    if (!prefs.voiceLang) prefs.voiceLang = defaultVoiceLang();
    rebuildKeyIndex();
    applyTheme();
    sizeCanvas(bgCanvas); sizeCanvas(imgCanvas);
    buildToolbar();
    buildLayersPanel();
    buildMenu();
    buildZoomBox();
    await Store.open();
    try { setMetaCache(await Store.allMeta()); } catch { setMetaCache([]); }
    const byRecent = metaCache.slice().sort((a, b) => b.updated - a.updated);
    const target = metaCache.find((m) => m.id === prefs.lastNoteId) || byRecent[0];
    if (!(target && await openNote(target.id))) setNote(createNote());
    // la pantalla de alta densidad puede cambiar al mover la ventana entre monitores
    let lastDpr = dpr();
    setInterval(() => { if (dpr() !== lastDpr) { lastDpr = dpr(); onResize(); } }, 1000);
    refreshMicDevices();
    protectStorage();
    refreshSttCached();
    // bienvenida solo la primera vez y sin notas (quien ya usaba Peniwiser no la necesita)
    if (!prefs.welcomed) {
      if (!metaCache.length && !window.peniwiserTest) showWelcome();
      prefs.welcomed = true; savePrefs();
    }
    folderInit().catch(folderFail).finally(checkBackupReminder);
    setInterval(checkBackupReminder, 3600000);
    if (window.peniwiserTest) window.peniwiserTest({ get note() { return note; }, get view() { return view; }, prefs, undo, redo, addLayer, saveNow, exportPNG, exportSVG, exportPDF, recognizeShape, composeNote, contentBounds, fitView, toggleRecording, toggleAudio, openSettings, Store, exportBackup, importBackup, useFolder, folderScan: () => folderScan(true), folderFlush, get folderState() { return folderState; }, get folderStatus() { return folderStatus; }, openNote, makeThumb, createTextNote, dropPlacing, insertImageFile, selectImage, get selectedImage() { return selectedImage; }, setLasso, get sel() { return sel; }, deleteSelection, duplicateSelection, copySelection, pasteStrokes, toggleMenu, openSearchHit, tr, UI_LANG, showWelcome, startDictation, get stt() { return stt; }, buildStroke, requestRender, zoomAt, renderStats, get rendered() { return rendered; } });
  }
  init();
})();
