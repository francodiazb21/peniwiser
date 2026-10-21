// Prueba de esfuerzo: 10.000 trazos, 20 capas, 50 imágenes. Lenta: solo con --todas o por nombre.
// Con --ventana mide el zoom en una ventana real (headless no usa la tarjeta gráfica igual).
module.exports = {
  title: 'nota grande: abrir, guardar, zoom y cambiar de nota',
  slow: true,
  async run(t) {
    await t.open();
    const r = await t.ev(`
      const S = T.Store, out = {};
      const c = new OffscreenCanvas(800, 600), g = c.getContext('2d'); g.fillStyle = '#d33'; g.fillRect(0, 0, 800, 600);
      const png = await c.convertToBlob({ type: 'image/png' });
      const layers = []; let k = 0;
      for (let l = 0; l < 20; l++) {
        const strokes = [];
        for (let s = 0; s < 500; s++, k++) {
          const pts = [], x0 = (k % 100) * 40, y0 = Math.floor(k / 100) * 40;
          for (let i = 0; i < 40; i++) pts.push(x0 + i * 0.8, y0 + Math.sin(i / 4) * 10, 0.5 + 0.5 * Math.sin(i / 7));
          strokes.push({ id: 's' + k, tool: 'pen', color: '#1f2328', opacity: 1, size: 3, pts });
        }
        layers.push({ id: 'L' + l, name: 'Capa ' + (l + 1), visible: true, opacity: 1, strokes });
      }
      const images = [];
      for (let i = 0; i < 50; i++) { images.push({ id: 'im' + i, name: 'i', x: (i % 10) * 420, y: 4200 + Math.floor(i / 10) * 320, w: 400, h: 300, iw: 800, ih: 600, opacity: 1, visible: true }); await S.putAudio({ id: 'im' + i, noteId: 'big', blob: png }); }
      await S.put({ id: 'big', name: 'Grande', created: 1, updated: 1, thumb: 'data:,' }, { id: 'big', layers, texts: [], images, view: { x: 0, y: 0, scale: 0.2 }, activeLayerId: 'L19' }, true);
      let t0 = performance.now(); await T.openNote('big'); out.openMs = performance.now() - t0;
      await new Promise((r) => setTimeout(r, 1500));
      const saves = [];
      for (let i = 0; i < 5; i++) {
        const L = T.note.layers.at(-1), s = L.strokes.at(-1);
        L.strokes.push({ ...s, id: 'x' + i, pts: s.pts.slice() }); T.buildStroke(L.strokes.at(-1), true);
        T.note.dirty = true; T.note.updated = Date.now();
        t0 = performance.now(); const p = T.saveNow(false); saves.push(performance.now() - t0); await p;
      }
      out.saveBlockMs = Math.max(...saves);
      const fr = []; let last = performance.now();
      await new Promise((done) => { let n = 0; const step = () => { const now = performance.now(); fr.push(now - last); last = now; T.zoomAt(640, 400, n < 30 ? 1.06 : 1 / 1.06); if (++n < 60) requestAnimationFrame(step); else done(); }; requestAnimationFrame(step); });
      fr.sort((a, b) => a - b);
      out.zoomP95 = fr[56];
      await S.put({ id: 'small', name: 'Pequeña', created: 1, updated: 2 }, { id: 'small', layers: [], texts: [], images: [], view: { x: 0, y: 0, scale: 1 } }, true);
      t0 = performance.now(); await T.openNote('small'); out.toSmallMs = performance.now() - t0;
      t0 = performance.now(); await T.openNote('big'); out.toBigMs = performance.now() - t0;
      return out;`);
    console.log('  ' + Object.entries(r).map(([k, v]) => `${k} ${Math.round(v)}`).join(' · '));
    t.check('abrir la nota grande en menos de 1,5 s', r.openMs < 1500, r);
    t.check('guardar tras un trazo bloquea menos de 30 ms', r.saveBlockMs < 30, r);
    t.check('zoom fluido (p95 < 40 ms por fotograma)', r.zoomP95 < 40, r);
    t.check('cambiar de nota en menos de 1,5 s', r.toSmallMs < 1500 && r.toBigMs < 1500, r);
  },
};
