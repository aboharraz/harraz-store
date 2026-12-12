import { useState } from "react";
import { Link } from "react-router-dom";
import { MessageCircle } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { whatsappLink } from "../../utils/whatsappLink.js";
import "./AuthSteps.css";

// Login help (2026-12-12): clear «ليس لديك حساب؟ سجّل» register link and
// an HONEST forgot-password flow. Store email (SMTP) may be off, so we
// never promise a reset email was sent — until email is activated,
// password reset goes through WhatsApp support (201043374349), where
// the store verifies the account owner before resetting anything.
interface AuthHelpProps {
  registerTo: string;
  registerLabel: string;
  /** Prefilled into the WhatsApp message when the user typed it. */
  email?: string;
}

export function AuthHelp({ registerTo, registerLabel, email }: AuthHelpProps) {
  const { t } = useLocale();
  const [showReset, setShowReset] = useState(false);
  const message = t("auth.resetWhatsappMessage")
    + (email?.trim() ? ` (${email.trim()})` : "");
  return (
    <div className="auth-help">
      <p className="auth-help-links">
        <span className="text-muted">{t("auth.noAccount")}</span>
        <Link to={registerTo}>{registerLabel}</Link>
        <button type="button" aria-expanded={showReset}
          onClick={() => setShowReset((v) => !v)}>
          {t("auth.forgotPassword")}
        </button>
      </p>
      {showReset && (
        <div className="auth-help-panel" role="status">
          <p><strong>{t("auth.resetTitle")}</strong></p>
          <p className="text-muted">{t("auth.resetBody")}</p>
          <a className="btn btn-primary btn-lg" href={whatsappLink(message)}
            target="_blank" rel="noreferrer">
            <MessageCircle size={16} aria-hidden="true" /> {t("auth.resetWhatsapp")}
          </a>
        </div>
      )}
    </div>
  );
}
