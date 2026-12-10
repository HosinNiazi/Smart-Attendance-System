// Loads the three tiny face-api nets used by both the worker and the main
// thread.
//
// The manifests and weights are embedded in the bundle (see
// scripts/embed-face-models.mjs), so loading never touches the network. This is
// deliberate: download managers intercept the model files and turn them into
// downloads, which aborts the request and leaves the page on "model not
// loaded". Loading from embedded data is immune to that.
//
// A network fallback is kept for the unlikely case that the embedded data is
// missing (for example a stale build), so the page still recovers instead of
// staying broken.

const NETS = [
  ["tinyFaceDetector", "tiny_face_detector_model"],
  ["faceLandmark68TinyNet", "face_landmark_68_tiny_model"],
  ["faceRecognitionNet", "face_recognition_model"],
];

let loadPromise = null;

function base64ToBytes(encoded) {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function joinBuffers(chunks) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const joined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.length;
  }
  return joined.buffer;
}

async function loadFromEmbedded(faceapi) {
  const data = await import("./modelData.js");
  const tf = faceapi.tf;
  for (const [netName, modelName] of NETS) {
    const net = faceapi.nets[netName];
    if (net.isLoaded) continue;
    const manifest = data.MODEL_MANIFESTS[modelName];
    if (!manifest) throw new Error(`embedded manifest missing: ${modelName}`);
    const chunks = [];
    for (const group of manifest) {
      for (const fileName of group.paths) {
        const encoded = data.MODEL_WEIGHTS[fileName];
        if (!encoded) throw new Error(`embedded weights missing: ${fileName}`);
        chunks.push(base64ToBytes(encoded));
      }
    }
    const weightSpecs = manifest.flatMap((group) => group.weights);
    // `decodeWeights` returns the tensor map shape `loadFromWeightMap` expects.
    // Do not flatten to plain arrays: the nets read Tensor4D/Tensor1D directly.
    const weightMap = tf.io.decodeWeights(joinBuffers(chunks), weightSpecs);
    net.loadFromWeightMap(weightMap);
  }
}

async function loadFromNetwork(faceapi, baseUri) {
  const load = () =>
    Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(baseUri),
      faceapi.nets.faceLandmark68TinyNet.loadFromUri(baseUri),
      faceapi.nets.faceRecognitionNet.loadFromUri(baseUri),
    ]);
  try {
    await load();
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 400));
    await load();
  }
}

export function loadFaceModels(faceapi, baseUri = "/models") {
  if (!loadPromise) {
    loadPromise = (async () => {
      try {
        await loadFromEmbedded(faceapi);
      } catch {
        await loadFromNetwork(faceapi, baseUri);
      }
    })();
    // Let a later call retry if even the fallback failed.
    loadPromise.catch(() => {
      loadPromise = null;
    });
  }
  return loadPromise;
}
