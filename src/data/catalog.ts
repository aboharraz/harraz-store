// Runtime catalog store (Phase 6B): types + the live product/category
// arrays every storefront module reads, plus where the data came from.
//
// This module contains NO product data. Production data comes from the
// Django API (src/services/api/catalogApi.ts, swapped in by AppProviders
// via setCatalogData). The synthetic demo catalog lives in
// src/data/fixtures/ and is loaded ONLY through the gated dynamic
// import in loadDemoCatalog() below — dev builds
// (import.meta.env.DEV) or an explicit VITE_DEMO_CATALOG=true opt-in —
// so a production build without that flag excludes the demo data from
// the bundle entirely. API failure/emptiness in production surfaces as
// the honest api-error/api-empty states (StoreLayout banners), never
// demo products masquerading as the real store.
//
// PRODUCTS/CATEGORIES/BRANDS are `let` live bindings: setCatalogData()
// replaces them and every existing importer sees the swap.
// subscribeCatalog() lets React (CatalogContext) re-render consumers
// when the catalog arrives or changes source.
import type { QualityClass } from "../domain/quality/quality.ts";
import type { SupplierCode } from "../domain/supplier/supplier.ts";

export type LocaleCode = "ar" | "en";
export interface LocalizedText { ar: string; en: string }
export type StockStatus = "in_stock" | "low" | "out" | "unknown"; // unknown = API exposes no availability (CT-10) — never presented as in-stock
export interface Category { slug: string; name: LocalizedText; image: string; blurb: LocalizedText }
export interface ProductSpec { k: LocalizedText; v: LocalizedText }
/** A purchasable variant as provided by the API (FE-13: variants were
 *  silently dropped by the mapper). wholesalePriceMinor is null unless
 *  the API sent it — same wholesale-visibility rule as the product. */
export interface ProductVariant {
  id: number; sku: string; name: string;
  priceMinor: number; wholesalePriceMinor: number | null;
}
export interface Product {
  slug: string; category: string; brand: string;
  priceMinor: number; /** null unless the API sent it — wholesale prices exist only for wholesale accounts (2026-12-12). */ wholesalePriceMinor: number | null; moq: number;
  stockStatus: StockStatus; /** null = quantity unknown (API mode without stock fields); never invent a cap. */ stockCap: number | null;
  compareAtMinor: number | null; featured: boolean; isNew: boolean;
  images: string[]; name: LocalizedText; description: LocalizedText; specs: ProductSpec[];
  /** Phase 2 (API mode only): the Django product id + real SKU. Absent in demo data. */
  apiId?: number; sku?: string;
  /** API variants (empty/absent when the product has none). */
  variants?: ProductVariant[];
  /** Price segment from the API (supplier-cost based); absent/unknown = UNCLASSIFIED. Product page only, never cards. */
  qualityClass?: QualityClass;
  /** Two-letter supplier code (product page only); null/absent = unassigned, show nothing. */
  supplierCode?: SupplierCode | null;
}
export const loc = (locale: string): LocaleCode => (locale === "en" ? "en" : "ar");

export type CatalogSource = "demo" | "api" | "api-empty" | "api-loading" | "api-error";

// import.meta.env is undefined under Node (unit tests import this
// module); the typeof guard keeps that safe while Vite still replaces
// each import.meta.env.* access with a build-time literal, which is
// what lets the bundler drop the demo fixture from production builds.
const _apiConfigured = typeof import.meta.env !== "undefined" && Boolean(import.meta.env.VITE_API_BASE_URL);
const _demoOptIn = typeof import.meta.env !== "undefined" && import.meta.env.VITE_DEMO_CATALOG === "true";
const _isDev = typeof import.meta.env !== "undefined" && import.meta.env.DEV === true;

/** True only when the demo fixture may be loaded at all: a dev build
 *  with no API configured, or the explicit VITE_DEMO_CATALOG=true
 *  opt-in (labelled demo / API-mode demo fallback). In a production
 *  build without the flag this is a compile-time false and the
 *  dynamic import below — and the whole fixture — is excluded. */
export const demoCatalogEnabled: boolean = (_isDev || _demoOptIn) && (!_apiConfigured || _demoOptIn);

// Initial source: demo only when the fixture is actually going to load;
// api-loading when an API is configured and demo is not opted into;
// otherwise (production, no API, no demo flag) an honest empty state —
// the store must never silently run synthetic data (CT-19).
export let catalogSource: CatalogSource = demoCatalogEnabled ? "demo" : _apiConfigured ? "api-loading" : "api-empty";

export let PRODUCTS: Product[] = [];
export let CATEGORIES: Category[] = [];
export let BRANDS: string[] = [];

const _listeners = new Set<() => void>();
export function subscribeCatalog(listener: () => void): () => void {
  _listeners.add(listener);
  return () => { _listeners.delete(listener); };
}

export function setCatalogData(products: Product[], categories: Category[], source: CatalogSource): void {
  PRODUCTS = products;
  CATEGORIES = categories;
  BRANDS = [...new Set(products.map((p) => p.brand))].sort();
  catalogSource = source;
  for (const listener of _listeners) listener();
}

let _demoLoad: Promise<void> | null = null;
/** Load the labelled demo fixture (dev / explicit opt-in only).
 *  No-op in production without VITE_DEMO_CATALOG=true. Never
 *  overwrites real API data that arrived first; a failed fixture
 *  load becomes the visible api-error state, not a silent empty
 *  store. Safe to call repeatedly (single in-flight load; a failed
 *  load may be retried). */
export function loadDemoCatalog(): Promise<void> {
  if (!demoCatalogEnabled) return Promise.resolve();
  _demoLoad ??= (async () => {
    try {
      const fixture = await import("./fixtures/demoCatalog.ts");
      if (catalogSource === "demo") setCatalogData(fixture.DEMO_PRODUCTS, fixture.DEMO_CATEGORIES, "demo");
    } catch (err) {
      console.error("Demo catalog failed to load.", err);
      _demoLoad = null; // allow an explicit retry
      if (catalogSource === "demo") setCatalogData([], [], "api-error");
    }
  })();
  return _demoLoad;
}

export const GOVERNORATES = [
  { ar: "القاهرة", en: "Cairo" }, { ar: "الجيزة", en: "Giza" }, { ar: "الإسكندرية", en: "Alexandria" },
  { ar: "الدقهلية", en: "Dakahlia" }, { ar: "الشرقية", en: "Sharqia" }, { ar: "الغربية", en: "Gharbia" },
  { ar: "المنوفية", en: "Monufia" }, { ar: "القليوبية", en: "Qalyubia" }, { ar: "البحيرة", en: "Beheira" },
  { ar: "كفر الشيخ", en: "Kafr El Sheikh" }, { ar: "دمياط", en: "Damietta" }, { ar: "بورسعيد", en: "Port Said" },
  { ar: "الإسماعيلية", en: "Ismailia" }, { ar: "السويس", en: "Suez" }, { ar: "الفيوم", en: "Faiyum" },
  { ar: "بني سويف", en: "Beni Suef" }, { ar: "المنيا", en: "Minya" }, { ar: "أسيوط", en: "Asyut" },
  { ar: "سوهاج", en: "Sohag" }, { ar: "قنا", en: "Qena" }, { ar: "الأقصر", en: "Luxor" },
  { ar: "أسوان", en: "Aswan" }, { ar: "البحر الأحمر", en: "Red Sea" }, { ar: "مطروح", en: "Matrouh" },
  { ar: "شمال سيناء", en: "North Sinai" }, { ar: "جنوب سيناء", en: "South Sinai" }, { ar: "الوادي الجديد", en: "New Valley" },
];
export const getProduct = (slug: string): Product | undefined => PRODUCTS.find((p) => p.slug === slug);
export const getCategory = (slug: string): Category | undefined => CATEGORIES.find((c) => c.slug === slug);
export const productsInCategory = (slug: string): Product[] => PRODUCTS.filter((p) => p.category === slug);

/** Frontend-defensive empty-category filter (2026-12-12): a category is
 *  only ever RENDERED (home grid, hero orbit, categories page, footer,
 *  desktop nav, listing facets) when the loaded catalog holds at least
 *  one product in it (product.category === category.slug). The backend
 *  public list also excludes empties; this guards stale caches and any
 *  list that still carries them. Pure + injectable for unit tests;
 *  defaults read the live PRODUCTS/CATEGORIES bindings. */
export function visibleCategories(
  categories: Category[] = CATEGORIES,
  products: Product[] = PRODUCTS,
): Category[] {
  if (products.length === 0) return [];
  const stocked = new Set(products.map((p) => p.category));
  return categories.filter((c) => stocked.has(c.slug));
}
