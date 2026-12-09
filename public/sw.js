// Service worker minimal (PWA installable) : mise en cache de la coquille, réseau d'abord pour les données.
const CACHE = "lbc-v2";
const SHELL = ["/", "/brand/logo_la_bonne_chute.svg", "/brand/logo_la_bonne_chute_white.svg", "/icons/icon-192.png", "/manifest.webmanifest", "/hors-ligne"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin || req.url.includes("/api/")) return;
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).catch(() => caches.match("/hors-ligne")));
    return;
  }
  e.respondWith(caches.match(req).then((r) => r || fetch(req)));
});
