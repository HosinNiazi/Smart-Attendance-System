// Lightweight PKI for transcript signatures.
//
// The application keeps a single active RSA key pair. The public half is exposed
// through a public endpoint (and embedded in every transcript response) so a
// third party can verify a transcript without sharing any secret. The private
// half is encrypted at rest with AES-256-GCM using a key derived from the
// transcript signing secret.
//
// This is a real asymmetric signature (RSA-SHA256), not a home-grown scheme: it
// can be verified with `openssl dgst -sha256 -verify public.pem -signature sig`.
import crypto from "node:crypto";
import { canonicalize } from "./transcriptSignature.js";

const ALGORITHM = "RSA-SHA256";
const PEM_ALGORITHM = "RSA-SHA256";

function wrapKey(secret) {
  return crypto.createHash("sha256").update(String(secret), "utf8").digest();
}

function encryptPrivateKey(pem, secret) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", wrapKey(secret), iv);
  const encrypted = Buffer.concat([
    cipher.update(String(pem), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [iv.toString("base64"), tag.toString("base64"), encrypted.toString("base64")].join(".");
}

function decryptPrivateKey(payload, secret) {
  const [ivPart, tagPart, dataPart] = String(payload).split(".");
  if (!ivPart || !tagPart || !dataPart) throw new Error("کلید امضای کارنامه خوانا نیست.");
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    wrapKey(secret),
    Buffer.from(ivPart, "base64"),
  );
  decipher.setAuthTag(Buffer.from(tagPart, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataPart, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

function keyIdFor(publicKey) {
  return `pki-${crypto.createHash("sha256").update(publicKey, "utf8").digest("hex").slice(0, 16)}`;
}

/**
 * Load the active signing key, generating and storing one on first use.
 * Returns `{ kid, algorithm, publicKey, privateKey }`.
 */
export async function getActiveSigningKey(pool, secret) {
  const { rows } = await pool.query(
    `SELECT * FROM pki_keys WHERE retired_at IS NULL
      ORDER BY created_at DESC LIMIT 1`,
  );
  let row = rows[0];
  if (!row) {
    const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });
    const kid = keyIdFor(publicKey);
    await pool.query(
      `INSERT INTO pki_keys (kid, algorithm, public_key, private_key_encrypted)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (kid) DO NOTHING`,
      [kid, PEM_ALGORITHM, publicKey, encryptPrivateKey(privateKey, secret)],
    );
    const again = await pool.query(
      `SELECT * FROM pki_keys WHERE kid = $1`,
      [kid],
    );
    row = again.rows[0];
  }
  return {
    kid: row.kid,
    algorithm: row.algorithm || PEM_ALGORITHM,
    publicKey: row.public_key,
    privateKey: decryptPrivateKey(row.private_key_encrypted, secret),
  };
}

export function signPayloadPki(payload, privateKey) {
  return crypto
    .sign("RSA-SHA256", Buffer.from(canonicalize(payload), "utf8"), privateKey)
    .toString("base64");
}

export function verifyPayloadPki(payload, signature, publicKey) {
  if (!signature || !publicKey) return false;
  try {
    return crypto.verify(
      "RSA-SHA256",
      Buffer.from(canonicalize(payload), "utf8"),
      publicKey,
      Buffer.from(String(signature), "base64"),
    );
  } catch {
    return false;
  }
}

export function publicKeyDetails(key) {
  const fingerprint = crypto
    .createHash("sha256")
    .update(key.publicKey, "utf8")
    .digest("hex");
  return {
    kid: key.kid,
    algorithm: key.algorithm,
    publicKey: key.publicKey,
    fingerprint,
  };
}
