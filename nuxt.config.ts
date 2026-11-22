import tailwindcss from "@tailwindcss/vite";

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('matchbox-theme')||localStorage.getItem('matchbox_theme')||'playful';var map={night:'dark',ember:'theme-ember dark',paper:'theme-paper light',light:'theme-paper light',mint:'theme-mint light',brutal:'theme-brutal dark',playful:'theme-playful light',editorial:'theme-editorial light'};var cls=map[t]||map.playful;var r=document.documentElement;r.classList.remove('dark','light','theme-ember','theme-paper','theme-mint','theme-brutal','theme-playful','theme-editorial');cls.split(' ').forEach(function(c){r.classList.add(c);});r.dataset.theme=t==='light'?'paper':t;}catch(e){}})();`;

export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  telemetry: false,
  devtools: { enabled: false },
  css: ["~/assets/css/main.css"],

  vite: {
    plugins: [tailwindcss()],
    server: {
      hmr: false,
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
    supabaseUrl: process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "",
    supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
    supabasePublishableKey:
      process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "",
    public: {
      supabaseUrl:
        process.env.NUXT_PUBLIC_SUPABASE_URL ||
        process.env.VITE_SUPABASE_URL ||
        process.env.SUPABASE_URL ||
        "",
      supabasePublishableKey:
        process.env.NUXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
        process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
        process.env.SUPABASE_PUBLISHABLE_KEY ||
        "",
    },
  },

  app: {
    head: {
      htmlAttrs: {
        lang: "en",
        class: "theme-playful light",
      },
      title: "Dropnote — Swiss-grade private connections",
      meta: [
        { charset: "utf-8" },
        {
          name: "viewport",
          content: "width=device-width, initial-scale=1, viewport-fit=cover",
        },
        { name: "theme-color", content: "#fff7ed" },
        {
          name: "description",
          content:
            "Swiss-grade privacy and anonymity at dropnote.ch. Drop a note, scan a slip, or check into local Spaces — zero account required for notes, ephemeral by design.",
        },
        { property: "og:site_name", content: "Dropnote" },
        { property: "og:type", content: "website" },
        { property: "og:title", content: "Dropnote — Swiss-grade private connections" },
        {
          property: "og:description",
          content:
            "Swiss-grade privacy and anonymity at dropnote.ch. Drop a note, scan a slip, or check into local Spaces — ephemeral by design.",
        },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "apple-mobile-web-app-capable", content: "yes" },
        { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
        { name: "apple-mobile-web-app-title", content: "Dropnote" },
      ],
      link: [
        { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
        { rel: "manifest", href: "/manifest.webmanifest" },
        { rel: "apple-touch-icon", href: "/icon-192.png" },
        { rel: "preconnect", href: "https://fonts.googleapis.com" },
        { rel: "preconnect", href: "https://fonts.gstatic.com", crossorigin: "" },
        {
          rel: "stylesheet",
          href: "https://fonts.googleapis.com/css2?family=Public+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap",
        },
      ],
      script: [
        {
          innerHTML: THEME_INIT_SCRIPT,
          tagPosition: "head",
        },
      ],
    },
  },

  routeRules: {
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
