// Pruebas automáticas de Peniwiser con Edge headless, sin instalar nada (Node 22+ por el WebSocket nativo).
//
//   node tests/run.js                 todas las pruebas rápidas
//   node tests/run.js lazo buscar     solo esas (por nombre de archivo, sin .test.js)
//   node tests/run.js --todas         también las lentas (esfuerzo, voz: descargan el modelo de Whisper)
//   node tests/run.js --ventana       en una ventana visible (para medir fluidez de verdad)
//   node tests/run.js --chrome        con Google Chrome en lugar de Edge
//
// Cada prueba usa un perfil de Edge nuevo y un puerto propio (5390), así que no toca las notas
// del usuario ni el servidor del 5317. Las capturas quedan en tests/out/.
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');
const PORT = 5390, DBG = 9390;
const args = process.argv.slice(2);
const CHROME = args.includes('--chrome');
const EDGE = (CHROME ? [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  path.join(process.env.LOCALAPPDATA || '', 'Google/Chrome/Application/chrome.exe'),
] : [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
]).find((p) => fs.existsSync(p));
const WINDOW = args.includes('--ventana');
const ALL = args.includes('--todas');
const only = args.filter((a) => !a.startsWith('--'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function openEdge(name, extraArgs = [], keep = null) {
  // `keep`: perfil fijo que no se borra (p. ej. para no volver a descargar el modelo de voz)
  const profile = path.join(OUT, 'perfiles', keep || name + '-' + Date.now());
  const edge = spawn(EDGE, [
    ...(WINDOW ? ['--window-size=1280,800'] : ['--headless=new']),
    `--remote-debugging-port=${DBG}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    ...extraArgs, 'about:blank',
  ], { stdio: 'ignore' });
  let tabs;
  for (let i = 0; i < 40; i++) {
    await wait(250);
    try { tabs = await (await fetch(`http://127.0.0.1:${DBG}/json`)).json(); if (tabs.some((t) => t.type === 'page')) break; } catch { /* aún arrancando */ }
  }
  const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  let id = 0;
  const pend = new Map(), errors = [];
  ws.addEventListener('message', (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); }
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception ? d.params.exceptionDetails.exception.description : d.params.exceptionDetails.text);
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const close = async () => {
    try { ws.close(); } catch { /* ya cerrado */ }
    edge.kill();
    await wait(600);
    if (!keep) try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* Edge aún lo usa */ }
  };
  return { send, close, errors };
}

/** Utilidades que recibe cada prueba. */
function helpers(b, name, results) {
  const t = {
    send: b.send, wait, OUT, ROOT, PORT, WINDOW, DATOS: path.join(OUT, 'datos'),
    /** Evalúa código asíncrono en la página y devuelve su valor. */
    async ev(expr) {
      const r = await b.send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true });
      if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception ? r.result.exceptionDetails.exception.description : JSON.stringify(r.result.exceptionDetails));
      return r.result.result.value;
    },
    check(label, ok, info) {
      results.push({ name, label, ok: !!ok });
      console.log(`  ${ok ? 'ok  ' : 'FALLA'} ${label}${!ok && info !== undefined ? '  → ' + JSON.stringify(info).slice(0, 400) : ''}`);
    },
    async shot(file) {
      const r = await b.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(OUT, file), Buffer.from(r.result.data, 'base64'));
    },
    /** Abre Peniwiser con el gancho de pruebas (window.T) y, opcionalmente, código previo. */
    async open(before = '') {
      await b.send('Runtime.enable'); await b.send('Page.enable');
      if (!WINDOW) await b.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
      await b.send('Page.addScriptToEvaluateOnNewDocument', {
        source: `window.peniwiserTest = (api) => { window.T = api; }; window.__blobs = [];
          { const oc = URL.createObjectURL; URL.createObjectURL = (x) => { window.__blobs.push(x); return oc(x); }; }
          ${before}`,
      });
      await b.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
      await t.until('window.T && T.note');
    },
    async reload() { await b.send('Page.reload'); await wait(300); await t.until('window.T && T.note'); },
    async until(cond, ms = 15000) {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) { try { if (await t.ev(`return !!(${cond});`)) return; } catch { /* aún cargando */ } await wait(100); }
      throw new Error('tiempo agotado esperando: ' + cond);
    },
    /** Trazo con lápiz simulado por puntos de pantalla; `hold` ms quieto al final, `after` puntos tras la espera. */
    async pen(pts, { hold = 0, after = [], force = 0.6 } = {}) {
      const base = { pointerType: 'pen', force };
      await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pts[0][0], y: pts[0][1], ...base, button: 'none' });
      await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pts[0][0], y: pts[0][1], button: 'left', clickCount: 1, buttons: 1, ...base });
      for (const [x, y] of pts.slice(1)) await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1, ...base });
      let [x, y] = pts[pts.length - 1];
      for (let k = 0; k < hold; k += 100) { await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + (k % 200 ? 1 : 0), y, button: 'left', buttons: 1, ...base }); await wait(100); }
      for (const p of after) { [x, y] = p; await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1, ...base }); }
      await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1, buttons: 0, ...base });
      await wait(60);
    },
    line: (x0, y0, x1, y1, n = 12) => Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]),
    circle: (cx, cy, r, n = 40) => Array.from({ length: n + 1 }, (_, i) => [cx + r * Math.cos((i / n) * 6.283), cy + r * Math.sin((i / n) * 6.283)]),
    /** Sale de la página como texto base64 (Blob → archivo en tests/out). */
    async saveBlob(expr, file) {
      const b64 = await t.ev(`const b = await (${expr}); const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s);`);
      fs.writeFileSync(path.join(OUT, file), Buffer.from(b64, 'base64'));
      return path.join(OUT, file);
    },
  };
  return t;
}

(async () => {
  if (!EDGE) { console.error(CHROME ? 'No se encontró Google Chrome' : 'No se encontró Microsoft Edge'); process.exit(2); }
  console.log('Navegador: ' + EDGE);
  fs.mkdirSync(path.join(OUT, 'perfiles'), { recursive: true });
  const files = fs.readdirSync(__dirname).filter((f) => f.endsWith('.test.js')).sort();
  const tests = files.map((f) => ({ file: f, name: f.replace('.test.js', ''), ...require(path.join(__dirname, f)) }))
    .filter((x) => (only.length ? only.includes(x.name) : ALL || !x.slow));
  // la copia automática de las pruebas va aparte (nunca a la de verdad, %LOCALAPPDATA%\Peniwiser\notas) y se vacía en cada prueba
  const DATOS = path.join(OUT, 'datos');
  const srv = spawn(process.execPath, [path.join(ROOT, 'serve.js'), String(PORT)], { stdio: 'ignore', env: { ...process.env, PENIWISER_DATOS: DATOS } });
  await wait(600);
  const results = [];
  const t0 = Date.now();
  for (const test of tests) {
    console.log(`\n${test.name} — ${test.title}`);
    fs.rmSync(DATOS, { recursive: true, force: true });
    const b = await openEdge(test.name, test.edgeArgs || [], test.keepProfile);
    try {
      await test.run(helpers(b, test.name, results));
      for (const e of b.errors) { results.push({ name: test.name, label: 'error en la página', ok: false }); console.log('  FALLA error en la página: ' + String(e).split('\n')[0]); }
    } catch (e) {
      results.push({ name: test.name, label: 'la prueba terminó con un error', ok: false });
      console.log('  FALLA ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e));
      for (const x of b.errors) console.log('    error en la página: ' + String(x).split('\n').slice(0, 2).join(' | '));
    } finally { await b.close(); }
  }
  srv.kill();
  const bad = results.filter((r) => !r.ok);
  console.log(`\n${results.length - bad.length}/${results.length} comprobaciones correctas en ${Math.round((Date.now() - t0) / 1000)} s`);
  if (bad.length) { console.log('Fallaron:'); for (const r of bad) console.log(`  ${r.name}: ${r.label}`); }
  process.exit(bad.length ? 1 : 0);
})();
