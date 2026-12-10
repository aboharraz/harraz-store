import ar from "./locales/ar.json";
import en from "./locales/en.json";
import { appConfig } from "../config/app.config.js";

export const dictionaries = { ar, en };
export const LOCALE_STORAGE_KEY = "harraz.locale";

export function getDirection(locale) { return locale === "ar" ? "rtl" : "ltr"; }

export function getInitialLocale() {
  try {
    const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved && appConfig.supportedLocales.includes(saved)) return saved;
  } catch { /* storage unavailable — fall through to default */ }
  return appConfig.defaultLocale;
}

export function translate(locale, key) {
  const parts = key.split(".");
  let node = dictionaries[locale];
  for (const part of parts) node = node?.[part];
  if (typeof node === "string") return node;
  let fallback = dictionaries[appConfig.defaultLocale];
  for (const part of parts) fallback = fallback?.[part];
  return typeof fallback === "string" ? fallback : key;
}
