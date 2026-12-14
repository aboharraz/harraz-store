import { useEffect, useRef, useState } from "react";
import type * as React from "react";
import { Link } from "react-router-dom";
import { KeyRound, MailQuestion, MessageCircle, ShieldCheck } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { Input } from "../../components/ui/Input.tsx";
import { PasswordInput } from "../../components/ui/PasswordInput.tsx";
import { Button } from "../../components/ui/Button.jsx";
import { Breadcrumb } from "../../components/ui/Breadcrumb.jsx";
import { apiErrorCode, errorMessageKey, fieldErrorLists, httpStatus } from "../../services/api/client.ts";
import { mapAuthErrors } from "../../utils/authErrors.ts";
import {
  attemptsRemaining, authFailureMessage, retryAfterSeconds,
} from "../../utils/authFailure.ts";
import { useCountdown } from "../../hooks/useCountdown.ts";
import { sanitizeCode } from "../../utils/otpCode.ts";
import { EGYPT_DIALLING_CODE, maskPhone, toLocalEgyptian } from "../../utils/whatsappReset.ts";
import { PasswordChecklist } from "./PasswordChecklist.tsx";
import "./AccountPage.css";
import "./AuthSteps.css";

// Password recovery (2026-12-14). WhatsApp is the PRIMARY route because
// the store already runs on WhatsApp; the emailed reset link is one click
// away as the fallback for an account whose phone number is lost.
//
// Three screens in one page:
//   1 phone      -> POST /auth/password-reset/whatsapp/  (code on WhatsApp)
//   2 code       -> POST .../whatsapp/verify/             (single-use token)
//   3 password   -> POST .../whatsapp/confirm/            (new password)
// plus an email panel that uses the existing emailed reset link.
//
// The backend never says whether a number has an account, so the copy
// never promises that a code was delivered: it says one was requested.
// When the WhatsApp channel itself is down (template not approved yet,
// token missing) the API answers 503 whatsapp_unavailable and this screen
// says so plainly and moves the customer to the email route.
type Step = "phone" | "email" | "code" | "password" | "done";

const RESEND_FALLBACK_SECONDS = 60;

export function ForgotPasswordPage() {
  const { t } = useLocale();
  const {
    requestWhatsAppReset, verifyWhatsAppResetCode, confirmWhatsAppReset,
    requestPasswordReset,
  } = useAuth();
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [form, setForm] = useState({ password: "", confirm: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  // Two separate countdowns: the code-resend cooldown (step 1/2) must not
  // disable the password submit in step 3.
  const [cooldown, setCooldown] = useCountdown(0);
  const [passwordWait, setPasswordWait] = useCountdown(0);
  const codeRef = useRef<HTMLInputElement | null>(null);
  const codeFormRef = useRef<HTMLFormElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);
  const autoSubmitted = useRef("");

  const resetMessages = () => {
    setFormError(null);
    setErrors({});
  };

  /** A 429 (throttle) or lockout answers with a real wait time. */
  const handleWait = (err: unknown) => {
    const wait = retryAfterSeconds(err);
    if (wait) setCooldown(wait);
  };

  const submitPhone = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy || cooldown > 0) return;
    resetMessages();
    const local = toLocalEgyptian(phone);
    if (!local) {
      setErrors({ phone: t("shop.phoneError") });
      return;
    }
    setBusy(true);
    try {
      const answer = await requestWhatsAppReset(local);
      setSentTo(local);
      setCooldown(typeof answer?.retry_after === "number" && answer.retry_after > 0
        ? Math.round(answer.retry_after) : RESEND_FALLBACK_SECONDS);
      setNotice(t("auth.whatsappCodeSent"));
      setCode("");
      autoSubmitted.current = "";
      setStep("code");
    } catch (err) {
      handleWait(err);
      if (apiErrorCode(err) === "whatsapp_unavailable") {
        // Clear, not silent: say the channel is unavailable and move the
        // customer to the email route they can actually use.
        setFormError(t("auth.whatsappUnavailable"));
        setStep("email");
      } else if (httpStatus(err) === 429) {
        setFormError(authFailureMessage(err, t));
      } else if (httpStatus(err) === 400 && Object.keys(fieldErrorLists(err)).length > 0) {
        const { mapped } = mapAuthErrors(fieldErrorLists(err), { phone: "phone" }, t);
        setErrors(mapped);
        if (Object.keys(mapped).length === 0) setFormError(t(errorMessageKey(err)));
      } else {
        setFormError(t(errorMessageKey(err)));
      }
    } finally {
      setBusy(false);
    }
  };

  const submitCode = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy || code.length !== 6) return;
    resetMessages();
    setBusy(true);
    try {
      const answer = await verifyWhatsAppResetCode(sentTo, code);
      setResetToken(answer.reset_token);
      setStep("password");
      setNotice(null);
    } catch (err) {
      handleWait(err);
      const left = attemptsRemaining(err);
      const base = authFailureMessage(err, t);
      setFormError(left !== null && left > 0
        ? `${base} ${t("auth.attemptsRemaining").replace("{n}", String(left))}`
        : base);
      setCode("");
      autoSubmitted.current = "";
      codeRef.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (step !== "code" || code.length !== 6 || busy) return;
    if (autoSubmitted.current === code) return;
    autoSubmitted.current = code;
    codeFormRef.current?.requestSubmit?.();
  }, [code, step, busy]);

  const resendCode = async () => {
    if (cooldown > 0 || resending || !sentTo) return;
    resetMessages();
    setResending(true);
    try {
      const answer = await requestWhatsAppReset(sentTo);
      setNotice(t("auth.whatsappCodeSent"));
      setCooldown(typeof answer?.retry_after === "number" && answer.retry_after > 0
        ? Math.round(answer.retry_after) : RESEND_FALLBACK_SECONDS);
    } catch (err) {
      handleWait(err);
      setFormError(apiErrorCode(err) === "whatsapp_unavailable"
        ? t("auth.whatsappUnavailable") : authFailureMessage(err, t));
      if (apiErrorCode(err) === "whatsapp_unavailable") setStep("email");
    } finally {
      setResending(false);
    }
  };

  const submitEmail = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy || cooldown > 0) return;
    resetMessages();
    const address = email.trim();
    if (!address) {
      setErrors({ email: t("shop.required") });
      return;
    }
    setBusy(true);
    try {
      await requestPasswordReset(address);
      setNotice(t("auth.resetSent"));
      setCooldown(RESEND_FALLBACK_SECONDS);
    } catch (err) {
      handleWait(err);
      setFormError(httpStatus(err) === 429
        ? authFailureMessage(err, t) : t(errorMessageKey(err)));
    } finally {
      setBusy(false);
    }
  };

  const submitPassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy || passwordWait > 0) return;
    resetMessages();
    const errs: Record<string, string> = {};
    if (!form.password) errs.password = t("shop.required");
    else if (form.password !== form.confirm) errs.confirm = t("auth.passwordsDiffer");
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      (errs.password ? passwordRef : null)?.current?.focus();
      return;
    }
    setBusy(true);
    try {
      await confirmWhatsAppReset(resetToken, form.password);
      setStep("done");
    } catch (err) {
      const wait = retryAfterSeconds(err);
      if (wait) setPasswordWait(wait);
      const status = httpStatus(err);
      const errorCode = apiErrorCode(err);
      const { mapped } = mapAuthErrors(fieldErrorLists(err), {
        new_password: "password", password: "password",
      }, t);
      setErrors(mapped);
      if (errorCode === "used_token" || errorCode === "expired_token" || errorCode === "invalid_token") {
        // The token is gone: start again from the phone step.
        setStep("phone");
        setCode("");
        setResetToken("");
        setFormError(t("auth.resetTokenExpired"));
      } else if (status === 429) {
        setFormError(authFailureMessage(err, t));
      } else if (Object.keys(mapped).length === 0) {
        setFormError(t("auth.resetFailed"));
      }
    } finally {
      setBusy(false);
    }
  };

  const title = step === "code" ? t("auth.verifyWhatsappTitle")
    : step === "password" || step === "done" ? t("auth.resetPageTitle")
      : t("auth.forgotTitle");

  return (
    <section className="container page-shell">
      <Breadcrumb ariaLabel={t("uikit.breadcrumb")} items={[
        { label: t("nav.home"), to: "/" },
        { label: t("auth.forgotTitle") },
      ]} />
      <div className="auth-card">
        <p className="auth-icon" aria-hidden="true"><KeyRound size={24} /></p>
        <h1>{title}</h1>

        {step === "phone" && (
          <>
            <p className="text-muted">{t("auth.forgotBody")}</p>
            <form onSubmit={submitPhone} noValidate className="auth-form">
              <div className="field">
                <label className="field-label" htmlFor="reset-phone">
                  {t("auth.phone")}<span className="field-required" aria-hidden="true"> *</span>
                </label>
                <div className="phone-controls">
                  <select className="control country-select" dir="ltr"
                    aria-label={`${t("auth.countryCode")} ${t("auth.countryEgypt")}`}
                    value={EGYPT_DIALLING_CODE}
                    onChange={() => { /* Egypt only: the backend validates it */ }}>
                    <option value={EGYPT_DIALLING_CODE}>{EGYPT_DIALLING_CODE}</option>
                  </select>
                  <input id="reset-phone" className="control" dir="ltr" required
                    type="tel" inputMode="tel" autoComplete="tel"
                    placeholder="01xxxxxxxxx" autoFocus
                    value={phone} onChange={(e) => setPhone(e.target.value)}
                    aria-invalid={errors.phone ? true : undefined}
                    aria-describedby={errors.phone ? "reset-phone-error" : undefined} />
                </div>
                {errors.phone && (
                  <p className="field-error" id="reset-phone-error" role="alert">{errors.phone}</p>
                )}
              </div>
              {formError && <p role="alert" aria-live="assertive" className="auth-error">{formError}</p>}
              <Button type="submit" size="lg" loading={busy} disabled={cooldown > 0}>
                <MessageCircle size={16} aria-hidden="true" />
                {cooldown > 0
                  ? t("auth.tryAgainIn").replace("{n}", String(cooldown))
                  : t("auth.sendWhatsappCode")}
              </Button>
            </form>
            <p className="text-muted auth-help-or">{t("auth.resetOr")}</p>
            <Button variant="secondary" size="lg"
              onClick={() => { resetMessages(); setNotice(null); setStep("email"); }}>
              <MailQuestion size={16} aria-hidden="true" /> {t("auth.useEmailInstead")}
            </Button>
          </>
        )}

        {step === "email" && (
          <>
            <p className="text-muted">{t("auth.resetEmailBody")}</p>
            {notice && <p role="status" className="otp-notice">{notice}</p>}
            <form onSubmit={submitEmail} noValidate className="auth-form">
              <Input id="reset-email" label={t("auth.email")} required
                type="email" autoComplete="email" dir="ltr" autoFocus
                value={email} onChange={(e) => setEmail(e.target.value)}
                error={errors.email} />
              {formError && <p role="alert" aria-live="assertive" className="auth-error">{formError}</p>}
              <Button type="submit" size="lg" loading={busy} disabled={cooldown > 0}>
                <MailQuestion size={16} aria-hidden="true" />
                {cooldown > 0
                  ? t("auth.tryAgainIn").replace("{n}", String(cooldown))
                  : t("auth.resetEmail")}
              </Button>
            </form>
            <p className="text-muted auth-help-or">{t("auth.resetOr")}</p>
            <Button variant="secondary" size="lg"
              onClick={() => { resetMessages(); setNotice(null); setStep("phone"); }}>
              <MessageCircle size={16} aria-hidden="true" /> {t("auth.useWhatsappInstead")}
            </Button>
          </>
        )}

        {step === "code" && (
          <form onSubmit={submitCode} noValidate className="otp-step" ref={codeFormRef}>
            <p className="text-muted">
              {t("auth.whatsappCodeBody")}{" "}
              <span className="otp-email ltr-isolate">{maskPhone(sentTo)}</span>
            </p>
            <div className="field">
              <label className="field-label" htmlFor="reset-code">{t("auth.codeLabel")}</label>
              <input id="reset-code" ref={codeRef} className="control otp-input"
                dir="ltr" inputMode="numeric" autoComplete="one-time-code"
                pattern="[0-9]{6}" placeholder="------" autoFocus
                value={code}
                onChange={(e) => setCode(sanitizeCode(e.target.value))}
                aria-invalid={formError ? true : undefined}
                aria-describedby={formError ? "reset-code-error" : undefined} />
            </div>
            {formError && (
              <p role="alert" aria-live="assertive" id="reset-code-error" className="otp-error">{formError}</p>
            )}
            {notice && <p role="status" className="otp-notice">{notice}</p>}
            <Button type="submit" size="lg" loading={busy} disabled={code.length !== 6}>
              <ShieldCheck size={16} aria-hidden="true" /> {t("auth.verifyButton")}
            </Button>
            <p className="otp-resend">
              <span className="text-muted">{t("auth.codeNotReceived")}</span>
              <button type="button" onClick={() => void resendCode()}
                disabled={cooldown > 0 || resending}>
                {cooldown > 0
                  ? t("auth.resendIn").replace("{n}", String(cooldown))
                  : t("auth.resendCode")}
              </button>
            </p>
            <p className="otp-resend">
              <button type="button" onClick={() => { resetMessages(); setNotice(null); setStep("phone"); }}>
                {t("auth.changeNumber")}
              </button>
            </p>
          </form>
        )}

        {step === "password" && (
          <>
            <p className="text-muted">{t("auth.resetPageBody")}</p>
            <form onSubmit={submitPassword} noValidate className="auth-form">
              <PasswordInput id="reset-password" label={t("auth.newPassword")} required
                ref={passwordRef} autoComplete="new-password" autoFocus
                value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                error={errors.password} />
              <PasswordInput id="reset-confirm" label={t("auth.confirmPassword")} required
                autoComplete="new-password" value={form.confirm}
                onChange={(e) => setForm((f) => ({ ...f, confirm: e.target.value }))}
                error={errors.confirm} />
              <PasswordChecklist password={form.password} />
              {formError && <p role="alert" aria-live="assertive" className="auth-error">{formError}</p>}
              <Button type="submit" size="lg" loading={busy} disabled={passwordWait > 0}>
                {passwordWait > 0
                  ? t("auth.tryAgainIn").replace("{n}", String(passwordWait))
                  : t("auth.resetSubmit")}
              </Button>
            </form>
          </>
        )}

        {step === "done" && (
          <>
            <p role="status">{t("auth.resetDoneTitle")}</p>
            <p className="text-muted">{t("auth.resetDoneBody")}</p>
            <p className="auth-actions">
              <Link to="/login" className="btn btn-primary btn-lg">{t("auth.login")}</Link>
            </p>
          </>
        )}

        {step !== "done" && (
          <p className="text-muted auth-switch">
            <Link to="/login">{t("auth.backToLogin")}</Link>
          </p>
        )}
      </div>
    </section>
  );
}
