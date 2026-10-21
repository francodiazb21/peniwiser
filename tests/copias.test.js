// Copia de seguridad .peniwiser (zip) y restauración, también de copias .json antiguas.
const fs = require('fs');
module.exports = {
  title: 'copia de seguridad y restauración',
  async run(t) {
    await t.open();
    const r = await t.ev(`
      const S = T.Store, out = {};
      const aud = new Blob([new Uint8Array(300000).map((_, i) => i * 7)], { type: 'audio/webm;codecs=opus' });
      const img = new Blob([new Uint8Array(5000).map((_, i) => i)], { type: 'image/png' });
      const meta = { id: 'n1test', name: 'Prueba ñ', created: 1, updated: Date.now(), thumb: null };
      const data = { id: 'n1test', layers: [{ id: 'L', name: 'Capa', visible: true, opacity: 1, strokes: [] }], texts: [{ id: 'a1', kind: 'audio', x: 0, y: 0 }, { id: 't1', text: 'hola ünicode', x: 1, y: 2 }], images: [{ id: 'i1', x: 0, y: 0, w: 10, h: 10 }], view: { x: 0, y: 0, scale: 1 } };
      await S.put(meta, data);
      await S.putAudio({ id: 'a1', noteId: 'n1test', blob: aud });
      await S.putAudio({ id: 'i1', noteId: 'n1test', blob: img });
      await S.putAudio({ id: 'zz', noteId: 'n1test', blob: new Blob(['x'], { type: 'image/png' }) }); // sin usar: no va en la copia
      window.__blobs = [];
      await T.exportBackup();
      const zip = window.__blobs.find((b) => b.type === 'application/zip');
      window.__zip = zip;
      out.lastBackup = !!T.prefs.lastBackup;
      await T.importBackup({ target: { files: [new File([zip], 'c.peniwiser')], value: '' } });
      const dup = (await S.allMeta()).find((m) => m.name === 'Prueba ñ (restaurada)');
      out.dup = !!dup;
      const dd = await S.getData(dup.id);
      out.text = dd.texts.find((x) => !x.kind).text;
      const media = await S.audioOfNote(dup.id);
      out.media = media.length;
      const a2 = media.find((m) => m.id === dd.texts.find((x) => x.kind === 'audio').id);
      const ab = new Uint8Array(await a2.blob.arrayBuffer()), ob = new Uint8Array(await aud.arrayBuffer());
      out.audioSame = ab.length === ob.length && ab.every((v, i) => v === ob[i]);
      const fr = (b) => new Promise((res) => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(b); });
      const old = { app: 'peniwiser', version: 2, exported: 1, notes: [{ meta: { ...meta, id: 'old1', name: 'Antigua' }, data: { ...data, id: 'old1', texts: [{ id: 'oa', kind: 'audio' }], images: [] }, audio: [{ id: 'oa', data: await fr(img) }] }] };
      await T.importBackup({ target: { files: [new File([JSON.stringify(old)], 'v.json')], value: '' } });
      const oa = await S.getAudio('oa');
      out.oldOk = !!(await S.getMeta('old1')) && oa && oa.blob.size === img.size;
      const n0 = (await S.allMeta()).length;
      await T.importBackup({ target: { files: [new File(['PK\\x03\\x04basura'], 'x.peniwiser')], value: '' } });
      out.badIgnored = (await S.allMeta()).length === n0;
      return out;`);
    t.check('la copia marca la fecha de la última', r.lastBackup);
    t.check('restaurar sobre una nota existente la duplica', r.dup && r.text === 'hola ünicode', r);
    t.check('los audios salen idénticos y sin los que sobran', r.audioSame && r.media === 2, r);
    t.check('lee las copias .json antiguas', r.oldOk);
    t.check('un archivo inválido no restaura nada', r.badIgnored);
    // el zip lo abre otra herramienta: comprobar el directorio central y los CRC desde Node
    const file = await t.saveBlob('window.__zip', 'copia.peniwiser');
    const buf = fs.readFileSync(file);
    const eo = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    const count = buf.readUInt16LE(eo + 10), cdOff = buf.readUInt32LE(eo + 16);
    const names = [];
    const zlib = require('zlib');
    let crcOk = true;
    for (let i = 0, p = cdOff; i < count; i++) {
      const method = buf.readUInt16LE(p + 10), crc = buf.readUInt32LE(p + 16), cs = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), off = buf.readUInt32LE(p + 42);
      const name = buf.toString('utf8', p + 46, p + 46 + nl);
      names.push(name);
      const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
      let data = buf.subarray(start, start + cs);
      if (method === 8) data = zlib.inflateRawSync(data);
      if ((zlib.crc32 ? zlib.crc32(data) : crc) !== crc) crcOk = false;
      p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
    }
    t.check('zip válido: estructura y CRC', crcOk && names.includes('index.json') && names.includes('n1test/nota.json') && names.includes('n1test/media/a1.webm'), names);
    // recordatorio de copia
    await t.ev(`T.prefs.lastBackup = Date.now() - 10 * 86400000; T.prefs.backupSnooze = 0; localStorage.setItem('peniwiser.prefs', JSON.stringify(T.prefs));`);
    await t.reload();
    await t.wait(300);
    const rem = await t.ev(`const e = document.querySelector('#backupReminder'); return e.hidden ? '' : e.innerText;`);
    t.check('recordatorio si la última copia es vieja', /hace 10 días/.test(rem), rem);
  },
};
