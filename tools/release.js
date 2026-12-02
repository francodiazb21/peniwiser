// Arma la versión de escritorio para Windows (ZIP para GitHub Releases):
//   node tools/release.js 0.1.0
//
//   release/Peniwiser/
//     Peniwiser.exe      lanzador (tools/lanzador/Peniwiser.cs): arranca el servidor y abre Edge en modo app
//     LEEME.txt
//     app/               la app y serve.js, tal como están en el último commit (git archive: nada sin commitear)
//     runtime/node.exe   el Node de este equipo, para que no haga falta instalarlo
//   release/Peniwiser-<versión>-windows-x64.zip
//
// El origen sigue siendo http://127.0.0.1:5317: las notas del navegador son las mismas que con Peniwiser.vbs.
'use strict';
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const version = process.argv[2] || '0.1.0';
if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version)) { console.error('Versión no válida: ' + version); process.exit(1); }
const REL = path.join(ROOT, 'release');
const OUT = path.join(REL, 'Peniwiser');
const ZIP = path.join(REL, `Peniwiser-${version}-windows-x64.zip`);
const APP_FILES = ['index.html', 'manifest.webmanifest', 'sw.js', 'serve.js', 'LICENSE', 'THIRD-PARTY-NOTICES.md', 'css', 'icons', 'js', 'integraciones'];
const TAR = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'); // bsdtar: sabe hacer ZIP
const CSC = path.join(process.env.SystemRoot || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
const run = (cmd, args, opts) => execFileSync(cmd, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'], ...opts });

if (run('git', ['status', '--porcelain', '--', ...APP_FILES]).toString().trim())
  console.warn('Aviso: hay cambios sin commitear en la app: el paquete lleva lo del último commit, no esos cambios.');
const commit = run('git', ['rev-parse', '--short', 'HEAD']).toString().trim();

fs.rmSync(OUT, { recursive: true, force: true });
fs.rmSync(ZIP, { force: true });
fs.mkdirSync(path.join(OUT, 'app'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'runtime'), { recursive: true });

// 1. la app, desde el último commit
const tarFile = path.join(REL, 'app.tar');
run('git', ['archive', '--format=tar', '-o', tarFile, 'HEAD', ...APP_FILES]);
run(TAR, ['-xf', tarFile, '-C', path.join(OUT, 'app')]);
fs.rmSync(tarFile);

// 2. Node (el que ejecuta este script) y su licencia
const nodeDir = path.dirname(process.execPath);
if (process.arch !== 'x64') { console.error('Hace falta Node de 64 bits (x64) para el paquete windows-x64.'); process.exit(1); }
fs.copyFileSync(process.execPath, path.join(OUT, 'runtime', 'node.exe'));
if (fs.existsSync(path.join(nodeDir, 'LICENSE'))) fs.copyFileSync(path.join(nodeDir, 'LICENSE'), path.join(OUT, 'runtime', 'LICENSE-node.txt'));

// 3. el lanzador, con el icono de Peniwiser y sin consola
run(CSC, ['/nologo', '/target:winexe', '/optimize', '/codepage:65001', '/platform:anycpu',
  `/win32icon:${path.join(ROOT, 'icons', 'icon.ico')}`, `/out:${path.join(OUT, 'Peniwiser.exe')}`,
  '/r:System.dll', '/r:System.Drawing.dll', '/r:System.Windows.Forms.dll',
  path.join(__dirname, 'lanzador', 'Peniwiser.cs'), path.join(__dirname, 'lanzador', 'Ventana.cs')], { stdio: 'inherit' });

// 4. LEEME.txt (CRLF para el Bloc de notas)
const leeme = fs.readFileSync(path.join(__dirname, 'lanzador', 'LEEME.txt'), 'utf8')
  .replace(/\{\{version\}\}/g, version).replace(/\{\{node\}\}/g, process.version).replace(/\r?\n/g, '\r\n');
fs.writeFileSync(path.join(OUT, 'LEEME.txt'), '\ufeff' + leeme);

// comprobaciones, como tools/dist.js
const read = (rel) => fs.readFileSync(path.join(OUT, 'app', rel), 'utf8');
if (!/DROPBOX_APP_KEY = '[^']+'/.test(read('js/dropbox.js'))) console.warn('Aviso: DROPBOX_APP_KEY está vacía: esta versión no ofrecerá Dropbox.');
if (/PRO_ENFORCED = false/.test(read('js/license.js'))) console.warn('Aviso: PRO_ENFORCED = false (beta: todo incluido).');
for (const p of ['tools', 'tests', 'PENDIENTES.md']) if (fs.existsSync(path.join(OUT, 'app', p))) { console.error('No debería ir en el paquete: ' + p); process.exit(1); }

// 5. ZIP con la carpeta Peniwiser dentro
run(TAR, ['-a', '-cf', ZIP, '-C', REL, 'Peniwiser']);

// 6. instalador: un solo .exe con el ZIP dentro (tools/lanzador/Instalador.cs)
const SETUP = path.join(REL, `Peniwiser-Setup-${version}.exe`);
const verCs = path.join(REL, 'Version.cs');
fs.writeFileSync(verCs, `static class Version { public const string VERSION = "${version}"; }\n`);
fs.rmSync(SETUP, { force: true });
run(CSC, ['/nologo', '/target:winexe', '/optimize', '/codepage:65001', '/platform:anycpu',
  `/win32icon:${path.join(ROOT, 'icons', 'icon.ico')}`, `/out:${SETUP}`, `/resource:${ZIP},peniwiser.zip`,
  '/r:System.dll', '/r:System.Drawing.dll', '/r:System.Windows.Forms.dll', '/r:System.IO.Compression.dll', '/r:System.IO.Compression.FileSystem.dll',
  path.join(__dirname, 'lanzador', 'Instalador.cs'), verCs], { stdio: 'inherit' });
fs.rmSync(verCs);

console.log(`Peniwiser ${version} (commit ${commit}, Node ${process.version})`);
for (const f of [SETUP, ZIP]) {
  const sha = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  console.log(`${path.relative(ROOT, f)}: ${(fs.statSync(f).size / 1048576).toFixed(1)} MB  SHA-256 ${sha}`);
}
