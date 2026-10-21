// Buscar en las notas (nombre y texto, sin tildes) y saltar al resultado.
module.exports = {
  title: 'buscar en las notas',
  async run(t) {
    await t.open();
    const r = await t.ev(`
      const S = T.Store, lay = [{ id: 'L', name: 'Capa 1', visible: true, opacity: 1, strokes: [] }];
      const tx = (id, text, x, y) => ({ id, text, x, y, fs: 16, mw: 256, w: 200, h: 40, visible: true });
      await S.put({ id: 'p1', name: 'Puentes', created: 1, updated: 10 }, { id: 'p1', layers: lay, texts: [tx('t1', 'Revisar las medidas del puente colgante', 5000, 3000), tx('t2', 'Llamar a Ana', 0, 0)], images: [], view: { x: 0, y: 0, scale: 1 } }, true);
      await S.put({ id: 'p2', name: 'Ideas', created: 1, updated: 20 }, { id: 'p2', layers: lay, texts: [tx('t3', 'Mañana: probar el pincel nuevo', 0, 0)], images: [], view: { x: 0, y: 0, scale: 1 } }, true);
      const input = document.querySelector('.np-search input');
      const search = async (q) => { input.value = q; input.dispatchEvent(new Event('input')); await new Promise((r) => setTimeout(r, 300)); return [...document.querySelectorAll('.np-list .note-item .name')].map((e) => e.textContent).concat([...document.querySelectorAll('.np-hit')].map((e) => e.innerHTML)); };
      await T.toggleMenu(true);
      const a = await search('puente'), b = await search('manana'), c = await search('ideas'), d = await search('nada de esto');
      await search('colgante');
      document.querySelector('.np-hit').click();
      await new Promise((r) => setTimeout(r, 600));
      const el = [...document.querySelectorAll('#texts > *')].find((e) => e.textContent.includes('colgante'));
      const rc = el && el.getBoundingClientRect();
      return { a, b, c, d, open: T.note.name, center: rc && [rc.x + rc.width / 2, rc.y + rc.height / 2], menu: document.querySelector('#menu').classList.contains('open') };`);
    t.check('busca dentro de las notas', r.a.includes('Puentes') && r.a.some((h) => h.includes('<mark>puente</mark>')), r.a);
    t.check('sin tildes ni mayúsculas', r.b.includes('Ideas') && r.b.some((h) => h.includes('<mark>Mañana</mark>')), r.b);
    t.check('por nombre', r.c.length === 1 && r.c[0] === 'Ideas', r.c);
    t.check('sin resultados', r.d.length === 0, r.d);
    t.check('salta al resultado', r.open === 'Puentes' && !r.menu && r.center && Math.abs(r.center[0] - 640) < 120 && Math.abs(r.center[1] - 400) < 80, r);
  },
};
