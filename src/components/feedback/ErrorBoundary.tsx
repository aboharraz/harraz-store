import { Component } from "react";
import type { ReactNode } from "react";
import { useLocale } from "../../context/LocaleContext.tsx";

// FE-10: top-level + per-route error boundary with ar/en fallback.
// A render throw shows a recoverable message instead of a white screen.
function Fallback() {
  const { t } = useLocale();
  return (
    <section className="container page-shell" role="alert">
      <h1>{t("shop.appErrorTitle")}</h1>
      <p className="text-muted">{t("shop.appErrorBody")}</p>
      <p><button type="button" className="btn btn-primary btn-md" onClick={() => window.location.reload()}>{t("shop.reload")}</button></p>
    </section>
  );
}
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.error("Render error caught by boundary:", error); }
  render() { return this.state.failed ? <Fallback /> : this.props.children; }
}
export function RouteErrorFallback() { return <Fallback />; }
