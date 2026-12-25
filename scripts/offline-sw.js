// Lets the web app open without internet. vite.config.ts fills in the build id and file list and publishes this
// as offline-sw.js. Church data is not stored here (see src/services/webOfflineLibrary.ts); Bible files are kept
// by src/features/bible, and online-only commentaries pass straight through.
const PREFIX = 'qnlbc-shell-';
const CACHE = PREFIX + '__BUILD__';
const FILES = __FILES__;
const scope = new URL(self.registration.scope);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll([new Request(scope.href, { cache: 'reload' }), ...FILES.map(file => new URL(file, scope).href)]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Keep the previous build too: a page still open on it may load another tab's files.
    const shells = (await caches.keys()).filter(key => key.startsWith(PREFIX) && key !== CACHE);
    await Promise.all(shells.slice(0, -1).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

// The newest version whenever the internet answers in time, otherwise the saved one.
async function openApp(request) {
  const saved = await caches.match(scope.href, { cacheName: CACHE });
  if (!saved) return fetch(request);
  const online = fetch(request).then(response => response.ok ? response : saved.clone()).catch(() => saved.clone());
  return Promise.race([online, new Promise(resolve => setTimeout(() => resolve(saved.clone()), 4000))]);
}

async function savedFile(request) {
  const saved = await caches.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.status === 200) {
    const copy = response.clone();
    await caches.open(CACHE).then(cache => cache.put(request, copy)).catch(() => {});
  }
  return response;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const path = url.pathname.slice(scope.pathname.length);
  if (request.mode === 'navigate') {
    if (path === '' || path === 'index.html') event.respondWith(openApp(request));
  } else if (/^(assets|fonts)\//.test(path) || path === 'church-logo.png' || path === 'favicon.svg') {
    event.respondWith(savedFile(request));
  }
});
