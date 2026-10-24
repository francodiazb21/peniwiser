import { $, TAU, clamp, uid } from './util.js';
import { board, cursorEl } from './dom.js';
import { prefs, toast } from './prefs.js';
import { buildStroke, builderAdvance, builderPush, distPointSeg, newBuilder, strokeHit } from './strokes.js';
import { activeLayer, scheduleSave, view } from './note.js';
import { fillLive, invalidateLive, liveCacheValid, liveStroke, renderNow, renderedIsView, requestLayer, requestRender, requestView, screenToWorld, snapView, syncLayerCanvases, wheelFromPen, zoomAt } from './render.js';
import { pushHistory } from './history.js';
import { lassoDown, lassoMode, lassoMove, lassoUp } from './lasso.js';
import { lastPointer } from './texts.js';
import { renderLayersPanel } from './layers.js';
import { handDown, handHover, handMode, handMove, handUp } from './hand.js';
import { liveReflections, mirrorDown, mirrorMode, mirrorMove, mirrorUp, reflectPt, reflectPts } from './mirror.js';

/* ============================ entrada: lápiz / ratón / táctil ============================ */
export let live = null;           // gesto en curso
export let panKey = false;        // atajo "mover la pizarra" mantenido (Espacio por defecto)
export let swallowDown = false;   // el clic que cierra un menú no dibuja
export const touches = new Map();
export function setLive(v) { live = v; }
export function setPanKey(v) { panKey = v; }
export function swallowNextDown() { swallowDown = true; }

// cuánto sigue el trazo al lápiz en cada punto [lápiz, pincel]: menos = más suavizado
export const SMOOTH = { low: [0.82, 0.72], mid: [0.62, 0.5], high: [0.4, 0.32] };

export function pressureOf(e) {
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
  if (handMode && !eraserEnd) { handDown(e); return; }
  if (mirrorMode && !eraserEnd) { mirrorDown(e); return; }
  if (lassoMode && !eraserEnd) { lassoDown(e); return; }
  startStroke(e, eraserEnd ? 'eraser' : prefs.tool);
});

board.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') { touchMove(e); return; }
  const sideEraser = (e.buttons & 32) || (e.pointerType === 'pen' && (e.buttons & 2) && prefs.penSide === 'eraser');
  if (!live || live.kind !== 'pan') moveCursor(e.clientX, e.clientY, sideEraser ? 'eraser' : null);
  if (handMode && !live) handHover(e);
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
    if (live.shape) { dragShape(e); return; }
    if (live.snapped) { adjustShape(e); return; }
    for (const ev of list) addPoint(ev);
    advanceLive();
    shapeWatch(e);
  } else if (live.kind === 'erase') {
    for (const ev of list) eraseTo(ev);
  } else if (live.kind === 'lasso') {
    for (const ev of list) lassoMove(ev);
  } else if (live.kind === 'mirror') {
    mirrorMove(e);
  } else if (live.kind === 'move') {
    handMove(e);
  }
});

export const endPointer = (e) => {
  if (e.pointerType === 'touch') { touchUp(e); return; }
  if (!live || e.pointerId !== live.id) return;
  if (live.kind === 'pan') { board.classList.remove('panning'); live = null; moveCursor(e.clientX, e.clientY); return; }
  if (live.kind === 'draw') finishStroke(e);
  else if (live.kind === 'erase') finishErase();
  else if (live.kind === 'lasso') lassoUp();
  else if (live.kind === 'mirror') mirrorUp();
  else if (live.kind === 'move') handUp();
};
board.addEventListener('pointerup', endPointer);
board.addEventListener('pointercancel', endPointer);
board.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch' && !live) cursorEl.hidden = true; });
board.addEventListener('contextmenu', (e) => e.preventDefault());
export const onWheel = (e) => {
  e.preventDefault();
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
  const dy = e.deltaY * unit;
  if (e.shiftKey && !e.ctrlKey) { view.x -= dy; view.y -= e.deltaX * unit; snapView(); requestView(); scheduleSave(false); return; }
  zoomAt(e.clientX, e.clientY, Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)));
};
board.addEventListener('wheel', onWheel, { passive: false });
$('#texts').addEventListener('wheel', onWheel, { passive: false }); // zoom también sobre las notas

/* ---- táctil: 1 dedo mueve, 2 dedos zoom ---- */
export function touchCentroid() {
  let cx = 0, cy = 0;
  for (const p of touches.values()) { cx += p.x; cy += p.y; }
  cx /= touches.size; cy /= touches.size;
  let d = 0;
  if (touches.size >= 2) { const [a, b] = touches.values(); d = Math.hypot(a.x - b.x, a.y - b.y); }
  return { cx, cy, d };
}
export function touchDown(e) {
  if (live && live.kind !== 'pan') return; // palma mientras se dibuja con lápiz
  board.setPointerCapture(e.pointerId);
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
}
export function touchMove(e) {
  const p = touches.get(e.pointerId);
  if (!p) return;
  const a = touchCentroid();
  p.x = e.clientX; p.y = e.clientY;
  const b = touchCentroid();
  view.x += b.cx - a.cx; view.y += b.cy - a.cy;
  if (touches.size >= 2 && a.d > 0) zoomAt(b.cx, b.cy, b.d / a.d);
  else { snapView(); requestView(); scheduleSave(false); }
}
export function touchUp(e) { touches.delete(e.pointerId); }

/* ---- dibujo ---- */
export function startStroke(e, toolName) {
  // los lienzos deben estar pintados exactamente con la vista actual antes de dibujar
  if (!renderedIsView()) renderNow();
  const layer = activeLayer();
  if (!layer.visible) { layer.visible = true; syncLayerCanvases(); renderLayersPanel(); requestRender(); }
  const t = prefs.tools[toolName];
  const w = screenToWorld(e.clientX, e.clientY);
  if (toolName === 'eraser' && t.mode === 'stroke') {
    live = { kind: 'erase', id: e.pointerId, layer, erased: [], last: w, re: t.size / 2 / view.scale, mirrors: liveReflections() };
    eraseTo(e);
    return;
  }
  const stroke = {
    id: uid(), tool: toolName,
    color: toolName === 'eraser' ? '#000000' : t.color,
    opacity: t.opacity, size: t.size / view.scale, pts: [],
  };
  shapeStop();
  live = { kind: 'draw', id: e.pointerId, layer, stroke, sm: null, b: newBuilder(), tail: null, mirrors: liveReflections() };
  invalidateLive();
  if (toolName === 'shape') {
    live.shape = { kind: t.kind, x0: w.x, y0: w.y, sx: e.clientX, sy: e.clientY, moved: false };
    setLivePoints(dragShapePoints(t.kind, w.x, w.y, w.x, w.y, stroke.size));
    return;
  }
  addPoint(e);
  advanceLive();
}
export function addPoint(e) {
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
export function advanceLive() {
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
export const SHAPE_HOLD_MS = 550;
export const SHAPE_NAMES = { line: 'Línea recta', arrow: 'Flecha', rect: 'Rectángulo', circle: 'Círculo', ellipse: 'Elipse', triangle: 'Triángulo' };
export let shapeTimer = 0, shapeAnchor = null;
export function shapeWatch(e) {
  if (!prefs.shapes || !live || live.kind !== 'draw' || live.snapped || live.stroke.tool === 'eraser') return;
  if (shapeAnchor && Math.hypot(e.clientX - shapeAnchor.x, e.clientY - shapeAnchor.y) < 4) return; // temblor de la mano
  shapeAnchor = { x: e.clientX, y: e.clientY };
  clearTimeout(shapeTimer);
  shapeTimer = setTimeout(snapShape, SHAPE_HOLD_MS);
}
export function shapeStop() { clearTimeout(shapeTimer); shapeTimer = 0; shapeAnchor = null; }

/** Reconoce la forma de los puntos [x, y, p, …] (mundo). Devuelve null si no se parece a ninguna. */
export function recognizeShape(pts) {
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
export function shapePoints(s) {
  const out = [], P = (x, y) => out.push(x, y, s.p);
  if (s.kind === 'line') {
    for (let i = 0; i <= 16; i++) P(s.sx + ((s.ex - s.sx) * i) / 16, s.sy + ((s.ey - s.sy) * i) / 16);
  } else if (s.kind === 'rect') {
    return polyPoints([[s.cx - s.rx, s.cy - s.ry], [s.cx + s.rx, s.cy - s.ry], [s.cx + s.rx, s.cy + s.ry], [s.cx - s.rx, s.cy + s.ry]], true, s.p);
  } else {
    for (let i = 0; i <= 72; i++) { const a = (i / 72) * TAU - Math.PI / 2; P(s.cx + Math.cos(a) * s.rx, s.cy + Math.sin(a) * s.ry); }
    P(s.cx + Math.cos(TAU / 72 - Math.PI / 2) * s.rx, s.cy + Math.sin(TAU / 72 - Math.PI / 2) * s.ry); // solapar el cierre
  }
  return out;
}
/** Puntos de una línea quebrada (cerrada o no) con las esquinas casi en ángulo vivo. */
export function polyPoints(c, closed, p) {
  const out = [], P = (x, y) => out.push(x, y, p), n = c.length;
  for (let e = 0; e < (closed ? n : n - 1); e++) {
    const [ax, ay] = c[e], [bx, by] = c[(e + 1) % n];
    // puntos más juntos cerca de las esquinas: así quedan casi en ángulo recto
    for (const t of [0, 0.01, 0.03, 0.25, 0.5, 0.75, 0.97, 0.99]) P(ax + (bx - ax) * t, ay + (by - ay) * t);
  }
  if (closed) { P(c[0][0], c[0][1]); P(c[0][0] + (c[1][0] - c[0][0]) * 0.01, c[0][1] + (c[1][1] - c[0][1]) * 0.01); }
  else P(c[n - 1][0], c[n - 1][1]);
  return out;
}

/* ---- herramienta Formas: se arrastra de una esquina a la otra (línea y flecha: de punta a punta) ---- */
export const SHAPE_KINDS = ['line', 'arrow', 'rect', 'circle', 'ellipse', 'triangle'];
export function dragShapePoints(kind, x0, y0, x1, y1, size) {
  if (kind === 'line') return shapePoints({ kind, p: 1, sx: x0, sy: y0, ex: x1, ey: y1 });
  if (kind === 'arrow') {
    const L = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0);
    const h = Math.min(L * 0.35, Math.max(size * 4, L * 0.18)), w = deg2rad(28);
    const hl = [x1 - Math.cos(a - w) * h, y1 - Math.sin(a - w) * h], hr = [x1 - Math.cos(a + w) * h, y1 - Math.sin(a + w) * h];
    return polyPoints([[x0, y0], [x1, y1], hl, [x1, y1], hr], false, 1);
  }
  if (kind === 'circle') { // cuadrado: el lado mayor del arrastre
    const r = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    x1 = x0 + (x1 < x0 ? -r : r); y1 = y0 + (y1 < y0 ? -r : r);
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = Math.abs(x1 - x0) / 2, ry = Math.abs(y1 - y0) / 2;
  if (kind === 'triangle') return polyPoints([[cx, cy - ry], [cx + rx, cy + ry], [cx - rx, cy + ry]], true, 1);
  return shapePoints({ kind: kind === 'rect' ? 'rect' : 'ellipse', p: 1, cx, cy, rx, ry });
}
const deg2rad = (d) => (d * Math.PI) / 180;
export function dragShape(e) {
  const sh = live.shape, w = screenToWorld(e.clientX, e.clientY);
  if (Math.hypot(e.clientX - sh.sx, e.clientY - sh.sy) >= 3) sh.moved = true;
  setLivePoints(dragShapePoints(sh.kind, sh.x0, sh.y0, w.x, w.y, live.stroke.size));
}

/** Sustituye los puntos del trazo en curso y reconstruye su dibujo. */
export function setLivePoints(pts) {
  const st = live.stroke, n = pts.length / 3;
  st.pts = pts; st.ox = pts[0]; st.oy = pts[1];
  const b = newBuilder();
  for (let i = 0; i < n; i++) builderPush(st, b, pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2], true);
  live.b = b; live.tail = null;
  invalidateLive();
  advanceLive();
}
export function snapShape() {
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
export function adjustShape(e) {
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

export function finishStroke() {
  shapeStop();
  const { stroke, layer, mirrors } = live;
  const pts = stroke.pts;
  if (live.shape && !live.shape.moved) { live = null; invalidateLive(); requestLayer(layer); return; } // un toque sin arrastrar
  // terminar exactamente donde se levantó el lápiz (salvo si se convirtió en forma)
  if (live.lastRaw && pts.length >= 3 && !live.snapped) {
    const lx = pts[pts.length - 3], ly = pts[pts.length - 2];
    if (lx !== live.lastRaw.x || ly !== live.lastRaw.y) pts.push(live.lastRaw.x, live.lastRaw.y, pts[pts.length - 1]);
  }
  live = null;
  invalidateLive();
  if (!pts.length) return;
  // dibujo en espejo: una copia reflejada por cada eje visible (se deshacen juntas)
  const twins = mirrors.map((r) => ({ id: uid(), tool: stroke.tool, color: stroke.color, opacity: stroke.opacity, size: stroke.size, pts: reflectPts(r, pts) }));
  const adds = [stroke, ...twins].map((st) => {
    buildStroke(st, true);
    const index = layer.strokes.length;
    layer.strokes.push(st);
    return { type: 'add', layer, stroke: st, index };
  });
  pushHistory(adds.length > 1 ? { type: 'multi', actions: adds } : adds[0]);
  requestLayer(layer);
  scheduleSave(true);
}

/* ---- borrador de trazos ---- */
export function eraseTo(e) {
  const w = screenToWorld(e.clientX, e.clientY);
  const a = live.last;
  let hit = false;
  for (const st of live.layer.strokes) {
    if (st._erased || st.tool === 'eraser') continue;
    if (strokeHit(st, a.x, a.y, w.x, w.y, live.re) || live.mirrors.some((r) => {
      const [ax, ay] = reflectPt(r, a.x, a.y), [bx, by] = reflectPt(r, w.x, w.y);
      return strokeHit(st, ax, ay, bx, by, live.re);
    })) { st._erased = true; live.erased.push(st); hit = true; }
  }
  live.last = w;
  if (hit) requestLayer(live.layer);
}
export function finishErase() {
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
export function moveCursor(x, y, forceTool) {
  if ((lassoMode || mirrorMode || handMode) && !forceTool) { cursorEl.hidden = true; return; }
  const t = forceTool || prefs.tool;
  const size = Math.max(prefs.tools[t].size, 5);
  cursorEl.style.width = cursorEl.style.height = size + 'px';
  cursorEl.style.transform = `translate(${x - size / 2}px, ${y - size / 2}px)`;
  cursorEl.classList.toggle('eraser', t === 'eraser');
  cursorEl.hidden = panKey;
}
