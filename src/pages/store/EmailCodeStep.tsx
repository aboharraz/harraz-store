import { useEffect, useRef, useState } from "react";
import type * as React from "react";
import { MailCheck, ShieldCheck } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { Button } from "../../components/ui/Button.jsx";
import { httpStatus } from "../../services/api/client.ts";
import type { ApiUser } from "../../services/api/authApi.ts";
import {
  attemptsRemaining, authFailureMessage, retryAfterSeconds,
} from "../../utils/authFailure.ts";
import { useCountdown } from "../../hooks/useCountdown.ts";
import { sanitizeCode } from "../../utils/otpCode.ts";
import "./AuthSteps.css";

// Email verification code step (2026-12-12, hardened 2026-12-14),
// shared by retail + wholesale register and by login when the backend
// answers email_not_verified. 6-digit numeric code, centered, dir=ltr
// (digits read left-to-right even in the Arabic RTL layout).
//
// 2026-12-14: the resend cooldown comes from the SERVER (retry_after), a
// wrong code says how many tries are left, and a complete 6-digit code
// submits itself so nobody has to hunt for the button.
const RESEND_COOLDOWN_SECONDS = 60;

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
  const [cooldown, setCooldown] = useCountdown(initialCooldown);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const autoSubmitted = useRef("");

  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => {
    if (code.length !== 6 || busy || autoSubmitted.current === code) return;
    autoSubmitted.current = code;
    formRef.current?.requestSubmit?.();
  }, [code, busy]);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (code.length !== 6 || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      onVerified(await verifyEmailCode(email, code));
    } catch (err) {
      const left = attemptsRemaining(err);
      const base = authFailureMessage(err, t);
      setError(left !== null && left > 0
        ? `${base} ${t("auth.attemptsRemaining").replace("{n}", String(left))}`
        : base);
      setCode("");
      autoSubmitted.current = "";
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
      const answer = await resendEmailCode(email);
      // The backend answers a generic 200 (no enumeration): say a code
      // was requested, never guarantee it landed in the inbox.
      setNotice(t("auth.codeResent"));
      const wait = typeof answer?.retry_after === "number" && answer.retry_after > 0
        ? Math.round(answer.retry_after) : RESEND_COOLDOWN_SECONDS;
      setCooldown(wait);
    } catch (err) {
      const wait = retryAfterSeconds(err);
      setError(authFailureMessage(err, t));
      setCooldown(wait ?? (httpStatus(err) === 429 ? RESEND_COOLDOWN_SECONDS : 0));
    } finally {
      setResending(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="otp-step" ref={formRef}>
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
      {error && <p role="alert" aria-live="assertive" id="otp-error" className="otp-error">{error}</p>}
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
          <button type="button" onClick={onBack}>{t("auth.useAnotherEmail")}</button>
        </p>
      )}
    </form>
  );
}
