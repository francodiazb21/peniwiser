import { PRO_ENFORCED, activateKey, hasLicense, inTrial, licenseKey, removeLicense, TRIAL_DAYS } from './license.js';
import { $, esc, icon } from './util.js';
import { board, flyout, layersEl, menuBtn, menuEl, titleEl, toolbar, zoomBox } from './dom.js';
import { DEFAULT_KEYS, I18N, ask, prefs, savePrefs, toast, tr } from './prefs.js';
import { metaCache, note, saveNow } from './note.js';
import { wheelEl } from './render.js';
import { swallowNextDown } from './input.js';
import { lassoSelEl, sel } from './lasso.js';
import { closeFlyout, flyoutTool } from './toolbar.js';
import { aimAt, aiming, dropPlacing, finishAim, placeAt, placing, renderTexts, selectedText, setSelectedText, textEls } from './texts.js';
import { imgSelEl, selectImage, selectedImage } from './images.js';
import { STT_MODELS, sttSize, VOICE_LANGS, createMeter, getMicStream, hudEl, micDevices, micErrorMsg, micName, pct, refreshMicDevices, stopStream, stt, sttCached, sttKey, sttWarm, trackLabel } from './voice.js';
import { layersOpen, setLayersOpen } from './layers.js';
import { menuOpen, relTime, toggleMenu } from './notes.js';
import { backupEl, checkBackupReminder, exportBackup, fmtBytes, protectStorage } from './backup.js';
import { folderEl, renderFolderRow } from './sync.js';
import { autocopia, openAutocopiaDir } from './autocopia.js';
import { ACTIONS, ACTION_BY_ID, MOD_CODES, applyTheme, comboLabel, comboOf, keyIndex, rebuildKeyIndex, refreshKeyHints, releaseHolds } from './keys.js';
import { dialogEl, refreshSttCached } from './dialogs.js';
import { buildIntegTab } from './integrations.js';

/* ============================ configuración ============================ */
// botón de apoyo en la cabecera (tarjeta «ko-fi» de Monetización en Cerebro)
export const KOFI_URL = 'https://ko-fi.com/eumaker';
if (I18N) Object.assign(I18N.strings, { 'Apóyame en Ko-fi': 'Support me on Ko-fi' });
export const settingsEl = $('#settings');
export let settingsOpen = false, settingsTab = 'mic', capture = null, stopTest = null, testStream = null;

export function openSettings(tab) {
  if (placing) dropPlacing();
  closeFlyout();
  if (menuOpen) toggleMenu(false);
  setLayersOpen(false);
  releaseHolds(null);
  settingsOpen = true;
  settingsEl.innerHTML = `
    <div class="st-backdrop"></div>
    <div class="st-panel panel" role="dialog" aria-label="Configuración">
      <div class="st-head"><span>Configuración</span><div class="st-head-r">
        <a class="kofi" href="${KOFI_URL}" target="_blank" rel="noopener" title="ko-fi.com/eumaker"><span aria-hidden="true">☕</span><span>Apóyame en Ko-fi</span></a>
        <button class="ibtn" data-a="close" title="Cerrar (Esc)">${icon('x')}</button></div></div>
      <div class="seg st-tabs">
        <button data-tab="mic">Micrófono y voz</button><button data-tab="keys">Atajos y botones</button><button data-tab="pen">Lápiz y notas</button><button data-tab="data">Datos y copias</button><button data-tab="integ">Integraciones</button>
      </div>
      <div class="st-body"></div>
    </div>`;
  settingsEl.querySelector('.st-backdrop').addEventListener('click', closeSettings);
  settingsEl.querySelector('[data-a="close"]').addEventListener('click', closeSettings);
  for (const b of settingsEl.querySelectorAll('[data-tab]')) b.addEventListener('click', () => showSettingsTab(b.dataset.tab));
  settingsEl.hidden = false;
  showSettingsTab(tab || settingsTab);
}
export function closeSettings() {
  if (!settingsOpen) return;
  endCapture();
  stopMicTest();
  settingsOpen = false;
  settingsEl.hidden = true;
  settingsEl.innerHTML = '';
}
export function showSettingsTab(tab) {
  endCapture();
  stopMicTest();
  settingsTab = tab;
  for (const b of settingsEl.querySelectorAll('[data-tab]')) b.classList.toggle('on', b.dataset.tab === tab);
  const body = settingsEl.querySelector('.st-body');
  body.scrollTop = 0;
  if (tab === 'mic') buildMicTab(body);
  else if (tab === 'keys') renderKeysTab();
  else if (tab === 'data') buildDataTab(body);
  else if (tab === 'integ') buildIntegTab(body);
  else buildPenTab(body);
}
export const switchHtml = (k, on) => `<button class="switch ${on ? 'on' : ''}" data-switch="${k}" role="switch" aria-checked="${on}"><i></i></button>`;

/* ---- micrófono y voz ---- */
export function buildMicTab(body) {
  body.innerHTML = `
    <div class="st-row">
      <div class="st-txt"><div class="st-label">Micrófono</div><div class="st-sub">Para las notas de voz y la transcripción.</div></div>
      <select class="st-select" data-k="mic"></select>
    </div>
    <div class="st-row st-col">
      <div class="st-line">
        <div class="st-txt"><div class="st-label">Prueba</div><div class="st-sub st-test-sub">Pulsa «Probar» y habla: la barra debe moverse.</div></div>
        <button class="btn ghost st-btn" data-a="test">Probar</button>
      </div>
      <div class="st-meter"><i></i></div>
    </div>
    <div class="st-row">
      <div class="st-txt"><div class="st-label">Reducción de ruido</div><div class="st-sub">Quita eco y ruido de fondo y ajusta el volumen solo.</div></div>
      ${switchHtml('micClean', prefs.micClean)}
    </div>
    <div class="st-row">
      <div class="st-txt"><div class="st-label">Idioma de la transcripción</div></div>
      <select class="st-select" data-k="voiceLang">${VOICE_LANGS.map(([c, n]) => `<option value="${c}">${n}</option>`).join('')}</select>
    </div>
    <div class="st-row">
      <div class="st-txt"><div class="st-label">Transcribir con</div><div class="st-sub st-engine-sub"></div></div>
      <div class="seg" data-pref="sttEngine"><button data-v="local">Este equipo</button><button data-v="edge">Servicio de Edge</button></div>
    </div>
    <div class="st-row st-col st-model">
      <div class="st-line">
        <div class="st-txt"><div class="st-label">Modelo de voz</div><div class="st-sub st-model-sub"></div></div>
        <div class="seg" data-pref="sttModel">${Object.entries(STT_MODELS).map(([k, m]) => `<button data-v="${k}">${m.label} · ${sttSize(k)} MB</button>`).join('')}</div>
      </div>
      <div class="st-line"><div class="st-meter st-dl"><i></i></div><button class="btn ghost st-btn" data-a="dl">Descargar ahora</button></div>
    </div>
    <div class="st-row st-device"${navigator.gpu ? '' : ' hidden'}>
      <div class="st-txt"><div class="st-label">Procesar la voz con</div><div class="st-sub st-device-sub"></div></div>
      <div class="seg" data-pref="sttDevice"><button data-v="wasm">Procesador</button><button data-v="webgpu">Tarjeta gráfica</button></div>
    </div>`;
  for (const seg of body.querySelectorAll('.seg[data-pref]')) {
    for (const b of seg.querySelectorAll('button')) b.addEventListener('click', () => {
      prefs[seg.dataset.pref] = b.dataset.v; savePrefs();
      refreshSttCached();
      renderSttStatus();
    });
  }
  body.querySelector('[data-a="dl"]').addEventListener('click', () => { sttWarm(); renderSttStatus(); });
  renderSttStatus();
  const micSel = body.querySelector('[data-k="mic"]');
  micSel.addEventListener('change', () => {
    prefs.mic = micSel.value; savePrefs();
    if (stopTest) startMicTest();
  });
  const lang = body.querySelector('[data-k="voiceLang"]');
  lang.value = prefs.voiceLang;
  lang.addEventListener('change', () => { prefs.voiceLang = lang.value; savePrefs(); });
  body.querySelector('[data-switch="micClean"]').addEventListener('click', (e) => {
    prefs.micClean = !prefs.micClean; savePrefs();
    setSwitch(e.currentTarget, prefs.micClean);
    if (stopTest) startMicTest();
  });
  body.querySelector('[data-a="test"]').addEventListener('click', () => (stopTest ? stopMicTest() : startMicTest()));
  renderMicOptions();
  refreshMicDevices();
}
/** Estado del motor de transcripción en la pestaña de micrófono. */
export async function renderSttStatus() {
  const body = settingsEl.querySelector('.st-body');
  if (!body || !body.querySelector('.st-model')) return;
  // el tamaño de cada modelo depende de si se usa la tarjeta gráfica
  for (const b of body.querySelectorAll('.seg[data-pref="sttModel"] button')) b.textContent = `${tr(STT_MODELS[b.dataset.v].label)} · ${sttSize(b.dataset.v)} MB`;
  for (const seg of body.querySelectorAll('.seg[data-pref]')) {
    for (const b of seg.querySelectorAll('button')) b.classList.toggle('on', prefs[seg.dataset.pref] === b.dataset.v);
  }
  const local = prefs.sttEngine === 'local';
  body.querySelector('.st-engine-sub').textContent = local
    ? 'Whisper, en tu ordenador: privado y sin depender de internet. Escucha mientras hablas y escribe al pulsar Listo.'
    : 'Texto en vivo mientras hablas, pero depende del servicio online de Edge (puede fallar).';
  body.querySelector('.st-model').hidden = !local;
  const sub = body.querySelector('.st-model-sub');
  const bar = body.querySelector('.st-dl i');
  const btn = body.querySelector('[data-a="dl"]');
  const devSub = body.querySelector('.st-device-sub');
  body.querySelector('.st-device').hidden = !local || !navigator.gpu;
  const last = stt.last ? ` Última: ${stt.last.secs.toFixed(1).replace('.', ',')} s de voz en ${(stt.last.ms / 1000).toFixed(1).replace('.', ',')} s (${stt.last.device === 'webgpu' ? 'tarjeta gráfica' : 'procesador'}).` : '';
  devSub.textContent = (stt.gpuFailed ? 'La tarjeta gráfica no funcionó con Whisper; se usa el procesador.'
    : prefs.sttDevice === 'webgpu' ? 'WebGPU: suele ser más rápido; descarga otra versión del modelo.'
    : 'Funciona en cualquier equipo.') + last;
  const model = prefs.sttModel, key = sttKey();
  const loading = stt.progress && stt.ready !== key;
  const cached = !loading && await sttCached(model);
  if (key !== sttKey()) return; // cambió mientras se consultaba la caché
  bar.parentElement.hidden = !loading;
  bar.style.width = pct(stt.progress) + '%';
  btn.hidden = cached || loading;
  sub.textContent = loading ? `Descargando… ${pct(stt.progress)} %`
    : stt.failed ? 'No se pudo descargar: ' + stt.failed
    : cached ? 'Descargado ✓ · funciona sin internet'
    : `Se descarga una sola vez (unos ${sttSize(model)} MB) la primera vez que transcribas.`;
}
export function setSwitch(el, on) { el.classList.toggle('on', on); el.setAttribute('aria-checked', String(on)); }
export function renderMicOptions() {
  const sel = settingsEl.querySelector('[data-k="mic"]');
  if (!sel) return;
  const real = micDevices.filter((d) => d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
  const named = real.some((d) => d.label);
  let html = `<option value="">${esc(micName(''))}</option>`;
  real.forEach((d, i) => { html += `<option value="${esc(d.deviceId)}">${esc(d.label || 'Micrófono ' + (i + 1))}</option>`; });
  if (prefs.mic && !real.some((d) => d.deviceId === prefs.mic)) html += `<option value="${esc(prefs.mic)}">Micrófono elegido (no conectado)</option>`;
  sel.innerHTML = html;
  sel.value = prefs.mic;
  const sub = settingsEl.querySelector('.st-test-sub');
  if (sub && !named && !stopTest) sub.textContent = 'Pulsa «Probar» y permite el micrófono para ver los nombres de cada uno.';
}
export async function startMicTest() {
  stopMicTest();
  const btn = settingsEl.querySelector('[data-a="test"]');
  const bar = settingsEl.querySelector('.st-meter i');
  const sub = settingsEl.querySelector('.st-test-sub');
  if (!btn) return;
  btn.textContent = 'Parar';
  const token = {};
  stopTest = token; // marcador mientras se abre
  let stream;
  try { stream = await getMicStream(); } catch (err) {
    if (stopTest === token) { stopTest = null; btn.textContent = 'Probar'; }
    sub.textContent = micErrorMsg(err);
    return;
  }
  if (stopTest !== token || !settingsOpen) { stopStream(stream); return; }
  testStream = stream;
  sub.textContent = 'Escuchando: ' + (trackLabel(stream) || micName(prefs.mic));
  const stopMeter = createMeter(stream, (lv) => { bar.style.width = (lv * 100).toFixed(1) + '%'; });
  stopTest = () => { stopMeter(); bar.style.width = '0'; };
}
export function stopMicTest() {
  if (typeof stopTest === 'function') stopTest();
  stopTest = null;
  stopStream(testStream);
  testStream = null;
  const btn = settingsEl.querySelector('[data-a="test"]');
  if (btn) btn.textContent = 'Probar';
}

/* ---- atajos y botones ---- */
export function renderKeysTab() {
  const body = settingsEl.querySelector('.st-body');
  if (!body) return;
  const top = body.scrollTop;
  const groups = [...new Set(ACTIONS.map((a) => a.group))];
  body.innerHTML = `
    <div class="st-note">
      <b>Botones de la tablet:</b> en el programa <i>HuionTablet</i> → <i>Teclas de acceso directo</i>, asigna a cada botón
      una combinación de teclas que no uses (por ejemplo <b>Ctrl+Alt+1</b>, <b>Ctrl+Alt+2</b>…). Luego pulsa <b>+</b>
      junto a la función que quieras y presiona ese botón de la tablet. También sirven los botones Atrás/Adelante del ratón.
    </div>
    ${groups.map((g) => `
      <div class="kb-group">${g}</div>
      ${ACTIONS.filter((a) => a.group === g).map((a) => `
        <div class="kb-row ${capture && capture.id === a.id ? 'capturing' : ''}" data-id="${a.id}">
          <span class="kb-name">${a.label}</span>
          <span class="kb-chips">
            ${(prefs.keys[a.id] || []).map((c) => `<span class="kchip">${esc(comboLabel(c))}<button data-del="${esc(c)}" title="Quitar">${icon('x')}</button></span>`).join('')}
            ${capture && capture.id === a.id ? '<span class="kcap">Pulsa una tecla o botón… <small>(Esc cancela)</small></span>' : ''}
          </span>
          <button class="ibtn kadd" title="Asignar tecla o botón">${icon('plus')}</button>
        </div>`).join('')}`).join('')}
    <div class="st-foot"><button class="btn ghost" data-a="reset">Restablecer atajos</button></div>`;
  body.scrollTop = top;
  body.querySelector('[data-a="reset"]').addEventListener('click', () => {
    if (!ask('¿Volver a los atajos de fábrica?')) return;
    prefs.keys = structuredClone(DEFAULT_KEYS);
    keysChanged();
  });
  for (const row of body.querySelectorAll('.kb-row')) {
    const id = row.dataset.id;
    row.querySelector('.kadd').addEventListener('click', () => (capture && capture.id === id ? endCapture() : startCapture(id)));
    for (const b of row.querySelectorAll('[data-del]')) b.addEventListener('click', () => {
      prefs.keys[id] = prefs.keys[id].filter((c) => c !== b.dataset.del);
      keysChanged();
    });
  }
}
export function keysChanged() { savePrefs(); rebuildKeyIndex(); refreshKeyHints(); }

export function startCapture(id) {
  endCapture();
  const onKey = (e) => {
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat || MOD_CODES.test(e.code)) return; // esperar a la tecla principal
    if (e.code === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey) { endCapture(); renderKeysTab(); return; }
    if (!e.code) { toast('Esa tecla no se puede asignar'); return; }
    assignCombo(id, comboOf(e, e.code));
  };
  const onMouse = (e) => {
    if (e.button !== 3 && e.button !== 4) return;
    e.preventDefault(); e.stopImmediatePropagation();
    assignCombo(id, comboOf(e, 'Mouse' + e.button));
  };
  capture = { id, onKey, onMouse };
  addEventListener('keydown', onKey, true);
  addEventListener('mousedown', onMouse, true);
  renderKeysTab();
}
export function endCapture() {
  if (!capture) return;
  removeEventListener('keydown', capture.onKey, true);
  removeEventListener('mousedown', capture.onMouse, true);
  capture = null;
}
export function assignCombo(id, combo) {
  endCapture();
  const other = keyIndex.get(combo);
  if (other && other !== id) {
    prefs.keys[other] = prefs.keys[other].filter((c) => c !== combo);
    toast(`${comboLabel(combo)} ya no hace «${ACTION_BY_ID[other].label}»`);
  }
  const list = prefs.keys[id] || (prefs.keys[id] = []);
  if (!list.includes(combo)) list.push(combo);
  keysChanged();
}

/* ---- lápiz ---- */
export function buildPenTab(body) {
  body.innerHTML = `
    <div class="st-row">
      <div class="st-txt"><div class="st-label">Botón lateral del lápiz</div><div class="st-sub">Lo que hace al mantenerlo pulsado mientras tocas la pantalla.</div></div>
      <div class="seg" data-pref="penSide"><button data-v="pan">Mover la pizarra</button><button data-v="eraser">Borrar</button><button data-v="zoom">Rueda de zoom</button></div>
    </div>
    <div class="st-row">
      <div class="st-txt"><div class="st-label">Estabilizador del trazo</div><div class="st-sub">Más suavizado = líneas más limpias, pero siguen al lápiz con algo de retraso.</div></div>
      <div class="seg" data-pref="smooth"><button data-v="low">Bajo</button><button data-v="mid">Medio</button><button data-v="high">Alto</button></div>
    </div>
    <div class="st-row">
      <div class="st-txt"><div class="st-label">Formas al mantener el lápiz quieto</div><div class="st-sub">Al final del trazo, sin levantarlo: línea recta, rectángulo, círculo o elipse.</div></div>
      ${switchHtml('shapes', prefs.shapes)}
    </div>
    <div class="st-row">
      <div class="st-txt"><div class="st-label">Color de las flechas</div><div class="st-sub">Las que salen de las notas para señalar el dibujo.</div></div>
      <div class="st-swatches">
        <button class="sw auto" data-c="" title="Automático (gris según el tema)"></button>
        ${PTR_COLORS.map((c) => `<button class="sw" data-c="${c}" style="--c:${c}" title="${c}"></button>`).join('')}
        <label class="sw custom" title="Otro color"><input type="color"></label>
      </div>
    </div>
    <div class="st-row">
      <div class="st-txt"><div class="st-label">Idioma de la interfaz</div><div class="st-sub">Se aplica al volver a abrir la ventana.</div></div>
      <div class="seg" data-pref="uiLang"><button data-v="auto">Automático</button><button data-v="es">Español</button><button data-v="en">English</button></div>
    </div>
    <div class="st-note">Si el botón lateral abre el menú del clic derecho de Windows, desactívalo en
      Configuración de Windows → Bluetooth y dispositivos → Lápiz y Windows Ink. Los botones de la tablet se asignan en
      la pestaña <b>Atajos y botones</b>.</div>`;
  for (const seg of body.querySelectorAll('.seg[data-pref]')) {
    const k = seg.dataset.pref;
    const sync = () => { for (const b of seg.querySelectorAll('button')) b.classList.toggle('on', prefs[k] === b.dataset.v); };
    for (const b of seg.querySelectorAll('button')) b.addEventListener('click', () => {
      const changed = prefs[k] !== b.dataset.v;
      prefs[k] = b.dataset.v; savePrefs(); sync();
      if (k === 'uiLang' && changed) saveNow().then(() => location.reload()); // los textos se traducen al cargar
    });
    sync();
  }
  body.querySelector('[data-switch="shapes"]').addEventListener('click', (e) => {
    prefs.shapes = !prefs.shapes; savePrefs();
    setSwitch(e.currentTarget, prefs.shapes);
  });
  const sw = body.querySelector('.st-swatches');
  const custom = sw.querySelector('.custom input');
  const setPtrColor = (c) => {
    prefs.ptrColor = c; savePrefs();
    applyTheme();
    if (note) { note.thumbStale = true; }
    syncPtr();
  };
  const syncPtr = () => {
    const cur = String(prefs.ptrColor).toLowerCase();
    for (const b of sw.querySelectorAll('.sw[data-c]')) b.classList.toggle('on', b.dataset.c.toLowerCase() === cur);
    const other = !!cur && !PTR_COLORS.includes(cur);
    sw.querySelector('.custom').classList.toggle('on', other);
    sw.querySelector('.custom').style.background = other ? prefs.ptrColor : '';
    custom.value = /^#[0-9a-f]{6}$/i.test(prefs.ptrColor) ? prefs.ptrColor : '#5b6470';
  };
  for (const b of sw.querySelectorAll('.sw[data-c]')) b.addEventListener('click', () => setPtrColor(b.dataset.c));
  custom.addEventListener('input', () => setPtrColor(custom.value));
  syncPtr();
}
/* ---- datos y copias ---- */
export async function buildDataTab(body) {
  body.innerHTML = `
    <div class="st-row" data-f="license">
      <div class="st-txt"><div class="st-label">Peniwiser Pro</div><div class="st-sub"></div></div>
      <div class="st-btns"></div>
    </div>
    <div class="st-row" data-f="folder">
      <div class="st-txt"><div class="st-label">Carpeta de notas</div><div class="st-sub"></div></div>
      <div class="st-btns"></div>
    </div>
    <div class="st-row" data-f="autocopia">
      <div class="st-txt"><div class="st-label">Copia automática en este equipo</div><div class="st-sub">${autocopia.ok
        ? `${esc(tr('Cada nota se guarda también en el disco, fuera del navegador:'))} <b>${esc(autocopia.dir)}</b>. ${esc(tr('Si el navegador pierde las notas, Peniwiser las recupera solo al abrirse. Guarda cómo quedó cada nota los últimos 14 días que la editaste, y las borradas durante 60 días.'))}`
        : esc(tr('No disponible: abre Peniwiser con su programa (Peniwiser.exe) para tenerla.'))}</div></div>
      ${autocopia.ok ? '<button class="btn st-btn" data-a="autocopia">Abrir carpeta</button>' : ''}
    </div>
    <div class="st-row">
      <div class="st-txt"><div class="st-label">Espacio usado</div><div class="st-sub" data-f="usage">Calculando…</div></div>
    </div>
    <div class="st-row">
      <div class="st-txt"><div class="st-label">Protección de las notas</div><div class="st-sub" data-f="persist">Comprobando…</div></div>
      <button class="btn st-btn" data-a="persist" hidden>Proteger</button>
    </div>
    <div class="st-row">
      <div class="st-txt"><div class="st-label">Copia de seguridad</div><div class="st-sub">${prefs.lastBackup ? 'Última copia: ' + relTime(prefs.lastBackup) : 'Aún no has guardado ninguna copia.'}</div></div>
      <div class="st-btns"><button class="btn st-btn" data-a="restore">Restaurar</button><button class="btn primary" data-a="backup">Guardar copia</button></div>
    </div>
    <div class="st-row">
      <div class="st-txt"><div class="st-label">Recordarme hacer copia</div><div class="st-sub">Solo si has cambiado algo desde la última y no usas una carpeta de notas.</div></div>
      <div class="seg" data-pref="backupDays"><button data-v="0">Nunca</button><button data-v="3">Cada 3 días</button><button data-v="7">Cada semana</button><button data-v="30">Cada mes</button></div>
    </div>
    <div class="st-note">Las notas se guardan en este navegador. La copia (<b>.peniwiser</b>) reúne todas las notas,
      con sus audios e imágenes, en un solo archivo: guárdala en una carpeta de OneDrive, Google Drive o Dropbox.
      También se pueden restaurar las copias <b>.json</b> antiguas.</div>`;
  renderFolderRow();
  renderLicenseRow();
  body.querySelector('[data-a="backup"]').addEventListener('click', exportBackup);
  body.querySelector('[data-a="autocopia"]')?.addEventListener('click', openAutocopiaDir);
  body.querySelector('[data-a="restore"]').addEventListener('click', () => $('#importInput').click());
  const seg = body.querySelector('[data-pref="backupDays"]');
  const sync = () => { for (const b of seg.querySelectorAll('button')) b.classList.toggle('on', prefs.backupDays === Number(b.dataset.v)); };
  for (const b of seg.querySelectorAll('button')) b.addEventListener('click', () => { prefs.backupDays = Number(b.dataset.v); savePrefs(); sync(); checkBackupReminder(); });
  sync();
  const persistSub = body.querySelector('[data-f="persist"]'), persistBtn = body.querySelector('[data-a="persist"]');
  const showPersist = (on) => {
    persistSub.textContent = on
      ? 'Protegidas: el navegador no las borrará aunque falte espacio en el disco.'
      : 'Sin proteger: si el disco se llena, el navegador podría borrarlas. Haz copias a menudo.';
    persistBtn.hidden = on;
  };
  persistBtn.addEventListener('click', async () => {
    const on = await protectStorage();
    showPersist(on);
    if (!on) toast('El navegador no lo ha permitido todavía. Se concede al usar Peniwiser a menudo.');
  });
  try {
    showPersist(navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : false);
    const { usage = 0, quota = 0 } = navigator.storage ? await navigator.storage.estimate() : {};
    const n = metaCache.length + (metaCache.some((m) => m.id === note.id) ? 0 : 1);
    body.querySelector('[data-f="usage"]').textContent = `${fmtBytes(usage)} en ${n} ${n === 1 ? 'nota' : 'notas'}` + (quota ? ` · quedan ${fmtBytes(Math.max(0, quota - usage))} libres para Peniwiser` : '');
  } catch { body.querySelector('[data-f="usage"]').textContent = 'No disponible en este navegador.'; }
}
export const PTR_COLORS = ['#1f2328', '#e03131', '#f76707', '#f59f00', '#2f9e44', '#1971c2', '#6741d9', '#c2255c'];

/* ---- cerrar menús al pulsar fuera ---- */
export const isUi = (t) => [toolbar, flyout, layersEl, menuEl, $('#topbar'), zoomBox, $('#dictation'), settingsEl, hudEl, imgSelEl, wheelEl, backupEl, folderEl, lassoSelEl, dialogEl].some((el) => el.contains(t));
document.addEventListener('pointerdown', (e) => {
  const t = e.target;
  // fijar la punta del puntero donde se toque
  if (aiming && !isUi(t)) {
    e.preventDefault(); e.stopPropagation();
    aimAt(e.clientX, e.clientY);
    finishAim(false);
    return;
  }
  // colocar la nota dictada donde se toque
  if (placing && !isUi(t)) {
    e.preventDefault(); e.stopPropagation();
    placeAt(e.clientX, e.clientY);
    dropPlacing();
    return;
  }
  if (selectedText) {
    const el = textEls.get(selectedText.id);
    if (!el || !el.contains(t)) { setSelectedText(null); renderTexts(); }
  }
  let closed = false;
  // tocar fuera de la imagen seleccionada la suelta (sin dibujar con ese toque)
  if (selectedImage && !isUi(t)) { selectImage(null); closed = true; }
  if (flyoutTool && !flyout.contains(t) && !toolbar.contains(t)) { closeFlyout(); closed = true; }
  if (menuOpen && !menuEl.contains(t) && !menuBtn.contains(t)) { toggleMenu(false); closed = true; }
  if (layersOpen && e.pointerType === 'touch' && !layersEl.contains(t)) setLayersOpen(false);
  if (titleEl.isContentEditable && t !== titleEl) titleEl.blur();
  if (closed && board.contains(t)) swallowNextDown();
}, true);

/* ---- licencia ---- */
export function renderLicenseRow() {
  const row = settingsEl.querySelector('[data-f="license"]');
  if (!row) return;
  const sub = row.querySelector('.st-sub'), btns = row.querySelector('.st-btns');
  if (hasLicense()) {
    sub.innerHTML = `Activado · clave terminada en <b>${esc(licenseKey().slice(-4))}</b>. ¡Gracias!`;
    btns.innerHTML = '<button class="btn st-btn" data-a="remove">Quitar la clave</button>';
    btns.querySelector('[data-a="remove"]').addEventListener('click', () => { if (ask('¿Quitar la clave de este equipo?')) { removeLicense(); renderLicenseRow(); } });
    return;
  }
  sub.textContent = !PRO_ENFORCED ? 'Beta gratuita: todo está incluido. Si ya tienes una clave, puedes activarla.'
    : inTrial() ? `Prueba gratuita de ${TRIAL_DAYS} días con todo incluido.` : 'Activa tu clave para la transcripción, la sincronización y el resto de funciones Pro.';
  btns.innerHTML = '<input class="st-key" inputmode="numeric" placeholder="0000-0000-0000-0000" maxlength="19" aria-label="Clave de Pro"><button class="btn primary" data-a="activate">Activar</button>';
  const input = btns.querySelector('input');
  const go = async () => {
    const r = await activateKey(input.value);
    if (r.ok) { toast('Peniwiser Pro activado'); renderLicenseRow(); return; }
    toast(r.reason === 'formato' ? 'La clave tiene 16 números' : r.reason === 'anulada' ? 'Esa clave ya no es válida' : 'La clave no es correcta: revisa los números');
    input.focus(); input.select();
  };
  btns.querySelector('[data-a="activate"]').addEventListener('click', go);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
}
