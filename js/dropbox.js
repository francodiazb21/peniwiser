/* ============================ Dropbox (API, cuenta de cada usuario) ============================ */
/*
 * Conexión con OAuth PKCE desde el navegador: no hace falta servidor ni secreto. La app tiene
 * permiso "App folder", así que solo ve /Apps/Peniwiser del Dropbox del usuario.
 *
 * dropboxRoot() devuelve un objeto con la misma forma que un FileSystemDirectoryHandle (lo que usa
 * sync.js: entries, keys, getDirectoryHandle, getFileHandle, removeEntry, createWritable, getFile),
 * así que la carpeta sincronizada y Dropbox comparten el mismo motor: conflictos, borrados y
 * primera conexión funcionan igual. La lista de archivos se guarda en memoria y se actualiza con
 * el cursor de /files/list_folder/continue (refresh) en vez de listar todo cada vez.
 */
import { uid } from './util.js';
import { Store } from './store.js';

// Clave de la app registrada en https://www.dropbox.com/developers/apps (no es secreta).
// Mientras esté vacía no se ofrece Dropbox; para probar se puede poner en localStorage 'peniwiser.dropboxKey'.
export const DROPBOX_APP_KEY = '';
export const dropboxKey = () => { try { return localStorage.getItem('peniwiser.dropboxKey') || DROPBOX_APP_KEY; } catch { return DROPBOX_APP_KEY; } };
const API = 'https://api.dropboxapi.com/2/', CONTENT = 'https://content.dropboxapi.com/2/';
const redirectUri = () => location.origin + '/';

let tokens = null; // { access, refresh, expires, account }

/* ---- OAuth PKCE ---- */
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** Dirección de autorización (y guarda el verificador para cuando Dropbox vuelva a la app). */
export async function dropboxAuthUrl() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  const state = uid();
  sessionStorage.setItem('peniwiser.dbx', JSON.stringify({ verifier, state }));
  const q = new URLSearchParams({
    client_id: dropboxKey(), response_type: 'code', redirect_uri: redirectUri(), code_challenge: challenge,
    code_challenge_method: 'S256', token_access_type: 'offline', state,
  });
  return 'https://www.dropbox.com/oauth2/authorize?' + q;
}
export async function dropboxConnect() { location.assign(await dropboxAuthUrl()); }

async function tokenRequest(params) {
  const r = await fetch('https://api.dropboxapi.com/oauth2/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: dropboxKey(), ...params }),
  });
  if (!r.ok) throw Object.assign(new Error('Dropbox no aceptó la conexión'), { name: r.status === 400 || r.status === 401 ? 'NotAllowedError' : 'NetworkError' });
  return r.json();
}
/**
 * Al arrancar: si Dropbox acaba de volver con ?code=…, cambiarlo por los tokens.
 * Devuelve true si se conectó ahora.
 */
export async function dropboxHandleRedirect() {
  const q = new URLSearchParams(location.search);
  const code = q.get('code'), state = q.get('state');
  if (!code && !q.get('error')) return false;
  history.replaceState(null, '', location.pathname); // quitar ?code de la barra
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem('peniwiser.dbx') || 'null'); } catch { /* nada */ }
  sessionStorage.removeItem('peniwiser.dbx');
  if (!code || !saved || saved.state !== state) return false;
  const t = await tokenRequest({ code, grant_type: 'authorization_code', code_verifier: saved.verifier, redirect_uri: redirectUri() });
  tokens = { access: t.access_token, refresh: t.refresh_token, expires: Date.now() + (t.expires_in - 60) * 1000, account: '' };
  try { const a = await api('users/get_current_account', null); tokens.account = (a.name && a.name.display_name) || a.email || ''; } catch { /* sin nombre */ }
  await Store.kvSet('dropbox', tokens);
  return true;
}
export async function dropboxLoad() { tokens = (await Store.kvGet('dropbox')) || null; return !!(tokens && tokens.refresh); }
export const dropboxAccount = () => (tokens && tokens.account) || '';
export async function dropboxDisconnect() {
  try { if (tokens) await api('auth/token/revoke', null); } catch { /* ya no valía */ }
  tokens = null;
  await Store.kvSet('dropbox', null);
}
async function accessToken(force) {
  if (!tokens || !tokens.refresh) throw Object.assign(new Error('Dropbox no está conectado'), { name: 'NotAllowedError' });
  if (force || !tokens.access || Date.now() > tokens.expires) {
    const t = await tokenRequest({ grant_type: 'refresh_token', refresh_token: tokens.refresh });
    tokens.access = t.access_token; tokens.expires = Date.now() + (t.expires_in - 60) * 1000;
    Store.kvSet('dropbox', tokens).catch(() => {});
  }
  return tokens.access;
}

/* ---- llamadas a la API: token caducado → renovar; 429 → esperar y reintentar ---- */
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// cabecera Dropbox-API-Arg: JSON en ASCII (los caracteres no ASCII van como \uXXXX)
const argHeader = (o) => JSON.stringify(o).replace(/[\u007f-￿]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
function dbxError(status, body, path) {
  const tag = (body && body.error_summary) || '';
  if (status === 401) return Object.assign(new Error('Dropbox: sin permiso'), { name: 'NotAllowedError' });
  if (status === 409 && /not_found/.test(tag)) return Object.assign(new Error('No existe ' + path), { name: 'NotFoundError' });
  if (status === 409 && /conflict/.test(tag)) return Object.assign(new Error('Cambiado en otro equipo: ' + path), { name: 'ConflictError' });
  return Object.assign(new Error(`Dropbox ${status}: ${tag}`), { name: status >= 500 ? 'NetworkError' : 'DropboxError' });
}
/** RPC (JSON) o contenido (subida/bajada). `content`: { arg, body } para content.dropboxapi.com. */
async function call(endpoint, args, content, attempt = 0, renew = false) {
  const token = await accessToken(renew);
  const headers = { Authorization: 'Bearer ' + token };
  let url, body;
  if (content) {
    url = CONTENT + endpoint;
    headers['Dropbox-API-Arg'] = argHeader(content.arg);
    if (content.body !== undefined) { headers['Content-Type'] = 'application/octet-stream'; body = content.body; }
  } else {
    url = API + endpoint;
    if (args !== null) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(args); }
  }
  let r;
  try { r = await fetch(url, { method: 'POST', headers, body }); }
  catch (e) { throw Object.assign(new Error('Sin conexión con Dropbox'), { name: 'NetworkError' }); }
  if (r.status === 401 && !renew) return call(endpoint, args, content, attempt, true); // token caducado: renovarlo una vez
  if ((r.status === 429 || r.status >= 500) && attempt < 4) {
    const after = Number(r.headers.get('Retry-After')) || 2 ** attempt;
    await wait(Math.min(30, after) * 1000);
    return call(endpoint, args, content, attempt + 1);
  }
  if (!r.ok) {
    let b = null;
    try { b = await r.json(); } catch { /* sin cuerpo */ }
    throw dbxError(r.status, b, content ? content.arg.path : args && args.path);
  }
  return r;
}
async function api(endpoint, args) { const r = await call(endpoint, args); const t = await r.text(); return t ? JSON.parse(t) : null; }

/* ---- árbol de archivos en memoria (path_lower → metadatos) ---- */
const tree = new Map(); // '' es la raíz; '/id' carpetas; '/id/nota.json' archivos
let cursor = null;
function put(md) {
  if (md['.tag'] === 'deleted') { for (const k of [...tree.keys()]) if (k === md.path_lower || k.startsWith(md.path_lower + '/')) tree.delete(k); return; }
  tree.set(md.path_lower, { folder: md['.tag'] === 'folder', name: md.name, rev: md.rev, mod: md.server_modified ? Date.parse(md.server_modified) : 0, size: md.size || 0 });
  // las carpetas de los padres existen aunque Dropbox no las liste aparte
  let p = md.path_lower;
  while ((p = p.slice(0, p.lastIndexOf('/')))) if (!tree.has(p)) tree.set(p, { folder: true, name: p.slice(p.lastIndexOf('/') + 1) });
}
/** Trae los cambios desde la última vez (o todo, la primera). */
export async function dropboxRefresh() {
  let res;
  if (!cursor) { tree.clear(); res = await api('files/list_folder', { path: '', recursive: true, include_deleted: false }); }
  else {
    try { res = await api('files/list_folder/continue', { cursor }); }
    catch (e) { if (e.name !== 'DropboxError') throw e; cursor = null; return dropboxRefresh(); } // cursor caducado
  }
  for (;;) {
    for (const md of res.entries) put(md);
    cursor = res.cursor;
    if (!res.has_more) break;
    res = await api('files/list_folder/continue', { cursor });
  }
}
const children = (dir) => [...tree].filter(([k]) => k.startsWith(dir + '/') && !k.slice(dir.length + 1).includes('/'));
const notFound = (p) => Object.assign(new DOMException('No existe ' + p, 'NotFoundError'));

function fileHandle(path, name) {
  return {
    kind: 'file', name,
    async getFile() {
      const md = tree.get(path.toLowerCase());
      if (!md) throw notFound(path);
      const r = await call('files/download', null, { arg: { path } });
      const blob = await r.blob();
      return new File([blob], name, { type: blob.type, lastModified: md.mod });
    },
    /**
     * Identidad de la versión sin descargarla (sale de la lista en memoria). Es la revisión y no
     * la fecha: Dropbox da la fecha al segundo, y dos versiones del mismo segundo parecerían iguales.
     */
    async modified() {
      const md = tree.get(path.toLowerCase());
      if (!md) throw notFound(path);
      return md.rev || md.mod;
    },
    async createWritable() {
      const parts = [];
      return {
        async write(x) { parts.push(x); },
        async close() {
          const old = tree.get(path.toLowerCase());
          // con la revisión conocida, Dropbox rechaza la subida si alguien la cambió mientras tanto
          const mode = old && old.rev ? { '.tag': 'update', update: old.rev } : { '.tag': 'add' };
          const r = await call('files/upload', null, { arg: { path, mode, autorename: false, mute: true }, body: new Blob(parts) });
          put({ '.tag': 'file', ...(await r.json()), path_lower: path.toLowerCase() });
        },
      };
    },
  };
}
function dirHandle(path, name) {
  const key = path.toLowerCase();
  const h = {
    kind: 'directory', name, dropbox: true,
    async *entries() {
      for (const [k, md] of children(key)) {
        const p = path + '/' + md.name;
        yield [md.name, md.folder ? dirHandle(p, md.name) : fileHandle(p, md.name)];
      }
    },
    async *keys() { for (const [n] of children(key).map(([, md]) => [md.name])) yield n; },
    async getDirectoryHandle(n, opt = {}) {
      const k = key + '/' + n.toLowerCase(), md = tree.get(k);
      if (md && !md.folder) throw new DOMException(n, 'TypeMismatchError');
      if (!md) { if (!opt.create) throw notFound(path + '/' + n); tree.set(k, { folder: true, name: n }); } // se crea al subir el primer archivo
      return dirHandle(path + '/' + n, n);
    },
    async getFileHandle(n, opt = {}) {
      const k = key + '/' + n.toLowerCase(), md = tree.get(k);
      if (md && md.folder) throw new DOMException(n, 'TypeMismatchError');
      if (!md && !opt.create) throw notFound(path + '/' + n);
      return fileHandle(path + '/' + n, n);
    },
    async removeEntry(n) {
      const p = path + '/' + n, k = p.toLowerCase();
      if (!tree.has(k)) throw notFound(p);
      try { await api('files/delete_v2', { path: p }); }
      catch (e) { if (e.name !== 'NotFoundError') throw e; } // carpeta virtual o ya borrada
      put({ '.tag': 'deleted', path_lower: k });
    },
    async queryPermission() { return tokens && tokens.refresh ? 'granted' : 'denied'; },
    async requestPermission() { return h.queryPermission(); },
    refresh: dropboxRefresh,
  };
  return h;
}
/** La carpeta de la app en Dropbox, con la forma de un FileSystemDirectoryHandle. */
export function dropboxRoot() { cursor = null; return dirHandle('', 'Dropbox'); }
