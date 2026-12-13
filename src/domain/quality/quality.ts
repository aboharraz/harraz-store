// Two-tier quality classification (Ahmed, 2026-12-13): exactly
// High Quality / Mid Quality. Mirrors backend QualityClass.
// HIGH only for established manufacturer brands with verifiable
// identity in product data; everything else MID. A quality tier,
// not an originality claim. Future products: Ahmed decides at
// intake; if he did not say, ask him — never default/guess.
export type QualityClass = "HIGH" | "MID";

export const QUALITY_CLASSES: QualityClass[] = ["HIGH", "MID"];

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
      ar: "براند مصنّع معروف بمعايير تصنيع عالية ومواصفات موثقة في بيانات المنتج، مع ضمان سنتين ضد عيوب الصناعة.",
      en: "An established manufacturer brand with high production standards and documented specifications, with a 2-year warranty against manufacturing defects.",
    },
  },
  MID: {
    code: "MID",
    label: { ar: "جودة متوسطة", en: "Mid Quality" },
    explain: {
      ar: "جودة عملية تؤدي الغرض بكفاءة وسعر مناسب، مع ضمان سنتين ضد عيوب الصناعة.",
      en: "Practical quality that does the job efficiently at a fair price, with a 2-year warranty against manufacturing defects.",
    },
  },
};

/** Legacy/unknown values normalise to MID (never guess up). */
export function normalizeQuality(value: unknown): QualityClass {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  return code === "HIGH" ? "HIGH" : "MID";
}

export function qualityLabel(value: unknown, locale: string): string {
  const info = QUALITY_INFO[normalizeQuality(value)];
  return locale === "en" ? info.label.en : info.label.ar;
}

export function qualityExplain(value: unknown, locale: string): string {
  const info = QUALITY_INFO[normalizeQuality(value)];
  return locale === "en" ? info.explain.en : info.explain.ar;
}

/** Listing filter predicate: empty selection = everything. */
export function matchesQuality(productQuality: unknown, selected: string): boolean {
  if (!selected) return true;
  const sel = selected.trim().toUpperCase();
  if (!(QUALITY_CLASSES as string[]).includes(sel)) return false;
  return normalizeQuality(productQuality) === sel;
}
