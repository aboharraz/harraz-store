import { Link } from "react-router-dom";
import { useLocale } from "../context/LocaleContext.tsx";
import "../components/ui/PageShell.css";
export function NotFoundPage() {
  const { t } = useLocale();
  return (
    <section className="container page-shell">
      <h1>{t("pages.notFound")}</h1>
      <p className="text-muted page-shell-note">{t("notFound.body")}</p>
      <Link to="/" className="btn-primary" style={{ display: "inline-flex", alignItems: "center", marginTop: "16px" }}>{t("notFound.cta")}</Link>
    </section>
  );
}
