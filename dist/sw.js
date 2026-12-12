// Offline support for meetings on unreliable Wi-Fi. Pages are fetched from the
// network first, so a visitor online always sees the current site; the cached
// copy is used only when the network fails. Fonts and images, which rarely
// change, are answered from the cache.
// The cache name and the list below are filled in by scripts/build-shell.mjs.
const CACHE = 'tl-8d8ca88387e899e9';
const CORE = ["/conversations/keep-it-in-savings","/conversations/cost-of-waiting","/conversations/monthly-plan","/conversations/all-at-once-or-ease-in","/conversations/markets-dropped","/conversations/wait-until-it-settles","/conversations/how-long-to-stay","/conversations/balanced-ride","/conversations/how-much-risk","/conversations/why-diversify","/conversations/asset-classes","/conversations/balanced-middle","/conversations/why-rebalance","/conversations/what-fees-cost","/conversations/tfsa-or-rrsp","/conversations/keep-it-in-a-gic","/conversations/resp-grant","/conversations/which-account-holds-what","/conversations/will-i-have-enough","/conversations/when-to-start-cpp","/conversations/retire-into-a-fall","/conversations/how-long-money-lasts","/conversations/first-home-down-payment","/conversations/what-heirs-receive","/conversations/are-markets-expensive","/conversations/next-ten-years","/","/conversations/","/plan","/markets","/daily-brief","/sentiment","/meeting","/present","/recap","/glossary","/sources-and-method","/analysis","/design-system","/zh/conversations/keep-it-in-savings","/zh/conversations/cost-of-waiting","/zh/conversations/monthly-plan","/zh/conversations/all-at-once-or-ease-in","/zh/conversations/markets-dropped","/zh/conversations/wait-until-it-settles","/zh/conversations/how-long-to-stay","/zh/conversations/balanced-ride","/zh/conversations/how-much-risk","/zh/conversations/why-diversify","/zh/conversations/asset-classes","/zh/conversations/balanced-middle","/zh/conversations/why-rebalance","/zh/conversations/what-fees-cost","/zh/conversations/tfsa-or-rrsp","/zh/conversations/keep-it-in-a-gic","/zh/conversations/resp-grant","/zh/conversations/which-account-holds-what","/zh/conversations/will-i-have-enough","/zh/conversations/when-to-start-cpp","/zh/conversations/retire-into-a-fall","/zh/conversations/how-long-money-lasts","/zh/conversations/first-home-down-payment","/zh/conversations/what-heirs-receive","/zh/conversations/are-markets-expensive","/zh/conversations/next-ten-years","/zh/","/zh/conversations/","/zh/plan","/zh/markets","/zh/daily-brief","/zh/sentiment","/zh/meeting","/zh/present","/zh/recap","/zh/glossary","/zh/sources-and-method","/zh/analysis","/site-theme.css","/shell.js","/locale.css","/locale-preference.js","/favicon.svg","/manifest.webmanifest","/planner-math.js","/planning-record-high-models.js","/planning-trend-rule-models.js","/meet/app.js","/meet/card-kit.js","/meet/cards-a.js","/meet/cards-b.js","/meet/cards.js","/meet/catalog.js","/meet/charts.js","/meet/commentary.js","/meet/daily.js","/meet/facts.js","/meet/format.js","/meet/i18n.js","/meet/meet.css","/meet/models.js","/meet/present.js","/meet/recap.js","/meet/render.js","/meet/sentiment.js","/meet/vendor/qrcode.js","/fonts/besley-latin-wght-normal.woff2","/fonts/source-sans-3-latin-wght-normal.woff2"];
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
