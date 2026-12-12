import { Link } from "react-router-dom";
import { Heart, Plus, Scale, ShoppingCart, Store } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useShop } from "../../context/ShopContext.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { useToast } from "../feedback/Toast.tsx";
import { formatEGP } from "../../i18n/formatters.js";
import { flyToCart } from "../../utils/flyToCart.ts";
import { discountPercent } from "../../domain/pricing/pricing.ts";
import type { Product } from "../../data/catalog.ts";
import { loc } from "../../data/catalog.ts";
import { CATEGORY_ICONS } from "../brand/categoryIcons.ts";
import "./ProductCard.css";
/* Product card (v6 Dark Tech): slate media area with cyan halo — a
   professional Lucide category icon as the visual while product imagery is
   demo placeholder (real API images render as photos when present) — name
   clamped to two lines, prominent retail price, organised wholesale + MOQ
   strip, real discount/new badges only, clear cyan add button + icon
   wishlist/compare. No invented ratings or sales. Pricing logic untouched. */
export function ProductCard({ product }: { product: Product }) {
  const { locale, t } = useLocale();
  const shop = useShop();
  const { isWholesale } = useAuth();
  const toast = useToast();
  const out = product.stockStatus === "out";
  const pct = discountPercent(product);
  const wished = shop.isWished(product.slug);
  const compared = shop.isCompared(product.slug);
  const Icon = CATEGORY_ICONS[product.category];
  const demoImage = !product.images[0] || product.images[0].includes("demo-images");
  const name = product.name[loc(locale)];
  return (
    <article className={`product-card${out ? " is-out" : ""}`}>
      <div className="product-card-mediawrap">
        <Link to={`/product/${product.slug}`} className="product-card-media" aria-label={name}>
          {demoImage && Icon ? (
            <span className="product-card-iconwrap" aria-hidden="true"><Icon size={64} strokeWidth={1.4} /></span>
          ) : (
            <img src={product.images[0]} alt={name} loading="lazy" width="800" height="800"
              srcSet={`${product.images[0]} 800w`} sizes="(max-width: 430px) 46vw, (max-width: 1023px) 30vw, 300px" />
          )}
        </Link>
        <span className="product-card-badges">
          {pct > 0 && <span className="product-card-off">-{pct}%</span>}
          {product.isNew && <span className="product-card-new">{t("uikit.newTag")}</span>}
        </span>
        <button type="button" className={`product-card-wish${wished ? " active" : ""}`} aria-pressed={wished}
          aria-label={t("shop.wishlistToggle")} onClick={() => shop.toggleWishlist(product.slug)}>
          <Heart size={20} aria-hidden="true" fill={wished ? "currentColor" : "none"} />
        </button>
        {out && <span className="product-card-out">{t("uikit.outOfStock")}</span>}
        <button type="button" className="product-card-quickadd" disabled={out}
          aria-label={`${t("shop.quickAdd")}: ${name}`}
          onClick={(e) => {
            const added = shop.addToCart(product.slug, 1, "retail");
            if (added > 0) flyToCart(e.currentTarget.closest(".product-card")?.querySelector("img") ?? null, e.currentTarget);
            toast.push({ message: added > 0 ? t("uikit.toastOk") : t("shop.stockLimitReached") });
          }}>
          <Plus size={22} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </div>
      <div className="product-card-body">
        <p className="product-card-brand">{product.brand}</p>
        <Link to={`/product/${product.slug}`} className="product-card-name">{name}</Link>
        <p className="product-card-price">
          <strong className="ltr-isolate">{formatEGP(product.priceMinor, locale)}</strong>
          {product.compareAtMinor != null && product.compareAtMinor > product.priceMinor && <s className="text-muted ltr-isolate">{formatEGP(product.compareAtMinor, locale)}</s>}
        </p>
        {isWholesale && product.wholesalePriceMinor != null ? (
          <p className="product-card-wholesale">
            <Store size={15} aria-hidden="true" />
            <span>{t("shop.wholesaleFrom")} <strong className="ltr-isolate">{formatEGP(product.wholesalePriceMinor, locale)}</strong>
            {" · "}{t("shop.moq").replace("{n}", String(product.moq))}</span>
          </p>
        ) : (
          <p className="product-card-wholesale">
            <Store size={15} aria-hidden="true" />
            <Link to="/wholesale/register">{t("shop.wholesaleRegisterInvite")}</Link>
          </p>
        )}
        <p className={`product-card-stock stock-${product.stockStatus}`}>
          <span className="stock-dot" aria-hidden="true" />
          {product.stockStatus === "in_stock" ? t("uikit.inStock") : product.stockStatus === "low" ? t("uikit.lowStock") : product.stockStatus === "unknown" ? t("shop.stockUnknown") : t("uikit.outOfStock")}
        </p>
        <div className="product-card-actions">
          <button type="button" className="btn btn-primary product-card-add" disabled={out}
            aria-label={`${t("shop.addToCart")}: ${name}`}
            onClick={(e) => {
              const added = shop.addToCart(product.slug, 1, "retail");
              if (added > 0) flyToCart(e.currentTarget.closest(".product-card")?.querySelector("img") ?? null, e.currentTarget);
              toast.push({ message: added > 0 ? t("uikit.toastOk") : t("shop.stockLimitReached") });
            }}>
            <ShoppingCart size={18} aria-hidden="true" /> {t("shop.addToCart")}
          </button>
          <button type="button" className={`product-card-compare${compared ? " is-active" : ""}`} aria-pressed={compared}
            aria-label={t("shop.compare")} title={t("shop.compare")}
            onClick={() => shop.toggleCompare(product.slug)}>
            <Scale size={19} aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}
