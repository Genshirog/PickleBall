/* sw.js — Service Worker for The Pickle Podium */
/* Scoped to /pickle-podium/ — will NOT intercept other apps on this origin */

const CACHE = 'pickle-podium-v3';
const PRECACHE = ['/pickle-podium/', '/pickle-podium/index.html', '/pickle-podium/manifest.webmanifest'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(PRECACHE))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const url = e.request.url;

  // Never intercept WS upgrades or API calls — those must reach the server live
  if (url.includes('/ws') || url.includes('/api/')) return;

  e.respondWith(
    caches.match(e.request).then((cached) => {
      if (cached) return cached;
      return fetch(e.request).then((resp) => {
        if (resp.ok) {
          const clone = resp.clone();
          caches.open(CACHE).then((c) => c.put(e.request, clone));
        }
        return resp;
      }).catch(() => caches.match('/pickle-podium/index.html'));
    })
  );
});