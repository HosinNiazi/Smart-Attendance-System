// Face-detection Web Worker (phase 3+ / option B).
//
// Running face-api on the UI thread made the classroom camera stutter on weak
// machines. This worker owns the models and the per-frame inference; the main
// thread only draws boxes and writes attendance.
//
// Protocol (all messages are plain JSON):
//   -> { type: "detect",  id, bitmap }   // ImageBitmap, ownership transferred
//   <- { type: "result",  id, faces: [{ box, descriptor, eyeRatio }] }
//   -> { type: "describe", id, url }
//   <- { type: "described", id, descriptor|null }
//   -> { type: "ping", id }
//   <- { type: "ready", id }
//   <- { type: "error", id, message }    // for any failed request

import * as faceapi from "@vladmandic/face-api";
import { eyeAspectRatio } from "./liveness.js";
import { loadFaceModels } from "./loadModels.js";

// tfjs cannot detect its environment inside a module worker (no `document`),
// so it must be told explicitly before any model load or inference. `initialize`
// fails in a worker (neither browser nor node), so a manual env is installed.
if (typeof document === "undefined") {
  faceapi.env.setEnv({
    Canvas: typeof OffscreenCanvas !== "undefined" ? OffscreenCanvas : undefined,
    // instanceof checks inside face-api/tfjs require these to be *objects*;
    // dummy classes keep the checks safe (they simply never match).
    Image: class ImageStub {},
    Video: class VideoStub {},
    CanvasRenderingContext2D: class CtxStub {},
    createCanvasElement: () =>
      new OffscreenCanvas(0, 0),
    createImageElement: () => {
      throw new Error("DOM images are not available in the face worker");
    },
    ImageData: typeof ImageData !== "undefined" ? ImageData : undefined,
    fetch: (...args) => fetch(...args),
    readFile: async () => {
      throw new Error("readFile is not available in the face worker");
    },
  });
}

const modelsPromise = (async () => {
  // WebGL (via OffscreenCanvas) is what the main thread already uses and is
  // orders of magnitude faster; cpu is only the last resort.
  for (const backend of ["webgl", "cpu"]) {
    try {
      const ok = await faceapi.tf.setBackend(backend);
      if (ok) break;
    } catch {
      // try the next backend
    }
  }
  await faceapi.tf.ready();
  await loadFaceModels(faceapi);
  self.postMessage({ type: "ready" });
})().catch((error) => {
  // Tell the client immediately so it switches to the main-thread fallback
  // instead of waiting out the startup timeout.
  self.postMessage({ type: "fatal", message: String(error?.message || error) });
  throw error;
});

// face-api returns class instances (Box, Point); the structured clone only
// carries data across reliably as plain objects, so everything is mapped out.
function plainBox(box) {
  return { x: box.x, y: box.y, width: box.width, height: box.height };
}

function eyeRatioOf(landmarks) {
  if (!landmarks) return null;
  const toPoints = (points) => points.map((point) => ({ x: point.x, y: point.y }));
  const left = eyeAspectRatio(toPoints(landmarks.getLeftEye()));
  const right = eyeAspectRatio(toPoints(landmarks.getRightEye()));
  if (left == null || right == null) return null;
  return {
    left,
    right,
    mean: (left + right) / 2,
    min: Math.min(left, right),
    max: Math.max(left, right),
  };
}

// Reference photos and camera frames can be much larger than the detector needs
// (a phone photo can be 3000+ px per side). Converting those straight to a
// tensor allocates hundreds of MB, which loses the WebGL context and can hang
// the request forever. Downscaling to at most 640 px on the long side keeps
// detection accurate while bounding memory use.
const MAX_INPUT_SIDE = 640;

function toInputSource(bitmap, margin = 0) {
  const cropX = Math.round(bitmap.width * margin);
  const cropY = Math.round(bitmap.height * margin);
  const sourceWidth = bitmap.width - cropX * 2;
  const sourceHeight = bitmap.height - cropY * 2;
  const longest = Math.max(sourceWidth, sourceHeight);
  if (
    margin === 0 &&
    (longest <= MAX_INPUT_SIDE || typeof OffscreenCanvas === "undefined")
  ) {
    return bitmap;
  }
  if (typeof OffscreenCanvas === "undefined") return bitmap;
  const scale = Math.min(1, MAX_INPUT_SIDE / longest);
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  const canvas = new OffscreenCanvas(width, height);
  canvas
    .getContext("2d")
    .drawImage(bitmap, cropX, cropY, sourceWidth, sourceHeight, 0, 0, width, height);
  return canvas;
}

self.onmessage = async (event) => {
  const message = event.data || {};
  try {
    await modelsPromise;

    if (message.type === "ping") {
      self.postMessage({ type: "ready", id: message.id });
      return;
    }

    if (message.type === "detect") {
      // Downscale oversized camera frames, then hand face-api a canvas instead
      // of a full-resolution tensor.
      const input = toInputSource(message.bitmap);
      let results = [];
      try {
        results = await faceapi
          .detectAllFaces(
            input,
            new faceapi.TinyFaceDetectorOptions({
              inputSize: 320,
              scoreThreshold: 0.5,
            }),
          )
          .withFaceLandmarks(true)
          .withFaceDescriptors();
      } finally {
        message.bitmap?.close?.();
        if (input !== message.bitmap) {
          input.width = 0;
          input.height = 0;
        }
      }
      self.postMessage({
        type: "result",
        id: message.id,
        faces: results.map((result) => ({
          box: plainBox(result.detection.box),
          descriptor: Array.from(result.descriptor),
          eyeRatio: eyeRatioOf(result.landmarks),
        })),
      });
      return;
    }

    if (message.type === "describe") {
      // ImageBitmap is the only image source available inside a worker. The
      // previous fetchImage() call created a real <img>, which does not exist
      // here, so the worker crashed on the first legacy reference photo.
      const response = await fetch(message.url, { credentials: "same-origin" });
      if (!response.ok) {
        throw new Error(
          `describe: failed to fetch photo (${response.status})`,
        );
      }
      const bitmap = await createImageBitmap(await response.blob());
      let descriptor = null;
      try {
        // A single whole-frame pass can miss a face that fills most of the
        // photo (or sits inside a lot of empty background). Retry on slightly
        // tighter crops before deciding the photo is unusable.
        for (const margin of [0, 0.08, 0.16]) {
          const input = toInputSource(bitmap, margin);
          try {
            const result = await faceapi
              .detectSingleFace(
                input,
                new faceapi.TinyFaceDetectorOptions({
                  inputSize: 320,
                  scoreThreshold: 0.45,
                }),
              )
              .withFaceLandmarks(true)
              .withFaceDescriptor();
            if (result) {
              descriptor = Array.from(result.descriptor);
              break;
            }
          } finally {
            if (input !== bitmap) {
              input.width = 0;
              input.height = 0;
            }
          }
        }
      } finally {
        bitmap.close?.();
      }
      self.postMessage({
        type: "described",
        id: message.id,
        descriptor,
      });
      return;
    }
  } catch (error) {
    message.bitmap?.close?.();
    self.postMessage({
      type: "error",
      id: message.id,
      message: String(error?.message || error),
      stack: error?.stack ? String(error.stack).slice(0, 1200) : null,
    });
  }
};
