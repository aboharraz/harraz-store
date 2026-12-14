import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AUTH_EXPIRED_EVENT, apiEnabled, httpStatus } from "../services/api/client.ts";
import {
  applyWholesale as apiApplyWholesale,
  changePassword as apiChangePassword,
  confirmPasswordReset as apiConfirmPasswordReset,
  getMe, isStaffRole, isVerificationRequired, isWholesaleUser,
  login as apiLogin, loginWholesale as apiLoginWholesale,
  logout as apiLogout,
  logoutEverywhere as apiLogoutEverywhere,
  reapplyWholesale as apiReapplyWholesale,
  register as apiRegister, registerWholesale as apiRegisterWholesale,
  requestPasswordReset as apiRequestPasswordReset,
  requestWhatsAppReset as apiRequestWhatsAppReset,
  resendEmailCode as apiResendEmailCode,
  verifyWhatsAppResetCode as apiVerifyWhatsAppResetCode,
  confirmWhatsAppReset as apiConfirmWhatsAppReset,
  verifyEmailCode as apiVerifyEmailCode, wholesaleStatusOf,
} from "../services/api/authApi.ts";
import type {
  ApiUser, RegisterInput, RegisterResult, ResendCodeResult,
  WhatsAppResetRequestResult, WhatsAppResetVerifyResult,
  WholesaleApplyInput, WholesaleRegisterInput, WholesaleStatus,
} from "../services/api/authApi.ts";
import { authFailureStatus } from "../routes/authRedirect.ts";
import type { AuthStatus } from "../routes/authRedirect.ts";

// ─────────────────────────────────────────────────────────────────────────────
// AuthContext — the single source of session state for the UI.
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
//                   wholesale): signed in (account page available), but
//                   the operations console is unavailable
//   anonymous     — no valid session (401/403 from /auth/me/, or logged out)
//   unknown       — /auth/me/ failed for a non-auth reason (network,
//                   timeout, 5xx): session state is NOT known. The last
//                   verified user (if any) is KEPT so wholesale pricing
//                   is not silently downgraded; UI shows retry.
//   offline       — API not configured in this build (apiEnabled === false)
//
// Email OTP: register/registerWholesale may answer
// {verification_required:true, email} — NO session exists yet, so the
// result is handed back to the page WITHOUT adopting a session; only
// verifyEmailCode (which returns the Profile) adopts one.
//
// Wholesale approval: wholesaleStatus mirrors Profile.wholesale_status
// (none|pending|approved|rejected); isWholesale is true ONLY when
// approved, so pending/rejected applicants never see wholesale prices.
// ─────────────────────────────────────────────────────────────────────────────

export interface AuthContextValue {
  status: AuthStatus;
  user: ApiUser | null;
  /** True only for a verified staff session. */
  isStaff: boolean;
  /** True only for an APPROVED wholesale account. */
  isWholesale: boolean;
  /** none | pending | approved | rejected (from the Profile). */
  wholesaleStatus: WholesaleStatus;
  login: (email: string, password: string) => Promise<ApiUser>;
  /** Retail registration; Profile (session adopted) OR
   *  {verification_required:true,email} (no session yet). */
  register: (input: RegisterInput) => Promise<RegisterResult>;
  loginWholesale: (email: string, password: string) => Promise<ApiUser>;
  registerWholesale: (input: WholesaleRegisterInput) => Promise<RegisterResult>;
  /** Confirm the email code; adopts the session the backend starts. */
  verifyEmailCode: (email: string, code: string) => Promise<ApiUser>;
  /** Generic-200 resend; returns the server-side cooldown when sent. */
  resendEmailCode: (email: string) => Promise<ResendCodeResult>;
  /** Signed-in account applies for wholesale (pending review). */
  applyWholesale: (input: WholesaleApplyInput) => Promise<void>;
  /** Re-apply after rejection (pending review again). */
  reapplyWholesale: (input: WholesaleApplyInput) => Promise<void>;
  logout: () => Promise<void>;
  /** Sign out every other session; the current one keeps working. */
  logoutEverywhere: () => Promise<number>;
  /** Change this account's password (other sessions are revoked). */
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  /** Ask for a password-reset email (generic answer, no enumeration). */
  requestPasswordReset: (email: string) => Promise<void>;
  /** Finish a reset with the uid/token from the email link. */
  confirmPasswordReset: (uid: string, token: string, newPassword: string) => Promise<void>;
  /** Ask for a WhatsApp reset code (generic answer, no enumeration). */
  requestWhatsAppReset: (phone: string) => Promise<WhatsAppResetRequestResult>;
  /** Exchange the WhatsApp code for a single-use reset token. */
  verifyWhatsAppResetCode: (phone: string, code: string) => Promise<WhatsAppResetVerifyResult>;
  /** Set the new password with the token from the code step. */
  confirmWhatsAppReset: (resetToken: string, newPassword: string) => Promise<void>;
  /** Re-fetch GET /auth/me/ and reconcile status (e.g. after a 403). */
  refreshUser: () => Promise<ApiUser | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function statusFor(user: ApiUser | null): AuthStatus {
  if (!user) return "anonymous";
  return isStaffRole(user.role) ? "authenticated" : "denied";
}

/** Does an apply/reapply answer look like a Profile we can adopt? */
function asProfile(value: unknown): ApiUser | null {
  if (!value || typeof value !== "object") return null;
  const rec = value as Record<string, unknown>;
  return typeof rec.email === "string" && typeof rec.role === "string"
    ? (value as ApiUser) : null;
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
    } catch (err) {
      if (mine !== seq.current) return null;
      if (authFailureStatus(httpStatus(err)) === "anonymous") {
        setUser(null);
        setStatus("anonymous");
      } else {
        // Network/5xx: do NOT clear the user or announce an auth
        // change (that would purge wholesale prices from the catalog
        // and silently downgrade the account). Mark unknown + retry.
        setStatus("unknown");
      }
      return null;
    }
  }, []);

  useEffect(() => { if (apiEnabled) void refreshUser(); }, [refreshUser]);

  // A 401 from any non-auth endpoint means the session expired (or was
  // revoked on another device). Flip the UI to signed-out immediately so
  // no screen keeps showing stale account data (2026-12-14).
  useEffect(() => {
    const onExpired = () => {
      seq.current++;
      setUser(null);
      setStatus(apiEnabled ? "anonymous" : "offline");
      try { window.dispatchEvent(new Event("harraz:auth-changed")); } catch { /* no window */ }
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
  }, []);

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

  const register = useCallback(async (input: RegisterInput): Promise<RegisterResult> => {
    const mine = ++seq.current;
    const result = await apiRegister(input);
    // OTP on: no session was started — do NOT adopt anything; the page
    // shows the code step and verifyEmailCode adopts the session.
    if (!isVerificationRequired(result) && mine === seq.current) adoptSession(result);
    return result;
  }, [adoptSession]);

  const loginWholesale = useCallback(async (email: string, password: string): Promise<ApiUser> => {
    const mine = ++seq.current;
    const me = await apiLoginWholesale(email, password);
    if (mine === seq.current) adoptSession(me);
    return me;
  }, [adoptSession]);

  const registerWholesale = useCallback(
    async (input: WholesaleRegisterInput): Promise<RegisterResult> => {
      const mine = ++seq.current;
      const result = await apiRegisterWholesale(input);
      if (!isVerificationRequired(result) && mine === seq.current) adoptSession(result);
      return result;
    }, [adoptSession]);

  const verifyEmailCode = useCallback(
    async (email: string, code: string): Promise<ApiUser> => {
      const mine = ++seq.current;
      const me = await apiVerifyEmailCode(email, code);
      if (mine === seq.current) adoptSession(me);
      return me;
    }, [adoptSession]);

  const resendEmailCode = useCallback(
    async (email: string): Promise<ResendCodeResult> => apiResendEmailCode(email), []);

  // Apply/reapply: adopt the returned Profile when the backend sends
  // one; otherwise re-read /auth/me/ so wholesaleStatus turns pending.
  const settleWholesaleApplication = useCallback(async (answer: unknown) => {
    const profile = asProfile(answer);
    if (profile) { adoptSession(profile); return; }
    await refreshUser();
    announceAuthChange();
  }, [adoptSession, refreshUser]);

  const applyWholesale = useCallback(async (input: WholesaleApplyInput): Promise<void> => {
    await settleWholesaleApplication(await apiApplyWholesale(input));
  }, [settleWholesaleApplication]);

  const reapplyWholesale = useCallback(async (input: WholesaleApplyInput): Promise<void> => {
    await settleWholesaleApplication(await apiReapplyWholesale(input));
  }, [settleWholesaleApplication]);

  const logoutEverywhere = useCallback(async (): Promise<number> => {
    const result = await apiLogoutEverywhere();
    return typeof result?.revoked === "number" ? result.revoked : 0;
  }, []);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string): Promise<void> => {
    await apiChangePassword(currentPassword, newPassword);
  }, []);

  const requestWhatsAppReset = useCallback(
    async (phone: string): Promise<WhatsAppResetRequestResult> =>
      apiRequestWhatsAppReset(phone), []);
  const verifyWhatsAppResetCode = useCallback(
    async (phone: string, code: string): Promise<WhatsAppResetVerifyResult> =>
      apiVerifyWhatsAppResetCode(phone, code), []);
  const confirmWhatsAppReset = useCallback(
    async (resetToken: string, newPassword: string): Promise<void> => {
      await apiConfirmWhatsAppReset(resetToken, newPassword);
    }, []);

  const requestPasswordReset = useCallback(async (email: string): Promise<void> => {
    await apiRequestPasswordReset(email);
  }, []);

  const confirmPasswordReset = useCallback(
    async (uid: string, token: string, newPassword: string): Promise<void> => {
      await apiConfirmPasswordReset(uid, token, newPassword);
    }, []);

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
    wholesaleStatus: wholesaleStatusOf(user),
    login,
    register,
    loginWholesale,
    registerWholesale,
    verifyEmailCode,
    resendEmailCode,
    applyWholesale,
    reapplyWholesale,
    logout,
    logoutEverywhere,
    changePassword,
    requestPasswordReset,
    confirmPasswordReset,
    requestWhatsAppReset,
    verifyWhatsAppResetCode,
    confirmWhatsAppReset,
    refreshUser,
  }), [status, user, login, register, loginWholesale, registerWholesale,
    verifyEmailCode, resendEmailCode, applyWholesale, reapplyWholesale,
    logout, logoutEverywhere, changePassword, requestPasswordReset,
    confirmPasswordReset, requestWhatsAppReset, verifyWhatsAppResetCode,
    confirmWhatsAppReset, refreshUser]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
