import { useEffect, useState } from "react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { EmptyState } from "../../components/ui/States.tsx";
import { apiEnabled, fetchAllPages } from "../../services/api/client.ts";
import type { ApiOrder } from "../../services/api/ordersApi.ts";

// Notification centre (Phase 1f). There is NO notification provider
// connected (no email/SMS service, no backend notification outbox), so
// nothing is ever claimed as "sent". What this page honestly does:
// in API mode it derives in-account notices from the signed-in
// customer's OWN orders — order placed, current order status, and
// deposit-verification status — read live from the store system.
// Deriving from orders is inherently idempotent: the same order state
// can never produce a duplicate notice. In demo mode (or signed out)
// it keeps the honest empty state.
interface Notice { key: string; text: string; at: string }

function noticesFromOrders(orders: ApiOrder[], t: (k: string) => string): Notice[] {
  const out: Notice[] = [];
  for (const o of orders) {
    out.push({ key: `placed-${o.id}`, at: o.created_at, text: t("admin.notifOrderPlaced").replace("{ref}", o.number) });
    if (o.deposit_status && o.deposit_status !== "PENDING") {
      out.push({ key: `dep-${o.id}-${o.deposit_status}`, at: o.created_at, text: t("admin.notifDeposit").replace("{ref}", o.number).replace("{status}", o.deposit_status) });
    }
    if (o.status && o.status !== "PLACED") {
      out.push({ key: `st-${o.id}-${o.status}`, at: o.created_at, text: t("admin.notifStatus").replace("{ref}", o.number).replace("{status}", o.status) });
    }
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : -1));
}

export function NotificationsPage() {
  const { t } = useLocale();
  const [notices, setNotices] = useState<Notice[] | null>(null);
  const [signedOut, setSignedOut] = useState(false);

  useEffect(() => {
    if (!apiEnabled) { setNotices([]); return; }
    fetchAllPages<ApiOrder>("/orders/")
      .then((orders) => setNotices(noticesFromOrders(orders, t)))
      .catch(() => { setSignedOut(true); setNotices([]); });
  }, []); // eslint-disable-line

  return (
    <section className="container page-shell">
      <h1>{t("pages.notifications")}</h1>
      {apiEnabled && <p className="text-muted">{t("admin.notifDerived")}</p>}
      {signedOut && <p>{t("admin.signInForNotifications")}</p>}
      {notices === null && <p role="status">…</p>}
      {notices !== null && notices.length === 0 && !signedOut && (
        <EmptyState title={t("shop.notificationsEmpty")} body={t("shop.notificationsBody")} />
      )}
      {notices !== null && notices.length > 0 && (
        <ul>
          {notices.map((n) => (
            <li key={n.key}><time dateTime={n.at}>{new Date(n.at).toLocaleString()}</time> — {n.text}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
