import { useState } from "react";
import type * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { Store, LogIn, UserPlus } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { Input } from "../../components/ui/Input.tsx";
import { Button } from "../../components/ui/Button.jsx";
import { Breadcrumb } from "../../components/ui/Breadcrumb.jsx";
import { errorMessageKey, fieldErrors } from "../../services/api/client.ts";
import { normalizeEgyptianPhone } from "../../utils/phone.ts";
import "./WholesaleAuthPage.css";

// Wholesale register + dedicated wholesale login (owner rule
// 2026-12-12): wholesale prices are visible only to registered
// wholesale accounts; registration is open (no admin approval).
// Session-cookie auth via AuthContext — nothing auth-related is
// stored in localStorage/sessionStorage.
function WholesaleAuthForm({ mode }: { mode: "register" | "login" }) {
  const { t } = useLocale();
  const { loginWholesale, registerWholesale, isWholesale } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: "", email: "", password: "", phone: "", business: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const isRegister = mode === "register";

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (isRegister && !form.name.trim()) errs.name = t("shop.required");
    if (!form.email.trim()) errs.email = t("shop.required");
    if (!form.password) errs.password = t("shop.required");
    if (isRegister && !normalizeEgyptianPhone(form.phone)) {
      errs.phone = t("shop.phoneError");
    }
    setErrors(errs);
    setFormError(null);
    if (Object.keys(errs).length > 0) return;
    setBusy(true);
    try {
      if (isRegister) {
        const parts = form.name.trim().split(/\s+/);
        await registerWholesale({
          email: form.email.trim(),
          password: form.password,
          first_name: parts[0],
          last_name: parts.slice(1).join(" "),
          phone: normalizeEgyptianPhone(form.phone) ?? form.phone.trim(),
          business_name: form.business.trim(),
        });
      } else {
        await loginWholesale(form.email.trim(), form.password);
      }
      navigate("/wholesale");
    } catch (err) {
      const fields = fieldErrors(err);
      if (Object.keys(fields).length > 0) {
        setErrors({
          name: fields.first_name, email: fields.email,
          password: fields.password, phone: fields.phone,
          business: fields.business_name,
        });
      }
      setFormError(t(errorMessageKey(err)) || t("shop.wholesaleAuthError"));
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
          <Store size={28} />
        </p>
        <h1>{isRegister ? t("shop.wholesaleRegisterTitle") : t("shop.wholesaleLoginTitle")}</h1>
        <p className="text-muted">
          {isRegister ? t("shop.wholesaleRegisterBody") : t("shop.wholesaleLoginBody")}
        </p>
        {isWholesale ? (
          <p role="status">
            <Link to="/wholesale" className="btn btn-primary btn-lg">
              {t("pages.wholesale")}
            </Link>
          </p>
        ) : (
          <form onSubmit={submit} noValidate className="wholesale-auth-form">
            {isRegister && (
              <Input id="ws-name" label={t("shop.name")} required
                autoComplete="name" value={form.name}
                onChange={set("name")} error={errors.name} />
            )}
            <Input id="ws-email" label={t("shop.email")} required
              type="email" autoComplete="email" dir="ltr"
              value={form.email} onChange={set("email")} error={errors.email} />
            <Input id="ws-password" label={t("shop.password")} required
              type="password" dir="ltr"
              autoComplete={isRegister ? "new-password" : "current-password"}
              value={form.password} onChange={set("password")}
              error={errors.password} />
            {isRegister && (
              <>
                <Input id="ws-phone" label={t("shop.phone")} required
                  inputMode="tel" autoComplete="tel" dir="ltr"
                  placeholder="01xxxxxxxxx" value={form.phone}
                  onChange={set("phone")} error={errors.phone} />
                <Input id="ws-business"
                  label={`${t("shop.businessName")} ${t("shop.wholesaleOptional")}`}
                  autoComplete="organization" value={form.business}
                  onChange={set("business")} error={errors.business} />
              </>
            )}
            {formError && <p role="alert" className="wholesale-auth-error">{formError}</p>}
            <Button type="submit" size="lg" loading={busy}>
              {isRegister ? <UserPlus size={18} aria-hidden="true" /> : <LogIn size={18} aria-hidden="true" />}
              {isRegister ? t("shop.wholesaleRegisterInvite") : t("shop.wholesaleLoginTitle")}
            </Button>
          </form>
        )}
        <p className="text-muted wholesale-auth-switch">
          {isRegister ? t("shop.wholesaleHaveAccount") : t("shop.wholesaleNoAccount")}{" "}
          <Link to={isRegister ? "/wholesale/login" : "/wholesale/register"}>
            {isRegister ? t("shop.wholesaleLoginTitle") : t("shop.wholesaleRegisterInvite")}
          </Link>
        </p>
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
