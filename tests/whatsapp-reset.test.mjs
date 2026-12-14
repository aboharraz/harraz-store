// WhatsApp password reset (2026-12-14): the pure phone helpers, the three
// endpoint contracts the wizard calls, the new failure copy keys, and
// ar/en parity for every string the screens render.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ApiError } from "../src/services/api/client.ts";
import {
  confirmWhatsAppReset, requestWhatsAppReset, verifyWhatsAppResetCode,
} from "../src/services/api/authApi.ts";
import { authFailureKey } from "../src/utils/authFailure.ts";
import {
  EGYPT_DIALLING_CODE, maskPhone, toE164Egyptian, toLocalEgyptian,
} from "../src/utils/whatsappReset.ts";

const ar = JSON.parse(readFileSync(new URL("../src/i18n/locales/ar.json", import.meta.url), "utf8"));
const en = JSON.parse(readFileSync(new URL("../src/i18n/locales/en.json", import.meta.url), "utf8"));

test("the dialling code is Egypt and the API speaks the local form", () => {
  assert.equal(EGYPT_DIALLING_CODE, "+20");
  assert.equal(toLocalEgyptian("01012345678"), "01012345678");
  assert.equal(toLocalEgyptian("+201012345678"), "01012345678");
  assert.equal(toLocalEgyptian("201012345678"), "01012345678");
  assert.equal(toLocalEgyptian("00201012345678"), "01012345678");
  assert.equal(toLocalEgyptian("0101 234 5678"), "01012345678");
  assert.equal(toLocalEgyptian("٠١٠١٢٣٤٥٦٧٨"), "01012345678");
  assert.equal(toLocalEgyptian("0101234567"), null);
  assert.equal(toLocalEgyptian("02012345678"), null);
  assert.equal(toLocalEgyptian(""), null);
});

test("toE164Egyptian produces what Meta expects", () => {
  assert.equal(toE164Egyptian("01012345678"), "201012345678");
  assert.equal(toE164Egyptian("01112345678"), "201112345678");
  assert.equal(toE164Egyptian("01212345678"), "201212345678");
  assert.equal(toE164Egyptian("01512345678"), "201512345678");
  assert.equal(toE164Egyptian("+20 101 234 5678"), "201012345678");
  assert.equal(toE164Egyptian("1012345678"), "201012345678");
  assert.equal(toE164Egyptian("01312345678"), null);
});

test("maskPhone keeps the number recognisable but hides the middle", () => {
  assert.equal(maskPhone("01012345678"), "0101 *** 678");
  assert.equal(maskPhone("+201012345678"), "0101 *** 678");
  assert.equal(maskPhone("123"), "123");
});

test("the three endpoints hit the contract paths with the right bodies", async () => {
  const calls = [];
  globalThis.window = globalThis;
  globalThis.document = { cookie: "csrftoken=test-csrf-value" };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    const body = String(url).endsWith("/verify/")
      ? JSON.stringify({ reset_token: "tok-1", expires_in: 900 })
      : String(url).endsWith("/whatsapp/")
        ? JSON.stringify({ detail: "generic", retry_after: 60 })
        : "";
    return { ok: true, status: String(url).endsWith("/confirm/") ? 204 : 200, headers: { get: () => null }, text: async () => body };
  };
  try {
    const request = await requestWhatsAppReset("01012345678");
    const verify = await verifyWhatsAppResetCode("01012345678", "123456");
    await confirmWhatsAppReset("tok-1", "An0ther!Passphrase-77");
    assert.equal(request.retry_after, 60);
    assert.equal(verify.reset_token, "tok-1");
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.deepEqual(calls.map((c) => [c.init.method, c.url]), [
    ["POST", "/auth/password-reset/whatsapp/"],
    ["POST", "/auth/password-reset/whatsapp/verify/"],
    ["POST", "/auth/password-reset/whatsapp/confirm/"],
  ]);
  assert.deepEqual(JSON.parse(calls[0].init.body), { phone: "01012345678" });
  assert.deepEqual(JSON.parse(calls[1].init.body), { phone: "01012345678", code: "123456" });
  assert.deepEqual(JSON.parse(calls[2].init.body),
    { reset_token: "tok-1", new_password: "An0ther!Passphrase-77" });
  for (const call of calls) assert.equal(call.init.credentials, "include");
});

test("new failure codes map to their own copy", () => {
  assert.equal(authFailureKey(new ApiError(503, {
    error: { code: "whatsapp_unavailable", message: "x", details: {} },
  })), "auth.whatsappUnavailable");
  assert.equal(authFailureKey(new ApiError(400, {
    error: { code: "used_token", details: {} },
  })), "auth.resetTokenExpired");
  assert.equal(authFailureKey(new ApiError(400, {
    error: { code: "expired_token", details: {} },
  })), "auth.resetTokenExpired");
  assert.equal(authFailureKey(new ApiError(400, {
    error: { code: "invalid_token", details: {} },
  })), "auth.resetLinkInvalid");
});

test("every new screen string exists in Arabic and English", () => {
  const keys = [
    "forgotTitle", "forgotBody", "countryCode", "countryEgypt",
    "sendWhatsappCode", "whatsappCodeSent", "whatsappCodeBody",
    "verifyWhatsappTitle", "useEmailInstead", "useWhatsappInstead",
    "changeNumber", "forgotWhatsappCta", "whatsappUnavailable",
    "resetTokenExpired",
  ];
  for (const key of keys) {
    assert.ok(ar.auth[key], `ar.auth.${key}`);
    assert.ok(en.auth[key], `en.auth.${key}`);
    assert.notEqual(ar.auth[key], en.auth[key], `ar/en differ for ${key}`);
  }
  // Arabic strings are actually Arabic.
  assert.match(ar.auth.forgotTitle, /[\u0600-\u06FF]/);
  // The whole auth namespace stays in parity.
  assert.deepEqual(Object.keys(ar.auth).sort(), Object.keys(en.auth).sort());
});
