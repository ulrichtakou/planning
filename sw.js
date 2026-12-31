/* Ouverture immédiate, même avec un réseau lent ou absent : la page vient toujours de la copie locale.
   VERSION change à chaque publication (vérifié par tests/sw.test.js) : le navigateur télécharge alors
   la nouvelle version complète en arrière-plan, puis l'utilise à l'ouverture suivante.
   Les données saisies ne passent pas par ici : elles restent dans le localStorage. */
const VERSION = '1d962bc666';
const CACHE = 'planning-' + VERSION;
const FILES = ['./', 'index.html', 'css/style.css', 'css/sombre.css', 'css/garcon.css', 'js/core.js', 'js/planner.js', 'js/calendar.js', 'js/seed.js', 'js/app.js', 'manifest.webmanifest',
  'fonts/barlow-condensed-latin-800-italic.woff2', 'fonts/nunito-latin-wght-normal.woff2', 'fonts/dancing-script-latin-wght-normal.woff2',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => Promise.all(FILES.map(f =>
  fetch(f + '?v=' + VERSION, { cache: 'reload' }).then(r => { if (!r.ok) throw new Error(f + ' : ' + r.status); return c.put(f, r); })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(x => x.startsWith('planning-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r ||
    fetch(e.request).catch(err => { if (e.request.mode !== 'navigate') throw err; return caches.match('index.html'); })));
});
