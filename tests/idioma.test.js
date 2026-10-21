// Interfaz en inglés: recorre las pantallas y falla si queda texto de interfaz en español.
module.exports = {
  title: 'interfaz en inglés sin restos en español',
  edgeArgs: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  async run(t) {
    await t.open(`
      try { const p = JSON.parse(localStorage.getItem('peniwiser.prefs') || '{}'); p.uiLang = 'en'; localStorage.setItem('peniwiser.prefs', JSON.stringify(p)); } catch {}
      window.SCAN = () => {
        const ES = /[áéíóúñ¿¡]|\\b(de|la|el|los|las|una?|para|con|sin|nota|notas|capa|capas|copia|carpeta|imagen|borrar|guardar|abrir|nueva|mover|voz|pulsa|toca|mantén|se|que|del|al|o|en|es)\\b/i;
        const NO = '.tn-text, .dc-text, .note-item .name, #noteTitle, .lname, .is-name, .np-hit, select option, kbd, .kchip';
        const OK = new Set(['Español']);
        const bad = new Set();
        const vis = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) if (e.hidden || getComputedStyle(e).display === 'none') return false; return true; };
        const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n; (n = w.nextNode());) { const x = n.nodeValue.trim(); if (x && !OK.has(x) && ES.test(x) && n.parentElement && !n.parentElement.closest(NO) && vis(n.parentElement)) bad.add(x); }
        for (const el of document.querySelectorAll('[title],[placeholder],[aria-label]')) for (const a of ['title', 'placeholder', 'aria-label']) { const v = el.getAttribute(a); if (v && ES.test(v.replace(/\\([^)]*\\)/g, '')) && vis(el) && !el.closest(NO)) bad.add('@' + a + ': ' + v); }
        return [...bad];
      };`);
    t.check('el idioma es el inglés', (await t.ev('return T.UI_LANG;')) === 'en');
    const all = new Map();
    const esc = `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await new Promise((r) => setTimeout(r, 250));`;
    const scan = async (state, expr = '') => { for (const x of await t.ev(`${expr}; await new Promise((r) => setTimeout(r, 350)); return SCAN();`)) if (!all.has(x)) all.set(x, state); };
    await scan('inicio');
    await scan('menú', `await T.toggleMenu(true);`);
    await scan('búsqueda', `const i = document.querySelector('.np-search input'); i.value = 'zzz'; i.dispatchEvent(new Event('input'));`);
    await scan('capas', `await T.toggleMenu(false); document.querySelector('#layers').classList.add('open');`);
    for (const tab of ['mic', 'keys', 'pen', 'data']) await scan('configuración ' + tab, `T.openSettings('${tab}');`);
    await scan('bienvenida', `${esc} T.showWelcome();`);
    await scan('aviso de descarga', `${esc} T.prefs.sttAgreed = false; T.stt.cachedNow = false; T.startDictation(null);`);
    await scan('dictado', `${esc} T.prefs.sttAgreed = true; T.startDictation(null); await new Promise((r) => setTimeout(r, 800));`);
    await scan('grabación', `${esc} T.toggleRecording(); await new Promise((r) => setTimeout(r, 800));`);
    await scan('opciones del lápiz', `${esc} document.querySelector('[data-tool="pen"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));`);
    await scan('lazo', `${esc} T.setLasso(true);`);
    t.check('no queda texto en español', all.size === 0, [...all].map(([x, s]) => `[${s}] ${x}`));
    await t.ev(`T.setLasso(false); T.showWelcome();`);
    await t.shot('idioma-ingles.png');
  },
};
