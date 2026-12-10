import { useEffect, useState } from "react";
import { LocaleProvider } from "./LocaleContext.tsx";
import { ToastProvider } from "../components/feedback/Toast.tsx";
import { ShopProvider } from "./ShopContext.jsx";
import { apiEnabled, demoFallbackInApiMode } from "../services/api/client.ts";
import { loadCatalogFromApi } from "../services/api/catalogApi.ts";
import { setCatalogData } from "../data/catalog.ts";
// Locale + Toast (Phase 1a/1b) + Shop state (cart/wishlist/compare/recently-viewed,
// allow-listed localStorage only — see ShopContext).
//
// Phase 2 catalog bootstrap: when VITE_API_BASE_URL is configured, the
// REAL Django catalog replaces the demo data before first render where
// possible; if the API holds no products, the catalog becomes empty
// (honest empty states) unless VITE_DEMO_CATALOG=true explicitly opts
// into the labelled demo fallback. If the API is unreachable, the demo
// catalog stays ONLY as a labelled offline fallback and the failure is
// logged — it is never presented as real inventory (demo banner shows).
export function AppProviders({ children }) {
  const [catalogVersion, setCatalogVersion] = useState(0);
  useEffect(() => {
    if (!apiEnabled) return;
    let cancelled = false;
    loadCatalogFromApi()
      .then(({ products, categories }) => {
        if (cancelled) return;
        if (products.length > 0) setCatalogData(products, categories, "api");
        else if (!demoFallbackInApiMode) setCatalogData([], [], "api-empty");
        // else: API empty + explicit demo opt-in → demo data stays, labelled demo.
        setCatalogVersion((v) => v + 1);
      })
      .catch((err) => { console.error("API catalog load failed; demo fallback remains labelled as demo.", err); });
    return () => { cancelled = true; };
  }, []);
  return <LocaleProvider><ToastProvider><ShopProvider><div key={catalogVersion} style={{ display: "contents" }}>{children}</div></ShopProvider></ToastProvider></LocaleProvider>;
}
