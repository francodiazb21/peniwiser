// Sin conexión: el service worker guarda la app y esta abre (con sus notas) sin red.
const fs = require('fs');
const path = require('path');
module.exports = {
  title: 'abrir sin conexión (service worker)',
  async run(t) {
    // la lista de sw.js debe incluir todos los módulos de js/
    const sw = fs.readFileSync(path.join(t.ROOT, 'sw.js'), 'utf8');
    const missing = fs.readdirSync(path.join(t.ROOT, 'js')).filter((f) => f.endsWith('.js') && !sw.includes(`'js/${f}'`));
    t.check('sw.js guarda todos los módulos', missing.length === 0, missing);
    await t.open();
    await t.pen(t.line(300, 300, 600, 360));
    await t.ev(`await T.saveNow(); await navigator.serviceWorker.ready; await new Promise((r) => setTimeout(r, 500));`);
    t.check('el service worker controla la página tras recargar', await (async () => { await t.reload(); return t.ev('return !!navigator.serviceWorker.controller;'); })());
    await t.send('Network.enable');
    await t.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await t.reload();
    const r = await t.ev(`return { strokes: T.note.layers[0].strokes.length, online: navigator.onLine };`);
    t.check('sin red, la app abre con la nota', r.strokes === 1, r);
    await t.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  },
};
