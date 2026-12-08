// Helpers for Phase 2: verifying a single attendance snapshot on the server.
//
// The browser still detects faces and tracks students in real time (UX and
// classroom voting). When it is ready to write attendance it sends one JPEG
// snapshot; the server derives every face descriptor in that frame and checks
// that the claimed student really appears in it. The snapshot is not stored:
// only the resulting distance/margin and the audit event remain.

import {
  normalizeDescriptor,
  normalizedDistance,
} from "./faceVerification.js";

export const MAX_SNAPSHOT_BYTES = 400_000;

const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

const SNAPSHOT_DATA_URL =
  /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i;

export const SNAPSHOT_ERRORS = {
  snapshot_invalid:
    "عکس لحظهٔ تطبیق معتبر نیست؛ صفحه را تازه‌سازی کنید و دوباره تلاش کنید.",
  snapshot_too_large:
    "عکس لحظهٔ تطبیق بیش از حد بزرگ است؛ دوباره مقابل دوربین قرار بگیرید.",
  no_face:
    "در عکس ارسالی چهره‌ای پیدا نشد؛ دوباره مقابل دوربین قرار بگیرید.",
  no_reference: "برای این دانشجو عکس مرجع چهره ثبت نشده است.",
  distance_too_far:
    "چهرهٔ ارسالی با عکس مرجع این دانشجو مطابقت ندارد؛ دوباره تلاش کنید.",
};

function hasImageSignature(mime, buffer) {
  if (mime === "image/jpeg") {
    return (
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff
    );
  }
  if (mime === "image/png") {
    return buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_SIGNATURE);
  }
  if (mime === "image/webp") {
    return (
      buffer.length >= 12 &&
      buffer.toString("ascii", 0, 4) === "RIFF" &&
      buffer.toString("ascii", 8, 12) === "WEBP"
    );
  }
  return false;
}

// Parses a `data:image/...;base64,...` payload from the browser. The size cap
// runs before/after decoding so a huge string cannot exhaust memory.
export function parseSnapshotDataUrl(
  value,
  { maxBytes = MAX_SNAPSHOT_BYTES } = {},
) {
  if (typeof value !== "string") {
    return {
      ok: false,
      reason: "snapshot_invalid",
      message: SNAPSHOT_ERRORS.snapshot_invalid,
    };
  }
  const match = SNAPSHOT_DATA_URL.exec(value.trim());
  if (!match) {
    return {
      ok: false,
      reason: "snapshot_invalid",
      message: SNAPSHOT_ERRORS.snapshot_invalid,
    };
  }

  const mime = match[1].toLowerCase();
  const base64 = match[2].replace(/\s+/g, "");
  if (base64.length > Math.ceil((maxBytes * 4) / 3) + 4) {
    return {
      ok: false,
      reason: "snapshot_too_large",
      message: SNAPSHOT_ERRORS.snapshot_too_large,
    };
  }

  const buffer = Buffer.from(base64, "base64");
  if (!buffer.length || buffer.length > maxBytes) {
    return {
      ok: false,
      reason: buffer.length ? "snapshot_too_large" : "snapshot_invalid",
      message: buffer.length
        ? SNAPSHOT_ERRORS.snapshot_too_large
        : SNAPSHOT_ERRORS.snapshot_invalid,
    };
  }
  if (!hasImageSignature(mime, buffer)) {
    return {
      ok: false,
      reason: "snapshot_invalid",
      message: SNAPSHOT_ERRORS.snapshot_invalid,
    };
  }

  return { ok: true, buffer, mime };
}

function unitVector(descriptor) {
  const normalized = normalizeDescriptor(descriptor);
  if (!normalized) return null;
  let sum = 0;
  for (const value of normalized) sum += value * value;
  const norm = Math.sqrt(sum);
  if (!Number.isFinite(norm) || norm <= 0) return null;
  const out = new Float64Array(normalized.length);
  for (let index = 0; index < normalized.length; index += 1) {
    out[index] = normalized[index] / norm;
  }
  return out;
}

function round4(value) {
  return Number(Number(value).toFixed(4));
}

// Finds the closest stored reference for any face in the snapshot. Returns
// { distance, referenceId, faceIndex }; distance is Infinity when nothing can
// be compared.
export function matchFacesToStudent({ liveFaces, stored }) {
  const references = (stored || [])
    .map((item) => ({
      descriptor: unitVector(item?.descriptor),
      referenceId: item?.referenceId ?? null,
    }))
    .filter((item) => item.descriptor);

  let best = { distance: Infinity, referenceId: null, faceIndex: -1 };
  if (!references.length) return best;

  (liveFaces || []).forEach((face, faceIndex) => {
    const live = unitVector(face?.descriptor);
    if (!live) return;
    for (const reference of references) {
      const distance = normalizedDistance(live, reference.descriptor);
      if (distance < best.distance) {
        best = {
          distance,
          referenceId: reference.referenceId,
          faceIndex,
        };
      }
    }
  });
  return best;
}

// Decides whether the snapshot proves the claimed student's identity. The
// margin between students is still supplied by the browser and checked by
// evaluateFaceAttendance; identity itself is now server-derived.
export function evaluateSnapshotMatch({
  liveFaces,
  stored,
  maxDistance,
} = {}) {
  if (!liveFaces || !liveFaces.length) {
    return {
      ok: false,
      reason: "no_face",
      message: SNAPSHOT_ERRORS.no_face,
    };
  }
  if (!stored || !stored.length) {
    return {
      ok: false,
      reason: "no_reference",
      message: SNAPSHOT_ERRORS.no_reference,
    };
  }

  const best = matchFacesToStudent({ liveFaces, stored });
  if (!Number.isFinite(best.distance)) {
    return {
      ok: false,
      reason: "no_reference",
      message: SNAPSHOT_ERRORS.no_reference,
    };
  }

  const threshold = Number(maxDistance);
  if (!Number.isFinite(threshold) || best.distance > threshold) {
    return {
      ok: false,
      reason: "distance_too_far",
      distance: round4(best.distance),
      threshold: Number.isFinite(threshold) ? threshold : null,
      message: SNAPSHOT_ERRORS.distance_too_far,
    };
  }

  return {
    ok: true,
    distance: round4(best.distance),
    referenceId: best.referenceId,
    faceIndex: best.faceIndex,
    threshold,
  };
}
