// Account-flow hardening (2026-12-14): pure failure classification, the
// countdown helpers the auth screens use, the new auth endpoints, and the
// session-expiry signal. node:test + no DOM renderer, so everything under
// test here is deliberately pure or fetch-shaped.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiError, AUTH_EXPIRED_EVENT, apiFetch } from "../src/services/api/client.ts";
import {
  changePassword,
  confirmPasswordReset,
  logoutEverywhere,
  requestPasswordReset,
  resendEmailCode,
} from "../src/services/api/authApi.ts";
import {
  attemptsRemaining,
  authFailureKey,
  authFailureMessage,
  formatCountdown,
  retryAfterSeconds,
} from "../src/utils/authFailure.ts";

const locked = () => new ApiError(429, {
  error: { code: "account_locked", message: "locked", details: { retry_after: 42 } },
}, "http", 42);

test("retryAfterSeconds reads the header, then error.details.retry_after", () => {
  assert.equal(retryAfterSeconds(locked()), 42);
  assert.equal(retryAfterSeconds(new ApiError(429, {
    error: { code: "rate_limited", details: { retry_after: 17 } },
  }, "http", null)), 17);
  assert.equal(retryAfterSeconds(new ApiError(400, { error: { code: "invalid_code", details: {} } })), null);
  assert.equal(retryAfterSeconds(new Error("boom")), null);
  assert.equal(retryAfterSeconds(new ApiError(429, { error: { details: { retry_after: 0 } } }, "http", 0)), null);
});

test("attemptsRemaining reports the tries left on a wrong code", () => {
  assert.equal(attemptsRemaining(new ApiError(400, {
    error: { code: "invalid_code", details: { attempts_remaining: 3 } },
  })), 3);
  assert.equal(attemptsRemaining(new ApiError(400, {
    error: { code: "too_many_attempts", details: { attempts_remaining: 0 } },
  })), 0);
  assert.equal(attemptsRemaining(new Error("boom")), null);
});

test("authFailureKey maps backend codes to localized keys", () => {
  assert.equal(authFailureKey(locked()), "auth.accountLocked");
  assert.equal(authFailureKey(new ApiError(429, { error: { code: "rate_limited" } })), "auth.rateLimited");
  assert.equal(authFailureKey(new ApiError(400, { error: { code: "email_not_verified" } })), "auth.emailNotVerified");
  assert.equal(authFailureKey(new ApiError(400, { error: { code: "invalid_code" } })), "auth.codeInvalid");
  assert.equal(authFailureKey(new ApiError(400, { error: { code: "expired_code" } })), "auth.codeExpired");
  assert.equal(authFailureKey(new ApiError(400, { error: { code: "too_many_attempts" } })), "auth.codeTooMany");
  assert.equal(authFailureKey(new ApiError(400, { error: { code: "invalid_token" } })), "auth.resetLinkInvalid");
  assert.equal(authFailureKey(new ApiError(400, { error: { code: "invalid_credentials" } })), "auth.loginError");
  assert.equal(authFailureKey(new ApiError(400, { error: { code: "whatever" } })), "auth.codeInvalid");
  assert.equal(authFailureKey(new Error("boom")), "shop.orderErrorGeneric");
});

test("formatCountdown renders mm:ss", () => {
  assert.equal(formatCountdown(7), "0:07");
  assert.equal(formatCountdown(65), "1:05");
  assert.equal(formatCountdown(900), "15:00");
  assert.equal(formatCountdown(-3), "0:00");
});

test("authFailureMessage fills the wait time and falls back when absent", () => {
  const t = (key) => ({
    "auth.accountLocked": "wait {n} then retry",
    "auth.accountLockedNoWait": "wait a bit then retry",
    "auth.codeInvalid": "wrong code",
  }[key] ?? key);
  assert.equal(authFailureMessage(locked(), t), "wait 0:42 then retry");
  assert.equal(authFailureMessage(new ApiError(429, {
    error: { code: "account_locked", details: {} },
  }), t), "wait a bit then retry");
  assert.equal(authFailureMessage(new ApiError(400, { error: { code: "invalid_code" } }), t), "wrong code");
});

test("new account endpoints hit the contract paths", async () => {
  const calls = [];
  globalThis.window = globalThis;
  globalThis.document = { cookie: "csrftoken=test-csrf-value" };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    const body = String(url).endsWith("/auth/resend-email-code/")
      ? JSON.stringify({ detail: "generic", retry_after: 60 })
      : JSON.stringify({ revoked: 2 });
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => body };
  };
  try {
    const resend = await resendEmailCode("a@b.c");
    await logoutEverywhere();
    await changePassword("old-secret", "new-secret-123");
    await requestPasswordReset("a@b.c");
    await confirmPasswordReset("MQ", "tok", "new-secret-123");
    assert.equal(resend.retry_after, 60);
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.deepEqual(calls.map((c) => [c.init.method, c.url]), [
    ["POST", "/auth/resend-email-code/"],
    ["POST", "/auth/logout-everywhere/"],
    ["POST", "/auth/change-password/"],
    ["POST", "/auth/password-reset/"],
    ["POST", "/auth/password-reset/confirm/"],
  ]);
  assert.deepEqual(JSON.parse(calls[2].init.body),
    { current_password: "old-secret", new_password: "new-secret-123" });
  assert.deepEqual(JSON.parse(calls[4].init.body),
    { uid: "MQ", token: "tok", new_password: "new-secret-123" });
  for (const call of calls) assert.equal(call.init.credentials, "include");
});

test("a 401 from a protected endpoint announces the expired session", async () => {
  // Minimal window: the client only needs timers and an event target.
  const seen = [];
  const handlers = [];
  globalThis.window = {
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    addEventListener: (name, fn) => { if (name === AUTH_EXPIRED_EVENT) handlers.push(fn); },
    removeEventListener: () => {},
    dispatchEvent: (event) => {
      if (event.type === AUTH_EXPIRED_EVENT) handlers.forEach((fn) => fn(event));
      return true;
    },
  };
  globalThis.document = { cookie: "csrftoken=test-csrf-value" };
  const listener = () => seen.push("expired");
  globalThis.window.addEventListener(AUTH_EXPIRED_EVENT, listener);
  const originalFetch = globalThis.fetch;
  const reply = (status) => async () => ({
    ok: false, status, headers: { get: () => null },
    text: async () => JSON.stringify({ error: { code: "not_authenticated" } }),
  });
  try {
    globalThis.fetch = async () => reply(401)();
    await assert.rejects(() => apiFetch("/orders/"));
    assert.equal(seen.length, 1);
    await assert.rejects(() => apiFetch("/auth/login/", { method: "POST", body: "{}" }));
    assert.equal(seen.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
