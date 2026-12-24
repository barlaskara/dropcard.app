---
name: dropnote-pwa-notifications
description: Architecture, operational rules, Android/iOS Home Screen PWA mechanics, VAPID Web Push delivery, Service Worker (v7 SWR) caching, IndexedDB chat cache (`dropnote-chat-cache`), hybrid update UX, self-hosted fonts, notification state management refactor blueprint, and future roadmap for DropNote (dropnote.ch).
---

# DropNote Notification, Web Push & Android/iOS PWA Guide

This runbook documents how DropNote's **in-app notifications**, **VAPID Web Push**, and **Android / iOS Home Screen PWA** layers work end-to-end, what has been hardened, how to refactor notification state cleanly across our monorepo, and what improvements are planned next.

---

## 1. System Overview & End-to-End Flow

```text
Domain Actions (ChatService, ContactService, NoteService, RadarService, IdentityService)
   │
   ▼ (always awaited via Promise.allSettled — safe on Vercel serverless)
NotificationService (packages/backend/src/modules/notifications/)
   │
   ├──► 1. Live Client Updates (Vercel-Friendly Adaptive Polling)
   │       • Active chat: app/adapters/web/realtimeClient.ts → POST /api/chats/poll (2.5s → 5s → 8s)
   │       • Inbox list:  POST /api/chats/list (25s, conditional fingerprint/unchanged, 1.5s visibility dedup)
   │       • server/utils/realtime.ts is a provider-independent no-op RealtimePort
   │         (legacy Supabase Realtime REST broadcasts removed)
   │
   └──► 2. Background OS Push: server/utils/push.ts
           web-push v4 (ESM-safe loader, https.Agent keepAlive:false, 5s timeout, 1x 300ms retry)
           │
           ├──► Android / Chrome / Firefox ──► fcm.googleapis.com / mozilla push
           └──► iOS 16.4+ / iPadOS PWA     ──► web.push.apple.com (APNs)
                   │
                   ▼
           public/sw-push.js (CACHE_VERSION = "v7")
             • fetch (SWR)     → serves cached app-shell HTML immediately (~5 ms) and revalidates in background
                               → pre-caches new build chunks before notifying clients `{ kind: "app-update-available" }`
             • push            → always shows visible notification (iOS 3-strike safe)
                               → updates App Badge (self.navigator.setAppBadge)
                               → posts { kind: "push-received", url } via BroadcastChannel
                                 (consumed by both useNotifications.ts & useChatRealtime.ts)
             • notificationclick → prefers client already on targetUrl → focuses window
                                 → always posts { kind: "notification-clicked", url } w/ 450 ms MessageChannel ACK
                                 → app ACKs synchronously, compares live Vue Router fullPath (SPA nav or same-chat
                                   poll nudge + tray clear); hard navigate()/openWindow() only if unacknowledged
             • pushsubscriptionchange → ignored unless Notification.permission === "granted"
```

---

## 2. Android vs. iOS (16.4+) Rules & Constraints

| Capability / Constraint | Android (Chrome / Edge / Samsung) | iOS / iPadOS (Safari 16.4+) | DropNote Enforcement |
| :--- | :--- | :--- | :--- |
| **Install Detection** | `beforeinstallprompt` + `appinstalled` + `(display-mode: standalone)` | No install prompt; detects Safari & non-deprecated `maxTouchPoints` iPadOS + `navigator.standalone` | `usePWAInstall.ts`, `PushNotificationsCard.vue` (Safari Share → Add to Home Screen guide) |
| **Push Outside Installed App** | Allowed in regular browser tabs | **Strictly blocked** in Safari tab; requires **Add to Home Screen** + launch from Home Screen | `hasBrowserPushSupport()` checks `PushManager in window` only after mount |
| **Push Gateway** | `fcm.googleapis.com` | `web.push.apple.com` (APNs) | Both share non-`keepAlive` `https.Agent` (`PUSH_HTTPS_AGENT`) + `5s` timeout + `300ms` retry |
| **Permission Gesture** | Flexible | `Notification.requestPermission()` **must** run synchronously on tap | First awaited call inside `enablePush()` |
| **Silent Push Penalty** | Lenient | **3-strike rule**: 3 pushes without visible UI revoke the subscription | `sw-push.js` always calls `showNotification()` in `event.waitUntil()`, even on malformed payload |
| **Payload Limit** | ~4 KB | **4096 bytes max** (`413 PayloadTooLarge`) | `buildPushPayloadJson()` clamps UTF-8 JSON to `<= 3500 B` |
| **Coalesce `Topic` Header** | `Topic` (`<= 32` safe chars) | Strictly enforced (`400 BadTopic` otherwise) | `sanitizeWebPushTopic()` normalizes `chat-<uuid>` & caps to 32 `[A-Za-z0-9_-]` chars |
| **VAPID Subject** | `mailto:` or `https:` | Rejects `https://localhost...` with `403 BadJwtToken` | `isValidVapidSubject()` rejects localhost in prod; default `mailto:push@dropnote.ch` |
| **Stale Endpoint Cleanup** | `404`, `410`, `NotRegistered`, `InvalidRegistration` | `410 Unregistered`, `400 BadDeviceToken`, `400 DeviceTokenNotForTopic` | `isStalePushSubscriptionError()` auto-deletes stale rows in `push_subscriptions` |
| **App Icon Badge** | Supported in Chromium desktop/Android PWAs | Supported in iOS 16.4+ Home Screen PWAs | `navigator.setAppBadge(unread)` / `clearAppBadge()`, SW `self.navigator.setAppBadge()` |

---

## 3. Push Subscription State Machine & Clean Logs

DropNote separates **OS permission** (`Notification.permission`), **in-app pause intent** (`localStorage: dn_push_user_paused`), and **server sync dedup** (`sessionStorage: dn_push_sync_fp`):

| User / OS State | Storage Flags | Network Calls (`public-key` / `subscribe`) | UI State (`PushNotificationsCard.vue`) |
| :--- | :--- | :--- | :--- |
| **Never enabled** (`default`) | `dn_push_user_paused` unset | **Zero** `/api/push/*` calls on mount or reload | Shows `"Enable"` card & `/chats` banner |
| **Enabled** (`granted` + active sub) | `dn_push_user_paused` removed; `dn_push_sync_fp = endpoint\|deviceId\|userId\|p256dh` | Syncs only once per session unless key/device/user changes; verifies VAPID key match | Emerald checkmark + `"Pause"` + `"Test"` button |
| **Explicit In-App Pause** (`Pause` button click) | `dn_push_user_paused = "1"`; `dn_push_sync_fp` cleared | Unsubscribes locally + `POST /api/push/unsubscribe`; **zero** calls on future reloads | Muted icon + `"Push notifications are paused on this device."` + `"Enable"` |
| **Sign-Out / Session Transition** | `dn_push_user_paused` **not** set (`markUserPaused: false`); `dn_push_sync_fp` cleared | `detachBrowserPushSubscription({ markUserPaused: false })` clears server binding cleanly without locking out future sessions | Ready to auto-sync / opt back in cleanly on next sign-in |
| **OS Settings OFF** (`denied` while old sub exists) | `dn_push_user_paused` **not** set; `dn_push_sync_fp` cleared | Auto-unsubscribes locally + deletes DB row once; zero retries afterward; SW `pushsubscriptionchange` exits early | Red `BellOff` + `"Blocked in browser settings..."` |
| **OS Settings Back ON** (or SW update drops sub) | `dn_push_user_paused` unset + `permission === "granted"` | On reload **or** `visibilitychange` foreground return, auto-fetches VAPID key, calls `pushManager.subscribe()`, syncs to server | Immediately returns to active green state |
| **Explicit Re-enable** (`enablePush()`) | Clears `dn_push_user_paused`; updates `dn_push_sync_fp` | Force-refreshes VAPID key (`getServerVapidPublicKey(true)`), subscribes if needed, force-upserts | Active green state + confirmation toast |

**Server Log Cleanliness:** `notifyDevicesPush()` exits immediately (`rows.length === 0`) when a target has no subscriptions — zero VAPID work, zero outbound HTTP, zero logs. Real failures log redacted diagnostics: `host=... status=... code=... reason="..."` (never logging push endpoint URLs/tokens).

---

## 4. Installed-PWA Service Worker Strategy (`public/sw-push.js` `v7`)

- **4-Tier Cache Split:**
  - `dropnote-shell-v7`: Manifest, icons, notification badge.
  - `dropnote-pages-v7`: Stale-While-Revalidate (SWR) cache for `CACHEABLE_PAGE_ROUTES` (`["/", "/chats", "/scan", "/radar", "/airnotes", "/drop/dropcode", "/drop/qr", "/drop/airnote", "/settings", "/profile", "/offline", "/about"]`) plus normalized `/_shell/chat` for `/chat/<uuid>` push-notification opens; intentionally excludes `/portal/*`, `/console/*`, `/auth`, `/n/*`, `/join/*`, and `/api/*`.
  - `dropnote-assets-v7`: Production Nuxt JS/CSS/self-hosted WOFF2 variable fonts (`@fontsource-variable/public-sans`, `@fontsource-variable/space-grotesk`) served Cache-First (capped at `MAX_ASSET_ENTRIES = 350` so two full build generations coexist safely without mid-session chunk 404s); unhashed SWR refreshes run inside `event.waitUntil(...)`.
  - `dropnote-opencv-v1` (`OPENCV_CACHE`): `/opencv/opencv.js` & `.wasm`, intentionally versioned independently so routine app updates do **not** re-download multi-MB CV binaries.
- **IndexedDB Chat Cache (`dropnote-chat-cache` v1):** Dedicated DB (`chats`, `messages`, `meta` stores, separate from `matchbox-identity`) with crash-safe reload migration that removes legacy `localStorage` keys (`matchbox.chat_messages.v1`, `dropnote.chats_snapshot.v1`) only after `tx.oncomplete`, hot in-memory write-through reads, `BroadcastChannel` cross-tab invalidation, server-reconciled orphan pruning, and graceful `localStorage` fallback when IndexedDB is unavailable.
- **SWR Fast Launch & Hybrid Update UX (`app/composables/useAppUpdate.ts`):**
  - Cached consumer shell routes return immediately (~5 ms) from `PAGES_CACHE` while `event.waitUntil(...)` fetches fresh HTML, pre-caches new `/_nuxt/*` assets first, updates `PAGES_CACHE`, and broadcasts `{ kind: "app-update-available", buildId }` when `entryScriptUrl` changes.
  - Cache-miss and Network-First navigations stream the network response immediately and perform cache writes asynchronously inside `event.waitUntil(...)`.
  - **Hybrid Apply:** While the app is open, `useAppUpdate.ts` shows a single optional `"Update ready · Refresh"` toast (`vue-sonner`); on the next cross-page route change (excluding `/auth`, `/portal/*`, `/console/*`) or next cold open, the new cached build applies silently with a 30s reload-loop guard.
- **Installed-PWA Idle Warming (`bootstrap.client.ts`):** `WARM_CACHE` (`dn_sw_warmed_v7`) warms app shell; `WARM_PWA_HEAVY` (`dn_sw_pwa_warmed_v7`, OpenCV + `PWA_CORE_ROUTES` including `/radar`) triggers via `requestIdleCallback` **only** inside installed standalone PWAs and skips when `navigator.connection.saveData` is true.
- **HTTP & CDN Headers (`nuxt.config.ts`):** `/sw-push.js` sends `Cache-Control: no-cache, no-store, must-revalidate` + `Service-Worker-Allowed: /`; `/api/**`, `/auth`, `/portal/**`, `/console/**` send `no-store`; `/chat/**` sends `private, no-cache` (never cached by shared CDNs, while allowing `sw-push.js` to cache the generic `/_shell/chat` shell for fast/offline push-notification opens); static consumer app-shell routes (including `/airnotes`) send `public, max-age=0, s-maxage=300, stale-while-revalidate=86400` + `Vary: Host`; `/_nuxt/**` sends `max-age=31536000, immutable`.

---

## 5. Summary of Work Completed

1. **VAPID Config Hardening (`server/utils/push.ts`, `public-key.post.ts`, `test.post.ts`):** Strict P-256 base64url + key-pair math verification, `deriveVapidPublicKey()` auto-derivation fallback when only `VAPID_PRIVATE_KEY` is set, production `localhost` `VAPID_SUBJECT` guard, handled `503` via `VapidConfigError`, and ESM-safe `loadWebPush()` (`web-push` v4).
2. **Vercel Serverless Delivery Stability:** Fixed `host=fcm.googleapis.com status=network` socket hang-ups by using a non-`keepAlive` `https.Agent`, raising timeout to `5_000 ms`, adding a `300 ms` transient network retry, and pruning APNs `400 BadDeviceToken` + `410 Unregistered`.
3. **Seamless Allow / Pause / OS Toggle / Reload Lifecycle:** Added `dn_push_user_paused` vs. OS permission auto-recovery, `visibilitychange` foreground re-sync in `bootstrap.client.ts`, session fingerprint dedup (`dn_push_sync_fp`), early SW `pushsubscriptionchange` permission guard, removed unnecessary `/api/push/public-key` mount prefetches, and fixed paused state UI in `PushNotificationsCard.vue`.
4. **Private Realtime & Client Engine:** Provider-independent `RealtimePort` (`server/utils/realtime.ts`) paired with Nitro adaptive polling, reconnect backoff, multi-tab sync, `syncPending` coalescing, and App Badge sync (`useNotifications.ts`).
5. **Chat Cache, Lean Polling, Dead Broadcast Removal & Push-Click Hardening (2026-12-19 / 2026-12-24):**
   - **Legacy Broadcast Removal (`server/utils/realtime.ts`):** Removed legacy outbound Supabase Realtime HTTP broadcast code and env flags completely; `server/utils/realtime.ts` is now a clean provider-independent no-op `RealtimePort` swap point while adaptive polling + VAPID Web Push handle live updates.
   - **Dead Notification Code Removal & Singleton Channel:** Deleted `handleIncomingRealtimeEvent`, `processedEventIds`, `pushEventToInbox`, and `unreadEvents` (`useNotifications.ts` shrunk to `609` lines) and unified cross-tab messaging via `app/utils/broadcast-channel.ts` (`useNotifications.ts`, `useAppUpdate.ts`, `chat-cache.ts`, `wipe-device.ts`, `useChatRealtime.ts`).
   - **IndexedDB Chat Cache (`dropnote-chat-cache` v1):** `createAsyncChatCacheStore()` + `app/adapters/web/indexedDbChatCache.ts` migrates legacy `localStorage` atomically after `tx.oncomplete`, skips redundant `port.isAvailable()` probes after `init()`, and supports `POST /api/chats/get` pagination (`limit`, `before`, `hasMore`) + `POST /api/chats/list` conditional `fingerprint`/`unchanged` (plus `1,500 ms` `visibilitychange` dedup in `realtimeClient.ts`).
   - **Push Arrival & Click Fixes:** `useChatRealtime.ts` subscribes to `BroadcastChannel` `push-received` and SW `notification-clicked` (via `notificationRouting.ts`); `public/sw-push.js` `notificationclick` prefers a matching client, sends `notification-clicked` with a `450 ms` `MessageChannel` ACK, and avoids hard reloads on live SPAs; `useNotifications.ts` ACKs synchronously, routes via live Vue Router `fullPath`, and auto-clears stale OS tray banners via `reg.getNotifications({ tag: "chat-" + chatId })`.
   - **Pagination-Safe Chat Scroll:** `useChatScroll.ts` + `chatScrollPolicy.ts` watch `[chatId, messageCount, latestMessageKey]` with `isPrepending` guard so `"Load older messages"` never snaps back to the bottom.
6. **Automated Coverage:** `server/utils/__tests__/push.test.ts` (8 tests), `server/utils/__tests__/realtime.test.ts` (2 tests), `app/features/chats/__tests__/notificationRouting.test.ts` (3 tests), `app/features/chats/__tests__/chatScrollPolicy.test.ts` (8 tests), `app/adapters/web/__tests__/realtimeClient.test.ts` (1 test), and `packages/app-core/src/__tests__/chatCache.test.ts` (7 tests) within the **44-file / 207-test** Vitest suite. Also includes in-app `chat_left` delivery (`NotificationService.notifyPeerLeft`) intentionally omitting `pushPayload` to avoid noisy OS pushes when a chat party leaves.

---

## 6. Code Organization & Notification State Refactor Blueprint

Right now, **`app/composables/useNotifications.ts`** (`609` lines, down from `~1,018` after deleting dead realtime event code) still combines state persistence, polling orchestration, and OS tray cleanup, while **`app/composables/usePushNotifications.ts`** (`455` lines) mixes Push API state, storage flags, and composable bindings. Cross-tab messaging is already unified in `app/utils/broadcast-channel.ts`. When adding features or switching transports, split the remaining pieces cleanly along our Layered Vertical Split boundaries:

```text
packages/contracts/src/notifications/
  └── protocol.ts              # Typed BroadcastChannel / SW postMessage unions & PushStatus DTO

packages/app-core/src/notifications/
  └── store.ts                 # Pure notification state reducer + unread/dedup logic (0 Vue/DOM deps, unit-tested)

app/features/notifications/
  ├── useNotificationStore.ts  # Reactive Nuxt useState wrapper + localStorage persistence + App Badge + toasts
  ├── useInboxTransport.ts     # Realtime transport seam (wraps RealtimeClientPort / POST /api/chats/poll;
  │                            #   single file to swap if moving Realtime to Nitro WebSockets / SSE)
  ├── usePushManager.ts        # PushManager, VAPID key cache, dn_push_user_paused, dn_push_sync_fp
  └── useNotificationBridge.ts # Single BroadcastChannel("dropnote-notifications") + SW message + visibility/online coordinator

app/composables/
  ├── useNotifications.ts      # Thin facade re-exporting public API for pages/components
  └── usePushNotifications.ts  # Thin facade re-exporting push controls
```

**Why this split helps:**
- **Pure State Testing:** Moving `PersistedNotificationState` unread math into `@dropnote/app-core` makes notification state 100% deterministic and unit-testable in Vitest without mocking Nuxt or DOM APIs.
- **Clean Transport Seam (`useInboxTransport.ts`):** When upgrading `RealtimeClientPort` from adaptive polling (`app/adapters/web/realtimeClient.ts` → `POST /api/chats/poll`) to Nitro SSE/WebSockets, only `useInboxTransport.ts` + `server/utils/realtime.ts` need to change; store, badges, push, and UI stay untouched.
- **Boundary Compliance:** Keeps zero `@supabase/*` imports in `app/`, confines `apiClient` calls cleanly, and keeps `app/components/` completely free of transport logic.

---

## 7. Future Improvements & Roadmap

1. **Cross-Device Read Sync:** When `markChatRead(chatId)` runs on one device, broadcast a lightweight `chat_read` event over `inbox:user:<uid>` (and call `navigator.clearAppBadge()`) so a paired laptop/tablet clears unread badges immediately.
2. **Foreground Push Suppression:** In `ChatService` / `NotificationService` (or via a short-lived active-chat presence hint), skip or downgrade OS push alerts if the recipient already has that `chatId` focused in an active Realtime connection, preventing double alert chimes.
3. **Nuxt/Nitro Server Realtime Evaluation:** Evaluate replacing adaptive polling (`RealtimeClientPort`) with Nitro SSE/WebSockets (with Redis/Postgres `LISTEN` fan-out for multi-instance serverless deployments) wired into `server/utils/realtime.ts`. *(Queued next architectural discussion.)*
4. **Notification Preferences & Privacy:** Per-chat mute (`mutedUntil`), quiet hours, and a toggle between generic push previews (*"New private message"*) vs. snippet previews.
5. **90-Day Stale Subscription Housekeeping:** Extend `purge_expired_data()` to prune `push_subscriptions` rows untouched for > 90 days whose devices/users are no longer active.
6. **Declarative Web Push:** *(Hybrid PWA update toast via `useAppUpdate.ts` is already live.)* Evaluate Safari 18.4+ Declarative Web Push as support matures.
7. **Client Push Lifecycle Unit Tests:** Add Vitest tests (mocking `PushManager`, `Notification.permission`, and `localStorage`/`sessionStorage`) covering `allow → pause → reload → allow` and `OS deny → OS restore → visibilitychange`.

---

## 8. Quick Operations & Log Decoder

- **Required Production Env Vars:** `VAPID_PRIVATE_KEY`, `VAPID_PUBLIC_KEY` (optional fallback auto-derives if omitted, but explicit is best), `VAPID_SUBJECT` (`mailto:push@dropnote.ch` or `https://dropnote.ch`, never `localhost`).
- **Log Decoder:**
  - `status=410` or `400 BadDeviceToken` → Normal stale browser/uninstalled iOS PWA token; auto-pruned from `push_subscriptions`.
  - `status=network code=ECONNRESET` → Transient socket drop; automatically retried once after `300 ms`. Repeated occurrences inspect `code` and `reason`.
  - `503` on `/api/push/public-key` (`[push] VAPID configuration error:`) → Missing `VAPID_PRIVATE_KEY`, mismatched `VAPID_PUBLIC_KEY`, or localhost `VAPID_SUBJECT` in production.
- **Verification Gate:** `npm run test && npm run typecheck && npm run lint` (and `npm run build` outside sandbox).
