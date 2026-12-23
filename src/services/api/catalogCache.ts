// Persistent public-catalog cache (stale-while-revalidate, 2026-12-12).
//
// Ahmed asked for temporary cached data so products show instantly
// instead of a loading/empty store on every visit. Strategy:
// - Persist the last good PUBLIC catalog (products + categories) in
//   IndexedDB (localStorage fallback) with version + timestamp.
// - On load, render the cached catalog immediately, then always
//   revalidate from the API in the background and replace UI + cache.
// - Hard expiry 24h: older snapshots are discarded, never rendered.
// - SECURITY: only public fields are ever cached. wholesalePriceMinor
//   is stripped to null before writing and again on read, so a
//   wholesale session can never persist wholesale prices to disk and
//   no account ever sees stale wholesale pricing from cache —
//   wholesale prices always come from a live authenticated fetch.
//   cost_price never reaches the frontend at all.
// - An empty catalog is never cached (it would pin an empty store).
// - Every failure (quota, parse, private mode) degrades to network.
import type { Category, Product } from "../../data/catalog.ts";

export interface CachedCatalog {
  products: Product[];
  categories: Category[];
  at: number;
}

export const CATALOG_CACHE_VERSION = 4; // v4: supplier_code on products
export const CATALOG_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24h hard expiry
const DB_NAME = "harraz-catalog-cache";
const STORE = "snapshots";
const KEY = "public-catalog";
const LS_KEY = "harraz.apiCatalog.idbFallback.v1";

/** Public-fields-only copy: wholesale price can never enter the cache. */
export function stripForCache(data: { products: Product[]; categories: Category[] }): { products: Product[]; categories: Category[] } {
  return {
    products: data.products.map((p) => ({
      ...p,
      wholesalePriceMinor: null,
      variants: (p.variants ?? []).map((v) => ({ ...v, wholesalePriceMinor: null })),
    })),
    categories: data.categories,
  };
}

function okProduct(x: unknown): boolean {
  if (!x || typeof x !== "object") return false;
  const p = x as Record<string, unknown>;
  return typeof p.slug === "string" && typeof p.priceMinor === "number" && Number.isFinite(p.priceMinor)
    && (p.stockCap === null || typeof p.stockCap === "number")
    && typeof p.name === "object" && p.name !== null;
}
function okCategory(x: unknown): boolean {
  if (!x || typeof x !== "object") return false;
  const c = x as Record<string, unknown>;
  return typeof c.slug === "string" && typeof c.name === "object" && c.name !== null;
}

/** Validate a raw snapshot (from IDB or localStorage). Null = discard. */
export function validateSnapshot(raw: unknown, now: number = Date.now()): CachedCatalog | null {
  try {
    if (!raw || typeof raw !== "object") return null;
    const snap = raw as { version?: unknown; at?: unknown; products?: unknown; categories?: unknown };
    if (snap.version !== CATALOG_CACHE_VERSION && snap.version !== 1 && snap.version !== 2 && snap.version !== 3) return null; // v1 accepted: version bump must not pin an empty store
    if (typeof snap.at !== "number" || !Number.isFinite(snap.at)) return null;
    if (snap.at > now + 60_000) return null; // future-dated: tampered/clock skew
    if (now - snap.at >= CATALOG_CACHE_MAX_AGE_MS) return null; // hard expiry
    if (!Array.isArray(snap.products) || !Array.isArray(snap.categories)) return null;
    if (snap.products.length === 0) return null; // never pin an empty store
    if (!snap.products.every(okProduct) || !snap.categories.every(okCategory)) return null;
    // Defence in depth: strip wholesale again on read.
    const clean = stripForCache({ products: snap.products as Product[], categories: snap.categories as Category[] });
    return { ...clean, at: snap.at };
  } catch { return null; }
}

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
}

async function idbGet(): Promise<unknown> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE, "readonly").objectStore(STORE).get(KEY);
      req.onsuccess = () => { db.close(); resolve(req.result ?? null); };
      req.onerror = () => { db.close(); resolve(null); };
    } catch { db.close(); resolve(null); }
  });
}

async function idbPut(value: unknown): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(value, KEY);
      tx.oncomplete = () => { db.close(); resolve(true); };
      tx.onerror = () => { db.close(); resolve(false); };
      tx.onabort = () => { db.close(); resolve(false); };
    } catch { db.close(); resolve(false); }
  });
}

/** Last good public catalog, or null. Never throws. */
export async function readCachedCatalog(): Promise<CachedCatalog | null> {
  const fromIdb = validateSnapshot(await idbGet());
  if (fromIdb) return fromIdb;
  try {
    const raw = window.localStorage.getItem(LS_KEY);
    if (raw) return validateSnapshot(JSON.parse(raw));
  } catch { /* private mode / parse error — network only */ }
  return null;
}

/** Persist public catalog. Empty catalogs and wholesale data never cached. */
export async function writeCachedCatalog(data: { products: Product[]; categories: Category[] }): Promise<void> {
  if (!data.products || data.products.length === 0) return;
  const snapshot = { version: CATALOG_CACHE_VERSION, at: Date.now(), ...stripForCache(data) };
  if (await idbPut(snapshot)) return;
  try { window.localStorage.setItem(LS_KEY, JSON.stringify(snapshot)); } catch { /* quota — ignore */ }
}
