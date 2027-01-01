/* Service worker de l'app « Poètes du XXe siècle ».
   Cache l'interface (app shell) ; les appels Wikipédia/Wikidata passent toujours par le réseau. */

const CACHE = 'poetes-xxe-v97'
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './data/revues.json',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(c => c.addAll(SHELL))
  );
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (event.request.mode === 'navigate' || url.pathname.endsWith('/index.html')) {
    const net = fetch(event.request)
      .then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(event.request, copy));
        }
        return res;
      })
      .catch(() => null);
    const fast = Promise.race([net, new Promise(r => setTimeout(() => r(null), 2000))]);
    event.respondWith(
      fast.then(pick => pick ||
        caches.match(event.request).then(c =>
          c || net.then(x => x || caches.match('./index.html'))))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then(cached => {
      const network = fetch(event.request)
        .then(res => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then(c => c.put(event.request, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
