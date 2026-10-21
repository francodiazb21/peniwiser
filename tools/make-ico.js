// Empaqueta icons/icon-256.png como icons/icon.ico (ICO con PNG embebido).
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', 'icons');
const png = fs.readFileSync(path.join(dir, 'icon-256.png'));
const h = Buffer.alloc(22);
h.writeUInt16LE(1, 2);   // tipo: icono
h.writeUInt16LE(1, 4);   // 1 imagen
h.writeUInt16LE(1, 10);  // planos
h.writeUInt16LE(32, 12); // bits por píxel
h.writeUInt32LE(png.length, 14);
h.writeUInt32LE(22, 18);
fs.writeFileSync(path.join(dir, 'icon.ico'), Buffer.concat([h, png]));
console.log('icon.ico listo');
