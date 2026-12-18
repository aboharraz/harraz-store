import { RouterProvider } from "react-router-dom";
import { AppProviders } from "./context/AppProviders.jsx";
import { ErrorBoundary } from "./components/feedback/ErrorBoundary.tsx";
import { router } from "./routes/routes.jsx";
// Outermost boundary wraps the PROVIDERS (2026-12-18): previously a
// throw inside Locale/Auth/Shop/Catalog provider — e.g. when async
// auth/catalog state landed moments after first paint — unmounted
// the whole tree to a black screen, because the only boundary sat
// inside the providers. The fallback is context-free by design.
export default function App() {
  return (
    <ErrorBoundary>
      <AppProviders>
        <ErrorBoundary>
          <RouterProvider router={router} />
        </ErrorBoundary>
      </AppProviders>
    </ErrorBoundary>
  );
}
