// Prepara la carpeta dist/ con lo que se publica, y nada más.
//   node tools/dist.js
// Fuera quedan tools/ (keygen y claves), tests/, PENDIENTES.md, el servidor local y el acceso directo.
// Después se sube dist/ a Cloudflare Pages o Netlify (las cabeceras van en dist/_headers).
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'dist');
const PUBLIC = ['index.html', 'manifest.webmanifest', 'sw.js', '_headers', 'LICENSE', 'THIRD-PARTY-NOTICES.md', 'css', 'icons', 'js'];

fs.rmSync(OUT, { recursive: true, force: true });
let files = 0, bytes = 0;
function copy(rel) {
  const src = path.join(ROOT, rel), dst = path.join(OUT, rel);
  if (fs.statSync(src).isDirectory()) { for (const f of fs.readdirSync(src)) copy(path.join(rel, f)); return; }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  files++; bytes += fs.statSync(src).size;
}
for (const p of PUBLIC) copy(p);
// comprobaciones: nada privado y ninguna clave de Dropbox de pruebas
const lic = fs.readFileSync(path.join(OUT, 'js', 'dropbox.js'), 'utf8');
if (!/DROPBOX_APP_KEY = '[^']+'/.test(lic)) console.warn('Aviso: DROPBOX_APP_KEY está vacía: la versión publicada no ofrecerá Dropbox.');
if (/PRO_ENFORCED = false/.test(fs.readFileSync(path.join(OUT, 'js', 'license.js'), 'utf8'))) console.warn('Aviso: PRO_ENFORCED = false (beta: todo incluido).');
console.log(`dist/: ${files} archivos, ${(bytes / 1048576).toFixed(1)} MB`);
