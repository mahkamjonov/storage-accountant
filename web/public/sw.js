// Oddiy service worker: ilova qobig'ini keshlaydi, ma'lumotlar (API) har doim tarmoqdan olinadi.
const CACHE = 'slotbox-v2';
/** Har yangilanishda fayl nomlari o'zgaradi: eng eskilari o'chiriladi, telefon xotirasi to'lib bormaydi. */
const MAX_ASSETS = 60;

async function keep(request, response) {
  const cache = await caches.open(CACHE);
  await cache.put(request, response);
  const assets = (await cache.keys()).filter((r) => new URL(r.url).pathname.startsWith('/assets/'));
  await Promise.all(assets.slice(0, Math.max(0, assets.length - MAX_ASSETS)).map((r) => cache.delete(r)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icon.svg'])));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  // Sahifalar: avval tarmoq, aloqa bo'lmasa — keshdagi qobiq.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          // Aloqasiz ochilganda oxirgi versiyaning qobig'i kerak, birinchi o'rnatilgandagisi emas.
          if (res.ok && (res.headers.get('content-type') || '').includes('text/html')) event.waitUntil(keep('/', res.clone()));
          return res;
        })
        .catch(() => caches.match('/')),
    );
    return;
  }
  // Statik fayllar (JS, CSS, shrift, ikonka): keshdan, bo'lmasa tarmoqdan va keshga.
  event.respondWith(
    caches.match(request).then(
      (hit) =>
        hit ||
        fetch(request).then((res) => {
          // Eski fayl so'ralsa, Netlify uning o'rniga index.html beradi — u skript o'rnida saqlanib qolmasin.
          if (res.ok && !(res.headers.get('content-type') || '').includes('text/html')) event.waitUntil(keep(request, res.clone()));
          return res;
        }),
    ),
  );
});
