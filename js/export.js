import { $, esc } from './util.js';
import { toast } from './prefs.js';
import { Store } from './store.js';
import { buildStroke } from './strokes.js';
import { note, view } from './note.js';
import { colors, composeNote, contentBounds, loadAllImages } from './render.js';
import { drawTexts } from './texts.js';

/* ---- exportar / copias ---- */
export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export const blobToDataURL = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result);
  r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});
export const safeName = (s) => s.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'nota';
/** Encuadre común de las exportaciones: contenido visible + margen, a 2× el zoom actual. */
export function exportFrame(n, maxSide = 8192) {
  const b = contentBounds(n);
  if (!b) return null;
  const pad = 48, bw = b[2] - b[0], bh = b[3] - b[1];
  const s = Math.min(view.scale * 2, (maxSide - 2 * pad) / Math.max(bw, bh, 1e-300));
  return { b, s, W: Math.max(1, Math.ceil(bw * s + 2 * pad)), H: Math.max(1, Math.ceil(bh * s + 2 * pad)), v: { scale: s, x: pad - b[0] * s, y: pad - b[1] * s } };
}
export async function renderExport() {
  await loadAllImages(note);
  const f = exportFrame(note);
  if (!f) { toast('La nota está vacía'); return null; }
  const c = document.createElement('canvas');
  c.width = f.W; c.height = f.H;
  composeNote(note, c.getContext('2d'), f.v, f.W, f.H, colors.board);
  return c;
}
export async function exportPNG() {
  const c = await renderExport();
  if (c) c.toBlob((blob) => blob ? download(blob, safeName(note.name) + '.png') : toast('No se pudo exportar'), 'image/png');
}

/* ---- PDF: una página del tamaño del contenido con la imagen en alta resolución ---- */
export function pdfFromJpeg(jpeg, W, H, title) {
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
export async function exportPDF() {
  const c = await renderExport();
  if (!c) return;
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
  if (!blob) { toast('No se pudo exportar'); return; }
  download(pdfFromJpeg(new Uint8Array(await blob.arrayBuffer()), c.width, c.height, note.name), safeName(note.name) + '.pdf');
}

/* ---- SVG vectorial ---- */
export const n2 = (v) => +v.toFixed(2);
export const circleD = (x, y, r) => `M${n2(x + r)} ${n2(y)}A${n2(r)} ${n2(r)} 0 1 1 ${n2(x - r)} ${n2(y)}A${n2(r)} ${n2(r)} 0 1 1 ${n2(x + r)} ${n2(y)}Z`;
/** Trazado SVG de un trazo: repite su construcción sobre un objeto que imita a Path2D. */
export function strokeD(st, v) {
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
export function svgContext(out) {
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
export async function exportSVG() {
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
