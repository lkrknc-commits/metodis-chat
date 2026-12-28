/* Metodis Chat Service Worker (stable)
   - HTML navigations: network-first (no-store), fallback to cache
   - Static assets: cache-first
   - Supports SKIP_WAITING message
*/

const VERSION = 'metodis-sw-v4';
const STATIC_CACHE = VERSION;

const CORE_ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './qr_login.js',
  './cloud.js',
  './config.js',
  './manifest.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    self.skipWaiting();
    const cache = await caches.open(STATIC_CACHE);
    // Don't fail install if some files are missing in a given build
    await Promise.allSettled(CORE_ASSETS.map((u) => cache.add(u)));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => (k === STATIC_CACHE ? null : caches.delete(k))));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  const d = event.data || {};
  if (d && d.type === 'SKIP_WAITING') {
    try { self.skipWaiting(); } catch (e) {}
  }
});

function isNavigationRequest(req) {
  return req.mode === 'navigate' || (req.method === 'GET' && req.headers.get('accept') && req.headers.get('accept').includes('text/html'));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Only handle same-origin
  if (url.origin !== self.location.origin) return;

  // Network-first for HTML
  if (isNavigationRequest(req)) {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req, { cache: 'no-store' });
        const cache = await caches.open(STATIC_CACHE);
        cache.put(req, fresh.clone());
        return fresh;
      } catch (e) {
        const cached = await caches.match(req);
        if (cached) return cached;
        // fallback to cached index
        const idx = await caches.match('./index.html');
        return idx || Response.error();
      }
    })());
    return;
  }

  // Cache-first for static assets
  if (req.method === 'GET') {
    event.respondWith((async () => {
      const cached = await caches.match(req);
      if (cached) return cached;
      try {
        const fresh = await fetch(req);
        // only cache successful basic responses
        if (fresh && fresh.status === 200 && (fresh.type === 'basic' || fresh.type === 'default')) {
          const cache = await caches.open(STATIC_CACHE);
          cache.put(req, fresh.clone());
        }
        return fresh;
      } catch (e) {
        return cached || Response.error();
      }
    })());
  }
});
