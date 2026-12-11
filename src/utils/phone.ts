// Egyptian mobile normalization (FE-19). Accepts Arabic-Indic (٠-٩) and
// Eastern Arabic (۰-۹) digits, spaces/dashes/parentheses, and optional
// +20 / 0020 / 20 country prefix. Valid mobile prefixes: 010, 011, 012, 015.
export function normalizeDigits(input: string): string {
  return String(input ?? "").replace(/[٠-٩۰-۹]/g, (d) => {
    const code = d.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}
export function normalizeEgyptianPhone(input: string): string | null {
  let s = normalizeDigits(input).replace(/[\s\-().]/g, "");
  if (s.startsWith("+20")) s = "0" + s.slice(3);
  else if (s.startsWith("0020")) s = "0" + s.slice(4);
  else if (/^20(1[0125]\d{8})$/.test(s)) s = "0" + s.slice(2);
  return /^01[0125]\d{8}$/.test(s) ? s : null;
}
export const isValidEgyptianPhone = (input: string): boolean => normalizeEgyptianPhone(input) !== null;
