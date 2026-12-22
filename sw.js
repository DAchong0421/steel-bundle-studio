const CACHE_NAME = 'steel-bundle-studio-v12';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png',
  './splash.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)))
    ).then(() => self.clients.claim())
  );
});

function fetchWithTimeout(request, ms) {
  if (typeof AbortController === 'undefined') return fetch(request);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  return fetch(request, { signal: ctrl.signal })
    .finally(() => clearTimeout(timer));
}

// Instant Cache-First: zero network blocking, zero black screen on launch.
// Only HTML navigations trigger a short-timeout background refresh; static assets serve purely from cache.
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  const isNav = event.request.mode === 'navigate';

  if (isNav) {
    const bgRefresh = fetchWithTimeout(event.request, 4000)
      .then(response => {
        if (response && response.status === 200 && response.type === 'basic') {
          const c1 = response.clone();
          const c2 = response.clone();
          caches.open(CACHE_NAME).then(cache => {
            cache.put('./', c1);
            cache.put('./index.html', c2);
          });
        }
        return response;
      })
      .catch(() => null);

    event.waitUntil(bgRefresh);

    event.respondWith(
      caches.match(event.request, { ignoreSearch: true })
        .then(cached => cached || caches.match('./index.html'))
        .then(cached => cached || bgRefresh.then(res => res || Response.error()))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then(cached => {
      if (cached) return cached;
      return fetchWithTimeout(event.request, 4000)
        .then(response => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => Response.error());
    })
  );
});
