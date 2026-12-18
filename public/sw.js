/* HARRAZ STORE service worker — image & static-asset caching.
   Strategy (Critical Design Direction Update §7):
   - Cache versioning: bump SW_VERSION to invalidate every cache at once.
   - Product/static images: stale-while-revalidate — instant from cache, refreshed
     in the background, so changed product images update on the next visit.
   - Built JS/CSS (content-hashed by Vite): cache-first — the hash IS the version.
   - Navigations: network-first, falling back to the cached app shell offline.
   - NEVER cached: non-GET requests, checkout/admin routes, and any response
     that is not a static asset or image (no private or sensitive data). */
const SW_VERSION = "v57-feedback-recovery-2026-12-18";
const STATIC_CACHE = `harraz-static-${SW_VERSION}`;
const IMAGE_CACHE = `harraz-images-${SW_VERSION}`;
// NOTE: "/" and "/index.html" are deliberately NOT precached — during
// deploy propagation that could store a stale shell pointing at dead
// hashed chunks (black screen). The navigate handler caches the fresh
// shell it actually served, which is the offline fallback.
const PRECACHE = ["/favicon.svg", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/maskable-512.png",
  "/demo-images/demo-1.svg", "/demo-images/demo-2.svg", "/demo-images/demo-3.svg", "/demo-images/demo-4.svg"];

self.addEventListener("install", (event) => {
  // Per-asset precache: cache.addAll is atomic — one missing asset
  // (e.g. an icon not yet published) would reject the whole install
  // and leave the store with NO service worker. Cache what exists.
  event.waitUntil(caches.open(STATIC_CACHE)
    .then((c) => Promise.allSettled(PRECACHE.map((u) => c.add(u))))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  // v57 recovery: purge EVERY cache (stale shells/chunks caused black
  // screens on phones) then reload open clients once onto fresh shell.
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
    .then(() => self.clients.claim())
    .then(() => self.clients.matchAll({ type: "window" }))
    .then((clients) => Promise.all(clients.map((c) => c.navigate(c.url).catch(() => {})))));
});
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return; // never cache writes / order submissions
  const url = new URL(request.url);
  // Product images live on the API origin (DB-backed /media): cache
  // cross-origin image GETs stale-while-revalidate too, capped.
  if (url.origin !== self.location.origin) {
    if (request.destination === "image") {
      event.respondWith((async () => {
        const cache = await caches.open(IMAGE_CACHE);
        const cached = await cache.match(request);
        const network = fetch(request).then(async (res) => {
          if (res.ok || res.type === "opaque") {
            await cache.put(request, res.clone());
            const keys = await cache.keys();
            if (keys.length > 300) await Promise.all(keys.slice(0, keys.length - 300).map((k) => cache.delete(k)));
          }
          return res;
        }).catch(() => cached);
        return cached || network;
      })());
    }
    return;
  }
  if (url.pathname.startsWith("/checkout") || url.pathname.startsWith("/admin") || url.pathname.startsWith("/store-ops")) return; // sensitive flows: network only

  if (request.destination === "image" || url.pathname.startsWith("/demo-images/")) {
    event.respondWith((async () => {
      const cache = await caches.open(IMAGE_CACHE);
      const cached = await cache.match(request);
      const network = fetch(request).then((res) => { if (res.ok) cache.put(request, res.clone()); return res; }).catch(() => cached);
      return cached || network; // stale-while-revalidate
    })());
    return;
  }
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith((async () => {
      const cache = await caches.open(STATIC_CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      const res = await fetch(request);
      if (res.ok) cache.put(request, res.clone());
      return res;
    })());
    return;
  }
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const res = await fetch(request, { cache: "no-store" });
        // Keep the offline shell fresh: without this, /index.html in
        // cache is only as new as the last SW_VERSION bump and can
        // point at hashed assets that no longer exist after deploys.
        if (res.ok) { const cache = await caches.open(STATIC_CACHE); cache.put("/index.html", res.clone()); }
        return res;
      } catch { const cache = await caches.open(STATIC_CACHE); return (await cache.match("/index.html")) || Response.error(); }
    })());
  }
});
