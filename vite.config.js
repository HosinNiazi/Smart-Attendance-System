import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const pkg = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
);

// face-api loads model manifests and `.weights` weight files with fetch().
// Download managers intercept `application/octet-stream`/`.bin` responses and
// turn them into downloads, which aborts the fetch and leaves the face models
// unloaded. The weights are therefore served with a dedicated binary type and
// `Content-Disposition: inline` during dev and preview. Production hosts need
// the same headers (see public/_headers and docs/DEPLOYMENT.md).
function modelHeaderPlugin() {
  const apply = (req, res) => {
    const pathname = String(req.url || "").split("?")[0];
    if (!/\/models\/[^/]+\.(weights|bin|json)$/i.test(pathname)) return;
    res.setHeader("Content-Disposition", "inline");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "public, max-age=3600");
    if (/\.(weights|bin)$/i.test(pathname)) {
      res.setHeader("Content-Type", "application/x-face-weights");
    }
  };
  const install = (server) => {
    server.middlewares.use((req, res, next) => {
      apply(req, res);
      next();
    });
  };
  return {
    name: "models-inline-headers",
    configureServer: install,
    configurePreviewServer: install,
  };
}

export default defineConfig({
  plugins: [react(), modelHeaderPlugin()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version || "0.0.0"),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  server: {
    host: "localhost",
    port: 5173,
    // `dist` is build output; watching it makes the dev server crash with
    // EBUSY on Windows whenever an antivirus/indexer locks a built file.
    watch: { ignored: ["**/dist/**", "**/server/uploads/**"] },
    proxy: {
      "/api": {
        target: "http://localhost:8080",
        changeOrigin: true,
      },
      "/uploads": {
        target: "http://localhost:8080",
        changeOrigin: true,
      },
    },
  },
  // The face worker is a module worker and now imports the embedded model data
  // lazily, which requires ES output (the default "iife" cannot code-split).
  worker: { format: "es" },
  build: {
    rollupOptions: {
      output: {
        // Keep the framework in its own long-lived chunk so a page change only
        // invalidates the app chunk, not React itself. face-api, xlsx and the
        // WebAuthn helpers are already loaded dynamically and stay split.
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) {
            return "react-vendor";
          }
          if (/[\\/]node_modules[\\/]bootstrap/.test(id)) {
            return "bootstrap-vendor";
          }
          return undefined;
        },
      },
    },
  },
});
