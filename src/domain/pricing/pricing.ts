import type { Product } from "../../data/catalog.ts";
export type PriceMode = "retail" | "wholesale";
export interface PricedLine {
  slug: string; product: Product; qty: number; mode: PriceMode;
  /** The price actually applied to this line, decided ONLY by the total
   *  quantity of THIS product (see cartTotals) — never by the line mode. */
  appliedMode: PriceMode;
  /** True when this product's total quantity reached its own MOQ. */
  wholesaleUnlocked: boolean;
  unitMinor: number; totalMinor: number; ok: boolean; reason: string | null;
}
// Centralised pricing (Spec: pricing integrity). All money in integer minor units.
//
// DUAL-PRICING RULE (owner decision, 2026-12-07):
//  - Every product has a retail price and a wholesale price, plus its OWN
//    minimum quantity (MOQ) configured per product — there is no universal
//    threshold anywhere in this module.
//  - The wholesale unit price applies ONLY when the total quantity of THAT
//    SAME product reaches that product's MOQ. All lines of the same product
//    (e.g. its variants, or lines added at different times) aggregate toward
//    that product's MOQ. Quantities of DIFFERENT products NEVER combine.
//  - Pricing is a function of the per-product total quantity only. A line's
//    stored `mode` is the customer's purchase intent (used for labels and
//    order snapshots); it never gates or grants a price by itself.
// Client-side values are display-only; the backend re-verifies server-side.
export function unitPriceMinor(product: Product, mode: PriceMode): number {
  return mode === "wholesale" ? product.wholesalePriceMinor : product.priceMinor;
}
export function wholesaleEligible(product: Product, aggregatedQty: number): boolean {
  return aggregatedQty >= product.moq;
}
/** Pricing outcome for one product at a given TOTAL quantity of that product. */
export function resolveProductPricing(product: Product, totalQtyOfProduct: number): { unlocked: boolean; appliedMode: PriceMode; unitMinor: number; remainingToUnlock: number } {
  const unlocked = wholesaleEligible(product, totalQtyOfProduct);
  return {
    unlocked,
    appliedMode: unlocked ? "wholesale" : "retail",
    unitMinor: unlocked ? product.wholesalePriceMinor : product.priceMinor,
    remainingToUnlock: Math.max(0, product.moq - totalQtyOfProduct),
  };
}
export function priceLine(product: Product, qty: number, mode: PriceMode): { ok: boolean; reason: string | null; unitMinor: number; totalMinor: number } {
  // Single-line helper (no cart context): a wholesale-intent line is judged
  // on its own quantity. Cart pricing goes through cartTotals, which
  // aggregates every line of the same product first.
  if (mode === "wholesale" && !wholesaleEligible(product, qty)) {
    return { ok: false, reason: "below_moq", unitMinor: product.priceMinor, totalMinor: product.priceMinor * qty };
  }
  const unitMinor = unitPriceMinor(product, mode);
  return { ok: true, reason: null, unitMinor, totalMinor: unitMinor * qty };
}
export function discountPercent(product: Product): number {
  if (!product.compareAtMinor || product.compareAtMinor <= product.priceMinor) return 0;
  return Math.round((1 - product.priceMinor / product.compareAtMinor) * 100);
}
export function cartTotals(lines: { slug: string; product: Product; qty: number; mode: PriceMode }[]): { lines: PricedLine[]; subtotalMinor: number; compareTotalMinor: number; savingsMinor: number; hasProblems: boolean } {
  // Aggregate the quantity per product across ALL of that product's lines
  // (any mode — modes are intent labels, and a product's variant lines are
  // separate lines of the same product). Different products are keyed
  // separately, so their quantities can never combine toward a threshold.
  const aggregated = new Map<string, number>();
  for (const l of lines) aggregated.set(l.product.slug, (aggregated.get(l.product.slug) ?? 0) + l.qty);
  let subtotal = 0; let compareTotal = 0; const priced: PricedLine[] = lines.map((l) => {
    const totalQty = aggregated.get(l.product.slug) ?? l.qty;
    const resolved = resolveProductPricing(l.product, totalQty);
    const lineTotal = resolved.unitMinor * l.qty;
    subtotal += lineTotal;
    // Baseline ("was") total: compareAt counts only when it actually
    // exceeds the live price — the same guard discountPercent uses for
    // display. (Phase 1c fix: previously a compareAt below the price
    // silently dragged the baseline under the real total.)
    const baselineUnit = l.product.compareAtMinor && l.product.compareAtMinor > l.product.priceMinor ? l.product.compareAtMinor : l.product.priceMinor;
    compareTotal += baselineUnit * l.qty;
    // A wholesale-INTENT line whose product has not reached its MOQ yet is
    // a problem line: it is priced at retail until the product qualifies
    // (existing behaviour, preserved). Every other line is fine.
    const ok = !(l.mode === "wholesale" && !resolved.unlocked);
    return {
      ...l,
      appliedMode: resolved.appliedMode, wholesaleUnlocked: resolved.unlocked,
      unitMinor: resolved.unitMinor, totalMinor: lineTotal,
      ok, reason: ok ? null : "below_moq",
    };
  });
  return { lines: priced, subtotalMinor: subtotal, compareTotalMinor: compareTotal, savingsMinor: Math.max(0, compareTotal - subtotal), hasProblems: priced.some((l) => !l.ok) };
}
