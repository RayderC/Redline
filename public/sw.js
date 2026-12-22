// Redline's service worker.
// - Offline: the plan, the pages you've opened and the map around the route are kept on the device, so the trip
//   still works at a campsite with no signal. Online, everything comes fresh from the server first.
// - Notifications: shows pushes and opens Redline when one is tapped.
const STATIC = 'redline-static-v3';
const PAGES = 'redline-pages-v2';
const TILES = 'redline-tiles-v1';
const KEEP = [STATIC, PAGES, TILES];

// The parts of the API that are worth having offline. Everything else (live updates, search, changes) needs a connection.
const OFFLINE_API = ['/api/trip', '/api/user', '/api/trip/route', '/api/trip/weather', '/api/trips', '/api/site-config'];
const TILE_HOSTS = ['tiles.openfreemap.org', 'server.arcgisonline.com'];

self.addEventListener('install', () => { self.skipWaiting(); });

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => !KEEP.includes(k)).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

// Fresh from the network when it answers within a few seconds; otherwise the saved copy.
async function networkFirst(req, wait) {
  const cache = await caches.open(PAGES);
  try {
    const res = await Promise.race([
      fetch(req),
      new Promise((_, no) => setTimeout(() => no(new Error('slow')), wait)),
    ]);
    if (res.ok && res.type === 'basic') cache.put(req, res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(req) || await cache.match(req, { ignoreVary: true });
    if (hit) return hit;
    if (req.mode === 'navigate') {
      const home = await cache.match('/', { ignoreVary: true });
      if (home) return home;
    }
    // A slow network that never answered: wait for it after all.
    if (e && e.message === 'slow') return fetch(req);
    return new Response(JSON.stringify({ message: "You're offline." }), { status: 503, headers: { 'Content-Type': 'application/json' } });
  }
}

async function cacheFirst(req, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    const p = url.pathname;
    if (p.startsWith('/_next/static/') || p.startsWith('/icons/') || p === '/favicon.png' || p === '/manifest.json') {
      event.respondWith(cacheFirst(req, STATIC));
      return;
    }
    if (p.startsWith('/api/')) {
      if (OFFLINE_API.includes(p)) event.respondWith(networkFirst(req, 6000));
      return;
    }
    if (p.startsWith('/_next/')) return;
    event.respondWith(networkFirst(req, req.mode === 'navigate' ? 6000 : 8000));
    return;
  }

  if (TILE_HOSTS.includes(url.hostname)) event.respondWith(cacheFirst(req, TILES));
});

// Signing out clears the saved plan from this device.
self.addEventListener('message', (event) => {
  if (event.data === 'clear') event.waitUntil(caches.delete(PAGES));
});

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: 'Redline', body: event.data ? event.data.text() : '' }; }
  event.waitUntil(self.registration.showNotification(data.title || 'Redline', {
    body: data.body || '',
    icon: '/icons/icon-192x192.png',
    badge: '/icons/icon-192x192.png',
    tag: data.tag,
    // Without this, a second notice with the same tag replaces the first one silently.
    renotify: !!data.tag,
    data: { url: data.url || '/' },
  }));
});

// The browser swapped this device's push address for a new one: tell the server, or notifications quietly stop.
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    const old = event.oldSubscription;
    let sub = event.newSubscription || await self.registration.pushManager.getSubscription();
    if (!sub) {
      const { publicKey } = await (await fetch('/api/push')).json();
      const s = atob((publicKey + '='.repeat((4 - (publicKey.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
      sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(s, c => c.charCodeAt(0)) });
    }
    const send = (method, body) => fetch('/api/push', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    await send('POST', sub.toJSON());
    if (old && old.endpoint !== sub.endpoint) await send('DELETE', { endpoint: old.endpoint });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data && event.notification.data.url || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (new URL(w.url).origin === self.location.origin) { await w.focus(); if ('navigate' in w) await w.navigate(target).catch(() => {}); return; }
    }
    await self.clients.openWindow(target);
  })());
});
