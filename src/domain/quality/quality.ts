// Price-segment classification (Ahmed, 2026-12-24): a product's class
// is computed server-side from its SUPPLIER PURCHASE COST against the
// per-category price ranges (owner-editable, /catalog/price-ranges/).
// It describes where the purchase cost sits inside its category — it
// is NOT a quality guarantee and must never be worded as one.
//   MID           cost inside the category's mid range [midMin, midMax]
//   HIGH          cost above midMax (screen protectors: cost >= 30)
//   BELOW_RANGE   cost below midMin
//   UNCLASSIFIED  no cost / no range for the category / unknown value
// Mirrors backend quality_class / price_segment. The class is
// read-only on the frontend: never sent on create/edit, never shown
// on product cards — product page + admin only.
export type QualityClass = "HIGH" | "MID" | "BELOW_RANGE" | "UNCLASSIFIED";

export const QUALITY_CLASSES: QualityClass[] = ["MID", "HIGH", "BELOW_RANGE", "UNCLASSIFIED"];

/** Customer-facing listing filter: UNCLASSIFIED is an absence of data,
 *  not a segment a shopper picks, so it stays admin-only. */
export const PRICE_SEGMENT_FILTER_CLASSES: QualityClass[] = ["MID", "HIGH", "BELOW_RANGE"];

export interface QualityInfo {
  code: QualityClass;
  label: { ar: string; en: string };
  explain: { ar: string; en: string };
}

export const QUALITY_INFO: Record<QualityClass, QualityInfo> = {
  HIGH: {
    code: "HIGH",
    label: { ar: "فئة سعرية عالية", en: "High Price Segment" },
    explain: {
      ar: "التصنيف ده مبني على نطاق سعر شرائنا للمنتج من المورد مقارنة بباقي منتجات فئته، وهو ليس ضمانًا لجودة أعلى.",
      en: "This classification is based on the price range at which we buy the product from the supplier compared with the rest of its category; it is not a guarantee of higher quality.",
    },
  },
  MID: {
    code: "MID",
    label: { ar: "فئة سعرية متوسطة", en: "Mid Price Segment" },
    explain: {
      ar: "التصنيف ده مبني على نطاق سعر شرائنا للمنتج من المورد مقارنة بباقي منتجات فئته، وهو ليس ضمانًا لمستوى جودة معين.",
      en: "This classification is based on the price range at which we buy the product from the supplier compared with the rest of its category; it is not a guarantee of any particular quality level.",
    },
  },
  BELOW_RANGE: {
    code: "BELOW_RANGE",
    label: { ar: "أقل من النطاق", en: "Below Range" },
    explain: {
      ar: "سعر شرائنا للمنتج من المورد أقل من بداية النطاق المتوسط لفئته. التصنيف مبني على سعر الشراء فقط، وهو ليس حكمًا على جودة المنتج.",
      en: "Our supplier purchase price for this product is below the start of its category's mid range. The classification is based on purchase price only; it is not a judgement of the product's quality.",
    },
  },
  UNCLASSIFIED: {
    code: "UNCLASSIFIED",
    label: { ar: "غير مصنف", en: "Unclassified" },
    explain: {
      ar: "لسه مفيش تكلفة شراء مسجلة للمنتج أو نطاق سعري لفئته، فالمنتج غير مصنف لحد ما البيانات تكتمل.",
      en: "No supplier purchase cost is recorded for this product yet, or its category has no price range, so it stays unclassified until the data is complete.",
    },
  },
};

/** Section/filter heading for the classification, ar/en. */
export function qualityHeading(locale: string): string {
  return locale === "en" ? "Price segment" : "الفئة السعرية";
}

/** Unknown/legacy values normalise to UNCLASSIFIED — never guess MID. */
export function normalizeQuality(value: unknown): QualityClass {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  return (QUALITY_CLASSES as string[]).includes(code) ? (code as QualityClass) : "UNCLASSIFIED";
}

export function qualityLabel(value: unknown, locale: string): string {
  const info = QUALITY_INFO[normalizeQuality(value)];
  return locale === "en" ? info.label.en : info.label.ar;
}

export function qualityExplain(value: unknown, locale: string): string {
  const info = QUALITY_INFO[normalizeQuality(value)];
  return locale === "en" ? info.explain.en : info.explain.ar;
}

/** Listing/admin filter predicate: empty selection = everything.
 *  Works with all four classes; an unknown selection matches nothing. */
export function matchesQuality(productQuality: unknown, selected: string): boolean {
  if (!selected) return true;
  const sel = selected.trim().toUpperCase();
  if (!(QUALITY_CLASSES as string[]).includes(sel)) return false;
  return normalizeQuality(productQuality) === sel;
}

// ── Default per-category ranges (EGP supplier cost) ──────────────────
// The brief's defaults. midMin..midMax inclusive = MID, above = HIGH,
// below midMin = BELOW_RANGE. Screen protectors are the exception:
// highInclusive means cost >= midMax (30) is HIGH and anything below
// is MID (midMin 0, so nothing is BELOW_RANGE).
export interface PriceRange { midMin: number; midMax: number; highInclusive: boolean }

export const DEFAULT_PRICE_RANGES: Record<string, PriceRange> = {
  "mobile-cases": { midMin: 15, midMax: 45, highInclusive: false },
  "chargers": { midMin: 35, midMax: 100, highInclusive: false },
  "car-chargers": { midMin: 35, midMax: 100, highInclusive: false },
  "charging-cables": { midMin: 15, midMax: 50, highInclusive: false },
  "audio-cables": { midMin: 15, midMax: 50, highInclusive: false },
  "wired-earphones": { midMin: 20, midMax: 75, highInclusive: false },
  "earbuds": { midMin: 80, midMax: 250, highInclusive: false },
  "airpods-tws": { midMin: 80, midMax: 250, highInclusive: false },
  "neckband-earphones": { midMin: 60, midMax: 200, highInclusive: false },
  "smart-watches": { midMin: 150, midMax: 450, highInclusive: false },
  "flash-drives": { midMin: 50, midMax: 150, highInclusive: false },
  "memory-cards": { midMin: 60, midMax: 180, highInclusive: false },
  "power-banks": { midMin: 180, midMax: 450, highInclusive: false },
  "feature-phones": { midMin: 200, midMax: 450, highInclusive: false },
  "screen-protectors": { midMin: 0, midMax: 30, highInclusive: true },
};

/** Instant admin-only preview of the class a cost would get. The
 *  backend remains the source of truth after save. `ranges` lets the
 *  admin pass the owner-loaded ranges; defaults otherwise. Missing /
 *  invalid / negative cost, or a category with no range, previews as
 *  UNCLASSIFIED. */
export function classifyPreview(
  categorySlug: unknown,
  cost: unknown,
  ranges: Record<string, PriceRange> = DEFAULT_PRICE_RANGES,
): QualityClass {
  const slug = typeof categorySlug === "string" ? categorySlug.trim() : "";
  const range = slug ? ranges[slug] : undefined;
  if (!range) return "UNCLASSIFIED";
  if (cost === null || cost === undefined || cost === "") return "UNCLASSIFIED";
  const n = Number(cost);
  if (!Number.isFinite(n) || n < 0) return "UNCLASSIFIED";
  if (n < range.midMin) return "BELOW_RANGE";
  if (range.highInclusive ? n >= range.midMax : n > range.midMax) return "HIGH";
  return "MID";
}
