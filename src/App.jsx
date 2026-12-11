import { RouterProvider } from "react-router-dom";
import { AppProviders } from "./context/AppProviders.jsx";
import { ErrorBoundary } from "./components/feedback/ErrorBoundary.tsx";
import { router } from "./routes/routes.jsx";
export default function App() {
  return (
    <AppProviders>
      <ErrorBoundary>
        <RouterProvider router={router} />
      </ErrorBoundary>
    </AppProviders>
  );
}
