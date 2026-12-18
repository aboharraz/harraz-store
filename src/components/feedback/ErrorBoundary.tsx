import { Component } from "react";
import type { ReactNode } from "react";

// FE-10: top-level + per-route error boundary with ar/en fallback.
// A render throw shows a recoverable message instead of a black screen.
//
// 2026-12-18 black-screen rounds: the fallback must NOT depend on any
// context (locale/auth/catalog). The outermost boundary now wraps the
// providers themselves (App.jsx), so a crash inside a provider —
// e.g. when auth/catalog state lands a moment after first paint,
// which is exactly the reported "glimpse, then black" — still renders
// this fallback. The old fallback called useLocale(), which would
// itself throw outside LocaleProvider and take the whole tree down.
// Inline styles only: visible even if route CSS/theme failed to load.
function Fallback() {
  const en = typeof document !== "undefined" &&
    document.documentElement.lang === "en";
  return (
    <section
      role="alert"
      style={{
        minHeight: "100dvh", display: "grid", placeItems: "center",
        background: "#0F1114", color: "#F5F7FA",
        fontFamily: "system-ui, sans-serif", textAlign: "center",
        padding: 24,
      }}
    >
      <div>
        <div style={{ fontSize: 26, fontWeight: 800, letterSpacing: ".04em" }}>
          HARRAZ STORE
        </div>
        <h1 style={{ fontSize: 20, marginTop: 16 }}>
          {en ? "Something went wrong displaying this page."
              : "حصلت مشكلة في عرض الصفحة."}
        </h1>
        <p style={{ color: "#C7CDD6" }}>
          {en ? "Reload the page, or go back home, or message us on WhatsApp."
              : "جرّب إعادة التحميل، أو ارجع للرئيسية، أو كلمنا واتساب."}
        </p>
        <p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              background: "#4A2C1A", color: "#fff",
              border: "1px solid #A97A56", borderRadius: 10,
              padding: "12px 22px", fontSize: 16, cursor: "pointer",
            }}
          >
            {en ? "Reload" : "إعادة التحميل"}
          </button>
        </p>
        <p>
          <a href="/" style={{ color: "#C7CDD6" }}>
            {en ? "Home" : "الرئيسية"}
          </a>
          {" · "}
          <a href="https://wa.me/201043374349" style={{ color: "#C7CDD6" }}>
            {en ? "Store WhatsApp" : "واتساب المتجر"}
          </a>
        </p>
      </div>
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
