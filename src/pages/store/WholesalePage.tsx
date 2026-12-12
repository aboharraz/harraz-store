import { useState } from "react";
import type * as React from "react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { Link } from "react-router-dom";
import { Input } from "../../components/ui/Input.tsx";
import { Textarea } from "../../components/ui/Textarea.tsx";
import { Button } from "../../components/ui/Button.jsx";
import { whatsappLink } from "../../utils/whatsappLink.js";
import { normalizeEgyptianPhone } from "../../utils/phone.ts";
import { PRODUCTS, loc } from "../../data/catalog.ts";
import { formatEGP } from "../../i18n/formatters.js";
import { Breadcrumb } from "../../components/ui/Breadcrumb.jsx";
import "./ProductDetailsPage.css";
// Wholesale experience: explains the REAL implemented mechanism (automatic
// wholesale unit price in the cart once a product's aggregated quantity reaches
// its MOQ) and an inquiry form that is honest about having no backend: it does
// NOT pretend to submit — it hands the inquiry to WhatsApp (link-based, the only
// configured channel) with the message prefilled.
export function WholesalePage() {
  const { t, locale } = useLocale();
  useCatalogState(); // re-render when the async catalog (API/demo fixture) arrives
  const { isWholesale } = useAuth();
  const [form, setForm] = useState({ business: "", name: "", phone: "", notes: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [prepared, setPrepared] = useState(false);
  const set = (k: string) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!form.business.trim()) errs.business = t("shop.required");
    if (!form.name.trim()) errs.name = t("shop.required");
    if (!normalizeEgyptianPhone(form.phone)) errs.phone = t("shop.phoneError");
    setErrors(errs); setPrepared(Object.keys(errs).length === 0);
  };
  const message = `Wholesale inquiry — ${form.business} / ${form.name} / ${normalizeEgyptianPhone(form.phone) ?? form.phone}${form.notes ? ` — ${form.notes}` : ""}`;
  return (
    <section className="container page-shell">
      <Breadcrumb ariaLabel={t("uikit.breadcrumb")} items={[{ label: t("nav.home"), to: "/" }, { label: t("pages.wholesale") }]} />
      <h1>{t("pages.wholesale")}</h1>
      <h2>{t("shop.wholesaleHow")}</h2>
      <p className="text-muted">{t("shop.wholesaleHowBody")}</p>
      {!isWholesale && (
        <p style={{ display: "flex", gap: "12px", flexWrap: "wrap", marginBlock: "16px" }}>
          <Link to="/wholesale/register" className="btn btn-primary btn-lg">{t("shop.wholesaleRegisterInvite")}</Link>
          <Link to="/wholesale/login" className="btn btn-secondary btn-lg">{t("shop.wholesaleLoginTitle")}</Link>
        </p>
      )}
      <div style={{ overflowX: "auto", marginBlock: "16px" }}>
        <table className="spec-table">
          <thead><tr><th scope="col">{t("pages.product")}</th><th scope="col">{t("shop.retail")}</th>{isWholesale && <th scope="col">{t("shop.wholesaleMode")}</th>}<th scope="col">{t("shop.moq").replace("{n}", "")}</th></tr></thead>
          <tbody>{PRODUCTS.map((p) => <tr key={p.slug}><th scope="row">{p.name[loc(locale)]}</th><td className="ltr-isolate">{formatEGP(p.priceMinor, locale)}</td>{isWholesale && <td className="ltr-isolate">{p.wholesalePriceMinor != null ? formatEGP(p.wholesalePriceMinor, locale) : "—"}</td>}<td>{p.moq}</td></tr>)}</tbody>
        </table>
      </div>
      <h2>{t("shop.wholesaleInquiry")}</h2>
      <form onSubmit={submit} noValidate style={{ display: "flex", flexDirection: "column", gap: "12px", maxWidth: 560 }}>
        <Input id="ws-business" label={t("shop.businessName")} required value={form.business} onChange={set("business")} error={errors.business} />
        <Input id="ws-name" label={t("shop.name")} required value={form.name} onChange={set("name")} error={errors.name} />
        <Input id="ws-phone" label={t("shop.phone")} required inputMode="tel" dir="ltr" value={form.phone} onChange={set("phone")} error={errors.phone} placeholder="01xxxxxxxxx" />
        <Textarea id="ws-notes" label={t("shop.notes")} value={form.notes} onChange={set("notes")} />
        <Button type="submit" size="lg">{t("shop.wholesaleInquiry")}</Button>
      </form>
      {prepared && (
        <div role="status" style={{ marginTop: 16 }}>
          <p><strong>{t("shop.inquirySent")}</strong> — {t("shop.inquiryBody")}</p>
          <a className="btn btn-primary btn-md" href={whatsappLink(message)} target="_blank" rel="noreferrer">{t("shop.sendWhatsapp")}</a>
        </div>
      )}
    </section>
  );
}
