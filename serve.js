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

/*
 * Copia automática en el disco (fuera del navegador). Las notas viven en IndexedDB, que el navegador puede borrar
 * (borrar datos de navegación, limpiezas, falta de espacio). Por eso cada nota guardada se escribe también aquí,
 * con el mismo formato que la carpeta sincronizada, y al abrir Peniwiser se recupera lo que falte (js/autocopia.js).
 *   <DATOS>/<id>/nota.json, <id>/media/<id>.<ext>
 *   <DATOS>/_historial/<id>/<día>/          cómo quedó la nota cada día que se editó (los últimos HIST_KEEP)
 *   <DATOS>/_historial/<id>/<día_hora>-antes-de-vaciar/   antes de que una nota con contenido se quede vacía
 *   <DATOS>/_papelera/<id>/                  notas borradas (se quitan a los PAPELERA_DIAS)
 *   <DATOS>/_ajustes.json                    { carpeta: nombre de la carpeta sincronizada }
 * Fuera de la carpeta del programa: desinstalar o actualizar Peniwiser no la toca.
 */
const DATOS = process.env.PENIWISER_DATOS || path.join(process.env.LOCALAPPDATA || path.join(require('os').homedir(), '.local', 'share'), 'Peniwiser', 'notas');
const HIST_KEEP = 14, PAPELERA_DIAS = 60;
const NOTE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{3,39}$/, MEDIA_FILE = /^[A-Za-z0-9_-]{1,60}\.[a-z0-9]{1,5}$/;
const pad = (n) => String(n).padStart(2, '0');
const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const isBlank = (data) => !data || (!(data.texts || []).length && !(data.images || []).length && (data.layers || []).every((l) => !(l.strokes || []).length));
const mediaOf = (data) => new Set([...(data.texts || []).filter((t) => t && t.kind === 'audio').map((t) => t.id), ...(data.images || []).map((im) => im && im.id)]);
const infoCache = new Map(); // id → { mtime, info }: no volver a leer una nota de 13 MB si no ha cambiado

function writeAtomic(file, buf) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, file); // sustituye entero: nunca queda un archivo a medias
}
/** Guarda la versión actual de la nota en el historial (los medios, como enlaces duros: no ocupan más). */
function snapshot(id, name) {
  const src = path.join(DATOS, id), dst = path.join(DATOS, '_historial', id, name);
  if (fs.existsSync(dst) || !fs.existsSync(path.join(src, 'nota.json'))) return;
  fs.mkdirSync(dst, { recursive: true });
  fs.copyFileSync(path.join(src, 'nota.json'), path.join(dst, 'nota.json'));
  const md = path.join(src, 'media');
  if (fs.existsSync(md)) {
    fs.mkdirSync(path.join(dst, 'media'), { recursive: true });
    for (const f of fs.readdirSync(md)) {
      try { fs.linkSync(path.join(md, f), path.join(dst, 'media', f)); } catch { fs.copyFileSync(path.join(md, f), path.join(dst, 'media', f)); }
    }
  }
  const all = fs.readdirSync(path.join(DATOS, '_historial', id)).sort();
  for (const old of all.slice(0, Math.max(0, all.length - HIST_KEEP))) fs.rmSync(path.join(DATOS, '_historial', id, old), { recursive: true, force: true });
}
function noteInfo(id) {
  const file = path.join(DATOS, id, 'nota.json');
  const st = fs.statSync(file), c = infoCache.get(id);
  if (c && c.mtime === st.mtimeMs) return c.info;
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  let media = [];
  try { media = fs.readdirSync(path.join(DATOS, id, 'media')); } catch {}
  const info = { id, name: doc.meta.name, updated: doc.meta.updated, blank: isBlank(doc.data), media };
  infoCache.set(id, { mtime: st.mtimeMs, info });
  return info;
}
function readAll(req, limit, done) {
  const parts = []; let size = 0;
  req.on('data', (c) => { size += c.length; if (size > limit) req.destroy(); else parts.push(c); });
  req.on('end', () => done(Buffer.concat(parts)));
}
function pruneTrash() {
  const dir = path.join(DATOS, '_papelera');
  try {
    for (const f of fs.readdirSync(dir)) {
      const p = path.join(dir, f);
      if (Date.now() - fs.statSync(p).mtimeMs > PAPELERA_DIAS * 86400000) fs.rmSync(p, { recursive: true, force: true });
    }
  } catch {}
}
pruneTrash();

/** /__peniwiser/respaldo[/<id>[/media/<archivo>]]: devuelve true si era una petición de la copia automática. */
function autocopia(req, res, p) {
  if (!p.startsWith('/__peniwiser/respaldo')) return false;
  const send = (code, body, type = 'text/plain; charset=utf-8') => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };
  // la cabecera propia impide que otra web la use desde el navegador (exigiría CORS)
  if (req.headers['x-peniwiser'] !== '1') { send(403, ''); return true; }
  const parts = p.slice('/__peniwiser/respaldo'.length).split('/').filter(Boolean);
  const m = req.method;
  try {
    if (!parts.length && m === 'GET') {
      const notes = [];
      let ajustes = {};
      try { ajustes = JSON.parse(fs.readFileSync(path.join(DATOS, '_ajustes.json'), 'utf8')); } catch {}
      let dirs = [];
      try { dirs = fs.readdirSync(DATOS).filter((d) => NOTE_ID.test(d)); } catch {}
      for (const id of dirs) { try { notes.push(noteInfo(id)); } catch {} } // una nota a medias o dañada no impide leer el resto
      send(200, JSON.stringify({ dir: DATOS, notes, ajustes }), 'application/json');
      return true;
    }
    if (parts[0] === '_ajustes' && parts.length === 1 && m === 'PUT') {
      readAll(req, 65536, (buf) => {
        try { JSON.parse(buf); writeAtomic(path.join(DATOS, '_ajustes.json'), buf); send(200, 'ok'); } catch { send(400, 'ajustes no válidos'); }
      });
      return true;
    }
    if (parts[0] === '_abrir' && parts.length === 1 && m === 'POST') {
      fs.mkdirSync(DATOS, { recursive: true });
      if (process.platform === 'win32') require('child_process').spawn('explorer.exe', [DATOS], { detached: true, stdio: 'ignore' }).unref();
      send(200, 'ok');
      return true;
    }
    const id = parts[0];
    if (!NOTE_ID.test(id)) { send(400, 'id no válido'); return true; }
    const dir = path.join(DATOS, id);
    if (parts.length === 1) {
      if (m === 'GET') {
        const f = path.join(dir, 'nota.json');
        if (!fs.existsSync(f)) { send(404, ''); return true; }
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        fs.createReadStream(f).pipe(res);
        return true;
      }
      if (m === 'PUT') {
        readAll(req, 1 << 30, (buf) => {
          let doc;
          try { doc = JSON.parse(buf); } catch { send(400, 'json no válido'); return; }
          if (!doc || doc.app !== 'peniwiser' || !doc.meta || doc.meta.id !== id || !doc.data) { send(400, 'nota no válida'); return; }
          const file = path.join(dir, 'nota.json');
          try {
            if (fs.existsSync(file)) {
              const now = new Date(), prev = fs.statSync(file).mtime;
              // un día nuevo de edición: guardar cómo quedó el anterior
              if (dayOf(prev) !== dayOf(now)) snapshot(id, dayOf(prev));
              // una nota con contenido que se queda vacía: guardarla antes, por si no era lo que se quería
              if (isBlank(doc.data)) {
                let old = null;
                try { old = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
                if (old && !isBlank(old.data)) snapshot(id, `${dayOf(now)}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}-antes-de-vaciar`);
              }
            }
            writeAtomic(file, buf);
            // medios que la nota ya no usa (siguen en el historial si estaban en una versión anterior)
            const keep = mediaOf(doc.data), md = path.join(dir, 'media');
            if (fs.existsSync(md)) for (const f of fs.readdirSync(md)) if (!keep.has(f.replace(/\.[^.]*$/, ''))) fs.rmSync(path.join(md, f), { force: true });
            send(200, 'ok');
          } catch (e) { console.error('copia automática', e); send(500, 'no se pudo guardar'); }
        });
        return true;
      }
      if (m === 'DELETE') {
        if (fs.existsSync(dir)) {
          const dst = path.join(DATOS, '_papelera', id);
          fs.rmSync(dst, { recursive: true, force: true });
          fs.mkdirSync(path.dirname(dst), { recursive: true });
          fs.renameSync(dir, dst);
          const t = new Date(); fs.utimesSync(dst, t, t); // la papelera cuenta desde el borrado
          infoCache.delete(id);
        }
        send(200, 'ok');
        return true;
      }
    }
    if (parts.length === 3 && parts[1] === 'media' && MEDIA_FILE.test(parts[2])) {
      const f = path.join(dir, 'media', parts[2]);
      if (m === 'GET') {
        if (!fs.existsSync(f)) { send(404, ''); return true; }
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' });
        fs.createReadStream(f).pipe(res);
        return true;
      }
      if (m === 'PUT') {
        readAll(req, 1 << 30, (buf) => {
          try { if (!fs.existsSync(f)) writeAtomic(f, buf); send(200, 'ok'); } // los medios no cambian nunca
          catch (e) { console.error('copia automática', e); send(500, 'no se pudo guardar'); }
        });
        return true;
      }
    }
    send(404, '');
  } catch (e) { console.error('copia automática', e); send(500, 'error'); }
  return true;
}

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (autocopia(req, res, p)) return;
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
