// Dibujar con presión, deshacer/rehacer, borrador, capas, guardar y recargar.
module.exports = {
  title: 'dibujar, deshacer, capas, guardar y recargar',
  async run(t) {
    await t.open();
    await t.pen(t.line(200, 200, 500, 260), { force: 0.3 });
    await t.pen(t.line(200, 300, 500, 360), { force: 0.9 });
    const a = await t.ev(`const s = T.note.layers[0].strokes; return { n: s.length, p0: s[0].pts[2], p1: s[1].pts[2] };`);
    t.check('dos trazos con presión distinta', a.n === 2 && a.p1 > a.p0, a);

    const u = await t.ev(`T.undo(); const n1 = T.note.layers[0].strokes.length; T.redo(); return [n1, T.note.layers[0].strokes.length];`);
    t.check('deshacer y rehacer', u[0] === 1 && u[1] === 2, u);

    // borrador de trazos: pasar por encima del primero
    await t.ev(`T.prefs.tools.eraser.mode = 'stroke';`);
    await t.ev(`document.querySelector('[data-tool="eraser"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); document.querySelector('[data-tool="eraser"]').dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));`);
    await t.pen(t.line(350, 150, 350, 250));
    const e = await t.ev(`return T.note.layers[0].strokes.length;`);
    t.check('el borrador quita el trazo tocado', e === 1, e);
    await t.ev(`T.undo();`);

    // capa nueva con un trazo
    await t.ev(`T.addLayer();`);
    await t.ev(`document.querySelector('[data-tool="pen"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); document.querySelector('[data-tool="pen"]').dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));`);
    await t.pen(t.circle(700, 400, 60));
    const l = await t.ev(`return T.note.layers.map((l) => l.strokes.length);`);
    t.check('capa nueva con su trazo', l.length === 2 && l[0] === 2 && l[1] === 1, l);

    const fp = `T.note.layers.map((l) => l.name + ':' + l.strokes.map((s) => s.id + '/' + s.pts.length).join(',')).join('|')`;
    const before = await t.ev(`await T.saveNow(); return ${fp};`);
    await t.reload();
    const after = await t.ev(`return ${fp};`);
    t.check('se recupera igual al recargar', before === after, { before, after });
    await t.shot('dibujo.png');
  },
};
