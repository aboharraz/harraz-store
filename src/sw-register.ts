// Service worker REMOVED 2026-12-18 (owner order, radical fix for
// black screens on phones holding stale shells/chunks). This module
// no longer registers anything; it only sweeps any leftover worker
// registration and caches so returning visitors self-heal.
export function registerServiceWorker(): void {
  try {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.getRegistrations()
        .then((rs) => Promise.all(rs.map((r) => r.unregister())))
        .catch(() => { /* noop */ });
    }
    if (window.caches) {
      caches.keys()
        .then((ks) => Promise.all(ks.map((k) => caches.delete(k))))
        .catch(() => { /* noop */ });
    }
  } catch { /* never block the store */ }
}
