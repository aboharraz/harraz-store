import { useEffect, useRef, useState } from "react";
import type * as React from "react";
import { MailCheck, ShieldCheck } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { Button } from "../../components/ui/Button.jsx";
import { apiErrorCode, errorMessageKey, httpStatus } from "../../services/api/client.ts";
import type { ApiUser } from "../../services/api/authApi.ts";
import { sanitizeCode } from "../../utils/otpCode.ts";
import "./AuthSteps.css";

// Email verification code step (2026-12-12), shared by retail +
// wholesale register and by login when the backend answers
// email_not_verified. 6-digit numeric code, centered, dir=ltr (digits
// read left-to-right even in the Arabic RTL layout). Resend is
// rate-limited by a 60s cooldown on top of the backend's own limits.
const RESEND_COOLDOWN_SECONDS = 60;

/** Localized, honest error for a failed verify/resend — raw server
 *  text is never shown. Unknown 4xx codes read as "invalid code". */
function codeErrorKey(err: unknown): string {
  const code = apiErrorCode(err) ?? "";
  const status = httpStatus(err);
  if (status === 429 || code.includes("too_many") || code.includes("rate")
    || code.includes("attempt")) return "auth.codeTooMany";
  if (code.includes("expir")) return "auth.codeExpired";
  if (status !== null && status >= 400 && status < 500) return "auth.codeInvalid";
  return errorMessageKey(err);
}

interface EmailCodeStepProps {
  email: string;
  /** 60 right after registration (a code was just sent); 0 when arriving
   *  from login, so resend is available immediately. */
  initialCooldown?: number;
  onVerified: (user: ApiUser) => void;
  onBack?: () => void;
}

export function EmailCodeStep({ email, initialCooldown = 0, onVerified, onBack }: EmailCodeStepProps) {
  const { t } = useLocale();
  const { verifyEmailCode, resendEmailCode } = useAuth();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(initialCooldown);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (code.length !== 6 || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      onVerified(await verifyEmailCode(email, code));
    } catch (err) {
      setError(t(codeErrorKey(err)));
      setCode("");
      inputRef.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (cooldown > 0 || resending) return;
    setResending(true);
    setError(null);
    setNotice(null);
    try {
      await resendEmailCode(email);
      // The backend answers a generic 200 (no enumeration): say a code
      // was requested, never guarantee it landed in the inbox.
      setNotice(t("auth.codeResent"));
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setError(t(codeErrorKey(err)));
      if (httpStatus(err) === 429) setCooldown(RESEND_COOLDOWN_SECONDS);
    } finally {
      setResending(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="otp-step">
      <p aria-hidden="true"><MailCheck size={24} /></p>
      <h2>{t("auth.verifyTitle")}</h2>
      <p className="text-muted">
        {t("auth.verifyBody")}{" "}
        <span className="otp-email ltr-isolate">{email}</span>
      </p>
      <p className="text-muted">{t("auth.verifySpamHint")}</p>
      <div className="field">
        <label className="field-label" htmlFor="otp-code">{t("auth.codeLabel")}</label>
        <input
          id="otp-code"
          ref={inputRef}
          className="control otp-input"
          dir="ltr"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          placeholder="••••••"
          value={code}
          onChange={(e) => setCode(sanitizeCode(e.target.value))}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "otp-error" : undefined}
        />
      </div>
      {error && <p role="alert" id="otp-error" className="otp-error">{error}</p>}
      {notice && <p role="status" className="otp-notice">{notice}</p>}
      <Button type="submit" size="lg" loading={busy} disabled={code.length !== 6}>
        <ShieldCheck size={16} aria-hidden="true" /> {t("auth.verifyButton")}
      </Button>
      <p className="otp-resend">
        <span className="text-muted">{t("auth.codeNotReceived")}</span>
        <button type="button" onClick={() => void resend()}
          disabled={cooldown > 0 || resending}>
          {cooldown > 0
            ? t("auth.resendIn").replace("{n}", String(cooldown))
            : t("auth.resendCode")}
        </button>
      </p>
      {onBack && (
        <p className="otp-resend">
          <button type="button" onClick={onBack}>{t("auth.backToLogin")}</button>
        </p>
      )}
    </form>
  );
}
