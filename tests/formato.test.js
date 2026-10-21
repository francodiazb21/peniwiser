// Versión del formato de los datos: notas antiguas se migran; las de una versión más nueva no se sobrescriben.
module.exports = {
  title: 'versión del formato y migraciones',
  async run(t) {
    await t.open();
    const r = await t.ev(`
      const S = T.Store, layer = [{ id: 'L', name: 'Capa 1', visible: true, opacity: 1, strokes: [{ id: 's1', tool: 'pen', color: '#000', opacity: 1, size: 3, pts: [0, 0, 1, 40, 20, 1, 80, 0, 1] }] }];
      await S.put({ id: 'old', name: 'Sin versión', created: 1, updated: 1 }, { id: 'old', layers: layer, texts: [], images: [], view: { x: 0, y: 0, scale: 1 } }, true);
      await S.put({ id: 'new', name: 'Del futuro', created: 1, updated: 1 }, { id: 'new', v: 99, layers: layer, texts: [], images: [], view: { x: 0, y: 0, scale: 1 }, algoNuevo: [1, 2, 3] }, true);
      const out = {};
      await T.openNote('old');
      T.note.dirty = true; T.note.updated = Date.now(); await T.saveNow();
      out.oldV = (await S.getData('old')).v;
      await T.openNote('new');
      out.toast = document.querySelector('#toast').textContent;
      out.newer = T.note.newer;
      T.note.name = 'cambiada'; T.note.dirty = true; T.note.updated = Date.now(); await T.saveNow();
      const d = await S.getData('new'), m = await S.getMeta('new');
      out.kept = d.v === 99 && Array.isArray(d.algoNuevo) && m.name === 'Del futuro';
      return out;`);
    t.check('una nota sin versión se guarda con la actual', r.oldV === 1, r);
    t.check('una nota de una versión más nueva avisa', r.newer && /versión más nueva/.test(r.toast), r);
    t.check('y no se sobrescribe', r.kept, r);
  },
};
