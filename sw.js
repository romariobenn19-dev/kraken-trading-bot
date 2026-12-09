/* Story Time: keep the app itself on the device, so it opens with no connection.
 * (The stories are saved separately, in IndexedDB.) */
const CACHE = 'storytime-v32'; // keep in step with APP_VERSION in app.js
const SHELL = ['./', 'index.html', 'app.js', 'stage.js', 'enhance.js', 'denoise-worker.js', 'style.css', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // stories come from Google: not cached here
  // Fresh copy when online (so updates arrive), the saved one when not.
  // (no-cache: always ask the server whether there's a newer copy, never the browser's own short-term copy)
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
});
