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
import { apiEnabled, errorMessageKey } from "../../services/api/client.ts";
import { getGovernorates, getShippingRates, createAddress, syncServerCart, checkoutApi, storeOrderFromApi } from "../../services/api/ordersApi.ts";
import type { ApiGovernorate, ShippingRate } from "../../services/api/ordersApi.ts";
import { getMe, login, register } from "../../services/api/authApi.ts";
import type { ApiUser } from "../../services/api/authApi.ts";
import { Input } from "../../components/ui/Input.tsx";
import { Select } from "../../components/ui/Select.tsx";
import { Textarea } from "../../components/ui/Textarea.tsx";
import { Button } from "../../components/ui/Button.jsx";
import { EmptyState } from "../../components/ui/States.tsx";
import { formatEGP } from "../../i18n/formatters.js";
import { Steps } from "../../components/ui/Steps.tsx";
import "./CartPage.css";
import "./CheckoutPage.css";

// Checkout: COD or WhatsApp 50%-deposit (policies in checkout.config.ts).
// The order is persisted FIRST (backend in API mode, demo store in demo
// mode) with a per-attempt idempotency UUID (FE-18); only then is the
// WhatsApp hand-off shown, with the order number + retry link, so a
// WhatsApp failure never loses the order. Fawry stays unavailable.
// Deposit preview includes the selected governorate's shipping estimate
// when known and is labelled an estimate — the server figure is final.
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
  const { isWholesale } = useAuth();
  const { t, locale } = useLocale();
  useCatalogState(); // re-render when the async catalog (API/demo fixture) arrives
  const shop = useShop();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", phone: "", gov: "", city: "", address: "", notes: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [method, setMethod] = useState<Method>("cod");
  const [submitting, setSubmitting] = useState(false);
  const submitGuard = useRef(false); // FE-25: synchronous, not state
  const authGuard = useRef(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [handoff, setHandoff] = useState<{ order: StoreOrder; url: string; message: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [apiUser, setApiUser] = useState<ApiUser | null | undefined>(apiEnabled ? undefined : null);
  const [apiGovs, setApiGovs] = useState<ApiGovernorate[] | null>(null);
  const [govError, setGovError] = useState(false);
  const [rates, setRates] = useState<ShippingRate[]>([]);
  const [auth, setAuth] = useState({ email: "", password: "", name: "" });
  const [authError, setAuthError] = useState<string | null>(null);
  useEffect(() => {
    if (!apiEnabled) return;
    let cancelled = false;
    getMe().then((u) => { if (!cancelled) setApiUser(u); }).catch(() => { if (!cancelled) setApiUser(null); });
    getGovernorates()
      .then((g) => { if (!cancelled) setApiGovs(Array.isArray(g) ? g : []); })
      .catch(() => { if (!cancelled) { setApiGovs([]); setGovError(true); } });
    getShippingRates().then((r) => { if (!cancelled) setRates(r); }).catch(() => { /* estimate unavailable — labelled */ });
    return () => { cancelled = true; };
  }, []);
  const doLogin = async (mode: "login" | "register") => {
    if (authGuard.current) return;
    authGuard.current = true; setAuthBusy(true); setAuthError(null);
    try {
      if (mode === "register") await register(auth.email, auth.password, auth.name || form.name);
      setApiUser(await login(auth.email, auth.password));
    } catch (e) { setAuthError(t(errorMessageKey(e))); }
    finally { authGuard.current = false; setAuthBusy(false); }
  };

  if (handoff) {
    const { order, url, message } = handoff;
    const copy = async () => {
      try { await navigator.clipboard.writeText(message); setCopied(true); } catch { setCopied(false); }
    };
    return (
      <section className="container page-shell">
        <h1>{t("shop.whatsappReadyTitle")}</h1>
        <p role="status">{t("shop.whatsappReadyBody").replace("{ref}", order.ref)}</p>
        <p role="status">{t("shop.orderSavedNote").replace("{ref}", order.ref)}</p>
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
  const selectedCity = selectedGov?.cities.find((c) => String(c.id) === form.city);
  const shippingEstimate = apiEnabled && selectedGov
    ? rates.find((r) => r.governorateId === selectedGov.id)?.feeMinor ?? null
    : null;
  const preview = depositPreview(totals.subtotalMinor, shippingEstimate);
  const set = (k: string) => (e: { target: { value: string } }) =>
    setForm((f) => (k === "gov" ? { ...f, gov: e.target.value, city: "" } : { ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitGuard.current) return;
    const phone = normalizeEgyptianPhone(form.phone);
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = t("shop.required");
    if (!phone) errs.phone = t("shop.phoneError");
    if (!form.gov) errs.gov = t("shop.required");
    if (apiEnabled && form.gov && !selectedGov) errs.gov = t("shop.govLoadError");
    if (apiEnabled && selectedGov && !selectedCity) errs.city = t("shop.required");
    if (!form.address.trim()) errs.address = t("shop.required");
    if (unavailable.length) errs.cart = t("shop.unavailableLines");
    setErrors(errs);
    if (Object.keys(errs).length || !phone) return;
    if (apiEnabled && !apiUser) { setAuthError(t("shop.loginRequired")); return; }
    submitGuard.current = true;
    setSubmitting(true);
    setOrderError(null);
    const govName = apiEnabled ? (selectedGov?.name ?? "") : form.gov;
    const cityName = apiEnabled ? (selectedCity?.name ?? "") : "";
    const { record: attempt } = resolveAttempt(loadAttempt(), {
      lines: shop.cart, method, name: form.name, phone,
      governorate: govName, city: cityName, address: form.address, notes: form.notes,
    });
    storeAttempt(attempt);
    try {
      let order: StoreOrder;
      if (apiEnabled) {
        if (!selectedGov || !selectedCity) throw new Error("governorate");
        const apiLines = lines.map((l) => {
          if (!l.product.apiId) throw new Error(`no-api-id:${l.slug}`);
          return { apiId: l.product.apiId, qty: l.qty };
        });
        const address = await createAddress({ recipientName: form.name.trim(), phone, governorateId: selectedGov.id, cityId: selectedCity.id, street: form.address.trim() });
        await syncServerCart(apiLines);
        const apiOrder = await checkoutApi({
          idempotencyKey: attempt.key, addressId: address.id, notes: form.notes.trim(),
          paymentMethod: method === "whatsapp" ? "WHATSAPP_DEPOSIT" : "COD",
        });
        order = storeOrderFromApi(apiOrder, method);
        order.attemptKey = attempt.key;
        saveOrder(order);
      } else {
        const result = createOrderIdempotent({
          lines: shop.cart,
          customer: { name: form.name, phone, governorate: form.gov, address: form.address, notes: form.notes },
          method, attemptKey: attempt.key, isWholesaleAccount: isWholesale,
        });
        if (!result.ok) {
          setOrderError(result.errors.some((x) => x.includes("stock") || x.includes("qty") || x.includes("product")) ? t("shop.orderErrorStock") : t("shop.orderErrorGeneric"));
          return;
        }
        order = result.order;
      }
      storeAttempt(null); // attempt complete — repeat order gets a new key
      shop.clearCart();
      if (method === "whatsapp") {
        setHandoff({ order, url: buildWhatsAppUrl(order, locale), message: buildWhatsAppMessage(order, locale) });
      } else {
        navigate(`/checkout/success/${encodeURIComponent(order.ref)}`);
      }
    } catch (err) {
      setOrderError(t(errorMessageKey(err))); // attempt kept for retry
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
                <p key={l.slug + l.mode}>{l.slug} × {l.qty}{" "}
                  <button type="button" className="btn btn-ghost btn-md" onClick={() => shop.removeLine(l.slug, l.mode)}>{t("shop.remove")}</button>
                </p>
              ))}
            </div>
          )}
          <fieldset className="co-group">
            <legend>{t("shop.customerInfo")}</legend>
            <Input id="co-name" label={t("shop.name")} required autoComplete="name" maxLength={100} value={form.name} onChange={set("name")} error={errors.name} />
            <Input id="co-phone" label={t("shop.phone")} required inputMode="tel" autoComplete="tel" dir="ltr" maxLength={20} value={form.phone} onChange={set("phone")} error={errors.phone} placeholder="01xxxxxxxxx" />
          </fieldset>
          {apiEnabled && (
            <fieldset className="pay-methods">
              <legend>{t("shop.login")}</legend>
              {apiUser
                ? <p role="status">{t("shop.loggedInAs")}: <strong>{apiUser.email}</strong> ({apiUser.role})</p>
                : <>
                    <p className="text-muted">{t("shop.loginRequired")}</p>
                    <Input id="co-email" label={t("shop.email")} type="email" autoComplete="email" dir="ltr" value={auth.email} onChange={(e: { target: { value: string } }) => setAuth((a) => ({ ...a, email: e.target.value }))} />
                    <Input id="co-password" label={t("shop.password")} type="password" autoComplete="current-password" dir="ltr" value={auth.password} onChange={(e: { target: { value: string } }) => setAuth((a) => ({ ...a, password: e.target.value }))} />
                    {authError && <p className="moq-note" role="alert">! {authError}</p>}
                    <p className="wa-actions">
                      <Button type="button" loading={authBusy} onClick={() => doLogin("login")}>{t("shop.login")}</Button>
                      <Button type="button" loading={authBusy} onClick={() => doLogin("register")}>{t("shop.register")}</Button>
                    </p>
                  </>}
            </fieldset>
          )}
          <fieldset className="co-group">
            <legend>{t("shop.deliveryInfo")}</legend>
            {apiEnabled ? (
              <>
                <Select id="co-gov" label={t("shop.gov")} required value={form.gov} onChange={set("gov")} error={errors.gov} disabled={apiGovs === null}>
                  <option value="" disabled>{apiGovs === null ? t("shop.catalogLoading") : t("shop.choose")}</option>
                  {(apiGovs ?? []).map((g) => <option key={g.id} value={String(g.id)}>{locale === "ar" ? g.name_ar || g.name : g.name}</option>)}
                </Select>
                {govError && <p className="moq-note" role="alert">! {t("shop.govLoadError")}</p>}
                <Select id="co-city" label={t("shop.city")} required value={form.city} onChange={set("city")} error={errors.city} disabled={!selectedGov}>
                  <option value="" disabled>{t("shop.chooseCity")}</option>
                  {(selectedGov?.cities ?? []).map((c) => <option key={c.id} value={String(c.id)}>{locale === "ar" ? c.name_ar || c.name : c.name}</option>)}
                </Select>
              </>
            ) : (
              <Select id="co-gov" label={t("shop.gov")} required value={form.gov} onChange={set("gov")} error={errors.gov}>
                <option value="" disabled>{t("shop.choose")}</option>
                {GOVERNORATES.map((g) => <option key={g.en} value={g.en}>{g[loc(locale)]}</option>)}
              </Select>
            )}
            <Textarea id="co-address" label={t("shop.address")} required autoComplete="street-address" maxLength={300} value={form.address} onChange={set("address")} error={errors.address} />
            <Textarea id="co-notes" label={t("shop.notes")} maxLength={500} value={form.notes} onChange={set("notes")} />
          </fieldset>
          <fieldset className="pay-methods">
            <legend>{t("shop.payMethod")}</legend>
            <label className="pay-option">
              <input type="radio" name="pay-method" value="cod" checked={method === "cod"} onChange={() => setMethod("cod")} />
              <span><strong>{t("shop.payCod")}</strong> — {t("uikit.codDesc")}</span>
            </label>
            <label className="pay-option">
              <input type="radio" name="pay-method" value="whatsapp" checked={method === "whatsapp"} onChange={() => setMethod("whatsapp")} />
              <span><strong>{t("shop.payWhatsapp")}</strong> — {t("shop.payWhatsappDesc")}</span>
            </label>
            <label className="pay-option pay-option--disabled">
              <input type="radio" name="pay-method" value="fawry" disabled={!fawryConfig.enabled} />
              <span><strong>{t("shop.payFawry")}</strong> — {t("shop.fawryUnavailable")}</span>
            </label>
          </fieldset>
          {orderError && <p className="moq-note" role="alert">! {orderError}</p>}
        </div>
        <aside className="cart-summary">
          <h2>{t("shop.orderSummary")}</h2>
          {totals.lines.map((l) => <p key={l.slug + l.mode}>{l.product.name[loc(locale)]} × {l.qty} — <span className="ltr-isolate">{formatEGP(l.totalMinor, locale)}</span></p>)}
          <p>{t("shop.subtotal")}: <strong className="ltr-isolate">{formatEGP(totals.compareTotalMinor, locale)}</strong></p>
          {totals.savingsMinor > 0 && <p>{t("shop.discounts")}: <strong className="ltr-isolate">-{formatEGP(totals.savingsMinor, locale)}</strong></p>}
          {preview.shippingMinor != null
            ? <p>{t("shop.shippingEstimate")}: <strong className="ltr-isolate">{formatEGP(preview.shippingMinor, locale)}</strong></p>
            : <p className="text-muted">{t("shop.shippingNote")}</p>}
          <p>{t("shop.total")}: <strong className="ltr-isolate">{formatEGP(preview.totalMinor, locale)}</strong></p>
          {preview.shippingMinor != null && <p className="text-muted">{t("shop.shippingEstimateNote")}</p>}
          {method === "whatsapp" && (
            <>
              <p>{t("shop.depositAmount")}: <strong className="ltr-isolate">{formatEGP(preview.depositMinor, locale)}</strong></p>
              <p>{t("shop.remainingAmount")}: <strong className="ltr-isolate">{formatEGP(preview.remainingMinor, locale)}</strong></p>
              <p className="text-muted">{preview.includesShipping ? t("shop.depositInclShippingEstimate") : t("shop.depositBeforeShipping")}</p>
              <p className="text-muted">{t("shop.depositChannelNote")}</p>
            </>
          )}
          {method === "cod" && <p className="text-muted">{t("uikit.cod")} — {t("uikit.codDesc")}</p>}
          {totals.hasProblems && <p className="moq-note" role="alert">! {t("shop.moqWarning")}</p>}
          <Button type="submit" size="lg" loading={submitting} className="cart-checkout">
            {method === "whatsapp" ? t("shop.placeOrderWhatsapp") : t("shop.placeOrder")}
          </Button>
        </aside>
      </form>
    </section>
  );
}
