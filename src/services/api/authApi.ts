// ─────────────────────────────────────────────────────────────────────────────
// Authentication API — the ONLY frontend module that talks to the
// backend's /auth/* endpoints (plus the admin wholesale-request review).
//   POST /auth/login/    POST /auth/logout/    GET /auth/me/
//   POST /auth/register/            POST /auth/wholesale/register/
//   POST /auth/wholesale/login/     POST /auth/wholesale/apply/
//   POST /auth/wholesale/reapply/   POST /auth/verify-email-code/
//   POST /auth/resend-email-code/
//   GET  /admin/wholesale-requests/
//   POST /admin/wholesale-requests/{id}/approve/ | /reject/
//
// Architecture: Django SESSION-COOKIE auth, not tokens.
//  - Login calls django.contrib.auth.login(), which rotates the session
//    key and sets the session cookie.
//  - The session cookie is HttpOnly; JavaScript cannot — and must not —
//    read or store it. There is NO access/refresh token anywhere and
//    nothing auth-related is kept in localStorage/sessionStorage.
//  - Requests carry the cookie via credentials: "include" and the CSRF
//    header from the (deliberately readable) csrftoken cookie — see
//    client.ts. DRF enforces permissions server-side; the frontend
//    gate is UX only.
//
// Email OTP (2026-12-12): when the backend has email verification on,
// register/registerWholesale answer 201 {verification_required:true,
// email} and do NOT start a session; the account activates only after
// POST /auth/verify-email-code/ {email, code}, which returns the
// Profile and starts the session. With OTP off they return the Profile
// directly (session started). Callers must handle BOTH shapes.
//
// Wholesale approval (Ahmed, 2026-12-12 — supersedes open wholesale):
// a wholesale registration/application is PENDING until the store
// administration approves it. Profile.wholesale_status is
// none|pending|approved|rejected; wholesale prices unlock ONLY for
// "approved" (the backend also withholds them server-side).
// ─────────────────────────────────────────────────────────────────────────────
import { apiFetch, fetchAllPages } from "./client.ts";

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

/** Wholesale approval state carried on the Profile. */
export type WholesaleStatus = "none" | "pending" | "approved" | "rejected";

/** Profile shape returned by login/register/verify/me. */
export interface ApiUser {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  role: UserRole;
  is_wholesale?: boolean;
  is_wholesale_approved: boolean;
  wholesale_status?: WholesaleStatus | string;
  phone?: string;
  business_name?: string;
  email_verified?: boolean;
  date_joined?: string;
}

/** Register answer when email OTP is on: NO session was started. */
export interface VerificationRequired {
  verification_required: true;
  email: string;
}

/** register/registerWholesale return ONE of these two shapes. */
export type RegisterResult = ApiUser | VerificationRequired;

export function isVerificationRequired(
  result: RegisterResult | null | undefined,
): result is VerificationRequired {
  return Boolean(result && (result as VerificationRequired).verification_required === true);
}

/** Normalised wholesale status. The explicit wholesale_status field is
 *  authoritative when present (a pending applicant must never be
 *  treated as approved just because a legacy flag is set); the legacy
 *  flags are only a fallback for profiles that predate the field. */
export function wholesaleStatusOf(user: ApiUser | null | undefined): WholesaleStatus {
  if (!user) return "none";
  const raw = typeof user.wholesale_status === "string"
    ? user.wholesale_status.toLowerCase() : "";
  if (raw === "pending" || raw === "approved" || raw === "rejected" || raw === "none") {
    return raw;
  }
  if (user.is_wholesale_approved === true || user.is_wholesale === true) return "approved";
  if (user.role === "WHOLESALE_CUSTOMER") return "pending";
  return "none";
}

/** Wholesale prices unlock ONLY for an approved wholesale account. */
export function isWholesaleUser(user: ApiUser | null | undefined): boolean {
  return wholesaleStatusOf(user) === "approved";
}

export const getMe = (): Promise<ApiUser> => apiFetch<ApiUser>("/auth/me/");

export const login = (email: string, password: string): Promise<ApiUser> =>
  apiFetch<ApiUser>("/auth/login/", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });

/** Retail registration input — POST /auth/register/
 *  {email, password, first_name, last_name, phone?}. Returns the
 *  Profile (session started, OTP off) or VerificationRequired. */
export interface RegisterInput {
  email: string; password: string; first_name: string;
  last_name?: string; phone?: string;
}

export const register = (input: RegisterInput): Promise<RegisterResult> =>
  apiFetch<RegisterResult>("/auth/register/", {
    method: "POST",
    body: JSON.stringify({
      email: input.email,
      password: input.password,
      first_name: input.first_name,
      last_name: input.last_name ?? "",
      ...(input.phone ? { phone: input.phone } : {}),
    }),
  });

export interface WholesaleRegisterInput {
  email: string; password: string; first_name: string;
  last_name?: string; phone: string;
  /** اسم المتجر — required; the request is reviewed by the store. */
  business_name: string;
}

/** Wholesale registration: creates a PENDING wholesale request (shop
 *  name required). Prices stay locked until administration approves.
 *  Returns Profile or VerificationRequired, like retail register. */
export const registerWholesale = (input: WholesaleRegisterInput): Promise<RegisterResult> =>
  apiFetch<RegisterResult>("/auth/wholesale/register/", {
    method: "POST", body: JSON.stringify(input),
  });

/** Dedicated wholesale login; non-wholesale credentials are rejected. */
export const loginWholesale = (email: string, password: string): Promise<ApiUser> =>
  apiFetch<ApiUser>("/auth/wholesale/login/", {
    method: "POST", body: JSON.stringify({ email, password }),
  });

/** Confirm the 6-digit email code; returns the Profile and the backend
 *  starts the session cookie. */
export const verifyEmailCode = (email: string, code: string): Promise<ApiUser> =>
  apiFetch<ApiUser>("/auth/verify-email-code/", {
    method: "POST", body: JSON.stringify({ email, code }),
  });

/** Ask for a fresh code. The backend answers a generic 200 either way
 *  (no account enumeration), so the UI never promises more than that. */
export const resendEmailCode = (email: string): Promise<unknown> =>
  apiFetch<unknown>("/auth/resend-email-code/", {
    method: "POST", body: JSON.stringify({ email }),
  });

export interface WholesaleApplyInput {
  business_name: string;
  phone: string;
}

/** A signed-in account (customer, staff, even the OWNER) applies for
 *  wholesale on the SAME account — no second account needed. The
 *  request lands as pending. Backend may answer the updated Profile
 *  or a generic acknowledgement; AuthContext reconciles either way. */
export const applyWholesale = (input: WholesaleApplyInput): Promise<unknown> =>
  apiFetch<unknown>("/auth/wholesale/apply/", {
    method: "POST", body: JSON.stringify(input),
  });

/** Re-apply after a rejected wholesale request. */
export const reapplyWholesale = (input: WholesaleApplyInput): Promise<unknown> =>
  apiFetch<unknown>("/auth/wholesale/reapply/", {
    method: "POST", body: JSON.stringify(input),
  });

export const logout = (): Promise<null> =>
  apiFetch<null>("/auth/logout/", { method: "POST" });

// ── Admin: wholesale request review (/store-ops/requests) ──────────────────
/** One pending wholesale request as listed for the administration.
 *  Field spellings are read defensively in the page (shop/owner names
 *  may arrive under a few equivalent keys). */
export interface WholesaleRequest {
  id: number | string;
  business_name?: string;
  shop_name?: string;
  owner_name?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string;
  status?: string;
  wholesale_status?: string;
  created_at?: string;
  requested_at?: string;
  date_joined?: string;
  user?: { email?: string; first_name?: string; last_name?: string; phone?: string };
}

export const listWholesaleRequests = (): Promise<WholesaleRequest[]> =>
  fetchAllPages<WholesaleRequest>("/admin/wholesale-requests/");

export const approveWholesaleRequest = (id: number | string): Promise<unknown> =>
  apiFetch<unknown>(`/admin/wholesale-requests/${encodeURIComponent(String(id))}/approve/`, {
    method: "POST", body: JSON.stringify({}),
  });

export const rejectWholesaleRequest = (id: number | string): Promise<unknown> =>
  apiFetch<unknown>(`/admin/wholesale-requests/${encodeURIComponent(String(id))}/reject/`, {
    method: "POST", body: JSON.stringify({}),
  });
