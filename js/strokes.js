import { TAU, clamp } from './util.js';

/* ============================ geometría de trazos ============================ */
export function pressureRadius(tool, R, p) {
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
export const THIN = 0.35; // distancia mínima entre puntos, relativa al radio

export function newBuilder() {
  return { P: [], L: 0, lx: 0, ly: 0, committed: 0, em: newEmitter(), bb: [Infinity, Infinity, -Infinity, -Infinity], path: new Path2D() };
}
/** Añade un punto (coordenadas de mundo). Devuelve false si se descarta por estar demasiado cerca. */
export function builderPush(st, b, wx, wy, p, force) {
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
export function segSamples(P, m, i, out) {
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

export function newEmitter() { return { n: 0, px: 0, py: 0, pr: 0, pc: false, dx: 0, dy: 0, pa: 0, hasDir: false }; }
export function circle(path, x, y, r) { path.moveTo(x + r, y); path.arc(x, y, r, 0, TAU); }
/** Emite un punto del trazo: envolvente desde el anterior y, si hace falta, círculo de unión. */
export function emit(em, path, bb, x, y, r) {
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
export function finishEmit(em, path) { if (em.n && !em.pc) circle(path, em.px, em.py, em.pr); }
/** Emite los segmentos [from, to) del trazo. */
export function emitSegments(P, path, em, bb, from, to) {
  const m = P.length / 3, tmp = [];
  for (let i = from; i < to; i++) {
    tmp.length = 0;
    segSamples(P, m, i, tmp);
    for (let k = 0; k < tmp.length; k += 3) emit(em, path, bb, tmp[k], tmp[k + 1], tmp[k + 2]);
  }
}
export function emitTail(P, path, em, bb, from) {
  const m = P.length / 3;
  emitSegments(P, path, em, bb, from, m - 1);
  emit(em, path, bb, P[(m - 1) * 3], P[(m - 1) * 3 + 1], P[(m - 1) * 3 + 2]);
  finishEmit(em, path);
}

/** Construcción completa del trazo (al terminarlo o al cargar una nota). Con `out`, solo
 *  emite su contorno en ese objeto (para exportar a SVG) sin tocar el trazo. */
export function buildStroke(st, final, out) {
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
export function builderAdvance(b) {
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

/** Transformación de una selección del lazo: escala k y giro r alrededor de (cx, cy), y desplazamiento. */
export function xfPt(X, x, y) {
  const u = x - X.cx, v = y - X.cy, c = Math.cos(X.r || 0) * X.k, s = Math.sin(X.r || 0) * X.k;
  return [X.cx + c * u - s * v + X.dx, X.cy + s * u + c * v + X.dy];
}
/** r (opcional): solo los trazos que tocan ese rectángulo de pantalla [x0, y0, x1, y1]. */
export function drawStrokes(ctx, strokes, v, W, H, d, r) {
  const s = v.scale;
  const x0 = ((r ? r[0] : 0) - v.x) / s, y0 = ((r ? r[1] : 0) - v.y) / s;
  const x1 = ((r ? r[2] : W) - v.x) / s, y1 = ((r ? r[3] : H) - v.y) / s;
  const k = s * d;
  for (const st of strokes) {
    if (st._erased || !st.path) continue;
    const X = st._xf; // selección que se está moviendo, escalando o girando
    let b = st.bbox, ox = st.ox, oy = st.oy, kc = k, ks = 0;
    if (X) {
      const q = [xfPt(X, b[0], b[1]), xfPt(X, b[2], b[1]), xfPt(X, b[2], b[3]), xfPt(X, b[0], b[3])];
      b = [Math.min(...q.map((p) => p[0])), Math.min(...q.map((p) => p[1])), Math.max(...q.map((p) => p[0])), Math.max(...q.map((p) => p[1]))];
      [ox, oy] = xfPt(X, ox, oy);
      kc = k * X.k * Math.cos(X.r || 0); ks = k * X.k * Math.sin(X.r || 0);
    }
    if (b[2] < x0 || b[0] > x1 || b[3] < y0 || b[1] > y1) continue;
    if ((b[2] - b[0]) * s < 0.15 && (b[3] - b[1]) * s < 0.15) continue; // invisible a este zoom
    ctx.globalCompositeOperation = st.tool === 'eraser' ? 'destination-out' : 'source-over';
    ctx.globalAlpha = st.opacity;
    ctx.fillStyle = st.tool === 'eraser' ? '#000' : st.color;
    ctx.setTransform(kc, ks, -ks, kc, (ox * s + v.x) * d, (oy * s + v.y) * d);
    ctx.fill(st.path);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

export function distPointSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
export function segSegDist(ax, ay, bx, by, cx, cy, dx, dy) {
  const o = (px, py, qx, qy, rx, ry) => (qx - px) * (ry - py) - (qy - py) * (rx - px);
  const d1 = o(ax, ay, bx, by, cx, cy), d2 = o(ax, ay, bx, by, dx, dy);
  const d3 = o(cx, cy, dx, dy, ax, ay), d4 = o(cx, cy, dx, dy, bx, by);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(
    distPointSeg(ax, ay, cx, cy, dx, dy), distPointSeg(bx, by, cx, cy, dx, dy),
    distPointSeg(cx, cy, ax, ay, bx, by), distPointSeg(dx, dy, ax, ay, bx, by),
  );
}
export function strokeHit(st, ax, ay, bx, by, re) {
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
