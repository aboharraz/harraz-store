// Supplier/company two-letter codes (Ahmed, 2026-12-23). The code
// alone may show on the product page; company names are admin-only
// labels and must never render on the storefront.
export const SUPPLIER_CODES = ["FX", "TP", "ST", "HI", "NF", "GS", "AC", "TM"] as const;
export type SupplierCode = (typeof SUPPLIER_CODES)[number];
export const SUPPLIER_NAMES: Record<SupplierCode, string> = {
  FX: "فوكس", TP: "توب", ST: "استرونج", HI: "هاي كلاس",
  NF: "النفاض", GS: "جراب واسكرينة", AC: "اكشن", TM: "طاهر المحمدي",
};
/** Valid code or null — blank/unknown means unassigned, show nothing. */
export function normalizeSupplierCode(raw: unknown): SupplierCode | null {
  const v = String(raw ?? "").trim().toUpperCase();
  return (SUPPLIER_CODES as readonly string[]).includes(v) ? (v as SupplierCode) : null;
}
