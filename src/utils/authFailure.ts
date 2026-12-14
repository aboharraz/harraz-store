// Failure classification shared by every auth screen (2026-12-14).
//
// Pure functions only — no React, no DOM — so the node:test harness can
// cover them directly (tests/auth-hardening.test.mjs). The screens use
// these to turn a backend answer into (a) the localized sentence the
// customer reads and (b) the countdown that disables the button.
import { ApiError, apiErrorCode, httpStatus } from "../services/api/client.ts";

function detailsOf(err: unknown): Record<string, unknown> {
  if (!(err instanceof ApiError)) return {};
  const body = err.body;
  if (!body || typeof body !== "object") return {};
  const error = (body as Record<string, unknown>).error;
  if (!error || typeof error !== "object") return {};
  const details = (error as Record<string, unknown>).details;
  return details && typeof details === "object" ? (details as Record<string, unknown>) : {};
}

function positiveInt(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

/** Seconds the server asked us to wait (Retry-After header or
 *  error.details.retry_after). Null when the answer carried neither. */
export function retryAfterSeconds(err: unknown): number | null {
  if (err instanceof ApiError && err.retryAfterSeconds != null) {
    const fromHeader = positiveInt(err.retryAfterSeconds);
    if (fromHeader !== null) return fromHeader;
  }
  return positiveInt(detailsOf(err).retry_after);
}

/** Wrong-code tries left, when the server reports them. */
export function attemptsRemaining(err: unknown): number | null {
  const raw = detailsOf(err).attempts_remaining;
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

/** Localized message key for a failed sign-in / code / reset attempt.
 *  Raw server text is never shown; unknown 4xx codes stay generic. */
export function authFailureKey(err: unknown): string {
  const code = (apiErrorCode(err) ?? "").toLowerCase();
  const status = httpStatus(err);
  if (code === "account_locked") return "auth.accountLocked";
  if (code === "rate_limited" || status === 429) return "auth.rateLimited";
  if (code === "email_not_verified") return "auth.emailNotVerified";
  if (code === "whatsapp_unavailable") return "auth.whatsappUnavailable";
  if (code === "used_token" || code === "expired_token") return "auth.resetTokenExpired";
  if (code === "invalid_token" || code === "signature_failed") return "auth.resetLinkInvalid";
  if (code === "resend_too_soon") return "auth.codeResendSoon";
  if (code.includes("too_many") || code.includes("attempt")) return "auth.codeTooMany";
  if (code.includes("expir")) return "auth.codeExpired";
  if (code === "invalid_code") return "auth.codeInvalid";
  if (code === "invalid_credentials") return "auth.loginError";
  if (status !== null && status >= 400 && status < 500) return "auth.codeInvalid";
  return "shop.orderErrorGeneric";
}

/** mm:ss for a whole-second countdown (0:07, 1:05, 12:00). */
export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(Number(totalSeconds) || 0));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** Keys whose sentence carries a {n} countdown placeholder. */
const WITH_WAIT = new Set(["auth.accountLocked", "auth.rateLimited"]);

/** Ready-to-render sentence for a failed attempt. Uses the server's wait
 *  time when it sent one, and the no-wait wording when it did not. */
export function authFailureMessage(
  err: unknown, t: (key: string) => string,
): string {
  const key = authFailureKey(err);
  if (!WITH_WAIT.has(key)) return t(key);
  const seconds = retryAfterSeconds(err);
  if (seconds && seconds > 0) return t(key).replace("{n}", formatCountdown(seconds));
  return t(`${key}NoWait`);
}
