import { $, HOLD_MS, PALETTE, SIZE_MAX, SIZE_MIN, TAU, TOOL_INFO, clamp, dpr, icon } from './util.js';
import { flyout, toolbar } from './dom.js';
import { prefs, savePrefs, tr } from './prefs.js';
import { buildStroke, drawStrokes } from './strokes.js';
import { history, note } from './note.js';
import { redo, undo } from './history.js';
import { lassoMode, setLasso } from './lasso.js';
import { pickImage } from './images.js';
import { bindHoldButton, updateVoiceButton } from './voice.js';
import { keyHint } from './keys.js';
import { mirrorMode, setMirrorMode } from './mirror.js';
import { handMode, setHandMode } from './hand.js';
import { SHAPE_KINDS, SHAPE_NAMES, dragShapePoints } from './input.js';

/* ============================ barra de herramientas ============================ */
export let holdTimer = 0, press = null;
export function buildToolbar() {
  toolbar.innerHTML = Object.entries(TOOL_INFO).map(([t, info]) =>
    `<button class="tbtn" data-tool="${t}" title="${info.label}${keyHint('tool.' + t)} — mantén pulsado para opciones">${icon(t)}<span class="hold"></span>${t !== 'eraser' ? '<span class="dot"></span>' : ''}</button>`,
  ).join('') +
    `<button class="tbtn" data-act="lasso" title="Selección con lazo${keyHint('tool.lasso')}: rodea trazos para moverlos, escalarlos, copiarlos o borrarlos">${icon('lasso')}</button>` +
    `<button class="tbtn" data-act="hand" title="Mano${keyHint('tool.hand')}: arrastra un trazo o una forma para moverlo; fuera de ellos mueve la pizarra">${icon('hand')}</button>` +
    `<button class="tbtn" data-act="mirror" title="Espejo${keyHint('tool.mirror')}: traza una recta como eje de simetría y lo que dibujes se reflejará">${icon('mirror')}<span class="mdot"></span></button>` +
    '<div class="tsep"></div>' +
    `<button class="tbtn" data-act="image" title="Agregar imagen (lienzo o referencia)${keyHint('image.add')}">${icon('image')}</button>` +
    `<button class="tbtn" data-act="record" title="">${icon('mic')}</button>` +
    `<button class="tbtn" data-act="dictate" title="">${icon('transcribe')}</button>` +
    '<div class="tsep"></div>' +
    `<button class="tbtn" data-act="undo" title="Deshacer${keyHint('edit.undo')}">${icon('undo')}</button>` +
    `<button class="tbtn" data-act="redo" title="Rehacer${keyHint('edit.redo')}">${icon('redo')}</button>`;

  toolbar.style.setProperty('--tbn', toolbar.querySelectorAll('.tbtn').length); // el CSS reparte la altura
  for (const btn of toolbar.querySelectorAll('[data-tool]')) {
    const t = btn.dataset.tool;
    btn.addEventListener('pointerdown', (e) => {
      if (e.button === 2) return;
      press = { t, wasActive: prefs.tool === t, flyoutWasOpen: flyoutTool === t, otherFlyout: flyoutTool && flyoutTool !== t };
      selectTool(t);
      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => { holdTimer = 0; openFlyout(t); }, HOLD_MS);
    });
    btn.addEventListener('pointerup', () => {
      if (!holdTimer || !press) return;
      clearTimeout(holdTimer); holdTimer = 0;
      if (press.flyoutWasOpen) closeFlyout();
      else if (press.wasActive || press.otherFlyout) openFlyout(t);
      press = null;
    });
    btn.addEventListener('pointerleave', () => { if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; } });
    btn.addEventListener('contextmenu', (e) => { e.preventDefault(); selectTool(t); openFlyout(t); });
  }
  toolbar.querySelector('[data-act="lasso"]').addEventListener('click', () => setLasso(!lassoMode));
  toolbar.querySelector('[data-act="mirror"]').addEventListener('click', () => setMirrorMode(!mirrorMode));
  toolbar.querySelector('[data-act="hand"]').addEventListener('click', () => setHandMode(!handMode));
  toolbar.querySelector('[data-act="image"]').addEventListener('click', pickImage);
  bindHoldButton(toolbar.querySelector('[data-act="record"]'), 'record');
  bindHoldButton(toolbar.querySelector('[data-act="dictate"]'), 'dictate');
  toolbar.querySelector('[data-act="undo"]').addEventListener('click', undo);
  toolbar.querySelector('[data-act="redo"]').addEventListener('click', redo);
  updateToolbar();
  updateVoiceButton();
}
export function updateToolbar() {
  for (const btn of toolbar.querySelectorAll('[data-tool]')) {
    const t = btn.dataset.tool;
    btn.classList.toggle('active', t === prefs.tool && !lassoMode && !mirrorMode && !handMode);
    const dot = btn.querySelector('.dot');
    if (dot) { dot.style.background = prefs.tools[t].color; dot.style.opacity = Math.max(0.25, prefs.tools[t].opacity); }
  }
  const lb = toolbar.querySelector('[data-act="lasso"]');
  if (lb) lb.classList.toggle('active', lassoMode);
  const hb = toolbar.querySelector('[data-act="hand"]');
  if (hb) hb.classList.toggle('active', handMode);
  const mb = toolbar.querySelector('[data-act="mirror"]');
  if (mb) {
    mb.classList.toggle('active', mirrorMode);
    mb.classList.toggle('mirror-on', !!note && note.mirrors.some((m) => m.visible)); // hay un eje reflejando
  }
}
export function updateUndoButtons() {
  toolbar.querySelector('[data-act="undo"]').disabled = !history.undo.length;
  toolbar.querySelector('[data-act="redo"]').disabled = !history.redo.length;
}
export let prevTool = null;
export function selectTool(t) {
  if (lassoMode) setLasso(false);
  if (mirrorMode) setMirrorMode(false);
  if (handMode) setHandMode(false);
  if (t !== prefs.tool) prevTool = prefs.tool;
  prefs.tool = t;
  savePrefs();
  updateToolbar();
}

/* ---- submenú (color, opacidad, diámetro) ---- */
export let flyoutTool = null;
export const sizeToRange = (s) => Math.round((Math.log(s / SIZE_MIN) / Math.log(SIZE_MAX / SIZE_MIN)) * 1000);
export const rangeToSize = (v) => {
  const s = SIZE_MIN * Math.pow(SIZE_MAX / SIZE_MIN, v / 1000);
  return s < 10 ? Math.round(s * 2) / 2 : Math.round(s);
};
export function setRangeFill(r) { r.style.setProperty('--p', ((r.value - r.min) / (r.max - r.min)) * 100 + '%'); }

export function openFlyout(t) {
  flyoutTool = t;
  const s = prefs.tools[t];
  const isEraser = t === 'eraser';
  flyout.innerHTML = `
    <div class="fly-head"><span>${TOOL_INFO[t].label}</span></div>
    <canvas class="fly-preview"></canvas>
    ${isEraser ? `
      <div class="fly-label">Modo</div>
      <div class="seg" data-k="mode">
        <button data-v="stroke">Trazos completos</button><button data-v="area">Área</button>
      </div>
      <div class="hint"></div>` : `
      ${t === 'shape' ? `<div class="fly-label">Forma</div>
      <div class="seg seg-shapes" data-k="kind">${SHAPE_KINDS.map((k) => `<button data-v="${k}" title="${SHAPE_NAMES[k]}" aria-label="${SHAPE_NAMES[k]}">${icon('sh_' + k)}</button>`).join('')}</div>` : ''}
      <div class="fly-label">Color</div>
      <div class="swatches">
        ${PALETTE.map((c) => `<button class="sw" data-c="${c}" style="--c:${c}" title="${c}"></button>`).join('')}
        <label class="sw custom" title="Color personalizado"><input type="color" value="${s.color}"></label>
      </div>`}
    <div class="fly-row"><span class="fly-label">Diámetro</span><span class="val" data-out="size"></span></div>
    <input type="range" class="range" data-k="size" min="0" max="1000">
    <div class="op-wrap">
      <div class="fly-row"><span class="fly-label">${isEraser ? 'Fuerza' : 'Opacidad'}</span><span class="val" data-out="opacity"></span></div>
      <input type="range" class="range" data-k="opacity" min="5" max="100">
    </div>`;
  const sizeR = flyout.querySelector('[data-k="size"]');
  const opR = flyout.querySelector('[data-k="opacity"]');
  sizeR.value = sizeToRange(s.size);
  opR.value = Math.round(s.opacity * 100);
  sizeR.addEventListener('input', () => { s.size = rangeToSize(+sizeR.value); changed(); });
  opR.addEventListener('input', () => { s.opacity = +opR.value / 100; changed(); });
  for (const b of flyout.querySelectorAll('.sw[data-c]')) b.addEventListener('click', () => { s.color = b.dataset.c; changed(); });
  const custom = flyout.querySelector('.sw.custom input');
  if (custom) custom.addEventListener('input', () => { s.color = custom.value; changed(); });
  for (const b of flyout.querySelectorAll('.seg[data-k="mode"] button')) b.addEventListener('click', () => { s.mode = b.dataset.v; changed(); });
  for (const b of flyout.querySelectorAll('.seg[data-k="kind"] button')) b.addEventListener('click', () => { s.kind = b.dataset.v; changed(); });

  function changed() { savePrefs(); updateToolbar(); refreshFlyout(); }
  flyout.hidden = false;
  refreshFlyout();
  positionFlyout(t);
}
export function refreshFlyout() {
  const t = flyoutTool;
  if (!t) return;
  const s = prefs.tools[t];
  flyout.querySelector('[data-out="size"]').textContent = s.size + ' px';
  flyout.querySelector('[data-out="opacity"]').textContent = Math.round(s.opacity * 100) + '%';
  for (const r of flyout.querySelectorAll('.range')) setRangeFill(r);
  for (const b of flyout.querySelectorAll('.seg[data-k="kind"] button')) b.classList.toggle('on', b.dataset.v === s.kind);
  for (const b of flyout.querySelectorAll('.sw[data-c]')) b.classList.toggle('on', b.dataset.c.toLowerCase() === String(s.color).toLowerCase());
  const custom = flyout.querySelector('.sw.custom');
  if (custom) {
    const inPalette = PALETTE.some((c) => c.toLowerCase() === String(s.color).toLowerCase());
    custom.classList.toggle('on', !inPalette);
    if (!inPalette) custom.style.background = s.color;
    else custom.style.background = '';
  }
  if (t === 'eraser') {
    for (const b of flyout.querySelectorAll('.seg[data-k="mode"] button')) b.classList.toggle('on', b.dataset.v === s.mode);
    flyout.querySelector('.hint').textContent = s.mode === 'stroke'
      ? 'Toca una línea para borrarla entera.'
      : 'Borra como una goma, solo donde pasas.';
    flyout.querySelector('.op-wrap').hidden = s.mode === 'stroke';
  }
  drawPreview();
}
export function positionFlyout(t) {
  const btn = toolbar.querySelector(`[data-tool="${t}"]`);
  const tr = toolbar.getBoundingClientRect(), br = btn.getBoundingClientRect();
  flyout.style.left = tr.right + 10 + 'px';
  const h = flyout.offsetHeight;
  flyout.style.top = clamp(br.top + br.height / 2 - h / 2, 10, innerHeight - h - 10) + 'px';
}
export function closeFlyout() { flyoutTool = null; flyout.hidden = true; }

export function drawPreview() {
  const c = flyout.querySelector('.fly-preview');
  if (!c) return;
  const d = dpr(), W = c.clientWidth || 218, H = c.clientHeight || 64;
  c.width = W * d; c.height = H * d;
  const ctx = c.getContext('2d');
  const t = flyoutTool, s = prefs.tools[t];
  const v = { x: 0, y: 0, scale: 1 };
  if (t === 'eraser') {
    // trazo de muestra + goma encima
    const sample = { id: 'p', tool: 'pen', color: getComputedStyle(document.documentElement).getPropertyValue('--muted').trim(), opacity: 1, size: 5, pts: [] };
    for (let i = 0; i <= 40; i++) { const k = i / 40; sample.pts.push(18 + k * (W - 36), H / 2 + Math.sin(k * TAU * 1.5) * 14, 1); }
    buildStroke(sample, true);
    const er = { id: 'e', tool: 'eraser', color: '#000', opacity: s.mode === 'stroke' ? 1 : s.opacity, size: Math.min(s.size, H - 12), pts: [] };
    for (let i = 0; i <= 10; i++) er.pts.push(W / 2 + 6 * Math.sin(i), 4 + (i / 10) * (H - 8), 1);
    buildStroke(er, true);
    drawStrokes(ctx, s.mode === 'stroke' ? [] : [sample, er], v, W, H, d);
    if (s.mode === 'stroke') {
      // modo trazos: la línea se muestra "fantasma"
      ctx.globalAlpha = 0.25; drawStrokes(ctx, [sample], v, W, H, d); ctx.globalAlpha = 1;
    }
    return;
  }
  const size = Math.min(s.size, H - 14);
  const st = { id: 'p', tool: t, color: s.color, opacity: s.opacity, size, pts: [] };
  if (t === 'shape') {
    const m = Math.max(size / 2 + 6, 10), line = s.kind === 'line' || s.kind === 'arrow';
    st.pts = line ? dragShapePoints(s.kind, W / 2 - 50, H - m, W / 2 + 50, m, size) : dragShapePoints(s.kind, W / 2 - 46, m, W / 2 + 46, H - m, size);
    buildStroke(st, true);
    drawStrokes(ctx, [st], v, W, H, d);
    return;
  }
  const N = 60;
  for (let i = 0; i <= N; i++) {
    const k = i / N;
    st.pts.push(16 + size / 2 + k * (W - 32 - size), H / 2 + Math.sin(k * TAU) * (H / 2 - size / 2 - 6) * 0.8, Math.pow(Math.sin(Math.PI * clamp(k * 1.05, 0, 1)), 0.6) * 0.85 + 0.15);
  }
  buildStroke(st, true);
  drawStrokes(ctx, [st], v, W, H, d);
}
