import { useMemo, useState } from "react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import { ProductCard } from "./ProductCard.tsx";
import { EmptyState } from "../ui/States.tsx";
import { BRANDS, CATEGORIES, loc, visibleCategories } from "../../data/catalog.ts";
import type { Product } from "../../data/catalog.ts";
import { ChevronDown, LayoutGrid, List, SlidersHorizontal } from "lucide-react";
import { QUALITY_CLASSES, matchesQuality, qualityLabel } from "../../domain/quality/quality.ts";
import "./ProductListing.css";
// Shared listing engine for Shop / Category / Brand / Search pages.
// Filter bar adapted from the owner's "After" reference (2026-12-07):
// a horizontal scrollable row of pill chips — sliders toggle, Sort,
// Category, Brand, Price, Availability — plus a plain results count and
// a grid/list view toggle. Facets exist ONLY for real catalog fields:
// there is deliberately NO Size chip (accessories have no sizes) and no
// Color chip (no colour-variant data in the catalog).
const PRICE_RANGES: { value: string; max: number | null }[] = [
  { value: "", max: null },
  { value: "200", max: 20000 },
  { value: "500", max: 50000 },
  { value: "1000", max: 100000 },
];
export function ProductListing({ products, showFilters = true, showCategory = false }: { products: Product[]; showFilters?: boolean; showCategory?: boolean }) {
  const { locale, t } = useLocale();
  const catalog = useCatalogState();
  const [sort, setSort] = useState("featured");
  const [brand, setBrand] = useState("");
  const [category, setCategory] = useState("");
  const [availability, setAvailability] = useState("");
  const [priceRange, setPriceRange] = useState("");
  const [quality, setQuality] = useState("");
  const [panelOpen, setPanelOpen] = useState(false);
  const [listView, setListView] = useState(false);
  const visible = useMemo(() => {
    const max = PRICE_RANGES.find((r) => r.value === priceRange)?.max ?? null;
    let list = products.filter((p) =>
      (!brand || p.brand === brand) &&
      (!category || p.category === category) &&
      (!availability || (availability === "in" ? (p.stockStatus === "in_stock" || p.stockStatus === "low") : p.stockStatus === "out")) &&
      (max == null || p.priceMinor <= max) && matchesQuality(p.qualityClass, quality));
    if (sort === "price-asc") list = [...list].sort((a, b) => a.priceMinor - b.priceMinor);
    if (sort === "price-desc") list = [...list].sort((a, b) => b.priceMinor - a.priceMinor);
    if (sort === "name") list = [...list].sort((a, b) => a.name[loc(locale)].localeCompare(b.name[loc(locale)]));
    if (sort === "featured") list = [...list].sort((a, b) => Number(b.featured) - Number(a.featured));
    return list;
  }, [products, brand, category, availability, priceRange, quality, sort, locale]);
  const clear = () => { setBrand(""); setCategory(""); setAvailability(""); setPriceRange(""); setQuality(""); setSort("featured"); };
  const chipLabel = (base: string, value: string) => (value ? `${base}: ${value}` : base);
  return (
    <div className="listing-layout">
      {showFilters && (
        <aside className="listing-sidebar" aria-label={t("shop.filters")}>
          {showCategory && (
            <details open>
              <summary>{t("pages.category")}</summary>
              <select className="side-select" value={category} onChange={(e) => setCategory(e.target.value)} aria-label={t("pages.category")}>
                <option value="">{t("shop.viewAll")}</option>
                {visibleCategories().map((c) => <option key={c.slug} value={c.slug}>{c.name[loc(locale)]}</option>)}
              </select>
            </details>
          )}
          <details open>
            <summary>{t("shop.brand")}</summary>
            <select className="side-select" value={brand} onChange={(e) => setBrand(e.target.value)} aria-label={t("shop.brand")}>
              <option value="">{t("shop.viewAll")}</option>
              {BRANDS.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </details>
          <details open>
            <summary>{t("shop.price")}</summary>
            <select className="side-select" value={priceRange} onChange={(e) => setPriceRange(e.target.value)} aria-label={t("shop.price")}>
              <option value="">{t("shop.viewAll")}</option>
              {PRICE_RANGES.filter((r) => r.value).map((r) => <option key={r.value} value={r.value}>≤ {r.value} {locale === "ar" ? "ج.م" : "EGP"}</option>)}
            </select>
          </details>
          <details open>
            <summary>{locale === "en" ? "Quality class" : "تصنيف الجودة"}</summary>
            <select className="side-select" value={quality} onChange={(e) => setQuality(e.target.value)} aria-label={locale === "en" ? "Quality class" : "تصنيف الجودة"}>
              <option value="">{t("shop.viewAll")}</option>
              {QUALITY_CLASSES.map((q) => <option key={q} value={q}>{qualityLabel(q, locale)}</option>)}
            </select>
          </details>
          <details open>
            <summary>{t("shop.availability")}</summary>
            <select className="side-select" value={availability} onChange={(e) => setAvailability(e.target.value)} aria-label={t("shop.availability")}>
              <option value="">{t("shop.viewAll")}</option>
              <option value="in">{t("uikit.inStock")}</option>
              <option value="out">{t("uikit.outOfStock")}</option>
            </select>
          </details>
          <button type="button" className="btn btn-secondary btn-md side-clear" onClick={clear}>{t("shop.clearFilters")}</button>
        </aside>
      )}
    <div className="listing">
      {showFilters && (
        <>
          <div className="chip-row" role="group" aria-label={t("shop.filters")}>
            <button type="button" className={`chip chip-icon${panelOpen ? " chip-active" : ""}`} aria-expanded={panelOpen}
              aria-label={t("shop.filters")} onClick={() => setPanelOpen((o) => !o)}>
<SlidersHorizontal size={16} aria-hidden="true" />
            </button>
            <label className="chip chip-select"><span>{t("shop.sort")}</span>
              <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label={t("shop.sort")}>
                <option value="featured">{t("shop.sortFeatured")}</option>
                <option value="price-asc">{t("shop.sortPriceAsc")}</option>
                <option value="price-desc">{t("shop.sortPriceDesc")}</option>
                <option value="name">{t("shop.sortName")}</option>
              </select><ChevronDown size={14} aria-hidden="true" className="chip-chevron" />
            </label>
            {showCategory && (
              <label className="chip chip-select"><span>{chipLabel(t("pages.category"), category ? CATEGORIES.find((c) => c.slug === category)?.name[loc(locale)] ?? "" : "")}</span>
                <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label={t("pages.category")}>
                  <option value="">{t("shop.viewAll")}</option>
                  {visibleCategories().map((c) => <option key={c.slug} value={c.slug}>{c.name[loc(locale)]}</option>)}
                </select>
              </label>
            )}
            <label className="chip chip-select"><span>{chipLabel(t("shop.brand"), brand)}</span>
              <select value={brand} onChange={(e) => setBrand(e.target.value)} aria-label={t("shop.brand")}>
                <option value="">{t("shop.viewAll")}</option>
                {BRANDS.map((b) => <option key={b} value={b}>{b}</option>)}
              </select><ChevronDown size={14} aria-hidden="true" className="chip-chevron" />
            </label>
            <label className="chip chip-select"><span>{chipLabel(t("shop.price"), priceRange ? `≤ ${priceRange}` : "")}</span>
              <select value={priceRange} onChange={(e) => setPriceRange(e.target.value)} aria-label={t("shop.price")}>
                <option value="">{t("shop.viewAll")}</option>
                {PRICE_RANGES.filter((r) => r.value).map((r) => <option key={r.value} value={r.value}>≤ {r.value} {locale === "ar" ? "ج.م" : "EGP"}</option>)}
              </select><ChevronDown size={14} aria-hidden="true" className="chip-chevron" />
            </label>
            <label className="chip chip-select"><span>{chipLabel(locale === "en" ? "Quality class" : "تصنيف الجودة", quality ? qualityLabel(quality, locale) : "")}</span>
              <select value={quality} onChange={(e) => setQuality(e.target.value)} aria-label={locale === "en" ? "Quality class" : "تصنيف الجودة"}>
                <option value="">{t("shop.viewAll")}</option>
                {QUALITY_CLASSES.map((q) => <option key={q} value={q}>{qualityLabel(q, locale)}</option>)}
              </select><ChevronDown size={14} aria-hidden="true" className="chip-chevron" />
            </label>
            <label className="chip chip-select"><span>{t("shop.availability")}</span>
              <select value={availability} onChange={(e) => setAvailability(e.target.value)} aria-label={t("shop.availability")}>
                <option value="">{t("shop.viewAll")}</option>
                <option value="in">{t("uikit.inStock")}</option>
                <option value="out">{t("uikit.outOfStock")}</option>
              </select><ChevronDown size={14} aria-hidden="true" className="chip-chevron" />
            </label>
          </div>
          {panelOpen && (
            <div className="chip-panel">
              <p className="text-muted">{t("shop.filters")} — {t("shop.availability")}, {t("shop.brand")}, {t("shop.price")}</p>
              <button type="button" className="btn btn-secondary btn-md" onClick={clear}>{t("shop.clearFilters")}</button>
            </div>
          )}
        </>
      )}
      <div className="listing-meta">
        <button type="button" className="chip chip-icon" aria-pressed={listView}
          aria-label={listView ? t("shop.gridView") : t("shop.listView")} onClick={() => setListView((v) => !v)}>
{listView ? <LayoutGrid size={16} aria-hidden="true" /> : <List size={16} aria-hidden="true" />}
        </button>
      </div>
      {visible.length === 0 && catalog.source === "api-loading"
        ? <EmptyState title={t("shop.catalogLoading")} body="" />
        : visible.length === 0 && catalog.source === "api-error"
        ? <EmptyState title={t("shop.catalogError")} body="" actionLabel={t("shop.retry")} onAction={catalog.retry} />
        : visible.length === 0
        ? <EmptyState title={t("shop.noResults")} body={t("shop.noResultsBody")} actionLabel={t("shop.clearFilters")} onAction={clear} />
        : <div className={`product-grid${listView ? " list-view" : ""}`}>{visible.map((p) => <ProductCard key={p.slug} product={p} />)}</div>}
    </div>
    </div>
  );
}
