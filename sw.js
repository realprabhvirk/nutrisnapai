/**
 * Sucha Nutrition service worker.
 * - App code (HTML, JS, CSS, manifest): network first, so every open gets the latest deploy.
 *   Falls back to the cache when offline.
 * - Images, video, fonts: cache first (they rarely change), refreshed in the background.
 * - /api/*: never cached.
 * localStorage is never touched here, so user data survives every update.
 */
const CACHE_NAME = 'sucha-v4';
const SHELL = [
  '/', '/styles.css', '/app.js', '/manifest.json',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png', '/icons/favicon-32.png',
  '/assets/poster.webp', '/assets/logo.webp', '/assets/khanda.png',
  '/assets/mascot-arms.webp', '/assets/mascot-point.webp', '/assets/mascot-roar.webp', '/assets/mascot-flex.webp', '/assets/mascot-sword.webp',
  '/assets/shameful.mp4', '/assets/shameful-poster.jpg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const isCode = (url, req) =>
  req.mode === 'navigate' || url.pathname === '/' || /\.(html|js|css|json)$/.test(url.pathname);

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET') return;
  if (url.pathname.startsWith('/api/')) return;
  if (url.searchParams.has('__check')) return;   // update checks always hit the network
  if (req.headers.has('range')) return;          // video seeking

  const sameOrigin = url.origin === self.location.origin;

  if (sameOrigin && isCode(url, req)) {
    // Network first: latest code whenever online.
    event.respondWith(
      fetch(req, { cache: 'no-cache' }).then((res) => {
        if (res.ok) caches.open(CACHE_NAME).then((c) => c.put(req.mode === 'navigate' ? '/' : req, res.clone()));
        return res;
      }).catch(async () => (await caches.match(req, { ignoreSearch: true })) || caches.match('/'))
    );
    return;
  }

  if (sameOrigin || /(unpkg\.com|gstatic\.com|googleapis\.com)$/.test(url.hostname)) {
    // Cache first, refresh in the background.
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req, { ignoreSearch: sameOrigin });
        const network = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => cached);
        return cached || network;
      })
    );
  }
});
