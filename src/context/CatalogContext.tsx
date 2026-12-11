import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { catalogSource, loadDemoCatalog, subscribeCatalog } from "../data/catalog.ts";
import type { CatalogSource } from "../data/catalog.ts";

export interface CatalogState { source: CatalogSource; retry: () => void }
// Honest default: no provider means no catalog — never claim demo data.
const CatalogContext = createContext<CatalogState>({ source: "api-empty", retry: () => {} });

/** Catalog provider (Phase 6B). AppProviders owns the API load and
 *  passes { source, retry }; this wrapper additionally:
 *  - kicks off the gated demo-fixture load (dev / VITE_DEMO_CATALOG
 *    only — a no-op, and bundle-excluded, in production), and
 *  - re-renders with a fresh context value whenever the runtime
 *    catalog store changes (setCatalogData), so consumers reading
 *    PRODUCTS/CATEGORIES live bindings see async arrival — demo
 *    fixture or API — without remounting the app subtree (FE-11). */
export function CatalogProvider({ value, children }: { value: CatalogState; children: ReactNode }) {
  const [, setCatalogVersion] = useState(0);
  useEffect(() => subscribeCatalog(() => setCatalogVersion((v) => v + 1)), []);
  useEffect(() => { void loadDemoCatalog(); }, []);
  // A failed demo-fixture load flips the store to api-error while
  // AppProviders still reports "demo" — surface the honest error
  // (with retry) instead of a labelled-but-empty demo store.
  const source: CatalogSource = value.source === "demo" && catalogSource === "api-error" ? "api-error" : value.source;
  const retry = () => { value.retry(); void loadDemoCatalog(); };
  return <CatalogContext.Provider value={{ source, retry }}>{children}</CatalogContext.Provider>;
}

export function useCatalogState(): CatalogState { return useContext(CatalogContext); }
