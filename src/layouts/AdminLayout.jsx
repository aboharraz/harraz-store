import { useEffect, useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { LanguageToggle } from "../components/layout/LanguageToggle.jsx";
import { useLocale } from "../context/LocaleContext.tsx";
import { apiEnabled } from "../services/api/client.ts";
import { getMe, login, logout } from "../services/api/ordersApi.ts";
import "./AdminLayout.css";
// Operations console — lives on its OWN route tree (/store-ops), is not
// linked from anywhere in the storefront, and is NOT protected by the
// URL: the real gate is a backend-authenticated session whose account
// carries a staff role (OWNER / ADMINISTRATOR / STAFF, the backend's own
// roles). Until that check passes, this layout renders ONLY a sign-in
// screen (or an access-denied / not-connected notice) — no admin page,
// navigation, or data is rendered and no admin API data is fetched.
// Customer / wholesale accounts are denied even when signed in.
const STAFF_ROLES = ["OWNER", "ADMINISTRATOR", "STAFF"];
export function AdminLayout() {
  const { t } = useLocale();
  const [state, setState] = useState(apiEnabled ? "checking" : "offline");
  const [user, setUser] = useState(null);
  const [creds, setCreds] = useState({ email: "", password: "" });
  const [error, setError] = useState(null);
  const check = () => {
    getMe()
      .then((u) => { setUser(u); setState(STAFF_ROLES.includes(u.role) ? "ok" : "denied"); })
      .catch(() => setState("login"));
  };
  useEffect(() => { if (apiEnabled) check(); }, []);
  const doLogin = async (e) => {
    e.preventDefault(); setError(null);
    try { await login(creds.email, creds.password); check(); }
    catch { setError(t("shop.orderErrorGeneric")); }
  };
  const doLogout = async () => { try { await logout(); } catch { /* ignore */ } setUser(null); setState("login"); };

  if (state === "checking") return <div className="admin-gate"><p role="status">…</p></div>;
  if (state === "offline") return (
    <div className="admin-gate"><h1>{t("admin.loginTitle")}</h1><p>{t("admin.notConnected")}</p><LanguageToggle /></div>
  );
  if (state === "login") return (
    <div className="admin-gate">
      <h1>{t("admin.loginTitle")}</h1>
      <p>{t("admin.loginBody")}</p>
      <form onSubmit={doLogin} className="admin-login-form">
        <label>{t("shop.email")}<input type="email" dir="ltr" required value={creds.email} onChange={(e) => setCreds((c) => ({ ...c, email: e.target.value }))} /></label>
        <label>{t("shop.password")}<input type="password" dir="ltr" required value={creds.password} onChange={(e) => setCreds((c) => ({ ...c, password: e.target.value }))} /></label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="btn btn-primary btn-lg">{t("shop.login")}</button>
      </form>
      <LanguageToggle />
    </div>
  );
  if (state === "denied") return (
    <div className="admin-gate">
      <h1>{t("admin.deniedTitle")}</h1><p>{t("admin.deniedBody")}</p>
      <button type="button" className="btn btn-secondary btn-md" onClick={doLogout}>{t("shop.logout")}</button>
    </div>
  );
  const links = [
    { to: "/store-ops", key: "pages.admin", end: true },
    { to: "/store-ops/products", key: "pages.adminProducts" },
    { to: "/store-ops/inventory", key: "pages.adminInventory" },
    { to: "/store-ops/excel", key: "pages.adminExcel" },
    { to: "/store-ops/orders", key: "pages.adminOrders" },
    { to: "/store-ops/wholesale", key: "pages.adminWholesale" },
  ];
  return (
    <div className="admin-layout">
      <aside className="admin-sidebar">
        <Link to="/" className="logo">HARRAZ <span>STORE</span></Link>
        <p className="admin-demo" role="note">{t("admin.sessionAs")}: {user?.email} ({user?.role})</p>
        <nav aria-label={t("a11y.mainNav")}>
          {links.map((l) => (<NavLink key={l.to} to={l.to} end={l.end}>{t(l.key)}</NavLink>))}
        </nav>
        <button type="button" className="btn btn-secondary btn-md" onClick={doLogout}>{t("shop.logout")}</button>
        <LanguageToggle />
      </aside>
      <main className="admin-main"><Outlet /></main>
    </div>
  );
}
