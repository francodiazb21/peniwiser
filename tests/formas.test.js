// Formas al mantener el lápiz quieto: línea, rectángulo, círculo, elipse; garabatos sin forma; ajustar.
module.exports = {
  title: 'formas al mantener el lápiz quieto',
  async run(t) {
    await t.open();
    const last = () => t.ev(`const s = T.note.layers[0].strokes.at(-1); return { n: s.pts.length / 3, x1: s.pts.at(-3) + T.view.x, y1: s.pts.at(-2) + T.view.y };`);
    const jit = (i) => Math.sin(i * 1.7) * 3;
    const lineP = Array.from({ length: 30 }, (_, i) => [150 + i * 10, 150 + i * 2 + jit(i)]);
    await t.pen(lineP, { hold: 800 });
    t.check('línea temblorosa → recta', (await last()).n === 17);
    await t.pen(lineP.map(([x, y]) => [x, y + 60]));
    t.check('sin mantener se queda a mano alzada', (await last()).n > 17);
    const rect = [];
    for (let i = 0; i <= 20; i++) rect.push([600 + i * 10, 100 + jit(i)]);
    for (let i = 0; i <= 12; i++) rect.push([800 + jit(i), 100 + i * 10]);
    for (let i = 0; i <= 20; i++) rect.push([800 - i * 10, 220 + jit(i)]);
    for (let i = 0; i <= 12; i++) rect.push([600 + jit(i), 220 - i * 10]);
    await t.pen(rect, { hold: 800 });
    t.check('rectángulo', (await last()).n === 34);
    const ring = (cx, cy, rx, ry) => Array.from({ length: 48 }, (_, i) => { const a = (i / 46) * 6.283; return [cx + Math.cos(a) * (rx + jit(i)), cy + Math.sin(a) * (ry + jit(i))]; });
    await t.pen(ring(400, 450, 90, 90), { hold: 800 });
    t.check('círculo', (await last()).n === 74);
    await t.pen(ring(800, 500, 160, 70), { hold: 800 });
    t.check('elipse', (await last()).n === 74);
    await t.pen(Array.from({ length: 40 }, (_, i) => [1000 + Math.sin(i * 0.9) * 60, 200 + i * 6 + Math.cos(i * 1.3) * 30]), { hold: 800 });
    const g = await last();
    t.check('garabato: sin forma', g.n !== 17 && g.n !== 34 && g.n !== 74, g);
    await t.pen(lineP.map(([x, y]) => [x, y + 450]), { hold: 800, after: [[600, 700], [650, 720]] });
    const a = await last();
    t.check('sin levantar el lápiz, el final sigue a la punta', a.n === 17 && Math.abs(a.x1 - 650) < 2 && Math.abs(a.y1 - 720) < 2, a);
    await t.shot('formas.png');
  },
};
