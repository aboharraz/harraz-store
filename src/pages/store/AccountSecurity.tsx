import { useRef, useState } from "react";
import type * as React from "react";
import { KeyRound, LogOut, ShieldCheck } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { PasswordInput } from "../../components/ui/PasswordInput.tsx";
import { Button } from "../../components/ui/Button.jsx";
import { fieldErrorLists, httpStatus } from "../../services/api/client.ts";
import { mapAuthErrors } from "../../utils/authErrors.ts";
import { authFailureMessage, retryAfterSeconds } from "../../utils/authFailure.ts";
import { useCountdown } from "../../hooks/useCountdown.ts";
import { PasswordChecklist } from "./PasswordChecklist.tsx";
import "./AuthSteps.css";

// Account security panel (2026-12-14): email-verification state, change
// password (the API existed but had no screen), and "log out of every
// other device". All three talk to endpoints that already enforce the
// rules server-side; this panel is the missing UI.
export function AccountSecurity() {
  const { t } = useLocale();
  const { user, changePassword, logoutEverywhere } = useAuth();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [waitSeconds, setWait] = useCountdown(0);
  const currentRef = useRef<HTMLInputElement | null>(null);
  const set = (k: string) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy || waitSeconds > 0) return;
    const errs: Record<string, string> = {};
    if (!form.current) errs.current = t("shop.required");
    if (!form.next) errs.next = t("shop.required");
    else if (form.next !== form.confirm) errs.confirm = t("auth.passwordsDiffer");
    setErrors(errs);
    setFormError(null);
    setNotice(null);
    if (Object.keys(errs).length > 0) {
      if (errs.current) currentRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      await changePassword(form.current, form.next);
      setForm({ current: "", next: "", confirm: "" });
      setOpen(false);
      setNotice(t("account.passwordChanged"));
    } catch (err) {
      const status = httpStatus(err);
      const wait = retryAfterSeconds(err);
      if (wait) setWait(wait);
      const { mapped } = mapAuthErrors(fieldErrorLists(err), {
        current_password: "current", new_password: "next", password: "next",
      }, t);
      setErrors(mapped);
      if (status === 429) setFormError(authFailureMessage(err, t));
      else if (Object.keys(mapped).length === 0) setFormError(t("account.passwordChangeFailed"));
    } finally {
      setBusy(false);
    }
  };

  const onLogoutEverywhere = async () => {
    setSigningOut(true);
    setFormError(null);
    setNotice(null);
    try {
      const revoked = await logoutEverywhere();
      setNotice(t("account.logoutEverywhereDone").replace("{n}", String(revoked)));
    } catch (err) {
      setFormError(authFailureMessage(err, t));
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="account-security">
      <h2>{t("account.securityTitle")}</h2>
      {user && !user.email_verified && (
        <p className="account-note" role="status">
          <ShieldCheck size={16} aria-hidden="true" /> {t("account.emailNotVerified")}
        </p>
      )}
      {notice && <p role="status" className="otp-notice">{notice}</p>}
      <p className="account-actions">
        <Button type="button" variant="secondary" size="lg"
          aria-expanded={open}
          onClick={() => { setOpen((v) => !v); setFormError(null); }}>
          <KeyRound size={16} aria-hidden="true" /> {t("account.changePassword")}
        </Button>
        <Button type="button" variant="secondary" size="lg"
          loading={signingOut} onClick={() => void onLogoutEverywhere()}>
          <LogOut size={16} aria-hidden="true" /> {t("account.logoutEverywhere")}
        </Button>
      </p>
      {open && (
        <form onSubmit={submit} noValidate className="auth-form">
          <PasswordInput id="acct-current-password" label={t("account.currentPassword")}
            required ref={currentRef} autoComplete="current-password"
            value={form.current} onChange={set("current")} error={errors.current} />
          <PasswordInput id="acct-new-password" label={t("auth.newPassword")}
            required autoComplete="new-password" value={form.next}
            onChange={set("next")} error={errors.next} />
          <PasswordInput id="acct-confirm-password" label={t("auth.confirmPassword")}
            required autoComplete="new-password" value={form.confirm}
            onChange={set("confirm")} error={errors.confirm} />
          <PasswordChecklist password={form.next} email={user?.email ?? ""}
            name={[user?.first_name, user?.last_name].filter(Boolean).join(" ")} />
          {formError && <p role="alert" aria-live="assertive" className="auth-error">{formError}</p>}
          <Button type="submit" size="lg" loading={busy} disabled={waitSeconds > 0}>
            {waitSeconds > 0
              ? t("auth.tryAgainIn").replace("{n}", String(waitSeconds))
              : t("account.savePassword")}
          </Button>
        </form>
      )}
      <p className="text-muted account-security-hint">{t("account.logoutEverywhereBody")}</p>
    </div>
  );
}
