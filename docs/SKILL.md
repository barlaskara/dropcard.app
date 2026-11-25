---
name: dropnote-agent
description: Operational runbook and skill for AI agents developing, debugging, and extending Dropnote (dropnote.ch). Covers anonymous & multi-device account invariants, DrawCode computer vision rules, 6-digit short_id handling, offline PWA caching & error sanitization, mobile keyboard chat layout, Nuxt 4 + Nitro architecture, and Supabase/mock-db parity.
---

# Dropnote Agent Skill & Runbook

This skill defines the architectural conventions, domain and security invariants, computer-vision parameters, and development/verification runbooks for AI agents working in the **Dropnote** codebase.

---

## 1. Project Overview & Tech Stack

Dropnote (`dropnote.ch`) is an offline-capable progressive web app connecting physical paper doodles ("DrawCodes"), instant QR slips, permanent Personal Contact QRs, localized Radar & hosted Spaces, and ephemeral 48-hour chats.

- **Frontend**: Nuxt 4 (`app/`), Vue 3 (`<script setup lang="ts">`), Tailwind CSS v4 (`@import "tailwindcss";` with 7 built-in themes).
- **Backend / API**: Nuxt Nitro server engine (`server/api/*`, `server/utils/*`) with Zod body validation (`readValidatedBodySafe`).
- **Computer Vision**: Client-side Web Worker (`app/workers/vision.worker.ts`) using OpenCV.js (`public/opencv/`) + `jsqr` (`shared/qr/decodeQr.ts`).
- **Persistence**: Supabase (PostgreSQL + Auth + Realtime + Storage) paired with non-extractable WebCrypto `ECDSA P-256` device sessions (`mb_device` HttpOnly cookie) and an in-memory mock database fallback (`shared/supabase/mock-db.ts`) when live Supabase credentials are absent.

---

## 2. Domain & Security Invariants

### A. Anonymous Device & Email Account Lifecycle (CRITICAL)
1. **Strict Ownership Boundary (`server/utils/identity.ts`, `server/utils/server-utils.ts`)**:
   - `resolveIdentity()` **must deny** access (`deviceId: null`, `anonToken: null`, `deviceMismatch: true`) whenever a `mb_device` cookie belongs to an email (`devices.user_id != null`) that does not match the caller's verified Supabase `userId`, or when `!hasAuthHeader` on an owned device (`requiresRotation: true`).
   - In `slotFor(chat, identity)`: once `participant_a_id` or `participant_b_id` is non-null, **only** matching `identity.userId` grants access to that slot—never fall back to `anonToken` or `deviceId`.
   - For QR ownership (`qr_codes.owner_id != null`), `contacts/resolve.post.ts`, `contacts/request.post.ts`, `sparks/claim.post.ts`, and `sparks/update.post.ts` require matching `identity.userId`.
2. **Multi-Device Consolidation Without Data Loss (`server/utils/device-consolidation.ts`, `server/api/chats/bind.post.ts`)**:
   - Up to **`5` active devices** seen within **30 days** stay concurrently linked per `userId` (synced via `userInboxChannelName(userId)`).
   - **Never delete** retired/stale/excess devices before calling `migrateDevicesIntoTarget({ userId, targetDeviceId, sourceDeviceIds })`. It transfers chats, Note QRs, Contact QRs, deduplicated `contact_requests`, Spaces, offer redemptions, and merges Radar presence + 24h Hi/DM cooldown logs (`mergePresenceMeta`) *first* to avoid `ON DELETE CASCADE` loss.
   - Always delete duplicate `kind = 'contact'` rows in `reconcileContactQrsForUser()` **before** updating `owner_device_id` on the canonical Contact QR to prevent violating unique index `qr_codes_contact_per_device`.
   - Deduplicate pending `contact_requests` against `contact_requests_pair_pending` and delete self-directed rows before updating `from_device`/`to_device`.
3. **Per-Device Sign-Out, Account Switching & Rotation**:
   - Sign-out always routes through `signOutAndRotateDevice()` (`app/utils/sign-out.ts`), calling `POST /api/device/logout-session` while Bearer is still attached, clearing user caches (`clearUserBrowserCaches`), minting a fresh crypto display identity, and rotating to a fresh anonymous device (`rotateDeviceIdentity()`).
   - Wrap manual sign-out / delete flows in `setManualAuthTransition(true/false)` so `app/plugins/bootstrap.client.ts` does not double-rotate concurrently.
   - `rotateDeviceIdentity()` must remain single-flight.
4. **Account & Anonymous Deletion**:
   - Signed-in deletion (`POST /api/account/delete`) broadcasts `"account_deleted"` to `userInboxChannelName` + sibling active devices before returning so other tabs/devices wipe cleanly via `useNotifications.ts`.
   - Signed-out deletion (`POST /api/device/delete`) rejects signed-in callers (`400`) or email-owned device cookies (`403`) and only deletes strictly unbound records (`devices.user_id IS NULL`, `qr_codes.owner_id IS NULL`, `spaces.host_id IS NULL`, and chat slots where `participant_x_id IS NULL`).
   - Always keep **Delete account & all data** visible in `app/pages/profile/account.vue` in both signed-in and signed-out states, clearly explaining anonymous vs email-backed scope.

### B. Offline PWA Caching & Error Sanitization (CRITICAL)
1. **No Raw Errors in UI**:
   - Every user-visible error string from API/network calls must pass through `sanitizeErrorMessage()` (`app/utils/sanitize-error.ts`) or `ApiClientError`. Never surface stack traces, `FetchError`, `/api/...` paths, or raw fetch messages.
2. **Service Worker (`public/sw-push.js`)**:
   - Keep `APP_SHELL_ASSETS` and `KEY_ROUTES` updated whenever new primary routes or static OpenCV/PWA assets are added, and bump `CACHE_VERSION` when changing cache schemas so `activate` purges old caches.
   - All `/api/*` GET failures return sanitized JSON `503`.
3. **Offline Navigation & Cache Hygiene**:
   - Network-dependent screens use `OfflineFallbackCard.vue` (`checkConnection()` retry) while leaving `BottomNav.vue` mounted and usable.
   - Offline chat history (`app/utils/chat-cache.ts`) must always be cleared on sign-out, account switch, or device wipe (`clearUserBrowserCaches`, `wipeAllDeviceData`).

### C. Mobile Chat Virtual Keyboard Layout
- Keep `interactive-widget=resizes-content` in `nuxt.config.ts`.
- In `app/pages/chat/[chatId].vue`, drive the fixed chat shell from `useMobileKeyboard()` (`viewportHeight`, `viewportOffsetTop`, `isKeyboardOpen`) + `100dvh` fallback:
  - Header remains `shrink-0` and pinned.
  - Only `messagesContainerRef` (`min-h-0 flex-1 overflow-y-auto`) resizes and auto-scrolls when focused/resized (`ResizeObserver` + `shouldStickToBottom`).
  - `BottomNav.vue` hides via `v-show="!isKeyboardOpen"` while the keyboard is active.

### D. The 6-Digit Code & `short_id`
1. **Single Source of Truth**: `qr_codes.short_id` is the **only** identifier used for short URLs (`/n/:shortId`), QR codes, and 6-digit numeric claim/approval codes. Do **not** add redundant `code` or `approval_code` columns.
2. **Generation & Lookup**: Generated using `make6DigitCode()` in `server/utils/server-utils.ts` (`100000`–`999999`). Query via case-insensitive `.ilike("short_id", code)` or `.eq("short_id", code)`.
3. **Post-Scan Navigation**: After scanning a Note QR, DropCode, or Profile Contact QR (`app/pages/scan.vue`, `ScanMatchedCard.vue`, `ScanContactCard.vue`, `app/pages/n/[shortId].vue`), keep direct navigation links to `/chat/[chatId]` and `/chats` available.

### E. Secret Note Editing
- Endpoint: `POST /api/sparks/update` (`{ shortId, chatId, message, anonToken }`).
- Ownership check verifies `owner_id` (matching `identity.userId` when bound) or unbound `owner_device_id` / `owner_anon_token`, and updates both `qr_codes.message` and existing opening `messages` (`sender_slot: 'a'`).

### F. DropCode Marker, Geometry & Scoring Constraints
- **DropCode Topology**: Top-Left hollow Donut (`○`) or Solid Square (`■`), plus 3 Solid Circles (`●`) in the other corners, enclosing a center doodle.
- **Approximate Square Constraint (`shared/drawcode/detectMarkers.ts`)**:
  - Corner angles: `maxCos <= cos(50°)`
  - Opposite side parallelism: `parCos >= cos(38°)`
  - Diagonal ratio: `>= 0.58`
  - Squareness: `>= 0.50`
  - Taper / trapezoid rejection: `>= 0.46`
  - Viewfinder HUD (`app/components/drawcode/DetectionOverlay.vue`) draws red corner targets; candidate ranking rewards `cornerProxBonus`.
  - Auto-zoom is disabled by default (`autoZoomEnabled: false` in `useCamera.ts`).
- **Thresholds (`shared/drawcode/config.ts`, `shared/drawcode/similarity.ts`)**:
  - `ACCEPT_THRESHOLD = 0.78`, `MARGIN_THRESHOLD = 0.08`, `CONSISTENCY_THRESHOLD = 0.82`, `DUPLICATE_REJECT_THRESHOLD = 0.72`, `ROTATION_CHECK_THRESHOLD = 0.95`.
  - Score blend: `exactScore * 0.30 + dilatedScore * 0.70`; consensus `averageBitmaps` threshold `0.50`.

---

## 3. Directory & File Reference

```text
app/
├── components/
│   ├── BottomNav.vue               # Persistent nav (badges, lock icon, hides when keyboard opens)
│   ├── drawcode/
│   │   ├── DetectionOverlay.vue    # Viewfinder HUD: red corner targets, quad box, status
│   │   ├── DrawCodeScannerView.vue # Unified camera + photo upload frame
│   │   ├── DropConfirmedView.vue   # Post-drop summary with 6-digit code & QR
│   │   ├── ScanContactCard.vue     # Post-scan Contact QR actions (Connect / Open Chat / Chats)
│   │   ├── ScanMatchedCard.vue     # Post-scan Note/DrawCode actions (Open Chat / Chats)
│   │   └── ScanNoMatchCard.vue     # Fallback 6-digit manual code entry
│   └── matchbox/
│       ├── AppShell.vue            # Page header & layout shell
│       ├── MyContactCode.vue       # Personal Contact QR (/n/:shortId), reloads on identity swap
│       ├── OfflineFallbackCard.vue # Sanitized offline recovery UI
│       └── OfflineIndicator.vue    # Persistent offline banner
├── composables/
│   ├── useAuthed.ts                # Reactive Supabase auth session
│   ├── useDeviceIdentity.ts        # Single-flight device init, rotation & account bind
│   ├── useMobileKeyboard.ts        # visualViewport keyboard detector for mobile chat
│   ├── useNotifications.ts         # Realtime inbox, unread state, account_deleted handler
│   ├── useOnlineStatus.ts          # navigator.onLine + health check verifier
│   ├── useSignOut.ts               # Shared reactive sign-out progress & stage state
│   └── useCamera.ts / useVisionLoop.ts / useVisionWorker.ts
├── pages/
│   ├── index.vue                   # Guided Drop Hub (3-step overview, Mode Picker & Scan CTA)
│   ├── drop/
│   │   ├── dropcode.vue            # Standalone DropCode Studio (auto-camera, consensus & GPS/OSM lock)
│   │   └── qr.vue                  # Standalone Quick QR / Link Note creator (with GPS/OSM lock)
│   ├── scan.vue                    # Universal QR + DropCode scanner + 6-digit fallback
│   ├── chats.vue                   # Active & pending chats list + pending contact requests
│   ├── chat/[chatId].vue           # Real-time mobile-keyboard-optimized chat thread
│   ├── n/[shortId].vue             # Public Note / Personal Contact QR landing view
│   ├── offline.vue                 # Cached PWA offline fallback page
│   ├── auth.vue                    # 6-digit email OTP & password sign-in
│   └── profile/account.vue         # Email/password management, sign-out & anonymous/email deletion
├── plugins/
│   └── bootstrap.client.ts         # SW registration, crypto boot, cross-account switch isolation
└── utils/
    ├── api.ts                      # Auth-aware $fetch wrapper emitting ApiClientError
    ├── chat-cache.ts               # Offline localStorage message & chat summary cache
    ├── device-identity.ts          # WebCrypto ECDSA P-256 IndexedDB session & rotation
    ├── sanitize-error.ts           # Network/API error sanitizer (hides URLs & internals)
    ├── sign-out.ts                 # Shared signOutAndRotateDevice() flow
    └── wipe-device.ts              # clearUserBrowserCaches() & wipeAllDeviceData()

server/
├── api/
│   ├── account/delete.post.ts      # Permanent email account erase + multi-device broadcast
│   ├── chats/{bind,get,list,send}.post.ts
│   ├── contacts/{my-code,resolve,request,respond,keep,list-requests,remove}.post.ts
│   ├── device/{register,challenge,verify,identity,logout-session,delete}.post.ts
│   └── sparks/{create,match,claim,update}.post.ts
└── utils/
    ├── identity.ts                 # resolveIdentity() & requireIdentity() strict boundaries
    ├── device-consolidation.ts     # migrateDevicesIntoTarget() & reconcileContactQrsForUser()
    ├── contacts.ts                 # findContactChat(), acceptRequest(), popDmOpeningNote()
    ├── server-utils.ts             # slotFor(), make6DigitCode(), makeShortId(), haversineMeters()
    └── supabase.ts                 # supabaseAdmin client + mock-db fallback

shared/
├── drawcode/*                      # Bitmap packing, config, detectMarkers, geo, normalize, similarity, thinning
├── matchbox/*                      # Types, pool helpers, notification events
├── qr/decodeQr.ts                  # jsqr decoder + target parser
└── supabase/mock-db.ts             # In-memory query builder mimicking PostgREST
```

---

## 4. Key Developer Runbooks

### Runbook 1: Modifying Identity, Auth, or Multi-Device Endpoints
- Always pass mutations through `resolveIdentity()` or `requireIdentity()` and check `identity.requiresRotation` / `409`.
- Never trust client-supplied `anonToken` alone if the target `chat`, `qr_code`, or `device` already has a non-null `participant_*_id` / `owner_id` / `user_id`.
- Before deleting any `devices` row belonging to an email account (unless deleting the entire email account), migrate its rows via `migrateDevicesIntoTarget()`.
- Verify every query operator added against `shared/supabase/mock-db.ts` (`.eq`, `.neq`, `.is`, `.in`, `.or`, `.order`, `.limit`, `.single`, `.maybeSingle`, `.delete`, `.update`).

### Runbook 2: Adjusting Marker Detection & Scan Fallbacks
- Marker constraints live in `shared/drawcode/detectMarkers.ts` (`filterAndOrderMarkers()`). Preserve relaxed hand-drawn angle/parallelism tolerances and corner proximity sorting (`cornerProxBonus`).
- Backup 6-digit claims route through `POST /api/sparks/claim` with `{ shortId, anonToken }` and navigate directly to `/chat/:chatId`.

### Runbook 3: Testing & Verification
- **Dev Server**: `npm run dev` (runs on port `3000`).
- **Type Check**: `npm run typecheck` (`vue-tsc --noEmit`).
- **Lint**: `npm run lint` (`eslint app server shared`).
- **Build**: `npm run build` (must succeed cleanly before shipping).
