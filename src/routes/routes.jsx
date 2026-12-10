import { createBrowserRouter } from "react-router-dom";
import { StoreLayout } from "../layouts/StoreLayout.jsx";
import { CheckoutLayout } from "../layouts/CheckoutLayout.jsx";
import { AdminLayout } from "../layouts/AdminLayout.jsx";
import { HomePage } from "../pages/store/HomePage.tsx";
import { ShopPage } from "../pages/store/ShopPage.tsx";
import { CategoriesPage } from "../pages/store/CategoriesPage.tsx";
import { CategoryPage } from "../pages/store/CategoryPage.tsx";
import { BrandPage } from "../pages/store/BrandPage.tsx";
import { ProductDetailsPage } from "../pages/store/ProductDetailsPage.tsx";
import { SearchResultsPage } from "../pages/store/SearchResultsPage.tsx";
import { CartPage } from "../pages/store/CartPage.tsx";
import { WishlistPage } from "../pages/store/WishlistPage.tsx";
import { ComparePage } from "../pages/store/ComparePage.tsx";
import { CheckoutPage } from "../pages/store/CheckoutPage.tsx";
import { OrderSuccessPage } from "../pages/store/OrderSuccessPage.tsx";
import { WholesalePage } from "../pages/store/WholesalePage.tsx";
import { NotificationsPage } from "../pages/store/NotificationsPage.tsx";
import { StaticPage } from "../pages/store/StaticPage.tsx";
import { AdminDashboardPage } from "../pages/admin/AdminDashboardPage.jsx";
import { AdminProductsPage } from "../pages/admin/AdminProductsPage.jsx";
import { AdminInventoryPage } from "../pages/admin/AdminInventoryPage.jsx";
import { AdminExcelPage } from "../pages/admin/AdminExcelPage.jsx";
import { AdminOrdersPage } from "../pages/admin/AdminOrdersPage.jsx";
import { AdminOrderDetailsPage } from "../pages/admin/AdminOrderDetailsPage.jsx";
import { AdminWholesalePage } from "../pages/admin/AdminWholesalePage.jsx";
import { NotFoundPage } from "../pages/NotFoundPage.jsx";
import { UiKitPage } from "../pages/UiKitPage.jsx";

// Route skeleton for every MVP route (Spec Section 3.1 / 3.4).
// Route-level code splitting is applied when pages gain real content (Phase 1b+).
export const router = createBrowserRouter([
  {
    element: <StoreLayout />,
    children: [
      { path: "/", element: <HomePage /> },
      { path: "/shop", element: <ShopPage /> },
      { path: "/categories", element: <CategoriesPage /> },
      { path: "/category/:slug", element: <CategoryPage /> },
      { path: "/brand/:slug", element: <BrandPage /> },
      { path: "/product/:slug", element: <ProductDetailsPage /> },
      { path: "/search", element: <SearchResultsPage /> },
      { path: "/cart", element: <CartPage /> },
      { path: "/wishlist", element: <WishlistPage /> },
      { path: "/compare", element: <ComparePage /> },
      { path: "/wholesale", element: <WholesalePage /> },
      { path: "/ui-kit", element: <UiKitPage /> },
      { path: "/notifications", element: <NotificationsPage /> },
      { path: "/about", element: <StaticPage /> },
      { path: "/contact", element: <StaticPage /> },
      { path: "/faq", element: <StaticPage /> },
      { path: "/shipping", element: <StaticPage /> },
      { path: "/returns-warranty", element: <StaticPage /> },
      { path: "/privacy", element: <StaticPage /> },
      { path: "/terms", element: <StaticPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
  {
    element: <CheckoutLayout />,
    children: [
      { path: "/checkout", element: <CheckoutPage /> },
      { path: "/checkout/success/:orderRef", element: <OrderSuccessPage /> },
    ],
  },
  {
    // Operations console — its OWN route tree, deliberately not linked
    // from anywhere in the storefront (no header/footer/nav/search
    // reference exists). The path is not the security: AdminLayout
    // renders nothing but a sign-in screen until a backend session with
    // a staff role (OWNER/ADMINISTRATOR/STAFF) is verified.
    path: "/store-ops",
    element: <AdminLayout />,
    children: [
      { index: true, element: <AdminDashboardPage /> },
      { path: "products", element: <AdminProductsPage /> },
      { path: "inventory", element: <AdminInventoryPage /> },
      { path: "excel", element: <AdminExcelPage /> },
      { path: "orders", element: <AdminOrdersPage /> },
      { path: "orders/:orderRef", element: <AdminOrderDetailsPage /> },
      { path: "wholesale", element: <AdminWholesalePage /> },
    ],
  },
  { path: "*", element: <NotFoundPage /> },
]);
