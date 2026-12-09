// Loads the three tiny face-api nets used by both the worker and the main
// thread. A single transient failure (a dropped request or a download-manager
// extension aborting the first try) must not leave the page stuck on
// "model not loaded", so the whole set is retried once.
export async function loadFaceModels(faceapi, baseUri = "/models") {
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
