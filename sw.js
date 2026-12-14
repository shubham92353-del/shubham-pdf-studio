// Shubham PDF Print Studio Pro v18.0 — Bulletproof 100% Data-OFF Offline Service Worker
const CACHE_NAME = 'shubham-pdf-studio-v18.0';
const LOCAL_ASSETS = [
  './',
  './index.html',
  './manifest.json'
];
const CDN_ASSETS = [
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js'
];

// Cache each asset individually so a single hiccup NEVER breaks offline installation!
async function precacheAll() {
  const cache = await caches.open(CACHE_NAME);
  await Promise.allSettled(LOCAL_ASSETS.map(async url => {
    try {
      const res = await fetch(new Request(url, { cache: 'reload' }));
      if (res && res.ok) await cache.put(url, res.clone());
    } catch {}
  }));
  await Promise.allSettled(CDN_ASSETS.map(async url => {
    try {
      const res = await fetch(new Request(url, { mode: 'cors', credentials: 'omit' }));
      if (res && (res.ok || res.type === 'opaque')) await cache.put(url, res.clone());
    } catch {}
  }));
}

self.addEventListener('install', event => {
  event.waitUntil(precacheAll());
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(async () => {
        const clients = await self.clients.matchAll({ includeUncontrolled: true });
        clients.forEach(c => c.postMessage({ type: 'OFFLINE_READY', version: 'v18.0' }));
      })
  );
});

self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

function fetchWithTimeout(req, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    fetch(req).then(res => { clearTimeout(timer); resolve(res); }, err => { clearTimeout(timer); reject(err); });
  });
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 1) Version-pinned CDN scripts (pdf.js, pdf.worker.js, pdf-lib): CACHE-FIRST -> Instant 0ms offline & online!
  if (url.hostname.includes('cdnjs.cloudflare.com')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async cache => {
        const cached = await cache.match(req, { ignoreSearch: true });
        if (cached) return cached;
        const res = await fetch(req);
        if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()).catch(() => {});
        return res;
      })
    );
    return;
  }

  // 2) Page Navigation (`/?v=17.0`, `/`, `/index.html`): Fast 2.2s Network-First -> Instant Cached Fallback when Data OFF!
  if (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async cache => {
        try {
          const netRes = await fetchWithTimeout(req, 2200);
          if (netRes && netRes.ok) {
            cache.put('./index.html', netRes.clone()).catch(() => {});
            cache.put('./', netRes.clone()).catch(() => {});
            return netRes;
          }
        } catch {}
        return (await cache.match('./index.html', { ignoreSearch: true }))
            || (await cache.match('./', { ignoreSearch: true }))
            || (await cache.match(req, { ignoreSearch: true }));
      })
    );
    return;
  }

  // 3) Other same-origin assets (manifest.json, icons): Stale-While-Revalidate with ignoreSearch
  event.respondWith(
    caches.open(CACHE_NAME).then(async cache => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const netPromise = fetch(req).then(res => {
        if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
        return res;
      }).catch(() => cached);
      return cached || netPromise;
    })
  );
});
