import { useEffect, useState } from "react";
import type * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useShop } from "../../context/ShopContext.tsx";
import { getProduct, GOVERNORATES, loc } from "../../data/catalog.ts";
import { cartTotals } from "../../domain/pricing/pricing.ts";
import { createOrderIdempotent, buildWhatsAppMessage, buildWhatsAppUrl, orderFingerprint, saveOrder } from "../../domain/orders/orders.ts";
import type { StoreOrder } from "../../domain/orders/orders.ts";
import { WHATSAPP_NUMBER, depositSplit, fawryConfig } from "../../config/checkout.config.ts";
import { apiEnabled, ApiError } from "../../services/api/client.ts";
import { getMe, login, register, getGovernorates, createAddress, syncServerCart, checkoutApi, storeOrderFromApi } from "../../services/api/ordersApi.ts";
import type { ApiGovernorate, ApiUser } from "../../services/api/ordersApi.ts";
import { Input } from "../../components/ui/Input.tsx";
import { Select } from "../../components/ui/Select.tsx";
import { Textarea } from "../../components/ui/Textarea.tsx";
import { Button } from "../../components/ui/Button.jsx";
import { EmptyState } from "../../components/ui/States.tsx";
import { formatEGP } from "../../i18n/formatters.js";
import { Steps } from "../../components/ui/Steps.tsx";
import "./CartPage.css";
import "./CheckoutPage.css";

// Checkout with three options (policies live ONLY in src/config/checkout.config.ts):
//  • COD — the pre-existing flow, preserved.
//  • WhatsApp — order is validated, re-priced and STORED first (idempotent),
//    then handed off via a wa.me deep link with the full order + 50% deposit
//    (Vodafone Cash / InstaPay instructions from config). Opening WhatsApp
//    never marks the order paid or confirmed: its status stays
//    "awaiting_deposit_verification".
//  • Fawry — NOT integrated (no merchant credentials). Rendered disabled and
//    labelled unavailable; no code is ever fabricated.
// Shipping is never invented: no fee is configured, so totals carry no
// shipping amount and the copy says it is confirmed with the order.
type Method = "cod" | "whatsapp";

function extractApiMessage(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const b = body as Record<string, unknown>;
  const err = b.error as Record<string, unknown> | undefined;
  if (typeof err?.message === "string") return err.message;
  if (typeof b.detail === "string") return b.detail;
  for (const v of Object.values(b)) {
    if (Array.isArray(v) && typeof v[0] === "string") return v[0];
    if (typeof v === "string") return v;
  }
  return "";
}

export function CheckoutPage() {
  const { t, locale } = useLocale();
  const shop = useShop();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", phone: "", gov: "", address: "", notes: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [method, setMethod] = useState<Method>("cod");
  const [submitting, setSubmitting] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [handoff, setHandoff] = useState<{ order: StoreOrder; url: string; message: string } | null>(null);
  const [copied, setCopied] = useState(false);
  // Phase 2 API mode state: session user + API governorates.
  const [apiUser, setApiUser] = useState<ApiUser | null | undefined>(apiEnabled ? undefined : null);
  const [apiGovs, setApiGovs] = useState<ApiGovernorate[]>([]);
  const [auth, setAuth] = useState({ email: "", password: "", name: "" });
  const [authError, setAuthError] = useState<string | null>(null);
  useEffect(() => {
    if (!apiEnabled) return;
    getMe().then(setApiUser).catch(() => setApiUser(null));
    getGovernorates().then(setApiGovs).catch(() => setApiGovs([]));
  }, []);
  const doLogin = async (mode: "login" | "register") => {
    setAuthError(null);
    try {
      if (mode === "register") await register(auth.email, auth.password, auth.name || form.name);
      setApiUser(await login(auth.email, auth.password));
    } catch (e) { setAuthError(e instanceof ApiError ? t("shop.orderErrorGeneric") : String(e)); }
  };

  // ── WhatsApp hand-off panel (rendered even after the cart is cleared) ──
  if (handoff) {
    const { order, url, message } = handoff;
    const copy = async () => {
      try { await navigator.clipboard.writeText(message); setCopied(true); } catch { setCopied(false); }
    };
    return (
      <section className="container page-shell">
        <h1>{t("shop.whatsappReadyTitle")}</h1>
        <p role="status">{t("shop.whatsappReadyBody").replace("{ref}", order.ref)}</p>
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
        <p><Link to={`/checkout/success/${order.ref}`}>{t("shop.orderPlaced")} — {order.ref}</Link></p>
      </section>
    );
  }

  const lines = shop.cart.map((l) => ({ ...l, product: getProduct(l.slug) })).filter((l): l is typeof l & { product: NonNullable<typeof l.product> } => Boolean(l.product));
  const totals = cartTotals(lines);
  if (lines.length === 0) return (
    <section className="container page-shell"><h1>{t("pages.checkout")}</h1>
      <EmptyState title={t("shop.cartEmpty")} body={t("shop.cartEmptyBody")} actionLabel={t("shop.continueShopping")} onAction={() => navigate("/shop")} /></section>);

  const totalMinor = totals.compareTotalMinor - totals.savingsMinor;
  const split = depositSplit(totalMinor);
  const set = (k: string) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return; // duplicate-submit guard (domain layer is idempotent too)
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = t("shop.required");
    if (!/^01\d{9}$/.test(form.phone.trim())) errs.phone = t("shop.phoneError");
    if (!form.gov) errs.gov = t("shop.required");
    if (!form.address.trim()) errs.address = t("shop.required");
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSubmitting(true);
    setOrderError(null);
    if (apiEnabled) {
      // ── Real order through the Django API (server is the validator) ──
      if (!apiUser) { setSubmitting(false); setAuthError(t("shop.loginRequired")); return; }
      try {
        const gov = apiGovs.find((g) => g.name === form.gov) ?? apiGovs[0];
        if (!gov || !gov.cities.length) throw new Error("governorate");
        const apiLines = shop.cart.map((l) => {
          const p = getProduct(l.slug);
          if (!p?.apiId) throw new Error(`no-api-id:${l.slug}`);
          return { apiId: p.apiId, qty: l.qty };
        });
        const address = await createAddress({ recipientName: form.name, phone: form.phone, governorateId: gov.id, cityId: gov.cities[0].id, street: form.address });
        await syncServerCart(apiLines);
        const idem = orderFingerprint(shop.cart, { name: form.name, phone: form.phone, governorate: form.gov, address: form.address, notes: form.notes }, totalMinor);
        const apiOrder = await checkoutApi({ idempotencyKey: `hs-${idem}`, addressId: address.id, notes: form.notes });
        const order = storeOrderFromApi(apiOrder, method);
        saveOrder(order);
        shop.clearCart();
        if (method === "whatsapp") {
          setHandoff({ order, url: buildWhatsAppUrl(order, locale), message: buildWhatsAppMessage(order, locale) });
          setSubmitting(false);
        } else navigate(`/checkout/success/${order.ref}`);
      } catch (err) {
        setSubmitting(false);
        const detail = err instanceof ApiError ? extractApiMessage(err.body) : "";
        setOrderError(`${t("shop.apiOrderError")}${detail || t("shop.orderErrorGeneric")}`);
      }
      return;
    }
    // Store the order BEFORE any redirect/hand-off. Prices are re-computed
    // from the catalog inside buildOrder — the cart carries no prices.
    const result = createOrderIdempotent({
      lines: shop.cart,
      customer: { name: form.name, phone: form.phone, governorate: form.gov, address: form.address, notes: form.notes },
      method,
    });
    if (!result.ok) {
      setSubmitting(false);
      setOrderError(result.errors.some((x) => x.includes("stock") || x.includes("qty") || x.includes("product")) ? t("shop.orderErrorStock") : t("shop.orderErrorGeneric"));
      return;
    }
    const order = result.order;
    try { window.sessionStorage.setItem("harraz.demoOrder", JSON.stringify({ ref: order.ref, totalMinor: order.totalMinor, name: form.name, gov: form.gov })); } catch { /* ignore */ }
    shop.clearCart();
    if (method === "whatsapp") {
      setHandoff({ order, url: buildWhatsAppUrl(order, locale), message: buildWhatsAppMessage(order, locale) });
      setSubmitting(false);
    } else {
      navigate(`/checkout/success/${order.ref}`);
    }
  };

  return (
    <section className="container page-shell">
      <h1>{t("pages.checkout")}</h1>
      <Steps ariaLabel={t("pages.checkout")} current={2} steps={[t("pages.cart"), t("shop.stepsDetails"), t("shop.stepsConfirm")]} />
      <form className="cart-layout" onSubmit={submit} noValidate>
        <div className="cart-lines">
          {/* Grouped, labelled form sections (Customer / Delivery / Payment)
              — presentation only; every field, handler and validation is
              exactly as before. */}
          <fieldset className="co-group">
            <legend>{t("shop.customerInfo")}</legend>
            <Input id="co-name" label={t("shop.name")} required value={form.name} onChange={set("name")} error={errors.name} />
            <Input id="co-phone" label={t("shop.phone")} required inputMode="tel" dir="ltr" value={form.phone} onChange={set("phone")} error={errors.phone} placeholder="01xxxxxxxxx" />
          </fieldset>
          {apiEnabled && (
            <fieldset className="pay-methods">
              <legend>{t("shop.login")}</legend>
              {apiUser
                ? <p role="status">{t("shop.loggedInAs")}: <strong>{apiUser.email}</strong> ({apiUser.role})</p>
                : <>
                    <p className="text-muted">{t("shop.loginRequired")}</p>
                    <Input id="co-email" label={t("shop.email")} type="email" dir="ltr" value={auth.email} onChange={(e: { target: { value: string } }) => setAuth((a) => ({ ...a, email: e.target.value }))} />
                    <Input id="co-password" label={t("shop.password")} type="password" dir="ltr" value={auth.password} onChange={(e: { target: { value: string } }) => setAuth((a) => ({ ...a, password: e.target.value }))} />
                    {authError && <p className="moq-note" role="alert">! {authError}</p>}
                    <p className="wa-actions">
                      <Button type="button" onClick={() => doLogin("login")}>{t("shop.login")}</Button>
                      <Button type="button" onClick={() => doLogin("register")}>{t("shop.register")}</Button>
                    </p>
                  </>}
            </fieldset>
          )}
          <fieldset className="co-group">
            <legend>{t("shop.deliveryInfo")}</legend>
            <Select id="co-gov" label={t("shop.gov")} required value={form.gov} onChange={set("gov")} error={errors.gov}>
              <option value="" disabled>{t("shop.choose")}</option>
              {apiEnabled && apiGovs.length
                ? apiGovs.map((g) => <option key={g.id} value={g.name}>{locale === "ar" ? g.name_ar || g.name : g.name}</option>)
                : GOVERNORATES.map((g) => <option key={g.en} value={g.en}>{g[loc(locale)]}</option>)}
            </Select>
            <Textarea id="co-address" label={t("shop.address")} required value={form.address} onChange={set("address")} error={errors.address} />
            <Textarea id="co-notes" label={t("shop.notes")} value={form.notes} onChange={set("notes")} />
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
          <p>{t("shop.total")}: <strong className="ltr-isolate">{formatEGP(totalMinor, locale)}</strong></p>
          <p className="text-muted">{t("shop.shippingNote")}</p>
          {method === "whatsapp" && (
            <>
              <p>{t("shop.depositAmount")}: <strong className="ltr-isolate">{formatEGP(split.depositMinor, locale)}</strong></p>
              <p>{t("shop.remainingAmount")}: <strong className="ltr-isolate">{formatEGP(split.remainingMinor, locale)}</strong></p>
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
