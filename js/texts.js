import { $, TAU, clamp, icon, uid } from './util.js';
import { toast } from './prefs.js';
import { note, scheduleSave, view } from './note.js';
import { colors, screenToWorld, setView } from './render.js';
import { pushHistory } from './history.js';
import { sel } from './lasso.js';
import { player, startDictation, stopAudio, toggleAudio } from './voice.js';
import { renderLayersPanel } from './layers.js';

/* ============================ notas de texto ============================ */
export function setSelectedText(t) { selectedText = t; }
/** Al cambiar de nota: ninguna nota de texto seleccionada, colocándose, arrastrándose… */
export function resetTextState() { selectedText = null; placing = null; textDrag = null; aiming = null; resizeDrag = null; tipDrag = null; }
/*
 * Cada nota de texto vive en el mundo: x, y (esquina superior izquierda), fs
 * (tamaño de letra) y mw (ancho máximo) en unidades de mundo, así escala con el
 * zoom igual que el dibujo. w y h se miden del DOM y se usan para límites,
 * miniaturas y exportación.
 */
export const textsEl = $('#texts');
export const textEls = new Map();
export let selectedText = null;
export let placing = null;        // nota recién dictada que sigue al puntero hasta colocarla
export let textDrag = null;
export const lastPointer = { x: innerWidth / 2, y: innerHeight / 2 };
export const TEXT_FS = 20, TEXT_MW = 320; // px de pantalla al crearla

export const isAudio = (t) => t.kind === 'audio';
export const fmtDur = (s) => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
export const AUDIO_BARS = 24;

/*
 * Controles de cada nota: en las esquinas, un arco para redimensionar (sigue la curva);
 * en el centro de cada lado, un punto rojo que crea una flecha hacia el dibujo desde ahí.
 */
export const CORNERS = ['tl', 'tr', 'bl', 'br'];
export const SIDES = ['t', 'r', 'b', 'l'];
export const SIDE_NORMAL = { t: [0, -1], r: [1, 0], b: [0, 1], l: [-1, 0] };
export const handlesHtml = (tip = 'Arrastra para cambiar el tamaño') => `<div class="tn-h">${
  CORNERS.map((c) => `<i class="tn-rz" data-c="${c}" title="${tip}"></i>`).join('')}${
  SIDES.map((c) => `<i class="tn-pt" data-c="${c}" title="Señalar un punto del dibujo"></i>`).join('')}</div>`;
/** Las flechas antiguas salían de las esquinas: pasan al lado que mejor mira hacia su punta. */
export function sideFor(t, p, taken) {
  const w = t.w || t.mw, h = t.h || t.fs * 2;
  const dx = p.x - (t.x + w / 2), dy = p.y - (t.y + h / 2);
  return SIDES.filter((c) => !taken.has(c))
    .sort((a, b) => (SIDE_NORMAL[b][0] * dx + SIDE_NORMAL[b][1] * dy) - (SIDE_NORMAL[a][0] * dx + SIDE_NORMAL[a][1] * dy))[0];
}
export function migratePtrs(t, ptrs) {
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

export function makeTextEl(t) {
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
    <div class="tn-text"></div>${handlesHtml('Arrastra para cambiar ancho y alto. Con el botón lateral o Mayús, proporcional')}`;
  return el;
}

/* ---- estado editable de una nota (para deshacer tamaño y punteros) ---- */
export const textState = (t) => ({ x: t.x, y: t.y, fs: t.fs, mw: t.mw, bw: t.bw || 0, bh: t.bh || 0, ptrs: (t.ptrs || []).map((p) => ({ ...p })) });
export function applyTextState(t, st) {
  Object.assign(t, st, { ptrs: st.ptrs.map((p) => ({ ...p })) });
  const el = textEls.get(t.id);
  if (el) el._measure = true;
}
/** Registra en el historial el cambio desde `before` (si lo hubo). */
export function commitTextState(t, before) {
  const after = textState(t);
  if (JSON.stringify(after) === JSON.stringify(before)) return;
  pushHistory({ type: 'textState', t, before, after });
  scheduleSave(true);
}
/** Centro del lado c en coordenadas de mundo, y hacia dónde mira ese lado: de ahí sale la flecha. */
export function anchorPoint(t, c) {
  const w = t.w || t.mw, h = t.h || t.fs * 2, [nx, ny] = SIDE_NORMAL[c];
  return { x: t.x + w / 2 + (nx * w) / 2, y: t.y + h / 2 + (ny * h) / 2, nx, ny };
}
export function scaleText(t, f) {
  const before = textState(t);
  const fs = clamp(t.fs * f, t.fs * 0.2, t.fs * 5);
  const k = fs / t.fs;
  t.fs = fs; t.mw *= k;
  if (t.bw) { t.bw *= k; t.bh *= k; }
  textEls.get(t.id)._measure = true;
  renderTexts();
  commitTextState(t, before);
}
export function renderTexts() {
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
export function positionText(t, el) {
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
export function textById(id) { return note.texts.find((t) => t.id === id); }

/* ---- punteros: línea desde la esquina de la nota hasta un punto del dibujo ---- */
export const SVG_NS = 'http://www.w3.org/2000/svg';
export const ptrSvg = document.createElementNS(SVG_NS, 'svg');
ptrSvg.id = 'tptrs';
textsEl.prepend(ptrSvg); // debajo de las notas: la línea "sale" de detrás de la esquina
export const ptrEls = new Map(); // "idNota:esquina" -> { g, line, ring, dot, hit }
export let aiming = null;        // puntero recién creado cuya punta sigue al lápiz: { t, p, before }
export let tipDrag = null, resizeDrag = null;

/*
 * Flecha curva del lado de la nota (a, que mira hacia n) a la punta (b): sale perpendicular
 * al lado y se curva hacia donde apunta (recta si apunta de frente). Curva cuadrática con
 * punta de flecha alineada con la llegada. head = largo de la punta.
 */
export function arrowGeom(ax, ay, nx, ny, bx, by, head) {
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

export function renderPointers() {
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
export function ptrOf(t, c) { return (t.ptrs || []).find((p) => p.c === c); }
/** Punto rojo de un lado: crea una flecha (la punta sigue al lápiz) o quita la que hay. */
export function togglePointer(t, c) {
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
export function aimAt(sx, sy) {
  const w = screenToWorld(sx, sy);
  aiming.p.x = w.x; aiming.p.y = w.y;
  renderPointers();
}
export function finishAim(cancel) {
  const { t, p, before } = aiming;
  aiming = null;
  if (cancel) t.ptrs.splice(t.ptrs.indexOf(p), 1);
  else commitTextState(t, before);
  renderTexts();
}

/* ---- redimensionar desde una esquina (la opuesta queda fija) ---- */
export function startResize(e, t, el, c) {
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
export function moveResize(e) {
  const { t, el, c, x0, y0, w0, h0, fs0, gx, gy, mw0, bw0, bh0 } = resizeDrag;
  const left = c[1] === 'l', top = c[0] === 't';
  const ax = left ? x0 + w0 : x0, ay = top ? y0 + h0 : y0; // esquina opuesta
  const p = screenToWorld(e.clientX, e.clientY);
  p.x -= gx; p.y -= gy;
  const w = left ? ax - p.x : p.x - ax, h = top ? ay - p.y : p.y - ay;
  if (isAudio(t) || e.shiftKey || (e.buttons & 2)) {
    // escala proporcional (siempre en las notas de voz; en las de texto, con Mayús o el botón lateral):
    // la esquina arrastrada proyectada sobre la diagonal de la nota.
    // Caja y letra crecen juntas, así el texto conserva sus saltos de línea.
    const minK = 7 / (fs0 * view.scale); // la letra no baja de ~7 px en pantalla
    const k = Math.max(minK, (w * w0 + h * h0) / (w0 * w0 + h0 * h0));
    t.fs = fs0 * k;
    t.mw = mw0 * k;
    t.bw = bw0 * k;
    t.bh = bh0 * k;
  } else {
    // ancho y alto libres: la letra no cambia y el texto se reparte en la caja (el alto nunca baja del que ocupa)
    t.fs = fs0;
    t.mw = mw0;
    t.bw = Math.max(fs0 * 3, w);
    t.bh = Math.max(0, h);
  }
  el._measure = true;
  t.x = left ? ax - t.bw : ax;
  positionText(t, el); // mide el alto real
  t.y = top ? ay - t.h : ay;
  positionText(t, el);
  renderPointers();
}
export function endResize() {
  const { t, el, before } = resizeDrag;
  resizeDrag = null;
  el.classList.remove('resizing');
  commitTextState(t, before);
}

export function createTextNote(text, extra) {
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
export function placeAt(sx, sy) {
  const t = placing;
  const w = screenToWorld(sx, sy);
  t.x = w.x - (t.w || t.mw) / 2;
  t.y = w.y - (t.h || t.fs * 2) / 2;
  positionText(t, textEls.get(t.id));
}
export function dropPlacing() {
  const t = placing;
  placing = null;
  delete t._placing;
  pushHistory({ type: 'addText', t, index: note.texts.indexOf(t) });
  renderTexts();
  renderLayersPanel();
  scheduleSave(true);
}
export function deleteText(t) {
  const index = note.texts.indexOf(t);
  if (index < 0) return;
  note.texts.splice(index, 1);
  if (selectedText === t) selectedText = null;
  if (player && player.t === t) stopAudio();
  pushHistory({ type: 'delText', t, index });
  renderTexts(); renderLayersPanel(); scheduleSave(true);
  toast('Nota eliminada · Ctrl+Z para deshacer');
}
export function setTextContent(t, text) {
  const before = t.text;
  if (text === before) return;
  t.text = text;
  pushHistory({ type: 'editText', t, before, after: text });
  renderTexts(); renderLayersPanel(); scheduleSave(true);
}
export function editTextKeyboard(t) {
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
export function goToText(t) {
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
  // el botón derecho solo vale en los arcos (redimensionar en proporción), también si el lápiz llega como ratón
  if (e.button !== 0 && e.pointerType === 'mouse' && !(e.button === 2 && e.target.closest('.tnote .tn-rz'))) return;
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
export const endTextDrag = (e) => {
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
export function drawTexts(ctx, texts, v) {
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
export function drawAudioNote(ctx, t, x, y, w, h, fs) {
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
export function wrapText(ctx, text, maxW) {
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
