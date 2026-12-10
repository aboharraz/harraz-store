import { Link, useNavigate } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useShop } from "../../context/ShopContext.tsx";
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
  const shop = useShop();
  const navigate = useNavigate();
  const lines = shop.cart.map((l) => ({ ...l, product: getProduct(l.slug) })).filter((l): l is typeof l & { product: NonNullable<typeof l.product> } => Boolean(l.product));
  const totals = cartTotals(lines);
  if (lines.length === 0) return (
    <section className="container page-shell"><h1>{t("pages.cart")}</h1>
      <EmptyState title={t("shop.cartEmpty")} body={t("shop.cartEmptyBody")} actionLabel={t("shop.continueShopping")} onAction={() => navigate("/shop")} /></section>);
  return (
    <section className="container page-shell">
      <Breadcrumb ariaLabel={t("uikit.breadcrumb")} items={[{ label: t("nav.home"), to: "/" }, { label: t("pages.cart") }]} />
      <h1>{t("pages.cart")}</h1>
      <Steps ariaLabel={t("pages.checkout")} current={1} steps={[t("pages.cart"), t("shop.stepsDetails"), t("shop.stepsConfirm")]} />
      <div className="cart-layout">
        <ul className="cart-lines">
          {totals.lines.map((l) => (
            <li key={l.slug + l.mode} className="cart-line">
              <img src={l.product.images[0]} alt="" width="800" height="800" loading="lazy" />
              <div className="cart-line-main">
                <Link to={`/product/${l.slug}`} className="cart-line-name">{l.product.name[loc(locale)]}</Link>
                {/* The badge states the price ACTUALLY applied to this line
                    and why: wholesale only when this product's own total
                    quantity reached its own MOQ (see pricing.ts). */}
                <Badge>{l.appliedMode === "wholesale" ? t("shop.lineWholesale") : t("shop.lineRetail")}</Badge>
                {l.wholesaleUnlocked && <p className="moq-note ok">✓ {t("shop.wholesaleUnlockedNote").replace("{n}", String(l.product.moq))}</p>}
                {!l.ok && <p className="moq-note">! {t("shop.belowMoq").replace("{n}", String(l.product.moq))}</p>}
                <p className="ltr-isolate">{formatEGP(l.unitMinor, locale)} × {l.qty} = <strong>{formatEGP(l.totalMinor, locale)}</strong></p>
              </div>
              <QuantitySelector value={l.qty} onChange={(q) => shop.setLineQty(l.slug, l.mode, q)} min={1} max={l.product.stockCap || 1}
                label={t("shop.qty")} decreaseLabel={t("uikit.qtyDecrease")} increaseLabel={t("uikit.qtyIncrease")} />
              <button type="button" className="btn btn-ghost btn-md" onClick={() => shop.removeLine(l.slug, l.mode)}>{t("shop.remove")}</button>
            </li>
          ))}
        </ul>
        <aside className="cart-summary">
          <h2>{t("shop.orderSummary")}</h2>
          <p>{t("shop.subtotal")}: <strong className="ltr-isolate">{formatEGP(totals.subtotalMinor, locale)}</strong></p>
          {totals.savingsMinor > 0 && <p>{t("shop.savings")}: <span className="ltr-isolate">{formatEGP(totals.savingsMinor, locale)}</span></p>}
          <p className="text-muted">{t("shop.shippingNote")}</p>
          {totals.hasProblems && <p className="moq-note" role="alert">! {t("shop.moqWarning")}</p>}
          <Link to="/checkout" className="btn btn-primary btn-lg cart-checkout">{t("shop.checkout")}</Link>
        </aside>
      </div>
    </section>
  );
}
