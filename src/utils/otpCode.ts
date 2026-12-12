/** Keep digits only (Arabic-Indic digits normalised), max 6 — the
 *  email verification code input contract. */
export function sanitizeCode(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/\D/g, "")
    .slice(0, 6);
}
