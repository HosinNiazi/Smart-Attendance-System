import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  base32Decode,
  base32Encode,
  buildOtpAuthUrl,
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  generateTotp,
  generateTotpSecret,
  hashRecoveryCode,
  hotp,
  normalizeRecoveryCode,
  verifyTotp,
} from "../src/mfa.js";

// RFC 6238 reference secret: the ASCII string "12345678901234567890".
const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

test("base32 round-trips arbitrary bytes", () => {
  for (const size of [1, 5, 10, 20, 32]) {
    const data = crypto.randomBytes(size);
    assert.deepEqual(base32Decode(base32Encode(data)), data);
  }
});

test("base32 accepts lowercase, spaces and padding from manual entry", () => {
  assert.deepEqual(
    base32Decode("gezd gnbv gy3t qojq gezd gnbv gy3t qojq===="),
    Buffer.from("12345678901234567890", "ascii"),
  );
});

test("hotp matches the RFC 4226 test vectors", () => {
  // Counter values 0..9 for the RFC secret.
  const expected = [
    "755224",
    "287082",
    "359152",
    "969429",
    "338314",
    "254676",
    "287922",
    "162583",
    "399871",
    "520489",
  ];
  expected.forEach((code, counter) => {
    assert.equal(hotp(RFC_SECRET, counter), code);
  });
});

test("TOTP matches the RFC 6238 SHA-1 vectors", () => {
  const vectors = [
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
  ];
  for (const [time, expected] of vectors) {
    assert.equal(generateTotp(RFC_SECRET, { time: time * 1000, digits: 8 }), expected);
  }
});

test("verifyTotp accepts the current step and one step of clock drift", () => {
  const secret = generateTotpSecret();
  const now = 1_700_000_000_000;
  const code = generateTotp(secret, { time: now });
  assert.equal(verifyTotp(secret, code, { time: now }), true);
  assert.equal(verifyTotp(secret, code, { time: now + 30_000 }), true);
  assert.equal(verifyTotp(secret, code, { time: now - 30_000 }), true);
  assert.equal(verifyTotp(secret, code, { time: now + 90_000 }), false);
  assert.equal(verifyTotp(secret, "000000", { time: now }), false);
  assert.equal(verifyTotp(secret, "abcdef", { time: now }), false);
});

test("verifyTotp rejects a malformed secret instead of throwing", () => {
  assert.equal(verifyTotp("not-base32!!", "123456"), false);
});

test("otpauth URL carries the secret, issuer and standard parameters", () => {
  const url = new URL(
    buildOtpAuthUrl({
      secret: RFC_SECRET,
      accountName: "admin@example.com",
      issuer: "Hozorban",
    }),
  );
  assert.equal(url.protocol, "otpauth:");
  assert.equal(url.host, "totp");
  assert.equal(decodeURIComponent(url.pathname).replace(/^\//, ""), "Hozorban:admin@example.com");
  assert.equal(url.searchParams.get("secret"), RFC_SECRET);
  assert.equal(url.searchParams.get("issuer"), "Hozorban");
  assert.equal(url.searchParams.get("digits"), "6");
  assert.equal(url.searchParams.get("period"), "30");
});

test("generated secrets are unique and usable", () => {
  const a = generateTotpSecret();
  const b = generateTotpSecret();
  assert.notEqual(a, b);
  assert.equal(base32Decode(a).length, 20);
  const code = generateTotp(a);
  assert.equal(verifyTotp(a, code, { time: Date.now() }), true);
});

test("recovery codes are ten unique, readable single-use values", () => {
  const codes = generateRecoveryCodes();
  assert.equal(codes.length, 10);
  assert.equal(new Set(codes).size, 10);
  for (const code of codes) {
    assert.match(code, /^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
  }
});

test("recovery code hashing ignores case, spaces and dashes", () => {
  const code = "ABCDE-FGHJK";
  assert.equal(normalizeRecoveryCode(" abcde fghjk "), "ABCDEFGHJK");
  assert.equal(hashRecoveryCode(code), hashRecoveryCode("abcde fghjk"));
  assert.notEqual(hashRecoveryCode(code), hashRecoveryCode("ABCDE-FGHJL"));
});

test("TOTP secrets survive encryption and tampering is rejected", () => {
  const key = crypto.randomBytes(32);
  const secret = generateTotpSecret();
  const sealed = encryptSecret(secret, key);
  assert.equal(decryptSecret(sealed, key), secret);
  assert.equal(decryptSecret(sealed, crypto.randomBytes(32)), null);
  const parts = sealed.split(".");
  parts[3] = Buffer.from("tampered").toString("base64url");
  assert.equal(decryptSecret(parts.join("."), key), null);
  assert.equal(decryptSecret("garbage", key), null);
});
