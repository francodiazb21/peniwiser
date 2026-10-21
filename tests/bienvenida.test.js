// Bienvenida y aviso antes de descargar el modelo de voz.
module.exports = {
  title: 'bienvenida y aviso de descarga',
  async run(t) {
    await t.open();
    const r = await t.ev(`T.showWelcome(); await new Promise((r) => setTimeout(r, 200)); return { open: !document.querySelector('#dialog').hidden, keys: document.querySelector('#dialog').innerText.includes('Lápiz P') };`);
    t.check('la bienvenida muestra los atajos', r.open && r.keys, r);
    const c = await t.ev(`
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const closed = document.querySelector('#dialog').hidden;
      T.prefs.sttAgreed = false; T.stt.cachedNow = false; T.prefs.sttEngine = 'local';
      T.startDictation(null);
      await new Promise((r) => setTimeout(r, 200));
      return { closed, open: !document.querySelector('#dialog').hidden, btns: [...document.querySelectorAll('#dialog .dlg-foot button')].map((b) => b.textContent), mb: document.querySelector('#dialog').innerText.includes('MB') };`);
    t.check('Esc la cierra', c.closed);
    t.check('aviso antes de descargar, con alternativas', c.open && c.mb && c.btns.includes('Descargar y empezar') && c.btns.includes('Cancelar'), c);
    const d = await t.ev(`[...document.querySelectorAll('#dialog .dlg-foot button')].find((b) => b.textContent === 'Cancelar').click(); await new Promise((r) => setTimeout(r, 100)); return { hidden: document.querySelector('#dialog').hidden, dict: !!document.querySelector('#dictation:not([hidden])') };`);
    t.check('Cancelar no empieza a grabar', d.hidden && !d.dict, d);
  },
};
