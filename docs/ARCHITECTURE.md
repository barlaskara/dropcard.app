# DropNote Architecture, Strategy & Roadmap Guide

**Domain:** `dropnote.ch` · **Stack:** Nuxt 4 + Vue 3 + Nitro + Tailwind CSS v4 + PostgreSQL (`pg` + Supabase adapters) + OpenCV.js  
**Last Updated:** 2026-12-04 *(Post Spaces 2.0, AirNotes, 3-Plane Subdomain Split, Unified Location Service, Open Space Geo-Scoping & Content Editing)*

This document captures:
1. **Current Architecture** — the Layered Vertical Split workspace layout, structural boundaries, Portable Auth/Passkeys/Email ([docs/PORTABLE_AUTH_AND_EMAIL.md](./PORTABLE_AUTH_AND_EMAIL.md)), Server-Backed Safety/Blocking/Reporting, Dropper Auth & 4-Reply Receiver Quota, Per-Side Chat Deletion & Private Custom Titles, Spaces 2.0, AirNotes, 3-Plane Subdomain Split (`dropnote.ch` / `host.dropnote.ch` / `console.dropnote.ch`), Light-Mode Leaflet Map Configuration, Print Kit, and `/about` & on-screen QR safety rules.
2. **Current State & Remaining Tasks** — completed phases and prioritized remaining governance, Space mini-games, commercial Host Portal (subscriptions, POS/ERP integrations, Print Kit role gating), compliance vault, notification modularization, and Rich Avatar Studio tasks.

---

## PART I · Current Architecture (Layered Vertical Split)

DropNote is organized as an npm workspaces monorepo with strict compile-time and ESLint import boundaries between pure domain packages, platform-agnostic client SDKs, backend vertical slices, reusable UI primitives/widgets, and thin Nuxt/Nitro shells.

### 1. Workspace Dependency Graph

```text
                        ┌────────────────────────────────────┐
                        │     Host App Shells (Thin UI/HTTP) │
                        │  app/ (Nuxt 4) · server/ (Nitro)   │
                        └──────┬───────────────┬─────────┬───┘
                               │               │         │
           ┌───────────────────▼─┐   ┌─────────▼───┐   ┌─▼─────────────────┐
           │   @dropnote/ui      │   │ @dropnote/  │   │ @dropnote/backend │
           │  Pure Vue 3 widgets │   │  app-core   │   │ 13 Vertical Slices│
           │  & theme tokens     │   │  API client │   │  + Kernel Ports   │
           └──────────┬──────────┘   │  & storage  │   └─────────┬─────────┘
                      │              └──────┬──────┘             │
                      │                     │                    │
                      └──────────┬──────────┴──────────┬─────────┘
                                 ▼                     ▼
                     ┌───────────────────────┐  ┌──────────────────────────┐
                     │  @dropnote/contracts  │  │  @dropnote/vision-core   │
                     │  Zod schemas, DTOs &  │  │  Pure CV marker & bitmap │
                     │  OpenAPI 3.1 (102 API)│  │  matching (no DOM)       │
                     └───────────────────────┘  └────────────┬─────────────┘
                                                             │
                                                ┌────────────▼─────────────┐
                                                │  @dropnote/vision-web    │
                                                │  Browser QR/image/audio  │
                                                └──────────────────────────┘
```

### 2. Workspace Packages (`packages/*`)

| Package | Path | Responsibility & Key Exports | Allowed Dependencies |
| :--- | :--- | :--- | :--- |
| **`@dropnote/contracts`** | `packages/contracts/src/` | Zod request/response schemas & TypeScript DTOs across `auth` (`emailPolicy` 41-domain personal allowlist + `normalizeAndValidateBusinessEmail` + `isDisposableEmailDomain`, session/passkey/config), `airnotes` (`accuracyM`, `discoveryRadiusKm` up to `50`, edit schemas), `host-portal`, `admin-console`, `chats` (`poll`, `leave`, `rename`, `peer_left`, `custom_title`, `frozen`), `common`, `contacts`, `identity`, `location` (`geoSourceSchema`: `gps \| search \| map_pin`), `notes`, `notifications`, `profile`, `radar`, `space-feed` (coarse geo list/create + edit schemas), `safety` (`textPolicy` zero-link filter, report/block/unblock schemas), plus OpenAPI 3.1.0 generator (`buildOpenApiDocument()` → `docs/openapi.json` covering **102 documented endpoints**). | Pure TypeScript + `zod` only. |
| **`@dropnote/app-core`** | `packages/app-core/src/` | Platform-agnostic typed `createApiClient` (100% endpoint coverage across `auth`, `notes`, `airnotes` + `edit`/`editComment`, `hostPortal`, `console`, `chats` + `poll`/`leave`/`rename`, `contacts`, `radar`, `spaceFeed` + `editPost`/`editComment`, `safety`, `identity`, `profile`, `location`, `push`, `health`), storage ports (`StoragePort`), and offline chat snapshot/message cache helpers. | `@dropnote/contracts` only (no Vue, Nuxt, or backend). |
| **`@dropnote/backend`** | `packages/backend/src/` | Composition root (`composition/`), shared kernel/ports (`kernel/`, including `PresenceRepository` isolating `devices.label` and portable `kernel/email/` `EmailSenderPort` + `NodemailerEmailAdapter` + `ConsoleEmailAdapter` + 5 HTML templates), and **13 backend vertical slices** (`modules/admin-console`, `airnotes`, `chats`, `contacts`, `host-portal`, `identity` w/ Better Auth across Consumer/Host/Console + Passkeys + `EmailHmac` + `AuthAbusePolicy`, `location`, `notes`, `notifications`, `profile`, `radar`, `safety` w/ `PostgresSafetyRepository` over `pg.Pool`, `space-feed`). **Note:** `shared/supabase/mock-db.ts` is permanently retired. | `@dropnote/contracts`, `@dropnote/vision-core`, `@supabase/*`, `better-auth`, `@better-auth/passkey`, `pg`, `nodemailer`, Node primitives (no `h3`, `nitropack`, `nuxt`, `vue`, `@dropnote/ui`). |
| **`@dropnote/ui`** | `packages/ui/src/` | Pure Vue 3 + Tailwind v4 components: primitives (`UiAlert`, `UiBadge`, `UiButton`, `UiCard`, `UiInput`, `UiModal`), widgets (`CartoonAvatar`, `CountdownBadge`, `LocationPickerCard`, `OfflineFallbackCard`, `QrCodeView`, `UiAppShell`, `UiBottomNav`), subpath `@dropnote/ui/tokens` (`THEMES`, `buildThemeInitScript`), and subpath `@dropnote/ui/avatar` (`avatarArt`, `hashSeed`). | `vue`, `reka-ui`, `lucide-vue-next`, `qrcode`, `@dropnote/contracts`. |
| **`@dropnote/vision-core`** | `packages/vision-core/src/` | Pure DrawCode geometry & CV matching (`config`, `detectMarkers`, `normalize`, `findBestMatch`, `similarity`, `thinning`, `bitmap`, `geo`, `sharpness`, `validation`, `qrPayload`). | Pure TypeScript + OpenCV instance interface (no DOM, Vue, Nuxt, or backend). |
| **`@dropnote/vision-web`** | `packages/vision-web/src/` | Browser image decoding, `jsqr` QR decoding (`decodeQr`), file normalization (`imageFile`), and scan chime audio (`sound`). | `@dropnote/vision-core`, `jsqr`, browser APIs (no Nuxt, H3, or backend). |

### 3. Host Application Structure (`app/` & `server/`)

- **Nuxt 4 Client (`app/`):**
  - **Adapters (`app/adapters/web/`):** `apiClient.ts` (wires `createApiClient` to `apiGet`/`apiPost`), `authClient.ts` (Consumer Better Auth Email OTP + WebAuthn Passkey client), `hostAuthClient.ts` (Host Portal email/password + OTP + Passkey + `x-captcha-response`), `consoleAuthClient.ts` (Admin Console OTP + Passkey), `realtimeClient.ts` (`RealtimeClientPort` visibility-aware adaptive polling via `POST /api/chats/poll`), and `avatarStorage.ts` (uploads `FormData` to `POST /api/profile/avatar`).
  - **Middleware (`app/middleware/`):** `plane-routing.global.ts` enforces subdomain routing across `dropnote.ch`, `host.dropnote.ch` (`/portal*`, `/print`), and `console.dropnote.ch` (`/console*`).
  - **Feature Composables (`app/features/`):**
    - `airnotes/` (`useAirNotes.ts` — nearby unlock, Walk Watch GPS watch, voting, comments, renewal/deletion)
    - `chats/` (`useChatRealtime.ts`, `useChatScroll.ts`)
    - `contacts/` (`useContactRequests.ts`, `useMyContactCode.ts`)
    - `location/` (`geo.ts` w/ `LOW_ACCURACY_GPS_THRESHOLD_M = 250`, `useUserLocation.ts` single `useState` + `dropnote.user_location.v1` store w/ 30m GPS TTL, sticky `search`/`map_pin`, `reverseGeocodeLabel`, `searchPlaces`, shared `watchPosition`, & Radar coarse sync; `useLocationLock.ts`)
    - `map/` (`LeafletMapCanvas.vue` w/ `isolate z-0` stacking context + `interactivePin`/`pickLocation` click-to-pin, `tileConfig.ts` resolving default light tiles across `osm` / `carto` / `maptiler` / `stadia` / `mapbox` / `geoapify` / `custom`)
    - `print-kit/` (`types.ts`, `printPdf.ts`, `MiniTarotCardFront.vue`, `MiniTarotCardBack.vue`, `PrintableDropCodeSheet.vue`, `PrintableFlyerSheet.vue`)
    - `profile/` (`useAvatarUpload.ts`)
    - `radar/` (`storage.ts`, `useMatchSafety.ts`, `useRadarFeed.ts`, `useSpaceActions.ts`, `useSpaceFeed.ts`)
    - `scanner/` (`useCameraVisionSession.ts`)
  - **Composables (`app/composables/`):** `useAnonToken`, `useAuthed`, `useCamera`, `useCopyFeedback`, `useDeviceIdentity`, `useGeolocation`, `useMatchbox`, `useMobileKeyboard`, `useNotifications`, `useOnlineStatus`, `usePWAInstall`, `usePendingRequestCount`, `usePushNotifications`, `useSignOut`, `useTheme`, `useVisionLoop`, `useVisionWorker`, `useWakeLock`.
  - **Thin Nuxt Wrappers (`app/components/`):** Wrap `@dropnote/ui` widgets (e.g., `BottomNav.vue`, `BackButton.vue`, `CountdownBadge.vue`, `airnotes/AirNoteCard.vue`, `auth/CaptchaWidget.vue`, `drawcode/DropAuthGate.vue`, `location/LocationContextBar.vue`, `matchbox/AppShell.vue`, `matchbox/FeedPostCard.vue`, `matchbox/NearbySpacesMap.vue`, `matchbox/OfflineFallbackCard.vue`, `matchbox/RadarFilterSheet.vue`, `matchbox/SafetySheet.vue`, `matchbox/SpaceFeedPanel.vue`) with zero direct Supabase imports (`AirNoteComposerModal.vue`, `app/utils/supabase.ts`, and `app/utils/previewAuthStorage.ts` are deleted).
  - **Routes (`27` pages in `app/pages/`):** `/`, `/about`, `/airnotes` (Nearby Map + Walk Watch + `Pin spot` + My AirNotes), `/auth`, `/chats`, `/chat/[chatId]`, `/console` & `/console/auth` (`console.dropnote.ch`), `/debug` (`noindex, nofollow`), `/drop/airnote` (`DropAuthGate` + interactive `map_pin` drop-zone preview), `/drop/dropcode` (`DropAuthGate`), `/drop/qr` (`DropAuthGate`), `/host` (casual free Host Mode + Business Portal banner), `/join/[poolId]`, `/n/[shortId]`, `/offline`, `/portal` & `/portal/auth` (`host.dropnote.ch` + CAPTCHA), `/print`, `/profile/{index,account,radar}`, `/radar`, `/scan`, `/settings`, `/spaces/{index,create}`.
- **Nitro Server (`server/`):**
  - Thin H3 endpoints across **105 route files** in `server/api/*` (**102** OpenAPI-documented REST/RPC endpoints across `/api/airnotes/*` incl. `edit`/`comment-edit`, `/api/host-portal/*`, `/api/console/*`, `/api/spaces/feed/*` incl. `post-edit`/`comment-edit`, `/api/chats/{poll,leave,rename}`, `/api/safety/*`, `/api/profile/avatar`, etc. + 3 Better Auth catch-all routes `/api/auth/[...all]`, `/api/host-auth/[...all]`, `/api/console-auth/[...all]`) delegating to `server/utils/container.ts`.
  - `server/middleware/csrf.ts` + `server/utils/csrf.ts` enforce same-origin checks across consumer, `dn-host`, `dn-console`, and `mb_device` cookie mutations.
  - Core server utilities: `auth.ts`, `plane-auth.ts`, `better-auth.ts`, `db.ts` (`pg.Pool` `max: 10`, `keepAlive: true`), `email.ts`, `runtime-env.ts` (single-`.env` localhost/production mode + per-plane Turnstile hostnames), `realtime.ts`, `push.ts`, `device-session.ts`, `device-consolidation.ts`, `identity.ts`, `contacts.ts`, `spaces.ts`, `cleanup.ts`, `validate.ts`, and `server-utils.ts` (`isSafePostgrestValue` only).
- **Shared Cross-Boundary Helpers (`shared/`):**
  - `shared/plane.ts` (pure subdomain plane resolution & URL builder, covered by `shared/__tests__/plane.test.ts`), `shared/identity/avatar.ts` (re-exporting `@dropnote/ui/avatar`), `shared/matchbox/types.ts` (re-exporting `@dropnote/ui/tokens`), `shared/browser-guard.ts`, and `shared/supabase/types.ts` (synced through Migration `15`).

### 4. Key Enforced Structural Rules

1. **ESLint Package Boundaries (`eslint.config.js`):** Strict `no-restricted-imports` rules enforce acyclic dependencies across all 6 workspaces plus `@typescript-eslint/no-unused-vars` errors inside `packages/**`.
2. **Subpath Isolation for `@dropnote/ui`:** Any code reachable by Nitro (`shared/`, `server/`, `nuxt.config.ts`) must import non-SFC utilities from `@dropnote/ui/tokens` or `@dropnote/ui/avatar`, never the main `@dropnote/ui` barrel, so Rollup/Nitro does not traverse `.vue` files.
3. **Zero Direct Supabase in Client App (`eslint.config.js`):** Feature callers in `app/` invoke `apiClient.*`, `authClient`, `hostAuthClient`, or `consoleAuthClient` exclusively; `@supabase/*` and `~/utils/supabase` are forbidden anywhere in `app/**/*.{ts,vue}`.
4. **Standalone Package Typechecking:** Every workspace has its own `tsconfig.json` (`noEmit`, `allowImportingTsExtensions`) verified via `npm run verify:packages`.
5. **Contract-First OpenAPI 3.1:** `npm run openapi:generate` (`scripts/generate-openapi.mjs`) emits `docs/openapi.json` (**102 paths**) directly from `@dropnote/contracts` Zod schemas.
6. **Single Client Location Source of Truth (`useUserLocation`):** All location-dependent features (DropCode/QR Location Lock, Radar, Open Space Feed, AirNotes) share `useUserLocation` (`dropnote.user_location.v1`), `geo.ts`, and `LocationContextBar.vue` (cleared on wipe via `app/utils/wipe-device.ts`).

### 5. Implemented Core Systems & Security Choices

- **Portable Auth, Anti-Abuse Email OTP, Passkeys & Wi-Fi-Safe Blocking (Migrations `08, 12`):** Passwordless Better Auth (`emailOTP` + `@better-auth/passkey` + `pg.Pool`) enforces the **41-domain** consumer allowlist (`normalizeAndValidateTrustedEmail`), exact/label disposable-domain blocking (`isDisposableEmailDomain`), dot-after-`+tag` re-validation, `DROPNOTE_ADMIN_EMAILS` bypass, `HMAC-SHA256` permanent bans, device-scoped 24h disposable abuse blocks paired with trusted-proxy 15m IP cooldowns (preventing café Wi-Fi NAT collateral damage), and Migration `12` `auth_verifications` / session / ban cleanup via `purge_expired_data()`. See [docs/PORTABLE_AUTH_AND_EMAIL.md](./PORTABLE_AUTH_AND_EMAIL.md).
- **3-Plane Subdomain Split, Business Host Portal & Admin Console (`Migration 14`):** `dropnote.ch` (consumer + free casual `/host`), `host.dropnote.ch` (`/portal`, `host_users`, email+password/OTP/Passkey with `<CaptchaWidget />` + `hostTurnstileAllowedHostnames` + `normalizeAndValidateBusinessEmail()`, immediate active hosting with optional Console-reviewed `Verified Venue` badge), and `console.dropnote.ch` (`/console`, `console_users`, strict `DROPNOTE_ADMIN_EMAILS`, immutable `admin_audit_logs`).
- **Server-Backed Safety, Zero-Link Enforcement & Auto-Suspension (`Migration 09`, `modules/safety`):** Peer-blind blocking (`user_blocks`), 10-message snapshot reports (`abuse_reports`), silent chat freeze (`chats.frozen_at`), 3-reporter auto-suspension (`banned_email_hashes`), and `validateTextNoLinks()` (`LINK_NOT_ALLOWED`).
- **Dropper Registration, No 48h Timer, 7d Archive / 30d Inactive Lifecycle, Immediate DropCode Cleanup & 4-Reply Receiver Quota (`NoteService`, `ChatService`, `ContactService`, `SafetyService`, `Migrations 16`–`19`):** Verified account required to drop (`DropAuthGate.vue` on `/drop/dropcode`, `/drop/qr`, `/drop/airnote`); unclaimed notes stay scannable for `30` days and joined Note/Wave chats have no 48h timer (`chats.expires_at = null`). Per-side effective activity drives `7d` auto-archive (`CHAT_ARCHIVE_INACTIVITY_MS`) and `30d` inactivity cleanup (`CHAT_DELETE_INACTIVITY_MS`). Mutually kept **Contacts** (`kind = 'contact'`) are exempt from both 7d archive and 30d delete; on one-sided Keep, the unkept slot auto-leaves at 30d leaving read-only history (`peer_left = true`) for the kept side. Anonymous receivers can tap **Keep** while staying capped at `4` replies (`STEP_UP_VERIFICATION_REQUIRED` + draft preservation). New messages/joins auto-unarchive; manual Restore resets both 7d and 30d clocks and extends pending note QR expiry to 30d. `/chats` features a two-tab **Chats | Contacts** layout with an in-place **Archived** view and batch restore/delete (`/api/chats/archive`, `/api/chats/batch-leave`); `/chat/[chatId]` uses a decluttered header `⋯` menu and subtle hover/tap message actions. `qr_codes` (`kind = 'note'`) are hard-deleted immediately when `claims_used >= claim_limit`, on creator / 1-to-1 leave, or on safety block/freeze.
- **Per-Side Soft Chat Deletion & Private Custom Titles (`Migration 10`):** Independent `left_a_at` / `left_b_at`, in-app `chat_left` notice (zero push), read-only peer retention until delete/expiry, and private `POST /api/chats/rename`.
- **Spaces 2.0, Release Gate & AirNotes (`Migrations 11, 13, 15`, `/airnotes`, `/drop/airnote`):** Consumer Radar & Spaces can be gated via `RADAR_SPACES_ENABLED` (default `false`) and `RADAR_SPACES_ALLOWLIST_EMAILS` (`server/middleware/feature-gates.ts` + `GET /api/auth/session` `features.radarSpaces`), serving AirNotes directly on `/radar` for general users while preserving full access for allowlisted dev emails and keeping Host Portal / Admin Console untouched. Geofenced QR+GPS Space check-in, `Wave` matching, moderated Space Feed (`modules/space-feed`), Open Space coarse geo-scoping (`roundCoarseCoord`, `15 km` default / `1–50 km` range, `space_posts_open_geo_idx`), multi-promo offers, `NearbySpacesMap` (`verifiedVenue` badges), OSM address search in `RadarFilterSheet`, GPS proximity-locked AirNotes (`25 m–1000 m` drop radius, `5 km` default / `1–50 km` discovery radius, `75 m` bounded GPS accuracy grace, server-side content stripping outside radius, `PROXIMITY_REQUIRED` votes/comments, Walk Watch, dedicated `/drop/airnote` form w/ interactive `map_pin` drop-zone preview), and author-only inline editing (`edited_at`, `validateTextNoLinks`) for Space Feed posts/comments and AirNotes/comments.
- **Unified Client Location & Light-Mode Leaflet Maps (`app/features/location/`, `app/features/map/`):** `useUserLocation` unifies GPS (`30 min` TTL, single-flight detection), OSM address search, and interactive `map_pin` coordinates (`LocationContextBar.vue`, `> 250 m` low-accuracy desktop warning, Radar coarse sync, wiped by `wipe-device.ts`). `LeafletMapCanvas.vue` wraps Leaflet in `isolate z-0` (fixing modal/nav overlap), supports click-to-pin (`interactivePin`), and renders light street-map tiles decoupled from app dark themes. `tileConfig.ts` + `nuxt.config.ts` support keyless OpenStreetMap (`osm`, default/fallback) alongside keyed `carto` (`?key=`), `maptiler`, `stadia`, `mapbox`, `geoapify`, and `custom` URLs via `NUXT_PUBLIC_MAP_PROVIDER` / `NUXT_PUBLIC_MAP_API_KEY`.
- **PostgreSQL Schema Lockdown & Atomic RPCs (`Migrations 05–15`):** PostgREST table grants revoked across consumer, `host_*`, `console_*`, `space_*`, and `air_notes*` tables; `/api/profile/avatar` upload proxy; atomic RPCs for QR claims, keeps, offer redemptions, chat summaries, device consolidation, and `purge_expired_data()`; explicit `edited_at` columns added on editable feed/AirNote tables (`Migration 15`).
- **Portable Client Realtime, VAPID Web Push, PWA Cache (`sw-push.js` `v5`) & Mobile Chat:** `RealtimeClientPort` (`POST /api/chats/poll`), `PUSH_HTTPS_AGENT` + 300ms APNs/FCM retry, `OPENCV_CACHE`, standalone idle warming, optimistic chat outbox, and `useMobileKeyboard()`. *(See [docs/PWA_AND_NOTIFICATIONS_SKILL.md](./PWA_AND_NOTIFICATIONS_SKILL.md).)*
- **DropCode Vision Engine, Mini Tarot Print Kit (`/print`) & `/about` On-Screen QR Policy:** `64×64` marker geometry, `45 × 75 mm` (`12/page`) & `90 × 75 mm` (`6/page`) duplex hand-drawn DropCode sheets with `5.5 mm` untouched white quiet buffer, zero pre-printed Note QRs, explicit *"18 years old or above"* wording (never `18+`/`+18`), and strict on-screen QR guidance.

---

## PART II · Current State & Remaining Tasks (Next Sessions)

### 0. Current Baseline Status
- **Completed:**
  - **Milestone 1:** Portable Better Auth (`public.users`), WebAuthn Passkeys, `EmailSenderPort`, Turnstile/hCaptcha, `/api/profile/avatar` proxy, `RealtimeClientPort` polling, zero `@supabase/*` in `app/`.
  - **Milestone 2A:** Zero-link enforcement, `modules/safety`, `DropAuthGate`, 4-reply Receiver quota, per-side soft chat deletion, private custom titles, Passkey speed/progress UI.
  - **Spaces 2.0 (Phase 1) & Auth/Email Hardening:** QR+GPS geofenced check-in, `Wave`, `space-feed`, `NearbySpacesMap`, multi-promo offers, Wi-Fi-safe disposable blocking (`TRUST_PROXY`), business email normalization, `DROPNOTE_ADMIN_EMAILS`, Migration `12` purge.
  - **AirNotes (Phase 2) & Map / UX Polish:** `modules/airnotes` (Migration `13`), `/airnotes` w/ Walk Watch, dedicated `/drop/airnote` page w/ drop-zone preview, Leaflet `isolate z-0` stacking fix, light-only map tiles, and configurable tile provider API key (`tileConfig.ts`).
  - **3-Plane Subdomain Split (Phase 3):** Isolated `dropnote.ch` / `host.dropnote.ch` (`/portal`, immediate active Business Hosts, CAPTCHA on `/portal/auth`, admin-reviewed `Verified Venue`) / `console.dropnote.ch` (`/console`, strict `DROPNOTE_ADMIN_EMAILS`, `admin_audit_logs`), preserving casual free `/host` (`Migration 14`).
  - **Unified Location Service, Open Space Geo-Scoping & Content Editing (`Migration 15`):** Centralized `useUserLocation` + `geo.ts` + `LocationContextBar.vue`, `interactivePin` (`map_pin`) on `LeafletMapCanvas.vue` & `LocationPickerCard.vue`, OSM search in `RadarFilterSheet.vue`, `75 m` AirNotes GPS accuracy grace + `5 km` default (`1–50 km`) discovery + auth/location reactive refetch, `15 km` coarse geo-scoped Open Space feed, and author-only inline edit endpoints + UI (`edited_at`) for Space Feed posts/comments and AirNotes/comments (**105** Nitro route files, **102** OpenAPI paths, **37** Vitest files / **153** tests).

Detailed strategic, legal, business, and compliance drafts live in `demo-ideas/`. Below are the remaining workstreams aligned to our workspace packages.

### 1. Remaining Tasks (Prioritized)

1. **Milestone 2B · Legal Pages, Versioned 18+ Consent Gate & Helplines Drawer (`Next`):**
   - Add `/privacy` and `/terms` grounded in **EU (GDPR, DSA, ePrivacy)**, **Germany (DDG, BDSG, JMStV)**, and **Switzerland (revDSG/FADP)** + global high-water mark commitments (no data sale/ad profiling; privacy/safety intake routes).
   - Add `consent_acceptances` (`{ id, subject_or_anon_token, terms_version, privacy_version, confirmed_18_plus: true, accepted_at, context: "drop" | "scan" | "space_join" | "host_create", space_id?, region_code? }`), enforced server-side (`403 CONSENT_REQUIRED`) before first Drop, Scan/Reply, Space Check-In, or Host Space Creation.
   - Add **Immediate Under-18 Exit Guard** (*"I am under 18 — Leave Now"*) wiping local tokens/sessions and locking into a static exit screen, plus a persistent locale `"Do you need help?"` `tel:` helpline drawer (`@dropnote/ui`).
2. **Phase 4 · Ephemeral Space Mini-Games:**
   - Add lightweight IRL icebreaker mini-games inside actively checked-in Spaces.
3. **Host Portal Monetization, Print Kit Role-Gating & External POS/ERP Integrations:**
   - Keep casual `/host` basic & free while adding subscription plans/entitlements on `host.dropnote.ch`.
   - Build external POS/ERP webhook & API integrations for paid venue perks/check-in workflows, paired-perk decks, and role-gate `/print` to Admins, Marketing, and Verified Hosts.
4. **Compliance Vault & AI Moderation Scale:**
   - Pre-delivery multilingual toxicity / CSAM / under-18 disclosure screening and daily Dropper/Chat rate limits.
   - Dual retention: keep operational `48h` hard-delete (`chats`, `messages`, `qr_codes`) paired with an append-only 180-day AES-256-GCM KMS `compliance_vault_events` schema (zero `SELECT` privilege from operational roles; excludes pinpoint GPS; `(report_id | warrant_ref)` + dual-approver break-glass audit; nightly Day-180 auto-shred cron) and full appeals workflow in `/console`.
5. **Notification & PWA State Modularization (`docs/PWA_AND_NOTIFICATIONS_SKILL.md`):**
   - Split `useNotifications.ts` / `usePushNotifications.ts` into `@dropnote/app-core` reducer + `app/features/notifications/`, add cross-device `chat_read` sync, foreground active-chat push suppression, 90-day stale `push_subscriptions` pruning, PWA update toast, and Nitro SSE/WebSocket evaluation.
6. **True Multi-Participant Group Chats (`claim_limit > 1`):**
   - Replace separate 1-to-1 threads for multi-claim notes with a `chat_participants` table, shared group message feed, inline WhatsApp-style member-left log entries without blocking remaining writers, and keeping the DropCode alive until the group chat itself is deleted.
7. **Future Exploration · Rich Avatar Studio (Transient Photo-to-Primitives):**
   - Expand `AvatarCustomConfig` vector primitives in `packages/ui` (`AvatarEditorSheet.vue` and `POST /api/profile/avatar` remain untouched for now) and explore transient AI selfie-to-primitive cartoonization to eventually retire `profile-photos` storage.

### 2. Recommended Staged Rollout

| Phase | Scope | Primary Package Targets | External Dependencies |
| :--- | :--- | :--- | :--- |
| **Milestone 1 (Done) · Portable Auth, Passkeys, Email & Client Decoupling** | Standard Postgres `public.users` + Better Auth (`emailOTP` + `@better-auth/passkey`), Passkey UX, `EmailSenderPort`, Turnstile/hCaptcha, `RealtimeClientPort` polling (`/api/chats/poll`), `/api/profile/avatar` proxy, single-`.env` runtime resolver, zero `@supabase/*` in `app/`. | `@dropnote/contracts`, `@dropnote/backend` (`kernel/email`, `identity`), `@dropnote/app-core`, `server/`, `app/`. | `better-auth`, `@better-auth/passkey`, `pg`, `nodemailer`, Turnstile/hCaptcha. |
| **Milestone 2A (Done) · Safety Backend, Quotas, Per-Side Leave & Rename** | `validateTextNoLinks`, `modules/safety` (Report/Block/Unblock, 3-reporter auto-suspend), `DropAuthGate`, 4-reply quota (`STEP_UP_VERIFICATION_REQUIRED`), per-side soft chat deletion, private titles (`/api/chats/rename`). | `@dropnote/contracts`, `@dropnote/backend`, `server/`, `app/`. | PostgreSQL only. |
| **Spaces 2.0 + Hardening + AirNotes + 3-Plane Split + Unified Location & Edits (Done)** | Geofenced QR+GPS Spaces, `Wave`, `space-feed` (w/ coarse geo-scoped Open Space & inline edit), AirNotes (`/airnotes`, `/drop/airnote`, `75 m` GPS grace, `5 km` default / `1–50 km`, inline edit), `useUserLocation` + `LocationContextBar` + `map_pin`, light-mode Leaflet `tileConfig.ts`, Wi-Fi-safe abuse blocking, `host.dropnote.ch` (`/portal` + CAPTCHA + `Verified Venue`), `console.dropnote.ch` (`/console` + `admin_audit_logs`), casual free `/host`. | `@dropnote/contracts`, `@dropnote/backend` (`airnotes`, `space-feed`, `host-portal`, `admin-console`, `identity`, `radar`), `shared/plane.ts`, `server/`, `app/` (`features/location/`). | Optional Map Tile API key (defaults keyless OSM), Cloudflare Turnstile (`host.*`). |
| **Milestone 2B (Next) · Legal Pages, Consent UX & Helplines Drawer** | `/privacy` & `/terms`, versioned `consent_acceptances` + `403 CONSENT_REQUIRED` gate, Under-18 exit guard, `"Do you need help?"` locale helpline drawer. | `@dropnote/contracts`, `@dropnote/backend`, `@dropnote/ui` (`ConsentGateModal`, `SafetyHelpDrawer`), `app/`. | Legal entity / Art. 27 copy review. |
| **Phase 4 · Ephemeral Space Mini-Games** | Checked-in Space icebreaker mini-games layered on Spaces 2.0. | `@dropnote/contracts`, `@dropnote/backend` (`modules/radar`, `space-feed`), `app/`. | None. |
| **Commercialization & Compliance Vault** | Paid `host.dropnote.ch` subscriptions, POS/ERP integrations, role-gated `/print`, AI screening, 180-day AES-256-GCM KMS `compliance_vault_events` + appeals in `/console`. | `@dropnote/backend` (`host-portal`, `admin-console`, `safety`, `compliance`), `server/api/`, `app/pages/{portal,console,print}`. | Billing provider, POS/ERP webhooks, KMS + Text Moderation API. |
| **Notification Refactor & Rich Avatar Studio (Exploration)** | `useNotifications` modular split + Nitro SSE/WS eval; expanded `AvatarCustomConfig` primitives + transient AI photo-to-primitives mapper (retiring `profile-photos`). | `@dropnote/app-core`, `@dropnote/ui`, `app/features/notifications/`, `app/components/matchbox/AvatarEditorSheet.vue`. | Optional vision inference provider. |

### Open Decisions for Next Session (`Milestone 2B` & `Host Subscriptions`)
1. Finalize legal entity details, EU Art. 27 representative placeholders, and `/privacy` + `/terms` copy from `demo-ideas/`.
2. Decide policy version identifiers and consent prompt copy for first-time Drop, Scan, Space Join, and Host Creation.
