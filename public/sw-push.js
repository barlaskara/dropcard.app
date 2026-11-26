/* DropNote Service Worker — Offline App Shell Caching + Push & Notifications */

const CACHE_VERSION = "v4";
const SHELL_CACHE = `dropnote-shell-${CACHE_VERSION}`;
const PAGES_CACHE = `dropnote-pages-${CACHE_VERSION}`;
const ASSETS_CACHE = `dropnote-assets-${CACHE_VERSION}`;
const CURRENT_CACHES = new Set([SHELL_CACHE, PAGES_CACHE, ASSETS_CACHE]);

const APP_SHELL_ASSETS = [
  "/manifest.webmanifest",
  "/favicon.svg",
  "/favicon.ico",
  "/icon-192.png",
  "/icon-512.png",
  "/pwa-maskable-512x512.png",
  "/apple-touch-icon.png",
  "/opencv/opencv.js",
  "/opencv/opencv.wasm",
];

const KEY_ROUTES = [
  "/",
  "/drop/dropcode",
  "/drop/qr",
  "/scan",
  "/chats",
  "/profile",
  "/profile/account",
  "/profile/radar",
  "/settings",
  "/offline",
  "/radar",
  "/spaces",
  "/host",
];

function isFontOrigin(url) {
  return url.origin === "https://fonts.googleapis.com" || url.origin === "https://fonts.gstatic.com";
}

function isViteDevUrl(url) {
  if (url.origin !== self.location.origin) return false;
  const p = url.pathname;
  if (p.startsWith("/__nuxt") || p.startsWith("/_nuxt/@")) return true;
  if (
    p.startsWith("/_nuxt/assets/") ||
    p.startsWith("/_nuxt/app/") ||
    p.startsWith("/_nuxt/packages/") ||
    p.startsWith("/_nuxt/shared/") ||
    p.startsWith("/_nuxt/node_modules/")
  ) {
    return true;
  }
  if (p.startsWith("/_nuxt/") && (url.search.length > 0 || /\.(?:ts|mts|tsx|vue)$/i.test(p))) {
    return true;
  }
  return false;
}

function isViteDevHtml(html) {
  return (
    html.includes("/_nuxt/@vite/") ||
    html.includes("/_nuxt/assets/") ||
    html.includes("/_nuxt/@fs/")
  );
}

function responseMatchesDestination(request, response) {
  if (!response) return false;
  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  if (request.destination === "style") {
    return contentType.includes("text/css");
  }
  if (request.destination === "script" || request.destination === "worker") {
    return contentType.includes("javascript");
  }
  return true;
}

function isStaticAssetPath(pathname) {
  return (
    pathname.startsWith("/_nuxt/") ||
    pathname.startsWith("/_fonts/") ||
    pathname.startsWith("/opencv/") ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/favicon.svg" ||
    pathname === "/favicon.ico" ||
    /\.(?:png|svg|ico|webp|jpg|jpeg|woff2?|ttf|wasm|js|css|json)$/i.test(pathname)
  );
}

function extractBundledAssetUrls(htmlText, origin) {
  const discovered = new Set();
  const re = /(?:href|src|from)\s*[:=]\s*["'](\/(?:_nuxt|_fonts|opencv)\/[^"'\s<>)]+)["']/gi;
  let m;
  while ((m = re.exec(htmlText)) !== null) {
    if (m[1]) {
      const fullUrl = new URL(m[1], origin);
      if (!isViteDevUrl(fullUrl)) {
        discovered.add(fullUrl.toString());
      }
    }
  }
  // Also match JSON payload modulepreload / stylesheet links
  const bareRe = /["'](\/_nuxt\/[^"'\s<>)]+\.(?:js|mjs|css|woff2?))["']/gi;
  while ((m = bareRe.exec(htmlText)) !== null) {
    if (m[1]) {
      const fullUrl = new URL(m[1], origin);
      if (!isViteDevUrl(fullUrl)) {
        discovered.add(fullUrl.toString());
      }
    }
  }
  return Array.from(discovered);
}

let warmInFlight = null;

async function cacheAssetUrl(cache, url, skipIfCached = false) {
  try {
    if (skipIfCached) {
      const existing = await cache.match(url);
      if (existing) return;
    }
    const req = new Request(url, { cache: "no-cache" });
    const res = await fetch(req);
    if (res && res.ok) {
      await cache.put(url, res.clone());
    }
  } catch {
    // Best-effort precaching; never fail entire SW install
  }
}

async function warmAppShellAndPages() {
  if (warmInFlight) return warmInFlight;
  warmInFlight = (async () => {
    const shellCache = await caches.open(SHELL_CACHE);
    const pagesCache = await caches.open(PAGES_CACHE);
    const assetsCache = await caches.open(ASSETS_CACHE);

    const origin = self.location.origin;

    await Promise.allSettled(APP_SHELL_ASSETS.map((path) => cacheAssetUrl(shellCache, path, true)));

    const assetUrlsToWarm = new Set();

    await Promise.allSettled(
      KEY_ROUTES.map(async (routePath) => {
        try {
          const res = await fetch(routePath, {
            headers: { Accept: "text/html" },
            cache: "no-cache",
          });
          if (res && res.ok) {
            const clone = res.clone();
            const html = await clone.text();
            if (!isViteDevHtml(html)) {
              await pagesCache.put(routePath, res);
              for (const assetUrl of extractBundledAssetUrls(html, origin)) {
                assetUrlsToWarm.add(assetUrl);
              }
            }
          }
        } catch {
          // Ignore individual page warm failure
        }
      }),
    );

    if (assetUrlsToWarm.size > 0) {
      await Promise.allSettled(
        Array.from(assetUrlsToWarm).map((assetUrl) => cacheAssetUrl(assetsCache, assetUrl, true)),
      );
    }
  })().finally(() => {
    warmInFlight = null;
  });
  return warmInFlight;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    warmAppShellAndPages().finally(() => {
      return self.skipWaiting();
    }),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => !CURRENT_CACHES.has(key)).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "WARM_CACHE") {
    event.waitUntil(warmAppShellAndPages());
  }
});

async function handleApiGetOfflineSafe(request) {
  try {
    return await fetch(request);
  } catch {
    return new Response(
      JSON.stringify({
        statusCode: 503,
        statusMessage: "You are currently offline. Check your connection and try again.",
      }),
      {
        status: 503,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      },
    );
  }
}

async function handleNavigateRequest(request, url) {
  const pagesCache = await caches.open(PAGES_CACHE);
  const assetsCache = await caches.open(ASSETS_CACHE);

  try {
    const res = await fetch(request);
    if (res && res.ok) {
      const cloneForCache = res.clone();
      const cloneForExtract = res.clone();
      const html = await cloneForExtract.text();

      if (!isViteDevHtml(html)) {
        await pagesCache.put(url.pathname, cloneForCache);

        // Opportunistically cache any newly referenced Nuxt production assets
        const urls = extractBundledAssetUrls(html, url.origin);
        Promise.allSettled(
          urls.map(async (assetUrl) => {
            const existing = await assetsCache.match(assetUrl);
            if (!existing) {
              await cacheAssetUrl(assetsCache, assetUrl);
            }
          }),
        ).catch(() => {});
      }
    }
    return res;
  } catch {
    const cachedExact =
      (await pagesCache.match(url.pathname)) || (await pagesCache.match(request));
    if (cachedExact) return cachedExact;

    const cachedOffline = await pagesCache.match("/offline");
    if (cachedOffline) return cachedOffline;

    const cachedRoot = await pagesCache.match("/");
    if (cachedRoot) return cachedRoot;

    return new Response(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline — DropNote</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;font-family:system-ui,-apple-system,sans-serif;background:#09090b;color:#fafaf9}main{max-width:360px;text-align:center;border:1px solid #27272a;border-radius:20px;padding:28px;background:#18181b}h1{font-size:20px;margin:0 0 8px}p{font-size:14px;color:#a1a1aa;margin:0 0 20px;line-height:1.5}button{border:0;border-radius:12px;padding:12px 18px;font-weight:600;cursor:pointer;background:#fb7185;color:#09090b}</style></head><body><main><h1>You are currently offline</h1><p>Reconnect to the internet and reload to continue.</p><button onclick="location.reload()">Try again</button></main></body></html>`,
      {
        status: 503,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      },
    );
  }
}

async function handleStaticAsset(request, url) {
  const cacheName =
    url.origin === self.location.origin && APP_SHELL_ASSETS.includes(url.pathname)
      ? SHELL_CACHE
      : ASSETS_CACHE;
  const cache = await caches.open(cacheName);

  const isNuxtAsset = url.pathname.startsWith("/_nuxt/");
  const rawCached = isNuxtAsset
    ? await cache.match(request)
    : (await cache.match(request)) ||
      (await cache.match(url.pathname)) ||
      (await cache.match(request, { ignoreSearch: true }));
  const cached = responseMatchesDestination(request, rawCached) ? rawCached : null;

  const isHashedBundle =
    isNuxtAsset && /\.[a-zA-Z0-9_-]{6,}\.(?:js|mjs|css)$/i.test(url.pathname);

  // Cache-First for immutable public icons, OpenCV wasm/script, and content-hashed Vite bundles
  if (
    cached &&
    (isHashedBundle ||
      url.pathname.startsWith("/opencv/") ||
      /\.(?:png|svg|ico|webp|jpg|jpeg|wasm|woff2?)$/i.test(url.pathname))
  ) {
    return cached;
  }

  // Stale-While-Revalidate for Nuxt JS/CSS chunks & Google Fonts stylesheets
  if (cached) {
    fetch(request)
      .then((res) => {
        if (res && res.ok && responseMatchesDestination(request, res)) {
          return cache.put(request, res.clone());
        }
        return undefined;
      })
      .catch(() => {});
    return cached;
  }

  try {
    const res = await fetch(request);
    if (res && res.ok && responseMatchesDestination(request, res)) {
      await cache.put(request, res.clone());
    }
    return res;
  } catch {
    return new Response("", { status: 504, statusText: "Offline" });
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    if (isViteDevUrl(url)) {
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      event.respondWith(handleApiGetOfflineSafe(request));
      return;
    }
    if (url.pathname === "/sw-push.js") {
      return;
    }
    if (
      request.mode === "navigate" ||
      (request.headers.get("accept") || "").includes("text/html")
    ) {
      event.respondWith(handleNavigateRequest(request, url));
      return;
    }
    if (isStaticAssetPath(url.pathname)) {
      event.respondWith(handleStaticAsset(request, url));
      return;
    }
  } else if (isFontOrigin(url)) {
    event.respondWith(handleStaticAsset(request, url));
  }
});

/* Push & Notification Handlers */

self.addEventListener("push", (event) => {
  if (!event.data) return;

  let payload = {
    title: "DropNote",
    body: "You have a new message",
    url: "/chats",
    tag: "dropnote-chat",
  };

  try {
    const parsed = event.data.json();
    if (parsed && typeof parsed === "object") {
      payload = {
        title: typeof parsed.title === "string" && parsed.title ? parsed.title : payload.title,
        body: typeof parsed.body === "string" && parsed.body ? parsed.body : payload.body,
        url: typeof parsed.url === "string" && parsed.url ? parsed.url : payload.url,
        tag: typeof parsed.tag === "string" && parsed.tag ? parsed.tag : payload.tag,
      };
    }
  } catch {
    const text = event.data.text();
    if (text) payload.body = text;
  }

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(payload.title, {
        body: payload.body,
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        tag: payload.tag,
        renotify: true,
        data: { url: payload.url },
      }),
      (() => {
        try {
          if (typeof BroadcastChannel !== "undefined") {
            const bc = new BroadcastChannel("dropnote-notifications");
            bc.postMessage({ kind: "push-received", url: payload.url });
            bc.close();
          }
        } catch {
          // ignore BroadcastChannel errors
        }
        return Promise.resolve();
      })(),
    ]),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification && event.notification.data && event.notification.data.url) || "/chats";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.focus();
          client.postMessage({ kind: "navigate", url: targetUrl });
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});
