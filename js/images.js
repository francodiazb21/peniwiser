import { $, clamp, icon, uid } from './util.js';
import { toast } from './prefs.js';
import { Store } from './store.js';
import { note, scheduleSave, view } from './note.js';
import { decodeImage, fitView, imgCache, requestRender, screenToWorld, setView } from './render.js';
import { pushHistory } from './history.js';
import { onWheel } from './input.js';
import { pasteStrokes, strokeClip } from './lasso.js';
import { setRangeFill } from './toolbar.js';
import { CORNERS, dropPlacing, lastPointer, placing, renderTexts, setSelectedText } from './texts.js';
import { renderLayersPanel } from './layers.js';
import { typing } from './keys.js';
import { settingsOpen } from './settings.js';

/* ============================ imágenes ============================ */
/*
 * Para no moverlas por accidente al dibujar encima, una imagen solo se mueve,
 * redimensiona o cambia de opacidad mientras está seleccionada (al insertarla o
 * desde el panel de capas). Seleccionada muestra un marco con arcos en las esquinas.
 */
export const imgSelEl = $('#imgSel');
export let selectedImage = null, imgDrag = null;
export function resetImgDrag() { imgDrag = null; }
export const IMG_MAX = 4096; // lado máximo guardado: suficiente como referencia y no satura la memoria
export const imgState = (im) => ({ x: im.x, y: im.y, w: im.w, h: im.h, opacity: im.opacity, visible: im.visible });
export function commitImgState(im, before) {
  const after = imgState(im);
  if (JSON.stringify(after) === JSON.stringify(before)) return;
  pushHistory({ type: 'imgState', im, before, after });
  scheduleSave(true);
  renderLayersPanel();
}

export async function insertImageFile(file, sx = innerWidth / 2, sy = innerHeight / 2) {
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
export function deleteImage(im) {
  const index = note.images.indexOf(im);
  if (index < 0) return;
  note.images.splice(index, 1);
  if (selectedImage === im) selectImage(null);
  pushHistory({ type: 'delImage', im, index });
  requestRender(); renderLayersPanel(); scheduleSave(true);
  toast('Imagen eliminada · Ctrl+Z para deshacer');
}

export function selectImage(im) {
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
export function syncImgBar() {
  const im = selectedImage;
  if (!im) return;
  imgSelEl.querySelector('.is-name').textContent = im.name;
  const op = imgSelEl.querySelector('.range');
  op.value = Math.round(im.opacity * 100);
  setRangeFill(op);
  imgSelEl.querySelector('.val').textContent = op.value + '%';
}
export function positionImgSel() {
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
export function goToImage(im) {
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
export const endImgDrag = (e) => {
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
export function pickImage() { $('#imageInput').click(); }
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
