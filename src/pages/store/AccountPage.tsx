import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, Heart, MessageSquarePlus, LogIn, LogOut, PackageSearch, ShieldCheck, Store, User, UserPlus } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { Breadcrumb } from "../../components/ui/Breadcrumb.jsx";
import { Button } from "../../components/ui/Button.jsx";
import { EmptyState } from "../../components/ui/States.tsx";
import { apiEnabled } from "../../services/api/client.ts";
import { getMyOrders } from "../../services/api/ordersApi.ts";
import type { ApiOrder } from "../../services/api/ordersApi.ts";
import { minorFromDecimal } from "../../services/api/catalogApi.ts";
import { formatDate, formatEGP } from "../../i18n/formatters.js";
import { orderStatusLabelKey } from "../../domain/orders/statusLabels.ts";
import { WholesaleApply } from "./WholesaleApply.tsx";
import { AccountSecurity } from "./AccountSecurity.tsx";
import "./AccountPage.css";

// My Account (حسابي, 2026-12-12): profile from the verified session
// (AuthContext / GET /auth/me/), the customer's REAL orders from
// GET /orders/, and links to notifications / wishlist / tracking.
// Logged out (or offline demo): honest entry points to login/register
// — ordering without an account on WhatsApp stays available.
export function AccountPage() {
  const { t, locale } = useLocale();
  const { user, status, isStaff, isWholesale, wholesaleStatus, logout, refreshUser } = useAuth();
  const [orders, setOrders] = useState<ApiOrder[] | null>(null);
  const [ordersError, setOrdersError] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const loadOrders = useCallback(() => {
    if (!apiEnabled) { setOrders([]); return; }
    setOrders(null);
    setOrdersError(false);
    getMyOrders()
      .then((list) => setOrders([...list].sort((a, b) => (a.created_at < b.created_at ? 1 : -1))))
      .catch(() => { setOrders([]); setOrdersError(true); });
  }, []);

  useEffect(() => { if (user) loadOrders(); }, [user, loadOrders]);

  const onLogout = async () => {
    setLoggingOut(true);
    try { await logout(); } finally { setLoggingOut(false); }
  };

  const displayName = user
    ? [user.first_name, user.last_name].filter(Boolean).join(" ").trim() || user.email
    : "";
  // Role is shown exactly as the backend reports it (OWNER included);
  // wholesale approval is a separate status line below.
  const roleLabel = user ? t({
    OWNER: "account.roleOwner",
    ADMINISTRATOR: "account.roleAdministrator",
    STAFF: "account.roleStaffMember",
    WHOLESALE_CUSTOMER: "account.roleWholesaleCustomer",
    CUSTOMER: "account.roleCustomerCode",
  }[user.role] ?? "account.roleCustomerCode") : "";
  const wholesaleStatusLabel = t({
    none: "account.wholesaleStatusNone",
    pending: "account.wholesaleStatusPending",
    approved: "account.wholesaleStatusApproved",
    rejected: "account.wholesaleStatusRejected",
  }[wholesaleStatus]);

  return (
    <section className="container page-shell">
      <Breadcrumb ariaLabel={t("uikit.breadcrumb")} items={[
        { label: t("nav.home"), to: "/" },
        { label: t("nav.account") },
      ]} />
      <div className="account-card">
        <p className="account-icon" aria-hidden="true"><User size={24} /></p>
        <h1>{t("account.title")}</h1>

        {status === "checking" && !user && <p role="status">{t("account.checking")}</p>}

        {status === "unknown" && !user && (
          <p role="alert">{t("shop.authUnknown")}{" "}
            <button type="button" className="btn btn-secondary btn-md" onClick={() => void refreshUser()}>{t("shop.retry")}</button>
          </p>
        )}

        {!user && status !== "checking" && status !== "unknown" && (
          <>
            <h2>{t("account.guestTitle")}</h2>
            <p className="text-muted">{status === "offline" ? t("account.offline") : t("account.guestBody")}</p>
            <p className="account-actions">
              <Link to="/login" className="btn btn-primary btn-lg">
                <LogIn size={16} aria-hidden="true" /> {t("auth.login")}
              </Link>
              <Link to="/register" className="btn btn-secondary btn-lg">
                <UserPlus size={16} aria-hidden="true" /> {t("auth.register")}
              </Link>
            </p>
            <p className="auth-wholesale">
              <Link to="/wholesale/login">{t("auth.wholesaleLogin")}</Link>
              {" · "}
              <Link to="/wholesale/register">{t("auth.wholesaleRegister")}</Link>
            </p>
          </>
        )}

        {user && (
          <>
            <p>{t("account.welcome").replace("{name}", displayName)}</p>
            {isWholesale && <p><span className="account-badge">{t("account.wholesaleBadge")}</span></p>}
            <table className="account-profile-table">
              <tbody>
                <tr><th scope="row">{t("account.email")}</th><td className="ltr-isolate">{user.email}</td></tr>
                {user.phone && <tr><th scope="row">{t("account.phone")}</th><td className="ltr-isolate">{user.phone}</td></tr>}
                {user.business_name && <tr><th scope="row">{t("account.wholesaleBadge")}</th><td>{user.business_name}</td></tr>}
                <tr><th scope="row">{t("account.role")}</th><td>{roleLabel}</td></tr>
                <tr><th scope="row">{t("account.wholesaleStatus")}</th><td>{wholesaleStatusLabel}</td></tr>
              </tbody>
            </table>
            <WholesaleApply idPrefix="ws-account-apply" />
            <AccountSecurity />
            <ul className="account-links">
              {isStaff && (
                <li><Link to="/store-ops"><ShieldCheck size={20} aria-hidden="true" />{t("account.admin")}</Link></li>
              )}
              <li><Link to="/notifications"><Bell size={20} aria-hidden="true" />{t("account.notifications")}</Link></li>
              <li><Link to="/feedback"><MessageSquarePlus size={20} aria-hidden="true" />{t("feedback.title")}</Link></li>
              <li><Link to="/wishlist"><Heart size={20} aria-hidden="true" />{t("account.wishlist")}</Link></li>
              <li><Link to="/track-order"><PackageSearch size={20} aria-hidden="true" />{t("account.trackOrder")}</Link></li>
              <li><Link to={isWholesale ? "/wholesale" : "/shop"}><Store size={20} aria-hidden="true" />{isWholesale ? t("pages.wholesale") : t("account.shop")}</Link></li>
            </ul>
            <p className="account-logout">
              <Button type="button" variant="secondary" size="lg" loading={loggingOut} onClick={onLogout}>
                <LogOut size={16} aria-hidden="true" /> {t("account.logout")}
              </Button>
            </p>
          </>
        )}
      </div>

      {user && (
        <div className="account-orders">
          <h2>{t("account.myOrders")}</h2>
          {orders === null && <p role="status">{t("account.ordersLoading")}</p>}
          {orders !== null && ordersError && (
            <EmptyState title={t("account.ordersError")} body=""
              actionLabel={t("shop.retry")} onAction={loadOrders} />
          )}
          {orders !== null && !ordersError && orders.length === 0 && (
            <EmptyState title={t("account.ordersEmpty")} body={t("account.ordersEmptyBody")} />
          )}
          {orders !== null && orders.length > 0 && (
            <ul className="account-order-list">
              {orders.map((o) => (
                <li key={o.id} className="account-order">
                  <div className="account-order-head">
                    <span className="account-order-ref ltr-isolate">{o.number}</span>
                    <span className="account-order-status">{t(orderStatusLabelKey(o.status))}</span>
                    {o.is_wholesale && <span className="account-badge">{t("account.wholesaleBadge")}</span>}
                  </div>
                  <div className="account-order-meta">
                    <span>{t("account.orderDate")}: <time dateTime={o.created_at}>{formatDate(o.created_at, locale)}</time></span>
                    <span>{t("account.orderItems").replace("{n}", String(o.items?.length ?? 0))}</span>
                    <span>{t("account.orderTotal")}: <strong className="ltr-isolate">{formatEGP(minorFromDecimal(o.total) ?? 0, locale)}</strong></span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
