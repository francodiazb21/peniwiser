import { board, cursorEl } from './dom.js';
import { note, scheduleSave, view } from './note.js';
import { requestLayer, screenToWorld } from './render.js';
import { strokeHit } from './strokes.js';
import { applyAction, pushHistory } from './history.js';
import { live, setLive } from './input.js';
import { closeFlyout, updateToolbar } from './toolbar.js';
import { lassoMode, pointInPoly, setLasso, transformedStroke } from './lasso.js';
import { mirrorMode, setMirrorMode } from './mirror.js';

/* ============================ herramienta Mano ============================ */
/*
 * Con la mano se arrastra directamente un trazo o una forma (la de más arriba bajo el lápiz; en las
 * formas cerradas vale tocar por dentro). Fuera de cualquier trazo, la mano mueve la pizarra.
 * Mientras se arrastra, el trazo se pinta con st._xf (como el lazo); al soltar se sustituye por
 * una copia desplazada, que se deshace con Ctrl+Z.
 */
export let handMode = false;
export const HAND_HIT_PX = 8; // tolerancia alrededor del trazo, en pantalla

export function setHandMode(on) {
  if (handMode === on) return;
  handMode = on;
  if (on) {
    if (lassoMode) setLasso(false);
    if (mirrorMode) setMirrorMode(false);
    closeFlyout(); cursorEl.hidden = true;
  }
  board.classList.toggle('hand', on);
  board.classList.remove('hand-over');
  updateToolbar();
}

/** Trazo de más arriba (capas visibles) bajo el punto de pantalla (x, y), o null. */
export function strokeAt(x, y) {
  const w = screenToWorld(x, y), re = HAND_HIT_PX / view.scale;
  for (let li = note.layers.length - 1; li >= 0; li--) {
    const layer = note.layers[li];
    if (!layer.visible) continue;
    for (let i = layer.strokes.length - 1; i >= 0; i--) {
      const st = layer.strokes[i], b = st.bbox;
      if (st.tool === 'eraser' || !b || w.x < b[0] - re || w.x > b[2] + re || w.y < b[1] - re || w.y > b[3] + re) continue;
      if (strokeHit(st, w.x, w.y, w.x, w.y, re) || (st.tool === 'shape' && insideShape(st, w.x, w.y))) return { layer, stroke: st };
    }
  }
  return null;
}
function insideShape(st, x, y) {
  const P = [];
  for (let i = 0; i < st.pts.length; i += 3) P.push(st.pts[i], st.pts[i + 1]);
  return pointInPoly(x, y, P);
}

export function handDown(e) {
  const hit = strokeAt(e.clientX, e.clientY);
  if (!hit) { // fuera de los trazos: mover la pizarra
    setLive({ kind: 'pan', id: e.pointerId, x: e.clientX, y: e.clientY });
    board.classList.add('panning');
    return;
  }
  const p = screenToWorld(e.clientX, e.clientY);
  const xf = { cx: 0, cy: 0, k: 1, dx: 0, dy: 0, r: 0 };
  hit.stroke._xf = xf;
  setLive({ kind: 'move', id: e.pointerId, item: hit, px: p.x, py: p.y, xf });
  board.classList.add('moving');
  requestLayer(hit.layer);
}
export function handMove(e) {
  const p = screenToWorld(e.clientX, e.clientY);
  live.xf.dx = p.x - live.px; live.xf.dy = p.y - live.py;
  requestLayer(live.item.layer);
}
export function handUp() {
  const { item: { layer, stroke }, xf } = live;
  setLive(null);
  board.classList.remove('moving');
  delete stroke._xf;
  if (Math.hypot(xf.dx, xf.dy) * view.scale < 1) { requestLayer(layer); return; }
  const a = { type: 'replace', items: [{ layer, old: stroke, neu: transformedStroke(stroke, xf) }] };
  applyAction(a, true);
  pushHistory(a);
  requestLayer(layer);
  scheduleSave(true);
}
/** Cursor: "mover" sobre un trazo, mano abierta fuera. */
export function handHover(e) {
  if (live) return;
  board.classList.toggle('hand-over', !!strokeAt(e.clientX, e.clientY));
}
