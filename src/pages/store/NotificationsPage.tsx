import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LogIn, UserPlus } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { EmptyState } from "../../components/ui/States.tsx";
import { apiEnabled } from "../../services/api/client.ts";
import { getMyOrders } from "../../services/api/ordersApi.ts";
import type { ApiOrder } from "../../services/api/ordersApi.ts";
import { orderStatusLabelKey, depositStatusLabelKey } from "../../domain/orders/statusLabels.ts";
import "./AccountPage.css";

// Notification centre. There is NO notification provider connected
// (no email/SMS service, no backend notification outbox), so nothing
// is ever claimed as "sent". Signed in, it derives in-account notices
// from the customer's OWN orders (GET /orders/) — order placed,
// current status, deposit-verification status. Deriving from orders
// is inherently idempotent. Signed out, it shows real login/register
// BUTTONS (not just text); signed in with no orders, an honest empty
// state. Session state comes from useAuth (cookie + /auth/me/).
interface Notice { key: string; text: string; at: string }

function noticesFromOrders(orders: ApiOrder[], t: (k: string) => string): Notice[] {
  const out: Notice[] = [];
  for (const o of orders) {
    out.push({ key: `placed-${o.id}`, at: o.created_at, text: t("admin.notifOrderPlaced").replace("{ref}", o.number) });
    if (o.deposit_status && o.deposit_status !== "PENDING") {
      out.push({ key: `dep-${o.id}-${o.deposit_status}`, at: o.created_at, text: t("admin.notifDeposit").replace("{ref}", o.number).replace("{status}", t(depositStatusLabelKey(o.deposit_status))) });
    }
    if (o.status && o.status !== "PLACED") {
      out.push({ key: `st-${o.id}-${o.status}`, at: o.created_at, text: t("admin.notifStatus").replace("{ref}", o.number).replace("{status}", t(orderStatusLabelKey(o.status))) });
    }
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : -1));
}

export function NotificationsPage() {
  const { t, locale } = useLocale();
  const { user, status, refreshUser } = useAuth();
  const [notices, setNotices] = useState<Notice[] | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    if (!user) { setNotices(null); return; }
    if (!apiEnabled) { setNotices([]); return; }
    let cancelled = false;
    setNotices(null);
    setLoadError(false);
    getMyOrders()
      .then((orders) => { if (!cancelled) setNotices(noticesFromOrders(orders, t)); })
      .catch(() => { if (!cancelled) { setNotices([]); setLoadError(true); } });
    return () => { cancelled = true; };
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  // Unknown (network failure) is NOT signed out (FE-11).
  const signedOut = !user && (status === "anonymous" || status === "offline");

  return (
    <section className="container page-shell">
      <h1>{t("pages.notifications")}</h1>
      {apiEnabled && user && <p className="text-muted">{t("admin.notifDerived")}</p>}

      {status === "checking" && !user && <p role="status">{t("account.checking")}</p>}
      {status === "unknown" && !user && (
        <p role="alert">{t("shop.authUnknown")}{" "}
          <button type="button" className="btn btn-secondary btn-md" onClick={() => void refreshUser()}>{t("shop.retry")}</button>
        </p>
      )}

      {signedOut && (
        <div className="account-card">
          <h2>{t("admin.signInForNotifications")}</h2>
          <p className="text-muted">{t("account.guestBody")}</p>
          <p className="account-actions">
            <Link to="/login?next=%2Fnotifications" className="btn btn-primary btn-lg">
              <LogIn size={16} aria-hidden="true" /> {t("auth.login")}
            </Link>
            <Link to="/register?next=%2Fnotifications" className="btn btn-secondary btn-lg">
              <UserPlus size={16} aria-hidden="true" /> {t("auth.register")}
            </Link>
          </p>
        </div>
      )}

      {user && notices === null && <p role="status">{t("account.ordersLoading")}</p>}
      {user && loadError && (
        <EmptyState title={t("account.ordersError")} body="" />
      )}
      {user && notices !== null && !loadError && notices.length === 0 && (
        <EmptyState title={t("shop.notificationsEmpty")} body={t("shop.notificationsBody")} />
      )}
      {user && notices !== null && notices.length > 0 && (
        <ul className="notice-list">
          {notices.map((n) => (
            <li key={n.key} className="notice-item">
              <span>{n.text}</span>
              <time dateTime={n.at} className="text-muted">
                {new Date(n.at).toLocaleString(locale === "ar" ? "ar-EG" : "en-EG")}
              </time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
