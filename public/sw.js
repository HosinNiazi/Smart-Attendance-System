/* Service worker حضوربان — offline app shell plus face-api model cache. */
const SHELL_CACHE = "hozorban-shell-v2";
// Models change rarely and are the largest downloads (~6.6 MB). Keeping them in
// a separate cache means a normal app update does not re-download them.
const MODEL_CACHE = "hozorban-models-v2";
const OFFLINE_URL = "/offline.html";

const SHELL_PRECACHE = [
  "/",
  "/index.html",
  OFFLINE_URL,
  "/offline.js",
  "/theme-init.js",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
  "/icons/favicon-32.png",
  "/fonts/Vazirmatn-Variable.woff2",
];

const MODEL_PRECACHE = [
  "/models/tiny_face_detector_model-weights_manifest.json",
  "/models/tiny_face_detector_model.weights",
  "/models/face_landmark_68_tiny_model-weights_manifest.json",
  "/models/face_landmark_68_tiny_model.weights",
  "/models/face_recognition_model-weights_manifest.json",
  "/models/face_recognition_model.weights",
];

async function precache(cacheName, urls) {
  const cache = await caches.open(cacheName);
  await Promise.allSettled(
    urls.map(async (url) => {
      // Re-installing a new shell must not re-fetch unchanged models.
      if (await cache.match(url)) return;
      const response = await fetch(new Request(url, { cache: "reload" }));
      if (response.ok) await cache.put(url, response);
    }),
  );
}

function cacheKeyFor(url) {
  return url.pathname.startsWith("/models/") ? MODEL_CACHE : SHELL_CACHE;
}

async function cacheFirst(request, cacheName) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) {
      const copy = response.clone();
      const cache = await caches.open(cacheName);
      await cache.put(request, copy);
    }
    return response;
  } catch {
    return new Response("", { status: 503, statusText: "Offline" });
  }
}

async function staleWhileRevalidate(request, cacheName) {
  const cached = await caches.match(request);
  const network = fetch(request)
    .then(async (response) => {
      if (response.ok) {
        const copy = response.clone();
        const cache = await caches.open(cacheName);
        await cache.put(request, copy);
      }
      return response;
    })
    .catch(() => null);
  return cached || network || new Response("", { status: 503, statusText: "Offline" });
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    Promise.all([
      precache(SHELL_CACHE, SHELL_PRECACHE),
      precache(MODEL_CACHE, MODEL_PRECACHE),
    ]).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith("hozorban-") &&
                key !== SHELL_CACHE &&
                key !== MODEL_CACHE,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/uploads/")) {
    return;
  }
  if (request.headers.has("range")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put("/index.html", copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match("/index.html");
          return cached || caches.match(OFFLINE_URL);
        }),
    );
    return;
  }

  const cacheName = cacheKeyFor(url);
  const cacheFirstPath =
    url.pathname.startsWith("/models/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/fonts/") ||
    url.pathname.startsWith("/assets/");

  event.respondWith(
    cacheFirstPath
      ? cacheFirst(request, cacheName)
      : staleWhileRevalidate(request, cacheName),
  );
});
