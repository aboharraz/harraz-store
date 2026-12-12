import { NavLink } from "react-router-dom";
import { Heart, Home, LayoutGrid, ShieldCheck, ShoppingCart, User } from "lucide-react";
import { ICON } from "../brand/iconSizes.ts";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useShop } from "../../context/ShopContext.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import "./FrostedBottomNav.css";
/* Floating bottom nav (owner reference "Floating Button", identity v4):
   dark pill detached from the edges, icon + small label items, and a
   raised blue circular centre button — the cart, with its real count
   badge. Real routes only: Home, Wishlist, Cart (centre), Categories,
   My Account (حسابي). Notifications stay reachable from the header
   bell and from the account page. */
export function FrostedBottomNav() {
  const { t } = useLocale();
  const { cartCount, wishlist } = useShop();
  const { isStaff } = useAuth();
  const items = [
    { to: "/", label: t("nav.home"), Icon: Home, end: true },
    isStaff
      ? { to: "/store-ops", label: t("nav.admin"), Icon: ShieldCheck }
      : { to: "/wishlist", label: t("nav.wishlist"), Icon: Heart, badge: wishlist.length },
    { to: "/cart", label: t("nav.cart"), Icon: ShoppingCart, badge: cartCount, centre: true },
    { to: "/categories", label: t("nav.categoriesPage"), Icon: LayoutGrid },
    { to: "/account", label: t("nav.account"), Icon: User },
  ];
  return (
    <nav className="frosted-nav" aria-label={t("a11y.mobileNav")}>
      {items.map(({ to, label, Icon, badge, centre, end }) => (
        <NavLink key={to} to={to} end={!!end}
          className={({ isActive }) => `frosted-nav-item${centre ? " is-centre" : ""}${isActive ? " active" : ""}`}
          {...(centre ? { "data-cart-target": true } : {})}>
          <span className="frosted-nav-icon" aria-hidden="true">
            <Icon size={centre ? ICON.navCentre : ICON.nav} strokeWidth={centre ? 2.1 : 1.9} />
            {badge > 0 && <span className="frosted-nav-badge ltr-isolate" {...(centre ? { "data-cart-badge": true } : {})}>{badge}</span>}
          </span>
          <span className="frosted-nav-label">{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
