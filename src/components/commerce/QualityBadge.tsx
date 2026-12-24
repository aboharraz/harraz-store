import { Link } from "react-router-dom";
import { Tags } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import {
  normalizeQuality, qualityExplain, qualityHeading, qualityLabel,
} from "../../domain/quality/quality.ts";
import "./QualityBadge.css";

/* Quality badge: shown on the product page only — NEVER on product
   cards. Only the two customer quality levels render (MID/HIGH);
   BELOW_RANGE and UNCLASSIFIED are internal/filter states and
   render nothing here (Ahmed, 2026-12-24). */
export function QualityBadge(
  { qualityClass, link = true }: { qualityClass?: unknown; link?: boolean },
) {
  const { locale } = useLocale();
  const code = normalizeQuality(qualityClass);
  if (code !== "MID" && code !== "HIGH") return null;
  const label = qualityLabel(code, locale);
  const explain = qualityExplain(code, locale);
  const heading = qualityHeading(locale);
  const content = (
    <>
      <Tags size={13} aria-hidden="true" />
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
