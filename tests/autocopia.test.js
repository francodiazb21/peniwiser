// Copia automática en el disco (serve.js + js/autocopia.js): el navegador puede borrar IndexedDB
// sin avisar; las notas tienen que volver solas al abrir Peniwiser.
const fs = require('fs');
const path = require('path');

const HELPERS = `
  window.H = {
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    names: async () => (await T.Store.allMeta()).map((m) => m.name).sort(),
    // lo que hace el navegador al «borrar datos de navegación»
    async wipe() {
      T.Store.db.close();
      await new Promise((r) => { const q = indexedDB.deleteDatabase('peniwiser'); q.onsuccess = q.onerror = q.onblocked = r; });
    },
    lastToast: () => [...document.querySelectorAll('.toast, #toast')].map((e) => e.innerText).join(' | '),
  };`;
const DATA = (id) => `{ id: '${id}', layers: [{ id: 'L', name: 'Capa 1', visible: true, opacity: 1, strokes: [] }], texts: [{ id: 't-${id}', text: 'hola', x: 0, y: 0, fs: 16 }], images: [{ id: 'img-${id}', name: 'img', x: 0, y: 0, w: 10, h: 10 }], view: { x: 0, y: 0, scale: 1 } }`;

module.exports = {
  title: 'copia automática en el disco: recuperar lo que el navegador pierde',
  async run(t) {
    const disk = (...p) => path.join(t.DATOS, ...p);
    await t.open(HELPERS);

    // 1. una nota con texto e imagen llega al disco
    const A = await t.ev(`
      await T.Store.put({ id: 'nota0001', name: 'Uno', created: 1, updated: 1000 }, ${DATA('nota0001')});
      await T.Store.putAudio({ id: 'img-nota0001', noteId: 'nota0001', blob: new Blob([new Uint8Array(3000).fill(9)], { type: 'image/png' }) });
      await T.Store.put({ id: 'nota0002', name: 'Dos', created: 1, updated: 2000 }, ${DATA('nota0002')});
      await T.Store.putAudio({ id: 'img-nota0002', noteId: 'nota0002', blob: new Blob([new Uint8Array(500).fill(1)], { type: 'image/png' }) });
      await H.sleep(2500);
      return true;`);
    const doc1 = fs.existsSync(disk('nota0001', 'nota.json')) && JSON.parse(fs.readFileSync(disk('nota0001', 'nota.json'), 'utf8'));
    t.check('la nota se escribe en el disco con su imagen', A && doc1 && doc1.meta.name === 'Uno' && doc1.data.texts.length === 1 && fs.existsSync(disk('nota0001', 'media', 'img-nota0001.png')), doc1 && doc1.meta);

    // 2. borrar una nota → a la papelera del disco, no desaparece
    await t.ev(`await T.Store.del('nota0002'); await H.sleep(800); return true;`);
    t.check('borrar la manda a la papelera', !fs.existsSync(disk('nota0002')) && fs.existsSync(disk('_papelera', 'nota0002', 'nota.json')));

    // 3. el navegador pierde todo → al abrir vuelven las notas (y no la borrada), con su imagen
    await t.ev(`await H.wipe(); return true;`);
    await t.reload();
    const B = await t.ev(`
      await H.sleep(300);
      const img = await T.Store.getAudio('img-nota0001'), d = await T.Store.getData('nota0001');
      return { names: await H.names(), img: img && img.blob.size, type: img && img.blob.type, texts: d && d.texts.length, toast: H.lastToast() };`);
    t.check('tras borrar los datos del navegador, las notas vuelven solas', B.names.includes('Uno') && !B.names.includes('Dos') && B.img === 3000 && B.type === 'image/png' && B.texts === 1, B);
    t.check('avisa de que las recuperó', /recuper/i.test(B.toast), B.toast);

    // 4. navegador vacío + enlace de Cerebro a esa nota: se abre la del disco, no una vacía
    await t.ev(`await H.wipe(); return true;`);
    await t.send('Page.navigate', { url: `http://127.0.0.1:${t.PORT}/?r=1#abrir?nota=nota0001&titulo=Uno&de=cerebro&ref=abc123` });
    await t.wait(300);
    await t.until('window.T && T.note && T.note.id === "nota0001"');
    const C = await t.ev(`await H.sleep(2500); const d = await T.Store.getData('nota0001'); return { open: T.note.texts.length, stored: d.texts.length };`);
    const doc1b = JSON.parse(fs.readFileSync(disk('nota0001', 'nota.json'), 'utf8'));
    t.check('enlace de Cerebro con el navegador vacío: abre la nota del disco', C.open === 1 && C.stored === 1 && doc1b.data.texts.length === 1, { C, disco: doc1b.data.texts.length });

    // 5. vaciar una nota con contenido: el disco guarda antes la versión llena
    await t.ev(`
      const d = await T.Store.getData('nota0001'), m = await T.Store.getMeta('nota0001');
      await T.Store.put({ ...m, updated: Date.now() }, { ...d, texts: [], images: [] });
      await H.sleep(9500);
      return true;`);
    const hist = fs.existsSync(disk('_historial', 'nota0001')) ? fs.readdirSync(disk('_historial', 'nota0001')) : [];
    const before = hist.find((h) => h.endsWith('-antes-de-vaciar'));
    const saved = before && JSON.parse(fs.readFileSync(disk('_historial', 'nota0001', before, 'nota.json'), 'utf8'));
    t.check('vaciar una nota guarda antes la versión con contenido', saved && saved.data.texts.length === 1 && fs.existsSync(disk('_historial', 'nota0001', before, 'media', 'img-nota0001.png')), hist);

    // 6. sin la cabecera propia (otra web), el servidor no da ni acepta nada
    const deny = await fetch(`http://127.0.0.1:${t.PORT}/__peniwiser/respaldo`);
    const deny2 = await fetch(`http://127.0.0.1:${t.PORT}/__peniwiser/respaldo/nota0001`, { method: 'PUT', body: '{}' });
    t.check('sin la cabecera propia, rechaza', deny.status === 403 && deny2.status === 403);

    // 7. Configuración muestra la copia automática
    const D = await t.ev(`T.openSettings('data'); await H.sleep(300); return document.querySelector('[data-f="autocopia"]')?.innerText || '';`);
    t.check('Configuración → Datos muestra la copia automática', D.includes(t.DATOS), D);

    // 8. el navegador olvida la carpeta sincronizada: el disco la recuerda y se pide otra vez
    await fetch(`http://127.0.0.1:${t.PORT}/__peniwiser/respaldo/_ajustes`, { method: 'PUT', headers: { 'X-Peniwiser': '1' }, body: JSON.stringify({ carpeta: 'MisNotas' }) });
    await t.ev(`await H.wipe(); return true;`);
    await t.reload();
    const E = await t.ev(`await H.sleep(500); const b = document.querySelector('#folderBanner'); return { hidden: b.hidden, txt: b.innerText };`);
    t.check('pide otra vez la carpeta que el navegador olvidó', !E.hidden && E.txt.includes('MisNotas'), E);
  },
};
