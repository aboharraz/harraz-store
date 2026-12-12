// Cart shape validation (FE-13/FE-14/FE-26). Pure: no storage, no catalog
// import — callers pass a cap lookup (null cap = availability unknown,
// never an invented stock number; the 1000 ceiling is the server cart's
// quantity sanity limit, not a stock claim).
export type CartMode = "retail" | "wholesale";
export interface SanitizedCartLine { slug: string; qty: number; mode: CartMode; variantId?: number }
export const MAX_LINE_QTY = 1000;

const clampQty = (qty: number, cap: number): number => Math.max(0, Math.min(cap, Math.floor(qty)));

/** Validate untrusted persisted cart data. Merges duplicate slug+mode
 *  lines, drops malformed entries, clamps quantities. When capForSlug
 *  returns a number the AGGREGATED quantity per product (all modes)
 *  is clamped to it; unknown slugs are kept only when keepUnknown is
 *  true (catalog may not have loaded yet) so they can be surfaced. */
export function sanitizeCart(
  raw: unknown,
  capForSlug: (slug: string) => number | null | undefined = () => undefined,
  keepUnknown = true,
): SanitizedCartLine[] {
  if (!Array.isArray(raw)) return [];
  const merged = new Map<string, SanitizedCartLine>();
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const { slug, qty, mode, variantId } = entry as Record<string, unknown>;
    if (typeof slug !== "string" || !slug.trim() || slug.length > 200) continue;
    if (mode !== "retail" && mode !== "wholesale") continue;
    const n = typeof qty === "number" ? qty : Number(qty);
    if (!Number.isFinite(n) || n < 1) continue;
    const cap = capForSlug(slug);
    if (cap === undefined && !keepUnknown) continue;
    // Variant lines are distinct lines of the same product (FE-13);
    // only a positive integer id survives sanitization.
    const vid = typeof variantId === "number" && Number.isInteger(variantId) && variantId > 0 ? variantId : undefined;
    const key = `${slug}|${mode}|${vid ?? ""}`;
    const prev = merged.get(key);
    merged.set(key, { slug, mode, ...(vid != null ? { variantId: vid } : {}), qty: (prev?.qty ?? 0) + Math.floor(n) });
  }
  // Aggregated per-product clamp across modes (FE-26).
  const totals = new Map<string, number>();
  for (const l of merged.values()) totals.set(l.slug, (totals.get(l.slug) ?? 0) + l.qty);
  const out: SanitizedCartLine[] = [];
  const used = new Map<string, number>();
  for (const l of merged.values()) {
    const cap = capForSlug(l.slug);
    const limit = cap == null ? MAX_LINE_QTY : Math.max(0, Math.floor(cap));
    const already = used.get(l.slug) ?? 0;
    const qty = clampQty(l.qty, Math.max(0, limit - already));
    if (qty < 1) continue;
    used.set(l.slug, already + qty);
    out.push({ ...l, qty });
  }
  return out;
}

export function sanitizeSlugList(raw: unknown, max = 100): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>(); const out: string[] = [];
  for (const v of raw) {
    if (typeof v !== "string" || !v.trim() || v.length > 200 || seen.has(v)) continue;
    seen.add(v); out.push(v);
    if (out.length >= max) break;
  }
  return out;
}

/** How many of `qty` can actually be added given what is already in the
 *  cart for this product across all modes (FE-14: never toast success
 *  for 0 added). cap null = unknown availability. */
export function addableQty(cart: SanitizedCartLine[], slug: string, qty: number, cap: number | null): number {
  if (!Number.isFinite(qty) || qty < 1) return 0;
  const inCart = cart.filter((l) => l.slug === slug).reduce((n, l) => n + l.qty, 0);
  const limit = cap == null ? MAX_LINE_QTY : Math.max(0, Math.floor(cap));
  return Math.max(0, Math.min(Math.floor(qty), limit - inCart));
}
