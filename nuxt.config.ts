import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { UNSUPPORTED_BROWSER_GUARD_SCRIPT } from "./shared/browser-guard";
import { buildThemeInitScript } from "./packages/ui/src/tokens/themes";
import { resolveChatRetentionConfig } from "./packages/contracts/src/chats/retentionConfig";
import { resolveDropNoteRuntimeEnv } from "./server/utils/runtime-env";

const THEME_INIT_SCRIPT = buildThemeInitScript();
const resolvedRuntimeEnv = resolveDropNoteRuntimeEnv(process.env);

const UUID_POLYFILL_SCRIPT = `(function(){try{var w=window;if(!w||w.__dnUnsupportedBrowser)return;if(!w.crypto){w.crypto=w.msCrypto||{};}var c=w.crypto;if(typeof c.randomUUID!=='function'){var p=function(){if(c.getRandomValues){var b=new Uint8Array(16);c.getRandomValues(b);b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;var h=[];for(var i=0;i<16;i++){var s=b[i].toString(16);h.push(s.length===1?'0'+s:s);}return h[0]+h[1]+h[2]+h[3]+'-'+h[4]+h[5]+'-'+h[6]+h[7]+'-'+h[8]+h[9]+'-'+h[10]+h[11]+h[12]+h[13]+h[14]+h[15];}return'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,function(ch){var r=(Math.random()*16)|0;return(ch==='x'?r:(r&3)|8).toString(16);});};try{c.randomUUID=p;}catch(e1){try{Object.defineProperty(c,'randomUUID',{value:p,writable:true,configurable:true,enumerable:true});}catch(e2){}}if(w.Crypto&&w.Crypto.prototype&&!w.Crypto.prototype.randomUUID){try{w.Crypto.prototype.randomUUID=p;}catch(e3){try{Object.defineProperty(w.Crypto.prototype,'randomUUID',{value:p,writable:true,configurable:true,enumerable:true});}catch(e4){}}}}}catch(e){}})();`;

export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  telemetry: false,
  devtools: { enabled: false },
  css: [
    "@fontsource-variable/public-sans",
    "@fontsource-variable/space-grotesk",
    "~/assets/css/main.css",
  ],

  alias: {
    "@dropnote/contracts": fileURLToPath(
      new URL("./packages/contracts/src/index.ts", import.meta.url),
    ),
    "@dropnote/app-core": fileURLToPath(
      new URL("./packages/app-core/src/index.ts", import.meta.url),
    ),
    "@dropnote/backend": fileURLToPath(
      new URL("./packages/backend/src/index.ts", import.meta.url),
    ),
    "@dropnote/ui/avatar": fileURLToPath(
      new URL("./packages/ui/src/utils/avatar.ts", import.meta.url),
    ),
    "@dropnote/ui/tokens": fileURLToPath(
      new URL("./packages/ui/src/tokens/index.ts", import.meta.url),
    ),
    "@dropnote/ui": fileURLToPath(
      new URL("./packages/ui/src/index.ts", import.meta.url),
    ),
    "@dropnote/vision-core": fileURLToPath(
      new URL("./packages/vision-core/src/index.ts", import.meta.url),
    ),
    "@dropnote/vision-web": fileURLToPath(
      new URL("./packages/vision-web/src/index.ts", import.meta.url),
    ),
  },

  build: {
    transpile: [
      "@dropnote/contracts",
      "@dropnote/app-core",
      "@dropnote/backend",
      "@dropnote/ui",
      "@dropnote/vision-core",
      "@dropnote/vision-web",
    ],
  },

  vite: {
    plugins: [tailwindcss()],
    server: {
      hmr: false,
      allowedHosts: [".localhost", ".dropnote.test"],
    },
    build: {
      target: ["es2020", "safari15", "chrome100", "firefox100", "edge100"],
    },
    worker: {
      format: "es",
    },
    optimizeDeps: {
      exclude: ["opencv.js"],
    },
  },

  hooks: {
    "app:resolve"(app) {
      app.plugins = app.plugins.filter((p) => !p.src.includes("dev-error-overlay"));
    },
  },

  runtimeConfig: {
    dropnoteEnv: resolvedRuntimeEnv.mode,
    databaseUrl: process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || "",
    betterAuthSecret: process.env.BETTER_AUTH_SECRET || process.env.AUTH_SECRET || "",
    betterAuthUrl: resolvedRuntimeEnv.betterAuthUrl,
    webauthnRpId: resolvedRuntimeEnv.webauthnRpId,
    webauthnOrigins: resolvedRuntimeEnv.webauthnOrigins.join(","),
    emailHmacPepper: process.env.EMAIL_HMAC_PEPPER || "",
    emailProvider: resolvedRuntimeEnv.emailProvider,
    smtpHost: process.env.SMTP_HOST || "",
    smtpPort: process.env.SMTP_PORT || "",
    smtpSecure: process.env.SMTP_SECURE || "",
    smtpUser: process.env.SMTP_USER || "",
    smtpPass: process.env.SMTP_PASS || "",
    emailFrom: process.env.EMAIL_FROM || "",
    emailReplyTo: process.env.EMAIL_REPLY_TO || "",
    captchaEnabled: process.env.CAPTCHA_ENABLED || "false",
    captchaProvider: process.env.CAPTCHA_PROVIDER || "turnstile",
    turnstileSecretKey: process.env.TURNSTILE_SECRET_KEY || "",
    hcaptchaSecretKey: process.env.HCAPTCHA_SECRET_KEY || "",
    s3Endpoint:
      process.env.ENDPOINT_URL_S3 ||
      process.env.AWS_ENDPOINT_URL_S3 ||
      process.env.S3_ENDPOINT ||
      "",
    s3Region: process.env.S3_REGION || process.env.AWS_REGION || "eu-central-1",
    s3Bucket: process.env.S3_BUCKET || process.env.AWS_S3_BUCKET || "profile-photos",
    public: {
      captchaEnabled:
        process.env.NUXT_PUBLIC_CAPTCHA_ENABLED || process.env.CAPTCHA_ENABLED || "false",
      captchaProvider:
        process.env.NUXT_PUBLIC_CAPTCHA_PROVIDER || process.env.CAPTCHA_PROVIDER || "turnstile",
      turnstileSiteKey:
        process.env.NUXT_PUBLIC_TURNSTILE_SITE_KEY || process.env.TURNSTILE_SITE_KEY || "",
      hcaptchaSiteKey:
        process.env.NUXT_PUBLIC_HCAPTCHA_SITE_KEY || process.env.HCAPTCHA_SITE_KEY || "",
      mapProvider: process.env.NUXT_PUBLIC_MAP_PROVIDER || process.env.MAP_PROVIDER || "",
      mapApiKey: process.env.NUXT_PUBLIC_MAP_API_KEY || process.env.MAP_API_KEY || "",
      mapTileUrl:
        process.env.NUXT_PUBLIC_MAP_TILE_URL ||
        process.env.MAP_TILE_URL ||
        process.env.NUXT_PUBLIC_MAP_TILE_URL_LIGHT ||
        process.env.MAP_TILE_URL_LIGHT ||
        "",
      mapAttribution:
        process.env.NUXT_PUBLIC_MAP_ATTRIBUTION || process.env.MAP_ATTRIBUTION || "",
      chatRetention: resolveChatRetentionConfig(process.env),
    },
  },

  app: {
    head: {
      htmlAttrs: {
        lang: "en",
      },
      title: "DropNote — Swiss-grade private connections",
      meta: [
        { charset: "utf-8" },
        {
          name: "viewport",
          content: "width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content",
        },
        {
          name: "description",
          content:
            "Swiss-grade privacy and anonymity at dropnote.ch. Drop a note, scan a DropCode, or check into local Spaces — zero account required for notes, ephemeral by design.",
        },
        { property: "og:site_name", content: "DropNote" },
        { property: "og:type", content: "website" },
        { property: "og:title", content: "DropNote — Swiss-grade private connections" },
        {
          property: "og:description",
          content:
            "Swiss-grade privacy and anonymity at dropnote.ch. Drop a note, scan a DropCode, or check into local Spaces — ephemeral by design.",
        },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "theme-color", content: "#fff7ed" },
        { name: "mobile-web-app-capable", content: "yes" },
        { name: "apple-mobile-web-app-capable", content: "yes" },
        { name: "apple-mobile-web-app-status-bar-style", content: "default" },
        { name: "apple-mobile-web-app-title", content: "DropNote" },
      ],
      link: [
        { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
        { rel: "icon", href: "/favicon.ico", sizes: "48x48" },
        { rel: "manifest", href: "/manifest.webmanifest" },
        { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
      ],
      script: [
        {
          innerHTML: UNSUPPORTED_BROWSER_GUARD_SCRIPT,
          tagPosition: "head",
        },
        {
          innerHTML: UUID_POLYFILL_SCRIPT,
          tagPosition: "head",
        },
        {
          innerHTML: THEME_INIT_SCRIPT,
          tagPosition: "head",
        },
      ],
    },
  },

  routeRules: {
    "/_nuxt/**": {
      headers: {
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    },
    "/manifest.webmanifest": {
      headers: {
        "Cache-Control": "public, max-age=3600",
      },
    },
    "/api/**": {
      headers: {
        "Cache-Control": "no-store",
      },
    },
    "/auth": {
      headers: {
        "Cache-Control": "no-store",
      },
    },
    "/portal/**": {
      headers: {
        "Cache-Control": "no-store",
      },
    },
    "/console/**": {
      headers: {
        "Cache-Control": "no-store",
      },
    },
    "/": {
      headers: {
        "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=86400",
        Vary: "Host",
      },
    },
    "/chats": {
      headers: {
        "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=86400",
        Vary: "Host",
      },
    },
    "/chat/**": {
      headers: {
        "Cache-Control": "private, no-cache",
      },
    },
    "/scan": {
      headers: {
        "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=86400",
        Vary: "Host",
      },
    },
    "/radar": {
      headers: {
        "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=86400",
        Vary: "Host",
      },
    },
    "/airnotes": {
      headers: {
        "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=86400",
        Vary: "Host",
      },
    },
    "/profile": {
      headers: {
        "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=86400",
        Vary: "Host",
      },
    },
    "/settings": {
      headers: {
        "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=86400",
        Vary: "Host",
      },
    },
    "/about": {
      headers: {
        "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=86400",
        Vary: "Host",
      },
    },
    "/offline": {
      headers: {
        "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=86400",
        Vary: "Host",
      },
    },
    "/drop/**": {
      headers: {
        "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=86400",
        Vary: "Host",
      },
    },
    "/sw-push.js": {
      headers: {
        "Cache-Control": "no-cache, no-store, must-revalidate",
        "Service-Worker-Allowed": "/",
      },
    },
    "/**": {
      headers: {
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "Permissions-Policy": "camera=(self), geolocation=(self), microphone=()",
      },
    },
  },

  nitro: {
    externals: {
      inline: [],
    },
  },
});
