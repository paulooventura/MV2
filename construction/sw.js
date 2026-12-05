/* Under construction: replace the game's service worker, empty its caches, and leave. */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil((async function () {
    var keys = await caches.keys();
    await Promise.all(keys.map(function (k) { return caches.delete(k); }));
    await self.registration.unregister();
    var list = await self.clients.matchAll({ type: 'window' });
    list.forEach(function (c) { if (c.url.indexOf('/test/') !== -1) return; c.navigate(c.url); });
  })());
});
