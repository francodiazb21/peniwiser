// Dibujo en espejo: trazar el eje, trazos reflejados, deshacer, activar/desactivar, borrar y guardar.
module.exports = {
  title: 'dibujo en espejo',
  async run(t) {
    await t.open();
    const strokes = `T.note.layers[0].strokes`;
    await t.ev(`document.querySelector('[data-act="mirror"]').click();`);
    const on = await t.ev(`return document.querySelector('[data-act="mirror"]').classList.contains('active') && document.querySelector('#board').classList.contains('mirror');`);
    t.check('el botón activa la herramienta Espejo', on);
    // casi vertical: se endereza
    await t.pen(t.line(640, 200, 652, 600));
    const ax = await t.ev(`const m = T.note.mirrors[0]; return m && { n: T.note.mirrors.length, dx: m.x2 - m.x1, vis: m.visible, mode: document.querySelector('#board').classList.contains('mirror'), lines: document.querySelectorAll('#mirrorAxes line').length };`);
    t.check('trazar una recta crea el eje (enderezado) y vuelve a dibujar', ax && ax.n === 1 && Math.abs(ax.dx) < 1e-9 && ax.vis && !ax.mode && ax.lines >= 1, ax);

    await t.pen(t.line(420, 300, 520, 420));
    const r = await t.ev(`const s = ${strokes}, m = T.note.mirrors[0]; return { n: s.length, a: s[0].pts.slice(0, 2), b: s[1] && s[1].pts.slice(0, 2), axis: m.x1 };`);
    t.check('el trazo se repite reflejado', r.n === 2 && Math.abs(r.b[0] - (2 * r.axis - r.a[0])) < 1e-6 && Math.abs(r.b[1] - r.a[1]) < 1e-6, r);
    const px = await t.ev(`const c = document.querySelectorAll('#board canvas')[2], d = devicePixelRatio, x = c.getContext('2d'); return [x.getImageData(470 * d, 360 * d, 1, 1).data[3], x.getImageData(810 * d, 360 * d, 1, 1).data[3]];`);
    t.check('se ven el trazo y su reflejo', px[0] > 0 && px[1] > 0, px);
    await t.shot('espejo.png');

    const u = await t.ev(`T.undo(); const a = ${strokes}.length; T.redo(); return [a, ${strokes}.length];`);
    t.check('deshacer quita el trazo y su reflejo a la vez', u[0] === 0 && u[1] === 2, u);

    // desactivar desde el panel de capas
    const off = await t.ev(`document.querySelector('#layers .layers-tab').click(); const row = document.querySelector('.lb-mirrors .mrow'); row.querySelector('.meye').click(); return { vis: T.note.mirrors[0].visible, lines: document.querySelectorAll('#mirrorAxes line').length, dot: document.querySelector('[data-act="mirror"]').classList.contains('mirror-on') };`);
    t.check('el ojo del panel desactiva el eje', off.vis === false && off.lines === 0 && !off.dot, off);
    await t.wait(300);
    await t.shot('espejo-capas.png');
    await t.pen(t.line(400, 600, 500, 650));
    t.check('sin eje activo no se refleja', await t.ev(`return ${strokes}.length;`) === 3);

    // borrador de trazos: borra también el reflejo
    await t.ev(`document.querySelector('.lb-mirrors .meye').click(); T.prefs.tools.eraser.mode = 'stroke'; T.prefs.tool = 'eraser';`);
    await t.pen(t.line(790, 340, 830, 380));
    const er = await t.ev(`const n = ${strokes}.length; T.prefs.tool = 'pen'; return n;`);
    t.check('el borrador también actúa en espejo', er === 1, er);

    const saved = await t.ev(`await T.saveNow(); return JSON.stringify(T.note.mirrors.map((m) => [m.name, m.x1, m.y2, m.visible]));`);
    await t.reload();
    t.check('los ejes se guardan con la nota', saved === await t.ev(`return JSON.stringify(T.note.mirrors.map((m) => [m.name, m.x1, m.y2, m.visible]));`), saved);
    const del = await t.ev(`document.querySelector('#layers .layers-tab').click(); document.querySelector('.lb-mirrors .mdel').click(); const a = T.note.mirrors.length; T.undo(); return [a, T.note.mirrors.length];`);
    t.check('eliminar el eje y deshacerlo', del[0] === 0 && del[1] === 1, del);

    // dos ejes perpendiculares: los cuatro cuadrantes (también el reflejo del reflejo)
    await t.ev(`T.note.mirrors[0].visible = true; ${strokes}.length = 0; document.querySelector('[data-act="mirror"]').click();`);
    await t.pen(t.line(300, 400, 980, 400));
    await t.pen(t.line(420, 300, 520, 360));
    const q = await t.ev(`return ${strokes}.map((s) => [Math.round(s.pts[0]), Math.round(s.pts[1])]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);`);
    t.check('dos ejes perpendiculares copian en las 4 direcciones', JSON.stringify(q) === JSON.stringify([[-220, -100], [-220, 100], [220, -100], [220, 100]]), q);
    // a 60°: 6 copias
    await t.ev(`T.note.mirrors.splice(1); ${strokes}.length = 0; document.querySelector('[data-act="mirror"]').click();`);
    await t.pen(t.line(640 - 340, 400 + 210, 640 + 340, 400 - 210));
    await t.pen(t.line(420, 300, 520, 360));
    const six = await t.ev(`return { n: ${strokes}.length, ejes: T.note.mirrors.map((m) => Math.atan2(m.y2 - m.y1, m.x2 - m.x1) * 180 / Math.PI) };`);
    t.check('dos ejes a 60° dan 6 copias', six.n === 6, six);
    await t.shot('espejo-4.png');
  },
};
