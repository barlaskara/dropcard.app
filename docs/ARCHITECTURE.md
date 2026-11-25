# DropNote Architecture & Design Guide

This document describes the Nuxt 4 + Nitro + Supabase application architecture, anonymous/email device lifecycle, offline PWA caching, DrawCode vision/QR pipeline, mobile chat layout, and design conventions of **DropNote**.

---

## 1. User Journey & Wayfinding

DropNote lets newcomers start immediately with zero signup walls or blocking onboarding modals:

1. **Silent Identity Boot (`app/plugins/bootstrap.client.ts`)**
   - Hydrates `useMatchbox()`, registers `/sw-push.js`, generates an on-device **Ed25519 + X25519** cryptographic identity (`getOrCreateCryptoIdentity`) with zero blocking modal, initializes Supabase auth (`initAuthed()`), and verifies/registers an **ECDSA P-256** non-extractable WebCrypto device session (`initDeviceIdentity()`) backed by an `HttpOnly` signed `mb_device` cookie.
2. **Primary Navigation (`app/components/BottomNav.vue`)**
   - Five destinations: **Drop (`/`, `/drop/*`)**, **Radar (`/radar`)**, centered **Scan (`/scan`)**, **Chats (`/chats`)**, and **Profile (`/profile`)**.
   - Shows live unread + pending-request badge counts on **Chats**, a lock hint on **Radar** when signed out, and automatically hides while the mobile virtual keyboard is open (`useMobileKeyboard`).
   - Remains visible and functional even on offline fallback states (`OfflineFallbackCard.vue`).
3. **Guided Drop & Post-Scan Flow (`/` → `/drop/dropcode` | `/drop/qr`, `/scan` → `/chat/[chatId]` & `/chats`)**
   - Home (`/`) presents a compact 3-step overview, header DropCode Guide drawer, a single **Drop a Note** CTA opening the mode picker (`DropCode` vs `Quick QR / Link`), and a **Scan Note** link (`/scan`).
   - `/drop/dropcode` auto-starts the camera inside a fixed viewfinder alongside Optional GPS / OpenStreetMap Location Lock; `/drop/qr` handles standalone Quick QR creation.
   - Scanning a Note QR, DropCode, or Profile Contact QR (`app/pages/scan.vue`, `ScanMatchedCard.vue`, `ScanContactCard.vue`) presents direct actions to **Open Chat**, **Add Contact & Connect**, or **Go to Chats** so users can navigate immediately to newly unlocked threads or accepted contacts.
   - Public links (`/n/[shortId]`) resolve Notes and personal Contact QRs cleanly with sanitized offline/expired fallbacks.

---

## 2. Anonymous Device & Email Account Lifecycle

DropNote balances anonymous local usage with optional multi-device email accounts while strictly isolating identities:

1. **Server Resolution (`server/utils/identity.ts`, `server/utils/server-utils.ts`)**
   - `resolveIdentity()` validates the signed `mb_device` cookie and optional Supabase `Authorization: Bearer` JWT.
   - **Strict Ownership Boundary**: If a cookie references an email-owned device (`devices.user_id != null`) and the caller is signed in as a different user—or sends no auth header when signed out—access is denied (`deviceMismatch: true`, `requiresRotation: true`, HTTP `409`), never leaking email-owned threads or QR codes to another account or anonymous session.
   - Once a chat slot (`participant_a_id` / `participant_b_id`) or QR (`owner_id`) is bound to an account, `slotFor()` and QR/contact endpoints require a matching authenticated `identity.userId` (stale `anonToken` values can never re-claim bound data).
2. **Multi-Device Sync & Bounded Consolidation (`server/api/chats/bind.post.ts`, `server/utils/device-consolidation.ts`)**
   - Signing in binds the browser's current unbound device and anonymous chats/Notes/requests/Spaces to `userId`.
   - Up to **`5` active devices** (seen within 30 days) remain linked concurrently so phones, tablets, and desktops stay synced in real time via `userInboxChannelName(userId)`.
   - Excess (>5) or stale (>30d) devices are retired safely via `migrateDevicesIntoTarget()`, which transfers chats, QRs, deduplicated `contact_requests` (`contact_requests_pair_pending`), hosted Spaces, offer redemptions, and Radar 24h Hi/DM cooldown logs **before** deleting retired device rows.
   - `reconcileContactQrsForUser()` keeps a single canonical Contact QR per account while avoiding `qr_codes_contact_per_device` unique constraint conflicts.
3. **Independent Per-Device Sign-Out (`app/utils/sign-out.ts`, `server/api/device/logout-session.post.ts`)**
   - Signing out unsubscribes Web Push on that browser, calls `POST /api/device/logout-session` (clears `mb_device`, removes only that browser's push subscription/Space check-in, and retires the device row only if another active device remains on the account—otherwise preserves server data intact), clears user-scoped browser caches (`clearUserBrowserCaches`), mints a new local crypto display handle, and rotates to a fresh anonymous WebCrypto device (`rotateDeviceIdentity()`).
   - `bootstrap.client.ts` also watches for cross-tab sign-outs or direct email-to-email switches and performs automatic cache isolation + device rotation.
4. **Account & Anonymous Data Deletion (`app/pages/profile/account.vue`, `server/api/account/delete.post.ts`, `server/api/device/delete.post.ts`)**
   - **Signed In**: Calls `POST /api/account/delete` (requiring `"DELETE"` confirmation), broadcasts `"account_deleted"` over `userInboxChannelName` + other active devices so concurrent tabs/devices auto-wipe via `useNotifications.ts`, removes the Supabase user and all owned data, and wipes local browser state (`wipeAllDeviceData()`).
   - **Signed Out**: **Delete account & all data** remains accessible in anonymous mode (`POST /api/device/delete`), wiping only strictly anonymous device records (`user_id IS NULL`) and local browser caches while leaving any email-backed accounts/chats/contacts safe on the server.

---

## 3. Offline PWA, Caching & Error Sanitization

- **Service Worker (`public/sw-push.js`)**:
  - `SHELL_CACHE` (`dropnote-shell-v3`): Precaches icons, manifest, and OpenCV vision assets (`/opencv/opencv.js`, `/opencv/opencv.wasm`).
  - `PAGES_CACHE` (`dropnote-pages-v3`): Network-first caching for key routes (`/`, `/drop/dropcode`, `/drop/qr`, `/scan`, `/chats`, `/profile`, `/profile/account`, `/profile/radar`, `/settings`, `/offline`, `/radar`, `/spaces`, `/host`) with `/offline` and HTML fallbacks.
  - `ASSETS_CACHE` (`dropnote-assets-v3`): Cache-first for content-hashed `/_nuxt/*` bundles & fonts, stale-while-revalidate for dynamic chunks.
  - Same-origin `/api/*` GET requests return a structured JSON `503` offline payload rather than throwing raw browser errors.
- **Client Offline Caches (`app/utils/chat-cache.ts`, `app/composables/useOnlineStatus.ts`)**:
  - Persists decrypted chat summaries (`dropnote.chats_snapshot.v1`) and thread histories (`matchbox.chat_messages.v1`) locally so saved conversations open cleanly offline (`app/pages/chat/[chatId].vue`).
- **Sanitized Errors (`app/utils/sanitize-error.ts`)**:
  - Client utilities (`apiPost`, `apiGet`) and pages wrap errors in `ApiClientError` and `sanitizeErrorMessage()`, stripping raw `FetchError`, URLs (`/api/...`), HTTP statuses, and stack traces before rendering any toast or inline alert.

---

## 4. Mobile Chat Virtual Keyboard Layout (`app/pages/chat/[chatId].vue`, `app/composables/useMobileKeyboard.ts`)

- `nuxt.config.ts` sets `interactive-widget=resizes-content` in the viewport meta tag.
- `app/pages/chat/[chatId].vue` mounts as a fixed full-viewport flex column (`top: viewportOffsetTop`, `height: viewportHeight || 100dvh`):
  1. **Pinned Header**: Non-scrolling `shrink-0` header stays anchored at the top when the software keyboard opens.
  2. **Dynamic Message Container**: `min-h-0 flex-1 overflow-y-auto` shrinks cleanly to fit remaining height; a `ResizeObserver` + `focus` handler keeps scroll pinned to the newest message when the user is near the bottom or actively typing.
  3. **Keyboard-Aware Composer & BottomNav**: `BottomNav.vue` hides when `isKeyboardOpen` is true and the composer collapses its extra bottom nav clearance.

---

## 5. Universal Scan & DropCode Vision Pipeline

Shared between **DropCode Studio (`/drop/dropcode`)** and **Scan (`/scan`)**:

- **Hardware Management (`app/composables/useCamera.ts`, `useWakeLock.ts`)**: Explicit camera start/stop lifecycle with torch, flip, and auto-zoom disabled by default (`autoZoomEnabled: false`).
- **Off-Thread Vision (`app/workers/vision.worker.ts`, `shared/drawcode/*`)**: Detects the Top-Left Donut (`○`) or Solid Square (`■`) plus 3 Solid Circles (`●`), validates approximate square quad constraints (`detectMarkers.ts`), warps into a `64×64` binary matrix (`normalize.ts`), and matches via dilated morphological similarity (`0.30 * exact + 0.70 * dilated`, `ACCEPT_THRESHOLD = 0.78`, `CONSISTENCY_THRESHOLD = 0.82`).
- **QR Decoding (`shared/qr/decodeQr.ts`)**: Uses `jsqr` on live camera frames and uploaded photos to route `/join/[poolId]` and `/n/[shortId]` targets.

---

## 6. Design System & Theme Contract (`app/assets/css/main.css` & `app/utils/theme.ts`)

- **7 Built-In Palettes**: `night`, `ember`, `brutal` (dark) and `paper`, `mint`, `playful`, `editorial` (light), applied pre-hydration via inline script in `nuxt.config.ts` and persisted via `matchbox-theme`.
- **Semantic Surfaces**: Components use Tailwind CSS v4 tokens (`surface-card`, `bg-background`, `bg-card`, `bg-secondary`, `bg-surface`, `bg-surface-2`, `border-border`, `text-foreground`, `text-muted-foreground`, `bg-primary`).
- **Accessibility & Restraint**: Minimum `40px–44px` (`min-h-10` / `min-h-11`) touch targets for interactive controls; static metadata uses clean inline typography without decorative pill stacks.
