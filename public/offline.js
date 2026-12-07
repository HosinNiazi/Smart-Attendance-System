// Offline page behaviour. Kept in an external file because the production CSP
// forbids inline event handlers and inline scripts.
(function () {
  try {
    const stored = JSON.parse(
      window.localStorage.getItem("smart-attendance:theme"),
    );
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.dataset.theme =
      stored === "dark" || (stored !== "light" && prefersDark) ? "dark" : "light";
  } catch {
    document.documentElement.dataset.theme = "light";
  }

  function init() {
    const retry = document.getElementById("retry-offline");
    const status = document.getElementById("offline-status");
    const statusText = document.getElementById("offline-status-text");

    if (retry) {
      retry.addEventListener("click", () => {
        retry.disabled = true;
        retry.textContent = "در حال تلاش…";
        window.location.reload();
      });
    }

    if (status && statusText) {
      window.addEventListener("online", () => {
        status.classList.add("is-online");
        statusText.textContent = "اتصال برقرار شد؛ در حال بارگذاری…";
        window.setTimeout(() => window.location.reload(), 600);
      });
      window.addEventListener("offline", () => {
        status.classList.remove("is-online");
        statusText.textContent = "حالت آفلاین حضوربان";
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
