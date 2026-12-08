// Server-side face descriptor computation for enrollment.
//
// Phase 1 of moving the biometric trust boundary to the server: the browser
// still validates the photo before uploading (fast feedback), but the server
// now derives the 128-dimension descriptor from the uploaded image itself.
// A client can no longer forge a reference descriptor by sending arbitrary
// numbers in the `descriptor` form field.
//
// The engine reuses the exact same tiny models as the browser so descriptors
// stay in the same feature space:
//   tinyFaceDetector + faceLandmark68TinyNet + faceRecognitionNet
// It runs through @tensorflow/tfjs-backend-wasm, which keeps the deployment
// free of native TensorFlow builds.

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import {
  FACE_DESCRIPTOR_MODEL,
  FACE_FEATURE_VERSION,
  normalizeDescriptor,
} from "./faceVerification.js";

const require = createRequire(import.meta.url);
const moduleDir = path.dirname(fileURLToPath(import.meta.url));

// `server/models` ships with the API image; override for custom deployments.
const MODELS_DIR = process.env.FACE_MODELS_DIR
  ? path.resolve(process.env.FACE_MODELS_DIR)
  : path.resolve(moduleDir, "..", "models");

// Match the browser's enrollment options so both sides detect the same face.
const DETECTOR_OPTIONS = { inputSize: 320, scoreThreshold: 0.45 };

// Large phone photos are downscaled before inference to bound memory. The
// reported quality is scaled back to the original pixels so the existing
// 80px minimum keeps the same meaning as on the client. The cap is generous on
// purpose: aggressive downscaling shifts descriptors enough to erode the
// matching margin.
const MAX_INFERENCE_DIMENSION = 2560;
const MAX_INPUT_PIXELS = 50_000_000;

export const FACE_PHOTO_ERRORS = {
  invalid_image:
    "فایل انتخاب‌شده یک تصویر معتبر نیست؛ یک عکس JPG، PNG یا WebP انتخاب کنید.",
  no_face:
    "در این تصویر چهره‌ای شناسایی نشد؛ عکس روشن و روبه‌رو انتخاب کنید.",
  multiple_faces:
    "در این تصویر بیش از یک چهره دیده می‌شود؛ عکسی با یک نفر انتخاب کنید.",
};

let enginePromise = null;

// Lazily load the WASM backend and the models. The first enrollment pays the
// startup cost; later uploads reuse the same engine.
function loadEngine() {
  if (!enginePromise) {
    enginePromise = (async () => {
      const faceapi = require("@vladmandic/face-api/dist/face-api.node-wasm.js");
      try {
        const wasmReady = await faceapi.tf.setBackend("wasm");
        if (!wasmReady) await faceapi.tf.setBackend("cpu");
      } catch {
        await faceapi.tf.setBackend("cpu");
      }
      await faceapi.tf.ready();
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromDisk(MODELS_DIR),
        faceapi.nets.faceLandmark68TinyNet.loadFromDisk(MODELS_DIR),
        faceapi.nets.faceRecognitionNet.loadFromDisk(MODELS_DIR),
      ]);
      return faceapi;
    })().catch((error) => {
      // Let the next request retry instead of caching a broken engine forever.
      enginePromise = null;
      throw error;
    });
  }
  return enginePromise;
}

// Converts the RGBA buffer produced by sharp into the RGB tensor layout the
// browser worker also uses. Kept pure so it can be unit-tested without models.
export function rgbaToRgb(rgba, width, height) {
  const pixels = Math.max(0, Math.trunc(width) * Math.trunc(height));
  const rgb = new Uint8Array(pixels * 3);
  for (let index = 0, out = 0; index < pixels; index += 1, out += 3) {
    const offset = index * 4;
    rgb[out] = rgba[offset];
    rgb[out + 1] = rgba[offset + 1];
    rgb[out + 2] = rgba[offset + 2];
  }
  return rgb;
}

function round4(value) {
  return Number(Number(value).toFixed(4));
}

// Maps raw face-api results to the server enrollment shape. Pure helper so the
// rules are testable without loading TensorFlow.
export function summarizeDetections(results, scale = 1) {
  const list = Array.isArray(results) ? results : [];
  if (!list.length) {
    return { ok: false, reason: "no_face", message: FACE_PHOTO_ERRORS.no_face };
  }
  if (list.length > 1) {
    return {
      ok: false,
      reason: "multiple_faces",
      message: FACE_PHOTO_ERRORS.multiple_faces,
    };
  }

  const [result] = list;
  const descriptor = normalizeDescriptor(
    Array.from(result?.descriptor || []),
  );
  if (!descriptor) {
    return {
      ok: false,
      reason: "descriptor_invalid",
      message: FACE_PHOTO_ERRORS.no_face,
    };
  }

  const box = result?.detection?.box;
  const factor = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const width = box ? Math.round(box.width * factor) : 0;
  const height = box ? Math.round(box.height * factor) : 0;

  return {
    ok: true,
    descriptor,
    quality: {
      score: round4(result?.detection?.score ?? 0),
      faces: 1,
      width,
      height,
    },
    featureVersion: FACE_FEATURE_VERSION,
    descriptorModel: FACE_DESCRIPTOR_MODEL,
  };
}

// Decodes any supported upload format, applies the EXIF orientation (the same
// way browsers do for <img>) and returns RGB pixels ready for the detector.
async function decodeImage(buffer) {
  const sharp = require("sharp");
  const image = sharp(buffer, {
    limitInputPixels: MAX_INPUT_PIXELS,
    failOn: "error",
  });
  const metadata = await image.metadata();
  const rotated = metadata.orientation != null && metadata.orientation >= 5;
  const originalWidth = rotated ? metadata.height : metadata.width;
  const originalHeight = rotated ? metadata.width : metadata.height;

  const { data, info } = await image
    .rotate()
    .resize({
      width: MAX_INFERENCE_DIMENSION,
      height: MAX_INFERENCE_DIMENSION,
      fit: "inside",
      withoutEnlargement: true,
    })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  if (!info.width || !info.height || info.channels !== 4) {
    throw new Error("unexpected image layout");
  }

  const scale =
    originalWidth && originalHeight
      ? Math.max(originalWidth / info.width, originalHeight / info.height)
      : 1;

  return {
    rgb: rgbaToRgb(data, info.width, info.height),
    width: info.width,
    height: info.height,
    scale,
  };
}

async function detectFaceResults(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return {
      ok: false,
      reason: "invalid_image",
      message: FACE_PHOTO_ERRORS.invalid_image,
    };
  }

  let decoded;
  try {
    decoded = await decodeImage(buffer);
  } catch {
    return {
      ok: false,
      reason: "invalid_image",
      message: FACE_PHOTO_ERRORS.invalid_image,
    };
  }

  const faceapi = await loadEngine();
  const tensor = faceapi.tf.tensor3d(
    decoded.rgb,
    [decoded.height, decoded.width, 3],
    "int32",
  );
  try {
    const results = await faceapi
      .detectAllFaces(
        tensor,
        new faceapi.TinyFaceDetectorOptions(DETECTOR_OPTIONS),
      )
      .withFaceLandmarks(true)
      .withFaceDescriptors();
    return { ok: true, results, scale: decoded.scale };
  } finally {
    tensor.dispose();
  }
}

// Returns { ok, descriptor, quality, featureVersion, descriptorModel } or
// { ok:false, reason, message } when the photo cannot be used as a reference.
export async function computeFaceDescriptor(buffer) {
  const detection = await detectFaceResults(buffer);
  if (!detection.ok) return detection;
  return summarizeDetections(detection.results, detection.scale);
}

// Attendance snapshots may legitimately contain several faces (classroom
// camera), so this variant returns every usable descriptor instead of
// rejecting multi-face frames.
export async function computeFaceDescriptors(buffer) {
  const detection = await detectFaceResults(buffer);
  if (!detection.ok) return detection;

  const faces = [];
  for (const result of detection.results) {
    const descriptor = normalizeDescriptor(
      Array.from(result?.descriptor || []),
    );
    if (!descriptor) continue;
    faces.push({
      descriptor,
      score: round4(result?.detection?.score ?? 0),
    });
  }
  return { ok: true, faces };
}

// Reads the uploaded file from disk and derives its descriptor. The route keeps
// ownership of unlinking the temp file on failure.
export async function computeFaceDescriptorFromFile(filePath) {
  const buffer = await fs.promises.readFile(filePath);
  return computeFaceDescriptor(buffer);
}
