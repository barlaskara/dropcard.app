// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, nitro (build-only using cloudflare as a default target),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { VitePWA } from "vite-plugin-pwa";
import type { PluginOption, Rollup } from "vite";

function suppressUseClientDirectiveWarnings(): PluginOption {
  const wrapOnWarn = (
    prevOnWarn?: Rollup.WarningHandlerWithDefault,
  ): Rollup.WarningHandlerWithDefault => {
    return (warning, defaultHandler) => {
      if (
        warning.code === "MODULE_LEVEL_DIRECTIVE" &&
        typeof warning.message === "string" &&
        warning.message.includes('"use client"')
      ) {
        return;
      }
      if (prevOnWarn) {
        prevOnWarn(warning, defaultHandler);
      } else {
        defaultHandler(warning);
      }
    };
  };

  return {
    name: "suppress-use-client-directive-warnings",
    enforce: "post",
    configEnvironment(_name, envConfig) {
      const prev = envConfig.build?.rollupOptions?.onwarn;
      return {
        build: {
          rollupOptions: {
            onwarn: wrapOnWarn(prev),
          },
        },
      };
    },
  };
}

export default defineConfig({
  plugins: [
    suppressUseClientDirectiveWarnings(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: false,
      manifest: false,
      includeAssets: [
        "favicon.ico",
        "icon.svg",
        "icon-192.png",
        "icon-512.png",
        "pwa-maskable-512x512.png",
        "apple-touch-icon.png",
        "manifest.webmanifest",
        "sw-push.js",
      ],
      workbox: {
        importScripts: ["/sw-push.js"],
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff,woff2,webmanifest}"],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: "CacheFirst",
            options: {
              cacheName: "google-fonts-cache",
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: "CacheFirst",
            options: {
              cacheName: "gstatic-fonts-cache",
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
      devOptions: {
        enabled: true,
        type: "module",
      },
    }),
  ],
  vite: {
    server: {
      host: "0.0.0.0",
      port: 3000,
    },
  },
  nitro: {
    preset: "node-server",
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
