// Tema claro y oscuro: el texto visible contrasta con su fondo en las pantallas principales.
module.exports = {
  title: 'tema claro y oscuro: contraste del texto',
  async run(t) {
    await t.open(`
      // contraste WCAG entre el color del texto y el primer fondo opaco de sus antepasados
      window.CONTRAST = () => {
        const rgb = (c) => { const m = c.match(/[\\d.]+/g); return m ? m.map(Number) : [0, 0, 0, 0]; };
        const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if ((c[3] ?? 1) > 0.5) return c; } return rgb(getComputedStyle(document.body).backgroundColor); };
        const vis = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (e.hidden || cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false; } return true; };
        const bad = [];
        const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n; (n = w.nextNode());) {
          const x = n.nodeValue.trim(), el = n.parentElement;
          if (!x || !el || !vis(el) || el.closest('.tnote, #toast, svg')) continue;
          const fg = rgb(getComputedStyle(el).color), bg = bgOf(el);
          const a = lum(fg), b = lum(bg), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          if (ratio < 3) bad.push(x.slice(0, 40) + ' (' + ratio.toFixed(1) + ')');
        }
        return bad;
      };`);
    for (const theme of ['light', 'dark']) {
      const bad = new Set();
      const scan = async (expr) => { for (const x of await t.ev(`${expr}; await new Promise((r) => setTimeout(r, 300)); return CONTRAST();`)) bad.add(x); };
      const esc = `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await new Promise((r) => setTimeout(r, 200));`;
      await scan(`(await import('/js/keys.js')).setTheme('${theme}')`);
      await scan(`await T.toggleMenu(true)`);
      await scan(`await T.toggleMenu(false); document.querySelector('#layers').classList.add('open')`);
      for (const tab of ['mic', 'keys', 'pen', 'data']) await scan(`T.openSettings('${tab}')`);
      await scan(`${esc} T.showWelcome()`);
      t.check(`tema ${theme === 'dark' ? 'oscuro' : 'claro'}: todo el texto se lee (contraste ≥ 3)`, bad.size === 0, [...bad]);
      await t.shot(`tema-${theme}.png`);
      await t.ev(esc);
    }
  },
};
