// Herramienta Mano: arrastrar trazos y formas, mover la pizarra fuera de ellos, deshacer y guardar.
module.exports = {
  title: 'herramienta Mano',
  async run(t) {
    await t.open();
    const strokes = `T.note.layers[0].strokes`;
    await t.ev(`T.prefs.tool = 'shape'; T.prefs.tools.shape.kind = 'rect';`);
    await t.pen(t.line(300, 300, 500, 420, 6));
    await t.ev(`T.prefs.tool = 'pen';`);
    await t.pen(t.line(700, 300, 900, 300));
    await t.ev(`document.querySelector('[data-act="hand"]').click();`);
    const on = await t.ev(`return document.querySelector('[data-act="hand"]').classList.contains('active') && !document.querySelector('[data-tool="pen"]').classList.contains('active');`);
    t.check('el botón activa la mano', on);

    const b0 = await t.ev(`return ${strokes}.map((s) => s.bbox.slice());`);
    // tocar dentro del rectángulo y arrastrar
    await t.pen(t.line(400, 360, 500, 460, 10));
    const r1 = await t.ev(`const s = ${strokes}; return { n: s.length, dx: s[0].bbox[0] - ${b0[0][0]}, dy: s[0].bbox[1] - ${b0[0][1]}, otra: s[1].bbox[0] - ${b0[1][0]}, tool: s[0].tool };`);
    t.check('arrastrar una forma por dentro la mueve', r1.n === 2 && Math.abs(r1.dx - 100) < 1 && Math.abs(r1.dy - 100) < 1 && r1.otra === 0 && r1.tool === 'shape', r1);
    // la línea, tocándola
    await t.pen(t.line(800, 302, 800, 502, 10));
    const r2 = await t.ev(`const s = ${strokes}; return s[1].bbox[1] - ${b0[1][1]};`);
    t.check('arrastrar una línea la mueve', Math.abs(r2 - 200) < 1, r2);
    // fuera de los trazos: mueve la pizarra
    const v0 = await t.ev(`return T.view.x;`);
    await t.pen(t.line(1000, 700, 1100, 700, 10));
    const pan = await t.ev(`return { dv: T.view.x - ${v0}, n: ${strokes}.length };`);
    t.check('fuera de los trazos mueve la pizarra', Math.abs(pan.dv - 100) < 1 && pan.n === 2, pan);
    await t.shot('mano.png');

    const u = await t.ev(`T.undo(); T.undo(); return ${strokes}.map((s) => s.bbox[0] - 0);`);
    t.check('deshacer los movimientos', Math.abs(u[0] - b0[0][0]) < 1e-6 && Math.abs(u[1] - b0[1][0]) < 1e-6, { u, b0 });
    const off = await t.ev(`document.querySelector('[data-tool="pen"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return document.querySelector('[data-act="hand"]').classList.contains('active');`);
    t.check('elegir el lápiz quita la mano', off === false);
  },
};
