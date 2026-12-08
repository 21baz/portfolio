const version = 'fight-night-check-in-1';
const scope = self.registration.scope;
const root = new URL(scope);
const files = ['', 'index.html', 'check-in.css', 'check-in.mjs', 'demo.mjs'].map(path => new URL(path, root).href);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache => cache.addAll(files)));
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  event.respondWith(fetch(request).catch(async () => {
    const cache = await caches.open(version);
    return await cache.match(request, { ignoreSearch: true }) || Response.error();
  }));
});
