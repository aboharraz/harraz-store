import { useLocale } from "../../context/LocaleContext.tsx";
import "./PageShell.css";
// Phase 1a route shell: translated title + phase note. Real content lands in
// each page's dedicated phase; this guarantees every route renders in ar/en.
export function PageShell({ titleKey, children, hidePhaseNote = false }) {
  const { t } = useLocale();
  return (
    <section className="container page-shell">
      <h1>{t(titleKey)}</h1>
      {!hidePhaseNote && <p className="text-muted page-shell-note">{t("shell.phaseNote")}</p>}
      {children}
    </section>
  );
}
