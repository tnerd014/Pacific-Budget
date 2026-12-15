import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import path from "path";

export default defineConfig(({ mode }) => {
  const isElectron = mode === "electron";
  const isCapacitor = mode === "capacitor";

  return {
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    plugins: [
      TanStackRouterVite({ target: "react", autoCodeSplitting: true }),
      react(),
      tailwindcss(),
      // Skip PWA/Service Worker for Capacitor and Electron:
      // - Capacitor bundles assets natively into android/app/src/main/assets/public/
      //   and a SW inside Android WebView causes stale-cache issues after builds.
      // - Electron bundles ALL dist/ assets locally via electron-builder;
      //   it has no network registration context for a service worker, and
      //   electron-builder would fail trying to include a broken sw.js.
      !isCapacitor && !isElectron && VitePWA({
        registerType: "autoUpdate",
        injectRegister: null,
        filename: "sw.js",
        devOptions: { enabled: false },
        manifest: {
          name: "Pacific Budget",
          short_name: "PacificBudget",
          description: "Personal income & expense tracker with AI import",
          theme_color: "#0f172a",
          background_color: "#0f172a",
          display: "standalone",
          orientation: "portrait",
          start_url: "/",
          scope: "/",
          icons: [
            { src: "./icon-192.png", sizes: "192x192", type: "image/png" },
            { src: "./icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          navigateFallback: "/",
          navigateFallbackDenylist: [/^\/api\//, /^\/~oauth/],
          globPatterns: ["**/*.{js,css,html,woff2,png,ico,svg,webp}"],
          globIgnores: ["**/*webllm*", "**/*pdf.worker*", "**/*vendor-xlsx*", "**/*tesseract*"],
          runtimeCaching: [
            {
              // HTML: serve from cache instantly, revalidate in background.
              // This is the key fix for "tap app icon → instant render".
              urlPattern: ({ request }) => request.mode === "navigate",
              handler: "StaleWhileRevalidate",
              options: {
                cacheName: "html",
                expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 7 },
              },
            },
            {
              // JS/CSS/fonts/images: always serve from cache (content-hashed filenames
              // mean a new deploy gets new filenames, so stale content is never served).
              urlPattern: ({ url, sameOrigin }) =>
                sameOrigin && /\.(?:js|css|woff2?|png|jpg|jpeg|svg|webp|ico)$/.test(url.pathname),
              handler: "CacheFirst",
              options: {
                cacheName: "assets",
                expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 365 },
              },
            },
          ],
        },
      }),
    ],
    // Capacitor serves files from the Android assets folder, so relative
    // base paths are required. Electron needs `./` too.
    base: isElectron || isCapacitor ? "./" : "/",
    server: {
      port: 5173,
      strictPort: true,
      watch: {
        ignored: ["**/dist-electron/**", "**/electron-dist/**", "**/release/**", "**/android/**", "**/ios/**"]
      }
    },
    build: {
      outDir: "dist",
      // Only modulepreload the fast core runtime — never block cold start with heavy lazy chunks
      modulePreload: {
        polyfill: true,
        resolveDependencies: (_url, deps) =>
          deps.filter((d) => !/xlsx|echarts|pdf|webllm|tesseract/i.test(d)),
      },
      rollupOptions: {
        output: {
          // Stable vendor chunk names → Service Worker cache never busts on
          // app updates unless the actual library version changes.
          manualChunks(id) {
            if (id.includes("node_modules/react") || id.includes("node_modules/react-dom")) {
              return "vendor-react";
            }
            if (id.includes("node_modules/@tanstack")) {
              return "vendor-tanstack";
            }
            if (id.includes("node_modules/lucide-react")) {
              return "vendor-icons";
            }
            if (id.includes("node_modules/zustand") || id.includes("node_modules/immer")) {
              return "vendor-state";
            }
            // echarts is the heaviest charting dependency (~800KB). Splitting it
            // into its own chunk means the app shell renders immediately and
            // echarts loads in the background — the dashboard skeleton shows
            // while the chart library is still downloading.
            if (id.includes("node_modules/echarts") || id.includes("node_modules/zrender")) {
              return "vendor-echarts";
            }
            if (id.includes("node_modules/xlsx-js-style")) {
              return "vendor-xlsx-style";
            }
            // xlsx + fflate are only needed during import/export operations.
            if (id.includes("node_modules/xlsx") || id.includes("node_modules/fflate")) {
              return "vendor-xlsx";
            }
            // idb-keyval is small but used in the storage hot-path.
            if (id.includes("node_modules/idb-keyval")) {
              return "vendor-idb";
            }
            // On-device AI runtime is loaded on demand
            if (id.includes("node_modules/@mlc-ai")) {
              return "vendor-webllm";
            }
          },
        },
      },
    },
  };
});
