// Specific auth error mapping (Ahmed 2026-12-12): backend field errors
// become clear localized messages — never vague «البيانات غير مقبولة»
// when the server said exactly what is wrong. Raw server text is matched
// by pattern only and never displayed.
export function authFieldErrorKey(field: string, message: string): string {
  const m = (message || "").toLowerCase();
  if (/already exists|already registered|unique/.test(m)) {
    if (field === "email") return "auth.emailTaken";
    if (field === "phone") return "auth.phoneTaken";
  }
  if (field === "password" || field === "new_password") {
    if (/too short|at least \d+ character/.test(m)) return "auth.passwordTooShort";
    if (/too common/.test(m)) return "auth.passwordCommon";
    if (/entirely numeric|only numbers/.test(m)) return "auth.passwordNumeric";
    if (/too similar/.test(m)) return "auth.passwordSimilar";
    if (/required|blank/.test(m)) return "shop.required";
    return "auth.passwordWeak";
  }
  if (field === "email") {
    if (/required|blank/.test(m)) return "shop.required";
    return "auth.emailInvalid";
  }
  if (field === "phone") return "shop.phoneError";
  if (field === "business_name") return "auth.businessRequired";
  if (field === "first_name" || field === "last_name") return "auth.nameRequired";
  if (/required|blank|may not be blank/.test(m)) return "shop.required";
  if (/too long|max_length|no more than/.test(m)) return "auth.fieldTooLong";
  return "auth.fieldInvalid";
}

/** Map a {field: [messages]} record to localized strings via t(). */
export function mapAuthErrors(
  lists: Record<string, string[]>,
  fieldMap: Record<string, string>,
  t: (key: string) => string,
): { mapped: Record<string, string>; emailTaken: boolean } {
  const mapped: Record<string, string> = {};
  let emailTaken = false;
  for (const [serverField, uiField] of Object.entries(fieldMap)) {
    const msgs = lists[serverField];
    if (!msgs?.length) continue;
    const keys = [...new Set(msgs.map((m) => authFieldErrorKey(serverField, m)))];
    if (keys.includes("auth.emailTaken")) emailTaken = true;
    const text = keys.map((k) => t(k)).join(" ");
    mapped[uiField] = mapped[uiField] ? `${mapped[uiField]} ${text}` : text;
  }
  return { mapped, emailTaken };
}

const COMMON = new Set([
  "password","password1","password123","12345678","123456789","1234567890",
  "qwerty123","1111111111","0000000000","iloveyou","admin123","letmein123",
  "welcome123","football","baseball","sunshine","princess","dragon123",
]);

export interface PasswordRule { key: string; ok: boolean }

/** Live checklist mirroring backend validators: min 12, not entirely
 *  numeric, not common, not similar to email/name. */
export function passwordRules(password: string, email = "", name = ""): PasswordRule[] {
  const pw = password || "";
  const lower = pw.toLowerCase();
  const parts = [email.split("@")[0], ...name.toLowerCase().split(/\s+/)].filter((p) => p && p.length >= 3);
  const similar = parts.some((p) => lower.includes(p.toLowerCase()));
  return [
    { key: "auth.ruleLength", ok: pw.length >= 12 },
    { key: "auth.ruleNotNumeric", ok: pw.length > 0 && !/^\d+$/.test(pw) },
    { key: "auth.ruleNotCommon", ok: pw.length > 0 && !COMMON.has(lower) },
    { key: "auth.ruleNotSimilar", ok: pw.length > 0 && !similar },
  ];
}
