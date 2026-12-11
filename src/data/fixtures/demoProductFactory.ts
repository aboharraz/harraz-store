// DEMO FIXTURE — synthetic demonstration data only (Phase 6B).
// NOT real inventory, NOT real prices. Loaded ONLY in dev
// (import.meta.env.DEV) or with explicit VITE_DEMO_CATALOG=true via the
// dynamic import in src/data/catalog.ts, so production builds without
// that flag exclude this data from the bundle entirely. Tests seed the
// runtime catalog from this fixture explicitly.

import type { Product, StockStatus } from "../catalog.ts";

export const demoImage = (n: number): string => `/demo-images/demo-${n}.svg`;

/** Build one synthetic demo product. Prices are integer minor units
 *  (piastres). SKUs are DEMO- prefixed so they can never be mistaken
 *  for real SKUs. No reviews, ratings or sales counts — by design. */
export const demoProduct = (slug: string, category: string, brand: string, price: number, wholesale: number, moq: number, stock: StockStatus, extra: Partial<Product> = {}): Product => ({
  slug, category, brand, sku: `DEMO-${slug.toUpperCase()}`,
  priceMinor: price, wholesalePriceMinor: wholesale, moq,
  stockStatus: stock, // in_stock | low | out — exact quantities are never displayed
  stockCap: stock === "out" ? 0 : stock === "low" ? 3 : 40, // internal quantity cap only
  compareAtMinor: null, featured: false, isNew: false,
  images: [demoImage(1), demoImage(2), demoImage(3)],
  name: { ar: "", en: "" }, description: { ar: "", en: "" }, specs: [],
  ...extra,
});
