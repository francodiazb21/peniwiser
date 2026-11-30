// Notas de texto: las esquinas cambian ancho y alto libremente; con el botón lateral o Mayús, proporcional.
module.exports = {
  title: 'redimensionar notas de texto (libre y proporcional)',
  async run(t) {
    await t.open();
    await t.ev(`const tx = await import('/js/texts.js');
      T.createTextNote('Una nota de prueba con varias palabras para ver cómo se reparte'); tx.placeAt(500, 300); T.dropPlacing(); return true;`);
    await t.wait(200);
    const state = () => t.ev(`const n = T.note.texts[0], b = document.querySelector('.tnote').getBoundingClientRect(), x = document.querySelector('.tn-text');
      return { fs: n.fs, x: Math.round(b.left), y: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height), fits: x.scrollHeight <= x.parentElement.clientHeight + 1 };`);
    const mouse = (type, x, y, button, buttons, modifiers = 0, pointerType = 'mouse') => t.send('Input.dispatchMouseEvent', { type, x, y, button, buttons, modifiers, pointerType, clickCount: type === 'mouseMoved' ? 0 : 1, ...(pointerType === 'pen' ? { force: buttons ? .6 : 0 } : {}) });
    /** Arrastra una esquina dx, dy. */
    const drag = async (c, dx, dy, { button = 'left', buttons = 1, modifiers = 0, pointerType = 'mouse' } = {}) => {
      const s = await state();
      await mouse('mouseMoved', (s.x + s.r) / 2, (s.y + s.b) / 2, 'none', 0);
      await t.wait(250);
      const p = await t.ev(`const r = document.querySelector('.tnote .tn-rz[data-c="${c}"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };`);
      await mouse('mouseMoved', p.x, p.y, 'none', 0, 0, pointerType);
      await mouse('mousePressed', p.x, p.y, button, buttons, modifiers, pointerType);
      for (let i = 1; i <= 6; i++) await mouse('mouseMoved', p.x + dx * i / 6, p.y + dy * i / 6, button, buttons, modifiers, pointerType);
      await mouse('mouseReleased', p.x + dx, p.y + dy, button, 0, modifiers, pointerType);
      await t.wait(120);
      return state();
    };

    const a = await state();
    const b = await drag('br', 140, 0);
    t.check('esquina en horizontal: crece solo el ancho, misma letra', Math.abs(b.w - a.w - 140) <= 2 && b.fs === a.fs && b.x === a.x && b.y === a.y, { a, b });
    const c = await drag('br', 0, 90);
    t.check('esquina en vertical: crece solo el alto', Math.abs(c.h - b.h - 90) <= 2 && Math.abs(c.w - b.w) <= 1 && c.fs === a.fs, { b, c });
    const d = await drag('tl', -60, -40);
    t.check('esquina opuesta fija y ancho y alto a la vez', Math.abs(d.w - c.w - 60) <= 2 && Math.abs(d.h - c.h - 40) <= 2 && d.r === c.r && d.b === c.b, { c, d });
    const e = await drag('br', -d.w + 90, -d.h + 10);
    t.check('al estrechar, el alto nunca corta el texto', e.fits && e.h > 60, e);
    await t.ev('T.undo(); return true;'); await t.wait(120);
    const u = await state();
    t.check('deshacer devuelve el tamaño', Math.abs(u.w - d.w) <= 1 && Math.abs(u.h - d.h) <= 1, { u, d });

    const f = await drag('br', 100, 60, { button: 'right', buttons: 2 });
    t.check('con el botón lateral: letra y caja crecen en proporción', f.fs > u.fs * 1.1 && Math.abs(f.w / u.w - f.fs / u.fs) < .03, { u, f });
    const g = await drag('br', 80, 40, { modifiers: 8 });
    t.check('con Mayús: también proporcional', g.fs > f.fs * 1.05 && Math.abs(g.w / f.w - g.fs / f.fs) < .03, { f, g });
    const h = await drag('br', 60, 30, { button: 'right', buttons: 2, pointerType: 'pen' });
    t.check('con el lápiz y su botón lateral: proporcional', h.fs > g.fs * 1.03 && Math.abs(h.w / g.w - h.fs / g.fs) < .03, { g, h });
    const i = await drag('br', 60, 0, { pointerType: 'pen' });
    t.check('con el lápiz sin botón: solo el ancho', Math.abs(i.w - h.w - 60) <= 2 && i.fs === h.fs, { h, i });
    await t.shot('notatam.png');
  },
};
