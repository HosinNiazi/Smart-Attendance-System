/**
 * Computes the CSP hash for the inline JSON-LD block in index.html.
 *
 * The frontend CSP forbids inline scripts; the JSON-LD data block is the only
 * remaining inline <script> and is allowed by its SHA-256 hash. Run this after
 * editing the JSON-LD and paste the printed value into public/_headers:
 *
 *   node scripts/csp-jsonld-hash.mjs
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(resolve(root, "index.html"), "utf8");
const match = html.match(
  /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
);
if (!match) {
  console.error("No application/ld+json block found in index.html");
  process.exit(1);
}
const hash = createHash("sha256").update(match[1]).digest("base64");
console.log(`'sha256-${hash}'`);
