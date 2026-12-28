/* sw.js — network-first (HTML) + cache-first (assets)
   Amaç: telefonda güncellemenin takılmasını ve cache çakışmasını azaltmak.
   Not: Yeni sürümde cache name değişirse eski cache otomatik silinir. */

const CACHE_NAME = 'p2p-smart-chat-v5';
const ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./config.js",
  "./qr_login.js",
  "./sw.js"
];

self.addEventListener('message', (e) => {
  if (e && e.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(ASSETS);
    } catch (e) {
      // offline / first load failures should not block install
    }
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // eski cache'leri sil
    const keys = await caches.keys();
    await Promise.all(keys.map(k => (k !== CACHE_NAME ? caches.delete(k) : Promise.resolve())));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!req || req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const accept = req.headers.get('accept') || '';
  const isHTML = (req.mode === 'navigate') || accept.includes('text/html');

  if (isHTML) {
    // HTML: network-first
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req, { cache: 'no-store' });
        const cache = await caches.open(CACHE_NAME);
        cache.put(req, fresh.clone());
        return fresh;
      } catch (e) {
        const cached = await caches.match(req);
        return cached || (await caches.match('./index.html')) || Response.error();
      }
    })());
    return;
  }

  // Assets: cache-first + background refresh
  event.respondWith((async () => {
    const cached = await caches.match(req);
    const fetchPromise = fetch(req).then(async (res) => {
      try {
        if (res && res.ok && (res.type === 'basic' || res.type === 'cors')) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(req, res.clone());
        }
      } catch (e) {}
      return res;
    }).catch(() => null);

    return cached || (await fetchPromise) || cached || Response.error();
  })());
});
