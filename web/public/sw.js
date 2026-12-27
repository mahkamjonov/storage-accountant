// Oddiy service worker: ilova qobig'ini keshlaydi, ma'lumotlar (API) har doim tarmoqdan olinadi.
const CACHE = 'sellerbox-v3';
/** Har yangilanishda fayl nomlari o'zgaradi: eng eskilari o'chiriladi, telefon xotirasi to'lib bormaydi. */
const MAX_ASSETS = 120;

async function keep(request, response) {
  const cache = await caches.open(CACHE);
  await cache.put(request, response);
  const assets = (await cache.keys()).filter((r) => new URL(r.url).pathname.startsWith('/assets/'));
  await Promise.all(assets.slice(0, Math.max(0, assets.length - MAX_ASSETS)).map((r) => cache.delete(r)));
}

const version = (html) => (html.match(/\/assets\/index-[\w-]+\.(?:js|css)/g) || []).join();

async function openPage(event, url) {
  const saved = await caches.match('/');
  const fresh = fetch(event.request).then(async (res) => {
    if (!res.ok || !(res.headers.get('content-type') || '').includes('text/html')) return res;
    const before = saved ? await saved.clone().text() : null;
    const after = await res.clone().text();
    if (before === null || version(before) !== version(after)) {
      await keep('/', res.clone());
      if (before !== null) (await self.clients.get(event.resultingClientId))?.postMessage('new-version');
    }
    return res;
  });
  // Faylga havola (masalan, .docx) — sahifa emas, tarmoqdan.
  if (!saved || /\.[a-z0-9]+$/i.test(url.pathname)) return fresh.catch(() => saved || Response.error());
  event.waitUntil(fresh.catch(() => undefined));
  return saved.clone();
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

  // Sahifalar: avval keshdagi qobiq (darrov ochiladi), orqada yangisi olinadi. Versiya o'zgargan bo'lsa, sahifaga aytiladi.
  if (request.mode === 'navigate') {
    event.respondWith(openPage(event, url));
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
