// ─────────────────────────────────────────────────────────────────────────────
// Django API client. Same-origin by design: VITE_API_BASE_URL points at
// the API path (e.g. "/api/v1") and the dev/preview server proxies it to
// Django (vite.config.js); production rewrites /api to the backend.
// Requests send cookies (credentials: "include") + the CSRF token cookie.
//
// API mode is ON only when VITE_API_BASE_URL is configured. Without it,
// production shows honest empty states; the labelled demo fixture
// (src/data/fixtures/) loads only in dev or with VITE_DEMO_CATALOG=true
// and is excluded from production bundles without that flag.
//
// FE-24/CT-12: every request has a timeout (AbortController), network /
// timeout / HTTP failures are distinguished, 429 carries Retry-After,
// and errorMessageKey() maps failures to localized copy — raw server
// text is never shown to customers (FE-37).
// ─────────────────────────────────────────────────────────────────────────────
const viteEnv = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};
const rawBase: string = viteEnv.VITE_API_BASE_URL ?? "";
export const API_BASE: string = rawBase.replace(/\/+$/, "");
export const apiEnabled: boolean = API_BASE.length > 0;
/** Demo catalog fallback inside API mode — explicit opt-in only. */
export const demoFallbackInApiMode: boolean = viteEnv.VITE_DEMO_CATALOG === "true";

export type ApiErrorCode = "http" | "timeout" | "network" | "aborted" | "pagination";
export class ApiError extends Error {
  status: number;
  body: unknown;
  code: ApiErrorCode;
  retryAfterSeconds: number | null;
  constructor(status: number, body: unknown, code: ApiErrorCode = "http", retryAfterSeconds: number | null = null) {
    super(`API ${code} ${status}`);
    this.status = status;
    this.body = body;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** Localized message key for a failed request (ar/en via i18n). */
export function errorMessageKey(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === "timeout") return "shop.errorTimeout";
    if (err.code === "network" || err.code === "aborted") return "shop.errorNetwork";
    if (err.status === 429) return "shop.errorRateLimited";
    if (err.status === 401 || err.status === 403) return "shop.errorAuth";
    if (err.status === 404) return "shop.errorNotFound";
    if (err.status >= 500) return "shop.errorServer";
    if (err.status === 400 || err.status === 422) return "shop.errorValidation";
  }
  return "shop.orderErrorGeneric";
}

/** Field-level errors from a DRF-style body, for form mapping (FE-45).
 *  Returns {} when the body carries no usable field detail. */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError) || !err.body || typeof err.body !== "object") return {};
  const b = err.body as Record<string, unknown>;
  const details = (b.error as Record<string, unknown> | undefined)?.details ?? b.details ?? b;
  if (!details || typeof details !== "object") return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(details as Record<string, unknown>)) {
    if (Array.isArray(v) && typeof v[0] === "string") out[k] = v[0];
    else if (typeof v === "string") out[k] = v;
  }
  return out;
}

/** All messages per field (password validators can return several). */
export function fieldErrorLists(err: unknown): Record<string, string[]> {
  if (!(err instanceof ApiError) || !err.body || typeof err.body !== "object") return {};
  const b = err.body as Record<string, unknown>;
  const details = (b.error as Record<string, unknown> | undefined)?.details ?? b.details ?? b;
  if (!details || typeof details !== "object") return {};
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(details as Record<string, unknown>)) {
    if (Array.isArray(v)) out[k] = v.filter((x): x is string => typeof x === "string");
    else if (typeof v === "string") out[k] = [v];
  }
  return out;
}

/** Machine-readable error code from a backend error body, wherever the
 *  backend nests it ({code}, {error:{code}}, {detail:{code}}…). Only a
 *  short snake_case string is accepted; raw server text is never shown. */
export function apiErrorCode(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null;
  const seen = new Set<unknown>();
  const walk = (v: unknown, depth: number): string | null => {
    if (!v || typeof v !== "object" || depth > 4 || seen.has(v)) return null;
    seen.add(v);
    const rec = v as Record<string, unknown>;
    for (const key of ["code", "error_code"]) {
      const val = rec[key];
      if (typeof val === "string" && /^[a-z][a-z0-9_]{2,60}$/.test(val)) return val;
    }
    for (const key of ["error", "detail", "details"]) {
      const found = walk(rec[key], depth + 1);
      if (found) return found;
    }
    return null;
  };
  return walk(err.body, 0);
}

/** HTTP status of an ApiError, or null for network/timeout failures. */
export function httpStatus(err: unknown): number | null {
  return err instanceof ApiError && err.code === "http" ? err.status : null;
}

/** Login rejected because the account exists but its email is not
 *  verified yet (backend error code email_not_verified). */
export function isEmailNotVerified(err: unknown): boolean {
  return apiErrorCode(err) === "email_not_verified";
}

/** «guest_limit» refusal from guest checkout → localized message key.
 *  The server sends error.code = "guest_limit" with details.limit; the
 *  customer gets copy that says what to do (sign in / finish open
 *  orders) instead of the generic "invalid request". */
export function guestLimitMessageKey(err: unknown): string | null {
  if (!(err instanceof ApiError) || err.status !== 400) return null;
  const b = err.body as { error?: { code?: string; details?: { limit?: string } } } | null | undefined;
  if (b?.error?.code !== "guest_limit") return null;
  return b.error.details?.limit === "open_orders"
    ? "shop.guestLimitOpenOrders"
    : "shop.guestLimitUnits";
}

/** Window event fired when a request says the session is gone (401).
 *  AuthContext listens and flips the UI to signed-out instead of
 *  leaving a stale "signed in" screen behind (2026-12-14). */
export const AUTH_EXPIRED_EVENT = "harraz:auth-expired";

/** Endpoints that legitimately answer 401/400 without the session being
 *  expired: a failed sign-in must not sign the visitor out. */
const AUTH_ENTRY_PATHS = new Set([
  "/auth/login/", "/auth/wholesale/login/",
  "/auth/register/", "/auth/wholesale/register/",
  "/auth/verify-email-code/", "/auth/resend-email-code/",
  "/auth/password-reset/", "/auth/password-reset/confirm/",
  "/auth/password-reset/whatsapp/",
  "/auth/password-reset/whatsapp/verify/",
  "/auth/password-reset/whatsapp/confirm/",
  "/auth/verify-email/", "/auth/verify-email/confirm/",
]);

function announceSessionExpired(path: string) {
  const bare = path.split("?")[0];
  if (AUTH_ENTRY_PATHS.has(bare)) return;
  try { window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT)); } catch { /* no window (tests/SSR) */ }
}

function csrfToken(): string {
  const m = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

export interface ApiFetchInit extends RequestInit { timeoutMs?: number }

export async function apiFetch<T>(path: string, init: ApiFetchInit = {}): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers: Record<string, string> = { Accept: "application/json", ...(init.headers as Record<string, string> | undefined) };
  if (init.body) headers["Content-Type"] = "application/json";
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) headers["X-CSRFToken"] = csrfToken();
  const timeoutMs = init.timeoutMs ?? (method === "GET" ? 15000 : 30000);
  const controller = new AbortController();
  let timedOut = false;
  const timer = window.setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  const onCallerAbort = () => controller.abort();
  if (init.signal) {
    if (init.signal.aborted) controller.abort();
    else init.signal.addEventListener("abort", onCallerAbort, { once: true });
  }
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...init, method, headers, credentials: "include", signal: controller.signal });
  } catch (e) {
    if (timedOut) throw new ApiError(0, null, "timeout");
    if ((e as Error)?.name === "AbortError") throw new ApiError(0, null, "aborted");
    throw new ApiError(0, null, "network");
  } finally {
    window.clearTimeout(timer);
    init.signal?.removeEventListener("abort", onCallerAbort);
  }
  const text = await res.text();
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!res.ok) {
    const ra = Number(res.headers.get("Retry-After"));
    if (res.status === 401) announceSessionExpired(path);
    throw new ApiError(res.status, body, "http", Number.isFinite(ra) && ra > 0 ? ra : null);
  }
  return body as T;
}

/** DRF PageNumberPagination envelope. */
export interface Page<T> { count: number; next: string | null; results: T[] }

const MAX_PAGES = 100;
/** Fetch every page (FE-48/CT-11 + 2026-12-12 mobile fix).
 *  Sequential page-following meant 28 back-to-back requests for the
 *  553-product catalog and an empty-looking store on mobile. Now:
 *  first page, then the remaining pages in parallel (concurrency 6)
 *  using the envelope count. Hard page cap + shape guards stay;
 *  errors are thrown, never silently truncated. Falls back to
 *  following `next` when count/page-size math is unavailable. */
export async function fetchAllPages<T>(path: string, timeoutMs?: number): Promise<T[]> {
  const first: Page<T> | T[] = await apiFetch<Page<T> | T[]>(path, { timeoutMs });
  if (Array.isArray(first)) return [...first];
  if (!first || !Array.isArray(first.results)) throw new ApiError(0, null, "pagination");
  const out: T[] = [...first.results];
  if (!first.next) return out;
  const perPage = first.results.length;
  const totalPages = perPage > 0 && typeof first.count === "number"
    ? Math.ceil(first.count / perPage) : 0;
  if (totalPages > 1 && totalPages <= MAX_PAGES) {
    const sep = path.includes("?") ? "&" : "?";
    const pageNums = Array.from({ length: totalPages - 1 }, (_, i) => i + 2);
    const byPage = new Map<number, T[]>();
    let cursor = 0;
    const worker = async () => {
      while (cursor < pageNums.length) {
        const n = pageNums[cursor++];
        const page: Page<T> | T[] = await apiFetch<Page<T> | T[]>(`${path}${sep}page=${n}`, { timeoutMs });
        if (Array.isArray(page) || !page || !Array.isArray(page.results)) {
          throw new ApiError(0, null, "pagination");
        }
        byPage.set(n, page.results);
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, pageNums.length) }, worker));
    for (const n of pageNums) out.push(...(byPage.get(n) ?? []));
    return out;
  }
  // Fallback: follow `next` sequentially with cycle detection.
  const visited = new Set<string>([path]);
  let rel: string | null = toApiRelative(first.next);
  while (rel) {
    if (visited.has(rel) || visited.size >= MAX_PAGES) throw new ApiError(0, null, "pagination");
    visited.add(rel);
    const page: Page<T> | T[] = await apiFetch<Page<T> | T[]>(rel, { timeoutMs });
    if (Array.isArray(page)) { out.push(...page); break; }
    if (!page || !Array.isArray(page.results)) throw new ApiError(0, null, "pagination");
    out.push(...page.results);
    if (!page.next) break;
    rel = toApiRelative(page.next);
    if (!rel) throw new ApiError(0, null, "pagination");
  }
  return out;
}

function toApiRelative(next: string): string | null {
  try {
    const base = API_BASE.startsWith("http") ? API_BASE : `${window.location.origin}${API_BASE}`;
    const u = new URL(next, `${base}/`);
    const basePath = new URL(base).pathname.replace(/\/+$/, "");
    if (basePath && u.pathname.startsWith(`${basePath}/`)) return u.pathname.slice(basePath.length) + u.search;
    if (basePath && u.pathname === basePath) return `/${u.search}`;
    // Absolute next on the API origin without the base prefix: use as-is
    // only when it still looks like an API path.
    return u.pathname + u.search;
  } catch { return null; }
}
