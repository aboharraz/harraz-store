// Customer-facing product content cleanup.
//
// Intake data historically packed several different things into one
// description string (main description + Colors/Warranty/Discount
// lines) and then repeated the same values as specifications. The
// product page already has dedicated places for price/discount,
// quality/warranty and shipping, so those metadata lines must not be
// rendered again inside Description or Specifications.
//
// This module is deliberately conservative: it removes known intake
// metadata and exact/near duplicates, localises known specification
// labels and colour names, and leaves the product's factual wording
// untouched. It never invents a translation for arbitrary prose.

export interface LocalizedTextLike { ar: string; en: string }
export interface ProductSpecLike { k: LocalizedTextLike; v: LocalizedTextLike }
export type RawSpecLike =
  | { key: string; value: string }
  | ProductSpecLike;

const META_LABEL =
  "(?:colors?|colours?|warranty|discount|sale|price|الألوان|اللون|الضمان|الخصم|السعر)";
const META_LINE = new RegExp(`^\\s*${META_LABEL}\\s*[:：-]\\s*(.*)$`, "i");
const META_INLINE = new RegExp(`\\s+${META_LABEL}\\s*[:：-]\\s*`, "i");
const COLOR_LINE = /^\s*(?:colors?|colours?|الألوان|اللون)\s*[:：-]\s*(.*)$/i;

const REMOVED_SPEC_KEYS = new Set([
  "warranty", "discount", "sale", "price", "retailprice",
  "الضمان", "الخصم", "السعر",
]);

const SPEC_LABELS: Record<string, LocalizedTextLike> = {
  color: { ar: "الألوان", en: "Colors" },
  colors: { ar: "الألوان", en: "Colors" },
  colour: { ar: "الألوان", en: "Colors" },
  colours: { ar: "الألوان", en: "Colors" },
  "الألوان": { ar: "الألوان", en: "Colors" },
  "اللون": { ar: "الألوان", en: "Colors" },
  specifications: { ar: "تفاصيل إضافية", en: "Additional details" },
  specification: { ar: "تفاصيل إضافية", en: "Additional details" },
  specs: { ar: "تفاصيل إضافية", en: "Additional details" },
  "المواصفات": { ar: "تفاصيل إضافية", en: "Additional details" },
  brand: { ar: "العلامة التجارية", en: "Brand" },
  "العلامةالتجارية": { ar: "العلامة التجارية", en: "Brand" },
  model: { ar: "الموديل", en: "Model" },
  "الموديل": { ar: "الموديل", en: "Model" },
  material: { ar: "الخامة", en: "Material" },
  "الخامة": { ar: "الخامة", en: "Material" },
  capacity: { ar: "السعة", en: "Capacity" },
  "السعة": { ar: "السعة", en: "Capacity" },
  battery: { ar: "البطارية", en: "Battery" },
  "البطارية": { ar: "البطارية", en: "Battery" },
  bluetooth: { ar: "بلوتوث", en: "Bluetooth" },
  "بلوتوث": { ar: "بلوتوث", en: "Bluetooth" },
  connector: { ar: "الموصل", en: "Connector" },
  connectors: { ar: "الموصلات", en: "Connectors" },
  "الموصل": { ar: "الموصل", en: "Connector" },
  "الموصلات": { ar: "الموصلات", en: "Connectors" },
  length: { ar: "الطول", en: "Length" },
  "الطول": { ar: "الطول", en: "Length" },
  weight: { ar: "الوزن", en: "Weight" },
  "الوزن": { ar: "الوزن", en: "Weight" },
  compatibility: { ar: "التوافق", en: "Compatibility" },
  "التوافق": { ar: "التوافق", en: "Compatibility" },
  size: { ar: "المقاس", en: "Size" },
  "المقاس": { ar: "المقاس", en: "Size" },
  dimensions: { ar: "الأبعاد", en: "Dimensions" },
  "الأبعاد": { ar: "الأبعاد", en: "Dimensions" },
  power: { ar: "القدرة", en: "Power" },
  "القدرة": { ar: "القدرة", en: "Power" },
  input: { ar: "الدخل", en: "Input" },
  output: { ar: "الخرج", en: "Output" },
  "الدخل": { ar: "الدخل", en: "Input" },
  "الخرج": { ar: "الخرج", en: "Output" },
};

const COLOR_WORDS: Array<[RegExp, string, string]> = [
  [/\bblack\b/gi, "أسود", "Black"],
  [/\bwhite\b/gi, "أبيض", "White"],
  [/\bsilver\b/gi, "فضي", "Silver"],
  [/\bgrey\b|\bgray\b/gi, "رمادي", "Grey"],
  [/\bblue\b/gi, "أزرق", "Blue"],
  [/\bred\b/gi, "أحمر", "Red"],
  [/\bgreen\b/gi, "أخضر", "Green"],
  [/\byellow\b/gi, "أصفر", "Yellow"],
  [/\bpink\b/gi, "وردي", "Pink"],
  [/\bpurple\b/gi, "بنفسجي", "Purple"],
  [/\borange\b/gi, "برتقالي", "Orange"],
  [/\bbrown\b/gi, "بني", "Brown"],
  [/\bgold\b/gi, "ذهبي", "Gold"],
  [/\bbeige\b/gi, "بيج", "Beige"],
  [/\btransparent\b/gi, "شفاف", "Transparent"],
  [/أسود/g, "أسود", "Black"],
  [/أبيض/g, "أبيض", "White"],
  [/فضي/g, "فضي", "Silver"],
  [/رمادي/g, "رمادي", "Grey"],
  [/أزرق/g, "أزرق", "Blue"],
  [/أحمر/g, "أحمر", "Red"],
  [/أخضر/g, "أخضر", "Green"],
  [/أصفر/g, "أصفر", "Yellow"],
  [/وردي/g, "وردي", "Pink"],
  [/بنفسجي/g, "بنفسجي", "Purple"],
  [/برتقالي/g, "برتقالي", "Orange"],
  [/بني/g, "بني", "Brown"],
  [/ذهبي/g, "ذهبي", "Gold"],
  [/بيج/g, "بيج", "Beige"],
  [/شفاف/g, "شفاف", "Transparent"],
];

function cleanSpaces(value: string): string {
  return value
    .replace(/[ \t]+/g, " ")
    .replace(/\s+([،,.؛;:])/g, "$1")
    .replace(/([،,])\s*([،,])/g, "$1")
    .trim();
}

function removeInternalNotes(value: string): string {
  return cleanSpaces(
    value
      .replace(/\(\s*(?:box picture|picture on (?:the )?box|صورة العبوة)\s*\)/gi, "")
      .replace(/;\s*product itself not shown(?: out of (?:the )?box)?\.?/gi, "")
      .replace(/\bproduct itself not shown(?: out of (?:the )?box)?\.?/gi, "")
      .replace(/^\s*(?:box prints|printed on (?:the )?box)\s+/i, "")
      .replace(/\s*;\s*$/g, ""),
  );
}

export interface ParsedProductDescription {
  description: string;
  colors: string;
}

/** Split intake metadata out of a raw description. */
export function parseProductDescription(raw: unknown): ParsedProductDescription {
  const text = typeof raw === "string" ? raw.replace(/\r\n?/g, "\n").trim() : "";
  if (!text) return { description: "", colors: "" };

  const kept: string[] = [];
  let colors = "";
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    const color = COLOR_LINE.exec(line);
    if (color) {
      colors = cleanSpaces(color[1]);
      continue;
    }
    if (META_LINE.test(line)) continue;

    // Some rows pack metadata into the same line after the prose.
    const inlineAt = line.search(META_INLINE);
    const prose = inlineAt >= 0 ? line.slice(0, inlineAt) : line;
    if (inlineAt >= 0) {
      const tail = line.slice(inlineAt).trim();
      const inlineColor = COLOR_LINE.exec(tail);
      if (inlineColor) {
        // Stop at the next metadata label if several were packed in.
        colors = cleanSpaces(inlineColor[1].split(META_INLINE)[0]);
      }
    }
    if (prose.trim()) kept.push(removeInternalNotes(prose));
  }

  return {
    description: kept.filter(Boolean).join("\n"),
    colors: removeInternalNotes(colors),
  };
}

export function cleanProductDescription(raw: unknown): string {
  return parseProductDescription(raw).description;
}

function normalizeKey(key: string): string {
  return key
    .trim()
    .toLowerCase()
    .replace(/\(\s*\d+\s*\)\s*$/g, "")
    .replace(/[\s_-]+/g, "");
}

function normalizeForCompare(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isInternalOnly(value: string): boolean {
  return /not shown|box picture|picture only|image only|photo only|غير ظاهر|صورة العبوة فقط/i.test(value);
}

function localizeColorValue(value: string, locale: "ar" | "en"): string {
  let out = removeInternalNotes(value);
  for (const [pattern, ar, en] of COLOR_WORDS) {
    out = out.replace(pattern, locale === "ar" ? ar : en);
  }
  // "dark green case" is a colour plus a noun; keep the useful noun
  // in the customer's language instead of leaving a mixed fragment.
  if (locale === "ar") {
    out = out
      .replace(/\bdark\b/gi, "غامق")
      .replace(/\blight\b/gi, "فاتح")
      .replace(/\bcase\b/gi, "علبة")
      .replace(/(غامق|فاتح)\s+(أسود|أبيض|فضي|رمادي|أزرق|أحمر|أخضر|أصفر|وردي|بنفسجي|برتقالي|بني|ذهبي|بيج|شفاف)/g, "$2 $1");
  } else {
    out = out
      .replace(/(أسود|أبيض|فضي|رمادي|أزرق|أحمر|أخضر|أصفر|وردي|بنفسجي|برتقالي|بني|ذهبي|بيج|شفاف)\s+(غامق|فاتح)/g, "$2 $1")
      .replace(/غامق/g, "dark")
      .replace(/فاتح/g, "light")
      .replace(/علبة/g, "case")
      .replace(/\b(dark|light) (Black|White|Silver|Grey|Blue|Red|Green|Yellow|Pink|Purple|Orange|Brown|Gold|Beige|Transparent)\b/g,
        (_m, shade, color) => `${shade} ${color.toLowerCase()}`);
  }
  return cleanSpaces(out.replace(/\s*\/\s*/g, locale === "ar" ? "، " : " / "));
}

function specParts(spec: RawSpecLike): { key: string; value: string } {
  if ("key" in spec) return { key: String(spec.key ?? ""), value: String(spec.value ?? "") };
  return {
    key: String(spec.k?.ar || spec.k?.en || ""),
    value: String(spec.v?.ar || spec.v?.en || ""),
  };
}

/**
 * Build the specifications table shown to customers:
 * - no Warranty/Discount/Price rows (dedicated UI already shows them)
 * - no row repeating the description
 * - no internal intake notes
 * - known labels and colour names in the selected language
 * - colours recovered from the raw description when no row exists
 */
export function cleanProductSpecs(
  specs: RawSpecLike[] | null | undefined,
  rawDescription: unknown,
): ProductSpecLike[] {
  const parsed = parseProductDescription(rawDescription);
  const descriptionNorm = normalizeForCompare(parsed.description);
  const out: ProductSpecLike[] = [];
  const seen = new Set<string>();
  let hasColors = false;

  const push = (label: LocalizedTextLike, arValue: string, enValue: string) => {
    const ar = cleanSpaces(arValue);
    const en = cleanSpaces(enValue);
    if (!ar && !en) return;
    const dedupe = `${normalizeForCompare(label.ar)}|${normalizeForCompare(ar || en)}`;
    if (seen.has(dedupe)) return;
    seen.add(dedupe);
    out.push({ k: label, v: { ar: ar || en, en: en || ar } });
  };

  for (const spec of specs ?? []) {
    const { key, value } = specParts(spec);
    const normalizedKey = normalizeKey(key);
    if (!normalizedKey || REMOVED_SPEC_KEYS.has(normalizedKey)) continue;

    const cleanedValue = removeInternalNotes(
      value
        .split("\n")
        .filter((line) => !META_LINE.test(line.trim()))
        .join(" "),
    );
    if (!cleanedValue || isInternalOnly(cleanedValue)) continue;

    const valueNorm = normalizeForCompare(cleanedValue);
    if (
      descriptionNorm &&
      valueNorm &&
      (valueNorm === descriptionNorm ||
        descriptionNorm.includes(valueNorm) ||
        valueNorm.includes(descriptionNorm))
    ) {
      continue;
    }

    const label = SPEC_LABELS[normalizedKey] ?? { ar: cleanSpaces(key), en: cleanSpaces(key) };
    if (label.en === "Colors") {
      hasColors = true;
      push(label, localizeColorValue(cleanedValue, "ar"), localizeColorValue(cleanedValue, "en"));
    } else {
      push(label, cleanedValue, cleanedValue);
    }
  }

  if (!hasColors && parsed.colors) {
    // Colours belong in Specifications, not buried in Description.
    out.unshift({
      k: SPEC_LABELS.colors,
      v: {
        ar: localizeColorValue(parsed.colors, "ar"),
        en: localizeColorValue(parsed.colors, "en"),
      },
    });
  }

  // Stable customer order: colours first, then the remaining details
  // in the order supplied by the catalog.
  return out.sort((a, b) => Number(b.k.en === "Colors") - Number(a.k.en === "Colors"));
}

export function cleanLocalizedProductContent(
  description: LocalizedTextLike,
  specs: RawSpecLike[] | null | undefined,
): { description: LocalizedTextLike; specs: ProductSpecLike[] } {
  const raw = description.ar || description.en || "";
  const parsed = parseProductDescription(raw);
  return {
    description: { ar: parsed.description, en: parsed.description },
    specs: cleanProductSpecs(specs, raw),
  };
}
