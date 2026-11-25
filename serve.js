// Servidor local mínimo para Peniwiser (sin dependencias).
// Uso: node serve.js [puerto]
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const PORT = Number(process.argv[2]) || 5317;
// huella de este archivo: si cambia, una instancia nueva sustituye a la que siga abierta
const VERSION = crypto.createHash('sha1').update(fs.readFileSync(__filename)).digest('hex').slice(0, 12);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

// Integraciones: las ventanas abiertas de Peniwiser escuchan /__peniwiser/eventos; el manejador del enlace peniwiser:
// (integraciones/peniwiser-enlace.ps1) envía la petición a /__peniwiser/abrir y, si nadie la recibe, abre una ventana nueva.
const listeners = new Set();
setInterval(() => { for (const l of listeners) l.write(': ping\n\n'); }, 25000).unref();

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/__peniwiser') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end(VERSION); return; }
  if (p === '/__peniwiser/eventos') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    res.write(': hola\n\n');
    listeners.add(res);
    req.on('close', () => listeners.delete(res));
    return;
  }
  // la cabecera propia impide que otra web lo envíe desde el navegador (exigiría CORS)
  if (p === '/__peniwiser/abrir' && req.method === 'POST' && req.headers['x-peniwiser'] === '1') {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (c) => { body += c; if (body.length > 8192) req.destroy(); });
    req.on('end', () => {
      const msg = body.replace(/[\r\n]/g, '');
      for (const l of listeners) l.write(`data: ${msg}\n\n`);
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end(String(listeners.size)); // cuántas ventanas la recibieron
    });
    return;
  }
  // la cabecera propia impide que otra web la envíe desde el navegador (exigiría CORS)
  if (p === '/__peniwiser/quit' && req.method === 'POST' && req.headers['x-peniwiser'] === '1') {
    res.end('ok');
    for (const l of listeners) l.end(); // las ventanas se reconectan solas a la instancia nueva
    server.close();
    setTimeout(() => process.exit(0), 100);
    return;
  }
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT + path.sep) || p.includes('/tools/') || p.includes('/integraciones/')) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); res.end('No encontrado'); return; }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      // aislamiento entre orígenes: permite que la transcripción local use varios núcleos
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    });
    res.end(buf);
  });
});

let retried = false;
server.on('error', async (e) => {
  if (e.code !== 'EADDRINUSE') throw e;
  // Ya hay una instancia: si es de esta misma versión, no hace falta otra.
  if (retried) process.exit(0);
  retried = true;
  try {
    const base = `http://127.0.0.1:${PORT}/__peniwiser`;
    const r = await fetch(base);
    if (r.ok && (await r.text()) === VERSION) process.exit(0);
    await fetch(base + '/quit', { method: 'POST', headers: { 'X-Peniwiser': '1' } });
    await new Promise((ok) => setTimeout(ok, 400));
    server.listen(PORT, '127.0.0.1');
  } catch {
    process.exit(0);
  }
});
server.on('listening', () => console.log(`Peniwiser ${VERSION} en http://127.0.0.1:${PORT}`));
server.listen(PORT, '127.0.0.1');
