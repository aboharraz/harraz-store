import { useRef, useState } from "react";
import type * as React from "react";
import { Link, useSearchParams } from "react-router-dom";
import { KeyRound, MessageCircle } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { PasswordInput } from "../../components/ui/PasswordInput.tsx";
import { Button } from "../../components/ui/Button.jsx";
import { Breadcrumb } from "../../components/ui/Breadcrumb.jsx";
import { fieldErrorLists, httpStatus } from "../../services/api/client.ts";
import { mapAuthErrors } from "../../utils/authErrors.ts";
import { authFailureMessage, retryAfterSeconds } from "../../utils/authFailure.ts";
import { useCountdown } from "../../hooks/useCountdown.ts";
import { PasswordChecklist } from "./PasswordChecklist.tsx";
import { whatsappLink } from "../../utils/whatsappLink.js";
import "./AccountPage.css";

// Password reset landing page (2026-12-14) — the target of the link in
// the reset email (/reset-password?uid=…&token=…). Until this page
// existed the only way to recover an account was WhatsApp; now the
// emailed link finishes the job in two fields, and WhatsApp stays as the
// fallback for a dead or forwarded link.
export function ResetPasswordPage() {
  const { t } = useLocale();
  const { confirmPasswordReset } = useAuth();
  const [params] = useSearchParams();
  const uid = (params.get("uid") ?? "").trim();
  const token = (params.get("token") ?? "").trim();
  const hasLink = Boolean(uid && token);
  const [form, setForm] = useState({ password: "", confirm: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [waitSeconds, setWait] = useCountdown(0);
  const passwordRef = useRef<HTMLInputElement | null>(null);
  const set = (k: string) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy || waitSeconds > 0) return;
    const errs: Record<string, string> = {};
    if (!form.password) errs.password = t("shop.required");
    else if (form.password !== form.confirm) errs.confirm = t("auth.passwordsDiffer");
    setErrors(errs);
    setFormError(null);
    if (Object.keys(errs).length > 0) {
      (errs.password ? passwordRef : null)?.current?.focus();
      return;
    }
    setBusy(true);
    try {
      await confirmPasswordReset(uid, token, form.password);
      setDone(true);
    } catch (err) {
      const status = httpStatus(err);
      const wait = retryAfterSeconds(err);
      if (wait) setWait(wait);
      const { mapped } = mapAuthErrors(fieldErrorLists(err), {
        new_password: "password", password: "password",
      }, t);
      setErrors(mapped);
      if (status === 429) setFormError(authFailureMessage(err, t));
      else if (status === 400 && Object.keys(mapped).length === 0) {
        setFormError(t("auth.resetLinkInvalid"));
      } else if (Object.keys(mapped).length === 0) {
        setFormError(t("auth.resetFailed"));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="container page-shell">
      <Breadcrumb ariaLabel={t("uikit.breadcrumb")} items={[
        { label: t("nav.home"), to: "/" },
        { label: t("auth.resetPageTitle") },
      ]} />
      <div className="auth-card">
        <p className="auth-icon" aria-hidden="true"><KeyRound size={24} /></p>
        <h1>{t("auth.resetPageTitle")}</h1>

        {!hasLink ? (
          <>
            <p className="text-muted">{t("auth.resetMissingToken")}</p>
            <p className="auth-actions">
              <Link to="/forgot-password" className="btn btn-primary btn-lg">{t("auth.requestNewLink")}</Link>
            </p>
            <p className="text-muted auth-help-or">{t("auth.resetOr")}</p>
            <a className="btn btn-secondary btn-lg"
              href={whatsappLink(t("auth.resetWhatsappMessage"))}
              target="_blank" rel="noreferrer">
              <MessageCircle size={16} aria-hidden="true" /> {t("auth.resetWhatsapp")}
            </a>
          </>
        ) : done ? (
          <>
            <p role="status">{t("auth.resetDoneTitle")}</p>
            <p className="text-muted">{t("auth.resetDoneBody")}</p>
            <p className="auth-actions">
              <Link to="/login" className="btn btn-primary btn-lg">{t("auth.login")}</Link>
            </p>
          </>
        ) : (
          <>
            <p className="text-muted">{t("auth.resetPageBody")}</p>
            <form onSubmit={submit} noValidate className="auth-form">
              <PasswordInput id="reset-password" label={t("auth.newPassword")} required
                ref={passwordRef} autoComplete="new-password" autoFocus
                value={form.password} onChange={set("password")}
                error={errors.password} />
              <PasswordInput id="reset-confirm" label={t("auth.confirmPassword")} required
                autoComplete="new-password" value={form.confirm}
                onChange={set("confirm")} error={errors.confirm} />
              <PasswordChecklist password={form.password} />
              {formError && <p role="alert" aria-live="assertive" className="auth-error">{formError}</p>}
              <Button type="submit" size="lg" loading={busy} disabled={waitSeconds > 0}>
                {waitSeconds > 0
                  ? t("auth.tryAgainIn").replace("{n}", String(waitSeconds))
                  : t("auth.resetSubmit")}
              </Button>
            </form>
          </>
        )}
      </div>
    </section>
  );
}
