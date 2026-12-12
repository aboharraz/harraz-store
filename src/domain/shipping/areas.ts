// Delivery-area helpers (Al-Dahshan areas, 2026-12-13): Arabic-aware
// search over the area list so «جديله», «جديلة» and «جديلـة» all find
// جديلة. Pure functions — unit-tested in tests/shipping-areas.test.mjs.
// The fee shown here is the server row's fee for preview only; the
// server recomputes the total from the area id at checkout.

export interface DeliveryAreaOption {
  id: number;
  nameAr: string;
  feeMinor: number;
  note?: string;
}

/** Normalize Arabic text for search: strip diacritics/tatweel, unify
 *  ة/ه, ى/ي, إ/أ/آ/ا, ؤ/و, ئ/ي, and Arabic-Indic digits. */
export function normalizeArabicSearch(value: string): string {
  return String(value ?? "")
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[إأآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Filter areas by an Arabic search query (empty query = all).
 *  Prefix matches rank before substring matches. */
export function filterDeliveryAreas(
  areas: DeliveryAreaOption[],
  query: string,
): DeliveryAreaOption[] {
  const q = normalizeArabicSearch(query);
  if (!q) return areas;
  const prefix: DeliveryAreaOption[] = [];
  const contains: DeliveryAreaOption[] = [];
  for (const area of areas) {
    const name = normalizeArabicSearch(area.nameAr);
    if (name.startsWith(q)) prefix.push(area);
    else if (name.includes(q)) contains.push(area);
  }
  return [...prefix, ...contains];
}
