import { useRef, useState } from "react";
import type * as React from "react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { apiEnabled, ApiError, errorMessageKey } from "../../services/api/client.ts";
import { trackOrder } from "../../services/api/ordersApi.ts";
import type { TrackedOrder } from "../../services/api/ordersApi.ts";
import { normalizeEgyptianPhone } from "../../utils/phone.ts";
import { orderStatusLabelKey, depositStatusLabelKey } from "../../domain/orders/statusLabels.ts";
import { Input } from "../../components/ui/Input.tsx";
import { Button } from "../../components/ui/Button.jsx";
import { formatEGP } from "../../i18n/formatters.js";
import { whatsappLink } from "../../utils/whatsappLink.js";

// Guest order tracking via POST /orders/track/ {order_number, phone}.
// Graceful when the endpoint is unavailable (404/501/network): honest
// message + WhatsApp help link, never a fabricated status.
export function TrackOrderPage() {
  const { t, locale } = useLocale();
  const [form, setForm] = useState({ orderNumber: "", phone: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<TrackedOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const guard = useRef(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (guard.current) return;
    const phone = normalizeEgyptianPhone(form.phone);
    const errs: Record<string, string> = {};
    if (!form.orderNumber.trim()) errs.orderNumber = t("shop.required");
    if (!phone) errs.phone = t("shop.phoneError");
    setErrors(errs);
    if (Object.keys(errs).length || !phone) return;
    if (!apiEnabled) { setError(t("shop.trackUnavailable")); return; }
    guard.current = true; setBusy(true); setError(null); setResult(null);
    try {
      setResult(await trackOrder(form.orderNumber, phone));
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 400)) setError(t("shop.trackNotFound"));
      else if (err instanceof ApiError && err.status === 501) setError(t("shop.trackUnavailable"));
      else setError(t(errorMessageKey(err)));
    } finally { guard.current = false; setBusy(false); }
  };
  return (
    <section className="container page-shell">
      <h1>{t("pages.trackOrder")}</h1>
      <p className="text-muted">{t("shop.trackBody")}</p>
      <form onSubmit={submit} noValidate style={{ maxWidth: 480, marginInline: "auto" }}>
        <Input id="track-number" label={t("shop.trackOrderNumber")} required dir="ltr" autoComplete="off"
          value={form.orderNumber} onChange={(e: { target: { value: string } }) => setForm((f) => ({ ...f, orderNumber: e.target.value }))} error={errors.orderNumber} />
        <Input id="track-phone" label={t("shop.phone")} required inputMode="tel" autoComplete="tel" dir="ltr" placeholder="01xxxxxxxxx"
          value={form.phone} onChange={(e: { target: { value: string } }) => setForm((f) => ({ ...f, phone: e.target.value }))} error={errors.phone} />
        <Button type="submit" size="lg" loading={busy}>{t("shop.trackSubmit")}</Button>
      </form>
      {error && <p className="moq-note" role="alert">! {error}</p>}
      {result && (
        <div role="status" style={{ marginTop: 16 }}>
          <p>{t("shop.trackOrderNumber")}: <strong className="ltr-isolate">{result.number}</strong></p>
          <p>{t("shop.orderStatus")}: <strong>{t(orderStatusLabelKey(result.status))}</strong></p>
          {result.depositStatus && <p>{t("shop.awaitingDeposit")}: <strong>{t(depositStatusLabelKey(result.depositStatus))}</strong></p>}
          {result.totalMinor != null && <p>{t("shop.total")}: <strong className="ltr-isolate">{formatEGP(result.totalMinor, locale)}</strong></p>}
        </div>
      )}
      <p style={{ marginTop: 16 }}>
        <a className="btn btn-secondary btn-md" href={whatsappLink("HARRAZ STORE support")} target="_blank" rel="noreferrer">{t("footer.whatsappSupport")}</a>
      </p>
    </section>
  );
}
