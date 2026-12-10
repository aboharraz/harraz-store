import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
export interface LocaleValue { locale: string; direction: string; setLocale: (locale: string) => void; toggleLocale: () => void; t: (key: string) => string }
import { getDirection, getInitialLocale, translate, LOCALE_STORAGE_KEY } from "../i18n/i18n.js";

const LocaleContext = createContext<LocaleValue | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState(getInitialLocale);
  const direction = getDirection(locale);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = direction;
    try { window.localStorage.setItem(LOCALE_STORAGE_KEY, locale); } catch { /* ignore */ }
  }, [locale, direction]);

  const value = useMemo(() => ({
    locale, direction,
    setLocale,
    toggleLocale: () => setLocale((l: string) => (l === "ar" ? "en" : "ar")),
    t: (key: string) => translate(locale, key),
  }), [locale, direction]);
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}
export function useLocale() {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error("useLocale must be used within LocaleProvider");
  return ctx;
}
