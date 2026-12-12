import { Globe } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
export function LanguageToggle() {
  const { toggleLocale, t, locale } = useLocale();
  return (
    <button type="button" className="language-toggle" onClick={toggleLocale} aria-label={t("a11y.changeLanguage")}>
      <Globe size={16} aria-hidden="true" />
      <span>{locale === "ar" ? "EN" : "عربي"}</span>
    </button>
  );
}
