import { Link } from "react-router-dom";
import { Tags } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import {
  normalizeQuality, qualityExplain, qualityHeading, qualityLabel,
} from "../../domain/quality/quality.ts";
import "./QualityBadge.css";

/* Price-segment badge (2026-12-24): shown on the product page and in
   admin only — NEVER on product cards. UNCLASSIFIED renders nothing
   (absence of data is not a segment). The label is a purchase-price
   range, not a quality claim; the honest explanation rides along as
   tooltip + aria-label and links to /quality. */
export function QualityBadge(
  { qualityClass, link = true }: { qualityClass?: unknown; link?: boolean },
) {
  const { locale } = useLocale();
  const code = normalizeQuality(qualityClass);
  if (code === "UNCLASSIFIED") return null;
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
