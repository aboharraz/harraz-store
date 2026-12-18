import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { getInvoice, type ApiInvoice } from "../../services/api/ordersApi.ts";
import { formatEGP, formatDate } from "../../i18n/formatters.js";
import { minorFromDecimal } from "../../services/api/catalogApi.ts";
import "./InvoicePage.css";

// Online buyer invoice (Ahmed 2026-12-18): signed link, no login.
// Server snapshot only — items, shipping share, deposit, paid, due.
// Print stylesheet turns it into a clean paper/PDF invoice.
const minor = (v: string | number | undefined) => minorFromDecimal(v ?? "0") ?? 0;

export function InvoicePage() {
  const { orderNumber, token } = useParams();
  const { t, locale } = useLocale();
  const [invoice, setInvoice] = useState<ApiInvoice | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!orderNumber || !token) { setFailed(true); return; }
    getInvoice(orderNumber, token)
      .then((data) => { if (alive) setInvoice(data); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [orderNumber, token]);

  if (failed) {
    return (
      <section className="container page-shell invoice-page">
        <h1>{t("invoice.notFound")}</h1>
        <p className="text-muted">{t("invoice.notFoundBody")}</p>
      </section>
    );
  }
  if (!invoice) {
    return (
      <section className="container page-shell invoice-page">
        <p role="status">{t("invoice.loading")}</p>
      </section>
    );
  }

  const money = (v: string | number | undefined) => formatEGP(minor(v), locale);
  const address = [
    invoice.governorate_name, invoice.delivery_area_name, invoice.city_name,
    invoice.street, invoice.building, invoice.apartment, invoice.landmark,
  ].filter(Boolean).join(" — ");

  return (
    <section className="container page-shell invoice-page">
      <div className="invoice-card">
        <header className="invoice-head">
          <div className="invoice-brand-block">
            <svg className="invoice-logo" viewBox="0 0 64 64" role="img" aria-label="HARRAZ STORE">
              <rect x="2" y="2" width="60" height="60" rx="14" fill="#4A2C1A" stroke="#A97A56" strokeWidth="1.5" />
              <rect x="17" y="15" width="9" height="34" rx="4.5" fill="#C7CDD6" />
              <rect x="38" y="15" width="9" height="34" rx="4.5" fill="#C7CDD6" />
              <polygon points="17,41 47,27 47,39 17,53" fill="#A97A56" />
            </svg>
            <div>
              <p className="invoice-brand">HARRAZ STORE</p>
              <p className="invoice-brand-sub">MOBILE ACCESSORIES</p>
              <h1>{t("invoice.title")}</h1>
            </div>
          </div>
          <button type="button" className="btn btn-primary btn-md invoice-print-btn"
            onClick={() => window.print()}>
            {t("invoice.print")}
          </button>
        </header>

        <table className="invoice-meta">
          <tbody>
            <tr><th>{t("invoice.invoiceNumber")}</th><td className="ltr-isolate">{invoice.invoice_number}</td></tr>
            <tr><th>{t("invoice.orderNumber")}</th><td className="ltr-isolate">{invoice.number}</td></tr>
            <tr><th>{t("invoice.date")}</th><td>{formatDate(invoice.created_at, locale)}</td></tr>
            <tr><th>{t("invoice.status")}</th><td>{invoice.status}</td></tr>
            <tr><th>{t("invoice.buyer")}</th><td>{invoice.recipient_name || "—"}</td></tr>
            <tr><th>{t("invoice.phone")}</th><td className="ltr-isolate">{invoice.phone || "—"}</td></tr>
            {address && <tr><th>{t("invoice.address")}</th><td>{address}</td></tr>}
            <tr><th>{t("invoice.retail")}/{t("invoice.wholesale")}</th>
              <td>{invoice.is_wholesale ? t("invoice.wholesale") : t("invoice.retail")}</td></tr>
          </tbody>
        </table>

        <table className="invoice-items">
          <thead>
            <tr>
              <th>{t("invoice.item")}</th><th>{t("invoice.sku")}</th>
              <th>{t("invoice.qty")}</th><th>{t("invoice.unitPrice")}</th>
              <th>{t("invoice.lineTotal")}</th>
            </tr>
          </thead>
          <tbody>
            {invoice.items.map((item) => (
              <tr key={item.id}>
                <td>{item.name_snapshot}</td>
                <td className="ltr-isolate">{item.sku_snapshot}</td>
                <td>{item.quantity}</td>
                <td>{money(item.unit_price)}</td>
                <td>{money(item.line_total)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <table className="invoice-totals">
          <tbody>
            <tr><th>{t("invoice.subtotal")}</th><td>{money(invoice.subtotal)}</td></tr>
            <tr><th>{t("invoice.shipping")}</th>
              <td>{invoice.shipping_fee_known === false
                ? t("invoice.shippingTbd") : money(invoice.shipping_fee)}</td></tr>
            <tr className="invoice-grand"><th>{t("invoice.total")}</th><td>{money(invoice.total)}</td></tr>
            <tr><th>{t("invoice.deposit")}</th><td>{money(invoice.deposit_amount)}</td></tr>
            <tr><th>{t("invoice.depositStatus")}</th><td>{invoice.deposit_status}</td></tr>
            <tr><th>{t("invoice.paid")}</th><td>{money(invoice.amount_paid)}</td></tr>
            <tr className="invoice-due"><th>{t("invoice.due")}</th><td>{money(invoice.amount_due)}</td></tr>
          </tbody>
        </table>

        <p className="text-muted invoice-note">{t("invoice.note")}</p>
      </div>
    </section>
  );
}
