import type { Product } from "../../data/catalog.ts";
export type PriceMode = "retail" | "wholesale";
export interface PricedLine {
  slug: string; product: Product; qty: number; mode: PriceMode;
  variantId?: number; variantName?: string;
  /** The price actually applied to this line, decided ONLY by the total
   *  quantity of THIS product (see cartTotals) — never by the line mode. */
  appliedMode: PriceMode;
  /** True when this product's total quantity reached its own MOQ. */
  wholesaleUnlocked: boolean;
  unitMinor: number; totalMinor: number; ok: boolean; reason: string | null;
}
// Centralised pricing (Spec: pricing integrity). All money in integer minor units.
//
// DUAL-PRICING RULE (owner decision, 2026-12-12, superseding 2026-12-07
// quantity-alone): wholesale prices are NEVER public.
//  - Wholesale applies ONLY to an authenticated wholesale account
//    (isWholesaleAccount) AND when the total quantity of THAT SAME
//    product reaches that product's own MOQ (30 for current intake).
//    All lines of the same product aggregate; different products never
//    combine. Guests/retail accounts always price retail.
//  - The API omits wholesale_price entirely for non-wholesale users, so
//    product.wholesalePriceMinor is null for them — display code must
//    treat null as "not visible", never substitute the retail price.
//  - A line's stored `mode` is purchase intent only; it never grants
//    a price by itself.
// Client-side values are display-only; the backend re-verifies server-side.
export function unitPriceMinor(product: Product, mode: PriceMode, isWholesaleAccount = false): number {
  return mode === "wholesale" && isWholesaleAccount && product.wholesalePriceMinor != null
    ? product.wholesalePriceMinor : product.priceMinor;
}
export function wholesaleEligible(product: Product, aggregatedQty: number, isWholesaleAccount = false): boolean {
  return isWholesaleAccount && product.wholesalePriceMinor != null && aggregatedQty >= product.moq;
}
/** Pricing outcome for one product at a given TOTAL quantity of that product. */
export function resolveProductPricing(product: Product, totalQtyOfProduct: number, isWholesaleAccount = false): { unlocked: boolean; appliedMode: PriceMode; unitMinor: number; remainingToUnlock: number } {
  const unlocked = wholesaleEligible(product, totalQtyOfProduct, isWholesaleAccount);
  return {
    unlocked,
    appliedMode: unlocked ? "wholesale" : "retail",
    unitMinor: unlocked && product.wholesalePriceMinor != null ? product.wholesalePriceMinor : product.priceMinor,
    remainingToUnlock: Math.max(0, product.moq - totalQtyOfProduct),
  };
}
export function priceLine(product: Product, qty: number, mode: PriceMode, isWholesaleAccount = false): { ok: boolean; reason: string | null; unitMinor: number; totalMinor: number } {
  // Single-line helper (no cart context): a wholesale-intent line is judged
  // on its own quantity. Cart pricing goes through cartTotals, which
  // aggregates every line of the same product first.
  if (mode === "wholesale" && !wholesaleEligible(product, qty, isWholesaleAccount)) {
    return { ok: false, reason: "below_moq", unitMinor: product.priceMinor, totalMinor: product.priceMinor * qty };
  }
  const unitMinor = unitPriceMinor(product, mode, isWholesaleAccount);
  return { ok: true, reason: null, unitMinor, totalMinor: unitMinor * qty };
}
export function discountPercent(product: Product): number {
  if (!product.compareAtMinor || product.compareAtMinor <= product.priceMinor) return 0;
  return Math.round((1 - product.priceMinor / product.compareAtMinor) * 100);
}
export function cartTotals(lines: { slug: string; product: Product; qty: number; mode: PriceMode; variantId?: number }[], isWholesaleAccount = false): { lines: PricedLine[]; subtotalMinor: number; compareTotalMinor: number; savingsMinor: number; hasProblems: boolean } {
  // Aggregate the quantity per product across ALL of that product's lines
  // (any mode — modes are intent labels, and a product's variant lines are
  // separate lines of the same product). Different products are keyed
  // separately, so their quantities can never combine toward a threshold.
  const aggregated = new Map<string, number>();
  for (const l of lines) aggregated.set(l.product.slug, (aggregated.get(l.product.slug) ?? 0) + l.qty);
  let subtotal = 0; let compareTotal = 0; const priced: PricedLine[] = lines.map((l) => {
    const totalQty = aggregated.get(l.product.slug) ?? l.qty;
    const resolved = resolveProductPricing(l.product, totalQty, isWholesaleAccount);
    // A selected variant prices from ITS OWN price (FE-13); wholesale
    // variant price only when unlocked AND the API sent it. A stale
    // variant id (variant gone from the catalog) falls back to the
    // product price for display — the server re-prices at checkout
    // and its total is final (shown as a diff on the hand-off).
    const variant = l.variantId != null ? (l.product.variants ?? []).find((v) => v.id === l.variantId) : undefined;
    const unitMinor = variant
      ? (resolved.unlocked && variant.wholesalePriceMinor != null ? variant.wholesalePriceMinor : variant.priceMinor)
      : resolved.unitMinor;
    const lineTotal = unitMinor * l.qty;
    subtotal += lineTotal;
    // Baseline ("was") total: compareAt counts only when it actually
    // exceeds the live price — the same guard discountPercent uses for
    // display. (Phase 1c fix: previously a compareAt below the price
    // silently dragged the baseline under the real total.)
    const baselineUnit = variant ? Math.max(variant.priceMinor, unitMinor)
      : l.product.compareAtMinor && l.product.compareAtMinor > l.product.priceMinor ? l.product.compareAtMinor : l.product.priceMinor;
    compareTotal += baselineUnit * l.qty;
    // A wholesale-INTENT line whose product has not reached its MOQ yet is
    // a problem line: it is priced at retail until the product qualifies
    // (existing behaviour, preserved). Every other line is fine.
    const ok = !(l.mode === "wholesale" && !resolved.unlocked);
    return {
      ...l,
      appliedMode: resolved.appliedMode, wholesaleUnlocked: resolved.unlocked,
      ...(variant ? { variantName: variant.name } : {}),
      unitMinor, totalMinor: lineTotal,
      ok, reason: ok ? null : "below_moq",
    };
  });
  return { lines: priced, subtotalMinor: subtotal, compareTotalMinor: compareTotal, savingsMinor: Math.max(0, compareTotal - subtotal), hasProblems: priced.some((l) => !l.ok) };
}

/** Current Offers (Ahmed 2026-12-12): the single HIGHEST-discount
 *  offer from EACH category — one top offer per non-empty category,
 *  grouped/labelled by category — instead of a flat top-N overall
 *  (which let one big category crowd out every other type). Only
 *  real discounts (discountPercent > 0) qualify; categories with no
 *  discounted product produce no group. Groups are ordered by that
 *  offer's discount desc (tie: higher price, then slug — stable). */
export interface CategoryTopOffer {
  categorySlug: string;
  product: Product;
  discountPercent: number;
}
export function topOfferPerCategory(
  products: Product[],
  categorySlugs?: Iterable<string>,
): CategoryTopOffer[] {
  const allowed = categorySlugs ? new Set(categorySlugs) : null;
  const best = new Map<string, CategoryTopOffer>();
  for (const product of products) {
    if (allowed && !allowed.has(product.category)) continue;
    const pct = discountPercent(product);
    if (pct <= 0) continue;
    const current = best.get(product.category);
    if (!current
        || pct > current.discountPercent
        || (pct === current.discountPercent && product.priceMinor > current.product.priceMinor)
        || (pct === current.discountPercent && product.priceMinor === current.product.priceMinor
            && product.slug < current.product.slug)) {
      best.set(product.category, { categorySlug: product.category, product, discountPercent: pct });
    }
  }
  return [...best.values()].sort((a, b) =>
    b.discountPercent - a.discountPercent
    || b.product.priceMinor - a.product.priceMinor
    || a.categorySlug.localeCompare(b.categorySlug));
}

/** Admin profit preview (EGP, not minor units): profit per unit =
 *  sale − supplier cost; margin % = profit / sale × 100. Empty /
 *  invalid / negative inputs yield nulls (render "—", never invent);
 *  a zero sale price keeps the profit but nulls the margin (no
 *  division by zero). Display-only — the backend recomputes. */
export function profitPreview(
  saleEgp: unknown,
  costEgp: unknown,
): { profit: number | null; marginPct: number | null } {
  const parse = (v: unknown): number | null => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };
  const sale = parse(saleEgp);
  const cost = parse(costEgp);
  if (sale === null || cost === null) return { profit: null, marginPct: null };
  const profit = sale - cost;
  return { profit, marginPct: sale > 0 ? (profit / sale) * 100 : null };
}
