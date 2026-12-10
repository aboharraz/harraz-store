// Locale-aware formatting (Spec 1.3, 4.8). Money is handled in integer minor units.
export function formatEGP(minorUnits, locale) {
  const value = minorUnits / 100;
  const formatted = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-EG", {
    maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
  }).format(value);
  return locale === "ar" ? `${formatted} ج.م` : `EGP ${formatted}`;
}
export function formatNumber(value, locale) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-EG").format(value);
}
export function formatDate(iso, locale) {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-EG", { dateStyle: "medium" }).format(new Date(iso));
}
