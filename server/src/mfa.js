import crypto from "node:crypto";

// Time-based one-time passwords (RFC 6238) implemented on top of node:crypto so
// the project does not need another runtime dependency. Secrets are base32, as
// expected by every authenticator app.
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

export function base32Decode(input) {
  // Authenticator apps and manual entry add spaces/dashes/lowercase; accept all.
  const clean = String(input || "")
    .toUpperCase()
    .replace(/[\s=.-]/g, "");
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const character of clean) {
    const index = BASE32_ALPHABET.indexOf(character);
    if (index === -1) throw new Error("invalid base32");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(bytes = 20) {
  return base32Encode(crypto.randomBytes(bytes));
}

export function hotp(secret, counter, digits = 6) {
  const key = Buffer.isBuffer(secret) ? secret : base32Decode(secret);
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));
  const digest = crypto.createHmac("sha1", key).update(counterBuffer).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 10 ** digits).padStart(digits, "0");
}

export function generateTotp(
  secret,
  { time = Date.now(), step = 30, digits = 6 } = {},
) {
  return hotp(secret, Math.floor(time / 1000 / step), digits);
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// The ±1 window absorbs small clock differences between the phone and server
// without making a six-digit code valid for much longer.
export function verifyTotp(
  secret,
  token,
  { time = Date.now(), step = 30, digits = 6, window = 1 } = {},
) {
  const code = String(token || "").replace(/\s+/g, "");
  if (!new RegExp(`^\\d{${digits}}$`).test(code)) return false;
  let key;
  try {
    key = base32Decode(secret);
  } catch {
    return false;
  }
  const counter = Math.floor(time / 1000 / step);
  for (let offset = -window; offset <= window; offset += 1) {
    const candidate = counter + offset;
    if (candidate < 0) continue;
    if (safeEqual(hotp(key, candidate, digits), code)) return true;
  }
  return false;
}

export function buildOtpAuthUrl({ secret, accountName, issuer = "Hozorban" }) {
  const label = `${issuer}:${accountName}`;
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: "6",
    period: "30",
  });
  return `otpauth://totp/${encodeURIComponent(label)}?${params.toString()}`;
}

// 10 chars from a 32-symbol alphabet = 50 bits of entropy. Removing 0/O/1/I
// keeps the codes easy to read over the phone.
const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateRecoveryCodes(count = 10) {
  return Array.from({ length: count }, () => {
    const bytes = crypto.randomBytes(10);
    let raw = "";
    for (const byte of bytes) raw += RECOVERY_ALPHABET[byte % RECOVERY_ALPHABET.length];
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
}

export function normalizeRecoveryCode(code) {
  return String(code || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

export function hashRecoveryCode(code) {
  return crypto
    .createHash("sha256")
    .update(`hozorban:mfa-recovery:${normalizeRecoveryCode(code)}`)
    .digest("hex");
}

// TOTP secrets must be readable by the server at login time, so they are
// encrypted at rest with a key derived from JWT_SECRET. A database dump alone
// does not hand an attacker working second factors.
export function encryptSecret(plain, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(String(plain), "utf8"),
    cipher.final(),
  ]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

export function decryptSecret(payload, key) {
  try {
    const [version, iv, tag, data] = String(payload || "").split(".");
    if (version !== "v1" || !iv || !tag || !data) return null;
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(iv, "base64url"),
    );
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(data, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}
