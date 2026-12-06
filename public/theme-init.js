// Applied before the first paint so the stored theme never flashes. Kept in an
// external file (instead of an inline <script>) so the Content-Security-Policy
// can forbid inline scripts without breaking the theme.
try {
  document.documentElement.dataset.theme =
    JSON.parse(localStorage.getItem("smart-attendance:theme")) === "dark"
      ? "dark"
      : "light";
} catch {
  document.documentElement.dataset.theme = "light";
}
