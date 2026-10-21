// Recorrido por casi toda la interfaz para que salga cualquier error de la página (falta un import,
// algo usado antes de inicializarse…). Las funciones se llaman importando los módulos desde la página:
// son las mismas instancias que usa la aplicación.
const fs = require('fs');
const path = require('path');
module.exports = {
  title: 'recorrido por la interfaz sin errores',
  edgeArgs: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  async run(t) {
    await t.open();
    const step = async (label, code) => {
      try { const r = await t.ev(`const m = async (x) => import('/js/' + x + '.js'); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));\n${code}`); t.check(label, r !== false, r); }
      catch (e) { t.check(label, false, String(e.message || e).split('\n')[0]); }
    };
    const esc = `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(150);`;

    await t.pen(t.line(300, 200, 600, 260));
    await step('opciones del lápiz: color, tamaño y opacidad', `
      const tb = await m('toolbar'); tb.openFlyout('pen'); await sleep(150);
      const sw = document.querySelector('#flyout .sw:nth-child(4)') || document.querySelector('#flyout [data-c]'); if (sw) sw.click();
      for (const r of document.querySelectorAll('#flyout input[type=range]')) { r.value = Number(r.max) * 0.6; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); }
      tb.closeFlyout(); (await m('keys')).changeSize(1); (await m('keys')).pickTool('brush'); (await m('keys')).pickTool('pen'); return true;`);
    await step('nota de voz con el micrófono simulado', `
      const v = await m('voice'); await v.toggleRecording(); await sleep(1500); v.stopRecording(false); await sleep(800);
      const tx = await m('texts'); tx.placeAt(500, 450); tx.dropPlacing(); await sleep(300);
      const a = T.note.texts.find((x) => x.kind === 'audio'); if (!a) return 'sin nota de voz';
      await T.toggleAudio(a); await sleep(400); await T.toggleAudio(a); return true;`);
    await step('nota de texto: escribir, letra, flecha, borrar y deshacer', `
      const tx = await m('texts'); const n = T.createTextNote('Revisar medidas'); tx.placeAt(800, 300); T.dropPlacing(); await sleep(200);
      const t = T.note.texts.at(-1); tx.setTextContent(t, 'Revisar medidas del puente'); tx.scaleText(t, 1.2);
      tx.togglePointer(t, 'l'); await sleep(100); tx.aimAt(400, 260); tx.finishAim(false);
      tx.goToText(t); await sleep(200); tx.deleteText(t); T.undo(); await sleep(100); return T.note.texts.includes(t);`);
    await step('imagen: insertar, seleccionar, opacidad, ir y borrar', `
      const c = new OffscreenCanvas(300, 200); const g = c.getContext('2d'); g.fillStyle = '#2f9e44'; g.fillRect(0, 0, 300, 200);
      const f = new File([await c.convertToBlob({ type: 'image/png' })], 'foto.png', { type: 'image/png' });
      await T.insertImageFile(f, 640, 400); await sleep(200);
      const op = document.querySelector('#imgSel .range'); op.value = 50; op.dispatchEvent(new Event('input')); op.dispatchEvent(new Event('change'));
      document.querySelector('#imgSel [data-a="done"]').click();
      const im = await m('images'); im.goToImage(T.note.images[0]); await sleep(100); im.deleteImage(T.note.images[0]); T.undo(); return T.note.images.length === 1;`);
    await step('capas: nueva, subir, bajar, ocultar, vaciar, borrar', `
      const L = await m('layers'); L.setLayersOpen(true); await sleep(200); T.addLayer(); L.moveLayer(1); L.moveLayer(-1);
      const eye = document.querySelector('#layers .leye, #layers [data-a="eye"]'); if (eye) eye.click();
      L.clearLayer(); L.deleteLayer(T.note.layers.at(-1)); T.undo(); L.setLayersOpen(false); return T.note.layers.length >= 2;`);
    await step('vista: zoom, ajustar, 100 % y rueda de zoom', `
      const r = await m('render'); T.zoomAt(640, 400, 2); r.fitContent(); r.resetZoom();
      r.wheelDown(640, 400); await sleep(100); r.wheelUp(); return true;`);
    await step('menú: nueva nota, renombrar, abrir y borrar', `
      const N = await m('notes'); await T.toggleMenu(true); await sleep(200); const first = T.note.id;
      await N.newNote(); await t_draw(); await T.saveNow(); const second = T.note.id;
      await N.renameNote(second, 'Segunda'); await N.openNote(first); await sleep(200);
      window.confirm = () => true; await N.removeNote(second); await T.toggleMenu(false);
      return T.note.id === first;
      async function t_draw() { const st = { id: 'q1', tool: 'pen', color: '#000', opacity: 1, size: 3, pts: [0, 0, 1, 30, 30, 1, 60, 0, 1] }; T.buildStroke(st, true); T.note.layers[0].strokes.push(st); T.note.dirty = true; T.note.updated = Date.now(); }`);
    await step('tema oscuro y claro, fondo', `
      const k = await m('keys'); k.setTheme('dark'); await sleep(100); k.setTheme('light');
      for (const b of document.querySelectorAll('#menu .seg[data-pref="bg"] button')) b.click(); return true;`);
    await step('atajos: capturar una tecla y restablecer', `
      T.openSettings('keys'); await sleep(200); const s = await m('settings'); s.startCapture('tool.pen');
      document.dispatchEvent(new KeyboardEvent('keydown', { code: 'F7', key: 'F7', bubbles: true })); await sleep(100);
      const ok = T.prefs.keys['tool.pen'].includes('F7'); window.confirm = () => true;
      const reset = [...document.querySelectorAll('#settings button')].find((b) => /Restablecer/.test(b.textContent)); if (reset) reset.click();
      return ok;`);
    await step('configuración: probar el micrófono y cada pestaña', `
      T.openSettings('mic'); await sleep(200); document.querySelector('#settings [data-a="test"]').click(); await sleep(800);
      const lv = document.querySelector('#settings .st-meter i').style.width; document.querySelector('#settings [data-a="test"]').click();
      for (const tab of ['keys', 'pen', 'data']) { T.openSettings(tab); await sleep(200); } ${esc}
      return true;`);
    await step('dictado con el servicio de Edge (simulado)', `
      class Fake { constructor() { this.lang = ''; } start() { setTimeout(() => { this.onresult && this.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'hola mundo' }], { isFinal: true })] }); }, 200); } stop() { setTimeout(() => this.onend && this.onend(), 50); } abort() { this.stop(); } }
      window.SpeechRecognition = window.webkitSpeechRecognition = Fake;
      T.prefs.sttEngine = 'edge'; T.startDictation(null); await sleep(700); ${esc} T.prefs.sttEngine = 'local'; return true;`);
    await step('lazo y exportar', `
      T.setLasso(true); T.setLasso(false); window.__blobs = []; await T.exportPNG(); await T.exportSVG(); await T.exportPDF(); await sleep(300);
      return window.__blobs.length >= 3;`);
    await step('guardar y recargar sin perder nada', `await T.saveNow(); return true;`);
    await t.reload();
    await step('tras recargar sigue todo', `return T.note.layers.length >= 2 && T.note.texts.length >= 2 && T.note.images.length === 1;`);
    await t.shot('recorrido.png');
  },
};
