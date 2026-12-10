import { useEffect, useState } from "react";
import { PageShell } from "../../components/ui/PageShell.jsx";
import { apiFetch } from "../../services/api/client.ts";
// Live counts from the store system (staff session; the AdminLayout gate
// has already verified the staff role before this renders).
export function AdminDashboardPage() {
  const [counts, setCounts] = useState(null);
  useEffect(() => {
    Promise.all([apiFetch("/catalog/products/"), apiFetch("/orders/")])
      .then(([products, orders]) => setCounts({ products: products.count ?? products.length ?? 0, orders: orders.count ?? orders.length ?? 0 }))
      .catch(() => setCounts(null));
  }, []);
  return (
    <div>
      <PageShell titleKey="pages.admin" />
      {counts
        ? <p role="status">Products: <strong>{counts.products}</strong> · Orders: <strong>{counts.orders}</strong></p>
        : <p role="status">…</p>}
    </div>
  );
}
