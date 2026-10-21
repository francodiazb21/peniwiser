// Clave de Pro: la genera tools/keygen.js (Node) y la comprueba la app (navegador), sin conexión.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
module.exports = {
  title: 'clave de Pro: generar, activar, anular y copia',
  async run(t) {
    // generar con la herramienta real, sin tocar tools/claves.csv del autor
    const csv = path.join(t.ROOT, 'tools', 'claves.csv');
    const backup = fs.existsSync(csv) ? fs.readFileSync(csv) : null;
    let key;
    try {
      key = execFileSync(process.execPath, [path.join(t.ROOT, 'tools', 'keygen.js'), '1', 'Prueba'], { encoding: 'utf8' }).split('\n')[0].trim();
    } finally { if (backup) fs.writeFileSync(csv, backup); else fs.rmSync(csv, { force: true }); }
    t.check('keygen da una clave NNNN-NNNN-NNNN-NNNN', /^\d{4}-\d{4}-\d{4}-\d{4}$/.test(key), key);
    await t.open();
    const wrong = key.slice(0, -1) + ((Number(key.at(-1)) + 1) % 10);
    const r = await t.ev(`const L = await import('/js/license.js');
      return { ok: (await L.verifyKey('${key}')).ok, spaces: (await L.verifyKey(' ${key.replace(/-/g, ' ')} ')).ok, plain: (await L.verifyKey('${key.replace(/-/g, '')}')).ok,
        wrong: await L.verifyKey('${wrong}'), short: await L.verifyKey('1234'), pro: L.isPro() };`);
    t.check('clave válida (también con espacios o sin guiones)', r.ok && r.spaces && r.plain, r);
    t.check('un dígito mal: no vale', !r.wrong.ok && r.wrong.reason === 'clave', r.wrong);
    t.check('formato incorrecto', r.short.reason === 'formato');
    t.check('beta: todo incluido sin clave', r.pro === true);
    // activar desde Configuración
    const a = await t.ev(`T.openSettings('data'); await new Promise((r) => setTimeout(r, 200));
      const row = document.querySelector('[data-f="license"]'); row.querySelector('input').value = '${key}'; row.querySelector('[data-a="activate"]').click();
      await new Promise((r) => setTimeout(r, 300)); return { txt: row.querySelector('.st-sub').textContent, saved: T.prefs.licenseKey };`);
    t.check('se activa desde Configuración y se guarda', a.saved === key && /Activado/.test(a.txt), a);
    // va dentro de la copia y se restaura en otro equipo (perfil nuevo)
    await t.ev(`window.__blobs = []; await T.exportBackup(); window.__zip = window.__blobs.find((b) => b.type === 'application/zip');`);
    const file = await t.saveBlob('window.__zip', 'licencia.peniwiser');
    await t.ev(`T.prefs.licenseKey = ''; localStorage.setItem('peniwiser.prefs', JSON.stringify(T.prefs));`);
    await t.reload();
    const b64 = fs.readFileSync(file).toString('base64');
    const g = await t.ev(`const L = await import('/js/license.js'); const before = L.hasLicense();
      const bytes = Uint8Array.from(atob('${b64}'), (c) => c.charCodeAt(0));
      await T.importBackup({ target: { files: [new File([bytes], 'c.peniwiser')], value: '' } });
      return { before, after: L.hasLicense(), key: T.prefs.licenseKey };`);
    t.check('restaurar la copia en otro equipo activa la clave', !g.before && g.after && g.key === key, g);
    // anulada en una versión nueva: deja de valer y se quita al arrancar
    const v = await t.ev(`const L = await import('/js/license.js'); L.REVOKED_SERIALS.add('${key.replace(/-/g, '').slice(0, 10)}');
      const r = await L.verifyKey('${key}'); await L.loadLicense(); return { reason: r.reason, has: L.hasLicense(), saved: T.prefs.licenseKey };`);
    t.check('una clave anulada deja de valer', v.reason === 'anulada' && !v.has && v.saved === '', v);
  },
};
