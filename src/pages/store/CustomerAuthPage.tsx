import { useRef, useState } from "react";
import type * as React from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { LogIn, User, UserPlus } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { Input } from "../../components/ui/Input.tsx";
import { PasswordInput } from "../../components/ui/PasswordInput.tsx";
import { Button } from "../../components/ui/Button.jsx";
import { Breadcrumb } from "../../components/ui/Breadcrumb.jsx";
import { EmailCodeStep } from "./EmailCodeStep.tsx";
import { AuthHelp } from "./AuthHelp.tsx";
import {
  errorMessageKey, fieldErrorLists, httpStatus, isEmailNotVerified,
} from "../../services/api/client.ts";
import { mapAuthErrors } from "../../utils/authErrors.ts";
import { authFailureMessage, retryAfterSeconds } from "../../utils/authFailure.ts";
import { useCountdown } from "../../hooks/useCountdown.ts";
import { PasswordChecklist } from "./PasswordChecklist.tsx";
import { isVerificationRequired } from "../../services/api/authApi.ts";
import { normalizeEgyptianPhone } from "../../utils/phone.ts";
import { validateCustomerNextPath } from "../../routes/authRedirect.ts";
import "./AccountPage.css";

// Customer (retail) login + registration (2026-12-12, hardened
// 2026-12-14). POST /auth/login/ and POST /auth/register/ via
// AuthContext; the backend owns the HttpOnly session cookie. When email
// OTP is on, register answers {verification_required:true,email} (no
// session) and login of an unverified account fails with
// email_not_verified — both land on the shared 6-digit code step.
//
// 2026-12-14: rate limits and account lockouts show a real countdown with
// the submit button disabled, the first invalid field takes focus,
// password fields have a show/hide control, and the register screen
// states the terms it is accepting.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FIELD_IDS: Record<string, string> = {
  name: "auth-name", email: "auth-email", phone: "auth-phone", password: "auth-password",
};
const FIELD_ORDER = ["name", "email", "phone", "password"];

function CustomerAuthForm({ mode }: { mode: "login" | "register" }) {
  const { t } = useLocale();
  const { login, register, user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = validateCustomerNextPath(params.get("next"));
  const nextQuery = next !== "/account" ? `?next=${encodeURIComponent(next)}` : "";
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [emailTaken, setEmailTaken] = useState(false);
  const [busy, setBusy] = useState(false);
  const [waitSeconds, setWait] = useCountdown(0);
  // Email awaiting its verification code (register OTP or login
  // email_not_verified); initialCooldown 60 when a code was just sent.
  const [verify, setVerify] = useState<{ email: string; cooldown: number } | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const isRegister = mode === "register";
  const set = (k: string) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const focusFirstError = (errs: Record<string, string>) => {
    const first = FIELD_ORDER.find((k) => errs[k]);
    if (!first) return;
    const el = formRef.current?.querySelector<HTMLInputElement>(`#${FIELD_IDS[first]}`);
    el?.focus();
  };

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (waitSeconds > 0 || busy) return;
    const errs: Record<string, string> = {};
    if (isRegister && !form.name.trim()) errs.name = t("shop.required");
    if (!form.email.trim()) errs.email = t("shop.required");
    else if (!EMAIL_RE.test(form.email.trim())) errs.email = t("auth.emailInvalid");
    if (isRegister && !normalizeEgyptianPhone(form.phone)) errs.phone = t("shop.phoneError");
    if (!form.password) errs.password = t("shop.required");
    setErrors(errs);
    setFormError(null);
    setEmailTaken(false);
    if (Object.keys(errs).length > 0) {
      focusFirstError(errs);
      return;
    }
    setBusy(true);
    try {
      if (isRegister) {
        const parts = form.name.trim().split(/\s+/);
        const result = await register({
          email: form.email.trim(),
          password: form.password,
          first_name: parts[0],
          last_name: parts.slice(1).join(" "),
          phone: normalizeEgyptianPhone(form.phone) ?? form.phone.trim(),
        });
        if (isVerificationRequired(result)) {
          setVerify({ email: result.email || form.email.trim(), cooldown: 60 });
          return;
        }
      } else {
        await login(form.email.trim(), form.password);
      }
      navigate(next, { replace: true });
    } catch (err) {
      if (!isRegister && isEmailNotVerified(err)) {
        setFormError(t("auth.emailNotVerified"));
        setVerify({ email: form.email.trim(), cooldown: 0 });
        return;
      }
      // Specific localized message per server field error (duplicate
      // email, weak password rule, …) — raw server text never shown.
      const { mapped, emailTaken: taken } = mapAuthErrors(fieldErrorLists(err), {
        first_name: "name", last_name: "name", email: "email",
        phone: "phone", password: "password",
      }, t);
      setErrors(mapped);
      setEmailTaken(taken);
      if (Object.keys(mapped).length > 0) focusFirstError(mapped);
      const status = httpStatus(err);
      const wait = retryAfterSeconds(err);
      if (wait) setWait(wait); // lockout / throttle: count down, then retry
      if (status === 429) {
        setFormError(authFailureMessage(err, t));
      } else if (!isRegister && status !== null && status >= 400 && status < 500) {
        // Generic credential error: never reveal whether the email or
        // the password was the wrong part.
        setFormError(t("auth.loginError"));
      } else if (Object.keys(mapped).length === 0) {
        setFormError(t(errorMessageKey(err)) === t("shop.orderErrorGeneric")
          ? t(isRegister ? "auth.registerError" : "auth.loginError")
          : t(errorMessageKey(err)));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="container page-shell">
      <Breadcrumb ariaLabel={t("uikit.breadcrumb")} items={[
        { label: t("nav.home"), to: "/" },
        { label: t("nav.account"), to: "/account" },
        { label: isRegister ? t("auth.registerTitle") : t("auth.loginTitle") },
      ]} />
      <div className="auth-card">
        <p className="auth-icon" aria-hidden="true"><User size={24} /></p>
        <h1>{isRegister ? t("auth.registerTitle") : t("auth.loginTitle")}</h1>
        <p className="text-muted">{isRegister ? t("auth.registerBody") : t("auth.loginBody")}</p>
        {user && !verify ? (
          <>
            <p role="status">{t("auth.signedInAs")} <span className="ltr-isolate">{user.email}</span></p>
            <p className="auth-actions">
              <Link to="/account" className="btn btn-primary btn-lg">{t("auth.goAccount")}</Link>
            </p>
          </>
        ) : verify ? (
          <>
            {formError && <p role="alert" className="auth-error">{formError}</p>}
            <EmailCodeStep
              email={verify.email}
              initialCooldown={verify.cooldown}
              onVerified={() => navigate(next, { replace: true })}
              onBack={() => { setVerify(null); setFormError(null); }}
            />
          </>
        ) : (
          <>
            <form onSubmit={submit} noValidate className="auth-form" ref={formRef}>
              {isRegister && (
                <Input id="auth-name" label={t("auth.name")} required
                  autoComplete="name" value={form.name}
                  onChange={set("name")} error={errors.name} />
              )}
              <Input id="auth-email" label={t("auth.email")} required
                type="email" autoComplete={isRegister ? "email" : "username"}
                autoFocus={!isRegister} dir="ltr"
                value={form.email} onChange={set("email")} error={errors.email} />
              {isRegister && (
                <Input id="auth-phone" label={t("auth.phone")} required
                  inputMode="tel" autoComplete="tel" dir="ltr"
                  placeholder="01xxxxxxxxx" value={form.phone}
                  onChange={set("phone")} error={errors.phone} />
              )}
              <PasswordInput id="auth-password" label={t("auth.password")} required
                autoComplete={isRegister ? "new-password" : "current-password"}
                value={form.password} onChange={set("password")}
                error={errors.password} />
              {isRegister && (
                <PasswordChecklist password={form.password}
                  email={form.email} name={form.name} />
              )}
              {emailTaken && (
                <p className="auth-email-taken">
                  <Link to={`/login${nextQuery}`} className="btn btn-secondary btn-lg">
                    {t("auth.loginInstead")}
                  </Link>
                </p>
              )}
              {formError && <p role="alert" aria-live="assertive" className="auth-error">{formError}</p>}
              <Button type="submit" size="lg" loading={busy} disabled={waitSeconds > 0}>
                {isRegister ? <UserPlus size={16} aria-hidden="true" /> : <LogIn size={16} aria-hidden="true" />}
                {waitSeconds > 0
                  ? t("auth.tryAgainIn").replace("{n}", String(waitSeconds))
                  : (isRegister ? t("auth.register") : t("auth.login"))}
              </Button>
              {isRegister && (
                <p className="text-muted auth-terms">
                  {t("auth.termsNote")}{" "}
                  <Link to="/terms">{t("auth.termsLink")}</Link>
                  {" · "}
                  <Link to="/privacy">{t("auth.privacyLink")}</Link>
                </p>
              )}
            </form>
            {!isRegister && (
              <AuthHelp registerTo={`/register${nextQuery}`}
                registerLabel={t("auth.registerShort")} email={form.email} />
            )}
          </>
        )}
        {isRegister && !verify && (
          <p className="text-muted auth-switch">
            {t("auth.haveAccount")}{" "}
            <Link to={`/login${nextQuery}`}>{t("auth.loginTitle")}</Link>
          </p>
        )}
        <p className="auth-wholesale">
          <Link to={isRegister ? "/wholesale/register" : "/wholesale/login"}>
            {isRegister ? t("auth.wholesaleRegister") : t("auth.wholesaleLogin")}
          </Link>
        </p>
      </div>
    </section>
  );
}

export function CustomerLoginPage() {
  return <CustomerAuthForm mode="login" />;
}

export function CustomerRegisterPage() {
  return <CustomerAuthForm mode="register" />;
}
