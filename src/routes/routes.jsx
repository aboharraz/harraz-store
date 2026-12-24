import { lazy, Suspense } from "react";
import { createBrowserRouter } from "react-router-dom";
import { StoreLayout } from "../layouts/StoreLayout.jsx";
import { CheckoutLayout } from "../layouts/CheckoutLayout.jsx";
import { AdminLayout } from "../layouts/AdminLayout.jsx";
import { ProtectedRoute } from "./ProtectedRoute.jsx";
import { HomePage } from "../pages/store/HomePage.tsx";
import { FeedbackPage } from "../pages/store/FeedbackPage.tsx";
import { ErrorBoundary, RouteErrorFallback } from "../components/feedback/ErrorBoundary.tsx";

// FE-08/CT-21: route-level code splitting — admin console, checkout and
// secondary pages are lazy chunks; shoppers download only the shell +
// home first. FE-35: /ui-kit exists in DEV builds only. FE-10: every
// route tree has an errorElement + boundary fallback (ar/en).
// Stale-chunk recovery (2026-12-18 black-screen fix): after a deploy,
// a tab/SW holding the previous shell can request a hashed chunk that
// no longer exists (404) or fail it on flaky mobile data. One guarded
// reload fetches the fresh shell + chunks instead of a blank screen;
// if we already reloaded in the last minute, rethrow to the boundary.
const loadChunk = (loader) => loader().catch((err) => {
  try {
    const last = Number(window.sessionStorage.getItem("harraz.chunk-reload") || 0);
    if (Date.now() - last > 60000) {
      window.sessionStorage.setItem("harraz.chunk-reload", String(Date.now()));
      window.location.reload();
      return new Promise(() => {}); // reload in flight; never settle
    }
  } catch { /* storage unavailable: fall through to boundary */ }
  throw err;
});
const page = (loader, name) => {
  const Lazy = lazy(() => loadChunk(loader).then((m) => ({ default: m[name] })));
  return (
    <ErrorBoundary>
      <Suspense fallback={<p role="status" className="container page-shell">جاري التحميل…</p>}>
        <Lazy />
      </Suspense>
    </ErrorBoundary>
  );
};


const storeChildren = [
  { path: "/", element: <ErrorBoundary><HomePage /></ErrorBoundary> },
  { path: "/shop", element: page(() => import("../pages/store/ShopPage.tsx"), "ShopPage") },
  { path: "/categories", element: page(() => import("../pages/store/CategoriesPage.tsx"), "CategoriesPage") },
  { path: "/category/:slug", element: page(() => import("../pages/store/CategoryPage.tsx"), "CategoryPage") },
  { path: "/brand/:slug", element: page(() => import("../pages/store/BrandPage.tsx"), "BrandPage") },
  { path: "/product/:slug", element: page(() => import("../pages/store/ProductDetailsPage.tsx"), "ProductDetailsPage") },
  { path: "/search", element: page(() => import("../pages/store/SearchResultsPage.tsx"), "SearchResultsPage") },
  { path: "/cart", element: page(() => import("../pages/store/CartPage.tsx"), "CartPage") },
  { path: "/wishlist", element: page(() => import("../pages/store/WishlistPage.tsx"), "WishlistPage") },
  { path: "/compare", element: page(() => import("../pages/store/ComparePage.tsx"), "ComparePage") },
  { path: "/wholesale", element: page(() => import("../pages/store/WholesalePage.tsx"), "WholesalePage") },
  { path: "/wholesale/register", element: page(() => import("../pages/store/WholesaleAuthPage.tsx"), "WholesaleRegisterPage") },
  { path: "/wholesale/login", element: page(() => import("../pages/store/WholesaleAuthPage.tsx"), "WholesaleLoginPage") },
  { path: "/track-order", element: page(() => import("../pages/store/TrackOrderPage.tsx"), "TrackOrderPage") },
  { path: "/feedback", element: <ErrorBoundary><FeedbackPage /></ErrorBoundary> },
  { path: "/invoice/:orderNumber/:token", element: page(() => import("../pages/store/InvoicePage.tsx"), "InvoicePage") },
  { path: "/notifications", element: page(() => import("../pages/store/NotificationsPage.tsx"), "NotificationsPage") },
  { path: "/account", element: page(() => import("../pages/store/AccountPage.tsx"), "AccountPage") },
  { path: "/login", element: page(() => import("../pages/store/CustomerAuthPage.tsx"), "CustomerLoginPage") },
  { path: "/register", element: page(() => import("../pages/store/CustomerAuthPage.tsx"), "CustomerRegisterPage") },
  { path: "/reset-password", element: page(() => import("../pages/store/ResetPasswordPage.tsx"), "ResetPasswordPage") },
  { path: "/forgot-password", element: page(() => import("../pages/store/ForgotPasswordPage.tsx"), "ForgotPasswordPage") },
  { path: "/about", element: page(() => import("../pages/store/StaticPage.tsx"), "StaticPage") },
  { path: "/contact", element: page(() => import("../pages/store/StaticPage.tsx"), "StaticPage") },
  { path: "/faq", element: page(() => import("../pages/store/StaticPage.tsx"), "StaticPage") },
  { path: "/shipping", element: page(() => import("../pages/store/StaticPage.tsx"), "StaticPage") },
  { path: "/returns-warranty", element: page(() => import("../pages/store/StaticPage.tsx"), "StaticPage") },
  { path: "/returns", element: page(() => import("../pages/store/StaticPage.tsx"), "StaticPage") },
  { path: "/privacy", element: page(() => import("../pages/store/StaticPage.tsx"), "StaticPage") },
  { path: "/terms", element: page(() => import("../pages/store/StaticPage.tsx"), "StaticPage") },
  { path: "/quality", element: page(() => import("../pages/store/StaticPage.tsx"), "StaticPage") },
];
if (import.meta.env.DEV) {
  storeChildren.push({ path: "/ui-kit", element: page(() => import("../pages/UiKitPage.jsx"), "UiKitPage") });
}
storeChildren.push({ path: "*", element: page(() => import("../pages/NotFoundPage.jsx"), "NotFoundPage") });

export const router = createBrowserRouter([
  {
    element: <StoreLayout />,
    errorElement: <RouteErrorFallback />,
    children: storeChildren,
  },
  {
    element: <CheckoutLayout />,
    errorElement: <RouteErrorFallback />,
    children: [
      { path: "/checkout", element: page(() => import("../pages/store/CheckoutPage.tsx"), "CheckoutPage") },
      { path: "/checkout/success/:orderRef", element: page(() => import("../pages/store/OrderSuccessPage.tsx"), "OrderSuccessPage") },
    ],
  },
  {
    // Operations console — its OWN route tree, not linked from the
    // storefront. Phase 6B: /store-ops/login (LoginPage) sits OUTSIDE
    // the guard; every other /store-ops/* child is wrapped in
    // ProtectedRoute, which renders AdminLayout (pure shell) only for a
    // backend-verified staff session (AuthContext). URLs unchanged.
    path: "/store-ops",
    errorElement: <RouteErrorFallback />,
    children: [
      { path: "login", element: page(() => import("../pages/admin/LoginPage.jsx"), "LoginPage") },
      {
        element: (<ProtectedRoute><AdminLayout /></ProtectedRoute>),
        children: [
          { index: true, element: page(() => import("../pages/admin/AdminDashboardPage.jsx"), "AdminDashboardPage") },
          { path: "products", element: page(() => import("../pages/admin/AdminProductsPage.jsx"), "AdminProductsPage") },
          { path: "price-ranges", element: page(() => import("../pages/admin/AdminPriceRangesPage.jsx"), "AdminPriceRangesPage") },
          { path: "inventory", element: page(() => import("../pages/admin/AdminInventoryPage.jsx"), "AdminInventoryPage") },
          { path: "excel", element: page(() => import("../pages/admin/AdminExcelPage.jsx"), "AdminExcelPage") },
          { path: "orders", element: page(() => import("../pages/admin/AdminOrdersPage.jsx"), "AdminOrdersPage") },
          { path: "order-completion", element: page(() => import("../pages/admin/AdminOrderCompletionPage.jsx"), "AdminOrderCompletionPage") },
          { path: "orders/:orderRef", element: page(() => import("../pages/admin/AdminOrderDetailsPage.jsx"), "AdminOrderDetailsPage") },
          { path: "wholesale", element: page(() => import("../pages/admin/AdminWholesalePage.jsx"), "AdminWholesalePage") },
          { path: "requests", element: page(() => import("../pages/admin/AdminWholesaleRequestsPage.jsx"), "AdminWholesaleRequestsPage") },
          { path: "customers", element: page(() => import("../pages/admin/AdminCustomersPage.jsx"), "AdminCustomersPage") },
          { path: "catalog-meta", element: page(() => import("../pages/admin/AdminCatalogMetaPage.jsx"), "AdminCatalogMetaPage") },
          { path: "shipping", element: page(() => import("../pages/admin/AdminShippingPage.jsx"), "AdminShippingPage") },
          { path: "feedback", element: page(() => import("../pages/admin/AdminFeedbackPage.jsx"), "AdminFeedbackPage") },
          { path: "insights", element: page(() => import("../pages/admin/AdminInsightsPage.jsx"), "AdminInsightsPage") },
          { path: "audit-log", element: page(() => import("../pages/admin/AdminAuditLogPage.jsx"), "AdminAuditLogPage") },
        ],
      },
    ],
  },
  { path: "*", element: page(() => import("../pages/NotFoundPage.jsx"), "NotFoundPage") },
]);
