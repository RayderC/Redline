// Redline's service worker: it only lets the site be added to a home screen as an app. Nothing is cached
// for offline use, so the plan you see is always the live one.
const CACHE_NAME = 'redline-v1';

self.addEventListener('install', () => { self.skipWaiting(); });

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', () => { /* network only */ });
