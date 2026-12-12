import { Check, Circle } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { passwordRules } from "../../utils/authErrors.ts";
import "./AuthSteps.css";

// Password requirements shown upfront with a live checklist
// (Ahmed 2026-12-12) — mirrors backend validators exactly.
export function PasswordChecklist({ password, email = "", name = "" }: {
  password: string; email?: string; name?: string;
}) {
  const { t } = useLocale();
  const rules = passwordRules(password, email, name);
  return (
    <div className="password-rules" aria-live="polite">
      <p className="password-rules-title">{t("auth.passwordRulesTitle")}</p>
      <ul>
        {rules.map((r) => (
          <li key={r.key} className={r.ok ? "is-ok" : ""}>
            {r.ok ? <Check size={14} aria-hidden="true" /> : <Circle size={14} aria-hidden="true" />}
            <span>{t(r.key)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
