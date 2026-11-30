// El panel de capas cabe en cualquier altura de ventana: «Nueva capa» siempre a la vista y el resto alcanzable.
module.exports = {
  title: 'panel de capas ajustado a la ventana',
  async run(t) {
    await t.open();
    await t.ev(`const L = await import('/js/layers.js');
      for (let i = 0; i < 12; i++) window.T.addLayer();
      L.setLayersOpen(true); return true;`);
    for (const H of [900, 700, 600, 480]) {
      await t.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: H, deviceScaleFactor: 1, mobile: false });
      await t.wait(300);
      const r = await t.ev(`const q = (s) => document.querySelector(s), box = (s) => q(s).getBoundingClientRect();
        const s = q('.lb-scroll'); s.scrollTop = 0;
        const add = box('[data-act="add"]'), b = box('.layers-body'), z = box('#zoomBox');
        const inside = (e) => { const x = box(e); const v = s.getBoundingClientRect(); return x.top >= v.top - 1 && x.bottom <= v.bottom + 1; };
        const hit = document.elementFromPoint(add.left + add.width / 2, add.top + add.height / 2);
        s.scrollTop = s.scrollHeight;
        const lastVisible = inside('[data-act="addimg"]');
        const addAfter = box('[data-act="add"]');
        s.scrollTop = 0;
        return { top: Math.round(b.top), bottom: Math.round(b.bottom), zoom: Math.round(z.top), addTop: Math.round(add.top),
          addHit: !!(hit && hit.closest('[data-act="add"]')), lastVisible, addStays: Math.round(addAfter.top) === Math.round(add.top) };`);
      t.check(`ventana de ${H} px: panel dentro y sin tapar el zoom`, r.top >= 14 && r.bottom <= r.zoom, r);
      t.check(`ventana de ${H} px: «Nueva capa» visible y pulsable`, r.addTop >= 14 && r.addHit && r.addStays, r);
      t.check(`ventana de ${H} px: se llega hasta «Agregar imagen»`, r.lastVisible, r);
      if (H === 600) await t.shot('capas-600.png');
    }
  },
};
