// Phase 6B — admin auth refactor: pure guard/redirect logic + authApi
// endpoint paths. The harness is node:test with no DOM/React renderer,
// so ProtectedRoute/LoginPage rendering itself is not exercised here;
// their decisions live in src/routes/authRedirect.ts precisely so they
// can be tested without one.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN_HOME,
  nextPathFromState,
  protectedRouteDecision,
  validateCustomerNextPath,
  validateNextPath,
} from "../src/routes/authRedirect.ts";
import { getMe, isStaffRole, login, logout, register } from "../src/services/api/authApi.ts";

test("protectedRouteDecision maps every auth status", () => {
  assert.equal(protectedRouteDecision("checking"), "checking");
  assert.equal(protectedRouteDecision("offline"), "offline");
  assert.equal(protectedRouteDecision("anonymous"), "login");
  assert.equal(protectedRouteDecision("denied"), "denied");
  assert.equal(protectedRouteDecision("authenticated"), "allow");
  // Unknown/garbage status must fail closed to login, never allow.
  assert.equal(protectedRouteDecision("whatever"), "login");
  assert.equal(protectedRouteDecision(undefined), "login");
});

test("validateNextPath accepts only same-origin /store-ops paths", () => {
  assert.equal(validateNextPath("/store-ops"), "/store-ops");
  assert.equal(validateNextPath("/store-ops/orders"), "/store-ops/orders");
  assert.equal(validateNextPath("/store-ops/orders/HS-1?tab=deposit#top"),
    "/store-ops/orders/HS-1?tab=deposit#top");
  assert.equal(validateNextPath("/store-ops?page=2"), "/store-ops?page=2");
});

test("validateNextPath rejects open-redirect tricks", () => {
  const bad = [
    "https://evil.example/store-ops",
    "http://evil.example",
    "//evil.example/store-ops",
    "///evil.example",
    "/\\evil.example",
    "/store-ops\\@evil.example",
    "\\\\evil.example",
    "javascript:alert(1)",
    "data:text/html;base64,x",
    "/store-ops/../admin",
    "/store-ops/%2e%2e/admin",
    "/store-ops/%2f%2fevil.example",
    "/store-ops/%5cevil.example",
    "/store-ops-evil",
    "/store-opsEvil/orders",
    "/admin",
    "/",
    "",
    "   ",
    "/store-ops/orders\nSet-Cookie: x",
    "/store-ops/login",
    "/store-ops/login?next=/store-ops/orders",
    null, undefined, 42, {}, ["/store-ops/orders"],
  ];
  for (const candidate of bad) {
    assert.equal(validateNextPath(candidate), ADMIN_HOME, JSON.stringify(candidate));
  }
});

test("nextPathFromState extracts and validates router state", () => {
  assert.equal(nextPathFromState({ from: "/store-ops/inventory" }), "/store-ops/inventory");
  assert.equal(
    nextPathFromState({ from: { pathname: "/store-ops/orders", search: "?page=3", hash: "" } }),
    "/store-ops/orders?page=3",
  );
  assert.equal(nextPathFromState({ from: "https://evil.example" }), ADMIN_HOME);
  assert.equal(nextPathFromState(null), ADMIN_HOME);
  assert.equal(nextPathFromState({}), ADMIN_HOME);
});

test("isStaffRole matches backend IsStaffRole roles only", () => {
  for (const role of ["OWNER", "ADMINISTRATOR", "STAFF"]) assert.equal(isStaffRole(role), true, role);
  for (const role of ["CUSTOMER", "WHOLESALE_CUSTOMER", "", null, undefined]) {
    assert.equal(isStaffRole(role), false, String(role));
  }
});

test("authApi hits only the existing /auth/* endpoints, cookie-session style", async () => {
  const calls = [];
  globalThis.window = globalThis;
  globalThis.document = { cookie: "csrftoken=test-csrf-value" };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    const isLogout = String(url).endsWith("/auth/logout/");
    return {
      ok: true,
      status: isLogout ? 204 : 200,
      headers: { get: () => null },
      text: async () => (isLogout ? "" : JSON.stringify({ id: 1, email: "a@b.c", role: "OWNER" })),
    };
  };
  try {
    await getMe();
    await login("a@b.c", "secret");
    await register({ email: "a@b.c", password: "secret", first_name: "A", last_name: "B", phone: "01012345678" });
    await logout();
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.deepEqual(calls.map((c) => [c.init.method, c.url]), [
    ["GET", "/auth/me/"],
    ["POST", "/auth/login/"],
    ["POST", "/auth/register/"],
    ["POST", "/auth/logout/"],
  ]);
  for (const call of calls) {
    // Session cookie rides along; no Authorization/token header is sent.
    assert.equal(call.init.credentials, "include");
    assert.equal(call.init.headers.Authorization, undefined);
  }
  // Mutations carry the CSRF header read from the csrftoken cookie.
  assert.equal(calls[1].init.headers["X-CSRFToken"], "test-csrf-value");
  assert.deepEqual(JSON.parse(calls[1].init.body), { email: "a@b.c", password: "secret" });
  // Retail register sends first/last name + Egyptian phone (2026-12-12).
  assert.deepEqual(JSON.parse(calls[2].init.body), {
    email: "a@b.c", password: "secret", first_name: "A", last_name: "B", phone: "01012345678",
  });
});

test("validateCustomerNextPath: internal paths only, never login/register loops", () => {
  assert.equal(validateCustomerNextPath("/account"), "/account");
  assert.equal(validateCustomerNextPath("/notifications"), "/notifications");
  assert.equal(validateCustomerNextPath("/checkout?x=1"), "/checkout?x=1");
  for (const bad of [
    "https://evil.example/account", "//evil.example", "/\\evil.example",
    "javascript:alert(1)", "/login", "/register", "/login?next=/account",
    "/%2e%2e/account", "", null, undefined, 42,
  ]) {
    assert.equal(validateCustomerNextPath(bad), "/account", JSON.stringify(bad));
  }
});

// ── Email OTP + wholesale approval (2026-12-12) ─────────────────────────────
import {
  applyWholesale, approveWholesaleRequest, isVerificationRequired,
  isWholesaleUser, listWholesaleRequests, reapplyWholesale,
  registerWholesale, rejectWholesaleRequest, resendEmailCode,
  verifyEmailCode, wholesaleStatusOf,
} from "../src/services/api/authApi.ts";
import { ApiError, apiErrorCode, isEmailNotVerified } from "../src/services/api/client.ts";
import { sanitizeCode } from "../src/utils/otpCode.ts";

test("isVerificationRequired distinguishes OTP register answer from Profile", () => {
  assert.equal(isVerificationRequired({ verification_required: true, email: "a@b.c" }), true);
  assert.equal(isVerificationRequired({ id: 1, email: "a@b.c", role: "CUSTOMER" }), false);
  assert.equal(isVerificationRequired(null), false);
  assert.equal(isVerificationRequired(undefined), false);
});

test("wholesaleStatusOf: explicit status wins; prices only when approved", () => {
  const base = { id: 1, email: "a@b.c", first_name: "A", last_name: "", is_wholesale_approved: false };
  // Pending applicant with a legacy is_wholesale flag must NOT unlock.
  assert.equal(wholesaleStatusOf({ ...base, role: "WHOLESALE_CUSTOMER", is_wholesale: true, wholesale_status: "pending" }), "pending");
  assert.equal(isWholesaleUser({ ...base, role: "WHOLESALE_CUSTOMER", is_wholesale: true, wholesale_status: "pending" }), false);
  assert.equal(isWholesaleUser({ ...base, role: "WHOLESALE_CUSTOMER", wholesale_status: "rejected" }), false);
  assert.equal(isWholesaleUser({ ...base, role: "CUSTOMER", wholesale_status: "approved" }), true);
  // OWNER with no wholesale request: none, no wholesale prices.
  assert.equal(wholesaleStatusOf({ ...base, role: "OWNER", wholesale_status: "none" }), "none");
  assert.equal(isWholesaleUser({ ...base, role: "OWNER" }), false);
  // Legacy profiles without the field fall back to the old flags.
  assert.equal(wholesaleStatusOf({ ...base, role: "WHOLESALE_CUSTOMER", is_wholesale_approved: true }), "approved");
  assert.equal(wholesaleStatusOf({ ...base, role: "WHOLESALE_CUSTOMER" }), "pending");
  assert.equal(wholesaleStatusOf(null), "none");
});

test("apiErrorCode / isEmailNotVerified read nested backend codes", () => {
  assert.equal(isEmailNotVerified(new ApiError(403, { code: "email_not_verified" })), true);
  assert.equal(isEmailNotVerified(new ApiError(403, { error: { code: "email_not_verified" } })), true);
  assert.equal(isEmailNotVerified(new ApiError(401, { detail: "bad credentials" })), false);
  assert.equal(apiErrorCode(new ApiError(400, { code: "code_expired" })), "code_expired");
  assert.equal(apiErrorCode(new Error("boom")), null);
});

test("sanitizeCode keeps 6 digits, normalises Arabic-Indic digits", () => {
  assert.equal(sanitizeCode("123456"), "123456");
  assert.equal(sanitizeCode("12 34-56"), "123456");
  assert.equal(sanitizeCode("١٢٣٤٥٦"), "123456");
  assert.equal(sanitizeCode("12345678"), "123456");
  assert.equal(sanitizeCode("abcdef"), "");
});

test("OTP + wholesale apply/reapply + admin requests hit the contract endpoints", async () => {
  const calls = [];
  globalThis.window = globalThis;
  globalThis.document = { cookie: "csrftoken=test-csrf-value" };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    const body = String(url).endsWith("/admin/wholesale-requests/")
      ? JSON.stringify([{ id: 7, business_name: "Shop", email: "s@b.c", phone: "01012345678", wholesale_status: "pending" }])
      : JSON.stringify({ verification_required: true, email: "a@b.c" });
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => body };
  };
  try {
    const reg = await registerWholesale({
      email: "a@b.c", password: "secret", first_name: "A", last_name: "B",
      phone: "01012345678", business_name: "متجر حراز",
    });
    assert.equal(isVerificationRequired(reg), true);
    await verifyEmailCode("a@b.c", "123456");
    await resendEmailCode("a@b.c");
    await applyWholesale({ business_name: "متجر حراز", phone: "01012345678" });
    await reapplyWholesale({ business_name: "متجر حراز", phone: "01012345678" });
    const requests = await listWholesaleRequests();
    assert.equal(requests.length, 1);
    await approveWholesaleRequest(7);
    await rejectWholesaleRequest(7);
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.deepEqual(calls.map((c) => [c.init.method, c.url]), [
    ["POST", "/auth/wholesale/register/"],
    ["POST", "/auth/verify-email-code/"],
    ["POST", "/auth/resend-email-code/"],
    ["POST", "/auth/wholesale/apply/"],
    ["POST", "/auth/wholesale/reapply/"],
    ["GET", "/admin/wholesale-requests/"],
    ["POST", "/admin/wholesale-requests/7/approve/"],
    ["POST", "/admin/wholesale-requests/7/reject/"],
  ]);
  // Shop name is required and sent on wholesale registration.
  assert.equal(JSON.parse(calls[0].init.body).business_name, "متجر حراز");
  assert.deepEqual(JSON.parse(calls[1].init.body), { email: "a@b.c", code: "123456" });
  assert.deepEqual(JSON.parse(calls[3].init.body), { business_name: "متجر حراز", phone: "01012345678" });
  for (const call of calls) assert.equal(call.init.credentials, "include");
});
