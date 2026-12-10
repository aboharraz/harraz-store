// Maps the Django catalog API onto the storefront's Product/Category
// shapes (src/data/catalog.ts). Public reads only — the backend exposes
// ACTIVE products in ACTIVE categories to anonymous visitors.
//
// Honest availability mapping: the public API does NOT expose stock
// quantities (stock endpoints are staff-only by design), so an ACTIVE
// product maps to stockStatus "in_stock" with an uncapped stockCap —
// the SERVER remains the final arbiter: it re-validates availability
// and reserves stock atomically at cart/checkout, and its rejection is
// surfaced to the customer. No quantity is ever displayed from this.
import { apiFetch, fetchAllPages } from "./client.ts";
import type { Category, Product } from "../../data/catalog.ts";

interface ApiCategory { id: number; name: string; name_ar: string; slug: string; description?: string; is_active: boolean }
interface ApiImage { id: number; image: string; alt_text: string; sort_order: number }
interface ApiSpec { key: string; value: string }
interface ApiVariant { id: number; sku: string; name: string; price: string; wholesale_price: string | null }
interface ApiProduct {
  id: number; name: string; name_ar: string; slug: string; sku: string;
  category: number; category_slug: string; brand: number | null; brand_name: string | null;
  description: string; base_price: string; compare_at_price: string | null;
  wholesale_price: string | null; min_wholesale_qty: number; status: string;
  is_featured: boolean; variants: ApiVariant[]; images: ApiImage[]; specifications: ApiSpec[];
}

const minor = (decimal: string | null | undefined): number | null =>
  decimal == null ? null : Math.round(Number(decimal) * 100);

export function mapApiProduct(p: ApiProduct): Product {
  const priceMinor = minor(p.base_price) ?? 0;
  const wholesaleMinor = minor(p.wholesale_price) ?? priceMinor;
  const images = [...p.images].sort((a, b) => a.sort_order - b.sort_order).map((i) => i.image);
  return {
    slug: p.slug,
    category: p.category_slug,
    brand: p.brand_name ?? "",
    priceMinor,
    wholesalePriceMinor: wholesaleMinor,
    moq: Math.max(1, p.min_wholesale_qty || 1),
    stockStatus: "in_stock", // ACTIVE in the API = purchasable; server validates real stock at checkout
    stockCap: 1000,          // public API hides quantities (staff-only) — server rejects over-stock at checkout
    compareAtMinor: minor(p.compare_at_price),
    featured: p.is_featured,
    isNew: false,
    images: images.length ? images : ["/demo-images/demo-1.svg"],
    name: { ar: p.name_ar || p.name, en: p.name },
    description: { ar: p.description || "", en: p.description || "" },
    specs: p.specifications.map((s) => ({ k: { ar: s.key, en: s.key }, v: { ar: s.value, en: s.value } })),
    apiId: p.id,
    sku: p.sku,
  };
}

export function mapApiCategory(c: ApiCategory): Category {
  return {
    slug: c.slug,
    name: { ar: c.name_ar || c.name, en: c.name },
    image: "/demo-images/demo-1.svg", // category imagery is not part of the API contract
    blurb: { ar: c.description ?? "", en: c.description ?? "" },
  };
}

// Catalog loading is CACHED (in-memory promise + 5-minute sessionStorage
// snapshot of this PUBLIC, anonymous data). Reason: the backend throttles
// anonymous traffic (100 requests/hour/IP — a deliberate security
// baseline), and a storefront that refetched the whole catalog on every
// page load would throttle real shoppers behind shared NAT IPs. The
// snapshot is keyed/versioned and never contains per-user data.
const CACHE_KEY = "harraz.apiCatalog.v1";
const CACHE_TTL_MS = 5 * 60 * 1000;
let inflight: Promise<{ products: Product[]; categories: Category[] }> | null = null;

export function loadCatalogFromApi(): Promise<{ products: Product[]; categories: Category[] }> {
  if (inflight) return inflight;
  try {
    const raw = window.sessionStorage.getItem(CACHE_KEY);
    if (raw) {
      const snap = JSON.parse(raw) as { at: number; products: Product[]; categories: Category[] };
      if (Date.now() - snap.at < CACHE_TTL_MS) return Promise.resolve({ products: snap.products, categories: snap.categories });
    }
  } catch { /* cache unavailable — fall through to network */ }
  inflight = (async () => {
    const [apiProducts, apiCategories] = await Promise.all([
      fetchAllPages<ApiProduct>("/catalog/products/"),
      apiFetch<ApiCategory[] | { results: ApiCategory[] }>("/catalog/categories/"),
    ]);
    const catList = Array.isArray(apiCategories) ? apiCategories : apiCategories.results;
    const data = {
      products: apiProducts.map(mapApiProduct),
      categories: catList.filter((c) => c.is_active !== false).map(mapApiCategory),
    };
    try { window.sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), ...data })); } catch { /* ignore */ }
    return data;
  })().finally(() => { inflight = null; });
  return inflight;
}
