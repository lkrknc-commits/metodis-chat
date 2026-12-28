/* Metodis Chat Service Worker (network-first HTML, more reliable updates)
   Cache: metodis-sw-v3
*/

const CACHE_NAME = 'metodis-sw-v3';

self.addEventListener('message', (e) => {
  if (e && e.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('install', (e) => {
  // Activate ASAP; app shell is handled by runtime caching below
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => (k !== CACHE_NAME ? caches.delete(k) : null)));
    } catch(e) {}
    try { await self.clients.claim(); } catch(e) {}
  })());
});

function isHTMLRequest(req) {
  try {
    if (req.mode === 'navigate') return true;
    const a = req.headers.get('accept') || '';
    return a.indexOf('text/html') !== -1;
  } catch(e) {
    return false;
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!req) return;

  const url = new URL(req.url);
  // Only handle same-origin requests
  if (url.origin !== self.location.origin) return;

  // Always fetch latest service worker script
  try {
    if (url.pathname.endsWith('/sw.js')) {
      event.respondWith(fetch(req, { cache: 'no-store' }));
      return;
    }
  } catch(e) {}

// Network-first for HTML/navigation
  if (isHTMLRequest(req)) {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req, { cache: 'no-store' });
        const cache = await caches.open(CACHE_NAME);
        try { cache.put(req, fresh.clone()); } catch(e) {}
        return fresh;
      } catch(e) {
        const cached = await caches.match(req);
        return cached || caches.match('./index.html');
      }
    })());
    return;
  }

  // Cache-first for assets with background update
  event.respondWith((async () => {
    const cached = await caches.match(req);
    const fetchPromise = fetch(req).then(async (res) => {
      try {
        if (res && res.ok && res.type === 'basic') {
          const cache = await caches.open(CACHE_NAME);
          cache.put(req, res.clone());
        }
      } catch(e) {}
      return res;
    }).catch(() => null);

    return cached || (await fetchPromise) || cached;
  })());
});
