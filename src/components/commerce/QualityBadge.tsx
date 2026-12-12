import { Link } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import {
  normalizeQuality, qualityExplain, qualityLabel,
} from "../../domain/quality/quality.ts";
import "./QualityBadge.css";

/* Quality badge (2026-12-13): silver-on-obsidian pill, centered text,
   explanation as tooltip (title) + aria-label, links to /quality.
   Every product shows its honest class — including «غير موثق» — so
   nothing silently implies “original”. */
export function QualityBadge(
  { qualityClass, link = true }: { qualityClass?: unknown; link?: boolean },
) {
  const { locale } = useLocale();
  const code = normalizeQuality(qualityClass);
  const label = qualityLabel(code, locale);
  const explain = qualityExplain(code, locale);
  const heading = locale === "en" ? "Quality class" : "تصنيف الجودة";
  const content = (
    <>
      <ShieldCheck size={13} aria-hidden="true" />
      <span>{heading}: {label}</span>
    </>
  );
  const className = `quality-badge quality-${code.toLowerCase().replace("_", "-")}`;
  if (!link) {
    return (
      <span className={className} title={explain}
        aria-label={`${heading}: ${label}. ${explain}`}>
        {content}
      </span>
    );
  }
  return (
    <Link to="/quality" className={className} title={explain}
      aria-label={`${heading}: ${label}. ${explain}`}>
      {content}
    </Link>
  );
}
