// Service worker de Peniwiser: que la app abra sin conexión y se pueda instalar.
//
// Primero la red (así nunca se queda una versión vieja) y, si no hay conexión, la copia guardada.
// Al instalarse guarda la app completa; el resto (el motor de voz de 21 MB, por ejemplo) se guarda
// la primera vez que se usa. Solo toca las peticiones a la propia web: el modelo de Whisper lo
// guarda transformers.js en su propia caché.
'use strict';
const CACHE = 'peniwiser-app-3';
// si se añade un módulo a js/, añadirlo aquí (tests/sinconexion.test.js lo comprueba)
const APP = [
  './', 'index.html', 'css/style.css', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/i18n.js', 'js/app.js', 'js/autocopia.js', 'js/backup.js', 'js/dialogs.js', 'js/dom.js', 'js/dropbox.js', 'js/export.js', 'js/hand.js', 'js/history.js',
  'js/images.js', 'js/input.js', 'js/keys.js', 'js/lasso.js', 'js/layers.js', 'js/license.js', 'js/mirror.js', 'js/note.js', 'js/notes.js',
  'js/prefs.js', 'js/render.js', 'js/settings.js', 'js/store.js', 'js/strokes.js', 'js/sync.js', 'js/texts.js',
  'js/toolbar.js', 'js/util.js', 'js/voice.js', 'js/stt-worker.js', 'js/integrations.js', 'css/integrations.css',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(APP)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('peniwiser-app-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/__peniwiser')) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    } catch (err) {
      // sin conexión: la copia guardada (la página vale para cualquier ?code=… de Dropbox)
      const hit = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
      if (hit) return hit;
      throw err;
    }
  })());
});
