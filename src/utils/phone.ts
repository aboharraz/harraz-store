// Egyptian mobile normalization — shared by EVERY phone input
// (retail register, wholesale register/apply, checkout, tracking).
// Accepts 01xxxxxxxxx, +201…, 201…, 00201…, +20 (0)1…, spaces,
// dashes, parentheses, Arabic-Indic/Eastern/fullwidth digits and
// invisible copy-paste characters. Valid prefixes: 010/011/012/015.
export function normalizeDigits(input: string): string {
  return String(input ?? "")
    .replace(/[٠-٩۰-۹]/g, (d) => {
      const code = d.charCodeAt(0);
      return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
    })
    .replace(/[０-９]/g, (d) => String(d.charCodeAt(0) - 0xff10));
}
export function normalizeEgyptianPhone(input: string): string | null {
  let s = normalizeDigits(input).replace(/[^0-9+]/g, "");
  s = s.replace(/(?!^)\+/g, "");
  if (s.startsWith("+0020")) s = "0" + s.slice(5);
  else if (s.startsWith("+20")) s = "0" + s.slice(3);
  else if (s.startsWith("0020")) s = "0" + s.slice(4);
  else if (/^20(1[0125]\d{8})$/.test(s)) s = "0" + s.slice(2);
  // Trunk zero kept after country code: +20 (0)106… -> 0106…
  if (/^00(1[0125]\d{8})$/.test(s)) s = "0" + s.slice(2);
  return /^01[0125]\d{8}$/.test(s) ? s : null;
}
export const isValidEgyptianPhone = (input: string): boolean => normalizeEgyptianPhone(input) !== null;
