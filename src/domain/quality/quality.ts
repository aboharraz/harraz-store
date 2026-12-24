// Classification engine (Ahmed, 2026-12-24): a product's class is
// computed server-side from its SUPPLIER PURCHASE COST against the
// per-category ranges (owner-editable, /catalog/price-ranges/).
// Customer-facing wording is QUALITY only (Ahmed's correction,
// 2026-12-24 22:24: «خليه بالكواليتي تاني») — جودة متوسطة / جودة
// عالية, never price-segment or purchase-price language anywhere
// in the frontend; admin explains the internal computation in its
// own notes without renaming the classes.
//   MID           cost inside the category's mid range [midMin, midMax]
//   HIGH          cost above midMax (screen protectors: cost >= 30)
//   BELOW_RANGE   cost below midMin
//   UNCLASSIFIED  no cost / no range for the category / unknown value
// Mirrors backend quality_class / price_segment. The class is
// read-only on the frontend: never sent on create/edit, never shown
// on product cards — product page + admin only.
export type QualityClass = "HIGH" | "MID" | "BELOW_RANGE" | "UNCLASSIFIED";

export const QUALITY_CLASSES: QualityClass[] = ["MID", "HIGH", "BELOW_RANGE", "UNCLASSIFIED"];

/** Customer-facing listing filter: UNCLASSIFIED is an absence of
 *  data, not a class a shopper picks, so it stays admin-only.
 *  BELOW_RANGE stays filterable as before (Ahmed, 2026-12-24). */
export const PRICE_SEGMENT_FILTER_CLASSES: QualityClass[] = ["MID", "HIGH", "BELOW_RANGE"];

/** The two customer quality levels shown on the product page and
 *  /quality. BELOW_RANGE/UNCLASSIFIED never render there. */
export const CUSTOMER_QUALITY_CLASSES: QualityClass[] = ["MID", "HIGH"];

export interface QualityInfo {
  code: QualityClass;
  label: { ar: string; en: string };
  explain: { ar: string; en: string };
}

export const QUALITY_INFO: Record<QualityClass, QualityInfo> = {
  HIGH: {
    code: "HIGH",
    label: { ar: "جودة عالية", en: "High Quality" },
    explain: {
      ar: "منتج مصنّف عندنا بجودة عالية ضمن منتجات فئته — خامات وتشطيب أعلى، واختيارنا الأول لو بتدور على الأفضل في فئته.",
      en: "A product we classify as high quality within its category — better materials and finishing, and our first pick if you want the best in its class.",
    },
  },
  MID: {
    code: "MID",
    label: { ar: "جودة متوسطة", en: "Mid Quality" },
    explain: {
      ar: "منتج مصنّف عندنا بجودة متوسطة ضمن منتجات فئته — أداء عملي يعتمد عليه بسعر مناسب للاستخدام اليومي.",
      en: "A product we classify as mid quality within its category — practical, dependable performance at a fair price for everyday use.",
    },
  },
  BELOW_RANGE: {
    code: "BELOW_RANGE",
    label: { ar: "أقل من النطاق", en: "Below Range" },
    explain: {
      ar: "منتج أقل من نطاق التصنيف المعتاد لفئته.",
      en: "A product below the usual classification range for its category.",
    },
  },
  UNCLASSIFIED: {
    code: "UNCLASSIFIED",
    label: { ar: "غير مصنف", en: "Unclassified" },
    explain: {
      ar: "المنتج ده لسه مش مصنّف.",
      en: "This product is not classified yet.",
    },
  },
};

/** Customer section/filter heading for the classification, ar/en. */
export function qualityHeading(locale: string): string {
  return locale === "en" ? "Quality classification" : "تصنيف الجودة";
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
  // Completion ranges (Ahmed, 2026-12-24 22:20) for the 21
  // categories that were still UNCLASSIFIED live. Exact live slugs.
  // "audio-adapters-cables" (محولات ووصلة صوت) is a different
  // category from "audio-cables" (كابلات صوت) — independent ranges.
  "speakers": { midMin: 70, midMax: 250, highInclusive: false },
  "holders-tripods": { midMin: 50, midMax: 180, highInclusive: false },
  "headphones": { midMin: 100, midMax: 300, highInclusive: false },
  "photography-lighting": { midMin: 40, midMax: 150, highInclusive: false },
  "watch-straps": { midMin: 15, midMax: 50, highInclusive: false },
  "otg-adapters": { midMin: 10, midMax: 35, highInclusive: false },
  "card-readers": { midMin: 15, midMax: 50, highInclusive: false },
  "batteries": { midMin: 10, midMax: 35, highInclusive: false },
  "phone-cooling": { midMin: 80, midMax: 250, highInclusive: false },
  "audio-adapters-cables": { midMin: 15, midMax: 60, highInclusive: false },
  "straps-phone-accessories": { midMin: 15, midMax: 60, highInclusive: false },
  "selfie-sticks": { midMin: 50, midMax: 180, highInclusive: false },
  "watch-accessories": { midMin: 20, midMax: 80, highInclusive: false },
  "selfie-lights": { midMin: 25, midMax: 90, highInclusive: false },
  "portable-fans": { midMin: 50, midMax: 150, highInclusive: false },
  "led-lights": { midMin: 25, midMax: 100, highInclusive: false },
  "phone-accessories": { midMin: 15, midMax: 60, highInclusive: false },
  "adapters-accessories": { midMin: 15, midMax: 60, highInclusive: false },
  "gaming-accessories": { midMin: 50, midMax: 200, highInclusive: false },
  "charging-accessories": { midMin: 15, midMax: 60, highInclusive: false },
  "neck-fans": { midMin: 100, midMax: 300, highInclusive: false },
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
  // Zero is not a real purchase cost (backend rule): UNCLASSIFIED,
  // never MID/BELOW_RANGE — screens included.
  if (!Number.isFinite(n) || n <= 0) return "UNCLASSIFIED";
  if (n < range.midMin) return "BELOW_RANGE";
  if (range.highInclusive ? n >= range.midMax : n > range.midMax) return "HIGH";
  return "MID";
}
