import { useState } from "react";
import type * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { Store, LogIn, UserPlus, Clock3 } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { Input } from "../../components/ui/Input.tsx";
import { Button } from "../../components/ui/Button.jsx";
import { Breadcrumb } from "../../components/ui/Breadcrumb.jsx";
import { EmailCodeStep } from "./EmailCodeStep.tsx";
import { AuthHelp } from "./AuthHelp.tsx";
import { WholesaleApply } from "./WholesaleApply.tsx";
import {
  errorMessageKey, fieldErrorLists, httpStatus, isEmailNotVerified,
} from "../../services/api/client.ts";
import { mapAuthErrors } from "../../utils/authErrors.ts";
import { PasswordChecklist } from "./PasswordChecklist.tsx";
import { isVerificationRequired } from "../../services/api/authApi.ts";
import { normalizeEgyptianPhone } from "../../utils/phone.ts";
import "./WholesaleAuthPage.css";

// Wholesale register + dedicated wholesale login (Ahmed, 2026-12-12):
// registration requires اسم المتجر (shop name) + owner name/email/
// phone/password and creates a PENDING request — «طلبك هيتراجع
// ويتوافق عليه من الإدارة». Wholesale prices unlock only after the
// administration approves. Email OTP may interpose a code step after
// register, and login of an unverified account (email_not_verified)
// lands on the same step. A signed-in account (incl. the OWNER, whose
// account is not a wholesale account) is guided to apply for wholesale
// on the same account instead of being rejected at wholesale login.
// Session-cookie auth via AuthContext — nothing auth-related is stored
// in localStorage/sessionStorage.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function WholesaleAuthForm({ mode }: { mode: "register" | "login" }) {
  const { t } = useLocale();
  const { loginWholesale, registerWholesale, user, wholesaleStatus } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    business: "", name: "", email: "", phone: "", password: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [emailTaken, setEmailTaken] = useState(false);
  const [busy, setBusy] = useState(false);
  const [verify, setVerify] = useState<{ email: string; cooldown: number } | null>(null);
  const [pendingDone, setPendingDone] = useState(false);
  const set = (k: string) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const isRegister = mode === "register";

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (isRegister && !form.business.trim()) errs.business = t("shop.required");
    if (isRegister && !form.name.trim()) errs.name = t("shop.required");
    if (!form.email.trim()) errs.email = t("shop.required");
    else if (!EMAIL_RE.test(form.email.trim())) errs.email = t("auth.emailInvalid");
    if (isRegister && !normalizeEgyptianPhone(form.phone)) errs.phone = t("shop.phoneError");
    if (!form.password) errs.password = t("shop.required");
    setErrors(errs);
    setFormError(null);
    setEmailTaken(false);
    if (Object.keys(errs).length > 0) return;
    setBusy(true);
    try {
      if (isRegister) {
        const parts = form.name.trim().split(/\s+/);
        const result = await registerWholesale({
          email: form.email.trim(),
          password: form.password,
          first_name: parts[0],
          last_name: parts.slice(1).join(" "),
          phone: normalizeEgyptianPhone(form.phone) ?? form.phone.trim(),
          business_name: form.business.trim(),
        });
        if (isVerificationRequired(result)) {
          setVerify({ email: result.email || form.email.trim(), cooldown: 60 });
          return;
        }
        // OTP off: account created, request pending review — say so
        // clearly instead of pretending prices are already unlocked.
        setPendingDone(true);
      } else {
        await loginWholesale(form.email.trim(), form.password);
        navigate("/wholesale");
      }
    } catch (err) {
      if (!isRegister && isEmailNotVerified(err)) {
        setFormError(t("auth.emailNotVerified"));
        setVerify({ email: form.email.trim(), cooldown: 0 });
        return;
      }
      // Specific localized message per server field error.
      const { mapped, emailTaken: taken } = mapAuthErrors(fieldErrorLists(err), {
        business_name: "business", first_name: "name", last_name: "name",
        email: "email", phone: "phone", password: "password",
      }, t);
      setErrors(mapped);
      setEmailTaken(taken);
      const status = httpStatus(err);
      if (!isRegister && status !== null && status >= 400 && status < 500 && status !== 429) {
        // Generic + guiding: wrong credentials OR not an approved
        // wholesale account (e.g. the OWNER account) — links below
        // cover register/apply either way.
        setFormError(t("shop.wholesaleLoginError"));
      } else if (Object.keys(mapped).length === 0) {
        setFormError(t(errorMessageKey(err)) === t("shop.orderErrorGeneric")
          ? t("shop.wholesaleAuthError") : t(errorMessageKey(err)));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="container page-shell">
      <Breadcrumb ariaLabel={t("uikit.breadcrumb")} items={[
        { label: t("nav.home"), to: "/" },
        { label: t("pages.wholesale"), to: "/wholesale" },
        { label: isRegister ? t("shop.wholesaleRegisterTitle") : t("shop.wholesaleLoginTitle") },
      ]} />
      <div className="wholesale-auth-card">
        <p className="wholesale-auth-icon" aria-hidden="true">
          <Store size={24} />
        </p>
        <h1>{isRegister ? t("shop.wholesaleRegisterTitle") : t("shop.wholesaleLoginTitle")}</h1>
        <p className="text-muted">
          {isRegister ? t("shop.wholesaleRegisterBody") : t("shop.wholesaleLoginBody")}
        </p>

        {pendingDone ? (
          <div className="ws-apply">
            <div className="ws-status" role="status">
              <Clock3 size={22} aria-hidden="true" />
              <strong>{t("shop.wholesalePendingTitle")}</strong>
              <p className="text-muted">{t("shop.wholesalePendingBody")}</p>
            </div>
            <p className="auth-actions">
              <Link to="/account" className="btn btn-primary btn-lg">{t("auth.goAccount")}</Link>
              <Link to="/wholesale" className="btn btn-secondary btn-lg">{t("pages.wholesale")}</Link>
            </p>
          </div>
        ) : verify ? (
          <>
            {formError && <p role="alert" className="wholesale-auth-error">{formError}</p>}
            <EmailCodeStep
              email={verify.email}
              initialCooldown={verify.cooldown}
              onVerified={() => {
                setVerify(null);
                setFormError(null);
                // After verifying a wholesale registration the request
                // is still pending review; after a login-triggered
                // verify, /wholesale shows the account's real status.
                if (isRegister) setPendingDone(true);
                else navigate("/wholesale");
              }}
              onBack={() => { setVerify(null); setFormError(null); }}
            />
          </>
        ) : user ? (
          <>
            {/* Already signed in (customer/staff/OWNER): wholesale login
                would only reject this account — guide to apply/status
                on the SAME account instead. */}
            <p role="status">
              {t("auth.signedInAs")} <span className="ltr-isolate">{user.email}</span>
              {" "}({user.role})
            </p>
            <p className="text-muted">{t("shop.wholesaleLoginHelp")}</p>
            <WholesaleApply idPrefix="ws-auth-apply" />
            {wholesaleStatus === "approved" && (
              <p className="auth-actions">
                <Link to="/wholesale" className="btn btn-primary btn-lg">{t("pages.wholesale")}</Link>
              </p>
            )}
          </>
        ) : (
          <>
            <form onSubmit={submit} noValidate className="wholesale-auth-form">
              {isRegister && (
                <>
                  <Input id="ws-business" label={t("shop.shopName")} required
                    autoComplete="organization" value={form.business}
                    onChange={set("business")} error={errors.business} />
                  <Input id="ws-name" label={t("shop.ownerName")} required
                    autoComplete="name" value={form.name}
                    onChange={set("name")} error={errors.name} />
                </>
              )}
              <Input id="ws-email" label={t("shop.email")} required
                type="email" autoComplete="email" dir="ltr"
                value={form.email} onChange={set("email")} error={errors.email} />
              {isRegister && (
                <Input id="ws-phone" label={t("shop.phone")} required
                  inputMode="tel" autoComplete="tel" dir="ltr"
                  placeholder="01xxxxxxxxx" value={form.phone}
                  onChange={set("phone")} error={errors.phone} />
              )}
              <Input id="ws-password" label={t("shop.password")} required
                type="password" dir="ltr"
                autoComplete={isRegister ? "new-password" : "current-password"}
                value={form.password} onChange={set("password")}
                error={errors.password} />
              {isRegister && (
                <PasswordChecklist password={form.password}
                  email={form.email} name={form.name} />
              )}
              {emailTaken && (
                <p className="auth-email-taken">
                  <Link to="/login?next=%2Fwholesale" className="btn btn-secondary btn-lg">
                    {t("auth.loginInstead")}
                  </Link>
                </p>
              )}
              {formError && <p role="alert" className="wholesale-auth-error">{formError}</p>}
              <Button type="submit" size="lg" loading={busy}>
                {isRegister ? <UserPlus size={16} aria-hidden="true" /> : <LogIn size={16} aria-hidden="true" />}
                {isRegister ? t("shop.wholesaleRegisterInvite") : t("shop.wholesaleLoginTitle")}
              </Button>
            </form>
            {!isRegister && (
              <>
                <p className="text-muted wholesale-auth-switch">{t("shop.wholesaleLoginHelp")}</p>
                <AuthHelp registerTo="/wholesale/register"
                  registerLabel={t("shop.wholesaleRegisterInvite")} email={form.email} />
                <p className="auth-wholesale">
                  <Link to="/login?next=%2Fwholesale">{t("shop.wholesaleApplyTitle")}</Link>
                </p>
              </>
            )}
          </>
        )}

        {isRegister && !user && !verify && !pendingDone && (
          <p className="text-muted wholesale-auth-switch">
            {t("shop.wholesaleHaveAccount")}{" "}
            <Link to="/wholesale/login">{t("shop.wholesaleLoginTitle")}</Link>
          </p>
        )}
      </div>
    </section>
  );
}

export function WholesaleRegisterPage() {
  return <WholesaleAuthForm mode="register" />;
}

export function WholesaleLoginPage() {
  return <WholesaleAuthForm mode="login" />;
}
