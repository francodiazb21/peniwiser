// Exportar a PNG, SVG (vectorial, igual que el PNG) y PDF (bien formado).
const fs = require('fs');
module.exports = {
  title: 'exportar PNG, SVG y PDF',
  async run(t) {
    await t.open();
    const r = await t.ev(`
      const S = T.Store;
      const mk = (id, tool, color, size, op, f) => { const pts = []; for (let i = 0; i <= 30; i++) { const [x, y, p] = f(i / 30); pts.push(x, y, p); } return { id, tool, color, opacity: op, size, pts }; };
      const strokes = [
        mk('a', 'pen', '#1f2328', 4, 1, (k) => [k * 400, Math.sin(k * 6) * 60, 0.3 + 0.7 * k]),
        mk('b', 'brush', '#2f6fed', 26, 0.7, (k) => [k * 400, 120 + k * 40, 0.8]),
        mk('e', 'eraser', '#000', 30, 1, (k) => [200, -80 + k * 260, 1]),
        mk('c', 'pen', '#e03131', 6, 1, (k) => [180 + k * 60, -60 + k * 220, 1]),
      ];
      const c = new OffscreenCanvas(200, 120), g = c.getContext('2d'); g.fillStyle = '#2f9e44'; g.fillRect(0, 0, 200, 120);
      await S.putAudio({ id: 'img1', noteId: 'x', blob: await c.convertToBlob({ type: 'image/png' }) });
      await S.put({ id: 'x', name: 'Exportación ñ', created: 1, updated: 1 }, { id: 'x', layers: [{ id: 'L', name: 'Capa 1', visible: true, opacity: 1, strokes }],
        texts: [{ id: 't', text: 'Puente colgante: revisar medidas', x: 450, y: -40, fs: 16, mw: 200, w: 0, h: 0, visible: true, ptrs: [{ c: 'bl', x: 300, y: 40 }] }],
        images: [{ id: 'img1', name: 'v', x: -260, y: 0, w: 200, h: 120, iw: 200, ih: 120, opacity: 0.8, visible: true }], view: { x: 300, y: 300, scale: 1 } }, true);
      await T.openNote('x');
      await new Promise((r) => setTimeout(r, 800));
      window.__blobs = [];
      await T.exportPNG(); await new Promise((r) => setTimeout(r, 500));
      await T.exportSVG();
      await T.exportPDF(); await new Promise((r) => setTimeout(r, 300));
      const png = window.__blobs.find((b) => b.type === 'image/png'), svg = window.__blobs.find((b) => b.type === 'image/svg+xml');
      window.__pdf = window.__blobs.find((b) => b.type === 'application/pdf');
      const pb = await createImageBitmap(png);
      const img = new Image(); img.src = URL.createObjectURL(svg); await img.decode();
      const W = pb.width, H = pb.height, ca = new OffscreenCanvas(W, H), cb = new OffscreenCanvas(W, H);
      ca.getContext('2d').drawImage(pb, 0, 0); cb.getContext('2d').drawImage(img, 0, 0, W, H);
      const A = ca.getContext('2d').getImageData(0, 0, W, H).data, B = cb.getContext('2d').getImageData(0, 0, W, H).data;
      let diff = 0; for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 60) diff++;
      const txt = await svg.text();
      return { diffPct: 100 * diff / (W * H), masks: (txt.match(/<mask/g) || []).length, text: txt.includes('Puente colgante') };`);
    t.check('el SVG se ve igual que el PNG (< 2 % de píxeles distintos)', r.diffPct < 2, r);
    t.check('SVG con la máscara del borrador y el texto', r.masks === 1 && r.text, r);
    const pdf = fs.readFileSync(await t.saveBlob('window.__pdf', 'exportar.pdf')).toString('latin1');
    const start = +/startxref\n(\d+)/.exec(pdf)[1];
    const offs = [...pdf.slice(start).matchAll(/(\d{10}) 00000 n/g)].map((m) => +m[1]);
    t.check('PDF bien formado', pdf.startsWith('%PDF-1.4') && pdf.slice(start, start + 4) === 'xref' && offs.length === 6 && offs.every((o, i) => pdf.slice(o).startsWith(`${i + 1} 0 obj`)));
  },
};
