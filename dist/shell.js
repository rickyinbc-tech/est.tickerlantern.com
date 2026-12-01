// Loaded on every page. Registers the offline cache and keeps the reader's
// place (card inputs, agenda link) when the language is switched.
(function () {
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('/sw.js').catch(function () { /* offline support is optional */ }); });
  }
  document.addEventListener('click', function (event) {
    var link = event.target && event.target.closest ? event.target.closest('a[data-tl-lang]') : null;
    if (link && !link.search && (location.search || location.hash)) link.href = link.pathname + location.search + location.hash;
  }, true);
})();
