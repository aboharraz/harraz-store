import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { storageGet, storageSet } from "../utils/storage.js";
import { getProduct } from "../data/catalog.ts";
import type { PriceMode } from "../domain/pricing/pricing.ts";
import { sanitizeCart, sanitizeSlugList, addableQty, MAX_LINE_QTY } from "../domain/cart/cartValidation.ts";
import { trackEvent } from "../services/api/events.ts";
export interface CartLine { slug: string; qty: number; mode: PriceMode; variantId?: number }
interface ShopContextValue {
  cart: CartLine[]; wishlist: string[]; compare: string[]; recentlyViewed: string[]; cartCount: number;
  /** Returns how many were actually added (0 at stock cap — FE-14). */
  addToCart: (slug: string, qty?: number, mode?: PriceMode, variantId?: number) => number;
  setLineQty: (slug: string, mode: PriceMode, qty: number, variantId?: number) => void;
  removeLine: (slug: string, mode: PriceMode, variantId?: number) => void;
  clearCart: () => void;
  toggleWishlist: (slug: string) => void; toggleCompare: (slug: string) => void; pushRecent: (slug: string) => void;
  isWished: (slug: string) => boolean; isCompared: (slug: string) => boolean;
}
// Cart / wishlist / compare / recently-viewed live ONLY in the allow-listed
// localStorage keys (src/utils/storage.js). No operational or sensitive data.
// FE-13: persisted data is shape-validated/sanitized on load and in every
// mutator; persistence runs in effects, never inside state updaters.
const ShopContext = createContext<ShopContextValue | null>(null);
const capFor = (slug: string): number | null | undefined => {
  const p = getProduct(slug);
  return p ? p.stockCap : undefined; // undefined = not in current catalog (may still be loading)
};
const loadCart = (): CartLine[] => sanitizeCart(storageGet("harraz.cart"), capFor, true);
const loadList = (key: string, max = 100): string[] => sanitizeSlugList(storageGet(key), max);

export function ShopProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<CartLine[]>(loadCart);
  const [wishlist, setWishlist] = useState<string[]>(() => loadList("harraz.wishlist"));
  const [compare, setCompare] = useState<string[]>(() => loadList("harraz.compare", 3));
  const [recentlyViewed, setRecentlyViewed] = useState<string[]>(() => loadList("harraz.recentlyViewed", 8));
  const cartRef = useRef(cart);
  useEffect(() => { cartRef.current = cart; }, [cart]);

  useEffect(() => { storageSet("harraz.cart", cart); }, [cart]);
  useEffect(() => { storageSet("harraz.wishlist", wishlist); }, [wishlist]);
  useEffect(() => { storageSet("harraz.compare", compare); }, [compare]);
  useEffect(() => { storageSet("harraz.recentlyViewed", recentlyViewed); }, [recentlyViewed]);

  // FE-15: keep tabs in sync instead of last-writer-wins.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === "harraz.cart") setCart(loadCart());
      else if (e.key === "harraz.wishlist") setWishlist(loadList("harraz.wishlist"));
      else if (e.key === "harraz.compare") setCompare(loadList("harraz.compare", 3));
      else if (e.key === "harraz.recentlyViewed") setRecentlyViewed(loadList("harraz.recentlyViewed", 8));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const addToCart = useCallback((slug: string, qty = 1, mode: PriceMode = "retail", variantId?: number): number => {
    const product = getProduct(slug);
    if (!product || product.stockStatus === "out") return 0;
    const added = addableQty(cartRef.current, slug, qty, product.stockCap);
    if (added < 1) return 0;
    trackEvent("add_to_cart", { product_id: product.apiId ?? null, category: product.category });
    setCart((prev) => {
      const i = prev.findIndex((l) => l.slug === slug && l.mode === mode && (l.variantId ?? null) === (variantId ?? null));
      return i >= 0
        ? prev.map((l, j) => (j === i ? { ...l, qty: l.qty + added } : l))
        : [...prev, { slug, qty: added, mode, ...(variantId != null ? { variantId } : {}) }];
    });
    return added;
  }, []);
  const setLineQty = useCallback((slug: string, mode: PriceMode, qty: number, variantId?: number) => {
    if (!Number.isFinite(qty)) return;
    setCart((prev) => {
      const product = getProduct(slug);
      const cap = product ? product.stockCap : null;
      const others = prev.filter((l) => l.slug === slug && !(l.mode === mode && (l.variantId ?? null) === (variantId ?? null))).reduce((n, l) => n + l.qty, 0);
      const limit = cap == null ? MAX_LINE_QTY : Math.max(0, Math.floor(cap));
      const clamped = Math.max(1, Math.min(Math.floor(qty), Math.max(1, limit - others)));
      return prev.map((l) => (l.slug === slug && l.mode === mode && (l.variantId ?? null) === (variantId ?? null) ? { ...l, qty: clamped } : l));
    });
  }, []);
  const removeLine = useCallback((slug: string, mode: PriceMode, variantId?: number) => {
    setCart((prev) => prev.filter((l) => !(l.slug === slug && l.mode === mode && (l.variantId ?? null) === (variantId ?? null))));
  }, []);
  const clearCart = useCallback(() => setCart([]), []);
  const toggleWishlist = useCallback((slug: string) => {
    setWishlist((prev) => (prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug].slice(-100)));
  }, []);
  const toggleCompare = useCallback((slug: string) => {
    setCompare((prev) => (prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev.slice(-2), slug]));
  }, []);
  const pushRecent = useCallback((slug: string) => {
    setRecentlyViewed((prev) => [slug, ...prev.filter((s) => s !== slug)].slice(0, 8));
  }, []);

  const value = useMemo(() => ({
    cart, wishlist, compare, recentlyViewed,
    cartCount: cart.reduce((n, l) => n + l.qty, 0),
    addToCart, setLineQty, removeLine, clearCart, toggleWishlist, toggleCompare, pushRecent,
    isWished: (slug: string) => wishlist.includes(slug), isCompared: (slug: string) => compare.includes(slug),
  }), [cart, wishlist, compare, recentlyViewed, addToCart, setLineQty, removeLine, clearCart, toggleWishlist, toggleCompare, pushRecent]);
  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}
export function useShop() {
  const ctx = useContext(ShopContext);
  if (!ctx) throw new Error("useShop must be used within ShopProvider");
  return ctx;
}
