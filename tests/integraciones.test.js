// Integraciones: una petición de otra app (Cerebro) abre o crea la nota, guarda el vínculo y llega también por el servidor.
module.exports = {
  title: 'integraciones: abrir o crear una nota desde otra app',
  async run(t) {
    await t.open();
    const q = 'nota=abc123xyz&titulo=Inventario%20del%20juego&de=cerebro&ref=nk3x9a&reft=Inventario&ruta=C%3A%5CProy%5CDiseno%5Cplanificador.html&proy=GB';
    const r1 = await t.ev(`await T.handleRequest(${JSON.stringify(q)}); await T.saveNow();
      const m = await T.Store.getMeta('abc123xyz');
      return { id: T.note.id, name: T.note.name, links: T.note.links, saved: !!m, metaLinks: m && m.links, chip: document.querySelector('#linkChips .link-chip')?.textContent };`);
    t.check('crea la nota con el id y el título pedidos', r1.id === 'abc123xyz' && r1.name === 'Inventario del juego', r1);
    t.check('guarda el vínculo con la tarjeta (aunque la nota esté vacía)', r1.saved && r1.metaLinks && r1.metaLinks[0].ref === 'nk3x9a' && r1.metaLinks[0].path === 'C:\\Proy\\Diseno\\planificador.html', r1);
    t.check('muestra el vínculo junto al título', r1.chip && r1.chip.includes('Inventario'), r1.chip);
    // otra nota y vuelta: la segunda petición abre la existente sin duplicar el vínculo
    const r2 = await t.ev(`T.note.name; await T.handleRequest('nota=otra0001&titulo=Otra'); const a = T.note.id;
      await T.handleRequest(${JSON.stringify(q)});
      return { a, b: T.note.id, n: T.note.links.length, chips: document.querySelectorAll('#linkChips .link-chip').length };`);
    t.check('sin «de», abre o crea sin vínculo', r2.a === 'otra0001', r2);
    t.check('vuelve a la nota existente sin duplicar el vínculo', r2.b === 'abc123xyz' && r2.n === 1 && r2.chips === 1, r2);
    const bad = await t.ev(`const before = T.note.id; await T.handleRequest('nota=../x&de=cerebro'); return T.note.id === before;`);
    t.check('rechaza ids no válidos', bad);
    // por el servidor (lo que hace el manejador del enlace peniwiser:)
    await t.until('true');
    await t.wait(800); // EventSource conectado
    const res = await fetch(`http://127.0.0.1:${t.PORT}/__peniwiser/abrir`, { method: 'POST', headers: { 'X-Peniwiser': '1' }, body: 'abrir?nota=srv00001&titulo=Desde%20el%20servidor&de=cerebro&ref=nzz111' });
    const n = Number(await res.text());
    t.check('el servidor entrega la petición a la ventana abierta', n >= 1, n);
    await t.until(`T.note.id === 'srv00001'`, 5000).catch(() => {});
    const r3 = await t.ev(`return { id: T.note.id, name: T.note.name };`);
    t.check('la ventana abre la nota pedida', r3.id === 'srv00001' && r3.name === 'Desde el servidor', r3);
    const deny = await fetch(`http://127.0.0.1:${t.PORT}/__peniwiser/abrir`, { method: 'POST', body: 'abrir?nota=x' });
    t.check('sin la cabecera propia el servidor no la acepta', deny.status !== 200 || (await deny.text()) === 'No encontrado', deny.status);
    // pestaña de Configuración
    const tab = await t.ev(`T.openSettings('integ'); await new Promise((r) => setTimeout(r, 200));
      const b = document.querySelector('.st-body'); return { rows: b.querySelectorAll('.st-row').length, open: !!b.querySelector('[data-open]'), sw: !!b.querySelector('[data-app="cerebro"]') };`);
    t.check('Configuración → Integraciones lista el vínculo y la app', tab.open && tab.sw, tab);
    await t.shot('integraciones.png');
  },
};
