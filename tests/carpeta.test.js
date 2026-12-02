// Carpeta sincronizada (OneDrive, Drive, Dropbox) simulada con OPFS, que tiene la misma API que una carpeta real.
// "El otro equipo" se simula escribiendo directamente en la carpeta.
const HELPERS = `
  window.H = {
    root: async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Peniwiser', { create: true }),
    async ls(dir, pre = '') { const out = []; for await (const [n, h] of dir.entries()) { if (h.kind === 'directory') out.push(...await H.ls(h, pre + n + '/')); else out.push(pre + n); } return out.sort(); },
    async read(p) { let d = await H.root(); const parts = p.split('/'); for (const x of parts.slice(0, -1)) d = await d.getDirectoryHandle(x); return (await (await d.getFileHandle(parts.at(-1))).getFile()).text(); },
    async write(p, content) { let d = await H.root(); const parts = p.split('/'); for (const x of parts.slice(0, -1)) d = await d.getDirectoryHandle(x, { create: true }); const w = await (await d.getFileHandle(parts.at(-1), { create: true })).createWritable(); await w.write(content); await w.close(); },
    async rm(p) { let d = await H.root(); const parts = p.split('/'); for (const x of parts.slice(0, -1)) d = await d.getDirectoryHandle(x); await d.removeEntry(parts.at(-1), { recursive: true }); },
    doc: (id, name, updated, extra = {}) => JSON.stringify({ app: 'peniwiser', version: 1, meta: { id, name, created: 1, updated, thumb: null }, data: { id, layers: [{ id: 'L', name: 'Capa 1', visible: true, opacity: 1, strokes: [] }], texts: [], images: [], view: { x: 0, y: 0, scale: 1 }, ...extra } }),
    names: async () => (await T.Store.allMeta()).map((m) => m.name).sort(),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    async edit(name) { T.note.name = name; T.note.dirty = true; T.note.updated = Date.now(); await T.saveNow(); },
  };`;
module.exports = {
  title: 'carpeta sincronizada: subir, bajar, conflictos y borrados',
  async run(t) {
    await t.open(HELPERS);
    // 1. nota local con audio e imagen → conectar carpeta → se sube todo
    const A = await t.ev(`
      const S = T.Store;
      const aud = new Blob([new Uint8Array(20000).fill(7)], { type: 'audio/webm;codecs=opus' });
      const img = new Blob([new Uint8Array(3000).fill(9)], { type: 'image/png' });
      const data = { id: 'nA', layers: [{ id: 'L', name: 'Capa 1', visible: true, opacity: 1, strokes: [] }], texts: [{ id: 'a1', kind: 'audio', x: 0, y: 0, fs: 1, dur: 1, peaks: [] }], images: [{ id: 'i1', name: 'img', x: 0, y: 0, w: 10, h: 10 }], view: { x: 0, y: 0, scale: 1 } };
      await S.put({ id: 'nA', name: 'A', created: 1, updated: 1000 }, data, true);
      await S.putAudio({ id: 'a1', noteId: 'nA', blob: aud });
      await S.putAudio({ id: 'i1', noteId: 'nA', blob: img });
      await T.openNote('nA');
      await T.useFolder(await H.root());
      await H.sleep(5600);
      return { files: await H.ls(await H.root()), status: T.folderStatus };`);
    t.check('subida inicial', A.files.includes('nA/nota.json') && A.files.includes('nA/media/a1.webm') && A.files.includes('nA/media/i1.png') && A.files.includes('index.json'), A);

    // 2. editar en local → se escribe en la carpeta (con espera)
    const B = await t.ev(`
      await H.edit('A editada');
      const before = JSON.parse(await H.read('nA/nota.json')).meta.name;
      await H.sleep(1500);
      const after = JSON.parse(await H.read('nA/nota.json')).meta.name;
      return { before, after, status: T.folderStatus };`);
    t.check('edición local llega a la carpeta', B.before === 'A' && B.after === 'A editada', B);

    // 3. otro equipo crea una nota con audio → se importa
    const C = await t.ev(`
      await H.write('nB/media/b1.webm', new Blob([new Uint8Array(500).fill(3)]));
      await H.write('nB/nota.json', H.doc('nB', 'B remota', 5000, { texts: [{ id: 'b1', kind: 'audio', x: 0, y: 0, fs: 1, dur: 1, peaks: [] }] }));
      await T.folderScan();
      const a = await T.Store.getAudio('b1');
      return { names: await H.names(), audio: a && a.blob.size, type: a && a.blob.type };`);
    t.check('nota nueva de otro equipo', C.names.includes('B remota') && C.audio === 500 && C.type === 'audio/webm', C);

    // 4. otro equipo edita la nota abierta (sin cambios aquí) → se recarga
    const D = await t.ev(`
      const cur = JSON.parse(await H.read('nA/nota.json'));
      cur.meta.name = 'A desde el portátil'; cur.meta.updated = Date.now() + 1000;
      await H.sleep(20); await H.write('nA/nota.json', JSON.stringify(cur));
      await T.folderScan();
      return { open: T.note.name, names: await H.names() };`);
    t.check('cambio remoto recarga la nota abierta', D.open === 'A desde el portátil', D);

    // 5. conflicto: las dos versiones cambian
    const E = await t.ev(`
      await H.edit('A local');
      await T.folderFlush();
      const cur = JSON.parse(await H.read('nA/nota.json'));
      cur.meta.name = 'A remota'; cur.meta.updated = Date.now() + 5000;
      // otro equipo escribe a la vez (antes de que este lea)
      T.folderState.nA.updated = 1; // simula que aquí también se editó después
      await H.sleep(20); await H.write('nA/nota.json', JSON.stringify(cur));
      await T.folderScan();
      return { open: T.note.name, names: await H.names() };`);
    t.check('conflicto: se guardan las dos versiones', E.names.includes('A remota') && E.names.some((n) => n.endsWith('(conflicto)')), E);

    // 6. copia en conflicto de OneDrive dentro de la carpeta de la nota
    const F = await t.ev(`
      await H.write('nB/nota-PORTATIL.json', H.doc('nB', 'B del portátil', 6000));
      await T.folderScan();
      return { names: await H.names(), files: (await H.ls(await H.root())).filter((f) => f.startsWith('nB/')) };`);
    t.check('copia de OneDrive "nota-PC.json"', F.names.includes('B del portátil (conflicto)') && !F.files.includes('nB/nota-PORTATIL.json'), F);

    // 7. otro equipo borra nB → aquí también
    const G = await t.ev(`
      await H.rm('nB'); await H.write('_borradas/nB', '');
      await T.folderScan();
      return { names: await H.names(), b: !!(await T.Store.getMeta('nB')) };`);
    t.check('borrada en otro equipo', !G.b, G);

    // 8. carpeta en la nube sin conexión: una nota ilegible no rompe el resto
    const I = await t.ev(`
      await H.write('nC/nota.json', '{roto');
      await T.folderScan();
      const st = T.folderStatus, txt = document.querySelector('#folderBanner').innerText;
      await H.rm('nC');
      await T.folderScan();
      return { st, txt, after: T.folderStatus };`);
    t.check('nota ilegible → aviso, y se recupera', I.st === 'error' && I.after === 'ok', I);

    // 8b. navegador con los datos borrados: un enlace de Cerebro creó la nota vacía con el mismo id
    //     → al leer la carpeta manda la de la carpeta, sin "(conflicto)" y sin pisar el archivo
    const Lb = await t.ev(`
      await T.Store.put({ id: 'nD', name: 'D', created: 1, updated: Date.now() }, { id: 'nD', layers: [{ id: 'L', name: 'Capa 1', visible: true, opacity: 1, strokes: [] }], texts: [], images: [], view: { x: 0, y: 0, scale: 1 } }, true);
      delete T.folderState.nD;
      await H.write('nD/nota.json', H.doc('nD', 'D con contenido', 3000, { texts: [{ id: 't1', text: 'hola', x: 0, y: 0, fs: 16 }] }));
      await T.folderScan();
      const d = await T.Store.getData('nD'), f = JSON.parse(await H.read('nD/nota.json'));
      return { names: await H.names(), texts: d.texts.length, file: f.data.texts.length };`);
    t.check('nota local vacía no gana a la de la carpeta', Lb.texts === 1 && Lb.file === 1 && !Lb.names.some((n) => n.startsWith('D con contenido (')), Lb);

    // 8c. "Importar copia" con una nota.json suelta de la carpeta, y con su index.json (aviso)
    const Lc = await t.ev(`
      const inp = document.querySelector('#importInput');
      const give = async (name, text) => { const dt = new DataTransfer(); dt.items.add(new File([text], name, { type: 'application/json' })); inp.files = dt.files; await T.importBackup({ target: inp }); };
      await give('nota.json', H.doc('nE', 'E suelta', 4000));
      await give('index.json', JSON.stringify({ app: 'peniwiser', version: 1, updated: 1, notes: [{ id: 'x', name: 'x', created: 1, updated: 1 }] }));
      await H.sleep(100);
      return { names: await H.names(), toast: document.querySelector('.toast:last-of-type, #toast')?.innerText || '' };`);
    t.check('importar nota.json suelta', Lc.names.includes('E suelta'), Lc);

    // 9. tras recargar, la carpeta se recuerda
    await t.reload();
    const J = await t.ev(`await H.sleep(500); return { status: T.folderStatus, names: await H.names() };`);
    t.check('carpeta recordada al recargar', J.status === 'ok', J);

    // 10. borrar aquí → marca en _borradas
    const K = await t.ev(`
      const id = (await T.Store.allMeta()).find((m) => m.name.endsWith('(conflicto)')).id;
      await T.Store.del(id);
      await T.folderFlush();
      const files = await H.ls(await H.root());
      return { gone: !files.some((f) => f.startsWith(id + '/')), tomb: files.includes('_borradas/' + id) };`);
    t.check('borrado local deja marca', K.gone && K.tomb, K);
    await t.ev(`T.openSettings('data'); await H.sleep(400);`);
    await t.shot('carpeta.png');
  },
};
