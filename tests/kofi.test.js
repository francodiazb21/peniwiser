// Botón «Apóyame en Ko-fi» en la cabecera de Configuración: se ve en todas las pestañas y abre ko-fi.com fuera de la app.
module.exports = {
  title: 'ko-fi: botón de apoyo en Configuración',
  async run(t) {
    await t.open();
    const r = await t.ev(`T.openSettings('mic'); await new Promise((r) => setTimeout(r, 150));
      const a = document.querySelector('#settings .st-head a.kofi');
      const box = a && a.getBoundingClientRect();
      const out = { href: a && a.href, target: a && a.target, rel: a && a.rel, text: a && a.textContent.trim(), w: box && box.width, h: box && box.height };
      document.querySelector('#settings [data-tab="integ"]').click(); out.still = !!document.querySelector('#settings .st-head a.kofi');
      return out;`);
    t.check('está en la cabecera de Configuración y se ve', r.href && r.w > 60 && r.h > 16, r);
    t.check('apunta a ko-fi.com/eumaker', r.href === 'https://ko-fi.com/eumaker', r.href);
    t.check('se abre fuera de la app, sin dar acceso a la ventana', r.target === '_blank' && /noopener/.test(r.rel), r);
    t.check('sigue al cambiar de pestaña', r.still, r);
    await t.shot('kofi.png');
  },
};
