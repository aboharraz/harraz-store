import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import { PRODUCTS, visibleCategories } from "../../data/catalog.ts";
import { searchProducts } from "../../domain/search/search.ts";
import { ProductListing } from "../../components/commerce/ProductListing.tsx";
import { Breadcrumb } from "../../components/ui/Breadcrumb.jsx";
import { trackEvent } from "../../services/api/events.ts";
import "./SearchResultsPage.css";
// Search header adapted from the owner's "After" reference (2026-12-07):
// white pill container, back arrow, soft filled input, clear (×) button.
// Deliberately omitted: the black SEARCH button (search runs on submit /
// typing) and the camera icon (no visual-search function exists — no
// decorative/dead buttons).
export function SearchResultsPage() {
  const { t } = useLocale();
  const catalog = useCatalogState(); // re-render when the async catalog (API/demo fixture) arrives
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const q = params.get("q") ?? "";
  const [draft, setDraft] = useState<{ q: string; value: string } | null>(null);
  const value = draft && draft.q === q ? draft.value : q;
  const setValue = (v: string) => setDraft({ q, value: v });
  const results = searchProducts(PRODUCTS, visibleCategories(), q);
  // Event tracking: one search event per term+count, only once the
  // catalog has actually loaded (never a fake zero while loading).
  const trackedSearch = useRef("");
  useEffect(() => {
    if (!q.trim() || catalog.source === "api-loading" || catalog.source === "api-error") return;
    const key = `${q}|${results.length}`;
    if (trackedSearch.current === key) return;
    trackedSearch.current = key;
    trackEvent("search", { search_term: q, results_count: results.length });
  }, [q, results.length, catalog.source]);
  return (
    <section className="container page-shell">
      <Breadcrumb ariaLabel={t("uikit.breadcrumb")} items={[{ label: t("nav.home"), to: "/" }, { label: t("pages.searchResults") }]} />
      <form className="search-pill" role="search" onSubmit={(e) => { e.preventDefault(); navigate(`/search?q=${encodeURIComponent(value)}`); }}>
        <button type="button" className="search-pill-back" aria-label={t("shop.back")} onClick={() => navigate(-1)}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
        <div className="search-pill-field">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" className="search-pill-icon"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M20 20l-3.8-3.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          <input type="search" value={value} onChange={(e) => setValue(e.target.value)}
            placeholder={t("nav.search")} aria-label={t("uikit.searchLabel")} />
          {value && (
            <button type="button" className="search-pill-clear" aria-label={t("shop.clearSearch")} onClick={() => setValue("")}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="currentColor" opacity="0.25" /><path d="M9 9l6 6M15 9l-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </button>
          )}
        </div>
      </form>
      <h1 className="visually-hidden">{t("shop.searchTitle")}</h1>
      {q
        ? <ProductListing products={results} showCategory />
        : <p className="text-muted">{t("shop.searchBody")}</p>}
    </section>
  );
}
