import { Navigate, Outlet, useLocation } from "react-router-dom";
import { LanguageToggle } from "../components/layout/LanguageToggle.jsx";
import { useAuth } from "../context/AuthContext.tsx";
import { useLocale } from "../context/LocaleContext.tsx";
import { ADMIN_LOGIN, protectedRouteDecision } from "./authRedirect.ts";
import "../layouts/AdminLayout.css";

// Route guard for the operations console (Phase 6B). Wraps every
// /store-ops/* child except /store-ops/login itself. Renders NO admin
// page, navigation, or data until AuthContext reports a verified staff
// session; the backend independently enforces roles on every admin API,
// so this guard is presentation/UX, never the security boundary.
export function ProtectedRoute({ children }) {
  const { status, logout } = useAuth();
  const { t } = useLocale();
  const location = useLocation();
  const decision = protectedRouteDecision(status);

  if (decision === "checking") {
    return <div className="admin-gate"><p role="status">{t("admin.checkingSession")}</p></div>;
  }
  if (decision === "offline") {
    return (
      <div className="admin-gate">
        <h1>{t("admin.loginTitle")}</h1>
        <p>{t("admin.notConnected")}</p>
        <LanguageToggle />
      </div>
    );
  }
  if (decision === "login") {
    // Carry the attempted path so LoginPage can return there after
    // sign-in; LoginPage re-validates it (validateNextPath) before use.
    const from = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={ADMIN_LOGIN} replace state={{ from }} />;
  }
  if (decision === "denied") {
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
  return children ?? <Outlet />;
}
