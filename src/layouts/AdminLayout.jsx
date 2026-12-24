import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { LanguageToggle } from "../components/layout/LanguageToggle.jsx";
import { useAuth } from "../context/AuthContext.tsx";
import { useLocale } from "../context/LocaleContext.tsx";
import { ADMIN_LOGIN } from "../routes/authRedirect.ts";
import "./AdminLayout.css";
import "./Admin.css";
// Operations console shell (Phase 6B) — PURE layout: sidebar, navigation,
// signed-in identity, logout. It contains no login form and no gate
// logic: ProtectedRoute (src/routes/ProtectedRoute.jsx) decides who may
// render this tree at all, AuthContext owns the session state, and the
// backend enforces staff roles on every admin API server-side. The
// console lives on its OWN route tree (/store-ops) and is not linked
// from anywhere in the storefront.
export function AdminLayout() {
  const { t } = useLocale();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const doLogout = async () => {
    await logout();
    navigate(ADMIN_LOGIN, { replace: true });
  };
  // Organized console sections (2026-12-12): dashboard, products,
  // orders, customers, wholesale requests, catalog meta, shipping,
  // customer insights, activity log, Excel centre, inventory.
  const links = [
    { to: "/store-ops", key: "admin.dashboard", end: true },
    { to: "/store-ops/order-completion", key: "pages.adminOrderCompletion" },
    { to: "/store-ops/products", key: "pages.adminProducts" },
    { to: "/store-ops/price-ranges", key: "pages.adminPriceRanges" },
    { to: "/store-ops/orders", key: "pages.adminOrders" },
    { to: "/store-ops/customers", key: "admin.customers" },
    { to: "/store-ops/requests", key: "pages.adminRequests" },
    { to: "/store-ops/catalog-meta", key: "admin.catalogMeta" },
    { to: "/store-ops/shipping", key: "admin.shipping" },
    { to: "/store-ops/feedback", key: "pages.adminFeedback" },
    { to: "/store-ops/insights", key: "admin.insights" },
    { to: "/store-ops/audit-log", key: "admin.auditLog" },
    { to: "/store-ops/excel", key: "pages.adminExcel" },
    { to: "/store-ops/inventory", key: "pages.adminInventory" },
  ];
  return (
    <div className="admin-layout">
      <aside className="admin-sidebar">
        <Link to="/" className="logo">HARRAZ <span>STORE</span></Link>
        <p className="admin-session" role="note">{t("admin.sessionAs")}: {user?.email} ({user?.role})</p>
        <nav aria-label={t("a11y.mainNav")}>
          {links.map((l) => (<NavLink key={l.to} to={l.to} end={l.end}>{t(l.key)}</NavLink>))}
        </nav>
        <button type="button" className="btn btn-secondary btn-md" onClick={() => void doLogout()}>{t("shop.logout")}</button>
        <LanguageToggle />
      </aside>
      <main className="admin-main"><Outlet /></main>
    </div>
  );
}
