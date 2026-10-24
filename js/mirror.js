import { $, esc, icon, uid } from './util.js';
import { board, cursorEl } from './dom.js';
import { toast, tr } from './prefs.js';
import { note, scheduleSave, view } from './note.js';
import { fitView, screenToWorld, setView } from './render.js';
import { pushHistory } from './history.js';
import { live, setLive } from './input.js';
import { closeFlyout, updateToolbar } from './toolbar.js';
import { lassoMode, setLasso } from './lasso.js';
import { renderLayersPanel } from './layers.js';
import { handMode, setHandMode } from './hand.js';

/* ============================ dibujo en espejo ============================ */
/*
 * Con la herramienta Espejo se traza una recta: es un eje de simetría. Mientras un eje está
 * visible, cada trazo (y cada borrado) se repite reflejado al otro lado de esa recta (la recta
 * entera, no solo el tramo dibujado). Con varios ejes visibles se combinan (ver symmetryGroup).
 * Los ejes son de la nota (note.mirrors) y se encienden y apagan en el panel de capas.
 */
export const mirrorEl = $('#mirrorAxes');
export let mirrorMode = false;
export const MIRROR_MIN_PX = 24;   // longitud mínima del eje en pantalla
export const SNAP_DEG = 4;         // cerca de un múltiplo de 45° la recta se endereza

export function setMirrorMode(on) {
  if (mirrorMode === on) return;
  mirrorMode = on;
  if (on && lassoMode) setLasso(false);
  if (on && handMode) setHandMode(false);
  board.classList.toggle('mirror', on);
  if (on) { closeFlyout(); cursorEl.hidden = true; toast('Traza una recta: será el eje del espejo (Esc cancela)'); }
  updateToolbar();
}
export const serMirror = (m) => ({ id: m.id, name: m.name, x1: m.x1, y1: m.y1, x2: m.x2, y2: m.y2, visible: m.visible });
export const visibleMirrors = () => note.mirrors.filter((m) => m.visible);

/*
 * Las transformaciones son afines, como setTransform: p' = (a·x + c·y + e, b·x + d·y + f).
 * Reflexión respecto a la recta que pasa por o = (x1, y1) con dirección (dx, dy):
 *   p' = R (p − o) + o,  R = [[A, B], [B, −A]],  A = (dx² − dy²) / L²,  B = 2·dx·dy / L²
 */
export function reflection(m) {
  const dx = m.x2 - m.x1, dy = m.y2 - m.y1, L2 = dx * dx + dy * dy;
  const A = (dx * dx - dy * dy) / L2, B = (2 * dx * dy) / L2;
  return { a: A, b: B, c: B, d: -A, e: m.x1 - (A * m.x1 + B * m.y1), f: m.y1 - (B * m.x1 - A * m.y1) };
}
export function reflectPt(r, x, y) { return [r.a * x + r.c * y + r.e, r.b * x + r.d * y + r.f]; }
/** p ↦ m(n(p)) */
export const compose = (m, n) => ({
  a: m.a * n.a + m.c * n.b, b: m.b * n.a + m.d * n.b, c: m.a * n.c + m.c * n.d, d: m.b * n.c + m.d * n.d,
  e: m.a * n.e + m.c * n.f + m.e, f: m.b * n.e + m.d * n.f + m.f,
});
const sameXf = (m, n) => {
  // holgura para los redondeos acumulados al componer (y ejes casi exactos)
  const tol = 1e-6 * Math.max(1, Math.abs(m.e), Math.abs(m.f), Math.abs(n.e), Math.abs(n.f));
  return Math.abs(m.a - n.a) < 1e-6 && Math.abs(m.b - n.b) < 1e-6 && Math.abs(m.c - n.c) < 1e-6 && Math.abs(m.d - n.d) < 1e-6
    && Math.abs(m.e - n.e) < tol && Math.abs(m.f - n.f) < tol;
};
/*
 * Con varios ejes, los reflejos también se reflejan entre sí (como un caleidoscopio): dos ejes
 * perpendiculares dan 4 copias; a 60°, 6. Si los ángulos no cierran (o los ejes son paralelos)
 * el grupo sería infinito: se corta en MAX_COPIES, empezando por las copias más directas.
 */
export const MAX_COPIES = 24;
export function symmetryGroup(refl) {
  const I = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  const all = [I];
  for (let i = 0; i < all.length && all.length < MAX_COPIES; i++) {
    for (const r of refl) {
      const x = compose(r, all[i]);
      if (!all.some((y) => sameXf(x, y))) all.push(x);
      if (all.length >= MAX_COPIES) break;
    }
  }
  return all.slice(1); // sin la identidad: el trazo original ya se dibuja
}
/** Refleja los puntos de un trazo [x, y, p, …] (la presión no cambia). */
export function reflectPts(r, pts) {
  const out = new Array(pts.length);
  for (let i = 0; i < pts.length; i += 3) {
    const [x, y] = reflectPt(r, pts[i], pts[i + 1]);
    out[i] = x; out[i + 1] = y; out[i + 2] = pts[i + 2];
  }
  return out;
}
/** Reflejos que se aplican al trazo que empieza ahora. */
export const liveReflections = () => (note.mirrors.length ? symmetryGroup(visibleMirrors().map(reflection)) : []);

/* ---- trazar un eje ---- */
export function mirrorDown(e) {
  const w = screenToWorld(e.clientX, e.clientY);
  setLive({ kind: 'mirror', id: e.pointerId, sx: e.clientX, sy: e.clientY, m: { x1: w.x, y1: w.y, x2: w.x, y2: w.y } });
  renderMirrors();
}
export function mirrorMove(e) {
  let x = e.clientX, y = e.clientY;
  const dx = x - live.sx, dy = y - live.sy, len = Math.hypot(dx, dy);
  // enderezar a horizontal, vertical o 45°; y respecto a los otros ejes, a múltiplos de 15°
  // (a mano nunca sale un ángulo exacto, y sin él los reflejos combinados no se cierran)
  const ang = Math.atan2(dy, dx);
  let best = null, bestErr = (SNAP_DEG * Math.PI) / 180;
  const tryStep = (base, step) => {
    const near = base + Math.round((ang - base) / step) * step;
    if (Math.abs(ang - near) < bestErr) { best = near; bestErr = Math.abs(ang - near); }
  };
  tryStep(0, Math.PI / 4);
  for (const m of visibleMirrors()) tryStep(Math.atan2(m.y2 - m.y1, m.x2 - m.x1), Math.PI / 12);
  if (best !== null) { x = live.sx + Math.cos(best) * len; y = live.sy + Math.sin(best) * len; }
  const w = screenToWorld(x, y);
  live.m.x2 = w.x; live.m.y2 = w.y;
  live.len = len;
  renderMirrors();
}
export function mirrorUp() {
  const { m, len } = live;
  setLive(null);
  if (!(len >= MIRROR_MIN_PX)) { renderMirrors(); toast('Traza una recta más larga para el eje'); return; }
  const axis = { id: uid(), name: nextMirrorName(), ...m, visible: true };
  note.mirrors.push(axis);
  pushHistory({ type: 'addMirror', m: axis, index: note.mirrors.length - 1 });
  setMirrorMode(false);
  renderMirrors(); renderLayersPanel(); scheduleSave(true);
  toast('Eje de simetría listo: lo que dibujes se reflejará');
}
export function nextMirrorName() {
  let n = note.mirrors.length + 1;
  const re = new RegExp('^' + tr('Eje') + ' (\\d+)$');
  for (const m of note.mirrors) { const r = re.exec(m.name); if (r) n = Math.max(n, +r[1] + 1); }
  return tr('Eje') + ' ' + n;
}

/* ---- panel de capas ---- */
export function setMirrorVisible(m, on) {
  m.visible = on;
  renderMirrors(); renderLayersPanel(); updateToolbar(); scheduleSave(true);
}
export function deleteMirror(m) {
  const index = note.mirrors.indexOf(m);
  if (index < 0) return;
  note.mirrors.splice(index, 1);
  pushHistory({ type: 'delMirror', m, index });
  renderMirrors(); renderLayersPanel(); updateToolbar(); scheduleSave(true);
  toast('Eje eliminado · Ctrl+Z para deshacer');
}
export function goToMirror(m) {
  const s = view.scale;
  const ax = m.x1 * s + view.x, ay = m.y1 * s + view.y, bx = m.x2 * s + view.x, by = m.y2 * s + view.y;
  if (clipLine(ax, ay, bx, by, 0, 0, innerWidth, innerHeight, 0, 1) && Math.hypot(bx - ax, by - ay) > 40) return;
  setView(fitView([Math.min(m.x1, m.x2), Math.min(m.y1, m.y2), Math.max(m.x1, m.x2), Math.max(m.y1, m.y2)], innerWidth, innerHeight, 120));
}
/** Miniatura del eje para la lista: una línea con su inclinación. */
export function mirrorChip(m) {
  const a = Math.atan2(m.y2 - m.y1, m.x2 - m.x1), c = Math.cos(a) * 11, s = Math.sin(a) * 11;
  return `<svg viewBox="0 0 46 26"><line x1="${23 - c * 1.6}" y1="${13 - s * 0.9}" x2="${23 + c * 1.6}" y2="${13 + s * 0.9}"/></svg>`;
}
export function mirrorRows() {
  const list = note.mirrors.slice().reverse();
  return list.length ? list.map((m) => `
    <div class="trow mrow ${m.visible ? '' : 'off'}" data-id="${m.id}" title="Ir al eje">
      <button class="ibtn meye" title="${m.visible ? 'Desactivar' : 'Activar'}">${icon(m.visible ? 'eye' : 'eyeOff')}</button>
      <span class="tchip mchip">${mirrorChip(m)}</span>
      <span class="tsnip mname" title="Doble clic para renombrar">${esc(m.name)}</span>
      <button class="ibtn tdel mdel" title="Eliminar eje">${icon('trash')}</button>
    </div>`).join('')
    : '<div class="lb-hint">Traza una recta con la herramienta Espejo para dibujar en simetría.</div>';
}

/* ---- ejes en pantalla ---- */
/** Recorta la recta A + t·(B − A), t ∈ [t0, t1], al rectángulo dado (Liang–Barsky). */
export function clipLine(ax, ay, bx, by, x0, y0, x1, y1, t0, t1) {
  const dx = bx - ax, dy = by - ay;
  for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return null; if (t > t0) t0 = t; }
    else { if (t < t0) return null; if (t < t1) t1 = t; }
  }
  return [ax + dx * t0, ay + dy * t0, ax + dx * t1, ay + dy * t1];
}
/** Dibuja los ejes visibles (y el que se está trazando) con la vista actual. */
export function renderMirrors() {
  if (!note) return;
  const axes = visibleMirrors();
  const drawing = live && live.kind === 'mirror' ? live.m : null;
  if (drawing) axes.push(drawing);
  if (!axes.length) { if (mirrorEl.innerHTML) mirrorEl.innerHTML = ''; return; }
  const s = view.scale, W = innerWidth, H = innerHeight, M = 20;
  const f = (v) => v.toFixed(1);
  let out = '';
  for (const m of axes) {
    const ax = m.x1 * s + view.x, ay = m.y1 * s + view.y, bx = m.x2 * s + view.x, by = m.y2 * s + view.y;
    const cls = m === drawing ? ' drawing' : '';
    if (ax === bx && ay === by) { out += `<circle class="ma-end${cls}" cx="${f(ax)}" cy="${f(ay)}" r="3.5"/>`; continue; }
    const full = clipLine(ax, ay, bx, by, -M, -M, W + M, H + M, -Infinity, Infinity);
    if (!full) continue;
    out += `<line class="ma-line${cls}" x1="${f(full[0])}" y1="${f(full[1])}" x2="${f(full[2])}" y2="${f(full[3])}"/>`;
    const seg = clipLine(ax, ay, bx, by, -M, -M, W + M, H + M, 0, 1);
    if (seg) out += `<line class="ma-seg${cls}" x1="${f(seg[0])}" y1="${f(seg[1])}" x2="${f(seg[2])}" y2="${f(seg[3])}"/>`;
    for (const [x, y] of [[ax, ay], [bx, by]]) if (x > -M && x < W + M && y > -M && y < H + M) out += `<circle class="ma-end${cls}" cx="${f(x)}" cy="${f(y)}" r="3.5"/>`;
  }
  mirrorEl.innerHTML = out;
}
