// Dropbox por API contra un Dropbox simulado (fetch interceptado en la página, estado en localStorage
// para que sobreviva a las recargas). Cubre la conexión OAuth, la primera subida, cambios en los dos
// sentidos con el cursor, conflictos por revisión, token caducado, límite de peticiones y sin conexión.
const MOCK = `
(() => {
  const KEY = 'mockdbx';
  const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') || { files: {}, log: [], seq: 0, rev: 0, calls: [], tokens: { access: null, refresh: 'R1' }, refreshes: 0, revoked: false };
  const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));
  const iso = () => new Date(Math.floor(Date.now() / 1000) * 1000).toISOString().replace('.000', '');
  const md = (p, f) => ({ '.tag': 'file', name: p.split('/').pop(), path_lower: p.toLowerCase(), path_display: p, id: 'id:' + p, rev: f.rev, server_modified: f.mod, size: f.size });
  const folders = (s) => { const set = new Set(); for (const p of Object.keys(s.files)) { let q = p; while ((q = q.slice(0, q.lastIndexOf('/')))) set.add(q); } return [...set]; };
  const json = (o, status = 200, headers = {}) => new Response(o === null ? 'null' : JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', ...headers } });
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  window.MOCK = {
    state: load, save,
    async write(p, text) { const s = load(); const u = new TextEncoder().encode(text); s.files[p] = { data: b64(u), rev: 'r' + (++s.rev), mod: iso(), size: u.length }; s.log.push({ seq: ++s.seq, p, del: false }); save(s); },
    remove(p) { const s = load(); for (const k of Object.keys(s.files)) if (k === p || k.startsWith(p + '/')) { delete s.files[k]; s.log.push({ seq: ++s.seq, p: k, del: true }); } s.log.push({ seq: ++s.seq, p, del: true }); save(s); },
    read(p) { const f = load().files[p]; return f ? new TextDecoder().decode(unb64(f.data)) : null; },
    set(k, v) { const s = load(); s[k] = v; save(s); },
  };
  const real = window.fetch.bind(window);
  window.fetch = async (url, opt = {}) => {
    url = String(url);
    if (!/dropbox(api)?\\.com/.test(url)) return real(url, opt);
    const s = load();
    const ep = url.replace(/^https:\\/\\/[^/]+\\/(2\\/)?/, '');
    s.calls.push(ep); save(s);
    if (s.offline) throw new TypeError('Failed to fetch');
    if (s.rate429 > 0) { s.rate429--; save(s); return new Response('', { status: 429, headers: { 'Retry-After': '1' } }); }
    if (ep === 'oauth2/token') {
      const f = new URLSearchParams(opt.body);
      if (f.get('client_id') !== 'testkey') return json({ error: 'invalid_client' }, 400);
      if (f.get('grant_type') === 'authorization_code') {
        if (f.get('code') !== 'CODE123' || !f.get('code_verifier')) return json({ error: 'invalid_grant' }, 400);
        s.tokens.access = 'A' + (++s.refreshes); save(s); return json({ access_token: s.tokens.access, expires_in: 14400, refresh_token: 'R1', account_id: 'x' });
      }
      if (f.get('refresh_token') !== 'R1') return json({ error: 'invalid_grant' }, 400);
      s.tokens.access = 'A' + (++s.refreshes); save(s); return json({ access_token: s.tokens.access, expires_in: 14400 });
    }
    const auth = (opt.headers || {}).Authorization;
    if (s.expire || auth !== 'Bearer ' + s.tokens.access) { s.expire = false; save(s); return json({ error_summary: 'expired_access_token/' }, 401); }
    const arg = (opt.headers || {})['Dropbox-API-Arg'] ? JSON.parse(opt.headers['Dropbox-API-Arg']) : (opt.body && typeof opt.body === 'string' ? JSON.parse(opt.body) : null);
    if (ep === 'users/get_current_account') return json({ name: { display_name: 'Franco Prueba' }, email: 'f@x' });
    if (ep === 'auth/token/revoke') { s.revoked = true; save(s); return json(null); }
    if (ep === 'files/list_folder') {
      const entries = folders(s).map((p) => ({ '.tag': 'folder', name: p.split('/').pop(), path_lower: p.toLowerCase(), path_display: p })).concat(Object.entries(s.files).map(([p, f]) => md(p, f)));
      return json({ entries, cursor: 'c' + s.seq, has_more: false });
    }
    if (ep === 'files/list_folder/continue') {
      const from = Number(arg.cursor.slice(1));
      const entries = s.log.filter((x) => x.seq > from).map((x) => (x.del || !s.files[x.p] ? { '.tag': 'deleted', name: x.p.split('/').pop(), path_lower: x.p.toLowerCase(), path_display: x.p } : md(x.p, s.files[x.p])));
      return json({ entries, cursor: 'c' + s.seq, has_more: false });
    }
    if (ep === 'files/download') {
      const f = s.files[arg.path];
      if (!f) return json({ error_summary: 'path/not_found/' }, 409);
      return new Response(unb64(f.data), { status: 200, headers: { 'Dropbox-API-Result': JSON.stringify(md(arg.path, f)) } });
    }
    if (ep === 'files/upload') {
      const old = s.files[arg.path], mode = arg.mode || {};
      if (mode['.tag'] === 'add' && old) return json({ error_summary: 'path/conflict/file/' }, 409);
      if (mode['.tag'] === 'update' && (!old || old.rev !== mode.update)) return json({ error_summary: 'path/conflict/file/' }, 409);
      const u = new Uint8Array(await new Response(opt.body).arrayBuffer());
      s.files[arg.path] = { data: b64(u), rev: 'r' + (++s.rev), mod: iso(), size: u.length };
      s.log.push({ seq: ++s.seq, p: arg.path, del: false });
      s.uploads = (s.uploads || []).concat([{ path: arg.path, mode: mode['.tag'] }]);
      save(s);
      return json(md(arg.path, s.files[arg.path]));
    }
    if (ep === 'files/delete_v2') {
      const hit = Object.keys(s.files).filter((k) => k === arg.path || k.startsWith(arg.path + '/'));
      if (!hit.length) return json({ error_summary: 'path_lookup/not_found/' }, 409);
      for (const k of hit) { delete s.files[k]; s.log.push({ seq: ++s.seq, p: k, del: true }); }
      s.log.push({ seq: ++s.seq, p: arg.path, del: true }); save(s);
      return json({ metadata: { '.tag': 'folder', name: arg.path.split('/').pop(), path_lower: arg.path.toLowerCase() } });
    }
    return json({ error_summary: 'unknown/' }, 400);
  };
  localStorage.setItem('peniwiser.dropboxKey', 'testkey');
})();`;

module.exports = {
  title: 'Dropbox por API (simulado)',
  async run(t) {
    await t.open(MOCK);
    const sleep = (ms) => `await new Promise((r) => setTimeout(r, ${ms}));`;
    // botón en Configuración
    const btn = await t.ev(`T.openSettings('data'); ${sleep(200)} return !!document.querySelector('#settings [data-a="dropbox"]');`);
    t.check('Configuración ofrece «Conectar Dropbox»', btn);
    // dirección de autorización
    const u = new URL(await t.ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return (await import('/js/dropbox.js')).dropboxAuthUrl();`));
    const q = u.searchParams;
    t.check('OAuth PKCE: dirección correcta', u.origin === 'https://www.dropbox.com' && q.get('client_id') === 'testkey' && q.get('code_challenge_method') === 'S256' && q.get('code_challenge').length >= 43 && q.get('token_access_type') === 'offline' && q.get('redirect_uri') === `http://127.0.0.1:${t.PORT}/`, u.href);
    // nota local antes de conectar
    await t.pen(t.line(300, 300, 600, 340));
    const localId = await t.ev(`await T.saveNow(); return T.note.id;`);
    // Dropbox vuelve a la app con el código
    await t.send('Page.navigate', { url: `http://127.0.0.1:${t.PORT}/?code=CODE123&state=${q.get('state')}` });
    await t.until('window.T && T.note');
    await t.until(`T.folderStatus === 'ok'`, 10000);
    const c = await t.ev(`const s = MOCK.state(); return { url: location.search, files: Object.keys(s.files), dot: document.querySelector('#syncDot').className };`);
    t.check('se conecta, quita ?code de la barra y sube las notas', c.url === '' && c.files.includes(`/${localId}/nota.json`) && c.dot === 'sd-ok', c);
    const acct = await t.ev(`T.openSettings('data'); ${sleep(200)} const x = document.querySelector('#settings [data-f="folder"] .st-sub').textContent; document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return x;`);
    t.check('muestra la cuenta conectada', /Dropbox \(Franco Prueba\)/.test(acct), acct);
    // edición local → subida con la revisión conocida
    const e = await t.ev(`T.note.name = 'Local editada'; T.note.dirty = true; T.note.updated = Date.now(); await T.saveNow(); ${sleep(1600)} await T.folderFlush();
      const s = MOCK.state(); return { name: JSON.parse(MOCK.read('/${localId}/nota.json')).meta.name, mode: s.uploads.filter((x) => x.path === '/${localId}/nota.json').map((x) => x.mode) };`);
    t.check('los cambios suben con «update» y la revisión', e.name === 'Local editada' && e.mode.at(-1) === 'update', e);
    // otro equipo crea una nota: llega por el cursor (sin volver a listar todo)
    const o = await t.ev(`MOCK.set('calls', []);
      await MOCK.write('/remota1/nota.json', JSON.stringify({ app: 'peniwiser', version: 1, meta: { id: 'remota1', name: 'Del portátil', created: 1, updated: Date.now() }, data: { id: 'remota1', v: 1, layers: [{ id: 'L', name: 'Capa 1', visible: true, opacity: 1, strokes: [] }], texts: [], images: [], view: { x: 0, y: 0, scale: 1 } } }));
      await T.folderScan(); return { got: !!(await T.Store.getMeta('remota1')), calls: MOCK.state().calls };`);
    t.check('nota de otro equipo, con list_folder/continue', o.got && o.calls.includes('files/list_folder/continue') && !o.calls.includes('files/list_folder'), o);
    // audio de otro equipo y nota borrada en otro equipo
    const m = await t.ev(`
      await MOCK.write('/remota2/media/au1.webm', 'audio-falso');
      await MOCK.write('/remota2/nota.json', JSON.stringify({ app: 'peniwiser', version: 1, meta: { id: 'remota2', name: 'Con audio', created: 1, updated: Date.now() }, data: { id: 'remota2', v: 1, layers: [], texts: [{ id: 'au1', kind: 'audio', x: 0, y: 0, fs: 1, dur: 1, peaks: [] }], images: [], view: { x: 0, y: 0, scale: 1 } } }));
      await T.folderScan();
      const a = await T.Store.getAudio('au1');
      MOCK.remove('/remota1'); await MOCK.write('/_borradas/remota1', '');
      await T.folderScan();
      return { audio: a && a.blob.size, type: a && a.blob.type, gone: !(await T.Store.getMeta('remota1')) };`);
    t.check('baja los audios de otra nota', m.audio === 11 && m.type === 'audio/webm', m);
    t.check('borrada en otro equipo', m.gone, m);
    // conflicto: el otro equipo cambia la nota justo antes de que este suba la suya
    const k = await t.ev(`
      const doc = JSON.parse(MOCK.read('/${localId}/nota.json')); doc.meta.name = 'Cambiada en el portátil'; doc.meta.updated = Date.now() + 10000;
      await MOCK.write('/${localId}/nota.json', JSON.stringify(doc));
      T.note.name = 'Cambiada aquí'; T.note.dirty = true; T.note.updated = Date.now(); await T.saveNow(); ${sleep(4500)} await T.folderFlush(); ${sleep(500)}
      return (await T.Store.allMeta()).map((m) => m.name);`);
    t.check('conflicto por revisión: se conservan las dos versiones', k.includes('Cambiada en el portátil') && k.some((n) => /Cambiada aquí \(conflicto\)/.test(n)), k);
    // token caducado y límite de peticiones
    const r = await t.ev(`const before = MOCK.state().refreshes; MOCK.set('expire', true); MOCK.set('rate429', 1);
      await T.folderScan(); return { refreshed: MOCK.state().refreshes > before, status: T.folderStatus };`);
    t.check('token caducado: se renueva solo; 429: espera y reintenta', r.refreshed && r.status === 'ok', r);
    // sin conexión
    const n = await t.ev(`MOCK.set('offline', true); await T.folderScan(); const a = { status: T.folderStatus, dot: document.querySelector('#syncDot').className, banner: !document.querySelector('#folderBanner').hidden };
      MOCK.set('offline', false); dispatchEvent(new Event('online')); ${sleep(1500)} return { ...a, after: T.folderStatus };`);
    t.check('sin conexión: punto gris, sin aviso, y vuelve al reconectar', n.status === 'offline' && n.dot === 'sd-offline' && !n.banner && n.after === 'ok', n);
    // recordar la conexión y desconectar
    await t.reload();
    await t.until(`T.folderStatus === 'ok'`, 10000);
    t.check('la conexión se recuerda al recargar', true);
    const d = await t.ev(`window.confirm = () => true; T.openSettings('data'); ${sleep(200)} document.querySelector('#settings [data-f="folder"] [data-a="forget"]').click(); ${sleep(500)}
      return { revoked: MOCK.state().revoked, status: T.folderStatus };`);
    t.check('desconectar revoca el acceso', d.revoked && d.status === 'off', d);
    await t.shot('dropbox.png');
  },
};
