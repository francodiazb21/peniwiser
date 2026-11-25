import { esc } from './util.js';
import { I18N, prefs, savePrefs, toast, tr } from './prefs.js';
import { createNote, metaCache, note, saveNow } from './note.js';
import { leaveNote, openNote, setNote } from './notes.js';

/*
 * Integraciones: cómo se comunica Peniwiser con otras apps.
 *
 * Entrada: enlace de Windows peniwiser:abrir?nota=<id>&titulo=…&de=<app>&ref=<id en la app>&reft=…&ruta=…&proy=…
 *   lo registra integraciones/instalar.cmd. Su manejador (integraciones/peniwiser-enlace.ps1) arranca el servidor si hace
 *   falta y entrega la petición a la ventana abierta por /__peniwiser/eventos (serve.js); si no hay ninguna, abre una con
 *   #abrir?… en la dirección. La nota se abre, o se crea con ese id y ese título si no existe.
 * Vínculos: note.links[{app, ref, title, path, project}] (en meta: viajan con la carpeta y las copias). Cada uno abre el
 *   elemento en su app: Cerebro → planificador-abrir:tarjeta/<ruta del planificador>?id=<tarjeta> (lo registra Cerebro).
 * Preferencias: prefs.integOff = {<app>: true} rechaza las peticiones de esa app.
 */
export const APPS = {
  cerebro: {
    name: 'Cerebro', icon: '🧠',
    desc: 'Planificador de proyectos en árbol de tarjetas. Desde una tarjeta (pestaña Integraciones) se abre o se crea su nota aquí, y desde la nota se vuelve a la tarjeta.',
    setup: 'Para volver a la tarjeta, en Cerebro ejecuta una vez Diseno\\planificador\\abrir-imagen\\instalar.cmd.',
    url: (l) => l.path && `planificador-abrir:tarjeta/${encodeURIComponent(l.path.replace(/\\/g, '/'))}?id=${encodeURIComponent(l.ref)}`,
  },
};
const ID_RE = /^[A-Za-z0-9_-]{4,40}$/, REF_RE = /^[A-Za-z0-9_-]{1,60}$/;

if (I18N) Object.assign(I18N.strings, { // (inglés de este módulo: aquí para tenerlo junto)
  'Integraciones': 'Integrations',
  'Esta nota': 'This note',
  'No está vinculada con ninguna app.': 'Not linked to any app.',
  'Copiar enlace': 'Copy link',
  'Copia un enlace que abre esta nota desde otra app (p. ej. «Vincular existente» en Cerebro)': 'Copies a link that opens this note from another app (e.g. «Link existing» in Cerebro)',
  'Abrir': 'Open', 'Quitar': 'Remove',
  'Aceptar peticiones': 'Accept requests',
  'Planificador de proyectos en árbol de tarjetas. Desde una tarjeta (pestaña Integraciones) se abre o se crea su nota aquí, y desde la nota se vuelve a la tarjeta.': 'Project planner as a tree of cards. A card (Integrations tab) opens or creates its note here, and the note goes back to the card.',
  'Para volver a la tarjeta, en Cerebro ejecuta una vez Diseno\\planificador\\abrir-imagen\\instalar.cmd.': 'To go back to the card, run Diseno\\planificador\\abrir-imagen\\instalar.cmd once in Cerebro.',
  'Otras apps abren Peniwiser con el enlace peniwiser:. Para registrarlo en este equipo, ejecuta una vez integraciones\\instalar.cmd (en la carpeta de Peniwiser).': 'Other apps open Peniwiser with the peniwiser: link. To register it on this computer, run integraciones\\instalar.cmd once (in the Peniwiser folder).',
  'Conectado: esta ventana recibe las peticiones de otras apps.': 'Connected: this window receives requests from other apps.',
  'Sin conexión con el servidor de Peniwiser: las peticiones abrirán otra ventana.': 'Not connected to the Peniwiser server: requests will open another window.',
  'Enlace copiado': 'Link copied',
  'No se pudo copiar el enlace': 'Could not copy the link',
  'Nota nueva': 'New note',
  'Abriendo en': 'Opening in',
  'Esta nota no sabe dónde está su tarjeta: ábrela una vez desde Cerebro': 'This note does not know where its card is: open it once from Cerebro',
  'Las peticiones de esta app están desactivadas (Configuración → Integraciones)': 'Requests from this app are turned off (Settings → Integrations)',
  'Abrir en': 'Open in',
});

/* ---- abrir el elemento vinculado en su app ---- */
export function openLink(l) {
  const app = APPS[l.app];
  const url = app && app.url(l);
  if (!url) { toast('Esta nota no sabe dónde está su tarjeta: ábrela una vez desde Cerebro'); return; }
  const a = document.createElement('a'); a.href = url; a.click(); // protocolo externo: la página no se descarga
  toast(`${tr('Abriendo en')} ${app.name}: «${l.title || l.ref}»`);
}
export const noteLink = (n) => 'peniwiser:abrir?' + new URLSearchParams({ nota: n.id, titulo: n.name });

/* ---- peticiones de otras apps ---- */
let queue = Promise.resolve();
export const handleRequest = (qs) => (queue = queue.then(() => openFromRequest(qs)).catch((e) => { console.error(e); return false; }));
async function openFromRequest(qs) {
  const q = new URLSearchParams(qs);
  const id = q.get('nota') || '', from = q.get('de') || '', ref = q.get('ref') || '';
  if (!ID_RE.test(id)) return false;
  if (from && prefs.integOff && prefs.integOff[from]) { toast('Las peticiones de esta app están desactivadas (Configuración → Integraciones)'); return false; }
  let created = false;
  if (note.id !== id) {
    if (metaCache.some((m) => m.id === id)) { if (!(await openNote(id))) return false; }
    else {
      leaveNote();
      await saveNow();
      const n = createNote();
      n.id = id;
      const t = (q.get('titulo') || '').trim().slice(0, 120);
      if (t) n.name = t;
      setNote(n);
      created = true;
    }
  }
  if (APPS[from] && REF_RE.test(ref)) {
    const link = { app: from, ref, title: (q.get('reft') || '').slice(0, 200), path: (q.get('ruta') || '').slice(0, 500), project: (q.get('proy') || '').slice(0, 100) };
    const i = note.links.findIndex((l) => l.app === from && l.ref === ref);
    if (i < 0 || JSON.stringify(note.links[i]) !== JSON.stringify(link)) {
      if (i < 0) note.links.push(link); else note.links[i] = link;
      note.dirty = true;
      await saveNow();
    }
  }
  renderLinkChips();
  toast(created ? `${tr('Nota nueva')}: «${note.name}»` : `«${note.name}»`);
  window.focus();
  return true;
}

export let listening = false;
export function initIntegrations() {
  const m = /^#(abrir\?.+)$/.exec(location.hash);
  if (m) { history.replaceState(null, '', location.pathname + location.search); handleRequest(m[1].slice(6)); }
  renderLinkChips();
  if (!/^https?:$/.test(location.protocol) || !window.EventSource) return;
  const es = new EventSource('/__peniwiser/eventos'); // se reconecta solo si el servidor se reinicia
  es.onopen = () => { listening = true; };
  es.onerror = () => { listening = false; };
  es.onmessage = (e) => { if (/^abrir\?/.test(e.data)) handleRequest(e.data.slice(6)); };
}

/* ---- vínculos de la nota abierta, junto al título ---- */
export function renderLinkChips() {
  let box = document.getElementById('linkChips');
  if (!box) {
    const title = document.getElementById('noteTitle');
    if (!title) return;
    box = document.createElement('span'); box.id = 'linkChips';
    title.after(box);
  }
  box.replaceChildren();
  for (const l of (note && note.links) || []) {
    const app = APPS[l.app];
    if (!app) continue;
    const b = document.createElement('button');
    b.className = 'link-chip';
    b.textContent = `${app.icon} ${l.title || app.name}`;
    b.title = `${tr('Abrir en')} ${app.name}${l.project ? ' · ' + l.project : ''}`;
    b.addEventListener('click', () => openLink(l));
    box.appendChild(b);
  }
}

/* ---- pestaña «Integraciones» de Configuración ---- */
export function buildIntegTab(body) {
  const links = note.links || [];
  body.innerHTML = `
    <div class="st-row">
      <div class="st-txt"><div class="st-label">Esta nota</div><div class="st-sub">${links.length ? esc(note.name) : 'No está vinculada con ninguna app.'}</div></div>
      <div class="st-btns"><button class="btn st-btn" data-a="copy" title="Copia un enlace que abre esta nota desde otra app (p. ej. «Vincular existente» en Cerebro)">Copiar enlace</button></div>
    </div>
    ${links.map((l, i) => APPS[l.app] ? `
    <div class="st-row in-link">
      <div class="st-txt"><div class="st-label is-name">${APPS[l.app].icon} ${esc(l.title || l.ref)}</div><div class="st-sub is-name">${esc(APPS[l.app].name)}${l.project ? ' · ' + esc(l.project) : ''}</div></div>
      <div class="st-btns"><button class="btn st-btn" data-rm="${i}">Quitar</button><button class="btn primary" data-open="${i}">Abrir</button></div>
    </div>` : '').join('')}
    ${Object.entries(APPS).map(([id, a]) => `
    <div class="st-row">
      <div class="st-txt"><div class="st-label">${a.icon} ${esc(a.name)}</div><div class="st-sub">${esc(a.desc)}</div><div class="st-sub">${esc(a.setup)}</div></div>
      <div class="st-btns"><span class="in-lbl">Aceptar peticiones</span><button class="switch ${prefs.integOff && prefs.integOff[id] ? '' : 'on'}" data-app="${id}" role="switch" aria-checked="${!(prefs.integOff && prefs.integOff[id])}" title="Aceptar peticiones"><i></i></button></div>
    </div>`).join('')}
    <div class="st-note"><div>${listening ? 'Conectado: esta ventana recibe las peticiones de otras apps.' : 'Sin conexión con el servidor de Peniwiser: las peticiones abrirán otra ventana.'}</div>
      <div>Otras apps abren Peniwiser con el enlace peniwiser:. Para registrarlo en este equipo, ejecuta una vez integraciones\\instalar.cmd (en la carpeta de Peniwiser).</div></div>`;
  body.querySelector('[data-a="copy"]').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(noteLink(note)); toast('Enlace copiado'); } catch { toast('No se pudo copiar el enlace'); }
  });
  for (const b of body.querySelectorAll('[data-open]')) b.addEventListener('click', () => openLink(links[+b.dataset.open]));
  for (const b of body.querySelectorAll('[data-rm]')) b.addEventListener('click', () => {
    note.links.splice(+b.dataset.rm, 1);
    note.dirty = true; note.updated = Date.now();
    saveNow(false);
    renderLinkChips();
    buildIntegTab(body);
  });
  for (const b of body.querySelectorAll('[data-app]')) b.addEventListener('click', () => {
    const off = (prefs.integOff ||= {});
    if (off[b.dataset.app]) delete off[b.dataset.app]; else off[b.dataset.app] = true;
    savePrefs();
    buildIntegTab(body);
  });
}
