import { $, esc, icon } from './util.js';
import { prefs, savePrefs } from './prefs.js';
import { closeFlyout } from './toolbar.js';
import { STT_MODELS, SpeechRec, sttSize, stt, sttCached, sttDevice, sttKey } from './voice.js';
import { menuOpen, toggleMenu } from './notes.js';
import { comboLabel } from './keys.js';
import { openSettings } from './settings.js';

/* ============================ diálogos: bienvenida y aviso de descarga ============================ */
export const dialogEl = $('#dialog');
export let dialogOpen = null; // función que lo cierra
/** Diálogo sencillo: { title, html, wide, buttons: [{ label, primary, run }] }. Esc o fuera = cerrar. */
export function showDialog({ title, html, wide, buttons = [] }) {
  closeDialog();
  if (menuOpen) toggleMenu(false);
  closeFlyout();
  dialogEl.innerHTML = `
    <div class="st-backdrop"></div>
    <div class="dlg-panel panel${wide ? ' wide' : ''}" role="dialog" aria-label="${esc(title)}">
      <div class="st-head"><span>${esc(title)}</span><button class="ibtn" data-a="close" title="Cerrar (Esc)" aria-label="Cerrar">${icon('x')}</button></div>
      <div class="dlg-body">${html}</div>
      <div class="dlg-foot">${buttons.map((b, i) => `<button class="btn ${b.primary ? 'primary' : 'st-btn'}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div>
    </div>`;
  const close = () => { dialogEl.hidden = true; dialogEl.innerHTML = ''; dialogOpen = null; };
  dialogOpen = close;
  dialogEl.querySelector('.st-backdrop').addEventListener('click', close);
  dialogEl.querySelector('[data-a="close"]').addEventListener('click', close);
  for (const b of dialogEl.querySelectorAll('[data-i]')) b.addEventListener('click', () => { close(); const f = buttons[b.dataset.i].run; if (f) f(); });
  dialogEl.hidden = false;
  const primary = dialogEl.querySelector('.btn.primary');
  if (primary) primary.focus();
}
export function closeDialog() { if (dialogOpen) dialogOpen(); }

export const kbdOf = (id) => { const c = (prefs.keys[id] || [])[0]; return c ? `<kbd>${esc(comboLabel(c))}</kbd>` : ''; };
export function showWelcome() {
  const row = (ic, title, text) => `<div class="wl-row"><span class="wl-ic">${icon(ic)}</span><div><div class="wl-t">${title}</div><div class="wl-s">${text}</div></div></div>`;
  showDialog({
    title: 'Te damos la bienvenida a Peniwiser',
    wide: true,
    html: `<p class="wl-intro">Una pizarra infinita para tomar notas a mano, con tu voz y con imágenes. Todo se guarda solo.</p>
      <div class="wl-grid">
        ${row('pen', 'Dibujar', `Lápiz ${kbdOf('tool.pen')} · Pincel ${kbdOf('tool.brush')} · Borrador ${kbdOf('tool.eraser')}. Mantén pulsada una herramienta para cambiar color y tamaño.`)}
        ${row('lasso', 'Seleccionar', `Lazo ${kbdOf('tool.lasso')}: rodea trazos para moverlos, escalarlos o copiarlos.`)}
        ${row('fit', 'Moverse', `Mantén ${kbdOf('hold.pan')} y arrastra (o el botón lateral del lápiz). Rueda del ratón: zoom. ${kbdOf('hold.zoomwheel')}: rueda de zoom.`)}
        ${row('mic', 'Voz', `${kbdOf('voice.record')} graba una nota de voz y ${kbdOf('voice.dictate')} la convierte en texto. Mantén pulsado para hablar.`)}
        ${row('edit', 'Formas', 'Al final de un trazo, deja el lápiz quieto: se vuelve línea recta, rectángulo o círculo.')}
        ${row('settings', 'Configuración', `${kbdOf('ui.settings')}: micrófono, botones de la tablet y una carpeta de OneDrive o Dropbox para tener las notas en todos tus equipos.`)}
      </div>
      <p class="wl-foot">Puedes volver a ver esto en ☰ → Ayuda y atajos.</p>`,
    buttons: [
      { label: 'Configurar la tablet', run: () => openSettings('keys') },
      { label: 'Empezar', primary: true },
    ],
  });
}

/**
 * Antes de la primera transcripción local: avisar de la descarga del modelo (y dar alternativas).
 * Devuelve true si se puede empezar ya.
 */
export function sttConsent(onGo) {
  if (prefs.sttAgreed || stt.cachedNow || stt.ready === sttKey()) return true;
  const m = STT_MODELS[prefs.sttModel];
  const buttons = [{ label: 'Cancelar' }];
  if (SpeechRec) buttons.push({ label: 'Usar el servicio de Edge', run: () => { prefs.sttEngine = 'edge'; savePrefs(); onGo(); } });
  if (prefs.sttModel !== 'base') buttons.push({ label: `Modelo rápido (${sttSize('base')} MB)`, run: () => { prefs.sttModel = 'base'; prefs.sttAgreed = true; savePrefs(); onGo(); } });
  buttons.push({ label: 'Descargar y empezar', primary: true, run: () => { prefs.sttAgreed = true; savePrefs(); onGo(); } });
  showDialog({
    title: 'Descargar el modelo de voz',
    html: `<p>Para convertir tu voz en texto <b>en este equipo</b> (privado, sin enviar nada a internet), Peniwiser descarga
      una sola vez el modelo Whisper <b>«${m.label}»</b>: unos <b>${sttSize(prefs.sttModel)} MB</b>${sttDevice() === 'webgpu' ? ', en su versión para la tarjeta gráfica' : ''}.</p>
      <p>Después funciona sin conexión. Mientras se descarga ya puedes hablar: verás el progreso en el panel.</p>`,
    buttons,
  });
  return false;
}
/** Al arrancar y al cambiar de modelo: ¿ya está descargado? (para no preguntar sin motivo) */
export async function refreshSttCached() { stt.cachedNow = await sttCached(prefs.sttModel); }
