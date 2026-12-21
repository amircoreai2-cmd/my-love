// Network first, cache as the offline fallback: a new release reaches everyone on their next visit
// (the previous cache-first worker kept serving the old app.js forever).
const CACHE = "my-love-shell-v5";
const ASSETS = ["./", "./index.html", "./styles.css", "./app.js", "./i18n.js", "./export.js", "./manifest.webmanifest", "./icons/logo-mark-128.png", "./icons/icon-192.png"];
self.addEventListener("install", event => { self.skipWaiting(); event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS))); });
self.addEventListener("activate", event => event.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (url.origin === location.origin && event.request.method === "GET") {
    event.respondWith(
      fetch(event.request)
        .then(res => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(event.request, copy)); } return res; })
        .catch(() => caches.match(event.request))
    );
  }
});
