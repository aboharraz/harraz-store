/* HARRAZ STORE service worker KILL SWITCH (2026-12-18, owner order:
   radical fix for black screens). The caching SW is REMOVED.
   This file exists only so phones still holding an old worker update
   to it, whereupon it: deletes every cache, unregisters itself, and
   reloads open pages once from the network. No fetch handler, no
   caching — after this, the store runs with NO service worker. */
self.addEventListener("install", () => { self.skipWaiting(); });
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    } catch (e) { /* continue to unregister regardless */ }
    try { await self.registration.unregister(); } catch (e) { /* noop */ }
    try {
      const clients = await self.clients.matchAll({ type: "window" });
      await Promise.all(clients.map((c) => {
        try {
          const u = new URL(c.url);
          if (!u.searchParams.has("fresh")) {
            u.searchParams.set("fresh", String(Date.now()));
            return c.navigate(u.toString()).catch(() => {});
          }
        } catch (e) { /* noop */ }
        return Promise.resolve();
      }));
    } catch (e) { /* noop */ }
  })());
});
