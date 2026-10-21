import { $, clamp, esc, icon } from './util.js';
import { toolbar } from './dom.js';
import { prefs, savePrefs, toast, tr } from './prefs.js';
import { Store } from './store.js';
import { note } from './note.js';
import { raf } from './render.js';
import { sel } from './lasso.js';
import { closeFlyout } from './toolbar.js';
import { AUDIO_BARS, aiming, createTextNote, dropPlacing, finishAim, fmtDur, placing, setTextContent, textEls } from './texts.js';
import { menuOpen, toggleMenu } from './notes.js';
import { keyHint } from './keys.js';
import { sttConsent } from './dialogs.js';
import { renderMicOptions, renderSttStatus, settingsOpen, settingsTab } from './settings.js';

/* ============================ dictado por voz ============================ */
export const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
// Código BCP-47 (el servicio de Edge distingue variantes; Whisper solo usa el idioma) y nombre propio
export const VOICE_LANGS = [
  ['es-ES', 'Español (España)'], ['es-MX', 'Español (México)'], ['es-AR', 'Español (Argentina)'],
  ['es-CL', 'Español (Chile)'], ['es-CO', 'Español (Colombia)'], ['es-US', 'Español (EE. UU.)'],
  ['en-US', 'English (US)'], ['en-GB', 'English (UK)'],
  ['pt-BR', 'Português (Brasil)'], ['pt-PT', 'Português (Portugal)'], ['fr-FR', 'Français'], ['it-IT', 'Italiano'],
  ['de-DE', 'Deutsch'], ['ca-ES', 'Català'], ['gl-ES', 'Galego'], ['eu-ES', 'Euskara'], ['nl-NL', 'Nederlands'],
  ['sv-SE', 'Svenska'], ['nb-NO', 'Norsk'], ['da-DK', 'Dansk'], ['fi-FI', 'Suomi'], ['pl-PL', 'Polski'],
  ['cs-CZ', 'Čeština'], ['ro-RO', 'Română'], ['hu-HU', 'Magyar'], ['el-GR', 'Ελληνικά'], ['tr-TR', 'Türkçe'],
  ['ru-RU', 'Русский'], ['uk-UA', 'Українська'], ['he-IL', 'עברית'], ['ar-SA', 'العربية'], ['hi-IN', 'हिन्दी'],
  ['id-ID', 'Bahasa Indonesia'], ['vi-VN', 'Tiếng Việt'], ['th-TH', 'ไทย'], ['zh-CN', '中文 (简体)'],
  ['ja-JP', '日本語'], ['ko-KR', '한국어'],
];
export const dictEl = $('#dictation');
export let dict = null;

export function defaultVoiceLang() {
  const langs = navigator.languages || [navigator.language || ''];
  // el idioma del sistema si está en la lista (exacto o, si no, la primera variante); si no, español
  for (const l of langs) {
    const exact = VOICE_LANGS.find(([c]) => c.toLowerCase() === l.toLowerCase());
    if (exact) return exact[0];
    const same = VOICE_LANGS.find(([c]) => c.split('-')[0] === l.split('-')[0].toLowerCase());
    if (same) return same[0];
  }
  return 'es-ES';
}
export const joinText = (a, b) => {
  b = b.trim();
  if (!b) return a;
  if (!a) return b;
  return a + (/\n$/.test(a) ? '' : ' ') + b;
};
/** Comandos hablados sencillos y mayúsculas al inicio de frase. */
export function tidySpoken(s) {
  s = s
    .replace(/\s*\bpunto y aparte\b[.,]?\s*/gi, '.\n')
    .replace(/\s*\b(nueva l[ií]nea|salto de l[ií]nea)\b[.,]?\s*/gi, '\n')
    .replace(/\s*\bpunto y seguido\b[.,]?\s*/gi, '. ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\.\./g, '.')
    .trim();
  return s.replace(/(^|[.!?¡¿]\s+|\n)(\p{Ll})/gu, (m, p, c) => p + c.toUpperCase());
}
export const dictFullText = () => tidySpoken(joinText(joinText(dict.base, dict.session), dict.interim));

export function toggleDictation() { if (dict) stopDictation(false); else startDictation(null); }

/*
 * Dos motores:
 *  - 'local': graba con el micrófono elegido y, al pulsar Listo, Whisper lo pasa a texto
 *    en este equipo (js/stt-worker.js). No depende de ningún servicio externo.
 *  - 'edge': reconocimiento en vivo del servicio de voz de Edge (Web Speech API).
 */
export function startDictation(target, quick = false) {
  if (dict) { stopDictation(false); return; }
  if (recState) { toast('Termina primero la grabación'); return; }
  const engine = prefs.sttEngine === 'edge' && SpeechRec ? 'edge' : 'local';
  if (engine === 'local' && (!window.MediaRecorder || !window.Worker)) { toast('Este navegador no puede transcribir'); return; }
  if (engine === 'local' && !sttConsent(() => startDictation(target))) return;
  if (placing) dropPlacing();
  if (aiming) finishAim(true);
  closeFlyout();
  if (menuOpen) toggleMenu(false);
  const d = dict = {
    engine, quick, rec: null, base: '', session: '', interim: '', target, stopping: false, cancelled: false, error: null, timer: 0,
    stream: null, micLabel: '', mr: null, chunks: [], levels: [], stopMeter: null, t0: 0, tick: 0, phase: 'opening',
  };
  if (!quick) buildDictationPanel();
  updateVoiceButton();
  if (engine === 'local') sttWarm(); // el modelo se carga mientras hablas
  if (engine === 'edge' && !prefs.mic) { beginRecognition(); return; }
  getMicStream().then((stream) => {
    if (dict !== d || d.stopping) { stopStream(stream); if (dict === d) finishDictation(); return; }
    d.stream = stream;
    d.micLabel = trackLabel(stream);
    if (engine === 'local') beginLocalListening(d);
    else { renderDictation(); beginRecognition(); } // Edge/Chrome 135+ escuchan esa pista
  }, (err) => {
    if (dict !== d) return;
    d.error = 'mic';
    toast(micErrorMsg(err));
    finishDictation();
  });
}

/* ---- motor local ---- */
export function beginLocalListening(d) {
  const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported(m));
  d.mr = new MediaRecorder(d.stream, mime ? { mimeType: mime } : undefined);
  d.mr.ondataavailable = (e) => { if (e.data && e.data.size) d.chunks.push(e.data); };
  d.mr.onstop = () => transcribeLocal(d);
  d.mr.start(1000);
  d.t0 = performance.now();
  d.phase = 'listening';
  d.stopMeter = createMeter(d.stream, (lv) => { d.levels.push(lv); if (dict === d && d.phase === 'listening') drawMeter(d.levels); });
  d.tick = setInterval(() => { if (dict === d) renderDictTime(d); }, 200);
  renderDictation();
}
export async function transcribeLocal(d) {
  if (dict !== d || d.cancelled) return;
  stopStream(d.stream); d.stream = null;
  if (d.stopMeter) { d.stopMeter(); d.stopMeter = null; }
  clearInterval(d.tick);
  // casi silencio: Whisper "inventa" frases con el silencio, mejor no transcribir
  if (!d.chunks.length || Math.max(0, ...d.levels) < 0.12) { finishDictation(); return; }
  d.phase = 'transcribing';
  renderDictation();
  try {
    const audio = await decodeTo16k(new Blob(d.chunks, { type: d.mr.mimeType || 'audio/webm' }));
    if (dict !== d || d.cancelled) return;
    const text = await sttTranscribe(audio, prefs.voiceLang);
    if (dict !== d || d.cancelled) return;
    d.base = cleanWhisper(text);
  } catch (err) {
    console.error(err);
    if (dict !== d) return;
    d.error = 'stt';
    toast('No se pudo transcribir: ' + (/fetch|network|Failed to/i.test(err.message) ? 'la primera vez hace falta internet para descargar el modelo de voz' : err.message));
  }
  finishDictation();
}
/** Audio grabado -> muestras mono a 16 kHz (lo que espera Whisper). */
export async function decodeTo16k(blob) {
  const ac = new OfflineAudioContext(1, 16000, 16000);
  const buf = await ac.decodeAudioData(await blob.arrayBuffer());
  if (buf.numberOfChannels === 1) return buf.getChannelData(0).slice();
  const a = buf.getChannelData(0), b = buf.getChannelData(1), out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = (a[i] + b[i]) / 2;
  return out;
}
// frases que Whisper suele inventar en los silencios (vienen de subtítulos de vídeos)
export const WHISPER_JUNK = /[^.!?¡¿]*(subt[ií]tulos? (realizados|por|de)|amara\.org|gracias por ver|suscr[ií]bete)[^.!?]*[.!?]*/gi;
export function cleanWhisper(s) {
  return s.replace(WHISPER_JUNK, ' ').replace(/\s+/g, ' ').trim();
}

/* ---- Whisper en un worker ---- */
export let sttWorker = null, sttSeq = 0;
export const sttPending = new Map();
export const stt = { ready: null, progress: null, failed: null, gpuFailed: null, last: null }; // modelo listo, descarga en curso, último error
// WebGPU solo si el navegador lo tiene y no ha fallado ya en esta sesión
export const sttDevice = () => (prefs.sttDevice === 'webgpu' && navigator.gpu && !stt.gpuFailed ? 'webgpu' : 'wasm');
export const sttKey = () => prefs.sttModel + '/' + sttDevice();
// Whisper usa el código de dos letras ("es", "fr"…); el noruego es "no"
export const WHISPER_LANG = (code) => { const l = String(code || 'es').split('-')[0].toLowerCase(); return l === 'nb' ? 'no' : l; };
// tamaño de la descarga en MB: la versión para la tarjeta gráfica es más grande (codificador en fp32)
export const STT_MODELS = { base: { label: 'Rápido', cpu: 75, gpu: 195 }, small: { label: 'Preciso', cpu: 240, gpu: 560 } };
export const sttSize = (model) => STT_MODELS[model][sttDevice() === 'webgpu' ? 'gpu' : 'cpu'];
export function sttGetWorker() {
  if (sttWorker) return sttWorker;
  sttWorker = new Worker('js/stt-worker.js', { type: 'module' });
  sttWorker.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'progress') stt.progress = m;
    else if (m.type === 'ready') { stt.ready = m.model + '/' + m.device; stt.progress = null; stt.failed = null; }
    else if (m.type === 'fallback') { stt.gpuFailed = m.message; stt.progress = null; }
    else if (m.type === 'error') {
      stt.progress = null;
      if (!m.id) stt.failed = m.message;
    }
    const p = m.id && sttPending.get(m.id);
    if (p) { sttPending.delete(m.id); m.type === 'result' ? p.res(m.text, m) : p.rej(new Error(m.message)); }
    if (dict && dict.engine === 'local') renderDictation();
    if (settingsOpen && settingsTab === 'mic') renderSttStatus();
  };
  sttWorker.onerror = (e) => {
    console.error('stt-worker', e);
    for (const p of sttPending.values()) p.rej(new Error(e.message || 'el motor de voz falló'));
    sttPending.clear();
    sttWorker.terminate();
    sttWorker = null;
    stt.progress = null;
    stt.failed = e.message || 'el motor de voz falló';
    if (settingsOpen && settingsTab === 'mic') renderSttStatus();
  };
  return sttWorker;
}
export function sttWarm() {
  if (stt.ready === sttKey()) return;
  stt.failed = null;
  sttGetWorker().postMessage({ type: 'load', model: prefs.sttModel, device: sttDevice() });
}
export function sttTranscribe(audio, lang) {
  return new Promise((res, rej) => {
    const id = ++sttSeq;
    const secs = audio.length / 16000;
    sttPending.set(id, { res: (text, m) => { stt.last = { secs, ms: m.ms, device: m.device }; res(text); }, rej });
    sttGetWorker().postMessage({ type: 'transcribe', id, model: prefs.sttModel, device: sttDevice(), audio, lang: WHISPER_LANG(lang) }, [audio.buffer]);
  });
}
/** ¿Está el modelo en la caché del navegador? (transformers.js usa "transformers-cache") */
export async function sttCached(model, device = sttDevice()) {
  if (stt.ready === model + '/' + device) return true;
  try {
    const c = await caches.open('transformers-cache');
    const dec = device === 'webgpu' ? 'decoder_model_merged_q4' : 'decoder_model_merged_quantized';
    return (await c.keys()).some((r) => r.url.includes('whisper-' + model) && r.url.includes(dec));
  } catch { return false; }
}
export const pct = (p) => (p && p.total ? Math.floor((p.loaded / p.total) * 100) : 0);

/* ---- motor de Edge ---- */
export function beginRecognition() {
  const rec = new SpeechRec();
  rec.lang = prefs.voiceLang;
  rec.continuous = true;
  rec.interimResults = true;
  dict.rec = rec;
  rec.onresult = (e) => {
    if (!dict || dict.rec !== rec) return;
    let fin = '', interim = '';
    for (let i = 0; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) fin = joinText(fin, r[0].transcript);
      else interim = joinText(interim, r[0].transcript);
    }
    dict.session = fin; dict.interim = interim;
    renderDictation();
  };
  rec.onerror = (e) => {
    if (!dict || dict.rec !== rec || e.error === 'no-speech' || e.error === 'aborted') return;
    dict.error = e.error;
    const msg = {
      'not-allowed': 'Permite el acceso al micrófono para dictar',
      'service-not-allowed': 'Permite el acceso al micrófono para dictar',
      'audio-capture': 'No se encontró ningún micrófono',
      network: 'El servicio de voz de Edge no responde. Usa la transcripción «En este equipo» (☰ → Configuración)',
      'language-not-supported': 'Idioma no disponible para dictado',
    }[e.error] || 'Error de dictado: ' + e.error;
    toast(msg);
  };
  rec.onend = () => {
    if (!dict || dict.rec !== rec) return;
    // los navegadores cortan tras un silencio: seguimos escuchando hasta pulsar "Listo"
    dict.base = joinText(dict.base, dict.session);
    dict.session = '';
    if (!dict.stopping && !dict.error) {
      dict.interim = '';
      try { beginRecognition(); return; } catch { /* terminar */ }
    }
    dict.base = joinText(dict.base, dict.interim);
    dict.interim = '';
    finishDictation();
  };
  const track = dict.stream && dict.stream.getAudioTracks()[0];
  try {
    if (track && track.readyState === 'live') {
      try { rec.start(track); } catch (err) { if (err.name !== 'TypeError') throw err; rec.start(); }
    } else rec.start();
  } catch (err) { console.error(err); dict.error = 'start'; toast('No se pudo iniciar el dictado'); finishDictation(); }
}
export function stopDictation(cancel) {
  if (!dict) return;
  if (dict.stopping) { if (cancel) { dict.cancelled = true; finishDictation(); } return; } // cancelar mientras transcribe
  dict.stopping = true;
  dict.cancelled = cancel;
  if (dict.engine === 'local') {
    if (cancel || !dict.mr) { finishDictation(); return; }
    renderDictation();
    dict.mr.stop(); // onstop -> transcribeLocal
    return;
  }
  renderDictation();
  if (!dict.rec) { finishDictation(); return; } // aún esperando el micrófono
  try { cancel ? dict.rec.abort() : dict.rec.stop(); } catch { /* ya terminado */ }
  // por si el servicio nunca responde
  dict.timer = setTimeout(() => { if (dict) { dict.base = joinText(joinText(dict.base, dict.session), dict.interim); dict.session = dict.interim = ''; finishDictation(); } }, 3000);
}
export function finishDictation() {
  if (!dict) return;
  const d = dict;
  dict = null;
  clearTimeout(d.timer);
  clearInterval(d.tick);
  if (d.stopMeter) d.stopMeter();
  if (d.mr && d.mr.state !== 'inactive') { d.mr.onstop = null; d.mr.stop(); }
  stopStream(d.stream);
  if (!d.quick) dictEl.hidden = true;
  updateVoiceButton();
  if (d.cancelled) return;
  const text = tidySpoken(d.base);
  if (!text) { if (!d.error) toast('No se escuchó nada'); return; }
  // lo dictado después se añade en una línea nueva
  if (d.target && note.texts.includes(d.target)) setTextContent(d.target, d.target.text.replace(/\s+$/, '') + '\n' + text);
  else createTextNote(text);
}
export function buildDictationPanel() {
  const local = dict.engine === 'local';
  dictEl.innerHTML = `
    <div class="dc-head">
      <span class="dc-pulse"></span><span class="dc-status"></span>${local ? '<span class="rc-time">0:00</span>' : ''}
      <span class="dc-mic" title="Cámbialo en ☰ → Configuración"></span>
      <select class="dc-lang" title="Idioma del dictado">${VOICE_LANGS.map(([c, n]) => `<option value="${c}">${n}</option>`).join('')}</select>
    </div>
    ${local ? `<div class="rc-meter">${'<i></i>'.repeat(REC_BARS)}</div><div class="dc-sub"></div>` : '<div class="dc-text"></div>'}
    <div class="dc-actions">
      <button class="btn ghost" data-a="cancel">Cancelar</button>
      <button class="btn primary" data-a="ok">Listo</button>
    </div>`;
  const sel = dictEl.querySelector('.dc-lang');
  sel.value = prefs.voiceLang;
  sel.addEventListener('change', () => {
    prefs.voiceLang = sel.value; savePrefs();
    // Edge: reiniciar el reconocimiento con el nuevo idioma (onend lo vuelve a abrir)
    if (dict && dict.rec && !dict.stopping) try { dict.rec.stop(); } catch { /* nada */ }
  });
  dictEl.querySelector('[data-a="cancel"]').addEventListener('click', () => stopDictation(true));
  dictEl.querySelector('[data-a="ok"]').addEventListener('click', () => stopDictation(false));
  dictEl.hidden = false;
  renderDictation();
}
export function renderDictation() {
  if (!dict) return;
  if (dict.quick) { renderHud(); return; }
  if (dict.engine === 'local') { renderLocalDictation(dict); return; }
  dictEl.querySelector('.dc-status').textContent = dict.stopping ? 'Terminando…'
    : !dict.rec ? 'Abriendo el micrófono…'
    : dict.target ? 'Transcribiendo · se añadirá a la nota' : 'Transcribiendo…';
  dictEl.querySelector('.dc-mic').innerHTML = icon('mic') + `<span>${esc(dict.micLabel || micName(prefs.mic))}</span>`;
  dictEl.querySelector('.dc-pulse').classList.toggle('off', dict.stopping);
  const fin = tidySpoken(joinText(dict.base, dict.session));
  const box = dictEl.querySelector('.dc-text');
  box.innerHTML = fin || dict.interim
    ? `<span>${esc(fin)}</span>${dict.interim ? `<span class="interim">${fin ? ' ' : ''}${esc(dict.interim)}</span>` : ''}`
    : '<span class="ph">Habla ahora… di «punto y aparte» o «nueva línea» para saltar de línea.</span>';
  box.scrollTop = box.scrollHeight;
}
export function renderLocalDictation(d) {
  const q = (s) => dictEl.querySelector(s);
  const transcribing = d.phase === 'transcribing';
  q('.dc-status').textContent = transcribing ? 'Convirtiendo a texto…'
    : d.phase === 'opening' ? 'Abriendo el micrófono…'
    : d.stopping ? 'Terminando…'
    : d.target ? 'Escuchando · se añadirá a la nota' : 'Escuchando…';
  q('.dc-pulse').classList.toggle('off', d.phase !== 'listening' || d.stopping);
  q('.dc-pulse').classList.toggle('busy', transcribing);
  q('.dc-mic').innerHTML = icon('mic') + `<span>${esc(d.micLabel || micName(prefs.mic))}</span>`;
  q('.rc-meter').classList.toggle('dim', transcribing);
  const ok = q('[data-a="ok"]');
  ok.disabled = d.stopping;
  let sub;
  if (stt.progress && stt.ready !== sttKey()) {
    sub = `Descargando el modelo de voz (solo la primera vez)… ${pct(stt.progress)} % de ${Math.round(stt.progress.total / 1e6)} MB`;
  } else if (transcribing) {
    sub = stt.ready === sttKey() ? 'Transcribiendo en este equipo…' : 'Preparando el modelo de voz…';
  } else {
    sub = 'Habla con calma; al pulsar <b>Listo</b> se convierte en texto. Di «punto y aparte» para saltar de línea.';
  }
  q('.dc-sub').innerHTML = sub;
  renderDictTime(d);
}
export function renderDictTime(d) {
  if (d.quick) { renderHud(); return; }
  const el = dictEl.querySelector('.rc-time');
  if (!el || !d.t0) return;
  const end = d.phase === 'listening' && !d.stopping ? performance.now() : (d.tStop ||= performance.now());
  el.textContent = fmtDur((end - d.t0) / 1000);
}
/** Barras del medidor de nivel del panel inferior (últimos valores a la derecha). */
export function drawMeter(lv) {
  const cur = recState || dict;
  if (cur && cur.quick) { hudLevels(lv); return; }
  const bars = dictEl.querySelectorAll('.rc-meter i');
  for (let i = 0; i < bars.length; i++) bars[i].style.height = Math.max(4, (lv[lv.length - bars.length + i] || 0) * 100) + '%';
}

/*
 * Mantener pulsado (botón de la barra, tecla o botón de la tablet): graba mientras se
 * mantiene y al soltar crea la nota. Un toque corto abre el panel de siempre.
 */
export const HOLD_TAP_MS = 350;
export const hudEl = $('#voiceHud');
export let voicePress = null; // { kind, t0 }
export const voiceActive = (kind) => (kind === 'record' ? recState : dict);
export function voiceDown(kind) {
  const cur = voiceActive(kind);
  if (cur) { // ya en marcha (panel abierto): esta pulsación la termina
    voicePress = null;
    if (!cur.stopping) kind === 'record' ? stopRecording(false) : stopDictation(false);
    return;
  }
  voicePress = { kind, t0: performance.now() };
  if (kind === 'record') startRecording(true); else startDictation(null, true);
  if (!voiceActive(kind)) voicePress = null; // no pudo empezar
}
export function voiceUp(kind) {
  const p = voicePress;
  if (!p || p.kind !== kind) return;
  voicePress = null;
  const cur = voiceActive(kind);
  if (!cur || !cur.quick || cur.stopping) return;
  if (performance.now() - p.t0 < HOLD_TAP_MS) {
    // toque corto: seguir con el panel para hablar sin mantener pulsado
    cur.quick = false;
    renderHud();
    if (kind === 'record') { buildRecordPanel(); } else { buildDictationPanel(); }
    updateVoiceButton();
  } else if (kind === 'record') stopRecording(false);
  else stopDictation(false);
}
export function bindHoldButton(btn, kind) {
  let pid = null;
  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    pid = e.pointerId;
    btn.setPointerCapture(pid);
    voiceDown(kind);
  });
  const up = (e) => { if (e.pointerId !== pid) return; pid = null; voiceUp(kind); };
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}

/** Indicador junto al botón mientras se graba/transcribe en modo "mantener pulsado". */
export function renderHud() {
  const cur = recState || dict;
  const kind = recState ? 'record' : 'dictate';
  for (const b of toolbar.querySelectorAll('[data-act="record"], [data-act="dictate"]')) {
    const on = !!(cur && cur.quick && b.dataset.act === kind);
    b.classList.toggle('holding', on && !(dict && dict.phase === 'transcribing'));
    b.classList.toggle('busy', on && !!(dict && dict.phase === 'transcribing'));
  }
  if (!cur || !cur.quick) { hudEl.hidden = true; return; }
  const btn = toolbar.querySelector(`[data-act="${kind}"]`);
  if (hudEl.hidden || hudEl.dataset.kind !== kind) {
    hudEl.dataset.kind = kind;
    hudEl.innerHTML = '<span class="vh-dot"></span><span class="vh-time"></span><span class="vh-lv">' + '<i></i>'.repeat(7) + '</span><span class="vh-txt"></span>';
    hudEl.hidden = false;
    const br = btn.getBoundingClientRect();
    hudEl.style.left = toolbar.getBoundingClientRect().right + 10 + 'px';
    hudEl.style.top = br.top + br.height / 2 + 'px';
  }
  const transcribing = dict && dict.phase === 'transcribing';
  hudEl.classList.toggle('busy', !!transcribing);
  let time = '', txt;
  if (transcribing) {
    txt = stt.progress && stt.ready !== sttKey() ? `Descargando el modelo de voz… ${pct(stt.progress)} %` : 'Convirtiendo a texto…';
  } else if (!cur.t0) txt = 'Abriendo el micrófono…';
  else if (cur.stopping) txt = 'Guardando…';
  else {
    time = fmtDur((performance.now() - cur.t0) / 1000);
    txt = kind === 'record' ? 'Suelta para guardar' : 'Suelta para transcribir';
  }
  hudEl.querySelector('.vh-time').textContent = time;
  hudEl.querySelector('.vh-txt').textContent = txt;
}
export function hudLevels(lv) {
  const bars = hudEl.querySelectorAll('.vh-lv i');
  for (let i = 0; i < bars.length; i++) bars[i].style.height = Math.max(12, (lv[lv.length - bars.length + i] || 0) * 100) + '%';
  const btn = toolbar.querySelector('.tbtn.holding');
  if (btn) btn.style.setProperty('--lv', (lv[lv.length - 1] || 0).toFixed(3));
}
export function updateVoiceButton() {
  const r = toolbar.querySelector('[data-act="record"]');
  if (r) {
    r.classList.toggle('rec', !!recState && !recState.quick);
    r.title = recState ? 'Terminar la grabación' : `Nota de voz${keyHint('voice.record')} — mantén pulsado mientras hablas, o toca para abrir el panel`;
  }
  const d = toolbar.querySelector('[data-act="dictate"]');
  if (d) {
    d.classList.toggle('rec', !!dict && !dict.quick);
    d.title = dict ? 'Terminar la transcripción' : `Transcribir voz a texto${keyHint('voice.dictate')} — mantén pulsado mientras hablas, o toca para abrir el panel`;
  }
  if (r && d) renderHud();
}

/* ============================ micrófono ============================ */
export let micDevices = [];   // entradas de audio conocidas (con nombre si hay permiso)
export const stopStream = (s) => { if (s) for (const tr of s.getTracks()) tr.stop(); };
export const trackLabel = (s) => { const tr = s && s.getAudioTracks()[0]; return (tr && tr.label) || ''; };
export const micConstraints = (id) => ({
  audio: {
    ...(id ? { deviceId: { exact: id } } : {}),
    echoCancellation: prefs.micClean, noiseSuppression: prefs.micClean, autoGainControl: prefs.micClean,
  },
});
/** Abre el micrófono elegido; si ya no está conectado, avisa y usa el predeterminado. */
export async function getMicStream(id = prefs.mic) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error('sin micrófono'), { name: 'NotSupportedError' });
  try {
    const s = await navigator.mediaDevices.getUserMedia(micConstraints(id));
    refreshMicDevices();
    return s;
  } catch (err) {
    if (!id || (err.name !== 'OverconstrainedError' && err.name !== 'NotFoundError')) throw err;
    toast('El micrófono elegido no está conectado: se usa el predeterminado');
    return getMicStream('');
  }
}
export function micErrorMsg(err) {
  return {
    NotAllowedError: 'Permite el acceso al micrófono (icono del candado en la barra de Edge)',
    SecurityError: 'Permite el acceso al micrófono',
    NotFoundError: 'No se encontró ningún micrófono',
    NotReadableError: 'El micrófono está ocupado por otra aplicación',
    NotSupportedError: 'Este navegador no permite usar el micrófono',
  }[err && err.name] || 'No se pudo abrir el micrófono';
}
export async function refreshMicDevices() {
  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    micDevices = all.filter((d) => d.kind === 'audioinput');
  } catch { micDevices = []; }
  if (settingsOpen && settingsTab === 'mic') renderMicOptions();
}
if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', refreshMicDevices);
/** Nombre legible del micrófono (Windows antepone "Predeterminado - " al dispositivo por defecto). */
export function micName(id) {
  if (!id) {
    const def = micDevices.find((d) => d.deviceId === 'default');
    const name = def && def.label.replace(/^(Predeterminado|Default)\s*-\s*/i, '');
    return name ? 'Predeterminado: ' + name : 'Micrófono predeterminado';
  }
  const d = micDevices.find((x) => x.deviceId === id);
  return d && d.label ? d.label : 'Micrófono elegido';
}
/** Medidor de nivel (0–1) en vivo de un stream; devuelve la función para pararlo. */
export function createMeter(stream, cb) {
  let ac;
  try { ac = new AudioContext(); } catch { return () => {}; }
  const an = ac.createAnalyser();
  an.fftSize = 1024;
  ac.createMediaStreamSource(stream).connect(an);
  const buf = new Float32Array(an.fftSize);
  let alive = true, raf = 0;
  const tick = () => {
    if (!alive) return;
    an.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const db = 20 * Math.log10(Math.sqrt(sum / buf.length) + 1e-8);
    cb(clamp((db + 58) / 52, 0, 1));
    raf = requestAnimationFrame(tick);
  };
  tick();
  return () => { alive = false; cancelAnimationFrame(raf); ac.close().catch(() => {}); };
}

/* ============================ notas de voz (grabación) ============================ */
export let recState = null;
export const REC_BARS = 48;

export function toggleRecording() { if (recState) stopRecording(false); else startRecording(); }

/** quick: grabación "mientras se mantiene pulsado" (sin panel, solo la animación del botón). */
export async function startRecording(quick = false) {
  if (recState) return;
  if (dict) { toast('Termina primero la transcripción'); return; }
  if (!window.MediaRecorder) { toast('Este navegador no puede grabar audio'); return; }
  if (placing) dropPlacing();
  if (aiming) finishAim(true);
  closeFlyout();
  if (menuOpen) toggleMenu(false);
  const r = recState = { quick, stream: null, mr: null, chunks: [], levels: [], t0: 0, dur: 0, stopMeter: null, timer: 0, stopping: false, cancelled: false };
  if (!quick) buildRecordPanel();
  updateVoiceButton();
  try {
    r.stream = await getMicStream();
  } catch (err) {
    if (recState === r) { toast(micErrorMsg(err)); r.cancelled = true; finishRecording(r); }
    return;
  }
  if (recState !== r || r.stopping) { stopStream(r.stream); if (recState === r) finishRecording(r); return; }
  const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported(m));
  r.mr = new MediaRecorder(r.stream, mime ? { mimeType: mime, audioBitsPerSecond: 64000 } : undefined);
  r.mr.ondataavailable = (e) => { if (e.data && e.data.size) r.chunks.push(e.data); };
  r.mr.onstop = () => finishRecording(r);
  r.mr.start(1000);
  r.t0 = performance.now();
  r.stopMeter = createMeter(r.stream, (lv) => { r.levels.push(lv); renderRecordMeter(r); });
  r.timer = setInterval(() => renderRecordTime(r), 200);
  renderRecordPanel(r);
}
export function stopRecording(cancel) {
  const r = recState;
  if (!r || r.stopping) return;
  r.stopping = true;
  r.cancelled = cancel;
  r.dur = r.t0 ? (performance.now() - r.t0) / 1000 : 0;
  renderRecordPanel(r);
  if (r.mr && r.mr.state !== 'inactive') r.mr.stop();
  else finishRecording(r); // aún esperando el micrófono: startRecording cerrará el stream
}
export function finishRecording(r) {
  if (recState !== r) return;
  recState = null;
  clearInterval(r.timer);
  if (r.stopMeter) r.stopMeter();
  stopStream(r.stream);
  if (!r.quick) dictEl.hidden = true;
  updateVoiceButton();
  if (r.cancelled || !r.chunks.length) return;
  if (r.dur < 0.5) { toast('La grabación es demasiado corta'); return; }
  const blob = new Blob(r.chunks, { type: (r.mr && r.mr.mimeType) || 'audio/webm' });
  const t = createTextNote('', { kind: 'audio', dur: r.dur, peaks: peaksOf(r.levels) });
  t.mw = t.fs * 13;
  Store.putAudio({ id: t.id, noteId: note.id, blob }).catch((e) => { console.error(e); toast('No se pudo guardar el audio'); });
}
/** Reduce los niveles grabados a AUDIO_BARS barras (1–10) para dibujar la forma de onda. */
export function peaksOf(levels) {
  if (!levels.length) return Array(AUDIO_BARS).fill(3);
  const out = [];
  for (let i = 0; i < AUDIO_BARS; i++) {
    const a = Math.floor((i * levels.length) / AUDIO_BARS), b = Math.max(a + 1, Math.floor(((i + 1) * levels.length) / AUDIO_BARS));
    let m = 0;
    for (let k = a; k < b && k < levels.length; k++) m = Math.max(m, levels[k]);
    out.push(m);
  }
  const top = Math.max(...out, 0.05);
  return out.map((v) => Math.max(1, Math.round((v / top) * 10)));
}
export function buildRecordPanel() {
  dictEl.innerHTML = `
    <div class="dc-head">
      <span class="dc-pulse"></span><span class="dc-status"></span><span class="rc-time">0:00</span>
      <span class="dc-mic" title="Cámbialo en ☰ → Configuración"></span>
    </div>
    <div class="rc-meter">${'<i></i>'.repeat(REC_BARS)}</div>
    <div class="dc-actions">
      <button class="btn ghost" data-a="cancel">Cancelar</button>
      <button class="btn primary" data-a="ok">Listo</button>
    </div>`;
  dictEl.querySelector('[data-a="cancel"]').addEventListener('click', () => stopRecording(true));
  dictEl.querySelector('[data-a="ok"]').addEventListener('click', () => stopRecording(false));
  dictEl.hidden = false;
  renderRecordPanel(recState);
}
export function renderRecordPanel(r) {
  if (!r || recState !== r) return;
  if (r.quick) { renderHud(); return; }
  dictEl.querySelector('.dc-status').textContent = r.stopping ? 'Guardando…' : r.t0 ? 'Grabando nota de voz' : 'Abriendo el micrófono…';
  dictEl.querySelector('.dc-pulse').classList.toggle('off', r.stopping || !r.t0);
  dictEl.querySelector('.dc-mic').innerHTML = icon('mic') + `<span>${esc(trackLabel(r.stream) || micName(prefs.mic))}</span>`;
  renderRecordTime(r);
}
export function renderRecordTime(r) {
  if (recState !== r) return;
  if (r.quick) { renderHud(); return; }
  dictEl.querySelector('.rc-time').textContent = fmtDur(r.stopping ? r.dur : r.t0 ? (performance.now() - r.t0) / 1000 : 0);
}
export function renderRecordMeter(r) {
  if (recState === r && !r.stopping) drawMeter(r.levels);
}

/* ---- reproducción ---- */
export let player = null; // { t, audio, url, raf }
export async function toggleAudio(t) {
  if (player && player.t === t) {
    if (player.audio.paused) player.audio.play().catch(() => {}); else player.audio.pause();
    return;
  }
  stopAudio();
  let rec = null;
  try { rec = await Store.getAudio(t.id); } catch { /* sin audio */ }
  if (!rec || !rec.blob) { toast('No se encontró el audio de esta nota'); return; }
  const url = URL.createObjectURL(rec.blob);
  const audio = new Audio(url);
  const p = player = { t, audio, url, raf: 0 };
  const tick = () => { if (player !== p) return; renderPlayer(); p.raf = requestAnimationFrame(tick); };
  audio.addEventListener('play', () => { cancelAnimationFrame(p.raf); tick(); });
  audio.addEventListener('pause', () => { cancelAnimationFrame(p.raf); renderPlayer(); });
  audio.addEventListener('ended', () => { if (player === p) stopAudio(); });
  audio.play().catch((e) => { console.error(e); toast('No se pudo reproducir el audio'); stopAudio(); });
}
export function stopAudio() {
  const p = player;
  if (!p) return;
  player = null;
  cancelAnimationFrame(p.raf);
  p.audio.pause();
  URL.revokeObjectURL(p.url);
  renderPlayer(p.t);
}
/** Pinta el estado de reproducción (botón, barras recorridas y tiempo) de una nota de voz. */
export function renderPlayer(t = player && player.t) {
  const el = t && textEls.get(t.id);
  if (!el) return;
  const active = player && player.t === t;
  const playing = active && !player.audio.paused;
  const cur = active ? player.audio.currentTime : 0;
  const prog = active && t.dur ? clamp(cur / t.dur, 0, 1) : 0;
  const btn = el.querySelector('.an-play');
  if (btn.dataset.state !== String(playing)) {
    btn.dataset.state = String(playing);
    btn.innerHTML = icon(playing ? 'pause' : 'play');
    btn.title = playing ? 'Pausar' : 'Reproducir';
  }
  const bars = el.querySelectorAll('.an-wave i');
  bars.forEach((b, i) => b.classList.toggle('on', active && (i + 0.5) / bars.length <= prog));
  el.querySelector('.an-time').textContent = active ? fmtDur(cur) + ' / ' + fmtDur(t.dur) : fmtDur(t.dur);
}
