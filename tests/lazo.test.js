// Selección con lazo: seleccionar, mover, escalar, duplicar, borrar, deshacer, copiar y pegar.
module.exports = {
  title: 'selección con lazo',
  async run(t) {
    await t.open();
    await t.pen(t.line(300, 300, 420, 340));
    await t.pen(t.line(310, 380, 430, 400));
    await t.pen(t.line(800, 300, 900, 420));
    await t.ev(`T.setLasso(true);`);
    await t.pen(t.circle(365, 350, 130));
    const s1 = await t.ev(`return T.sel ? T.sel.items.length : 0;`);
    t.check('el lazo selecciona solo lo que rodea', s1 === 2, s1);
    const before = await t.ev(`return T.sel.items.map((i) => i.stroke.pts[0]);`);
    await t.pen(t.line(360, 350, 560, 350, 10));
    const moved = await t.ev(`return { x: T.sel.items.map((i) => i.stroke.pts[0]), n: T.note.layers[0].strokes.length };`);
    t.check('mover la selección', moved.n === 3 && Math.abs(moved.x[0] - before[0] - 200) < 1, { before, moved });
    const box = await t.ev(`const r = document.querySelector('#lassoSel .tn-rz[data-c="br"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: document.querySelector('#lassoSel .is-box').getBoundingClientRect().width };`);
    await t.pen(t.line(box.x, box.y, box.x + 100, box.y + 50, 10));
    const w2 = await t.ev(`return document.querySelector('#lassoSel .is-box').getBoundingClientRect().width;`);
    t.check('escalar desde la esquina', w2 > box.w * 1.2, { antes: box.w, despues: w2 });
    const dup = await t.ev(`T.duplicateSelection(); return T.note.layers[0].strokes.length;`);
    t.check('duplicar', dup === 5, dup);
    const del = await t.ev(`T.deleteSelection(); return { n: T.note.layers[0].strokes.length, sel: !!T.sel };`);
    t.check('borrar', del.n === 3 && !del.sel, del);
    const und = await t.ev(`T.undo(); const a = T.note.layers[0].strokes.length; T.undo(); const b = T.note.layers[0].strokes.length; T.undo(); T.undo(); return { a, b, x: T.note.layers[0].strokes[0].pts[0] };`);
    t.check('deshacer borrar, duplicar, escalar y mover', und.a === 5 && und.b === 3 && Math.abs(und.x - before[0]) < 1, und);
    await t.ev(`T.redo(); T.redo();`);
    await t.pen(t.circle(565, 350, 140));
    const paste = await t.ev(`const n = T.sel ? T.sel.items.length : 0; T.copySelection(); T.pasteStrokes(); return { n, total: T.note.layers[0].strokes.length, sel: T.sel.items.length };`);
    t.check('copiar y pegar', paste.n === 2 && paste.total === 5 && paste.sel === 2, paste);
    const fp = `T.note.layers[0].strokes.map((s) => s.id + ':' + s.pts[0].toFixed(2)).join('|')`;
    const a = await t.ev(`await T.saveNow(); return ${fp};`);
    await t.reload();
    t.check('los cambios se guardan', a === await t.ev(`return ${fp};`));
    const off = await t.ev(`T.setLasso(true); document.querySelector('[data-tool="pen"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return document.querySelector('[data-act="lasso"]').classList.contains('active');`);
    t.check('elegir el lápiz quita el lazo', off === false);

    // girar con el asa: una línea horizontal queda vertical (90° exactos por el ajuste a 15°)
    await t.ev(`T.note.layers[0].strokes.length = 0; T.requestRender();`);
    await t.pen(t.line(500, 420, 700, 420));
    await t.ev(`T.setLasso(true);`);
    await t.pen(t.circle(600, 420, 140));
    const h = await t.ev(`const r = document.querySelector('#lassoSel .ls-rot').getBoundingClientRect(), b = document.querySelector('#lassoSel .is-box').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, cx: b.x + b.width / 2, cy: b.y + b.height / 2 };`);
    const R = h.cy - h.y, arc = Array.from({ length: 13 }, (_, i) => { const a = -Math.PI / 2 + (i / 12) * (Math.PI / 2 + 0.02); return [h.cx + Math.cos(a) * R, h.cy + Math.sin(a) * R]; });
    await t.pen(arc);
    const rot = await t.ev(`const s = T.note.layers[0].strokes; const b = s[0].bbox; return { n: s.length, w: b[2] - b[0], h: b[3] - b[1], sel: T.sel && T.sel.items.length };`);
    t.check('girar la selección con el asa', rot.n === 1 && rot.w < 10 && Math.abs(rot.h - 203) < 4 && rot.sel === 1, rot);
    await t.shot('lazo-giro.png');
    const ur = await t.ev(`T.undo(); const b = T.note.layers[0].strokes[0].bbox; return b[2] - b[0];`);
    t.check('deshacer el giro', Math.abs(ur - 203) < 4, ur);
  },
};
