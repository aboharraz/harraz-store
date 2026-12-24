// Price-segment classification API (owner-only, 2026-12-24).
//
// Contract (backend built in parallel — field names handled flexibly,
// assumptions documented here):
//   GET    /catalog/price-ranges/            list of ranges
//   PATCH  /catalog/price-ranges/<slug>/     {mid_min, mid_max}
//   POST   /catalog/price-ranges/reset/      restore defaults
//   GET    /catalog/classification-analytics/   (owner only)
//   POST   /catalog/classification-bulk/preview/ {category_slug?, segment?}
//   POST   /catalog/classification-bulk/apply/   {category_slug?, segment?, confirm:true}
// Assumed row shape: {category_slug, category_name?, name_ar?,
// mid_min, mid_max, high_inclusive, updated_at}. The normalizers also
// accept slug/category, name/name_en, min/max, camelCase variants, a
// bare array or {results|price_ranges|ranges|data:[…]} envelope, and
// analytics as {counts, by_category, avg_cost_per_class,
// recent_changes} with the aliases handled below. Anything unusable
// normalizes to empty/null — never invented numbers.
import { apiFetch } from "./client.ts";
import { normalizeQuality, QUALITY_CLASSES } from "../../domain/quality/quality.ts";
import type { PriceRange, QualityClass } from "../../domain/quality/quality.ts";

export interface PriceRangeRow extends PriceRange {
  slug: string;
  nameAr: string | null;
  nameEn: string | null;
  updatedAt: string | null;
  /** false = category exists but no range configured on the server. */
  configured: boolean;
  productCount: number | null;
  counts: ClassCounts | null;
}

export type ClassCounts = Record<QualityClass, number>;

export interface ClassificationAnalytics {
  totalProducts: number | null;
  counts: ClassCounts;
  /** Products with no supplier purchase cost (null/zero/invalid). */
  missingCostCount: number | null;
  byCategory: {
    slug: string; nameAr: string | null; nameEn: string | null;
    counts: ClassCounts; total: number | null; missingCostCount: number | null;
  }[];
  avgCost: Record<QualityClass, number | null>;
  recentChanges: {
    productName: string | null;
    productSlug: string | null;
    sku: string | null;
    categorySlug: string | null;
    categoryNameAr: string | null;
    categoryNameEn: string | null;
    from: QualityClass | null;
    to: QualityClass | null;
    cost: number | null;
    changedAt: string | null;
  }[];
}

export interface BulkClassificationChange {
  productId: number | null;
  sku: string | null;
  productName: string | null;
  productNameAr: string | null;
  categorySlug: string | null;
  categoryNameAr: string | null;
  categoryNameEn: string | null;
  cost: number | null;
  from: QualityClass;
  to: QualityClass;
}

export interface BulkClassificationPlan {
  categorySlug: string | null;
  segment: QualityClass | null;
  totalExamined: number;
  wouldChange: number;
  unchanged: number;
  missingCostCount: number;
  countsBefore: ClassCounts;
  countsAfter: ClassCounts;
  changes: BulkClassificationChange[];
  /** Set only on the apply response. */
  applied: number | null;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}
function first(row: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) if (row[k] !== null && row[k] !== undefined && row[k] !== "") return row[k];
  return undefined;
}
function listFrom(data: unknown, keys: string[]): Record<string, unknown>[] {
  if (Array.isArray(data)) return data.filter(isObj);
  if (isObj(data)) {
    for (const k of keys) if (Array.isArray(data[k])) return (data[k] as unknown[]).filter(isObj);
  }
  return [];
}

export function normalizePriceRanges(data: unknown): PriceRangeRow[] {
  const rows = listFrom(data, ["results", "price_ranges", "ranges", "data", "categories"]);
  const out: PriceRangeRow[] = [];
  for (const r of rows) {
    const slug = str(first(r, ["category_slug", "slug", "category"]));
    if (!slug) continue;
    const midMin = num(first(r, ["mid_min", "midMin", "min"]));
    const midMax = num(first(r, ["mid_max", "midMax", "max"]));
    const configured = first(r, ["configured"]) === true
      || (midMin !== null && midMax !== null);
    out.push({
      slug,
      nameAr: str(first(r, ["name_ar", "category_name_ar", "nameAr"])),
      nameEn: str(first(r, ["category_name", "name_en", "name", "nameEn"])),
      // Unconfigured rows carry null bounds on the server; keep 0/0
      // placeholders ONLY alongside configured=false so the UI can
      // mark them and never present them as saved bounds.
      midMin: midMin ?? 0,
      midMax: midMax ?? 0,
      highInclusive: first(r, ["high_inclusive", "highInclusive"]) === true,
      updatedAt: str(first(r, ["updated_at", "updatedAt"])),
      configured,
      productCount: num(first(r, ["product_count", "productCount"])),
      counts: isObj(r.counts) ? countsFrom(r) : null,
    });
  }
  return out;
}

/** slug → range map for classifyPreview (owner-loaded bounds). */
export function rangesBySlug(rows: PriceRangeRow[]): Record<string, PriceRange> {
  const out: Record<string, PriceRange> = {};
  for (const r of rows) out[r.slug] = { midMin: r.midMin, midMax: r.midMax, highInclusive: r.highInclusive };
  return out;
}

const emptyCounts = (): ClassCounts => ({ MID: 0, HIGH: 0, BELOW_RANGE: 0, UNCLASSIFIED: 0 });

/** Counts from a map {MID: n, high: n…}, flat fields on a row
 *  (mid_count / count_mid…), a nested counts object, or an array of
 *  {quality_class|price_segment|class, count}. Missing = 0. */
function countsFrom(src: unknown): ClassCounts {
  const out = emptyCounts();
  if (Array.isArray(src)) {
    for (const item of src) {
      if (!isObj(item)) continue;
      const cls = normalizeQuality(first(item, ["quality_class", "price_segment", "class", "code", "segment"]));
      const n = num(first(item, ["count", "total", "products", "n"]));
      if (n !== null) out[cls] = n;
    }
    return out;
  }
  if (!isObj(src)) return out;
  const nested = first(src, ["counts", "totals", "by_class", "byClass"]);
  const bag = isObj(nested) || Array.isArray(nested) ? nested : src;
  if (Array.isArray(bag)) return countsFrom(bag);
  if (!isObj(bag)) return out;
  for (const cls of QUALITY_CLASSES) {
    const lower = cls.toLowerCase();
    const n = num(first(bag, [cls, lower, `${lower}_count`, `count_${lower}`, `${cls}_count`]));
    if (n !== null) out[cls] = n;
  }
  return out;
}

function avgCostFrom(src: unknown): Record<QualityClass, number | null> {
  const out: Record<QualityClass, number | null> = { MID: null, HIGH: null, BELOW_RANGE: null, UNCLASSIFIED: null };
  if (Array.isArray(src)) {
    for (const item of src) {
      if (!isObj(item)) continue;
      const cls = normalizeQuality(first(item, ["quality_class", "price_segment", "class", "code", "segment"]));
      out[cls] = num(first(item, ["avg_cost", "average_cost", "avg", "average", "value"]));
    }
    return out;
  }
  if (!isObj(src)) return out;
  for (const cls of QUALITY_CLASSES) {
    const lower = cls.toLowerCase();
    out[cls] = num(first(src, [cls, lower, `${lower}_avg_cost`, `avg_${lower}`]));
  }
  return out;
}

export function normalizeClassificationAnalytics(data: unknown): ClassificationAnalytics {
  const root = isObj(data) ? data : {};
  const counts = countsFrom(first(root, ["counts", "totals", "summary", "by_class"]) ?? root);

  const byCatRaw = first(root, ["by_category", "byCategory", "categories", "per_category"]);
  const byCategory: ClassificationAnalytics["byCategory"] = [];
  if (Array.isArray(byCatRaw)) {
    for (const r of byCatRaw) {
      if (!isObj(r)) continue;
      const slug = str(first(r, ["category_slug", "slug", "category"])) ?? "";
      byCategory.push({
        slug,
        nameAr: str(first(r, ["name_ar", "category_name_ar"])),
        nameEn: str(first(r, ["category_name", "name_en", "name"])),
        counts: countsFrom(r),
        total: num(first(r, ["total", "product_count"])),
        missingCostCount: num(first(r, ["missing_cost_count", "missingCostCount"])),
      });
    }
  } else if (isObj(byCatRaw)) {
    for (const [slug, v] of Object.entries(byCatRaw)) {
      byCategory.push({ slug, nameAr: null, nameEn: null, counts: countsFrom(v), total: null, missingCostCount: null });
    }
  }

  const avgCost = avgCostFrom(
    first(root, ["avg_cost_price", "avg_cost_per_class", "average_cost_per_class", "avg_cost", "average_costs", "avgCostPerClass"]),
  );

  const recentRaw = listFrom(root, ["recent_changes", "recentChanges", "recent", "changes", "history"]);
  const recentChanges = recentRaw.map((r) => {
    const fromRaw = first(r, ["old_value", "from_class", "old_class", "previous_class", "from", "old", "previous"]);
    const toRaw = first(r, ["new_value", "to_class", "new_class", "current_class", "to", "new", "current", "quality_class", "price_segment"]);
    return {
      productName: str(first(r, ["product_name", "product_name_ar", "name_ar", "name", "product"])),
      productSlug: str(first(r, ["product_slug", "slug"])),
      sku: str(first(r, ["sku"])),
      categorySlug: str(first(r, ["category_slug"])),
      categoryNameAr: str(first(r, ["category_name_ar"])),
      categoryNameEn: str(first(r, ["category_name"])),
      from: fromRaw === undefined ? null : normalizeQuality(fromRaw),
      to: toRaw === undefined ? null : normalizeQuality(toRaw),
      cost: num(first(r, ["cost_price", "cost"])),
      changedAt: str(first(r, ["changed_at", "created_at", "updated_at", "timestamp", "at"])),
    };
  });

  return {
    totalProducts: num(first(root, ["total_products", "totalProducts", "total"])),
    counts,
    missingCostCount: num(first(root, ["missing_cost_count", "missingCostCount"])),
    byCategory,
    avgCost,
    recentChanges,
  };
}

/** Bulk preview/apply payload. Anything unusable normalizes to
 *  zeros/empty — never invented numbers. */
export function normalizeBulkPlan(data: unknown): BulkClassificationPlan {
  const root = isObj(data) ? data : {};
  const scope = isObj(root.scope) ? root.scope : {};
  const segmentRaw = first(scope, ["segment"]);
  const changesRaw = listFrom(root, ["changes"]);
  return {
    categorySlug: str(first(scope, ["category_slug", "categorySlug"])),
    segment: segmentRaw === undefined || segmentRaw === null
      ? null : normalizeQuality(segmentRaw),
    totalExamined: num(first(root, ["total_examined", "totalExamined"])) ?? 0,
    wouldChange: num(first(root, ["would_change", "wouldChange"])) ?? 0,
    unchanged: num(first(root, ["unchanged"])) ?? 0,
    missingCostCount: num(first(root, ["missing_cost_count", "missingCostCount"])) ?? 0,
    countsBefore: countsFrom(first(root, ["counts_before", "countsBefore"])),
    countsAfter: countsFrom(first(root, ["counts_after", "countsAfter"])),
    applied: num(first(root, ["applied"])),
    changes: changesRaw.map((r) => ({
      productId: num(first(r, ["product_id", "productId", "id"])),
      sku: str(first(r, ["sku"])),
      productName: str(first(r, ["product_name", "name"])),
      productNameAr: str(first(r, ["product_name_ar", "name_ar"])),
      categorySlug: str(first(r, ["category_slug"])),
      categoryNameAr: str(first(r, ["category_name_ar"])),
      categoryNameEn: str(first(r, ["category_name"])),
      cost: num(first(r, ["cost_price", "cost"])),
      from: normalizeQuality(first(r, ["old_value", "from", "old"])),
      to: normalizeQuality(first(r, ["new_value", "to", "new"])),
    })),
  };
}

// ── Calls ─────────────────────────────────────────────────────────────
export const getPriceRanges = (): Promise<PriceRangeRow[]> =>
  apiFetch<unknown>("/catalog/price-ranges/").then(normalizePriceRanges);

export const patchPriceRange = (slug: string, midMin: number, midMax: number) =>
  apiFetch<unknown>(`/catalog/price-ranges/${encodeURIComponent(slug)}/`, {
    method: "PATCH",
    body: JSON.stringify({ mid_min: midMin, mid_max: midMax }),
  });

export const resetPriceRanges = () =>
  apiFetch<unknown>("/catalog/price-ranges/reset/", { method: "POST", body: JSON.stringify({}) });

export const getClassificationAnalytics = (
  filters: { categorySlug?: string; segment?: string } = {},
): Promise<ClassificationAnalytics> => {
  const params = new URLSearchParams();
  if (filters.categorySlug) params.set("category_slug", filters.categorySlug);
  if (filters.segment) params.set("segment", filters.segment);
  const qs = params.toString();
  return apiFetch<unknown>(
    `/catalog/classification-analytics/${qs ? `?${qs}` : ""}`,
  ).then(normalizeClassificationAnalytics);
};

/** Dry run — writes nothing on the server. */
export const previewBulkClassification = (
  categorySlug: string | null, segment: QualityClass | null,
): Promise<BulkClassificationPlan> =>
  apiFetch<unknown>("/catalog/classification-bulk/preview/", {
    method: "POST",
    body: JSON.stringify({ category_slug: categorySlug, segment }),
  }).then(normalizeBulkPlan);

/** Applies after the owner confirmed the preview. The server
 *  recomputes at apply time and audit-logs every move. */
export const applyBulkClassification = (
  categorySlug: string | null, segment: QualityClass | null,
): Promise<BulkClassificationPlan> =>
  apiFetch<unknown>("/catalog/classification-bulk/apply/", {
    method: "POST",
    body: JSON.stringify({ category_slug: categorySlug, segment, confirm: true }),
  }).then(normalizeBulkPlan);
