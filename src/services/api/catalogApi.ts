// Maps the Django catalog API onto the storefront's Product/Category
// shapes (src/data/catalog.ts). Public reads only.
//
// Availability (CT-10/FE-26): stock fields are used when the catalog
// exposes them (stock_status / availability / available_quantity /
// stock_quantity / in_stock …). When it does not, availability is
// honestly "unknown" with a null cap — never invented in-stock/cap-1000.
// The server remains the final arbiter at cart/checkout.
import { fetchAllPages } from "./client.ts";
import { readCachedCatalog, writeCachedCatalog } from "./catalogCache.ts";
import type { Category, Product, StockStatus } from "../../data/catalog.ts";
import { normalizeQuality } from "../../domain/quality/quality.ts";
import { normalizeSupplierCode } from "../../domain/supplier/supplier.ts";
import { cleanLocalizedProductContent } from "../../domain/product/productContent.ts";

interface ApiCategory { id: number; name: string; name_ar: string; slug: string; description?: string; is_active: boolean }
interface ApiImage { id: number; image: string; alt_text: string; sort_order: number }
interface ApiSpec { key: string; value: string }
interface ApiVariant { id: number; sku: string; name: string; name_ar?: string; price: string; wholesale_price?: string | null }
interface ApiProduct {
  id: number; name: string; name_ar: string; slug: string; sku: string;
  category: number; category_slug: string; brand: number | null; brand_name: string | null;
  description: string; base_price: string; compare_at_price: string | null;
  wholesale_price?: string | null; min_wholesale_qty: number; // absent for anon/retail (2026-12-12) status: string;
  is_featured: boolean; quality_class?: string | null; price_segment?: string | null; supplier_code?: string | null; variants: ApiVariant[]; images: ApiImage[]; specifications: ApiSpec[];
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
  // Intake rows pack Colors/Warranty/Discount into description and
  // repeat them as specifications. Clean once at the API boundary so
  // every surface receives customer-ready, non-duplicated content.
  const content = cleanLocalizedProductContent(
    { ar: p.description || "", en: p.description || "" },
    p.specifications ?? [],
  );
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
    description: content.description,
    specs: content.specs,
    apiId: p.id,
    sku: p.sku,
    qualityClass: normalizeQuality(p.quality_class ?? p.price_segment),
    supplierCode: normalizeSupplierCode(p.supplier_code),
    // Variants are real purchasable options (FE-13) — map them, never
    // drop them. A malformed variant (no id / no price) is skipped
    // rather than invented; wholesale stays null unless sent.
    variants: (p.variants ?? [])
      .filter((v) => v && typeof v.id === "number" && minor(v.price) != null)
      .map((v) => ({
        id: v.id, sku: v.sku ?? "", name: v.name_ar || v.name || v.sku || "",
        priceMinor: minor(v.price) ?? priceMinor,
        wholesalePriceMinor: minor(v.wholesale_price),
      })),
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

// Catalog loading: stale-while-revalidate (2026-12-12, Ahmed: cached
// data so products show instantly). The last good PUBLIC catalog is
// persisted in IndexedDB (catalogCache.ts, 24h hard expiry, wholesale
// prices stripped). On load the cached catalog is handed to onCached
// for immediate render, then the API is always revalidated in the
// background and UI + cache are replaced with fresh data. If the
// network fails, the cached catalog is returned instead of an error
// state. force=true (retry / auth change) skips the cache entirely so
// wholesale pricing always comes from a live authenticated fetch.
let inflight: Promise<{ products: Product[]; categories: Category[] }> | null = null;

async function fetchFreshCatalog(): Promise<{ products: Product[]; categories: Category[] }> {
  // page_size=200 (backend max): 553 products = 3 parallel pages
  // instead of 28 sequential ones (2026-12-12 mobile empty-store fix).
  // Categories likewise — the old single fetch silently truncated
  // 31 categories to the first 20.
  // Render free tier cold-starts can take ~50s; the default 15s GET
  // timeout turned that into an empty store (2026-12-13 screenshot).
  // Catalog reads get a 75s budget and the caller retries.
  const [apiProducts, catList] = await Promise.all([
    fetchAllPages<ApiProduct>("/catalog/products/?page_size=200", 75000),
    fetchAllPages<ApiCategory>("/catalog/categories/?page_size=200", 75000),
  ]);
  const data = {
    products: apiProducts.map(mapApiProduct),
    categories: (catList ?? []).filter((c) => c.is_active !== false).map(mapApiCategory),
  };
  // Persist public fields only (strip inside writeCachedCatalog);
  // empty catalogs are never cached. Fire-and-forget.
  void writeCachedCatalog(data);
  return data;
}

export function loadCatalogFromApi(
  force = false,
  onCached?: (data: { products: Product[]; categories: Category[] }) => void,
): Promise<{ products: Product[]; categories: Category[] }> {
  if (inflight) return inflight;
  inflight = (async () => {
    const cached = force ? null : await readCachedCatalog();
    if (cached) {
      try { onCached?.({ products: cached.products, categories: cached.categories }); } catch { /* render callback */ }
    }
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await fetchFreshCatalog();
      } catch (err) {
        lastErr = err;
        if (attempt < 2) await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      }
    }
    {
      const err = lastErr;
      if (cached) return { products: cached.products, categories: cached.categories };
      throw err;
    }
  })().finally(() => { inflight = null; });
  return inflight;
}
