import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
/* Self-hosted fonts v4 (2026-12-10): Alexandria is the site family
   (Arabic + Latin, 400-800); Inter Tight for the Latin hero headline and
   logo wordmark. Bundled at build time — no runtime external requests. */
import "@fontsource/alexandria/400.css";
import "@fontsource/alexandria/500.css";
import "@fontsource/alexandria/600.css";
import "@fontsource/alexandria/700.css";
import "@fontsource/alexandria/800.css";
import "@fontsource/inter-tight/500.css";
import "@fontsource/inter-tight/600.css";
import "@fontsource/inter-tight/700.css";
import "./styles/tokens.css";
import "./styles/design-fingerprint.css";
import "./styles/reset.css";
import "./styles/base.css";
import "./styles/utilities.css";
import "./styles/rtl.css";
/* Button/pill styles are global: raw .btn markup (hero CTAs, cards,
   checkout) must be centered even on routes that never import the
   Button component (2026-12-12 vertical-centering fix). */
import "./components/ui/Button.css";
import { registerServiceWorker } from "./sw-register.ts";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>
);

registerServiceWorker();
// Tell boot-guard v60 the app mounted; it must never touch a live app.
try { document.getElementById("root").dataset.booted = "1"; } catch { /* noop */ }
