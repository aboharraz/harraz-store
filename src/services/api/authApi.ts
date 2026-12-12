// ─────────────────────────────────────────────────────────────────────────────
// Authentication API (Phase 6B) — the ONLY frontend module that talks to
// the backend's /auth/* endpoints. Existing endpoints only; none invented:
//   POST /auth/login/    POST /auth/logout/    GET /auth/me/
//   POST /auth/register/ (already used by checkout; moved here with the rest)
// (backend/apps/accounts/urls.py, auth_views.py)
//
// Architecture: Django SESSION-COOKIE auth, not tokens.
//  - Login (auth_views.py LoginView) calls django.contrib.auth.login(),
//    which rotates the session key and sets the session cookie.
//  - The session cookie is HttpOnly (backend/config/settings/base.py:
//    SESSION_COOKIE_HTTPONLY = True, SESSION_COOKIE_SAMESITE = "Lax",
//    SESSION_COOKIE_AGE = 12h; production.py adds SESSION_COOKIE_SECURE).
//    JavaScript therefore cannot — and must not — read or store it.
//  - There is NO access token and NO refresh token anywhere in this
//    system. Nothing auth-related is kept in localStorage/sessionStorage.
//    "Refreshing" the session state means re-fetching GET /auth/me/
//    (AuthContext.refreshUser); an expired/absent session surfaces as
//    401/403 from the backend and the UI returns to anonymous.
//  - Requests carry the cookie via credentials: "include" and the CSRF
//    header from the (deliberately readable) csrftoken cookie — see
//    client.ts. DRF enforces SessionAuthentication + role permissions
//    server-side (settings/base.py REST_FRAMEWORK,
//    apps/accounts/permissions.py); the frontend gate is UX only.
// ─────────────────────────────────────────────────────────────────────────────
import { apiFetch } from "./client.ts";

/** Backend roles (apps/accounts/models.py Role). */
export type UserRole =
  | "OWNER"
  | "ADMINISTRATOR"
  | "STAFF"
  | "WHOLESALE_CUSTOMER"
  | "CUSTOMER";

/** Roles allowed into the operations console (/store-ops). Mirrors the
 *  backend IsStaffRole permission (apps/accounts/permissions.py). */
export const STAFF_ROLES: readonly UserRole[] = ["OWNER", "ADMINISTRATOR", "STAFF"];

export function isStaffRole(role: string | null | undefined): boolean {
  return role != null && (STAFF_ROLES as readonly string[]).includes(role);
}

/** Profile shape returned by login/register/me (ProfileSerializer /
 *  RegisterSerializer, apps/accounts/auth_serializers.py). */
export interface ApiUser {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  role: UserRole;
  is_wholesale?: boolean;
  is_wholesale_approved: boolean;
  phone?: string;
  business_name?: string;
  email_verified?: boolean;
  date_joined?: string;
}

export const getMe = (): Promise<ApiUser> => apiFetch<ApiUser>("/auth/me/");

export const login = (email: string, password: string): Promise<ApiUser> =>
  apiFetch<ApiUser>("/auth/login/", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });

export const register = (email: string, password: string, firstName: string): Promise<ApiUser> =>
  apiFetch<ApiUser>("/auth/register/", {
    method: "POST",
    body: JSON.stringify({ email, password, first_name: firstName, last_name: "" }),
  });

export function isWholesaleUser(user: ApiUser | null | undefined): boolean {
  return Boolean(user && (user.is_wholesale === true ||
    (user.role === "WHOLESALE_CUSTOMER" && user.is_wholesale_approved)));
}

export interface WholesaleRegisterInput {
  email: string; password: string; first_name: string;
  last_name?: string; phone: string; business_name?: string;
}

/** Open wholesale registration (2026-12-12): no admin approval; the
 *  backend creates the wholesale account and starts the session. */
export const registerWholesale = (input: WholesaleRegisterInput): Promise<ApiUser> =>
  apiFetch<ApiUser>("/auth/wholesale/register/", {
    method: "POST", body: JSON.stringify(input),
  });

/** Dedicated wholesale login; retail credentials are rejected. */
export const loginWholesale = (email: string, password: string): Promise<ApiUser> =>
  apiFetch<ApiUser>("/auth/wholesale/login/", {
    method: "POST", body: JSON.stringify({ email, password }),
  });

export const logout = (): Promise<null> =>
  apiFetch<null>("/auth/logout/", { method: "POST" });
