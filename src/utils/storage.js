// Persistence gateway (Spec Sections 1.4, 9).
// localStorage: allow-listed device preferences ONLY (cart/wishlist/compare/
// recently-viewed keys, language, notification read-state, consented profile).
// IndexedDB: demo OPERATIONAL data (synthetic only) via the mock services.
// This module is the only place that touches either store directly.
const ALLOW_LIST = new Set([
  "harraz.locale", "harraz.cart", "harraz.wishlist", "harraz.compare",
  "harraz.recentlyViewed", "harraz.notificationReadState", "harraz.savedProfile",
]);
export function storageGet(key) {
  if (!ALLOW_LIST.has(key)) throw new Error(`Storage key not allow-listed: ${key}`);
  try { const v = window.localStorage.getItem(key); return v ? JSON.parse(v) : null; } catch { return null; }
}
export function storageSet(key, value) {
  if (!ALLOW_LIST.has(key)) throw new Error(`Storage key not allow-listed: ${key}`);
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* quota/unavailable */ }
}
export function storageRemove(key) {
  if (!ALLOW_LIST.has(key)) throw new Error(`Storage key not allow-listed: ${key}`);
  try { window.localStorage.removeItem(key); } catch { /* ignore */ }
}
// IndexedDB demo store access is implemented with the mock services in Phase 1c
// (Spec 1.4). No operational records are ever written to localStorage.
