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
    await register("a@b.c", "secret", "A");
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
});
