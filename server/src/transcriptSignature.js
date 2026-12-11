// Transcript signing.
//
// We use a keyed HMAC-SHA256 over a canonical JSON payload. This is a
// tamper-evident, verifiable electronic signature (level 1). It is deliberately
// isolated behind two functions (`signPayload` / `verifyPayload`) so a future
// PKI/CA-backed signature can replace it without touching the routes.
import crypto from "node:crypto";

/**
 * JSON with object keys sorted recursively, so the same logical payload always
 * produces the same bytes regardless of insertion order.
 */
export function canonicalize(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${canonicalize(value[key])}`)
    .join(",")}}`;
}

export function signPayload(payload, key) {
  return crypto
    .createHmac("sha256", key)
    .update(canonicalize(payload), "utf8")
    .digest("hex");
}

export function verifyPayload(payload, signature, key) {
  if (!signature) return false;
  const expected = signPayload(payload, key);
  const given = Buffer.from(String(signature));
  const wanted = Buffer.from(expected);
  return given.length === wanted.length && crypto.timingSafeEqual(given, wanted);
}

/** Stable digest used to detect whether a stored transcript is out of date. */
export function payloadFingerprint(payload) {
  return crypto.createHash("sha256").update(canonicalize(payload), "utf8").digest("hex");
}

/**
 * Human-friendly, non-secret verification code derived from the signature.
 * Displayed on the printed transcript and encoded in the QR link.
 */
export function makeVerificationCode(signature) {
  const digest = crypto
    .createHash("sha256")
    .update(String(signature), "utf8")
    .digest("hex")
    .slice(0, 12)
    .toUpperCase();
  return digest.replace(/(.{4})(?=.)/g, "$1-");
}
