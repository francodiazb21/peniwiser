import { $, clamp, icon, uid } from './util.js';
import { board, cursorEl } from './dom.js';
import { toast } from './prefs.js';
import { buildStroke, xfPt } from './strokes.js';
import { activeLayer, note, scheduleSave, serStroke, view } from './note.js';
import { requestLayer, screenToWorld, syncLayerCanvases } from './render.js';
import { applyAction, pushHistory } from './history.js';
import { live, setLive } from './input.js';
import { closeFlyout, updateToolbar } from './toolbar.js';
import { CORNERS, lastPointer } from './texts.js';
import { selectImage, selectedImage } from './images.js';
import { renderLayersPanel } from './layers.js';
import { typing } from './keys.js';
import { mirrorMode, setMirrorMode } from './mirror.js';
import { handMode, setHandMode } from './hand.js';

/* ============================ selección con lazo ============================ */
/*
 * Con el lazo se rodean trazos de las capas visibles. La selección se mueve arrastrando el marco,
 * se escala (proporcional) desde las esquinas y gira con el asa de arriba. Mientras se arrastra, los trazos se pintan con una
 * transformación (st._xf) sin reconstruirlos; al soltar se sustituyen por copias transformadas
 * con ids nuevos (un trazo no cambia nunca después de creado: el guardado por bloques lo exige).
 */
export const lassoSelEl = $('#lassoSel');
export let lassoMode = false;
export let sel = null;       // { items: [{ layer, stroke }], bbox: [x0, y0, x1, y1] en mundo }
export let selDrag = null;   // { id, xf, c?, ax, ay, px, py, d0 }
export let strokeClip = null; // { tag, strokes: [serializados], bbox }

export function setLasso(on) {
  lassoMode = on;
  if (on && mirrorMode) setMirrorMode(false);
  if (on && handMode) setHandMode(false);
  if (!on) clearSelection();
  board.classList.toggle('lasso', on);
  if (on) { closeFlyout(); cursorEl.hidden = true; }
  updateToolbar();
}
export const selValid = () => sel && sel.items.every((it) => note.layers.includes(it.layer) && it.layer.strokes.includes(it.stroke));
export function selBBox(items) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { stroke: st } of items) {
    const r = st.size / 2; // el bbox del trazo ya incluye el grosor; margen por si acaso
    b[0] = Math.min(b[0], st.bbox[0] - r * 0.1); b[1] = Math.min(b[1], st.bbox[1] - r * 0.1);
    b[2] = Math.max(b[2], st.bbox[2] + r * 0.1); b[3] = Math.max(b[3], st.bbox[3] + r * 0.1);
  }
  return b;
}
export function setSelection(items) {
  if (!items.length) { clearSelection(); return; }
  if (selectedImage) selectImage(null);
  sel = { items, bbox: selBBox(items) };
  lassoSelEl.innerHTML = `
    <div class="is-box">${CORNERS.map((c) => `<i class="tn-rz" data-c="${c}" title="Arrastra para cambiar el tamaño"></i>`).join('')}<i class="ls-rot" title="Arrastra para girar"></i><span class="ls-deg"></span></div>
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
export function clearSelection() {
  if (!sel && lassoSelEl.hidden) return;
  if (sel) for (const it of sel.items) delete it.stroke._xf;
  sel = null; selDrag = null;
  lassoSelEl.hidden = true; lassoSelEl.innerHTML = '';
}
/** Caja de la selección en pantalla, con la transformación del arrastre en curso. */
export function positionSel() {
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
  // al girar, el marco gira con la selección (alrededor de su centro) y muestra los grados
  const r = selDrag && selDrag.rot ? selDrag.xf.r : 0;
  box.style.transform = r ? `rotate(${r}rad)` : '';
  const deg = Math.round(((r * 180) / Math.PI + 540) % 360 - 180);
  box.querySelector('.ls-deg').textContent = r ? deg + '°' : '';
  const bar = lassoSelEl.querySelector('.is-bar');
  bar.hidden = !!selDrag;
  const bw = bar.offsetWidth, bh = bar.offsetHeight;
  bar.style.left = clamp(sx0, 70, innerWidth - bw - 70) + 'px';
  // por encima deja sitio para el asa de giro
  bar.style.top = (sy0 - bh - 52 > 60 ? sy0 - bh - 52 : clamp(sy1 + 18, 60, innerHeight - bh - 70)) + 'px';
}

/* ---- dibujar el lazo ---- */
export function pointInPoly(x, y, P) {
  let inside = false;
  for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) {
    const xi = P[i], yi = P[i + 1], xj = P[j], yj = P[j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function lassoDown(e) {
  clearSelection();
  setLive({ kind: 'lasso', id: e.pointerId, pts: [e.clientX, e.clientY] });
  lassoSelEl.innerHTML = '<svg class="ls-path"><path/></svg>';
  lassoSelEl.hidden = false;
}
export function lassoMove(e) {
  const P = live.pts;
  if (Math.hypot(e.clientX - P[P.length - 2], e.clientY - P[P.length - 1]) < 3) return;
  P.push(e.clientX, e.clientY);
  let d = `M${P[0]} ${P[1]}`;
  for (let i = 2; i < P.length; i += 2) d += `L${P[i]} ${P[i + 1]}`;
  lassoSelEl.querySelector('.ls-path path').setAttribute('d', d + 'Z');
}
export function lassoUp() {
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
  selDrag = { id: e.pointerId, px: p.x, py: p.y, xf: { cx: 0, cy: 0, k: 1, dx: 0, dy: 0, r: 0 } };
  if (e.target.closest('.ls-rot')) {
    // girar alrededor del centro de la selección
    const X = selDrag.xf;
    X.cx = (x0 + x1) / 2; X.cy = (y0 + y1) / 2;
    selDrag.rot = { a0: Math.atan2(p.y - X.cy, p.x - X.cx) };
    lassoSelEl.classList.add('rotating');
  } else if (h) {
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
  if (selDrag.rot) {
    let r = Math.atan2(p.y - X.cy, p.x - X.cx) - selDrag.rot.a0;
    const step = Math.PI / 12, near = Math.round(r / step) * step; // se queda en múltiplos de 15° si se acerca
    if (Math.abs(r - near) < (2.5 * Math.PI) / 180) r = near;
    X.r = r;
  } else if (selDrag.d0) X.k = clamp(Math.hypot(p.x - selDrag.ax, p.y - selDrag.ay) / selDrag.d0, 0.02, 50);
  else { X.dx = p.x - selDrag.px; X.dy = p.y - selDrag.py; }
  for (const l of new Set(sel.items.map((it) => it.layer))) requestLayer(l);
  positionSel();
});
export const endSelDrag = (e) => {
  if (!selDrag || e.pointerId !== selDrag.id) return;
  const X = selDrag.xf;
  selDrag = null;
  lassoSelEl.classList.remove('resizing', 'rotating');
  for (const it of sel.items) delete it.stroke._xf;
  const s = view.scale;
  if (Math.abs(X.k - 1) < 1e-3 && Math.hypot(X.dx, X.dy) * s < 1 && Math.abs(X.r) < 1e-4) { positionSel(); return; }
  transformSelection(X);
};
lassoSelEl.addEventListener('pointerup', endSelDrag);
lassoSelEl.addEventListener('pointercancel', endSelDrag);

export function transformedStroke(st, X) {
  const pts = st.pts.slice();
  for (let i = 0; i < pts.length; i += 3) [pts[i], pts[i + 1]] = xfPt(X, pts[i], pts[i + 1]);
  const n = { id: uid(), tool: st.tool, color: st.color, opacity: st.opacity, size: st.size * X.k, pts };
  buildStroke(n, true);
  return n;
}
export function transformSelection(X) {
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
export function addStrokes(pairs) {
  const actions = pairs.map(({ layer, stroke }) => ({ type: 'add', layer, stroke, index: 0 }));
  for (const a of actions) { a.index = a.layer.strokes.length; a.layer.strokes.push(a.stroke); }
  pushHistory({ type: 'multi', actions });
  for (const l of new Set(pairs.map((p) => p.layer))) requestLayer(l);
  renderLayersPanel();
  scheduleSave(true);
  setSelection(pairs);
}
export function duplicateSelection() {
  if (!selValid()) return clearSelection();
  const off = 24 / view.scale, X = { cx: 0, cy: 0, k: 1, dx: off, dy: off };
  addStrokes(sel.items.map((it) => ({ layer: it.layer, stroke: transformedStroke(it.stroke, X) })));
}
export function deleteSelection() {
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
export function copySelection() {
  if (!selValid()) return false;
  strokeClip = { tag: 'peniwiser:trazos:' + uid(), strokes: sel.items.map((it) => serStroke(it.stroke)), bbox: sel.bbox.slice() };
  return true;
}
export function pasteStrokes() {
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
