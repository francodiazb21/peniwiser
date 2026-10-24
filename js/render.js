import { $, MAX_SCALE, MIN_SCALE, TAU, clamp, dpr, icon } from './util.js';
import { board, cursorEl, zoomBox } from './dom.js';
import { prefs } from './prefs.js';
import { Store } from './store.js';
import { drawStrokes } from './strokes.js';
import { note, scheduleSave, view } from './note.js';
import { live, onWheel } from './input.js';
import { positionSel } from './lasso.js';
import { drawTexts, lastPointer, renderTexts } from './texts.js';
import { positionImgSel } from './images.js';
import { layersOpen, renderLayersPanel, scheduleLayerThumbs } from './layers.js';
import { settingsOpen } from './settings.js';
import { reflectPt, renderMirrors } from './mirror.js';

/* ============================ lienzos ============================ */
export const bgCanvas = document.createElement('canvas');
board.appendChild(bgCanvas);
export const imgCanvas = document.createElement('canvas'); // imágenes: entre el fondo y las capas
board.appendChild(imgCanvas);
export const layerCanvases = new Map();
export const liveCache = document.createElement('canvas');   // capa activa sin el trazo en curso
export const liveStroke = document.createElement('canvas');  // parte consolidada del trazo en curso
export const liveTmp = document.createElement('canvas');     // composición por fotograma
export let liveCacheValid = false;

export function sizeCanvas(c) {
  const d = dpr();
  c.width = Math.max(1, Math.round(innerWidth * d));
  c.height = Math.max(1, Math.round(innerHeight * d));
  c.style.width = innerWidth + 'px';
  c.style.height = innerHeight + 'px';
}
export function syncLayerCanvases() {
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

export let colors = {};
export function readColors() {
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
export let raf = 0, needAll = false, contentDirty = true, rendered = null, settleTimer = 0, lastFull = 0;
export const dirtyLayers = new Set();
export const SETTLE_MS = 140;
export const renderStats = { full: 0, shift: 0, zoom: 0, why: {} }; // para las pruebas de fluidez
export function schedule() { if (!raf) raf = requestAnimationFrame(flush); }
export function requestRender() { needAll = true; contentDirty = true; liveCacheValid = false; schedule(); }
/** Pinta ya todo con la vista actual (antes de empezar un trazo). */
export function renderNow() { contentDirty = true; needAll = true; flush(); }
export function invalidateLive() { liveCacheValid = false; }
/** Solo cambió la vista (mover / zoom). */
export function requestView() { needAll = true; schedule(); }
export function requestLayer(l) { dirtyLayers.add(l); schedule(); }
export const renderedIsView = () => rendered && !rendered.zoomed && !refreshing && rendered.x === view.x && rendered.y === view.y && rendered.scale === view.scale;
export const paintCanvases = () => [imgCanvas, ...note.layers.filter((l) => l.visible).map((l) => layerCanvases.get(l.id)).filter(Boolean)];

export function flush() {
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
    renderMirrors();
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
export const snap = () => ({ x: view.x, y: view.y, scale: view.scale });
export let refreshing = null; // cola de lienzos por redibujar nítidos, uno por fotograma
export function paintOne(c) {
  if (c === imgCanvas) renderImages();
  else { const l = note.layers.find((x) => layerCanvases.get(x.id) === c); if (l) renderLayer(l); }
  c._rv = snap();
}
export function fullRender() {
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
export function applyXform() {
  for (const c of [imgCanvas, ...layerCanvases.values()]) {
    const rv = c._rv || rendered;
    const k = view.scale / rv.scale, tx = view.x - rv.x * k, ty = view.y - rv.y * k;
    const t = k === 1 && tx === 0 && ty === 0 ? '' : `translate(${tx}px, ${ty}px) scale(${k})`;
    if (c.style.transform !== t) c.style.transform = t;
  }
}
export function shiftRender() {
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
export function zoomPreview() {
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
export function startRefresh() {
  clearTimeout(settleTimer);
  if (refreshing) { refreshing.again = true; return; }
  snapView(); requestView(); // la vista queda en píxeles enteros (lo que se pinta ahora y lo que se mueva después)
  refreshing = { queue: paintCanvases().reverse(), again: false }; // de arriba abajo; las imágenes al final
  requestAnimationFrame(refreshStep);
}
export function refreshStep() {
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

export function renderLayer(l) {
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
export function matchSize(dst, src) {
  if (dst.width !== src.width || dst.height !== src.height) { dst.width = src.width; dst.height = src.height; }
}
/** Rellena un Path2D del trazo en curso (coordenadas locales) en el lienzo dado, opaco. */
export function fillLive(canvas, path) {
  const st = live.stroke, s = view.scale, d = dpr(), k = s * d;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(k, 0, 0, k, (st.ox * s + view.x) * d, (st.oy * s + view.y) * d);
  ctx.fillStyle = st.tool === 'eraser' ? '#000' : st.color;
  ctx.fill(path);
  // dibujo en espejo: el mismo contorno con cada transformación de la simetría (sin construir otro trazo)
  for (const r of live.mirrors) {
    const [cx, cy] = reflectPt(r, st.ox, st.oy);
    ctx.setTransform(k * r.a, k * r.b, k * r.c, k * r.d, (cx * s + view.x) * d, (cy * s + view.y) * d);
    ctx.fill(path);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

export function renderBg() {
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

export function contentBounds(n, onlyVisible = true) {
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
export const imgCache = new Map(); // id -> { bmp } | { loading: Promise } | { missing: true }
export function drawImages(ctx, images, v, W, H, d) {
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
export function renderImages() {
  const ctx = imgCanvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, imgCanvas.width, imgCanvas.height);
  if (note.images.length) drawImages(ctx, note.images, view, innerWidth, innerHeight, dpr());
}
/** Decodifica una imagen (también SVG, que createImageBitmap no siempre acepta). */
export async function decodeImage(blob) {
  try { return await createImageBitmap(blob); } catch { /* probar con <img> */ }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return await createImageBitmap(img, { resizeWidth: img.naturalWidth || 1024, resizeHeight: img.naturalHeight || 1024 });
  } finally { URL.revokeObjectURL(url); }
}
export function loadImage(id) {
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
export const loadAllImages = (n) => Promise.all(n.images.map((im) => loadImage(im.id)));
/** Libera los mapas de bits de las imágenes que la nota `n` no usa (las de notas cerradas). */
export function releaseImages(n) {
  const keep = new Set(n.images.map((im) => im.id));
  for (const [id, c] of imgCache) {
    if (keep.has(id) || c.loading) continue;
    if (c.bmp) c.bmp.close();
    imgCache.delete(id);
  }
}

export function fitView(b, W, H, margin) {
  const bw = Math.max(b[2] - b[0], 1e-300), bh = Math.max(b[3] - b[1], 1e-300);
  const s = clamp(Math.min((W - 2 * margin) / bw, (H - 2 * margin) / bh), MIN_SCALE, MAX_SCALE);
  return { scale: s, x: W / 2 - ((b[0] + b[2]) / 2) * s, y: H / 2 - ((b[1] + b[3]) / 2) * s };
}
/** Compone la nota entera (capas visibles) en ctx con la vista dada. */
export function composeNote(n, ctx, v, W, H, bg, layerFilter) {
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
export function makeThumb(n) {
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
export function zoomAt(sx, sy, f) {
  const ns = clamp(view.scale * f, MIN_SCALE, MAX_SCALE);
  const k = ns / view.scale;
  view.x = sx - (sx - view.x) * k;
  view.y = sy - (sy - view.y) * k;
  view.scale = ns;
  requestView();
  scheduleSave(false);
}
export function setView(v) { view.x = v.x; view.y = v.y; view.scale = v.scale; requestView(); scheduleSave(false); }
/** Al mover sin zoom, la vista cae en píxeles enteros de la pantalla: lo desplazado queda nítido. */
export function snapView() { const d = dpr(); view.x = Math.round(view.x * d) / d; view.y = Math.round(view.y * d) / d; }
export function fitContent() {
  const b = contentBounds(note);
  if (!b) { resetZoom(); return; }
  setView(fitView(b, innerWidth, innerHeight, 90));
}
export function resetZoom() { zoomAt(innerWidth / 2, innerHeight / 2, 1 / view.scale); }
export function fmtZoom(s) {
  const p = s * 100;
  if (p >= 1e5 || p < 0.01) return p.toExponential(1).replace('e+', 'e') + '%';
  if (p >= 10) return Math.round(p) + '%';
  if (p >= 1) return p.toFixed(1).replace(/\.0$/, '') + '%';
  return p.toPrecision(2) + '%';
}
export const screenToWorld = (x, y) => ({ x: (x - view.x) / view.scale, y: (y - view.y) / view.scale });

/* ============================ rueda de zoom ============================ */
/*
 * Mientras se mantiene su tecla (o el botón lateral del lápiz, si así se configura)
 * aparece una rueda donde está el puntero. Al tocar y girar alrededor del círculo
 * central la pizarra se acerca (horario, "+") o se aleja (antihorario, "−") hacia ese punto.
 */
export const wheelEl = $('#zoomWheel');
export const WHEEL_R = 62, WHEEL_K = Math.log(4) / TAU; // una vuelta completa = ×4
export let wheel = null; // { cx, cy, rot, drag, fromPen }
export const polar = (a, r = WHEEL_R) => [Math.cos(a) * r, Math.sin(a) * r];
export const deg = (d) => (d * Math.PI) / 180;

/** Arco de a0 a a1 (en grados, sentido de pantalla) con punta de flecha al final. */
export function wheelArc(a0, a1, cw, gid, label) {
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
export function wheelDown(x, y) {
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
export function wheelUp() {
  if (!wheel) return;
  wheel = null;
  wheelEl.hidden = true;
  wheelEl.classList.remove('turning');
  wheelEl.innerHTML = '';
}
export const wheelAngle = (e) => Math.atan2(e.clientY - wheel.cy, e.clientX - wheel.cx);
export function wheelGrab(e) {
  wheelEl.setPointerCapture(e.pointerId);
  wheel.drag = { id: e.pointerId, a: wheelAngle(e) };
  wheelEl.classList.add('turning');
}
/** Botón lateral del lápiz: la rueda aparece donde toca y se gira sin soltar. */
export function wheelFromPen(e) {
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
export const wheelRelease = (e) => {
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
export function buildZoomBox() {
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
export function updateZoom() { zoomBox.querySelector('.zval').textContent = fmtZoom(view.scale); }
