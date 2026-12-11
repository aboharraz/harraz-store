// Service Worker registration (production only). Typed module; the worker
// itself is the hand-written public/sw.js (no PWA plugin dependency).
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  // Owner fix 2026-12-11: a stale worker kept serving the old scroll-track
  // build after an update (page stuck on the hero). When a NEW worker takes
  // control over an already-controlled page, reload once so the visitor
  // always runs the current build — never on first install, never twice.
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    window.location.reload();
  });
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => {
        reg.update();
        // Owner kept seeing an old build on an already-open page: check
        // for a new worker when returning to the tab and every minute;
        // controllerchange above reloads once when it takes over.
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") reg.update().catch(() => {});
        });
        setInterval(() => reg.update().catch(() => {}), 60000);
      })
      .catch(() => {
        /* caching is a progressive enhancement — never block the store */
      });
  });
}
