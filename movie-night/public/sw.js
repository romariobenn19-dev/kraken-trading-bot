/* Movie Night service worker: makes the app installable, shows a friendly page when the laptop
 * running Movie Night is switched off, and plays movies saved on this device (downloads.js keeps
 * them in caches called "mn-dl-<movie id>", under /offline/<id>/... addresses). */
const CACHE = 'movie-night-shell-v3';
const SHELL = ['/offline.html', '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    // Old app shells only: never the movies saved on this device.
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('movie-night-shell-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // A movie saved on this device: straight from storage (or from the laptop if a piece is missing).
  if (url.origin === location.origin && url.pathname.startsWith('/offline/')) {
    e.respondWith(caches.match(url.pathname).then((r) => r || fetch(url.pathname.replace('/offline/', '/library/'), { credentials: 'same-origin' })));
    return;
  }
  // Only page loads get a fallback; everything else (video, sync, API) goes straight to the network.
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).catch(() => caches.match('/offline.html')));
});

// ---- Saving a movie in the background (Chrome's Background Fetch) ----------------------------
// downloads.js hands Chrome's download manager a batch of the movie's pieces. Chrome keeps going with
// the app closed or the screen off, and waits out Wi-Fi drops. When a batch finishes, the pieces are
// put in the movie's cache here and the next batch is started (the plan is kept in that cache too).
const BATCH = 120;
const bc = 'BroadcastChannel' in self ? new BroadcastChannel('mn-dl') : null;
const typeOf = (p) => (p.endsWith('.m4s') ? 'video/iso.segment' : p.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp4');
async function storeBatch(reg) {
  const m = /^mn~(.+)~\d+$/.exec(reg.id);
  if (!m) return;
  const id = m[1];
  const cache = await caches.open(`mn-dl-${id}`);
  let n = 0, bytes = 0;
  for (const rec of await reg.matchAll()) {
    try {
      const res = await rec.responseReady;
      if (!res || !res.ok) continue;
      const key = new URL(rec.request.url).pathname.replace('/library/', '/offline/');
      const buf = await res.arrayBuffer();
      await cache.put(key, new Response(buf, { headers: { 'Content-Type': typeOf(key), 'Content-Length': String(buf.byteLength) } }));
      n++; bytes += buf.byteLength;
    } catch { /* that piece is fetched again later */ }
  }
  if (bc) bc.postMessage({ t: 'stored', id, n, bytes, ok: reg.result === 'success' });
  if (reg.result === 'success') await nextBatch(id, cache).catch(() => {});
}
/** Start the next batch from the plan (the pieces not in the cache yet). */
async function nextBatch(id, cache) {
  const planRes = await cache.match('/offline/__plan__');
  if (!planRes) return; // paused or finished
  const plan = await planRes.json();
  const have = new Set((await cache.keys()).map((r) => new URL(r.url).pathname));
  const todo = plan.urls.filter((u) => !have.has(u.replace('/library/', '/offline/')));
  if (!todo.length) { if (bc) bc.postMessage({ t: 'pieces-done', id }); return; }
  const n = (plan.batch || 0) + 1;
  await cache.put('/offline/__plan__', new Response(JSON.stringify({ ...plan, batch: n }), { headers: { 'Content-Type': 'application/json' } }));
  await self.registration.backgroundFetch.fetch(`mn~${id}~${n}`, todo.slice(0, BATCH), {
    title: plan.title, icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
  });
}
self.addEventListener('backgroundfetchsuccess', (e) => e.waitUntil(storeBatch(e.registration).then(() => e.updateUI({ title: 'Saving for movie night…' }).catch(() => {}))));
self.addEventListener('backgroundfetchfail', (e) => e.waitUntil(storeBatch(e.registration)));
self.addEventListener('backgroundfetchclick', (e) => e.waitUntil(self.clients.matchAll({ type: 'window' }).then((l) => (l[0] ? l[0].focus() : self.clients.openWindow('/')))));

// Notifications from Movie Night (new movie ready, movie night starting, reminders).
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'Movie Night', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Movie Night', {
    body: d.body || '', icon: '/icon-192.png', badge: '/icon-192.png', data: { url: d.url || '/' }, tag: d.tag || undefined,
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow((e.notification.data && e.notification.data.url) || '/');
  }));
});
