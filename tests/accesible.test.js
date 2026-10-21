// Accesibilidad: todos los botones visibles tienen nombre accesible y el foco se ve con el teclado.
module.exports = {
  title: 'nombres accesibles y foco visible',
  async run(t) {
    await t.open();
    const unnamed = new Set();
    const scan = async (expr = '') => {
      for (const x of await t.ev(`${expr}; await new Promise((r) => setTimeout(r, 300));
        const vis = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) if (e.hidden || getComputedStyle(e).display === 'none') return false; return true; };
        return [...document.querySelectorAll('button')].filter((b) => vis(b) && !b.textContent.trim() && !b.getAttribute('aria-label') && !b.getAttribute('aria-labelledby')).map((b) => b.outerHTML.slice(0, 120));`)) unnamed.add(x);
    };
    const esc = `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await new Promise((r) => setTimeout(r, 200));`;
    await scan();
    await scan(`await T.toggleMenu(true);`);
    await scan(`await T.toggleMenu(false); document.querySelector('#layers').classList.add('open');`);
    for (const tab of ['mic', 'keys', 'pen', 'data']) await scan(`T.openSettings('${tab}');`);
    await scan(`${esc} T.showWelcome();`);
    t.check('todos los botones tienen nombre', unnamed.size === 0, [...unnamed]);
    // foco con Tab: el primer botón enfocado muestra el contorno
    await t.ev(`${esc}`);
    await t.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await t.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    const f = await t.ev(`const a = document.activeElement; const cs = getComputedStyle(a); return { tag: a.tagName, outline: cs.outlineStyle, w: cs.outlineWidth };`);
    t.check('el foco del teclado se ve', f.tag === 'BUTTON' && f.outline === 'solid' && f.w === '2px', f);
  },
};
