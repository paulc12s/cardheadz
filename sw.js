// Offline support. Goes to the network first so edits show up at once, and falls
// back to the saved copy when the network is missing or slow.
const CACHE = 'cardheadz-5';
const FILES = ['./', 'style.css', 'manifest.webmanifest', 'js/app.js', 'js/game.js', 'js/fit.js', 'js/tilt.js', 'js/words.js', 'js/sound.js',
  'fonts/anybody-latin.woff2', 'fonts/anybody-latin-ext.woff2', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable.png', 'lists/index.json'];

self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(FILES);
  const ids = await (await cache.match('lists/index.json')).json();
  await cache.addAll(ids.map(id => `lists/${id}.txt`));
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('cardheadz-') && key !== CACHE) await caches.delete(key);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const fresh = fetch(e.request).then(async res => {
    if (res.ok) await (await caches.open(CACHE)).put(e.request, res.clone());
    return res;
  });
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith((async () => {
    const saved = await caches.match(e.request, { ignoreSearch: true });
    if (!saved) return fresh;
    return Promise.race([fresh.catch(() => saved), new Promise(r => setTimeout(r, 2500, saved))]);
  })());
});
