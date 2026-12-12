import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { apiEnabled } from "../services/api/client.ts";
import { getMe, isStaffRole, isWholesaleUser, login as apiLogin, loginWholesale as apiLoginWholesale, logout as apiLogout, registerWholesale as apiRegisterWholesale } from "../services/api/authApi.ts";
import type { WholesaleRegisterInput } from "../services/api/authApi.ts";
import type { ApiUser } from "../services/api/authApi.ts";
import type { AuthStatus } from "../routes/authRedirect.ts";

// ─────────────────────────────────────────────────────────────────────────────
// AuthContext (Phase 6B) — the single source of session state for the UI.
//
// Cookie-session architecture (see services/api/authApi.ts): the backend
// owns an HttpOnly session cookie; there is no token for the frontend to
// store, refresh, or attach. This context only mirrors WHO the backend
// says the session belongs to (GET /auth/me/) and drives the route guard.
//
// Status semantics:
//   checking      — session not verified yet (initial state in API mode)
//   authenticated — verified session WITH a staff role (OWNER /
//                   ADMINISTRATOR / STAFF): may enter /store-ops
//   denied        — verified session WITHOUT a staff role (customer /
//                   wholesale): signed in, but console is unavailable
//   anonymous     — no valid session (401/403 from /auth/me/, or logged out)
//   offline       — API not configured in this build (apiEnabled === false);
//                   no session check is attempted and no data is shown
// The backend re-enforces every role server-side; this is UX, not security.
// ─────────────────────────────────────────────────────────────────────────────

export interface AuthContextValue {
  status: AuthStatus;
  user: ApiUser | null;
  /** True only for a verified staff session. */
  isStaff: boolean;
  /** True only for a verified wholesale account (2026-12-12 gate). */
  isWholesale: boolean;
  login: (email: string, password: string) => Promise<ApiUser>;
  loginWholesale: (email: string, password: string) => Promise<ApiUser>;
  registerWholesale: (input: WholesaleRegisterInput) => Promise<ApiUser>;
  logout: () => Promise<void>;
  /** Re-fetch GET /auth/me/ and reconcile status (e.g. after a 403). */
  refreshUser: () => Promise<ApiUser | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function statusFor(user: ApiUser | null): AuthStatus {
  if (!user) return "anonymous";
  return isStaffRole(user.role) ? "authenticated" : "denied";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<ApiUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>(apiEnabled ? "checking" : "offline");
  // Sequence guard: a slow stale check must never overwrite a newer
  // login/logout result (same pattern the old AdminLayout gate used).
  const seq = useRef(0);

  const refreshUser = useCallback(async (): Promise<ApiUser | null> => {
    if (!apiEnabled) return null; // status already "offline" from init/logout
    const mine = ++seq.current;
    try {
      const me = await getMe();
      if (mine !== seq.current) return me;
      setUser(me);
      setStatus(statusFor(me));
      return me;
    } catch {
      if (mine !== seq.current) return null;
      setUser(null);
      setStatus("anonymous");
      return null;
    }
  }, []);

  useEffect(() => { if (apiEnabled) void refreshUser(); }, [refreshUser]);

  // Catalog visibility depends on the session (wholesale prices), so
  // every auth change forces a catalog reload (AppProviders listens):
  // login reveals wholesale prices, logout purges them from memory.
  const announceAuthChange = () => {
    try { window.dispatchEvent(new Event("harraz:auth-changed")); } catch { /* SSR/test */ }
  };

  const adoptSession = useCallback((me: ApiUser) => {
    setUser(me);
    setStatus(statusFor(me));
    announceAuthChange();
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<ApiUser> => {
    const mine = ++seq.current;
    const me = await apiLogin(email, password);
    if (mine === seq.current) adoptSession(me);
    return me;
  }, [adoptSession]);

  const loginWholesale = useCallback(async (email: string, password: string): Promise<ApiUser> => {
    const mine = ++seq.current;
    const me = await apiLoginWholesale(email, password);
    if (mine === seq.current) adoptSession(me);
    return me;
  }, [adoptSession]);

  const registerWholesale = useCallback(async (input: WholesaleRegisterInput): Promise<ApiUser> => {
    const mine = ++seq.current;
    const me = await apiRegisterWholesale(input);
    if (mine === seq.current) adoptSession(me);
    return me;
  }, [adoptSession]);

  const logout = useCallback(async (): Promise<void> => {
    seq.current++;
    try { await apiLogout(); } catch { /* session already gone — still clear locally */ }
    setUser(null);
    setStatus(apiEnabled ? "anonymous" : "offline");
    announceAuthChange();
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    status,
    user,
    isStaff: status === "authenticated",
    isWholesale: isWholesaleUser(user),
    login,
    loginWholesale,
    registerWholesale,
    logout,
    refreshUser,
  }), [status, user, login, loginWholesale, registerWholesale, logout, refreshUser]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
