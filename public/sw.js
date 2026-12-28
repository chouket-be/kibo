const CACHE_NAME = `kibo-${self.KIBO_FILES?.find(file => /^assets\/index-.*\.js$/.test(file)) ?? 'v1'}`;
const SHELL_URLS = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './kibo-mark.svg', './normal-distribution.svg', ...(self.KIBO_FILES ?? [])];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('kibo-') && k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never cache dynamic sync API or live Electron workspace bundle
  if (url.pathname.includes('/api/') || url.pathname.endsWith('/workspace-bundle.json')) return;

  // Cache-first for Vite hashed assets
  if (url.pathname.includes('/assets/')) {
    event.respondWith(
      caches.match(req).then(
        (cached) =>
          cached ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
            return res;
          })
      )
    );
    return;
  }

  // Network-first with cached fallback for app shell / HTML
  event.respondWith(
    fetch(req)
      .then((res) => {
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        const isUnexpectedHtml = req.mode !== 'navigate' && ct.includes('text/html');
        if (res.ok && !res.redirected && !isUnexpectedHtml) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((cached) => {
          if (cached) return cached;
          if (req.mode === 'navigate') return caches.match('./index.html');
          return Response.error();
        })
      )
  );
});
