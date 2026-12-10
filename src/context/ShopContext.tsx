import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { storageGet, storageSet } from "../utils/storage.js";
import { getProduct } from "../data/catalog.ts";
import type { PriceMode } from "../domain/pricing/pricing.ts";
export interface CartLine { slug: string; qty: number; mode: PriceMode }
interface ShopContextValue {
  cart: CartLine[]; wishlist: string[]; compare: string[]; recentlyViewed: string[]; cartCount: number;
  addToCart: (slug: string, qty?: number, mode?: PriceMode) => void;
  setLineQty: (slug: string, mode: PriceMode, qty: number) => void;
  removeLine: (slug: string, mode: PriceMode) => void;
  clearCart: () => void;
  toggleWishlist: (slug: string) => void; toggleCompare: (slug: string) => void; pushRecent: (slug: string) => void;
  isWished: (slug: string) => boolean; isCompared: (slug: string) => boolean;
}
// Cart / wishlist / compare / recently-viewed live ONLY in the allow-listed
// localStorage keys (src/utils/storage.js). No operational or sensitive data.
const ShopContext = createContext<ShopContextValue | null>(null);
const load = <T,>(key: string, fallback: T): T => (storageGet(key) as T | null) ?? fallback;

export function ShopProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<CartLine[]>(() => load("harraz.cart", []));       // [{slug, qty, mode}]
  const [wishlist, setWishlist] = useState<string[]>(() => load("harraz.wishlist", [])); // [slug]
  const [compare, setCompare] = useState<string[]>(() => load("harraz.compare", []));
  const [recentlyViewed, setRecentlyViewed] = useState<string[]>(() => load("harraz.recentlyViewed", []));

  const persistCart = (next: CartLine[]) => { setCart(next); storageSet("harraz.cart", next); };
  const addToCart = useCallback((slug: string, qty = 1, mode: PriceMode = "retail") => {
    setCart((prev) => {
      const i = prev.findIndex((l) => l.slug === slug && l.mode === mode);
      const cap = getProduct(slug)?.stockCap ?? qty;
      const next = i >= 0 ? prev.map((l, j) => (j === i ? { ...l, qty: Math.min(cap, l.qty + qty) } : l)) : [...prev, { slug, qty: Math.min(cap, qty), mode }];
      storageSet("harraz.cart", next); return next;
    });
  }, []);
  const setLineQty = useCallback((slug: string, mode: PriceMode, qty: number) => {
    setCart((prev) => { const next = prev.map((l) => (l.slug === slug && l.mode === mode ? { ...l, qty } : l)); storageSet("harraz.cart", next); return next; });
  }, []);
  const removeLine = useCallback((slug: string, mode: PriceMode) => {
    setCart((prev) => { const next = prev.filter((l) => !(l.slug === slug && l.mode === mode)); storageSet("harraz.cart", next); return next; });
  }, []);
  const clearCart = useCallback(() => persistCart([]), []);
  const toggleWishlist = useCallback((slug: string) => {
    setWishlist((prev) => { const next = prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]; storageSet("harraz.wishlist", next); return next; });
  }, []);
  const toggleCompare = useCallback((slug: string) => {
    setCompare((prev) => { const next = prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev.slice(-2), slug]; storageSet("harraz.compare", next); return next; });
  }, []);
  const pushRecent = useCallback((slug: string) => {
    setRecentlyViewed((prev) => { const next = [slug, ...prev.filter((s) => s !== slug)].slice(0, 8); storageSet("harraz.recentlyViewed", next); return next; });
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
