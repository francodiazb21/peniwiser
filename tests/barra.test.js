// La barra de herramientas cabe bajo el menú con cualquier altura de ventana.
module.exports = {
  title: 'barra de herramientas ajustada a la ventana',
  async run(t) {
    await t.open();
    for (const H of [900, 700, 600, 520]) {
      await t.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: H, deviceScaleFactor: 1, mobile: false });
      await t.wait(200);
      const r = await t.ev(`const b = document.querySelector('#toolbar').getBoundingClientRect(), m = document.querySelector('#menuBtn').getBoundingClientRect(), btn = document.querySelector('#toolbar .tbtn').getBoundingClientRect();
        const last = [...document.querySelectorAll('#toolbar .tbtn')].pop().getBoundingClientRect();
        return { top: Math.round(b.top), bottom: Math.round(b.bottom), menu: Math.round(m.bottom), btn: Math.round(btn.height), lastVisible: last.bottom <= b.bottom + 1 };`);
      t.check(`ventana de ${H} px: bajo el menú y sin salirse (botones de ${r.btn} px)`, r.top > r.menu && r.bottom <= H - 10 && r.lastVisible && r.btn >= 30, r);
      if (H === 600) await t.shot('barra-600.png');
    }
  },
};
