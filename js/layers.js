import { $, dpr, esc, icon } from './util.js';
import { layersEl } from './dom.js';
import { toast, tr } from './prefs.js';
import { drawStrokes } from './strokes.js';
import { activeLayer, makeLayer, note, scheduleSave } from './note.js';
import { contentBounds, fitView, imgCache, layerCanvases, loadImage, requestLayer, requestRender, syncLayerCanvases } from './render.js';
import { detachLayer, pushHistory } from './history.js';
import { setRangeFill } from './toolbar.js';
import { deleteText, fmtDur, goToText, isAudio, renderTexts, selectedText, setSelectedText, textById } from './texts.js';
import { commitImgState, deleteImage, goToImage, imgState, pickImage, selectImage, selectedImage } from './images.js';
import { startDictation, startRecording } from './voice.js';
import { deleteMirror, goToMirror, mirrorRows, setMirrorMode, setMirrorVisible } from './mirror.js';

/* ============================ panel de capas ============================ */
export let layersOpen = false, layersTimer = 0, renamingLayer = false;
export function buildLayersPanel() {
  layersEl.innerHTML = `
    <div class="layers-tab panel" title="Capas">${icon('layers')}<div class="bars"></div><span class="count"></span><span class="tcount" hidden></span></div>
    <div class="layers-body panel">
      <div class="lb-head"><span>Capas</span><button class="ibtn" data-act="add" title="Nueva capa de dibujo">${icon('plus')}</button></div>
      <div class="lb-scroll">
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
      <div class="lb-section"><span>Espejo · ejes de simetría</span><button class="ibtn" data-act="addmirror" title="Nuevo eje de simetría">${icon('plus')}</button></div>
      <div class="lb-mirrors"></div>
      <div class="lb-section"><span>Imágenes · debajo del dibujo</span><button class="ibtn" data-act="addimg" title="Agregar imagen">${icon('plus')}</button></div>
      <div class="lb-imgs"></div>
      </div>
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
  body.querySelector('[data-act="addmirror"]').addEventListener('click', () => { setLayersOpen(false); setMirrorMode(true); });
  const mirrors = body.querySelector('.lb-mirrors');
  mirrors.addEventListener('click', (e) => {
    const row = e.target.closest('.mrow');
    const m = row && note.mirrors.find((x) => x.id === row.dataset.id);
    if (!m) return;
    if (e.target.closest('.meye')) setMirrorVisible(m, !m.visible);
    else if (e.target.closest('.mdel')) deleteMirror(m);
    else if (!e.target.closest('input')) goToMirror(m);
  });
  mirrors.addEventListener('dblclick', (e) => {
    const name = e.target.closest('.mname');
    const m = name && note.mirrors.find((x) => x.id === name.closest('.mrow').dataset.id);
    if (m) inlineRename(name, m.name, (v) => { m.name = v; scheduleSave(true); renderLayersPanel(); }, (on) => { renamingLayer = on; });
  });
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
export function setLayersOpen(open) {
  if (layersOpen === open) return;
  layersOpen = open;
  layersEl.classList.toggle('open', open);
  if (open) { renderLayersPanel(); }
}
export function renderLayersPanel() {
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
  layersEl.querySelector('.lb-mirrors').innerHTML = mirrorRows();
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
export let thumbsTimer = 0;
export function scheduleLayerThumbs() { clearTimeout(thumbsTimer); thumbsTimer = setTimeout(drawLayerThumbs, 250); }
export function drawLayerThumbs() {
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
export function nextLayerName() {
  let n = note.layers.length + 1;
  const re = new RegExp('^' + tr('Capa') + ' (\\d+)$');
  for (const l of note.layers) { const m = re.exec(l.name); if (m) n = Math.max(n, +m[1] + 1); }
  return tr('Capa') + ' ' + n;
}
export function addLayer() {
  const layer = makeLayer(nextLayerName());
  const index = note.layers.indexOf(activeLayer()) + 1;
  note.layers.splice(index, 0, layer);
  note.activeLayerId = layer.id;
  pushHistory({ type: 'addLayer', layer, index });
  syncLayerCanvases(); renderLayersPanel(); requestRender(); scheduleSave(true);
}
export function deleteLayer(layer) {
  if (note.layers.length < 2) { toast('Debe quedar al menos una capa'); return; }
  const index = note.layers.indexOf(layer);
  detachLayer(layer);
  pushHistory({ type: 'deleteLayer', layer, index });
  syncLayerCanvases(); renderLayersPanel(); requestRender(); scheduleSave(true);
  toast(`"${layer.name}" eliminada · Ctrl+Z para deshacer`);
}
export function clearLayer() {
  const layer = activeLayer();
  if (!layer.strokes.length) return;
  pushHistory({ type: 'clear', layer, strokes: layer.strokes.slice() });
  layer.strokes = [];
  renderLayersPanel(); requestLayer(layer); scheduleSave(true);
  toast('Capa vaciada · Ctrl+Z para deshacer');
}
export function moveLayer(dir) {
  const layer = activeLayer();
  const from = note.layers.indexOf(layer), to = from + dir;
  if (to < 0 || to >= note.layers.length) return;
  note.layers.splice(from, 1);
  note.layers.splice(to, 0, layer);
  pushHistory({ type: 'moveLayer', layer, from, to });
  syncLayerCanvases(); renderLayersPanel(); scheduleSave(true);
}

/* ============================ renombrar en línea ============================ */
export function inlineRename(el, value, commit, onState) {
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
