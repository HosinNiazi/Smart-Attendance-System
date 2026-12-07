import test from "node:test";
import assert from "node:assert/strict";
import {
  computeFaceDescriptor,
  rgbaToRgb,
  summarizeDetections,
} from "../src/faceDescriptor.js";

function descriptorWith(value = 1) {
  const descriptor = new Array(128).fill(0);
  descriptor[0] = value;
  return descriptor;
}

test("rgbaToRgb strips the alpha channel and keeps pixel order", () => {
  const rgba = new Uint8Array([
    255, 0, 0, 255,
    0, 255, 0, 128,
    0, 0, 255, 0,
  ]);
  assert.deepEqual(Array.from(rgbaToRgb(rgba, 3, 1)), [
    255, 0, 0,
    0, 255, 0,
    0, 0, 255,
  ]);
});

test("summarizeDetections reports a missing face", () => {
  const result = summarizeDetections([], 1);
  assert.equal(result.ok, false);
  assert.equal(result.reason, "no_face");
  assert.match(result.message, /چهره/);
});

test("summarizeDetections rejects photos with several faces", () => {
  const result = summarizeDetections(
    [
      { detection: { score: 0.9, box: { width: 100, height: 100 } }, descriptor: descriptorWith() },
      { detection: { score: 0.8, box: { width: 90, height: 90 } }, descriptor: descriptorWith() },
    ],
    1,
  );
  assert.equal(result.ok, false);
  assert.equal(result.reason, "multiple_faces");
});

test("summarizeDetections builds a rounded quality report and descriptor", () => {
  const result = summarizeDetections(
    [
      {
        detection: {
          score: 0.98764,
          box: { width: 120.4, height: 100.6 },
        },
        descriptor: descriptorWith(),
      },
    ],
    2,
  );
  assert.equal(result.ok, true);
  assert.equal(result.descriptor.length, 128);
  assert.equal(result.featureVersion, 1);
  assert.equal(result.descriptorModel, "face-recognition-128-v1");
  assert.deepEqual(result.quality, {
    score: 0.9876,
    faces: 1,
    width: 241,
    height: 201,
  });
});

test("summarizeDetections rejects an unusable descriptor", () => {
  const result = summarizeDetections(
    [
      {
        detection: { score: 0.9, box: { width: 100, height: 100 } },
        descriptor: [0, 1, 2],
      },
    ],
    1,
  );
  assert.equal(result.ok, false);
  assert.equal(result.reason, "descriptor_invalid");
});

test("computeFaceDescriptor rejects a buffer that is not an image", async () => {
  const result = await computeFaceDescriptor(Buffer.from("not an image"));
  assert.equal(result.ok, false);
  assert.equal(result.reason, "invalid_image");
});
