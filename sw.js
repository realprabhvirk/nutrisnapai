/**
 * Sucha Nutrition service worker.
 * App shell: served from cache, refreshed in the background (stale-while-revalidate).
 * /api/*: always network.
 */
const CACHE_NAME = 'sucha-v2';
const SHELL = [
  '/', '/index.html', '/styles.css', '/app.js', '/manifest.json',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png', '/icons/favicon-32.png',
  '/assets/poster.webp', '/assets/logo.webp', '/assets/khanda.png',
  '/assets/mascot-arms.webp', '/assets/mascot-point.webp', '/assets/mascot-roar.webp', '/assets/mascot-flex.webp', '/assets/mascot-sword.webp',
  '/assets/shameful.mp4', '/assets/shameful-poster.jpg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.pathname.startsWith('/api/')) return;
  // Range requests (video seeking) go straight to the network.
  if (req.headers.has('range')) return;

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: url.origin === location.origin });
      const network = fetch(req).then((res) => {
        if (res.ok && (url.origin === location.origin || url.hostname.endsWith('unpkg.com') || url.hostname.endsWith('gstatic.com') || url.hostname.endsWith('googleapis.com'))) {
          cache.put(req, res.clone());
        }
        return res;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
