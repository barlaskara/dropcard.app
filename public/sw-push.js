/* DropNote Service Worker — Offline App Shell Caching + Push & Notifications */

const CACHE_VERSION = "v7";
const SHELL_CACHE = `dropnote-shell-${CACHE_VERSION}`;
const PAGES_CACHE = `dropnote-pages-${CACHE_VERSION}`;
const ASSETS_CACHE = `dropnote-assets-${CACHE_VERSION}`;
const OPENCV_CACHE = "dropnote-opencv-v1";
const AVATAR_CACHE = "dropnote-avatars-v1";
const CURRENT_CACHES = new Set([
  SHELL_CACHE,
  PAGES_CACHE,
  ASSETS_CACHE,
  OPENCV_CACHE,
  AVATAR_CACHE,
]);
const MAX_ASSET_ENTRIES = 350;
const MAX_AVATAR_ENTRIES = 150;
const NAV_TIMEOUT_MS = 3_000;
const CHAT_SHELL_KEY = "/_shell/chat";
const CHAT_ROUTE_RE = /^\/chat\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AVATAR_PROXY_RE =
  /^\/api\/profile\/avatar\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/avatar-\d+\.(?:jpg|png|webp)$/i;

const APP_SHELL_ASSETS = [
  "/manifest.webmanifest",
  "/favicon.svg",
  "/favicon.ico",
  "/icon-192.png",
  "/icon-512.png",
  "/pwa-maskable-512x512.png",
  "/apple-touch-icon.png",
  "/notification-badge-96.png",
];

const OPENCV_ASSETS = ["/opencv/opencv.js", "/opencv/opencv.wasm"];
const PWA_CORE_ROUTES = ["/", "/chats", "/scan", "/radar", "/offline"];

const CACHEABLE_PAGE_ROUTES = new Set([
  "/",
  "/chats",
  "/scan",
  "/radar",
  "/airnotes",
  "/drop/dropcode",
  "/drop/qr",
  "/drop/airnote",
  "/settings",
  "/profile",
  "/offline",
  "/about",
]);

function resolvePageCacheKey(pathname) {
  if (CACHEABLE_PAGE_ROUTES.has(pathname)) return pathname;
  if (CHAT_ROUTE_RE.test(pathname)) return CHAT_SHELL_KEY;
  return null;
}

let lastEntryScriptUrl = null;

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
  if (!response || response.type === "opaque") return false;
  const cacheControl = (response.headers.get("cache-control") || "").toLowerCase();
  if (cacheControl.includes("no-store")) return false;
  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  if (contentType.includes("text/html")) return false;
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
  const re = /(?:href|src|from)\s*[:=]\s*["'](\/(?:_nuxt|_fonts)\/[^"'\s<>)]+)["']/gi;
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

function extractEntryScriptUrl(htmlText, origin) {
  const moduleScriptRe =
    /<script\b(?=[^>]*\btype=["']module["'])[^>]*\bsrc=["'](\/_nuxt\/[^"'\s<>)]+\.(?:js|mjs))["']/i;
  const direct = moduleScriptRe.exec(htmlText);
  if (direct && direct[1]) {
    const fullUrl = new URL(direct[1], origin);
    if (!isViteDevUrl(fullUrl)) {
      return fullUrl.toString();
    }
  }
  const urls = extractBundledAssetUrls(htmlText, origin);
  for (const assetUrl of urls) {
    const pathname = new URL(assetUrl).pathname;
    if (pathname.startsWith("/_nuxt/") && /\.(?:js|mjs)$/i.test(pathname)) {
      return assetUrl;
    }
  }
  return null;
}

async function trimCache(cache, maxEntries) {
  try {
    const keys = await cache.keys();
    if (keys.length <= maxEntries) return;
    const excess = keys.slice(0, keys.length - maxEntries);
    await Promise.all(excess.map((req) => cache.delete(req)));
  } catch {
    // ignore trim errors
  }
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
    if (res && res.ok && res.type !== "opaque") {
      const cc = (res.headers.get("cache-control") || "").toLowerCase();
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      if (!cc.includes("no-store") && !ct.includes("text/html")) {
        await cache.put(url, res.clone());
      }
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

    try {
      const res = await fetch("/offline", {
        headers: { Accept: "text/html" },
        cache: "no-cache",
      });
      if (res && res.ok) {
        const html = await res.clone().text();
        if (!isViteDevHtml(html)) {
          await pagesCache.put("/offline", res);
          for (const assetUrl of extractBundledAssetUrls(html, origin)) {
            assetUrlsToWarm.add(assetUrl);
          }
        }
      }
    } catch {
      // Ignore /offline warm failure when offline
    }

    if (assetUrlsToWarm.size > 0) {
      await Promise.allSettled(
        Array.from(assetUrlsToWarm).map((assetUrl) => cacheAssetUrl(assetsCache, assetUrl, true)),
      );
      await trimCache(assetsCache, MAX_ASSET_ENTRIES);
    }
  })().finally(() => {
    warmInFlight = null;
  });
  return warmInFlight;
}

let heavyWarmInFlight = null;

async function warmInstalledPwaAssets() {
  if (heavyWarmInFlight) return heavyWarmInFlight;
  heavyWarmInFlight = (async () => {
    const opencvCache = await caches.open(OPENCV_CACHE);
    const pagesCache = await caches.open(PAGES_CACHE);
    const assetsCache = await caches.open(ASSETS_CACHE);
    const origin = self.location.origin;

    await Promise.allSettled(OPENCV_ASSETS.map((path) => cacheAssetUrl(opencvCache, path, true)));

    const assetUrlsToWarm = new Set();
    await Promise.allSettled(
      PWA_CORE_ROUTES.map(async (routePath) => {
        try {
          const res = await fetch(routePath, {
            headers: { Accept: "text/html" },
            cache: "no-cache",
          });
          if (res && res.ok) {
            if (res.url) {
              try {
                if (new URL(res.url).pathname !== routePath) return;
              } catch {
                // ignore URL parse error
              }
            }
            const cc = (res.headers.get("cache-control") || "").toLowerCase();
            const html = await res.clone().text();
            if (!isViteDevHtml(html)) {
              if (!cc.includes("no-store")) {
                await pagesCache.put(routePath, res);
              }
              for (const assetUrl of extractBundledAssetUrls(html, origin)) {
                assetUrlsToWarm.add(assetUrl);
              }
            }
          }
        } catch {
          // Best-effort warming; ignore individual route failures
        }
      }),
    );

    if (assetUrlsToWarm.size > 0) {
      await Promise.allSettled(
        Array.from(assetUrlsToWarm).map((assetUrl) => cacheAssetUrl(assetsCache, assetUrl, true)),
      );
      await trimCache(assetsCache, MAX_ASSET_ENTRIES);
    }
  })().finally(() => {
    heavyWarmInFlight = null;
  });
  return heavyWarmInFlight;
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
  } else if (event.data && event.data.type === "WARM_PWA_HEAVY") {
    event.waitUntil(warmInstalledPwaAssets());
  }
});

async function fetchWithTimeout(request, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(request, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function handleImmutableAvatarRequest(request) {
  const cache = await caches.open(AVATAR_CACHE);
  const cached = await cache.match(request);
  if (cached) {
    return cached;
  }
  try {
    const res = await fetch(request);
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (res && res.status === 200 && res.type !== "opaque" && ct.startsWith("image/")) {
      await cache.put(request, res.clone());
      void trimCache(cache, MAX_AVATAR_ENTRIES);
    }
    return res;
  } catch {
    return new Response("", { status: 504, statusText: "Offline" });
  }
}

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

async function notifyAppUpdateAvailable(buildId) {
  try {
    const clients = await self.clients.matchAll({
      type: "window",
      includeUncontrolled: false,
    });
    for (const client of clients) {
      client.postMessage({ kind: "app-update-available", buildId });
    }
  } catch {
    // ignore client postMessage errors
  }
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const bc = new BroadcastChannel("dropnote-notifications");
      bc.postMessage({ kind: "app-update-available", buildId });
      bc.close();
    }
  } catch {
    // ignore BroadcastChannel errors
  }
}

async function invalidateStalePageRoutes(pagesCache, keepKey) {
  try {
    const keys = await pagesCache.keys();
    await Promise.all(
      keys
        .filter((req) => {
          try {
            const pathname = new URL(req.url).pathname;
            return pathname !== keepKey && pathname !== "/offline";
          } catch {
            return false;
          }
        })
        .map((req) => pagesCache.delete(req)),
    );
  } catch {
    // ignore stale page cleanup errors
  }
}

async function cacheNavigationResponse(resForCache, url, cacheKey, previousHtml) {
  try {
    if (!resForCache || !resForCache.ok) return;
    // Never cache redirected cross-plane responses under a different route's key
    if (resForCache.url) {
      try {
        const finalPathname = new URL(resForCache.url).pathname;
        if (finalPathname !== url.pathname) return;
      } catch {
        // ignore URL parse error
      }
    }

    const pagesCache = await caches.open(PAGES_CACHE);
    const assetsCache = await caches.open(ASSETS_CACHE);
    const cloneForPut = resForCache.clone();
    const html = await resForCache.text();
    if (isViteDevHtml(html)) return;

    const newEntryScriptUrl = extractEntryScriptUrl(html, url.origin);
    const servedCachedEntryScriptUrl =
      previousHtml != null ? extractEntryScriptUrl(previousHtml, url.origin) : null;
    const knownPreviousEntryScriptUrl = servedCachedEntryScriptUrl || lastEntryScriptUrl;
    const buildChanged =
      Boolean(newEntryScriptUrl) &&
      Boolean(knownPreviousEntryScriptUrl) &&
      knownPreviousEntryScriptUrl !== newEntryScriptUrl;
    const servedStaleBuild =
      Boolean(newEntryScriptUrl) &&
      Boolean(servedCachedEntryScriptUrl) &&
      servedCachedEntryScriptUrl !== newEntryScriptUrl;

    // Pre-cache all assets referenced by the new HTML BEFORE updating PAGES_CACHE
    // or notifying clients, and keep the previous build's chunks via LRU cap so
    // an already-open tab never 404s a lazy chunk mid-session.
    const urls = extractBundledAssetUrls(html, url.origin);
    if (urls.length > 0) {
      await Promise.allSettled(
        urls.map(async (assetUrl) => {
          const existing = await assetsCache.match(assetUrl);
          if (!existing) {
            await cacheAssetUrl(assetsCache, assetUrl);
          }
        }),
      );
      await trimCache(assetsCache, MAX_ASSET_ENTRIES);
    }

    const cacheControl = (cloneForPut.headers.get("cache-control") || "").toLowerCase();
    if (cacheKey && !cacheControl.includes("no-store")) {
      await pagesCache.put(cacheKey, cloneForPut);
    }

    if (newEntryScriptUrl) {
      lastEntryScriptUrl = newEntryScriptUrl;
    }

    if (buildChanged) {
      await invalidateStalePageRoutes(pagesCache, cacheKey);
      void warmAppShellAndPages();
    }

    if (servedStaleBuild && newEntryScriptUrl) {
      await notifyAppUpdateAvailable(newEntryScriptUrl);
    }
  } catch {
    // Best-effort background revalidation; never throw unhandled rejections
  }
}

async function revalidateNavigationInBackground(url, cacheKey, cachedResponse) {
  try {
    const previousHtml = cachedResponse ? await cachedResponse.clone().text().catch(() => null) : null;
    const freshRes = await fetch(url.href, {
      headers: { Accept: "text/html" },
      credentials: "same-origin",
      cache: "no-cache",
    });
    if (freshRes && freshRes.ok) {
      await cacheNavigationResponse(freshRes, url, cacheKey, previousHtml);
    }
  } catch {
    // Offline or flaky network — cached shell already served cleanly
  }
}

async function handleNavigateRequest(event, request, url) {
  const pagesCache = await caches.open(PAGES_CACHE);
  const cacheKey = resolvePageCacheKey(url.pathname);

  // 1. Stale-While-Revalidate for static consumer app-shell routes and /chat/<uuid>:
  //    Return cached HTML immediately (~5 ms) and refresh HTML + new build chunks in background.
  if (cacheKey) {
    const cachedExact =
      (await pagesCache.match(cacheKey)) ||
      (cacheKey === url.pathname ? await pagesCache.match(request) : null);
    if (cachedExact) {
      event.waitUntil(revalidateNavigationInBackground(url, cacheKey, cachedExact.clone()));
      return cachedExact;
    }
  }

  // 2. Cache miss (first visit) or Network-First routes (/portal/*, /console/*, /auth, /n/*, /join/*):
  //    Stream the network response immediately and perform cache writes asynchronously.
  const hasOfflineFallback = Boolean(await pagesCache.match("/offline"));
  try {
    const res =
      cacheKey && hasOfflineFallback
        ? await fetchWithTimeout(request, NAV_TIMEOUT_MS)
        : await fetch(request);
    if (res && res.ok) {
      event.waitUntil(cacheNavigationResponse(res.clone(), url, cacheKey, null));
    }
    return res;
  } catch {
    if (cacheKey) {
      const cachedExact =
        (await pagesCache.match(cacheKey)) ||
        (cacheKey === url.pathname ? await pagesCache.match(request) : null);
      if (cachedExact) return cachedExact;
    }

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

async function handleStaticAsset(event, request, url) {
  const cacheName =
    url.origin === self.location.origin && url.pathname.startsWith("/opencv/")
      ? OPENCV_CACHE
      : url.origin === self.location.origin && APP_SHELL_ASSETS.includes(url.pathname)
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
    isNuxtAsset && /(?:\/|\.)[a-zA-Z0-9_-]{6,}\.(?:js|mjs|css|woff2?)$/i.test(url.pathname);

  // Cache-First for immutable public icons, OpenCV wasm/script, fonts, and content-hashed Vite bundles
  if (
    cached &&
    (isHashedBundle ||
      url.pathname.startsWith("/opencv/") ||
      isFontOrigin(url) ||
      /\.(?:png|svg|ico|webp|jpg|jpeg|wasm|woff2?)$/i.test(url.pathname))
  ) {
    return cached;
  }

  // Stale-While-Revalidate for unhashed JS/CSS/manifest assets
  if (cached) {
    event.waitUntil(
      fetch(request)
        .then(async (res) => {
          if (res && res.ok && responseMatchesDestination(request, res)) {
            await cache.put(request, res.clone());
            if (cacheName === ASSETS_CACHE) {
              await trimCache(cache, MAX_ASSET_ENTRIES);
            }
          }
        })
        .catch(() => {}),
    );
    return cached;
  }

  try {
    const res = await fetch(request);
    if (res && res.ok && responseMatchesDestination(request, res)) {
      await cache.put(request, res.clone());
      if (cacheName === ASSETS_CACHE) {
        void trimCache(cache, MAX_ASSET_ENTRIES);
      }
    }
    return res;
  } catch {
    if (isNuxtAsset) {
      return Response.error();
    }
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
    if (AVATAR_PROXY_RE.test(url.pathname)) {
      event.respondWith(handleImmutableAvatarRequest(request));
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
      event.respondWith(handleNavigateRequest(event, request, url));
      return;
    }
    if (isStaticAssetPath(url.pathname)) {
      event.respondWith(handleStaticAsset(event, request, url));
      return;
    }
  } else if (isFontOrigin(url)) {
    event.respondWith(handleStaticAsset(event, request, url));
  }
});

/* Push & Notification Handlers */

function sanitizeTargetUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return "/chats";
  try {
    const parsed = new URL(rawUrl, self.location.origin);
    if (parsed.origin !== self.location.origin) return "/chats";
    return `${parsed.pathname}${parsed.search}${parsed.hash}` || "/chats";
  } catch {
    return "/chats";
  }
}

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = self.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

self.addEventListener("push", (event) => {
  let payload = {
    title: "DropNote",
    body: "You have a new notification",
    url: "/chats",
    tag: "dropnote-chat",
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        payload = {
          title:
            typeof parsed.title === "string" && parsed.title.trim()
              ? parsed.title.trim()
              : payload.title,
          body:
            typeof parsed.body === "string" && parsed.body.trim()
              ? parsed.body.trim()
              : payload.body,
          url: sanitizeTargetUrl(parsed.url),
          tag:
            typeof parsed.tag === "string" && parsed.tag.trim()
              ? parsed.tag.trim()
              : payload.tag,
        };
      }
    } catch {
      try {
        const text = event.data.text();
        if (text && text.trim()) payload.body = text.trim();
      } catch {
        // Keep visible fallback payload for Safari / iOS 3-strike compliance
      }
    }
  }

  event.waitUntil(
    Promise.allSettled([
      self.registration.showNotification(payload.title, {
        body: payload.body,
        icon: "/icon-192.png",
        badge: "/notification-badge-96.png",
        tag: payload.tag,
        renotify: true,
        data: { url: payload.url },
      }),
      (async () => {
        try {
          const clients = await self.clients.matchAll({
            type: "window",
            includeUncontrolled: true,
          });
          const hasVisible = clients.some((c) => c.visibilityState === "visible");
          if (
            !hasVisible &&
            self.navigator &&
            typeof self.navigator.setAppBadge === "function"
          ) {
            await self.navigator.setAppBadge().catch(() => {});
          }
        } catch {
          // ignore badge API errors
        }
      })(),
      (async () => {
        try {
          if (typeof BroadcastChannel !== "undefined") {
            const bc = new BroadcastChannel("dropnote-notifications");
            bc.postMessage({ kind: "push-received", url: payload.url });
            bc.close();
          }
        } catch {
          // ignore BroadcastChannel errors
        }
      })(),
    ]),
  );
});

self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      try {
        if (typeof Notification !== "undefined" && Notification.permission !== "granted") {
          return;
        }
        let newSub = event.newSubscription || null;
        if (!newSub) {
          const keyRes = await fetch("/api/push/public-key", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: "{}",
          });
          if (!keyRes.ok) return;
          const keyJson = await keyRes.json();
          const publicKey =
            keyJson && typeof keyJson.publicKey === "string" ? keyJson.publicKey : "";
          if (!publicKey) return;

          newSub = await self.registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(publicKey),
          });
        }

        const json = newSub.toJSON();
        const p256dh = json && json.keys && json.keys.p256dh;
        const auth = json && json.keys && json.keys.auth;
        if (!p256dh || !auth) return;

        const oldEndpoint =
          event.oldSubscription && typeof event.oldSubscription.endpoint === "string"
            ? event.oldSubscription.endpoint
            : undefined;

        await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            endpoint: newSub.endpoint,
            p256dh,
            auth,
            backgroundRotation: true,
            ...(oldEndpoint ? { oldEndpoint } : {}),
          }),
        });

        try {
          if (typeof BroadcastChannel !== "undefined") {
            const bc = new BroadcastChannel("dropnote-notifications");
            bc.postMessage({ kind: "push-subscription-changed" });
            bc.close();
          }
        } catch {
          // ignore BroadcastChannel errors
        }
      } catch {
        // Active client will reconcile on next launch if offline or unauthenticated
      }
    })(),
  );
});

function getClientPath(client) {
  try {
    const current = new URL(client.url, self.location.origin);
    return `${current.pathname}${current.search}${current.hash}`;
  } catch {
    return "";
  }
}

function postNotificationClickWithAck(client, targetUrl, timeoutMs = 450) {
  if (typeof MessageChannel === "undefined") {
    try {
      client.postMessage({ kind: "notification-clicked", url: targetUrl });
      return Promise.resolve(true);
    } catch {
      return Promise.resolve(false);
    }
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (acked) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(acked);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    try {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => finish(true);
      client.postMessage({ kind: "notification-clicked", url: targetUrl }, [channel.port2]);
    } catch {
      finish(false);
    }
  });
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawUrl = event.notification && event.notification.data && event.notification.data.url;
  const targetUrl = sanitizeTargetUrl(rawUrl);
  const fullUrl = new URL(targetUrl, self.location.origin).href;

  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const exactMatches = clients.filter((c) => getClientPath(c) === targetUrl);
      const targetClient =
        exactMatches.find((c) => c.focused) ||
        exactMatches.find((c) => c.visibilityState === "visible") ||
        exactMatches[0] ||
        clients.find((c) => c.focused) ||
        clients.find((c) => c.visibilityState === "visible") ||
        clients[0];

      if (targetClient) {
        if (typeof targetClient.focus === "function") {
          await targetClient.focus().catch(() => {});
        }
        const acked = await postNotificationClickWithAck(targetClient, targetUrl, 450);
        if (!acked) {
          if (typeof targetClient.navigate === "function") {
            await targetClient.navigate(fullUrl).catch(async () => {
              if (self.clients.openWindow) {
                await self.clients.openWindow(fullUrl).catch(() => {});
              }
            });
          } else if (self.clients.openWindow) {
            await self.clients.openWindow(fullUrl).catch(() => {});
          }
        }
        return targetClient;
      }

      if (self.clients.openWindow) {
        return await self.clients.openWindow(fullUrl);
      }
      return undefined;
    })(),
  );
});
