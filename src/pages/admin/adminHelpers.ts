import { numOrNull, pick } from "../../services/api/adminApi.ts";

// Pure admin helpers (2026-12-12) — defensive rendering of unknown
// API shapes: missing values become "—", never a crash, never an
// invented number. Kept component-free so they are unit-testable.

export const dash = (v: unknown): unknown => (v === null || v === undefined || v === "" ? "—" : v);

/** Normalize an unknown insights list item into {label, value, display}.
 *  Accepts {name|name_ar|label|term|… , count|orders|views|…} and
 *  [label, value] pairs. Returns null for unusable items. */
export function insightRow(item: unknown, locale: string): { label: unknown; value: number | null } | null {
  if (Array.isArray(item) && item.length >= 2) {
    return { label: item[0], value: numOrNull(item[1]) };
  }
  if (!item || typeof item !== "object") return null;
  const label = locale === "ar"
    ? pick(item, ["name_ar", "label_ar", "name", "label", "title", "term", "search_term", "governorate_name", "governorate", "category_name", "category", "product_name", "product", "sku", "band", "range", "status"])
    : pick(item, ["name", "label", "title", "term", "search_term", "governorate_name", "governorate", "category_name", "category", "product_name", "product", "sku", "band", "range", "status", "name_ar"]);
  const value = numOrNull(pick(item, ["quantity", "items_quantity", "count", "orders", "views", "adds", "searches", "orders_count", "qty", "total_quantity", "customers", "value", "total", "revenue"]));
  if (label === undefined || value === null) return null;
  const sku = pick(item, ["sku"]);
  return { label: sku && String(sku) !== String(label) ? `${label} (${sku})` : label, value };
}

export const insightRows = (list: unknown, locale: string) =>
  (Array.isArray(list) ? list : []).map((i) => insightRow(i, locale)).filter(Boolean);

/** wa.me link for an Egyptian phone in any common format, or null. */
export function waLink(phone: unknown): string | null {
  const digits = String(phone ?? "").replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/\D/g, "");
  let intl = null;
  if (/^01[0125]\d{8}$/.test(digits)) intl = `20${digits.slice(1)}`;
  else if (/^201[0125]\d{8}$/.test(digits)) intl = digits;
  else if (/^00201[0125]\d{8}$/.test(digits)) intl = digits.slice(2);
  return intl ? `https://wa.me/${intl}` : null;
}
