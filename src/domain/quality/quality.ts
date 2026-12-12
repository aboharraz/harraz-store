// Honest quality classification (2026-12-13, Ahmed: quality + price +
// credibility). Mirrors backend QualityClass exactly. Labels and
// explanations live here (not in locales) so every surface — card
// badge, product page, listing filter, /quality page, admin — says
// the same thing in Arabic and English. The default for anything
// unknown/missing is UNVERIFIED: we never claim more than we verified.
export type QualityClass =
  | "ORIGINAL" | "OEM" | "HIGH_COPY" | "ECONOMICAL" | "UNVERIFIED";

export const QUALITY_CLASSES: QualityClass[] = [
  "ORIGINAL", "OEM", "HIGH_COPY", "ECONOMICAL", "UNVERIFIED",
];

export interface QualityInfo {
  code: QualityClass;
  label: { ar: string; en: string };
  explain: { ar: string; en: string };
}

export const QUALITY_INFO: Record<QualityClass, QualityInfo> = {
  ORIGINAL: {
    code: "ORIGINAL",
    label: { ar: "أصلي", en: "Original" },
    explain: {
      ar: "أصلي موثق المصدر من وكيل أو موزع معتمد — لا نكتب «أصلي» إلا لما نتحقق من المصدر فعلًا.",
      en: "Original with a verified source from an authorised agent or distributor — we only write “original” when the source is actually verified.",
    },
  },
  OEM: {
    code: "OEM",
    label: { ar: "OEM", en: "OEM" },
    explain: {
      ar: "مصنع لصالح علامة تجارية (تصنيع للغير) — نفس خط الإنتاج لصالح براند، من غير ما ندّعي إنه منتج البراند نفسه.",
      en: "Manufactured for a brand (OEM) — made for a brand's production line, without claiming it is that brand's own retail product.",
    },
  },
  HIGH_COPY: {
    code: "HIGH_COPY",
    label: { ar: "هاي كوبي", en: "High copy" },
    explain: {
      ar: "تقليد عالي الجودة معلن صراحة — بنقول إنه هاي كوبي بوضوح، مش بنبيعه على إنه أصلي.",
      en: "High-quality imitation, declared explicitly — we say it is a high copy, we never sell it as original.",
    },
  },
  ECONOMICAL: {
    code: "ECONOMICAL",
    label: { ar: "اقتصادي", en: "Economical" },
    explain: {
      ar: "فئة سعرية عملية اقتصادية تؤدي الغرض بسعر مناسب، من غير ادعاء براند عالمي.",
      en: "A practical, budget-friendly tier that does the job at a fair price, with no global-brand claim.",
    },
  },
  UNVERIFIED: {
    code: "UNVERIFIED",
    label: { ar: "غير موثق", en: "Unverified" },
    explain: {
      ar: "لم نتحقق من مصدر المنتج بعد، فلا ندّعي إنه أصلي أو غيره — التصنيف هيتحدث لما يتوثق المصدر.",
      en: "We have not verified this product's source yet, so we claim nothing about it — the class will be updated once the source is verified.",
    },
  },
};

/** Anything unknown/missing normalises to UNVERIFIED (never guess up). */
export function normalizeQuality(value: unknown): QualityClass {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  return (QUALITY_CLASSES as string[]).includes(code)
    ? (code as QualityClass)
    : "UNVERIFIED";
}

export function qualityLabel(
  value: unknown, locale: string,
): string {
  const info = QUALITY_INFO[normalizeQuality(value)];
  return locale === "en" ? info.label.en : info.label.ar;
}

export function qualityExplain(
  value: unknown, locale: string,
): string {
  const info = QUALITY_INFO[normalizeQuality(value)];
  return locale === "en" ? info.explain.en : info.explain.ar;
}

/** Listing filter predicate: empty selection = everything. */
export function matchesQuality(
  productQuality: unknown, selected: string,
): boolean {
  if (!selected) return true;
  return normalizeQuality(productQuality) === normalizeQuality(selected)
    && (QUALITY_CLASSES as string[]).includes(selected.trim().toUpperCase());
}
