import { useRef, useState } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { LanguageToggle } from "../../components/layout/LanguageToggle.jsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { useLocale } from "../../context/LocaleContext.tsx";
import { errorMessageKey } from "../../services/api/client.ts";
import { isStaffRole } from "../../services/api/authApi.ts";
import { nextPathFromState, validateNextPath } from "../../routes/authRedirect.ts";
import "../../layouts/AdminLayout.css";

// Operations-console sign-in (Phase 6B) — /store-ops/login, OUTSIDE the
// ProtectedRoute guard. Session-cookie auth via AuthContext; no token is
// stored client-side. Return path: ?next= wins, then location.state.from
// (set by ProtectedRoute); both pass validateNextPath (same-origin
// /store-ops paths only), defaulting to /store-ops.
export function LoginPage() {
  const { t } = useLocale();
  const { status, login, logout, refreshUser } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [creds, setCreds] = useState({ email: "", password: "" });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const submitGuard = useRef(false);

  const next = searchParams.get("next") != null
    ? validateNextPath(searchParams.get("next"))
    : nextPathFromState(location.state);

  if (status === "checking") {
    return <div className="admin-gate"><p role="status">{t("admin.checkingSession")}</p></div>;
  }
  if (status === "unknown") {
    return (
      <div className="admin-gate">
        <p role="alert">{t("shop.authUnknown")}</p>
        <button type="button" className="btn btn-primary btn-md" onClick={() => void refreshUser()}>
          {t("shop.retry")}
        </button>
        <LanguageToggle />
      </div>
    );
  }
  if (status === "offline") {
    return (
      <div className="admin-gate">
        <h1>{t("admin.loginTitle")}</h1>
        <p>{t("admin.notConnected")}</p>
        <LanguageToggle />
      </div>
    );
  }
  if (status === "authenticated") {
    return <Navigate to={next} replace />;
  }
  if (status === "denied") {
    return (
      <div className="admin-gate">
        <h1>{t("admin.deniedTitle")}</h1>
        <p>{t("admin.deniedBody")}</p>
        <button type="button" className="btn btn-secondary btn-md" onClick={() => void logout()}>
          {t("shop.logout")}
        </button>
        <LanguageToggle />
      </div>
    );
  }

  const doLogin = async (e) => {
    e.preventDefault();
    if (submitGuard.current) return;
    submitGuard.current = true;
    setBusy(true);
    setError(null);
    try {
      const user = await login(creds.email, creds.password);
      // Staff → return path. Non-staff → status becomes "denied" and the
      // denied screen above renders (no navigation into the console).
      if (isStaffRole(user.role)) navigate(next, { replace: true });
    } catch (err) {
      setError(t(errorMessageKey(err)));
    } finally {
      submitGuard.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="admin-gate">
      <h1>{t("admin.loginTitle")}</h1>
      <p>{t("admin.loginBody")}</p>
      <form onSubmit={doLogin} className="admin-login-form">
        <label>
          {t("shop.email")}
          <input
            type="email" dir="ltr" required autoComplete="username"
            value={creds.email}
            onChange={(e) => setCreds((c) => ({ ...c, email: e.target.value }))}
          />
        </label>
        <label>
          {t("shop.password")}
          <input
            type="password" dir="ltr" required autoComplete="current-password"
            value={creds.password}
            onChange={(e) => setCreds((c) => ({ ...c, password: e.target.value }))}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="btn btn-primary btn-lg" disabled={busy} aria-busy={busy || undefined}>
          {busy ? t("admin.signingIn") : t("shop.login")}
        </button>
      </form>
      <LanguageToggle />
    </div>
  );
}
