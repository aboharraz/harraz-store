import { useCallback, useEffect, useState } from "react";
import { LocaleProvider } from "./LocaleContext.tsx";
import { AuthProvider } from "./AuthContext.tsx";
import { ToastProvider } from "../components/feedback/Toast.tsx";
import { ShopProvider } from "./ShopContext.tsx";
import { CatalogProvider } from "./CatalogContext.tsx";
import { apiEnabled, demoFallbackInApiMode } from "../services/api/client.ts";
import { loadCatalogFromApi } from "../services/api/catalogApi.ts";
import { setCatalogData, catalogSource } from "../data/catalog.ts";
// FE-11/CT-01: catalog arrival updates context state — the app subtree
// is NEVER remounted (no key={catalogVersion}), so checkout form state,
// scroll position and the hero timeline survive. In API mode the store
// starts empty/loading (catalog.ts); demo data appears only when no API
// is configured or VITE_DEMO_CATALOG=true explicitly opts in, labelled.
export function AppProviders({ children }) {
  const [source, setSource] = useState(catalogSource);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  // Wholesale prices are session-scoped (2026-12-12): reload the
  // catalog (bypassing the anon snapshot) whenever auth changes.
  useEffect(() => {
    const onAuth = () => setAttempt((a) => a + 1);
    window.addEventListener("harraz:auth-changed", onAuth);
    return () => window.removeEventListener("harraz:auth-changed", onAuth);
  }, []);
  useEffect(() => {
    if (!apiEnabled) return;
    let cancelled = false;
    if (!demoFallbackInApiMode) { setCatalogData([], [], "api-loading"); setSource("api-loading"); }
    loadCatalogFromApi(attempt > 0, ({ products, categories }) => {
      // Stale-while-revalidate: render the cached public catalog
      // instantly; the fresh fetch below replaces it when it lands.
      if (cancelled || products.length === 0) return;
      setCatalogData(products, categories, "api"); setSource("api");
    })
      .then(({ products, categories }) => {
        if (cancelled) return;
        if (products.length > 0) { setCatalogData(products, categories, "api"); setSource("api"); }
        else if (demoFallbackInApiMode) { setSource("demo"); }
        else { setCatalogData([], categories, "api-empty"); setSource("api-empty"); }
      })
      .catch((err) => {
        console.error("API catalog load failed.", err);
        if (cancelled) return;
        if (demoFallbackInApiMode) setSource("demo");
        else { setCatalogData([], [], "api-error"); setSource("api-error"); }
      });
    return () => { cancelled = true; };
  }, [attempt]);
  return (
    <LocaleProvider><AuthProvider><ToastProvider><ShopProvider>
      <CatalogProvider value={{ source, retry }}>{children}</CatalogProvider>
    </ShopProvider></ToastProvider></AuthProvider></LocaleProvider>
  );
}
