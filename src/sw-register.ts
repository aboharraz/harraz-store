// Service Worker registration (production only). Typed module; the worker
// itself is the hand-written public/sw.js (no PWA plugin dependency).
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* caching is a progressive enhancement — never block the store */
    });
  });
}
