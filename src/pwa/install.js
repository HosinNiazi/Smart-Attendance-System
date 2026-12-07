// Install state for the Windows desktop PWA.
//
// Chromium only fires `beforeinstallprompt` once the manifest and service
// worker qualify. The event has to be captured before the user clicks anything,
// so this module subscribes as soon as it is imported (the App bundle imports
// it statically). A tiny external store keeps the button and any dialog in sync
// without pulling in another dependency.

const INSTALLED_KEY = "smart-attendance:pwa-installed";
const listeners = new Set();
let initialized = false;
let deferredPrompt = null;

function readInstalledFlag() {
  try {
    return window.localStorage.getItem(INSTALLED_KEY) === "1";
  } catch {
    return false;
  }
}

function isStandalone() {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: window-controls-overlay)").matches ||
      window.navigator.standalone === true
    );
  } catch {
    return false;
  }
}

function isWindowsDesktop() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const platform = navigator.userAgentData?.platform || navigator.platform || "";
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  return !mobile && (/Win/i.test(platform) || /Windows/i.test(ua));
}

const state = {
  promptReady: false,
  installed: false,
  isWindowsDesktop: false,
};

function snapshot() {
  // React bails out when it receives the same object reference; always publish
  // a fresh copy so the install button reacts to promptReady/appinstalled.
  return { ...state };
}

function emit() {
  listeners.forEach((listener) => listener(snapshot()));
}

function patchState(patch) {
  Object.assign(state, patch);
  emit();
}

function init() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  state.isWindowsDesktop = isWindowsDesktop();
  state.installed = readInstalledFlag() || isStandalone();

  window.addEventListener("beforeinstallprompt", (event) => {
    // Keep the browser's mini-infobar out of the way; the app shows a clearer
    // Persian explanation and calls prompt() only after an explicit click.
    event.preventDefault();
    deferredPrompt = event;
    patchState({ promptReady: true });
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    try {
      window.localStorage.setItem(INSTALLED_KEY, "1");
    } catch {
      // Private mode / full storage: the installed state still applies for this
      // session through the in-memory flag.
    }
    patchState({ installed: true, promptReady: false });
  });

  try {
    const displayMode = window.matchMedia("(display-mode: standalone)");
    const onDisplayModeChange = () =>
      patchState({ installed: isStandalone() || state.installed });
    if (displayMode.addEventListener) {
      displayMode.addEventListener("change", onDisplayModeChange);
    }
  } catch {
    // matchMedia is optional in very old browsers; the rest still works.
  }
}

init();

export function getPwaInstallState() {
  return snapshot();
}

export function subscribePwaInstall(listener) {
  listeners.add(listener);
  listener(snapshot());
  return () => listeners.delete(listener);
}

export async function promptPwaInstall() {
  if (!deferredPrompt) return { outcome: "unavailable" };
  const prompt = deferredPrompt;
  // A deferred prompt is single-use, so clear it before awaiting the browser.
  deferredPrompt = null;
  patchState({ promptReady: false });
  try {
    await prompt.prompt();
    const choice = await prompt.userChoice;
    return choice || { outcome: "dismissed" };
  } catch {
    return { outcome: "error" };
  }
}
