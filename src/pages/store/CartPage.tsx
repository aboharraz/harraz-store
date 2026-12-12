import { Link, useNavigate } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import { useShop } from "../../context/ShopContext.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { getProduct, loc } from "../../data/catalog.ts";
import { cartTotals } from "../../domain/pricing/pricing.ts";
import { QuantitySelector } from "../../components/ui/QuantitySelector.tsx";
import { Badge } from "../../components/ui/Badge.jsx";
import { EmptyState } from "../../components/ui/States.tsx";
import { formatEGP } from "../../i18n/formatters.js";
import { Breadcrumb } from "../../components/ui/Breadcrumb.jsx";
import { Steps } from "../../components/ui/Steps.tsx";
import "./CartPage.css";
export function CartPage() {
  const { t, locale } = useLocale();
  useCatalogState(); // re-render when the async catalog (API/demo fixture) arrives
  const shop = useShop();
  const navigate = useNavigate();
  const lines = shop.cart.map((l) => ({ ...l, product: getProduct(l.slug) })).filter((l): l is typeof l & { product: NonNullable<typeof l.product> } => Boolean(l.product));
  const unavailable = shop.cart.filter((l) => !getProduct(l.slug));
  const { isWholesale } = useAuth();
  const totals = cartTotals(lines, isWholesale);
  if (lines.length === 0 && unavailable.length === 0) return (
    <section className="container page-shell"><h1>{t("pages.cart")}</h1>
      <EmptyState title={t("shop.cartEmpty")} body={t("shop.cartEmptyBody")} actionLabel={t("shop.continueShopping")} onAction={() => navigate("/shop")} /></section>);
  return (
    <section className="container page-shell">
      <Breadcrumb ariaLabel={t("uikit.breadcrumb")} items={[{ label: t("nav.home"), to: "/" }, { label: t("pages.cart") }]} />
      <h1>{t("pages.cart")}</h1>
      <Steps ariaLabel={t("pages.checkout")} current={1} steps={[t("pages.cart"), t("shop.stepsDetails"), t("shop.stepsConfirm")]} />
      <div className="cart-layout">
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
          <ul>
          {totals.lines.map((l) => (
            <li key={l.slug + l.mode + (l.variantId ?? "")} className="cart-line">
              {l.product.images[0] && <img src={l.product.images[0]} alt="" width="800" height="800" loading="lazy" />}
              <div className="cart-line-main">
                <Link to={`/product/${l.slug}`} className="cart-line-name">{l.product.name[loc(locale)]}{l.variantName ? ` — ${l.variantName}` : ""}</Link>
                {/* The badge states the price ACTUALLY applied to this line
                    and why: wholesale only when this product's own total
                    quantity reached its own MOQ (see pricing.ts). */}
                <Badge>{l.appliedMode === "wholesale" ? t("shop.lineWholesale") : t("shop.lineRetail")}</Badge>
                {l.wholesaleUnlocked && <p className="moq-note ok">✓ {t("shop.wholesaleUnlockedNote").replace("{n}", String(l.product.moq))}</p>}
                {!l.ok && <p className="moq-note">! {t("shop.belowMoq").replace("{n}", String(l.product.moq))}</p>}
                <p className="ltr-isolate">{formatEGP(l.unitMinor, locale)} × {l.qty} = <strong>{formatEGP(l.totalMinor, locale)}</strong></p>
              </div>
              <QuantitySelector value={l.qty} onChange={(q) => shop.setLineQty(l.slug, l.mode, q, l.variantId)} min={1} max={l.product.stockCap == null ? 1000 : Math.max(1, l.product.stockCap)}
                label={t("shop.qty")} decreaseLabel={t("uikit.qtyDecrease")} increaseLabel={t("uikit.qtyIncrease")} />
              <button type="button" className="btn btn-ghost btn-md" onClick={() => shop.removeLine(l.slug, l.mode, l.variantId)}>{t("shop.remove")}</button>
            </li>
          ))}
          </ul>
        </div>
        <aside className="cart-summary">
          <h2>{t("shop.orderSummary")}</h2>
          <p>{t("shop.subtotal")}: <strong className="ltr-isolate">{formatEGP(totals.subtotalMinor, locale)}</strong></p>
          {totals.savingsMinor > 0 && <p>{t("shop.savings")}: <span className="ltr-isolate">{formatEGP(totals.savingsMinor, locale)}</span></p>}
          <p className="text-muted">{t("shop.shippingNote")}</p>
          {totals.hasProblems && <p className="moq-note" role="alert">! {t("shop.moqWarning")}</p>}
          <Link to="/checkout" className="btn btn-primary btn-lg cart-checkout">{t("shop.checkout")}</Link>
          <button type="button" className="btn btn-ghost btn-md" onClick={shop.clearCart}>{t("shop.clearCart")}</button>
        </aside>
      </div>
    </section>
  );
}
