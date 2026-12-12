// Pure auth-routing logic (Phase 6B) — no React, no DOM, no imports, so
// it is unit-testable with the existing node:test harness (tests/auth.test.mjs).
// ProtectedRoute.jsx and LoginPage.jsx are thin renderers over these.

export const ADMIN_HOME = "/store-ops";
export const ADMIN_LOGIN = "/store-ops/login";

export type AuthStatus =
  | "checking"
  | "authenticated"
  | "anonymous"
  | "denied"
  | "offline"
  // getMe failed for a non-auth reason (network/timeout/5xx): the
  // session state is UNKNOWN, not anonymous (FE-11). UI must show a
  // retry state and must not silently downgrade the user (e.g. a
  // wholesale account losing wholesale pricing / guest checkout).
  | "unknown";

export type ProtectedRouteDecision =
  | "checking"
  | "offline"
  | "login"
  | "denied"
  | "allow"
  | "unknown";

/** What the guard renders for each AuthContext status. "authenticated"
 *  means a verified STAFF session; an authenticated non-staff account is
 *  "denied", never "allow" (the backend enforces the same rule). */
export function protectedRouteDecision(status: AuthStatus): ProtectedRouteDecision {
  switch (status) {
    case "checking": return "checking";
    case "offline": return "offline";
    case "anonymous": return "login";
    case "denied": return "denied";
    case "authenticated": return "allow";
    case "unknown": return "unknown";
    default: return "login";
  }
}

/**
 * Validate a post-login return path. Open-redirect safe by construction:
 * only same-origin relative paths inside the admin tree are accepted —
 * exactly "/store-ops" or "/store-ops/…" (query/hash allowed). Anything
 * else (absolute URLs, protocol-relative "//host", backslash tricks,
 * encoded separators/dot-segments, control characters, the login page
 * itself, non-strings) falls back to ADMIN_HOME.
 */
export function validateNextPath(candidate: unknown): string {
  if (typeof candidate !== "string") return ADMIN_HOME;
  const raw = candidate.trim();
  if (!raw) return ADMIN_HOME;
  // No whitespace/control characters anywhere, no backslashes (browsers
  // treat "\" as "/" in URLs — "/\evil.com" and "/store-ops\..\x" tricks).
  if (/[\s\\]/.test(raw)
      || [...raw].some((c) => { const n = c.charCodeAt(0); return n < 32 || n === 127; })) {
    return ADMIN_HOME;
  }
  // Must be a relative path inside the admin tree, on a segment boundary
  // ("/store-ops-evil" is not inside "/store-ops").
  if (raw !== ADMIN_HOME && !raw.startsWith(`${ADMIN_HOME}/`)
      && !raw.startsWith(`${ADMIN_HOME}?`) && !raw.startsWith(`${ADMIN_HOME}#`)) {
    return ADMIN_HOME;
  }
  let url: URL;
  try {
    url = new URL(raw, "http://local.invalid");
  } catch {
    return ADMIN_HOME;
  }
  if (url.origin !== "http://local.invalid") return ADMIN_HOME;
  // Encoded tricks: %2f / %5c separators and %2e dot-segments must not
  // smuggle a different path past the prefix check.
  let decoded: string;
  try {
    decoded = decodeURIComponent(url.pathname);
  } catch {
    return ADMIN_HOME;
  }
  if (decoded.includes("\\") || decoded.includes("//")) return ADMIN_HOME;
  const segments = decoded.split("/");
  if (segments.some((s) => s === "." || s === "..")) return ADMIN_HOME;
  if (decoded !== ADMIN_HOME && !decoded.startsWith(`${ADMIN_HOME}/`)) return ADMIN_HOME;
  // Never bounce back to the login page (redirect loop after sign-in).
  if (decoded === ADMIN_LOGIN || decoded.startsWith(`${ADMIN_LOGIN}/`)) return ADMIN_HOME;
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Extract a return-path candidate from router state (`location.state.from`
 *  may be a string or a location-like object) — still run it through
 *  validateNextPath before navigating. */
export function nextPathFromState(state: unknown): string {
  if (state && typeof state === "object") {
    const from = (state as { from?: unknown }).from;
    if (typeof from === "string") return validateNextPath(from);
    if (from && typeof from === "object") {
      const f = from as { pathname?: unknown; search?: unknown; hash?: unknown };
      if (typeof f.pathname === "string") {
        const search = typeof f.search === "string" ? f.search : "";
        const hash = typeof f.hash === "string" ? f.hash : "";
        return validateNextPath(`${f.pathname}${search}${hash}`);
      }
    }
  }
  return ADMIN_HOME;
}

/** Pure classification of a getMe() failure (FE-11): only a real
 *  401/403 means "anonymous". Network/timeout/5xx/429 means the
 *  session state is unknown and must be retried, not downgraded. */
export function authFailureStatus(httpStatusCode: number | null): "anonymous" | "unknown" {
  return httpStatusCode === 401 || httpStatusCode === 403 ? "anonymous" : "unknown";
}

export const ACCOUNT_HOME = "/account";

/**
 * Validate a customer post-login/register return path (?next=).
 * Open-redirect safe: only same-origin relative paths are accepted —
 * must start with a single "/", no backslashes, no whitespace/control
 * characters, no encoded separators or dot-segments, and never bounce
 * back to /login or /register (redirect loop). Anything else falls
 * back to /account.
 */
export function validateCustomerNextPath(candidate: unknown): string {
  if (typeof candidate !== "string") return ACCOUNT_HOME;
  const raw = candidate.trim();
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return ACCOUNT_HOME;
  if (/[\s\\]/.test(raw)
      || [...raw].some((c) => { const n = c.charCodeAt(0); return n < 32 || n === 127; })) {
    return ACCOUNT_HOME;
  }
  let url: URL;
  try {
    url = new URL(raw, "http://local.invalid");
  } catch {
    return ACCOUNT_HOME;
  }
  if (url.origin !== "http://local.invalid") return ACCOUNT_HOME;
  let decoded: string;
  try {
    decoded = decodeURIComponent(url.pathname);
  } catch {
    return ACCOUNT_HOME;
  }
  if (decoded.includes("\\") || decoded.includes("//")) return ACCOUNT_HOME;
  if (decoded.split("/").some((s) => s === "." || s === "..")) return ACCOUNT_HOME;
  if (decoded === "/login" || decoded.startsWith("/login/")
      || decoded === "/register" || decoded.startsWith("/register/")) {
    return ACCOUNT_HOME;
  }
  return `${url.pathname}${url.search}${url.hash}`;
}
