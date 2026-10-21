// Genera claves de Peniwiser Pro (solo en tu equipo; nunca se publica: serve.js bloquea /tools/).
//
//   node tools/keygen.js 10                       10 claves nuevas, sin destinatario
//   node tools/keygen.js 1 "Ana <ana@correo.com>"  una clave para alguien
//   node tools/keygen.js --entregar SERIE "Ana <ana@correo.com>"
//   node tools/keygen.js --anular SERIE            la marca como anulada y lista las series para la app
//   node tools/keygen.js --comprobar 1234-5678-9012-3456
//
// Lleva el registro en tools/claves.csv (en .gitignore): serie;clave;creada;destinatario;estado
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'js', 'license.js'), 'utf8');
const SECRET = /LICENSE_SECRET = '([0-9a-f]+)'/.exec(SRC)[1];
const CSV = path.join(__dirname, 'claves.csv');

// mismo cálculo que checkDigits() en js/license.js
function checkDigits(serial) {
  const mac = crypto.createHmac('sha256', SECRET).update(serial).digest();
  let n = 0n;
  for (const b of mac.subarray(0, 8)) n = (n << 8n) | BigInt(b);
  return String(n % 1000000n).padStart(6, '0');
}
const format = (d) => d.replace(/(\d{4})(?=\d)/g, '$1-');
function read() {
  if (!fs.existsSync(CSV)) return [];
  return fs.readFileSync(CSV, 'utf8').split(/\r?\n/).slice(1).filter(Boolean).map((l) => {
    const [serie, clave, creada, destinatario, estado] = l.split(';');
    return { serie, clave, creada, destinatario, estado };
  });
}
function write(rows) {
  fs.writeFileSync(CSV, 'serie;clave;creada;destinatario;estado\n' + rows.map((r) => [r.serie, r.clave, r.creada, r.destinatario || '', r.estado].join(';')).join('\n') + '\n');
}
const args = process.argv.slice(2);
const rows = read();

if (args[0] === '--comprobar') {
  const d = String(args[1] || '').replace(/[\s-]/g, '');
  const ok = /^\d{16}$/.test(d) && checkDigits(d.slice(0, 10)) === d.slice(10);
  const r = rows.find((x) => x.serie === d.slice(0, 10));
  console.log(ok ? 'Clave válida' : 'Clave NO válida', r ? `· ${r.estado} · ${r.destinatario || 'sin entregar'}` : '· no está en claves.csv');
} else if (args[0] === '--anular' || args[0] === '--entregar') {
  const r = rows.find((x) => x.serie === args[1]);
  if (!r) { console.error('No existe la serie ' + args[1]); process.exit(1); }
  if (args[0] === '--anular') r.estado = 'anulada';
  else { r.destinatario = args[2] || ''; r.estado = 'entregada'; }
  write(rows);
  console.log(`${r.serie}: ${r.estado}`);
  const revoked = rows.filter((x) => x.estado === 'anulada').map((x) => `'${x.serie}'`);
  if (revoked.length) console.log(`\nPega esto en js/license.js:\nexport const REVOKED_SERIALS = new Set([${revoked.join(', ')}]);`);
} else {
  const n = Math.max(1, Number(args[0]) || 1), who = args[1] || '';
  const used = new Set(rows.map((r) => r.serie));
  for (let i = 0; i < n; i++) {
    let serial;
    do { serial = String(crypto.randomInt(1e9, 1e10)); } while (used.has(serial)); // 10 dígitos, sin ceros delante
    used.add(serial);
    const clave = format(serial + checkDigits(serial));
    rows.push({ serie: serial, clave, creada: new Date().toISOString().slice(0, 10), destinatario: who, estado: who ? 'entregada' : 'nueva' });
    console.log(clave);
  }
  write(rows);
  console.log(`\n${n} clave(s) guardada(s) en tools/claves.csv`);
}
