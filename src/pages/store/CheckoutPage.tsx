import { useEffect, useRef, useState } from "react";
import type * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import { useShop } from "../../context/ShopContext.tsx";
import { getProduct, GOVERNORATES, loc } from "../../data/catalog.ts";
import { cartTotals } from "../../domain/pricing/pricing.ts";
import { createOrderIdempotent, buildWhatsAppMessage, buildWhatsAppUrl, saveOrder } from "../../domain/orders/orders.ts";
import type { StoreOrder } from "../../domain/orders/orders.ts";
import { resolveAttempt, parseAttemptRecord } from "../../domain/checkout/attempt.ts";
import { normalizeEgyptianPhone } from "../../utils/phone.ts";
import { WHATSAPP_NUMBER, depositPreview, fawryConfig } from "../../config/checkout.config.ts";
import { apiEnabled, errorMessageKey, fieldErrors, guestLimitMessageKey } from "../../services/api/client.ts";
import { getGovernorates, getShippingRates, getDeliveryAreas, createAddress, syncServerCart, checkoutApi, guestCheckoutApi, storeOrderFromApi } from "../../services/api/ordersApi.ts";
import { filterDeliveryAreas } from "../../domain/shipping/areas.ts";
import type { DeliveryAreaOption } from "../../domain/shipping/areas.ts";
import type { ApiGovernorate, ShippingRate } from "../../services/api/ordersApi.ts";
import { Input } from "../../components/ui/Input.tsx";
import { Select } from "../../components/ui/Select.tsx";
import { Textarea } from "../../components/ui/Textarea.tsx";
import { Button } from "../../components/ui/Button.jsx";
import { EmptyState } from "../../components/ui/States.tsx";
import { formatEGP } from "../../i18n/formatters.js";
import { Steps } from "../../components/ui/Steps.tsx";
import { trackEvent } from "../../services/api/events.ts";
import "./CartPage.css";
import "./CheckoutPage.css";

// Checkout: COD or WhatsApp 50%-deposit (policies in checkout.config.ts).
// The order is persisted FIRST with a per-attempt idempotency UUID
// (FE-18); only then is the WhatsApp hand-off shown, with the order
// number + retry link, so a WhatsApp failure never loses the order.
// Fawry stays unavailable. Deposit preview includes the selected
// governorate's shipping estimate when known and is labelled an
// estimate — the server figure is final, and any difference from the
// preview is shown on the hand-off (price revalidation, FE-08).
//
// API mode (2026-12-12): signed-in customers use address + server
// cart + /checkout/; GUESTS use POST /orders/guest-checkout/ — a real
// persisted server order with server totals in the WhatsApp message.
// There is NO local/demo fallback in API mode: an API failure is an
// honest error with retry (cart + attempt key kept), never a fake
// "saved" order. The local createOrderIdempotent path runs ONLY when
// the API is disabled (labelled demo mode).
type Method = "cod" | "whatsapp";
const ATTEMPT_KEY = "harraz.checkoutAttempt.v1";
function loadAttempt() {
  try { return parseAttemptRecord(window.sessionStorage.getItem(ATTEMPT_KEY)); } catch { return null; }
}
function storeAttempt(record: { key: string; identityHash: string } | null) {
  try {
    if (record) window.sessionStorage.setItem(ATTEMPT_KEY, JSON.stringify(record));
    else window.sessionStorage.removeItem(ATTEMPT_KEY);
  } catch { /* session storage unavailable — attempt lives for this submit */ }
}

export function CheckoutPage() {
  const { isWholesale, user: apiUser, status: authStatus, refreshUser } = useAuth();
  const { t, locale } = useLocale();
  useCatalogState(); // re-render when the async catalog (API/demo fixture) arrives
  const shop = useShop();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", phone: "", gov: "", address: "", notes: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [method] = useState<Method>("whatsapp"); // ALL orders via WhatsApp (Ahmed 2026-12-12), no login required
  const [submitting, setSubmitting] = useState(false);
  const submitGuard = useRef(false); // FE-25: synchronous, not state
  const [orderError, setOrderError] = useState<string | null>(null);
  const [handoff, setHandoff] = useState<{ order: StoreOrder; url: string; message: string; previewTotalMinor: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const [apiGovs, setApiGovs] = useState<ApiGovernorate[] | null>(null);
  const [govError, setGovError] = useState(false);
  const [rates, setRates] = useState<ShippingRate[]>([]);
  // Delivery areas (Al-Dahshan): loaded per governorate; a non-empty
  // list (Dakahlia) makes the searchable area selector required and
  // its fee part of the preview total/deposit before confirming.
  const [areas, setAreas] = useState<DeliveryAreaOption[]>([]);
  const [areasGovId, setAreasGovId] = useState<number | null>(null);
  const [areasLoading, setAreasLoading] = useState(false);
  const [areaError, setAreaError] = useState(false);
  const [areaId, setAreaId] = useState("");
  const [areaQuery, setAreaQuery] = useState("");
  const [loadTick, setLoadTick] = useState(0);
  // Event tracking: checkout_start once, only with items in the cart.
  useEffect(() => { if (shop.cart.length > 0) trackEvent("checkout_start"); }, []); // eslint-disable-line
  useEffect(() => {
    if (!apiEnabled) return;
    let cancelled = false;
    getGovernorates()
      .then((g) => { if (!cancelled) setApiGovs(Array.isArray(g) ? g : []); })
      .catch(() => { if (!cancelled) { setApiGovs([]); setGovError(true); } });
    getShippingRates().then((r) => { if (!cancelled) setRates(r); }).catch(() => { /* estimate unavailable — labelled */ });
    return () => { cancelled = true; };
  }, [loadTick]); // eslint-disable-line
  useEffect(() => {
    if (!apiEnabled || !form.gov) return;
    const govId = Number(form.gov);
    let cancelled = false;
    setAreasLoading(true);
    getDeliveryAreas(govId)
      .then((list) => { if (!cancelled) { setAreas(list); setAreasGovId(govId); } })
      .catch(() => { if (!cancelled) { setAreas([]); setAreasGovId(govId); setAreaError(true); } })
      .finally(() => { if (!cancelled) setAreasLoading(false); });
    return () => { cancelled = true; };
  }, [form.gov, loadTick]);

  if (handoff) {
    const { order, url, message, previewTotalMinor } = handoff;
    const copy = async () => {
      try { await navigator.clipboard.writeText(message); setCopied(true); } catch { setCopied(false); }
    };
    return (
      <section className="container page-shell">
        <h1>{t("shop.whatsappReadyTitle")}</h1>
        {apiEnabled ? (
          <>
            <p role="status">{t("shop.whatsappReadyBody").replace("{ref}", order.ref)}</p>
            <p role="status">{t("shop.orderSavedNote").replace("{ref}", order.ref)}</p>
          </>
        ) : (
          <p role="status">{t("shop.demoOrderNote")}</p>
        )}
        {apiEnabled && order.totalMinor !== previewTotalMinor && (
          <p className="moq-note" role="status">{t("shop.serverTotalDiffers")
            .replace("{server}", formatEGP(order.totalMinor, locale))
            .replace("{preview}", formatEGP(previewTotalMinor, locale))}</p>
        )}
        {order.shippingFeeKnown === false && (
          <p className="moq-note" role="status">{t("shop.shippingUnknownWhatsapp")} — {t("shop.depositKnownTotal")}</p>
        )}
        {order.guestLookupToken && (
          <p>{t("shop.guestLookupToken")}: <strong className="ltr-isolate">{order.guestLookupToken}</strong></p>
        )}
        <p>{t("shop.awaitingDeposit")}: <strong>{order.ref}</strong></p>
        {order.depositMinor != null && order.remainingMinor != null && (
          <p>{t("shop.depositAmount")}: <strong className="ltr-isolate">{formatEGP(order.depositMinor, locale)}</strong>
            {" · "}{t("shop.remainingAmount")}: <strong className="ltr-isolate">{formatEGP(order.remainingMinor, locale)}</strong></p>
        )}
        <p className="text-muted">{t("shop.depositChannelNote")}</p>
        <h2>{t("shop.messagePreview")}</h2>
        <pre className="wa-preview" dir="auto">{message}</pre>
        <p className="wa-actions">
          <a className="btn btn-primary btn-lg" href={url} target="_blank" rel="noreferrer">{t("shop.openWhatsapp")}</a>
          <Button type="button" size="lg" onClick={copy}>{copied ? t("shop.copied") : t("shop.copyMessage")}</Button>
        </p>
        <p className="text-muted">{t("shop.whatsappFallback")} <span className="ltr-isolate">+{WHATSAPP_NUMBER}</span></p>
        <p><Link to={`/checkout/success/${encodeURIComponent(order.ref)}`}>{t("shop.orderPlaced")} — {order.ref}</Link></p>
        <p><Link to="/track-order">{t("pages.trackOrder")}</Link></p>
      </section>
    );
  }

  const lines = shop.cart.map((l) => ({ ...l, product: getProduct(l.slug) })).filter((l): l is typeof l & { product: NonNullable<typeof l.product> } => Boolean(l.product));
  const unavailable = shop.cart.filter((l) => !getProduct(l.slug));
  const totals = cartTotals(lines, isWholesale);
  if (lines.length === 0 && unavailable.length === 0) return (
    <section className="container page-shell"><h1>{t("pages.checkout")}</h1>
      <EmptyState title={t("shop.cartEmpty")} body={t("shop.cartEmptyBody")} actionLabel={t("shop.continueShopping")} onAction={() => navigate("/shop")} /></section>);

  const selectedGov = apiEnabled ? (apiGovs ?? []).find((g) => String(g.id) === form.gov) : undefined;
  const govAreas = selectedGov && areasGovId === selectedGov.id ? areas : [];
  const hasAreas = govAreas.length > 0;
  const selectedArea = hasAreas ? govAreas.find((a) => String(a.id) === areaId) : undefined;
  const filteredAreas = filterDeliveryAreas(govAreas, areaQuery);
  // Area fee wins (exact server row, preview); else governorate rate
  // estimate; else unknown — labelled «رسوم الشحن تُؤكد على واتساب».
  const shippingEstimate = selectedArea
    ? selectedArea.feeMinor
    : apiEnabled && selectedGov && !hasAreas
      ? rates.find((r) => r.governorateId === selectedGov.id)?.feeMinor ?? null
      : null;
  const preview = depositPreview(totals.subtotalMinor, shippingEstimate);
  const set = (k: string) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitGuard.current) return;
    const phone = normalizeEgyptianPhone(form.phone);
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = t("shop.nameRequired");
    if (!phone) errs.phone = t("shop.phoneError");
    if (!form.gov) errs.gov = t("shop.govRequired");
    if (apiEnabled && form.gov && !selectedGov) errs.gov = t("shop.govLoadError");
    if (hasAreas && !selectedArea) errs.area = t("shop.deliveryAreaRequired");
    if (apiEnabled && selectedGov && areasLoading) errs.area = t("shop.deliveryAreaLoading");
    if (!form.address.trim()) errs.address = t("shop.addressRequired");
    if (unavailable.length) errs.cart = t("shop.unavailableLines");
    // Session state unknown (checking / network failure) with no
    // verified user: we cannot tell guest from signed-in wholesale,
    // so do NOT silently guest-checkout (FE-11) — ask for a retry of
    // the session check first. A retained verified user (unknown
    // after a transient failure) proceeds on the signed-in flow.
    if (apiEnabled && !apiUser && (authStatus === "checking" || authStatus === "unknown")) {
      setOrderError(t("shop.authUnknown"));
      void refreshUser();
      return;
    }
    setErrors(errs);
    if (Object.keys(errs).length || !phone) {
      // Ahmed 2026-12-13: submit looked dead when fields were empty —
      // errors rendered off-screen. Scroll to + focus the first one.
      const firstId = errs.name ? "co-name" : errs.phone ? "co-phone"
        : errs.gov ? "co-gov" : errs.area ? "co-area"
        : errs.address ? "co-address" : null;
      if (firstId) requestAnimationFrame(() => {
        const el = document.getElementById(firstId);
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
        el?.focus({ preventScroll: true });
      });
      return;
    }
    submitGuard.current = true;
    setSubmitting(true);
    setOrderError(null);
    const govName = apiEnabled ? (selectedGov?.name ?? "") : form.gov;
    const { record: attempt } = resolveAttempt(loadAttempt(), {
      lines: shop.cart, method, name: form.name, phone,
      governorate: selectedArea ? `${govName} — ${selectedArea.nameAr}` : govName,
      address: form.address, notes: form.notes,
    });
    storeAttempt(attempt);
    try {
      let order: StoreOrder;
      if (apiEnabled && apiUser) {
        // Signed-in flow (unchanged): address → server cart → checkout.
        if (!selectedGov) throw new Error("governorate");
        const apiLines = lines.map((l) => {
          if (!l.product.apiId) throw new Error(`no-api-id:${l.slug}`);
          return { apiId: l.product.apiId, qty: l.qty, ...(l.variantId != null ? { variantId: l.variantId } : {}) };
        });
        const address = await createAddress({ recipientName: form.name.trim(), phone, governorateId: selectedGov.id, street: form.address.trim() });
        await syncServerCart(apiLines);
        const apiOrder = await checkoutApi({
          idempotencyKey: attempt.key, addressId: address.id, notes: form.notes.trim(),
          paymentMethod: method === "whatsapp" ? "WHATSAPP_DEPOSIT" : "COD",
          deliveryAreaId: selectedArea?.id ?? null,
        });
        order = storeOrderFromApi(apiOrder, method);
        order.attemptKey = attempt.key;
        saveOrder(order);
      } else if (apiEnabled) {
        // Guest flow: ONE atomic server call creating a real persisted
        // order (2026-12-12 contract). Server totals/deposit feed the
        // WhatsApp message. Failure throws to the honest-error path
        // below — no local fallback, cart + attempt key are kept.
        if (!selectedGov) throw new Error("governorate");
        const items = lines.map((l) => {
          if (!l.product.apiId) throw new Error(`no-api-id:${l.slug}`);
          return { productId: l.product.apiId, variantId: l.variantId ?? null, quantity: l.qty };
        });
        const apiOrder = await guestCheckoutApi({
          idempotencyKey: attempt.key,
          recipientName: form.name.trim(),
          phone,
          governorateId: selectedGov.id,
          deliveryAreaId: selectedArea?.id ?? null,
          address: form.address.trim(),
          notes: form.notes.trim(),
          items,
        });
        order = storeOrderFromApi(apiOrder, method);
        order.attemptKey = attempt.key;
        saveOrder(order);
      } else {
        // Demo mode only (API disabled): labelled local demo order.
        const result = createOrderIdempotent({
          lines: shop.cart,
          customer: { name: form.name, phone, governorate: govName || form.gov, address: form.address, notes: form.notes },
          method, attemptKey: attempt.key, isWholesaleAccount: isWholesale,
        });
        if (!result.ok) {
          setOrderError(result.errors.some((x) => x.includes("stock") || x.includes("qty") || x.includes("product")) ? t("shop.orderErrorStock") : t("shop.orderErrorGeneric"));
          return;
        }
        order = result.order;
      }
      if (apiEnabled) {
        // The order serializer carries variant id + SKU snapshot but no
        // variant name; fill it from the cart line for the WhatsApp
        // message (display only — totals stay the server's).
        for (const ol of order.lines) {
          if (ol.variantId != null && !ol.variantName) {
            const cartLine = lines.find((l) => l.variantId === ol.variantId);
            ol.variantName = cartLine?.product.variants?.find((v) => v.id === ol.variantId)?.name;
          }
        }
      }
      storeAttempt(null); // attempt complete — repeat order gets a new key
      shop.clearCart();
      const url = buildWhatsAppUrl(order, locale);
      setHandoff({ order, url, message: buildWhatsAppMessage(order, locale), previewTotalMinor: preview.totalMinor });
      // Ahmed 2026-12-13: pressing complete-order redirects straight
      // to WhatsApp (order already saved above, message carries the
      // order number + full info). Same-tab assign keeps this page in
      // history, so Back returns to the saved-order hand-off.
      window.location.assign(url);
    } catch (err) {
      // Honest failure: nothing was saved, cart + attempt key kept so
      // retry is safe and idempotent. Map server field errors to the
      // form fields (generic localized copy — never raw server text).
      const fe = fieldErrors(err);
      const fieldMap: Record<string, string> = {
        recipient_name: "name", phone: "phone", governorate_id: "gov",
        delivery_area_id: "area",
        governorate: "gov", address: "address", street: "address", notes: "notes",
      };
      const mapped: Record<string, string> = {};
      for (const k of Object.keys(fe)) if (fieldMap[k]) mapped[fieldMap[k]] = t("auth.fieldInvalid");
      if (Object.keys(mapped).length) setErrors(mapped);
      // Guest caps (finding 4) answer with error.code = "guest_limit":
      // say what to do instead of the generic "check the fields" copy,
      // which would send the customer in circles on a retry.
      const limitKey = guestLimitMessageKey(err);
      setOrderError(limitKey ? t(limitKey)
        : `${t(errorMessageKey(err))} ${t("shop.orderNotSavedRetry")}`);
    } finally {
      submitGuard.current = false;
      setSubmitting(false);
    }
  };

  return (
    <section className="container page-shell">
      <h1>{t("pages.checkout")}</h1>
      <Steps ariaLabel={t("pages.checkout")} current={2} steps={[t("pages.cart"), t("shop.stepsDetails"), t("shop.stepsConfirm")]} />
      <form className="cart-layout" onSubmit={submit} noValidate>
        <div className="cart-lines">
          {unavailable.length > 0 && (
            <div role="alert">
              <p className="moq-note">! {t("shop.unavailableLines")}</p>
              {unavailable.map((l) => (
                <p key={l.slug + l.mode + (l.variantId ?? "")}>{l.slug} × {l.qty}{" "}
                  <button type="button" className="btn btn-ghost btn-md" onClick={() => shop.removeLine(l.slug, l.mode, l.variantId)}>{t("shop.remove")}</button>
                </p>
              ))}
            </div>
          )}
          <fieldset className="co-group">
            <legend>{t("shop.customerInfo")}</legend>
            <Input id="co-name" label={t("shop.name")} required autoComplete="name" maxLength={100} value={form.name} onChange={set("name")} error={errors.name} />
            <Input id="co-phone" label={t("shop.phone")} required inputMode="tel" autoComplete="tel" dir="ltr" maxLength={20} value={form.phone} onChange={set("phone")} error={errors.phone} placeholder="01xxxxxxxxx" />
          </fieldset>
          <fieldset className="co-group">
            <legend>{t("shop.deliveryInfo")}</legend>
            {apiEnabled ? (
              <>
                <Select id="co-gov" label={t("shop.gov")} required value={form.gov} error={errors.gov} disabled={apiGovs === null}
                  onChange={(e) => { set("gov")(e); setAreaId(""); setAreaQuery(""); setAreaError(false); setAreas([]); setAreasGovId(null); }}>
                  <option value="" disabled>{apiGovs === null ? t("shop.catalogLoading") : t("shop.choose")}</option>
                  {(apiGovs ?? []).map((g) => <option key={g.id} value={String(g.id)}>{locale === "ar" ? g.name_ar || g.name : g.name}</option>)}
                </Select>
                {govError && <p className="moq-note" role="alert">! {t("shop.govLoadError")}{" "}<button type="button" className="btn btn-secondary btn-md" onClick={() => { setGovError(false); setApiGovs(null); setLoadTick((n) => n + 1); }}>{t("shop.retry")}</button></p>}
              </>
            ) : (
              <Select id="co-gov" label={t("shop.gov")} required value={form.gov} onChange={set("gov")} error={errors.gov}>
                <option value="" disabled>{t("shop.choose")}</option>
                {GOVERNORATES.map((g) => <option key={g.en} value={g.en}>{g[loc(locale)]}</option>)}
              </Select>
            )}
            {apiEnabled && selectedGov && areasLoading && (
              <p className="text-muted" role="status">{t("shop.deliveryAreaLoading")}</p>
            )}
            {apiEnabled && selectedGov && areaError && (
              <p className="moq-note" role="alert">! {t("shop.deliveryAreaFallback")}{" "}
                <button type="button" className="btn btn-secondary btn-md" onClick={() => { setAreaError(false); setLoadTick((n) => n + 1); }}>{t("shop.retry")}</button></p>
            )}
            {hasAreas && (
              <>
                <Input id="co-area-search" label={t("shop.deliveryArea")} type="search"
                  placeholder={t("shop.deliveryAreaSearch")} autoComplete="off"
                  value={areaQuery} onChange={(e) => setAreaQuery(e.target.value)} />
                <Select id="co-area" label={t("shop.deliveryAreaChoose")} required
                  value={areaId} error={errors.area}
                  onChange={(e) => setAreaId(e.target.value)}>
                  <option value="" disabled>{t("shop.choose")}</option>
                  {filteredAreas.map((a) => (
                    <option key={a.id} value={String(a.id)}>
                      {a.nameAr} — {formatEGP(a.feeMinor, locale)}{a.note ? ` (${t("shop.specialPrice")})` : ""}
                    </option>
                  ))}
                </Select>
                {filteredAreas.length === 0 && (
                  <p className="moq-note" role="status">{t("shop.deliveryAreaNoMatch")}</p>
                )}
                <p className="text-muted">{t("shop.deliveryAreaHint")}</p>
                {selectedArea && (
                  <p role="status">{t("shop.shippingAreaFee").replace("{area}", selectedArea.nameAr)}:{" "}
                    <strong className="ltr-isolate">{formatEGP(preview.shippingMinor ?? selectedArea.feeMinor, locale)}</strong>{" "}
                    <span className="text-muted">({t("shop.shippingShareNote")} {formatEGP(selectedArea.feeMinor, locale)} → {formatEGP(preview.shippingMinor ?? selectedArea.feeMinor, locale)})</span></p>
                )}
              </>
            )}
            <Textarea id="co-address" label={t("shop.address")} required autoComplete="street-address" maxLength={300} value={form.address} onChange={set("address")} error={errors.address} />
            <Textarea id="co-notes" label={t("shop.notes")} maxLength={500} value={form.notes} onChange={set("notes")} />
          </fieldset>
          <fieldset className="pay-methods">
            <legend>{t("shop.payMethod")}</legend>
            <label className="pay-option">
              <input type="radio" name="pay-method" value="whatsapp" checked readOnly />
              <span><strong>{t("shop.payWhatsapp")}</strong> — {t("shop.payWhatsappDesc")}</span>
            </label>
            <label className="pay-option pay-option--disabled">
              <input type="radio" name="pay-method" value="fawry" disabled={!fawryConfig.enabled} />
              <span><strong>{t("shop.payFawry")}</strong> — {t("shop.fawryUnavailable")}</span>
            </label>
          </fieldset>
          {apiEnabled && !apiUser && (authStatus === "checking" || authStatus === "unknown") && (
            <p className="moq-note" role="alert">! {t("shop.authUnknown")}{" "}
              <button type="button" className="btn btn-secondary btn-md" onClick={() => void refreshUser()}>{t("shop.retry")}</button>
            </p>
          )}
          {orderError && <p className="moq-note" role="alert">! {orderError}</p>}
        </div>
        <aside className="cart-summary">
          <h2>{t("shop.orderSummary")}</h2>
          {totals.lines.map((l) => <p key={l.slug + l.mode + (l.variantId ?? "")}>{l.product.name[loc(locale)]}{l.variantName ? ` — ${l.variantName}` : ""} × {l.qty} — <span className="ltr-isolate">{formatEGP(l.totalMinor, locale)}</span></p>)}
          <p>{t("shop.subtotal")}: <strong className="ltr-isolate">{formatEGP(totals.compareTotalMinor, locale)}</strong></p>
          {totals.savingsMinor > 0 && <p>{t("shop.discounts")}: <strong className="ltr-isolate">-{formatEGP(totals.savingsMinor, locale)}</strong></p>}
          {preview.shippingMinor != null
            ? <p>{selectedArea
                ? t("shop.shippingAreaFee").replace("{area}", selectedArea.nameAr)
                : t("shop.shippingEstimate")}: <strong className="ltr-isolate">{formatEGP(preview.shippingMinor, locale)}</strong></p>
            : hasAreas
              ? <p className="text-muted">{t("shop.deliveryAreaRequired")}</p>
              : selectedGov
                ? <p className="text-muted">{t("shop.shippingUnknownWhatsapp")}</p>
                : <p className="text-muted">{t("shop.shippingNote")}</p>}
          {preview.shippingFullMinor != null && preview.shippingStoreMinor != null && (
            <p className="text-muted">{t("shop.shippingShareNote")} ({formatEGP(preview.shippingFullMinor, locale)} → {formatEGP(preview.shippingMinor ?? 0, locale)})</p>
          )}
          <p>{t("shop.total")}: <strong className="ltr-isolate">{formatEGP(preview.totalMinor, locale)}</strong></p>
          <p className="text-muted">{t("shop.returnsNote")} <Link to="/returns-warranty">{t("pages.returnsWarranty")}</Link></p>
          {preview.shippingMinor != null && !selectedArea && <p className="text-muted">{t("shop.shippingEstimateNote")}</p>}
          <p className="text-muted" role="status">{t("shop.shippingDaysNote")}</p>
          {method === "whatsapp" && (
            <>
              <p>{t("shop.depositAmount")}: <strong className="ltr-isolate">{formatEGP(preview.depositMinor, locale)}</strong></p>
              <p>{t("shop.remainingAmount")}: <strong className="ltr-isolate">{formatEGP(preview.remainingMinor, locale)}</strong></p>
              <p className="text-muted">{preview.includesShipping
                ? t("shop.depositInclShippingEstimate")
                : selectedGov && !hasAreas
                  ? t("shop.depositKnownTotal")
                  : t("shop.depositBeforeShipping")}</p>
              <p className="text-muted">{t("shop.depositChannelNote")}</p>
            </>
          )}
          {method === "cod" && <p className="text-muted">{t("uikit.cod")} — {t("uikit.codDesc")}</p>}
          {apiEnabled && <p className="text-muted">{t("shop.serverTotalFinal")}</p>}
          {totals.hasProblems && <p className="moq-note" role="alert">! {t("shop.moqWarning")}</p>}
          {Object.keys(errors).length > 0 && <p className="moq-note" role="alert">! {t("shop.fixFields")}</p>}
          <Button type="submit" size="lg" loading={submitting} className="cart-checkout">
            {method === "whatsapp" ? t("shop.placeOrderWhatsapp") : t("shop.placeOrder")}
          </Button>
        </aside>
      </form>
    </section>
  );
}
