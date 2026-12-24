import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import { useShop } from "../../context/ShopContext.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { useToast } from "../../components/feedback/Toast.tsx";
import { getProduct, getCategory, productsInCategory, loc } from "../../data/catalog.ts";
import { ImageGallery } from "../../components/ui/ImageGallery.jsx";
import { QuantitySelector } from "../../components/ui/QuantitySelector.tsx";
import { Badge } from "../../components/ui/Badge.jsx";
import { Breadcrumb } from "../../components/ui/Breadcrumb.jsx";
import { ProductCard } from "../../components/commerce/ProductCard.tsx";
import { QualityBadge } from "../../components/commerce/QualityBadge.tsx";
import { normalizeQuality, qualityExplain, qualityHeading, qualityLabel } from "../../domain/quality/quality.ts";
import { cleanLocalizedProductContent } from "../../domain/product/productContent.ts";
import { EmptyState } from "../../components/ui/States.tsx";
import { formatEGP } from "../../i18n/formatters.js";
import { flyToCart } from "../../utils/flyToCart.ts";
import { discountPercent, resolveProductPricing } from "../../domain/pricing/pricing.ts";
import type { PriceMode } from "../../domain/pricing/pricing.ts";
import { ChevronLeft, Heart, ShoppingCart } from "lucide-react";
import { CATEGORY_ICONS } from "../../components/brand/categoryIcons.ts";
import { trackEvent } from "../../services/api/events.ts";
import "./ProductDetailsPage.css";
export function ProductDetailsPage() {
  const { slug } = useParams();
  const catalog = useCatalogState(); // re-render when the async catalog (API/demo fixture) arrives
  const { t, locale } = useLocale();
  const shop = useShop();
  const { isWholesale } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const product = slug ? getProduct(slug) : undefined;
  const [qty, setQty] = useState(1);
  // Sticky purchase bar appears ONLY after the inline actions have
  // scrolled above the viewport — never alongside them (owner report
  // 2026-12-18: two Buy/Add pairs on screen at once).
  const actionsRef = useRef<HTMLDivElement | null>(null);
  const [pastActions, setPastActions] = useState(false);
  const [variantId, setVariantId] = useState<number | null>(null);
  useEffect(() => { if (product) shop.pushRecent(product.slug); setQty(1); setVariantId(null); }, [slug]); // eslint-disable-line
  // Event tracking: product_view once the real product is known.
  useEffect(() => {
    if (product) trackEvent("product_view", { product_id: product.apiId ?? null, category: product.category });
  }, [product?.slug, product?.apiId]); // eslint-disable-line
  useEffect(() => {
    const el = actionsRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => {
      setPastActions(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    }, { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, [product?.slug]);
  // Still loading: honest loading state, never "no results" (FE-09).
  if (!product && catalog.source === "api-loading") return <section className="container page-shell"><EmptyState title={t("shop.catalogLoading")} body="" /></section>;
  if (!product && catalog.source === "api-error") return <section className="container page-shell"><EmptyState title={t("shop.catalogError")} body="" actionLabel={t("shop.retry")} onAction={catalog.retry} /></section>;
  if (!product) return <section className="container page-shell"><EmptyState title={t("shop.noResults")} body={t("shop.noResultsBody")} actionLabel={t("shop.backToShop")} onAction={() => navigate("/shop")} /></section>;
  // Variants (FE-13): real API options, selectable, priced from the
  // variant itself. Default = first variant so a variant product is
  // never silently ordered as the base product.
  const variants = product.variants ?? [];
  const selectedVariant = variants.find((v) => v.id === variantId) ?? variants[0];
  const category = getCategory(product.category);
  const out = product.stockStatus === "out";
  const pct = discountPercent(product);
  // Dual pricing (owner rule, 2026-12-07): the wholesale price applies ONLY
  // when the total quantity of THIS product — what is already in the cart
  // plus the quantity selected here — reaches THIS product's own MOQ.
  // Quantities of other products never count. The applied price is derived
  // from that total, never from a manual mode toggle.
  const cartQtyOfProduct = shop.cart.filter((l) => l.slug === product.slug).reduce((n, l) => n + l.qty, 0);
  const pricing = resolveProductPricing(product, cartQtyOfProduct + qty, isWholesale);
  const unit = selectedVariant
    ? (pricing.unlocked && selectedVariant.wholesalePriceMinor != null ? selectedVariant.wholesalePriceMinor : selectedVariant.priceMinor)
    : pricing.unitMinor;
  const addMode: PriceMode = pricing.unlocked ? "wholesale" : "retail";
  const related = productsInCategory(product.category).filter((p) => p.slug !== slug).slice(0, 4);
  // Defensive cleanup also covers a catalog snapshot cached before
  // this cleanup shipped: no Colors/Warranty/Discount metadata in
  // the description and no duplicated specification rows.
  const content = cleanLocalizedProductContent(product.description, product.specs);
  const description = content.description[loc(locale)];
  const specs = content.specs;
  const brandSlug = product.brand.toLowerCase().replace(/\s+/g, "-");
  const addToCart = (e: { currentTarget: HTMLElement }) => {
    const added = shop.addToCart(product.slug, qty, addMode, selectedVariant?.id);
    if (added > 0) flyToCart(document.querySelector(".product-gallery-card img"), e.currentTarget);
    toast.push({ message: added > 0 ? t("uikit.toastOk") : t("shop.stockLimitReached") });
  };
  const buyNow = () => {
    // Immediate purchase of THIS product within the existing checkout
    // architecture: ensure the line is in the cart (same add path, same
    // pricing), then go straight to checkout. No parallel checkout, no
    // order is created until the customer submits the checkout form.
    shop.addToCart(product.slug, qty, addMode, selectedVariant?.id);
    navigate("/checkout");
  };
  return (
    <section className="container page-shell product-page">
      <Breadcrumb ariaLabel={t("uikit.breadcrumb")} items={[{ label: t("nav.home"), to: "/" }, ...(category ? [{ label: category.name[loc(locale)], to: `/category/${category.slug}` }] : []), { label: product.name[loc(locale)] }]} />
      <div className="product-layout">
        <div className="product-gallery-card">
          {product.images.every((src) => src.includes("demo-images")) ? (
            <div className="product-gallery-icon" role="img" aria-label={product.name[loc(locale)]}>
              {(() => { const Icon = CATEGORY_ICONS[product.category]; return Icon ? <span className="product-gallery-iconwrap"><Icon size={84} strokeWidth={1.2} aria-hidden="true" /></span> : null; })()}
              <span className="gallery-dots" aria-hidden="true"><i className="active" /><i /><i /></span>
            </div>
          ) : (
          <ImageGallery images={product.images.map((src, i) => ({ src, alt: `${product.name[loc(locale)]} ${i + 1}` }))}
            labels={{ mainLabel: t("uikit.galleryMain"), openViewer: t("uikit.openViewer"), zoomIn: t("uikit.zoomIn"), zoomOut: t("uikit.zoomOut"), thumbsLabel: t("uikit.thumbs"), viewImage: t("uikit.viewImage"), viewerTitle: t("uikit.viewerTitle"), close: t("uikit.close"), previous: t("uikit.previous"), next: t("uikit.next") }} />
          )}
          <button type="button" className="gallery-float-btn gallery-float-back" aria-label={t("shop.back")} onClick={() => navigate(-1)}>
<ChevronLeft size={20} aria-hidden="true" />
          </button>
          <button type="button" className={`gallery-float-btn gallery-float-wish${shop.isWished(product.slug) ? " active" : ""}`} aria-pressed={shop.isWished(product.slug)}
            aria-label={t("shop.wishlistToggle")} onClick={() => shop.toggleWishlist(product.slug)}>
<Heart size={18} aria-hidden="true" fill={shop.isWished(product.slug) ? "currentColor" : "none"} />
          </button>
          <p className="gallery-illustrative-note">{locale === "en" ? "Illustrative product images" : "صور توضيحية للمنتج"}</p>
        </div>
        <div className="product-info">
          <h1>{product.name[loc(locale)]}</h1>
          <p className="text-muted product-subtitle"><Link to={`/brand/${brandSlug}`}>{product.brand}</Link>{category && <> · <Link to={`/category/${category.slug}`}>{category.name[loc(locale)]}</Link></>}</p>
          <div className="product-badges">
            {product.stockStatus === "in_stock" && <Badge tone="success">✓ {t("uikit.inStock")}</Badge>}
            {product.stockStatus === "low" && <Badge tone="warning">! {t("uikit.lowStock")}</Badge>}
            {out && <Badge tone="error">✕ {t("uikit.outOfStock")}</Badge>}
            {product.stockStatus === "unknown" && <Badge>{t("shop.stockUnknown")}</Badge>}
            {pct > 0 && <Badge>{t("shop.off").replace("{n}", String(pct))}</Badge>}
          </div>
          <p className="product-price"><strong className="ltr-isolate">{formatEGP(unit, locale)}</strong>
            {product.compareAtMinor != null && product.compareAtMinor > product.priceMinor && pricing.appliedMode === "retail" && <s className="text-muted ltr-isolate">{formatEGP(product.compareAtMinor, locale)}</s>}
            {pricing.unlocked && <Badge>{t("shop.lineWholesale")}</Badge>}
</p>
          {/* Wholesale accounts get the dual-price explanation. Retail
              shoppers already see the price above, so repeating it in
              a second block only made the page feel duplicated. */}
          {isWholesale && product.wholesalePriceMinor != null && (
          <section className="info-block">
            <h2 className="info-block-title">{t("shop.pricingTitle")}</h2>
            <table className="spec-table info-table"><tbody>
              <tr><th scope="row">{t("shop.retail")}</th><td><strong className="ltr-isolate">{formatEGP(selectedVariant?.priceMinor ?? product.priceMinor, locale)}</strong></td></tr>
              <tr><th scope="row">{t("shop.wholesaleMode")}</th><td><strong className="ltr-isolate">{formatEGP(selectedVariant?.wholesalePriceMinor ?? product.wholesalePriceMinor, locale)}</strong></td></tr>
              <tr><th scope="row">{locale === "en" ? "Minimum quantity" : "الحد الأدنى"}</th><td>{t("shop.wholesaleAtQty").replace("{n}", String(product.moq))}</td></tr>
            </tbody></table>
            {pricing.unlocked
              ? <p className="moq-note ok" role="status">✓ {t("shop.moqOk").replace("{n}", String(product.moq))}</p>
              : <p className="moq-note" role="status">{t("shop.piecesToUnlock").replace("{n}", String(pricing.remainingToUnlock))}{cartQtyOfProduct > 0 && <> {t("shop.countingCartQty").replace("{n}", String(cartQtyOfProduct))}</>}</p>}
          </section>
          )}
          {variants.length > 0 && (
            <div className="variant-picker" role="radiogroup" aria-label={t("shop.chooseVariant")}>
              <p className="variant-picker-title">{t("shop.variant")}{selectedVariant ? `: ${selectedVariant.name}` : ""}</p>
              <div className="variant-options">
                {variants.map((v) => (
                  <button key={v.id} type="button" role="radio" aria-checked={selectedVariant?.id === v.id}
                    className={`btn btn-md ${selectedVariant?.id === v.id ? "btn-primary" : "btn-secondary"}`}
                    onClick={() => setVariantId(v.id)}>
                    {v.name} — <span className="ltr-isolate">{formatEGP(pricing.unlocked && v.wholesalePriceMinor != null ? v.wholesalePriceMinor : v.priceMinor, locale)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <QuantitySelector value={qty} onChange={setQty} min={1} max={product.stockCap == null ? 1000 : Math.max(1, product.stockCap - cartQtyOfProduct)} disabled={out}
            label={t("shop.qty")} decreaseLabel={t("uikit.qtyDecrease")} increaseLabel={t("uikit.qtyIncrease")} />
          <div className="product-actions" ref={actionsRef}>
            <button type="button" className="btn btn-primary btn-lg" disabled={out} onClick={addToCart}>{t("shop.addToCart")}</button>
            <button type="button" className="btn btn-secondary btn-lg" disabled={out} onClick={buyNow}>{t("shop.buyNow")}</button>
            <button type="button" className="btn btn-secondary btn-lg" aria-pressed={shop.isWished(product.slug)} onClick={() => shop.toggleWishlist(product.slug)}>{t("nav.wishlist")}</button>
            <button type="button" className="btn btn-secondary btn-lg" aria-pressed={shop.isCompared(product.slug)} onClick={() => shop.toggleCompare(product.slug)}>{t("shop.compare")}</button>
            {shop.compare.length > 0 && <Link to="/compare" className="btn btn-ghost btn-lg">{t("pages.compare")} ({shop.compare.length})</Link>}
          </div>
          {/* All product information in structured tables inside cards
              (owner order 2026-12-18) — same for every product. */}
          {description && <section className="info-block product-description-block">
            <h2 className="info-block-title">{t("shop.desc")}</h2>
            <table className="spec-table info-table"><tbody>
              {description.split("\n").filter((line) => line.trim()).map((line, i) => (
                <tr key={i}><th scope="row">{locale === "en" ? `Detail ${i + 1}` : `تفصيلة ${i + 1}`}</th><td>{line}</td></tr>
              ))}
            </tbody></table>
          </section>}
          {specs.length > 0 && <section className="info-block">
            <h2 className="info-block-title">{t("shop.specs")}</h2>
            <table className="spec-table info-table"><tbody>{specs.map((spec, i) => <tr key={`${spec.k.en}-${i}`}><th scope="row">{spec.k[loc(locale)]}</th><td>{spec.v[loc(locale)]}</td></tr>)}</tbody></table>
          </section>}
          <section className="info-block quality-warranty-block">
            <h2 className="info-block-title">{locale === "en" ? "Quality classification & warranty" : "تصنيف الجودة والضمان"}</h2>
            <table className="spec-table info-table"><tbody>
              {/* Customer quality levels only (MID/HIGH). BELOW_RANGE
                  and UNCLASSIFIED render no classification line —
                  they are internal/filter states, not a third
                  customer quality tier (Ahmed, 2026-12-24). */}
              {(normalizeQuality(product.qualityClass) === "MID"
                || normalizeQuality(product.qualityClass) === "HIGH") && (<>
              <tr><th scope="row">{qualityHeading(locale)}</th>
                <td><QualityBadge qualityClass={product.qualityClass} /></td></tr>
              <tr><th scope="row">{locale === "en" ? "What it means" : "معناه إيه"}</th>
                <td>{qualityLabel(product.qualityClass, locale)} — {qualityExplain(product.qualityClass, locale)}{" "}
                  <Link to="/quality">{locale === "en" ? "What do the quality levels mean?" : "يعني إيه كل مستوى جودة؟"}</Link></td></tr>
              </>)}
              <tr><th scope="row">{locale === "en" ? "Warranty" : "الضمان"}</th>
                <td className="quality-warranty-line">{locale === "en" ? "2-year warranty against manufacturing defects" : "ضمان سنتين ضد عيوب الصناعة"}</td></tr>
              {product.supplierCode && (
              <tr><th scope="row">{locale === "en" ? "Supplier code" : "رمز الشركة"}</th>
                <td className="ltr-isolate">{product.supplierCode}</td></tr>
              )}
            </tbody></table>
          </section>
          <section className="info-block shipping-block">
            <h2 className="info-block-title">{t("shop.deliveryTitle")}</h2>
            <table className="spec-table info-table"><tbody>
              <tr><th scope="row">{locale === "en" ? "Shipping fee" : "رسوم الشحن"}</th><td>{t("shop.deliveryNote")}</td></tr>
              <tr><th scope="row">{locale === "en" ? "Shared shipping" : "الشحن بالمشاركة"}</th><td>{t("shop.shippingShareNote").replace(/^[^:：]+[:：]\s*/, "")}</td></tr>
              <tr><th scope="row">{locale === "en" ? "Shipping days" : "مواعيد الشحن"}</th><td>{t("shop.shippingDaysNote").replace(/^[^:：]+[:：]\s*/, "")}</td></tr>
            </tbody></table>
          </section>
        </div>
      </div>
      {related.length > 0 && <section className="related-section">
        <h2 className="related-title">{t("shop.related")}</h2>
        <div className="product-grid">{related.map((p) => <ProductCard key={p.slug} product={p} />)}</div>
      </section>}
      {/* Sticky purchase bar (mobile, "After" reference) — owner decision
          2026-12-07: TWO buttons, Buy Now + Add to Cart, instead of one.
          Top row: cart target (fly-to-cart destination) + total price.
          Bottom row: the two actions side by side. Replaces the frosted
          bottom nav on product pages (StoreLayout hides it here) so the
          two never overlap. No size selector exists — accessories have
          no sizes. */}
      <div className={`purchase-bar${pastActions ? " purchase-bar-visible" : ""}`} aria-hidden={!pastActions}>
        <div className="purchase-bar-top">
          <Link to="/cart" className="purchase-bar-cart" data-cart-target tabIndex={pastActions ? 0 : -1} aria-label={t("nav.cart")}>
<ShoppingCart size={20} aria-hidden="true" />
            {shop.cartCount > 0 && <span className="purchase-bar-badge ltr-isolate" data-cart-badge>{shop.cartCount}</span>}
          </Link>
          <p className="purchase-bar-price"><strong className="ltr-isolate">{formatEGP(unit * qty, locale)}</strong>
            {product.compareAtMinor != null && product.compareAtMinor > product.priceMinor && pricing.appliedMode === "retail" && <s className="text-muted ltr-isolate">{formatEGP(product.compareAtMinor * qty, locale)}</s>}</p>
          {pricing.unlocked && <Badge>{t("shop.lineWholesale")}</Badge>}
        </div>
        <div className="purchase-bar-actions">
          <button type="button" className="btn btn-secondary btn-lg purchase-bar-btn" disabled={out} tabIndex={pastActions ? 0 : -1} onClick={addToCart}>{t("shop.addToCart")}</button>
          <button type="button" className="btn btn-primary btn-lg purchase-bar-btn" disabled={out} tabIndex={pastActions ? 0 : -1} onClick={buyNow}>{t("shop.buyNow")}</button>
        </div>
      </div>
    </section>
  );
}
