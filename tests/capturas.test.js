// Capturas para el README: monta una pizarra de ejemplo y guarda las imágenes en docs/capturas/.
//   node tests/run.js capturas
// No se ejecuta con las pruebas normales (slow), solo cuando se pide por nombre o con --todas.
const fs = require('fs');
const path = require('path');

module.exports = {
  title: 'capturas para el README (docs/capturas)',
  slow: true,
  async run(t) {
    await t.open();
    const dir = path.join(t.ROOT, 'docs', 'capturas');
    fs.mkdirSync(dir, { recursive: true });
      const shot = async (file) => {
      await t.ev(`for (const e of document.querySelectorAll('.show')) if (/toast/i.test(e.id + e.className)) e.classList.remove('show'); return true;`);
      await t.wait(400);
      const r = await t.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(dir, file), Buffer.from(r.result.data, 'base64'));
    };
    // retina: el doble de píxeles para que se lea bien en GitHub
    await t.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false });
    await t.wait(300);
    await t.ev(`const n = await import('/js/notes.js'); await n.renameNote(T.note.id, 'Ideas para el cortometraje'); return true;`);

    // cajas y flechas con la herramienta Formas
    const tool = (code) => t.ev(`${code}; return true;`);
    await tool(`T.prefs.tool = 'shape'; T.prefs.tools.shape.kind = 'rect'; T.prefs.tools.shape.color = '#1f2937'; T.prefs.tools.shape.size = 3`);
    const boxes = [[150, 300], [430, 300], [710, 300]];
    for (const [x, y] of boxes) await t.pen(t.line(x, y, x + 200, y + 120, 8));
    await tool(`T.prefs.tools.shape.kind = 'arrow'; T.prefs.tools.shape.color = '#2f6fed'`);
    await t.pen(t.line(362, 360, 420, 360, 6));
    await t.pen(t.line(642, 360, 700, 360, 6));
    await tool(`T.prefs.tools.shape.kind = 'ellipse'; T.prefs.tools.shape.color = '#e11d48'`);
    await t.pen(t.line(690, 520, 940, 640, 8));

    // trazos a mano: personaje en la primera caja, montañas en la segunda, sol y estrella en la tercera
    await tool(`T.prefs.tool = 'pen'; T.prefs.tools.pen.color = '#1f2937'; T.prefs.tools.pen.size = 3`);
    await t.pen(t.circle(250, 335, 14, 30));
    await t.pen(t.line(250, 349, 250, 385, 8));
    await t.pen([[226, 362], [250, 356], [274, 362]]);
    await t.pen([[234, 405], [250, 385], [266, 405]]);
    await t.pen([[445, 405], [490, 335], [520, 370], [560, 320], [615, 405]]);
    await t.pen(t.circle(810, 345, 22, 36));
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      await t.pen(t.line(810 + Math.cos(a) * 30, 345 + Math.sin(a) * 30, 810 + Math.cos(a) * 42, 345 + Math.sin(a) * 42, 3));
    }
    // casa dentro de la elipse (lados interpolados para que el trazo salga limpio)
    const poly = (pts) => pts.slice(1).flatMap((q, i) => t.line(pts[i][0], pts[i][1], q[0], q[1], 6).slice(i ? 1 : 0));
    await t.pen(poly([[780, 560], [780, 615], [850, 615], [850, 560]]));
    await t.pen(poly([[770, 565], [815, 528], [860, 565]]));
    await t.pen(poly([[805, 615], [805, 590], [825, 590], [825, 615]]));

    // notas de texto (como las transcritas por voz), con flechas hacia el dibujo
    const note = (text, sx, sy, ptr) => t.ev(`
      const tx = await import('/js/texts.js'); const r = await import('/js/render.js');
      const n = T.createTextNote(${JSON.stringify(text)}); tx.placeAt(${sx}, ${sy}); T.dropPlacing();
      ${ptr ? `const w = r.screenToWorld(${ptr[1]}, ${ptr[2]}); n.ptrs = [{ c: '${ptr[0]}', x: w.x, y: w.y }]; tx.renderTexts();` : ''}
      return true;`);
    await note('Escena 1: la protagonista llega al valle al amanecer.', 250, 200, ['b', 245, 295]);
    await note('Cambiar el color del cielo: más cálido.', 1000, 210, ['l', 835, 315]);
    await note('Final abierto: ¿vuelve a casa?', 300, 600, ['r', 690, 585]);
    await t.ev(`document.activeElement && document.activeElement.blur(); return true;`);
    await t.pen([[1100, 760], [1100, 760]]); // suelta cualquier selección
    await t.wait(500);
    await shot('pizarra.png');

    // panel de capas abierto
    await t.ev(`const l = await import('/js/layers.js'); l.setLayersOpen(true); return true;`);
    await t.wait(500);
    await shot('capas.png');
    await t.ev(`const l = await import('/js/layers.js'); l.setLayersOpen(false); return true;`);

    // Configuración → Datos y copias (carpeta sincronizada)
    await t.ev(`T.openSettings('data'); return true;`);
    await t.wait(800);
    await shot('configuracion-datos.png');
    t.check('capturas guardadas en docs/capturas', ['pizarra.png', 'capas.png', 'configuracion-datos.png'].every((f) => fs.existsSync(path.join(dir, f))));
  },
};
