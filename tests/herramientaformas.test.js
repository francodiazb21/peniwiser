// Herramienta Formas: elegir la forma, arrastrar para dibujarla, toques sueltos y espejo.
module.exports = {
  title: 'herramienta Formas (arrastrar)',
  async run(t) {
    await t.open();
    const strokes = `T.note.layers[0].strokes`;
    const btn = await t.ev(`return !!document.querySelector('[data-tool="shape"]');`);
    t.check('la barra tiene el botón Formas', btn);
    // submenú: elegir la forma
    const fly = await t.ev(`const b = document.querySelector('[data-tool="shape"]'); b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
      const kinds = document.querySelectorAll('#flyout .seg[data-k="kind"] button'); kinds[5].click();
      return { n: kinds.length, kind: T.prefs.tools.shape.kind, tool: T.prefs.tool, on: document.querySelector('#flyout .seg[data-k="kind"] button.on').dataset.v };`);
    t.check('el submenú elige entre 6 formas', fly.n === 6 && fly.kind === 'triangle' && fly.tool === 'shape' && fly.on === 'triangle', fly);
    await t.ev(`document.querySelector('#flyout').hidden = true;`);
    await t.pen([[700, 700], [700, 700]]); // el toque que cierra un menú no dibuja nunca

    const kinds = ['line', 'arrow', 'rect', 'circle', 'ellipse', 'triangle'];
    for (let i = 0; i < kinds.length; i++) {
      await t.ev(`T.prefs.tools.shape.kind = '${kinds[i]}';`);
      const x = 160 + (i % 3) * 300, y = 140 + Math.floor(i / 3) * 280;
      await t.pen(t.line(x, y, x + 200, y + 120, 8));
    }
    const r = await t.ev(`return ${strokes}.map((s) => ({ tool: s.tool, w: s.bbox[2] - s.bbox[0], h: s.bbox[3] - s.bbox[1] }));`);
    t.check('arrastrar dibuja cada forma', r.length === 6 && r.every((s) => s.tool === 'shape'), r);
    const rect = r[2], circle = r[3];
    t.check('el rectángulo ocupa el arrastre', rect && Math.abs(rect.w - 203) < 6 && Math.abs(rect.h - 123) < 6, rect);
    t.check('el círculo es redondo (lado mayor)', circle && Math.abs(circle.w - circle.h) < 2 && circle.w > 195, circle);
    await t.shot('herramienta-formas.png');

    await t.pen([[700, 700], [700, 700]]);
    t.check('un toque sin arrastrar no dibuja', await t.ev(`return ${strokes}.length;`) === 6);

    // con espejo: la forma también se refleja
    await t.ev(`document.querySelector('[data-act="mirror"]').click();`);
    await t.pen(t.line(1100, 100, 1100, 700));
    await t.ev(`T.prefs.tool = 'shape'; T.prefs.tools.shape.kind = 'rect';`);
    await t.pen(t.line(1150, 600, 1200, 650, 6));
    const m = await t.ev(`const s = ${strokes}; return { n: s.length, a: s[s.length - 2].bbox, b: s[s.length - 1].bbox };`);
    t.check('la forma se refleja en el espejo', m.n === 8 && Math.abs(m.a[1] - m.b[1]) < 1e-6 && Math.abs((m.a[0] + m.b[2]) / 2 - 460) < 1, m);
    const u = await t.ev(`T.undo(); return ${strokes}.length;`);
    t.check('deshacer la forma reflejada', u === 6, u);
  },
};
