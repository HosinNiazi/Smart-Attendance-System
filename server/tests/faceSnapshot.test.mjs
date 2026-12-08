import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateSnapshotMatch,
  matchFacesToStudent,
  parseSnapshotDataUrl,
} from "../src/faceSnapshot.js";

// A 3-byte JPEG signature is all the parser checks before handing the buffer to
// the decoder, so tests can stay tiny and dependency-free.
function jpegDataUrl() {
  const bytes = Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x01, 0x02]);
  return `data:image/jpeg;base64,${bytes.toString("base64")}`;
}

function descriptorAt(index, value = 1) {
  const descriptor = new Array(128).fill(0);
  descriptor[index] = value;
  return descriptor;
}

test("parseSnapshotDataUrl accepts a JPEG data URL", () => {
  const result = parseSnapshotDataUrl(jpegDataUrl());
  assert.equal(result.ok, true);
  assert.equal(result.mime, "image/jpeg");
  assert.equal(result.buffer[0], 0xff);
});

test("parseSnapshotDataUrl rejects non-strings and malformed payloads", () => {
  assert.equal(parseSnapshotDataUrl(null).reason, "snapshot_invalid");
  assert.equal(parseSnapshotDataUrl("not-a-data-url").reason, "snapshot_invalid");
  assert.equal(
    parseSnapshotDataUrl("data:image/jpeg;base64,").reason,
    "snapshot_invalid",
  );
});

test("parseSnapshotDataUrl rejects content that is not an image", () => {
  const notJpeg = Buffer.from("hello world").toString("base64");
  const result = parseSnapshotDataUrl(`data:image/jpeg;base64,${notJpeg}`);
  assert.equal(result.ok, false);
  assert.equal(result.reason, "snapshot_invalid");
});

test("parseSnapshotDataUrl enforces the byte cap", () => {
  const big = Buffer.alloc(64, 0xff);
  big[0] = 0xff;
  big[1] = 0xd8;
  big[2] = 0xff;
  const result = parseSnapshotDataUrl(
    `data:image/jpeg;base64,${big.toString("base64")}`,
    { maxBytes: 32 },
  );
  assert.equal(result.ok, false);
  assert.equal(result.reason, "snapshot_too_large");
});

test("matchFacesToStudent reports the closest face and reference", () => {
  const liveFaces = [
    { descriptor: descriptorAt(0, 0.9) },
    { descriptor: descriptorAt(1, 0.9) },
  ];
  const stored = [
    { descriptor: descriptorAt(1, 1), referenceId: "ref-b" },
    { descriptor: descriptorAt(0, 1), referenceId: "ref-a" },
  ];
  const best = matchFacesToStudent({ liveFaces, stored });
  assert.equal(best.referenceId, "ref-a");
  assert.equal(best.faceIndex, 0);
  assert.ok(best.distance < 0.2);
});

test("matchFacesToStudent returns an infinite distance without references", () => {
  const best = matchFacesToStudent({
    liveFaces: [{ descriptor: descriptorAt(0) }],
    stored: [],
  });
  assert.equal(best.distance, Infinity);
  assert.equal(best.referenceId, null);
});

test("evaluateSnapshotMatch rejects an empty frame", () => {
  const result = evaluateSnapshotMatch({ liveFaces: [], stored: [] });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "no_face");
});

test("evaluateSnapshotMatch rejects a student without references", () => {
  const result = evaluateSnapshotMatch({
    liveFaces: [{ descriptor: descriptorAt(0) }],
    stored: [],
    maxDistance: 0.54,
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "no_reference");
});

test("evaluateSnapshotMatch rejects a face beyond the threshold", () => {
  const result = evaluateSnapshotMatch({
    liveFaces: [{ descriptor: descriptorAt(0, 0.5) }],
    stored: [{ descriptor: descriptorAt(1, 1), referenceId: "ref" }],
    maxDistance: 0.54,
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "distance_too_far");
  assert.ok(result.distance > 0.54);
});

test("evaluateSnapshotMatch accepts a matching face and reports the reference", () => {
  const result = evaluateSnapshotMatch({
    liveFaces: [{ descriptor: descriptorAt(0, 0.99) }],
    stored: [{ descriptor: descriptorAt(0, 1), referenceId: "ref-1" }],
    maxDistance: 0.54,
  });
  assert.equal(result.ok, true);
  assert.equal(result.referenceId, "ref-1");
  assert.equal(result.faceIndex, 0);
  assert.ok(result.distance < 0.54);
});
