// Maps the Django catalog API onto the storefront's Product/Category
// shapes (src/data/catalog.ts). Public reads only.
//
// Availability (CT-10/FE-26): stock fields are used when the catalog
// exposes them (stock_status / availability / available_quantity /
// stock_quantity / in_stock …). When it does not, availability is
// honestly "unknown" with a null cap — never invented in-stock/cap-1000.
// The server remains the final arbiter at cart/checkout.
import { fetchAllPages } from "./client.ts";
import type { Category, Product, StockStatus } from "../../data/catalog.ts";

interface ApiCategory { id: number; name: string; name_ar: string; slug: string; description?: string; is_active: boolean }
interface ApiImage { id: number; image: string; alt_text: string; sort_order: number }
interface ApiSpec { key: string; value: string }
interface ApiVariant { id: number; sku: string; name: string; price: string; wholesale_price?: string | null }
interface ApiProduct {
  id: number; name: string; name_ar: string; slug: string; sku: string;
  category: number; category_slug: string; brand: number | null; brand_name: string | null;
  description: string; base_price: string; compare_at_price: string | null;
  wholesale_price?: string | null; min_wholesale_qty: number; // absent for anon/retail (2026-12-12) status: string;
  is_featured: boolean; variants: ApiVariant[]; images: ApiImage[]; specifications: ApiSpec[];
  // Optional availability contract (used only when present):
  stock_status?: string | null; availability?: string | null;
  available_quantity?: number | null; stock_quantity?: number | null;
  quantity_available?: number | null; available?: number | null;
  in_stock?: boolean | null; is_available?: boolean | null;
}

/** Exact decimal-string → piastres; malformed input yields null, not NaN. */
export function minorFromDecimal(decimal: string | number | null | undefined): number | null {
  if (decimal == null) return null;
  const s = String(decimal).trim();
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const v = Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0") || 0);
  return m[1] ? -v : v;
}
const minor = minorFromDecimal;

export function mapAvailability(p: ApiProduct): { stockStatus: StockStatus; stockCap: number | null } {
  const qtyRaw = p.available_quantity ?? p.stock_quantity ?? p.quantity_available ?? p.available;
  const qty = typeof qtyRaw === "number" && Number.isFinite(qtyRaw) ? Math.max(0, Math.floor(qtyRaw)) : null;
  const rawStatus = String(p.stock_status ?? p.availability ?? "").toLowerCase();
  if (["out", "out_of_stock", "out-of-stock", "unavailable", "sold_out"].includes(rawStatus)) return { stockStatus: "out", stockCap: 0 };
  if (["low", "low_stock", "low-stock"].includes(rawStatus)) return { stockStatus: "low", stockCap: qty };
  if (["in_stock", "in-stock", "available", "in"].includes(rawStatus)) return { stockStatus: qty === 0 ? "out" : "in_stock", stockCap: qty };
  if (qty != null) return { stockStatus: qty === 0 ? "out" : "in_stock", stockCap: qty };
  const flag = p.in_stock ?? p.is_available;
  if (flag === false) return { stockStatus: "out", stockCap: 0 };
  if (flag === true) return { stockStatus: "in_stock", stockCap: null };
  return { stockStatus: "unknown", stockCap: null };
}

export function mapApiProduct(p: ApiProduct): Product {
  const priceMinor = minor(p.base_price) ?? 0;
  // Wholesale price is present ONLY for wholesale accounts; absent =
  // null (never fall back to retail, never invent a wholesale price).
  const wholesaleMinor = minor(p.wholesale_price);
  const images = [...(p.images ?? [])].sort((a, b) => a.sort_order - b.sort_order).map((i) => i.image).filter(Boolean);
  const { stockStatus, stockCap } = mapAvailability(p);
  return {
    slug: p.slug,
    category: p.category_slug,
    brand: p.brand_name ?? "",
    priceMinor,
    wholesalePriceMinor: wholesaleMinor,
    moq: Math.max(1, p.min_wholesale_qty || 1),
    stockStatus,
    stockCap,
    compareAtMinor: minor(p.compare_at_price),
    featured: p.is_featured,
    isNew: false,
    images, // empty → icon placeholder; demo art is never shown for real products
    name: { ar: p.name_ar || p.name, en: p.name },
    description: { ar: p.description || "", en: p.description || "" },
    specs: (p.specifications ?? []).map((s) => ({ k: { ar: s.key, en: s.key }, v: { ar: s.value, en: s.value } })),
    apiId: p.id,
    sku: p.sku,
  };
}

export function mapApiCategory(c: ApiCategory): Category {
  return {
    slug: c.slug,
    name: { ar: c.name_ar || c.name, en: c.name },
    image: "",
    blurb: { ar: c.description ?? "", en: c.description ?? "" },
  };
}

// Catalog cache: in-memory promise + 5-minute sessionStorage snapshot of
// this PUBLIC, anonymous data (anon throttle protection). The snapshot
// is schema-validated and its timestamp clamped (FE-32): a tampered or
// future-dated snapshot is discarded, never trusted.
const CACHE_KEY = "harraz.apiCatalog.v3"; // v3: pre-gating snapshots may hold wholesale prices — never read them
const CACHE_TTL_MS = 5 * 60 * 1000;
let inflight: Promise<{ products: Product[]; categories: Category[] }> | null = null;

function validSnapshot(raw: string): { products: Product[]; categories: Category[] } | null {
  try {
    const snap = JSON.parse(raw) as { at?: unknown; products?: unknown; categories?: unknown };
    const now = Date.now();
    if (typeof snap.at !== "number" || snap.at > now + 60_000 || now - snap.at >= CACHE_TTL_MS) return null;
    if (!Array.isArray(snap.products) || !Array.isArray(snap.categories)) return null;
    // An empty snapshot (e.g. cached before products were imported)
    // must never pin an empty store — always refetch instead.
    if (snap.products.length === 0) return null;
    const okProduct = (x: unknown): boolean => {
      if (!x || typeof x !== "object") return false;
      const p = x as Record<string, unknown>;
      return typeof p.slug === "string" && typeof p.priceMinor === "number" && Number.isFinite(p.priceMinor)
        && (p.wholesalePriceMinor === null || typeof p.wholesalePriceMinor === "number") && (p.stockCap === null || typeof p.stockCap === "number")
        && typeof p.name === "object" && p.name !== null;
    };
    const okCategory = (x: unknown): boolean => {
      if (!x || typeof x !== "object") return false;
      const c = x as Record<string, unknown>;
      return typeof c.slug === "string" && typeof c.name === "object" && c.name !== null;
    };
    if (!snap.products.every(okProduct) || !snap.categories.every(okCategory)) return null;
    // Snapshots are public data only: a wholesale number here can
    // only be tampered in, so strip it rather than trust it.
    const products = (snap.products as Product[]).map(
      (p) => ({ ...p, wholesalePriceMinor: null }));
    return { products, categories: snap.categories as Category[] };
  } catch { return null; }
}

export function loadCatalogFromApi(force = false): Promise<{ products: Product[]; categories: Category[] }> {
  if (inflight) return inflight;
  if (!force) {
    try {
      const raw = window.sessionStorage.getItem(CACHE_KEY);
      if (raw) { const snap = validSnapshot(raw); if (snap) return Promise.resolve(snap); }
    } catch { /* cache unavailable — fall through to network */ }
  }
  inflight = (async () => {
    // page_size=200 (backend max): 553 products = 3 parallel pages
    // instead of 28 sequential ones (2026-12-12 mobile empty-store fix).
    // Categories likewise — the old single fetch silently truncated
    // 31 categories to the first 20.
    const [apiProducts, catList] = await Promise.all([
      fetchAllPages<ApiProduct>("/catalog/products/?page_size=200"),
      fetchAllPages<ApiCategory>("/catalog/categories/?page_size=200"),
    ]);
    const data = {
      products: apiProducts.map(mapApiProduct),
      categories: (catList ?? []).filter((c) => c.is_active !== false).map(mapApiCategory),
    };
    // Never persist wholesale prices to web storage: a catalog that
    // carries any (wholesale session) is memory-only.
    if (!data.products.some((p) => p.wholesalePriceMinor != null)) {
      try { window.sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), ...data })); } catch { /* ignore */ }
    }
    return data;
  })().finally(() => { inflight = null; });
  return inflight;
}
