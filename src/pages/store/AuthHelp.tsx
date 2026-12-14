import { useState } from "react";
import { Link } from "react-router-dom";
import { MailQuestion, MessageCircle } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { errorMessageKey, httpStatus } from "../../services/api/client.ts";
import { authFailureMessage, retryAfterSeconds } from "../../utils/authFailure.ts";
import { useCountdown } from "../../hooks/useCountdown.ts";
import { whatsappLink } from "../../utils/whatsappLink.js";
import "./AuthSteps.css";

// Login help (2026-12-12, extended 2026-12-14): register link, and a
// password reset that leads with the WhatsApp code flow (the primary
// route, /forgot-password), then the emailed reset link, then human
// WhatsApp support. Copy stays honest: a reset request never promises a
// message that cannot arrive.
interface AuthHelpProps {
  registerTo: string;
  registerLabel: string;
  /** Prefilled into the reset request / WhatsApp message when typed. */
  email?: string;
}

export function AuthHelp({ registerTo, registerLabel, email }: AuthHelpProps) {
  const { t } = useLocale();
  const { requestPasswordReset } = useAuth();
  const [showReset, setShowReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useCountdown(0);
  const target = (email ?? "").trim();
  const message = t("auth.resetWhatsappMessage") + (target ? ` (${target})` : "");

  const sendResetLink = async () => {
    if (cooldown > 0 || busy) return;
    if (!target) {
      setError(t("auth.resetEmailNeedsAddress"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await requestPasswordReset(target);
      // Generic by design: the backend never says whether the address exists.
      setSent(true);
      setCooldown(60);
    } catch (err) {
      const wait = retryAfterSeconds(err);
      if (wait) setCooldown(wait);
      setError(httpStatus(err) === 429
        ? authFailureMessage(err, t) : t(errorMessageKey(err)));
    } finally {
      setBusy(false);
    }
  };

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
        <div className="auth-help-panel" role="group" aria-label={t("auth.resetTitle")}>
          <p><strong>{t("auth.resetTitle")}</strong></p>
          <Link to="/forgot-password" className="btn btn-primary btn-lg">
            <MessageCircle size={16} aria-hidden="true" /> {t("auth.forgotWhatsappCta")}
          </Link>
          <p className="text-muted auth-help-or">{t("auth.resetOr")}</p>
          <p className="text-muted">{t("auth.resetEmailBody")}</p>
          {sent && <p role="status" className="otp-notice">{t("auth.resetSent")}</p>}
          {error && <p role="alert" className="auth-error">{error}</p>}
          <button type="button" className="btn btn-secondary btn-lg"
            onClick={() => void sendResetLink()} disabled={busy || cooldown > 0}>
            <MailQuestion size={16} aria-hidden="true" />
            {cooldown > 0
              ? t("auth.resendIn").replace("{n}", String(cooldown))
              : t("auth.resetEmail")}
          </button>
          <p className="text-muted auth-help-or">{t("auth.resetOr")}</p>
          <p className="text-muted">{t("auth.resetBody")}</p>
          <a className="btn btn-secondary btn-lg" href={whatsappLink(message)}
            target="_blank" rel="noreferrer">
            <MessageCircle size={16} aria-hidden="true" /> {t("auth.resetWhatsapp")}
          </a>
        </div>
      )}
    </div>
  );
}
