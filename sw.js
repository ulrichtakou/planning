/* Hors connexion : le réseau d'abord (pour recevoir les mises à jour), la copie locale sinon.
   Les données saisies ne passent pas par ici : elles restent dans le localStorage. */
const CACHE = 'planning-v2';
const FILES = ['./', 'index.html', 'css/style.css', 'js/core.js', 'js/planner.js', 'js/seed.js', 'js/app.js', 'manifest.webmanifest',
  'fonts/nunito-latin-wght-normal.woff2', 'fonts/dancing-script-latin-wght-normal.woff2',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(x => x.startsWith('planning-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
