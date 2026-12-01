// Offline support for meetings on unreliable Wi-Fi. Pages are fetched from the
// network first, so a visitor online always sees the current site; the cached
// copy is used only when the network fails. Fonts and images, which rarely
// change, are answered from the cache.
// The cache name and the list below are filled in by scripts/build-shell.mjs.
const CACHE = 'tl-__VERSION__';
const CORE = __CORE__;
// The structured-note application and the data API manage their own freshness.
const SKIP = /^\/(?:zh\/)?(?:api|notes|notes-app|downloads|indices|gics|probabilities|scenarios|methodology|sources)(?:\/|$)/;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => Promise.allSettled(CORE.map(url => cache.add(new Request(url, { cache: 'reload' }))))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('tl-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

async function pageFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok && response.type === 'basic' && !response.redirected) cache.put(request, response.clone());
    return response;
  } catch (error) {
    const hit = await cache.match(request) || await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    const zh = new URL(request.url).pathname.startsWith('/zh/');
    return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TickerLantern</title><body style="font:20px/1.6 system-ui;margin:12vh 8vw;color:#102f50"><h1>TickerLantern</h1><p>${zh ? '你現在處於離線狀態，而這一頁尚未儲存。之前開啟過的頁面仍然可以使用。' : 'You are offline and this page has not been saved yet. Pages you have opened before still work.'}</p><p><a href="${zh ? '/zh/' : '/'}">${zh ? '返回主頁' : 'Back to the home page'}</a></p>`, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
}
// Scripts and styles: the network copy wins so they always match the page; the cache answers offline.
async function freshFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok && response.type === 'basic') cache.put(request, response.clone());
    return response;
  } catch (error) {
    return await cache.match(request) || Response.error();
  }
}
// Fonts and images rarely change: answer from the cache and fill it on first use.
async function cacheFirst(request) {
  const cache = await caches.open(CACHE), hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok && response.type === 'basic') cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || SKIP.test(url.pathname)) return;
  if (request.mode === 'navigate') event.respondWith(pageFirst(request));
  else if (/\.(?:woff2|png|svg)$/.test(url.pathname)) event.respondWith(cacheFirst(request));
  else if (/\.(?:css|js|webmanifest)$/.test(url.pathname)) event.respondWith(freshFirst(request));
});
