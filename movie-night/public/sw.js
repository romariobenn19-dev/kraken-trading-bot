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
