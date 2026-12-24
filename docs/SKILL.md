---
name: dropnote-agent
description: Operational runbook and AI Agent skill for DropNote (dropnote.ch). Covers the Layered Vertical Split monorepo architecture (13 vertical slices, 111+ Nitro routes / 109 OpenAPI 3.1 endpoints), strict ESLint/Nitro package boundaries, 3-plane subdomain auth & isolation (`dropnote.ch` / `host.dropnote.ch` / `console.dropnote.ch`), portable Better Auth + Passkeys + Nodemailer SMTP + Turnstile/hCaptcha (`docs/PORTABLE_AUTH_AND_EMAIL.md`), Wi-Fi-safe disposable email policy (41 personal domains + business validation), 7 categorized provider-independent PostgreSQL migrations (`db/migrations/` `01`–`07`, 40 active tables, 7 final RPCs, squashed from historical `01`–`21`), two-role least-privilege DB security (`dropnote_app` + timeouts vs `MIGRATION_DATABASE_URL`), S3 object storage (`ENDPOINT_URL_S3` / `AWS_*`), Dropper auth & 4-reply Receiver quota, no 48h timer (30d unclaimed DropCode/QR window, 7d auto-archive, 30d inactivity delete, mutual Contacts exempt, message edit/delete, immediate DropCode/QR cleanup on claim/leave/block), unified client location service (`useUserLocation`, `LocationContextBar`, `geo.ts`, `map_pin`), Spaces 2.0 (geofenced QR+GPS check-in, Wave matching, Verified Venue map, area-scoped Open Space Feed + inline editing), AirNotes (`/airnotes`, `/drop/airnote`, `75 m` GPS grace, `5 km` default / `1–50 km` radius, inline editing), light-mode Leaflet tile config (`tileConfig.ts`, `isolate z-0`, `interactivePin`), adaptive Nitro polling (`RealtimeClientPort`, conditional `list` fingerprint, provider-independent no-op `server/utils/realtime.ts`), IndexedDB chat cache (`dropnote-chat-cache` v1), VAPID Web Push + `notificationclick` SPA ACK + OS tray auto-clear & installed-PWA caching (`sw-push.js` v7), Print Kit Mini Tarot specs, current baseline, and prioritized remaining roadmap.
---

# DropNote Agent Skill & Runbook

This skill defines the architectural boundaries, domain/security invariants, Print Kit & QR safety conventions, current baseline, open remaining tasks, and verification workflows for AI agents working in the **DropNote** (`dropnote.ch`) codebase.

---

## 1. Current Architecture (Layered Vertical Split)

DropNote is a Nuxt 4 + Vue 3 + Nitro + PostgreSQL (`pg.Pool` + S3-compatible object storage) PWA structured as an **npm workspaces monorepo** across `packages/*`, paired with thin Nuxt (`app/`) and Nitro (`server/`) adapters.

### Workspace Packages & Enforced Boundaries (`eslint.config.js`)

| Package | Role | Must NEVER Import (`no-restricted-imports`) |
| :--- | :--- | :--- |
| **`@dropnote/contracts`** | Pure Zod schemas, DTOs, `auth/emailPolicy` (41-domain personal allowlist + `normalizeAndValidateBusinessEmail`), `safety/textPolicy` (`validateTextNoLinks`), `location` (`geoSourceSchema`: `gps \| search \| map_pin`), `airnotes` (`accuracyM`, `discoveryRadiusKm` up to `50`, edit schemas), `host-portal`, `admin-console`, `space-feed` (coarse geo list/create + edit schemas), `radar`, `chats` (`poll`, `leave`, `batch-leave`, `archive`, `rename`, `edit-message`, `delete-message`, `get` pagination w/ `limit`/`before`/`hasMore`, `list` conditional `fingerprint`/`unchanged`), OpenAPI 3.1 generator (`buildOpenApiDocument()` → `docs/openapi.json`, **109 paths**). | `vue`, `nuxt`, `h3`, `@supabase/*`, `@dropnote/ui`, `@dropnote/backend`, `@dropnote/app-core`, `~/`, `~~/` |
| **`@dropnote/app-core`** | Platform-agnostic typed `createApiClient` (`notes`, `airnotes` + `edit`/`editComment`, `hostPortal`, `console`, `chats` + `poll`/`leave`/`batchLeave`/`archive`/`rename`/`editMessage`/`deleteMessage`, `contacts`, `radar`, `spaceFeed` + `editPost`/`editComment`, `safety`, `identity`, `profile`, `location`, `push`, `health`), `StoragePort`, `AsyncChatCachePort`, `createAsyncChatCacheStore()` (`dropnote-chat-cache` IDB store w/ atomic legacy `localStorage` migration, fallback & post-`init` write bypass). | `vue`, `nuxt`, `nuxt/*`, `#imports`, `#app`, `h3`, `@dropnote/ui`, `@dropnote/backend`, `~/`, `~~/` |
| **`@dropnote/backend`** | **13 vertical slices** (`admin-console`, `airnotes`, `chats`, `contacts`, `host-portal`, `identity` w/ Consumer + Host + Console Better Auth & `AuthAbusePolicy` + `EmailHmac`, `location`, `notes`, `notifications`, `profile`, `radar`, `safety` w/ `PostgresSafetyRepository`, `space-feed`), `composition/`, `kernel/` (inc. `PresenceRepository`, `kernel/email/` `EmailSenderPort` + Nodemailer + Console + templates). | `h3`, `nitropack`, `nitropack/*`, `nuxt`, `nuxt/*`, `#imports`, `vue`, `@dropnote/ui`, `~/` |
| **`@dropnote/ui`** | Pure Vue 3 primitives (`UiAlert`, `UiBadge`, `UiButton`, `UiCard`, `UiInput`, `UiModal`), widgets (`CartoonAvatar`, `CountdownBadge`, `LocationPickerCard`, `OfflineFallbackCard`, `QrCodeView`, `UiAppShell`, `UiBottomNav`), plus subpaths `@dropnote/ui/tokens` and `@dropnote/ui/avatar`. | `nuxt`, `nuxt/*`, `#imports`, `#app`, `h3`, `@supabase/*`, `vue-sonner`, `@dropnote/backend`, `@dropnote/app-core`, `~/`, `~~/` |
| **`@dropnote/vision-core`** | Pure OpenCV marker detection, quad validation, `64×64` normalization, similarity matching, geo checks. | `vue`, `nuxt`, `nuxt/*`, `#imports`, `h3`, `@supabase/*`, `@dropnote/vision-web`, `@dropnote/ui`, `@dropnote/backend`, `~/`, `~~/` |
| **`@dropnote/vision-web`** | Browser `jsqr` decoding, image file normalization, chime feedback. | `nuxt`, `nuxt/*`, `#imports`, `h3`, `@supabase/*`, `@dropnote/backend`, `~/`, `~~/` |

### Critical Architectural Rules (DO NOT VIOLATE)

1. **`@dropnote/ui` Nitro Separation:** Any file reachable by Nitro/SSR (`shared/`, `server/`, `nuxt.config.ts`) **must** import non-SFC UI utilities via subpaths (`@dropnote/ui/tokens`, `@dropnote/ui/avatar`), **never** the bare `@dropnote/ui` barrel, otherwise Rollup/Nitro attempts to parse `.vue` SFCs directly during server bundling. Also keep `@dropnote/ui` components free of `import.meta.client` (use `typeof window !== "undefined"` if needed).
2. **`apiClient` Only in `app/`:** Feature composables and pages must call `useApiClient()` (`app/adapters/web/apiClient.ts`) or the plane auth clients (`authClient.ts`, `hostAuthClient.ts`, `consoleAuthClient.ts`). Direct `apiGet` / `apiPost` calls are confined strictly to `app/utils/api.ts` and `app/adapters/web/apiClient.ts`.
3. **No Direct Supabase Anywhere in `app/`:** Browser code (`app/**/*.{ts,vue}`) must **never** import `@supabase/*` or `~/utils/supabase` (`eslint.config.js` rejects it). All DB, auth, storage (`/api/profile/avatar`), and realtime polling (`/api/chats/poll`) flow through Nitro `server/api/`.
4. **No In-Memory Mock DB Fallback:** `shared/supabase/mock-db.ts` is permanently retired. Repository interfaces in `packages/backend` are the testing seam (Vitest unit tests inject in-memory fakes per module).
5. **Retired Dead Helpers & Kept Intentional Files:** `app/utils/supabase.ts`, `app/utils/previewAuthStorage.ts`, `server/utils/bootstrap.ts`, `shared/matchbox/dropHelpers.ts`, `shared/matchbox/notifications.ts`, and `app/components/airnotes/AirNoteComposerModal.vue` are deleted; `server/utils/server-utils.ts` contains only `isSafeIdentifierValue`. `app/pages/debug.vue` carries `robots: "noindex, nofollow"`. `app/components/drawcode/DropGuideBanner.vue` is intentionally retained. `ThemeToggle` stays strictly on the 5 main navigation pages (`/`, `/radar`, `/scan`, `/chats`, `/profile`).
6. **Multi-Plane Routing & CSRF (`shared/plane.ts`, `server/utils/csrf.ts`):**
   - `app/middleware/plane-routing.global.ts` keeps `host.*` traffic on `/portal*` (+ `/print`) and `console.*` traffic on `/console*`.
   - `server/middleware/csrf.ts` + `server/utils/csrf.ts` enforce same-origin (`Sec-Fetch-Site`, `Origin`/`Referer`) across all cookie-authenticated mutations (`mb_device`, `better-auth`, `dn-host`, `dn-console`).
7. **Leaflet Map Invariants (`app/features/map/`):**
   - `LeafletMapCanvas.vue` wraps its map node in `isolate z-0` so Leaflet's internal `z-index: 400–1000` panes never overlap modals, navbars, or sheets, and supports interactive click-to-pin (`interactivePin` prop + `pickLocation` emit, stopping marker click propagation, with `interactive: false` on radius circles and a `ResizeObserver` calling `invalidateSize`). **Never** bind reactive `:class` on `mapContainerRef` — Leaflet mutates its `className` at runtime (`.leaflet-container`), so toggling reactive classes on it wipes Leaflet's runtime classes and collapses map rendering.
   - Maps always render in default light mode decoupled from app dark themes (`resolveMapTileConfig` in `app/features/map/tileConfig.ts`), defaulting to keyless OpenStreetMap (`osm`) and supporting keyed `carto` (`?key=`), `maptiler`, `stadia`, `mapbox`, `geoapify`, and `custom` templates via `NUXT_PUBLIC_MAP_PROVIDER` / `NUXT_PUBLIC_MAP_API_KEY` / `NUXT_PUBLIC_MAP_TILE_URL` / `NUXT_PUBLIC_MAP_ATTRIBUTION`.
8. **Unified Client Location Service (`app/features/location/`):**
   - All location-aware flows (DropCode/QR Location Lock, Radar, Open Space Feed, AirNotes) **must** read/update coordinates through `useUserLocation()` (`dropnote.user_location.v1`, 30-minute GPS TTL, sticky `search` / `map_pin` manual overrides, single-flight `detectGps`, cached `reverseGeocodeLabel`, shared `watchPosition`, Radar coarse sync, cleared via `app/utils/wipe-device.ts`), pure geo helpers in `app/features/location/geo.ts` (`LOW_ACCURACY_GPS_THRESHOLD_M = 250`), and `app/components/location/LocationContextBar.vue`. Do not create isolated per-page `navigator.geolocation` state.
9. **Presence Metadata Isolation:** `devices.label` access inside `packages/backend` must go exclusively through `PresenceRepository`.
10. **Package TS Rules:** All 6 packages have standalone `tsconfig.json` (`strict: true`, `noEmit: true`, `allowImportingTsExtensions: true`), verified independently via `npm run verify:packages`.

---

## 2. Domain, Security, Spaces, AirNotes, Vision & Print Kit Invariants

### A. Consumer Identity, Anti-Abuse & 3-Plane Subdomain Auth (`Migrations 08, 12, 14`, `docs/PORTABLE_AUTH_AND_EMAIL.md`)
1. **3-Plane Subdomain Split (`shared/plane.ts`, `server/utils/plane-auth.ts`, Migration `14`):**
   - **Consumer (`dropnote.ch` / `localhost:3000`):** Better Auth (`emailOTP` + `@better-auth/passkey`) over `pg.Pool` targeting `public.users`, `auth_sessions`, `auth_accounts`, `auth_verifications`, `user_passkeys`, and `banned_email_hashes`. Preserves casual free `/host` (`HostModeDashboard`) for quick community events.
   - **Host Portal (`host.dropnote.ch` / `host.localhost:3000`, `/portal`):** Isolated Better Auth (`createHostPortalAuth.ts`, `/api/host-auth/*`, `dn-host` prefix, `host_users`/`host_*`/`host_passkeys`), supporting Email + Password + OTP + Passkey, validated via `normalizeAndValidateBusinessEmail()`. Host accounts + `host_organizations` become active immediately upon registration (`Verified Venue` badge reviewed by Console Admin). `/portal/auth` wires `<CaptchaWidget />` + `x-captcha-response` (`hostAuthClient.ts`) validated against `hostTurnstileAllowedHostnames`.
   - **Admin Console (`console.dropnote.ch` / `console.localhost:3000`, `/console`):** Isolated passwordless OTP + Passkey auth (`createConsoleAdminAuth.ts`, `/api/console-auth/*`, `dn-console` prefix, `console_users`/`console_*`/`console_passkeys`), restricted strictly to `DROPNOTE_ADMIN_EMAILS` (failing clearly if unset) with immutable `admin_audit_logs`.
2. **Strict Consumer Ownership & `mb_device`:** Server identity resolution (`server/utils/auth.ts` + `server/utils/identity.ts`) **must deny** access (`deviceMismatch: true`, `requiresRotation: true`, HTTP `409`) whenever `mb_device` (`HttpOnly`, `SameSite=Lax`, `Secure` on `https://`) references an email-owned device (`devices.user_id != null`) that does not match the caller's verified `userId`. Once bound to a `userId`, never fall back to `anonToken` or `deviceId`.
3. **Email Anti-Abuse, Disposable Blocking & Portable SMTP (`AuthAbusePolicy.ts`, `emailPolicy.ts`):**
   - Trusted **41-domain personal allowlist** + `googlemail.com -> gmail.com`, `+alias` stripping, dot normalization (re-validating trailing/double dots after `+tag` removal), non-ASCII rejection, and `HMAC-SHA256` permanent ban checking (`EmailHmac.ts`). `isDisposableEmailDomain` uses exact/registrable-label matching so business domains (e.g. `templebar.ch`) are never false-positived. `DROPNOTE_ADMIN_EMAILS` bypass the consumer allowlist pre-hook cleanly.
   - **Wi-Fi-safe blocking:** Disposable attempts block only the offending `mb_device` for 24h (`AUTH_ACCESS_BLOCKED` / `DISPOSABLE_EMAIL_BLOCKED`); trusted-proxy IP strikes (`TRUST_PROXY`) apply a 15-minute `429` (`AUTH_RATE_LIMITED`) cooldown after 3+ attempts (preventing café Wi-Fi NAT collateral damage). Client lockout in `app/pages/auth.vue` triggers only on explicit abuse error codes, never blanket `403`s.
   - Transactional emails route via `EmailSenderPort` (`NodemailerEmailAdapter` or `ConsoleEmailAdapter`) and are awaited inside non-fatal `try/catch` hooks.
   - Migration `12` (`purge_expired_data()`) prunes expired `auth_verifications`, `auth_sessions`, and time-bounded `banned_email_hashes`.
4. **Multi-Device Sync, Sign-Out & Deletion:**
   - Up to **`5` active devices** `< 30d` stay linked per `userId` (`migrateDevicesIntoTarget()` before deleting excess rows; deduplicate `kind = 'contact'` in `reconcileContactQrsForUser()`).
   - Manual sign-out / delete flows wrap `setManualAuthTransition(true/false)` so `bootstrap.client.ts` avoids concurrent double rotation. `/api/account/delete` preserves `banned_email_hashes`; `/api/device/delete` wipes only unbound rows. Keep **Delete account & all data** visible in `app/pages/profile/account.vue`.

### B. Server-Backed Safety, Dropper Auth, 4-Reply Quota & Per-Side Chat Lifecycle (`Migrations 09`–`10`)
1. **Safety Service & Auto-Suspension (`modules/safety`):** `PostgresSafetyRepository` returns peer-blind `UserBlockSummaryDto`; reports snapshot the last 10 messages (`abuse_reports`), freeze `chats.frozen_at`, and auto-suspend at **`>= 3` distinct reporters**.
2. **Zero-Link Text-Only Policy (`validateTextNoLinks`, `LINK_NOT_ALLOWED`):** Enforced across Notes, Chats, Space Feeds, AirNotes, and custom chat titles while allowing plain `@handles`, decimals (`3.5 km`), and abbreviations (`e.g.`).
3. **Dropper Auth, WhatsApp-Style Retention, One-Sided Anonymous Purge, Centralized Timers & 4-Reply Receiver Quota (`Migrations 16`–`21`):** Creating Notes/AirNotes requires `actor.userId` (`ACCOUNT_REQUIRED`, fronted by `DropAuthGate.vue` on `/drop/dropcode`, `/drop/qr`, and `/drop/airnote`). All retention timers live in `packages/contracts/src/chats/retentionConfig.ts` (`CHAT_PENDING_NOTE_ARCHIVE_DAYS=7`, `CHAT_PENDING_NOTE_DELETE_DAYS=30`, `CHAT_ANON_INACTIVITY_DELETE_DAYS=30`, wired through `runtime-env.ts`, `nuxt.config.ts`, `server/utils/container.ts`, and `cleanup.ts`). **Registered users' joined chats and contacts** are **never** auto-archived or auto-deleted (manual archive/restore/delete only). **Pending unjoined DropCode/QR notes** auto-archive at `7` days and delete with their attached `qr_codes` at `30` days total; manual Restore resets both clocks and extends QR expiry. **Anonymous users** inactive for `30` days have their device, **only their messages**, and **only their slot** deleted across **both chats and contacts** (`left_X_at`, `device_X = NULL`, `anon_token_X = NULL`), leaving the peer read-only history (`peer_deleted: true`: *"This user and their messages were deleted."*). Hard-delete runs only once both sides have left/purged or on pending note expiry. Anonymous receivers may tap Keep while limited to **`4` replies** (`RECEIVER_ANON_REPLY_LIMIT = 4`, `STEP_UP_VERIFICATION_REQUIRED`). `qr_codes` (`kind = 'note'`) are **immediately hard-deleted** once `claims_used >= claim_limit`, on creator / 1-to-1 leave, or on safety block/freeze.
4. **Per-Side Soft Chat Deletion & Private Custom Titles (Migration `10`):** Leaving sets `left_a_at` / `left_b_at`, sends in-app `chat_left` (zero OS push) to the peer, preserves read-only peer history until deleted/expired, excludes left/frozen chats from fresh reconnects (`findContactChat`), and supports link-free `POST /api/chats/rename`.

### C. Spaces 2.0, Release Gate & AirNotes (`Migrations 11, 13, 14, 15`)
1. **Consumer Radar & Spaces Release Gate (`RADAR_SPACES_ENABLED`, `RADAR_SPACES_ALLOWLIST_EMAILS`, `server/middleware/feature-gates.ts`):**
   - By default (`RADAR_SPACES_ENABLED=false`), consumer Radar, Spaces, `/host`, `/spaces*`, `/join/[poolId]`, `/profile/radar`, and all `/api/spaces/**` routes are disabled (`403 FEATURE_DISABLED`) for anonymous and general email users without deleting code, while `/radar` renders the AirNotes feed (`AirNotesFeedView.vue`).
   - Development accounts listed in `RADAR_SPACES_ALLOWLIST_EMAILS` (exposed only via `GET /api/auth/session` `features.radarSpaces`) or setting `RADAR_SPACES_ENABLED=true` retain full consumer Radar & Spaces access. Host Portal (`host.dropnote.ch`) and Admin Console (`console.dropnote.ch`) remain completely unaffected.
2. **Spaces 2.0 (`modules/radar`, `modules/space-feed`, `modules/host-portal`):**
   - Physical QR + GPS geofenced check-in with automatic pause-on-exit/resume (`space_checkins` / `pool_checkins`).
   - Mutuality action is **`Wave`** (supporting multi-promo Space offers & Space Feed posts/comments/votes filtered by active check-in).
   - Open Space (`short_id === "open"`) stores coarse area coordinates (`roundCoarseCoord`) and optional `locationLabel`, scoping reads by radius (`DEFAULT_OPEN_FEED_RADIUS_KM = 15`, `1–50 km`) while keeping the author's own, pinned, and legacy unlocated posts.
   - Author-only inline editing (`POST /api/spaces/feed/post-edit`, `POST /api/spaces/feed/comment-edit`) enforces `assertCanWriteToSpace` + `validateTextNoLinks` and sets explicit `edited_at`.
   - Nearby discovery (`NearbySpacesMap.vue` + `RadarService`) surfaces anonymized live headcounts and Console Admin-approved `verifiedVenue` badges (`Verified`), with `RadarFilterSheet.vue` supporting OSM address search alongside `useUserLocation`.
2. **AirNotes (`/airnotes`, `/drop/airnote`, `modules/airnotes`, `Migrations 13, 15`):**
   - Drop radius **`25 m–1000 m`**, visibility **`public | friends | private`**, expiry up to **`90` days** (renewable), capped at **50 active AirNotes** per user.
   - Discovery defaults to **`5 km`** (`DEFAULT_DISCOVERY_RADIUS_KM = 5`, presets `1 / 5 / 10 / 25 / 50 km`, max `50 km`), applies a bounded GPS accuracy grace (`MAX_GPS_ACCURACY_GRACE_M = 75`) during unlock/proximity checks, strips `body` and author hints server-side when outside radius (unless author/friends rule allows view), and rejects votes/comments outside radius (`PROXIMITY_REQUIRED`).
   - Creating AirNotes lives on its own page `/drop/airnote` (with interactive `LeafletMapCanvas` `interactivePin` drop-zone preview), while `/airnotes` handles discovery (`Nearby` + `Walk Watch` + `Pin spot` toggle + reactive auth/location refetch) and `My AirNotes` management.
   - Author-only inline editing (`POST /api/airnotes/edit`, `POST /api/airnotes/comment-edit`) allows updating AirNote body, landmark hint, visibility, and radius (on both Nearby and My AirNotes tabs) as well as comments, enforcing `validateTextNoLinks` and setting explicit `edited_at`.

### D. Provider-Independent PostgreSQL Security, RLS Lockdown & Atomic RPCs (`db/migrations/20261220000001`–`07`)
1. **7 Categorized Portable Migrations (40 Active Tables, Zero Supabase Lock-In):** Squashed from historical `01`–`21` (preserved in git history) into `01_core_identity_and_auth`, `02_notes_chats_contacts`, `03_safety_and_moderation`, `04_host_portal_and_console`, `05_spaces_and_feed`, `06_airnotes`, and `07_security_rpcs_and_maintenance`. Zero `auth.users`, `auth.uid()`, `realtime.messages`, `supabase_realtime`, `storage.objects` policies, or retired legacy tables (`demo_people`, `matches`, `radar_passes`, `radar_presence`). Optional Supabase roles (`anon`, `authenticated`, `service_role`), `storage.buckets` (`profile-photos`), and `pg_cron` are safely guarded.
2. **100% Provider-Independent Runtime (`pg.Pool` + S3 `ObjectStoragePort`):** All 12 backend repositories use `Postgres*Repository` over `pg.Pool` (`DATABASE_URL`), zero `@supabase/supabase-js` anywhere in the repo, and `S3ObjectStorageAdapter` (`packages/backend/src/kernel/storage/`) handles avatar uploads/downloads/deletes via `ENDPOINT_URL_S3` / `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` / `S3_REGION` / `S3_BUCKET` (with `AWS_*` fallback and path-style SigV4). Uploads proxy through `POST /api/profile/avatar` (`5 MB`, `image/{jpeg,png,webp}`) and serve via `GET /api/profile/avatar/{userId}/{filename}`.
3. **Atomic RPCs (`07_security_rpcs_and_maintenance.sql`):** `increment_qr_claims_atomic`, `toggle_chat_keep_atomic`, `redeem_space_offer_atomic`, `list_chat_summaries`, `migrate_devices_into_target_atomic`, `cleanup_expired_anonymous_devices(UUID[], TEXT[], BOOLEAN, INT)`, and `purge_expired_data(INT, INT)`. Legacy `purge_stale_chats()` is removed.
4. **Explicit `edited_at` vs. Trigger `updated_at`:** User-editable content tables (`space_posts`, `space_post_comments`, `air_notes`, `air_note_comments`, `messages`) track an explicit `edited_at` timestamp for edit badges (`· edited`); never repurpose `updated_at`, because database triggers bump `updated_at` on votes, comment counts, and renewals.
5. **Portable Data Restore Pitfall:** Disable and re-enable `on_public_user_created` around `--data-only` restores so auto-provisioned blank `profiles` rows do not collide with restored `public.profiles` rows (works for non-superusers on managed providers).
6. **Two-Role Security, Migration Authoring (`08+`) & Scalability Rules (see [docs/DATABASE_MIGRATION_GUIDE.md](./DATABASE_MIGRATION_GUIDE.md) Sections 4–5):**
   - **Never** grant `neon_superuser`, `rolsuper`, `rolbypassrls`, `rolcreatedb`, `rolcreaterole`, or `CREATE ON SCHEMA public` to runtime roles (`dropnote_app`). Never create `dropnote_app` in the Neon Console UI (it inherits `neon_superuser`); always create it via SQL.
   - **Never** expose `MIGRATION_DATABASE_URL` in production Nitro/Vercel runtime env (`db:check` enforces this when `NODE_ENV=production`). Keep `DATABASE_URL` on `-pooler` (tuning `PG_POOL_MAX`, default `10`) and `MIGRATION_DATABASE_URL` on the direct non-pooler host.
   - Keep role-level timeouts on `dropnote_app`: `statement_timeout = '15s'`, `lock_timeout = '5s'`, `idle_in_transaction_session_timeout = '30s'`.
   - Freeze baseline migrations `01`–`07` (verified via SHA-256 in `app_migrations.applied_migrations`). Every new migration (`08+`) creating a table **must** enable RLS, `REVOKE ALL FROM PUBLIC`, grant minimal privileges, and add scoped `TO dropnote_app` policies in the same file (e.g., `INSERT`-only for `compliance_vault_events` + KMS encryption).
   - For zero-downtime live changes use **Expand → Backfill → Contract**, putting `-- no-transaction` in the first 5 non-empty lines of a migration when running `CREATE INDEX CONCURRENTLY`.
   - Monitor hot paths via `pg_stat_statements`; plan PostGIS `geography(Point, 4326)` + `GIST` for `air_notes`/`space_posts` only past tens of thousands of active rows and monthly range partitioning for `admin_audit_logs`/`messages` at multi-million-row scale.

### E. Portable Client Realtime, VAPID Web Push & Installed-PWA Caching (`sw-push.js` `v7`)
- **Zero Direct Browser Realtime Subscriptions:** `app/adapters/web/realtimeClient.ts` polls `POST /api/chats/poll` adaptively (`2.5s -> 5s -> 8s`, pausing when hidden/offline) and `POST /api/chats/list` conditionally (`fingerprint`/`unchanged`, 1.5s `visibilitychange` dedup), paired with VAPID Web Push, singleton `app/utils/broadcast-channel.ts` (`dropnote-notifications`), `navigator.setAppBadge`, and `syncPending` coalescing. `server/utils/realtime.ts` is a clean provider-independent no-op `RealtimePort` (legacy Supabase Realtime REST broadcasts removed; swap point for future Nitro SSE/WebSockets/Postgres `LISTEN`).
- **VAPID Web Push (`server/utils/push.ts`) & Service Worker (`public/sw-push.js` `v7`):** Strict key validation, `<= 3500 B` payloads, `PUSH_HTTPS_AGENT` (`keepAlive: false`) + 5s timeout + 300ms retry, stale endpoint pruning, `OPENCV_CACHE` persistence, standalone-only idle warming, `/airnotes` cacheable route, `event.waitUntil` SWR asset refreshes, `notificationclick` client matching + `450 ms` `MessageChannel` ACK (live Vue Router SPA transition or same-chat poll nudge; hard `navigate()`/`openWindow()` only when unacknowledged), `useChatRealtime.ts` listening on both `BroadcastChannel` and SW `message` (`notificationRouting.ts`), automatic OS tray cleanup (`reg.getNotifications({ tag })`) in `useNotifications.ts`, and sanitized errors via `sanitizeErrorMessage()` / `ApiClientError`. See [docs/PWA_AND_NOTIFICATIONS_SKILL.md](./PWA_AND_NOTIFICATIONS_SKILL.md).
- **IndexedDB Chat Cache (`dropnote-chat-cache` v1) & Pagination-Safe Scroll:** `createAsyncChatCacheStore()` in `@dropnote/app-core` + `app/adapters/web/indexedDbChatCache.ts` stores per-chat messages & up to `500` summaries in IndexedDB (separate from `matchbox-identity`), atomically migrates & cleans up legacy `localStorage` keys only after `tx.oncomplete`, skips redundant `port.isAvailable()` probes after `init()`, falls back to `localStorage` when IDB is unavailable, prunes deleted chats on sync, and powers optimistic chat-room open + `POST /api/chats/get` pagination (`limit`, `before`, `hasMore`). `useChatScroll.ts` + `chatScrollPolicy.ts` watch `[chatId, messageCount, latestMessageKey]` with `isPrepending` guard so `"Load older messages"` never snaps back to the bottom.

### F. DropCode Vision Engine & Mini Tarot Print Kit (`/print`, `/about`)
- **DropCode Vision (`packages/vision-core`):** Top-Left Donut (`○`) or Solid Square (`■`) + 3 Solid Circles (`●`), `maxCos <= cos(50°)`, `parCos >= cos(38°)`, `ACCEPT_THRESHOLD = 0.78`, `CONSISTENCY_THRESHOLD = 0.82`, `DUPLICATE_REJECT_THRESHOLD = 0.72`, `autoZoomEnabled: false`.
- **Mini Tarot Print Kit (`45 × 75 mm`, `12/page` `4 × 3` duplex A4 w/ `9 mm` side margins, `28 mm` vertical margins, `5.5 mm` untouched quiet buffer; `90 × 75 mm` foldable `6/page`; A4 App Flyer):** Hand-drawn DropCode templates only — **never** pre-printed Note QR cards. Never use `18+` or `+18` shorthand on printed cards/flyers (write *"18 years old or above"*). Keep `/print` linked from `/host` & `/portal` (not `/about`). On `/about`, `/drop/qr`, `/scan`, and `/settings`, emphasize that chat/contact QRs are **on-screen only**.

---

## 3. Current State & Remaining Tasks (Pickup Blueprint)

### Current State (Completed Through 2026-12-24)
- **Completed:**
  - **Portable PostgreSQL + S3 Cutover & Two-Role Hardening (Neon):** Squashed 21 historical migrations into 7 portable PostgreSQL 17+ migrations (`01`–`07`, 40 tables, 13 functions, 0 non-public FKs), removed `@supabase/supabase-js` runtime dependencies entirely, migrated all repositories to `pg.Pool` (with configurable `PG_POOL_MAX`), wired zero-dependency AWS SigV4 `S3ObjectStorageAdapter` (`ENDPOINT_URL_S3` / `AWS_*`), migrated legacy Supabase avatar URLs to Neon S3 (`npm run db:migrate-avatars`), enforced SQL-created least-privilege `dropnote_app` with `15s`/`5s`/`30s` timeouts vs direct owner `MIGRATION_DATABASE_URL`, added `app_migrations.applied_migrations` checksum tracking + `-- no-transaction` support, and verified all checks via `npm run db:check` (**109** OpenAPI paths, **44** test files / **207** tests).
  - **Milestone 1:** Portable Better Auth (`public.users`), WebAuthn Passkeys, `EmailSenderPort` (Nodemailer + Console), Turnstile/hCaptcha, `/api/profile/avatar` proxy, `RealtimeClientPort` polling, zero `@supabase/*` in `app/`.
  - **Milestone 2A:** Zero-link enforcement, `modules/safety` (Report/Block/Unblock/3-reporter auto-suspend), `DropAuthGate`, 4-reply Receiver quota, per-side soft chat deletion, private custom titles (`/api/chats/rename`), Passkey speed/progress UI.
  - **Spaces 2.0 (Phase 1) + Auth Hardening:** Geofenced QR+GPS Space check-in, `Wave` rename, moderated Space Feed (`modules/space-feed`), `NearbySpacesMap`, multi-promo offers, Wi-Fi-safe device-scoped abuse blocking, business email domain normalization, `DROPNOTE_ADMIN_EMAILS`, Migration `12` `auth_verifications` purge.
  - **AirNotes (Phase 2) + Map/UX Polish:** Proximity-locked geo-notes (`modules/airnotes`, `Migration 13`), `/airnotes` w/ Walk Watch, dedicated `/drop/airnote` page w/ live GPS radius preview, `LeafletMapCanvas` `isolate z-0` fix, decoupled default light-mode maps, and configurable tile provider API key (`osm` keyless fallback; keyed `carto`, `maptiler`, `stadia`, `mapbox`, `geoapify`, `custom`).
  - **3-Plane Subdomain Split (Phase 3):** Isolated `dropnote.ch` / `host.dropnote.ch` (`/portal`, immediate active Business Hosts, CAPTCHA on `/portal/auth`, admin-reviewed `Verified Venue` badge) / `console.dropnote.ch` (`/console`, strict `DROPNOTE_ADMIN_EMAILS`, `admin_audit_logs`), preserving casual free `/host` (`Migration 14`).
  - **Unified Location Service, Open Space Geo-Scoping & Content Editing (`Migration 15`):** Centralized `useUserLocation` + `geo.ts` w/ `250 m` desktop accuracy warning + `LocationContextBar.vue`, `interactivePin` (`map_pin`) across `LeafletMapCanvas.vue` & `LocationPickerCard.vue`, OSM search in `RadarFilterSheet.vue`, `75 m` AirNotes GPS accuracy grace + `5 km` default (`1–50 km`) radius + reactive auth/location refetch, `15 km` coarse geo-scoped Open Space feed, and author-only inline edit flows + `edited_at` for Space Feed posts/comments and AirNotes/comments.
  - **Chat Lifecycle, Message Edit/Delete, IndexedDB Cache, Lean Polling, Push-Click Hardening & UI Split (`Migrations 16–20`):** No 48h timer or `chats.expires_at` hard-deletes (`Migration 20` clears all legacy `chats.expires_at`, extends unclaimed QRs to 30d, raises idle anonymous device cutoff from 48h → 30d, and protects `contact` chats unconditionally; `30d` unclaimed note window, `7d` auto-archive, `30d` inactivity delete, one-sided Keep auto-leave), message edit/delete (`/api/chats/{edit-message,delete-message}`), batch archive/leave (`/api/chats/{archive,batch-leave}`), paginated `POST /api/chats/get`, conditional `POST /api/chats/list` `fingerprint`/`unchanged`, `dropnote-chat-cache` v1 IndexedDB cache w/ post-`init` write bypass, `sw-push.js` `v7` + `notificationclick` `MessageChannel` ACK + OS tray auto-clear + `useChatRealtime` `BroadcastChannel` wakeup, dead Supabase Realtime HTTP broadcasts gated behind `ENABLE_SUPABASE_REALTIME_BROADCAST=true`, dead `handleIncomingRealtimeEvent`/`unreadEvents` removed, singleton `app/utils/broadcast-channel.ts`, `useChatScroll` + `chatScrollPolicy.ts` pagination fix, and extracted `app/components/chat/{ChatListRow,ChatMessageBubble,ChatOutboxBubble,ChatRoomModals}.vue` (**111** Nitro routes / **108** OpenAPI paths, **42** test files / **198** tests).

### Remaining Tasks (Next Sessions — Prioritized)
1. **Milestone 2B · Legal Pages, Versioned 18+ Consent Gate & Helplines Drawer:**
   - Add `/privacy` and `/terms` (finalizing entity & Art. 27 copy from `demo-ideas/`).
   - Add `consent_acceptances` (`terms_version`, `privacy_version`, `confirmed_18_plus: true`, `context`: `drop | scan | space_join | host_create`) enforced server-side (`403 CONSENT_REQUIRED`), plus **Under-18 Immediate Exit** guard.
   - Add persistent locale `"Do you need help?"` `tel:` helpline drawer (`@dropnote/ui`) alongside Leave / Report / Block actions.
2. **Phase 4 · Ephemeral Space Mini-Games:**
   - Lightweight checked-in Space icebreaker mini-games (building on `Wave` / `Space Feed`).
3. **Host Portal Commercialization, Print Kit Gating & POS/ERP Integrations:**
   - Subscription plans & feature gating on `host.dropnote.ch` (keeping casual consumer `/host` basic & free), external POS/ERP webhook/API integrations, paired-perk decks, and role-gating `/print` to Admins, Marketing, and Verified Hosts.
4. **Compliance Vault & AI Moderation Scale:**
   - Pre-delivery multilingual toxicity / CSAM / under-18 disclosure screening and daily Dropper/Chat rate limits.
   - Append-only 180-day AES-256-GCM KMS `compliance_vault_events` (zero read access from operational DB roles, `(report_id | warrant_ref)` + dual-approver break-glass audit, Day-180 auto-shred cron) + appeals workflow in `/console`.
5. **Notification & PWA State Modularization (`docs/PWA_AND_NOTIFICATIONS_SKILL.md`):**
   - Split `useNotifications.ts` & `usePushNotifications.ts` into `@dropnote/app-core` reducer + `app/features/notifications/`, add cross-device `chat_read` sync, foreground active-chat push suppression, 90-day `push_subscriptions` pruning, and Nitro SSE/WebSocket evaluation.
6. **True Multi-Participant Group Chats (`claim_limit > 1`):**
   - Evolve `claim_limit > 1` notes from separate 1-to-1 threads into a shared multi-participant `chat_participants` room with WhatsApp-style inline leave logs (allowing remaining members to keep chatting) and keeping the DropCode until the group chat is deleted.
7. **Future Exploration · Rich Avatar Studio (Transient Photo-to-Primitives):**
   - Expand `AvatarCustomConfig` vector primitives in `@dropnote/ui` (`AvatarEditorSheet.vue` / `profile-photos` remain untouched for now) and explore transient selfie-to-primitive cartoonization to eventually retire stored profile photos.
8. **Database Ops Automation (see [docs/DATABASE_MIGRATION_GUIDE.md](./DATABASE_MIGRATION_GUIDE.md) Sections 4–5):**
   - Wire scheduled external `public.purge_expired_data()` cron (every 15–30 min via Vercel Cron / GitHub Actions + dedicated `dropnote_maintenance` role or secret-protected endpoint) and add 90-day stale `push_subscriptions` pruning.
   - Add GitHub Actions PR gate running `npm run db:migrate && npm run db:check` against ephemeral `postgres:17-alpine` / `18-alpine`, plus Neon copy-on-write branch previews before prod migrations.
   - Automate nightly encrypted `npm run db:backup` uploads to an independent Swiss/EU S3/R2/Infomaniak bucket with monthly restore drills.

---

## 4. Directory Map & Verification Checklist

```text
packages/
├── contracts/src/          # admin-console, airnotes, auth (emailPolicy, schemas), chats (poll, leave, rename), common, contacts, host-portal, identity, location, notes, notifications, openapi, profile (+ avatar), radar, safety (schemas, textPolicy), space-feed
├── app-core/src/           # client/createApiClient.ts, ports/, storage/chatCache.ts
├── backend/src/            # composition/, kernel/ (+ email/), modules/{admin-console,airnotes,chats,contacts,host-portal,identity,location,notes,notifications,profile,radar,safety,space-feed}
├── ui/src/                 # primitives/, widgets/, tokens/, utils/{avatar.ts,cn.ts}
├── vision-core/src/        # detectMarkers.ts, normalize.ts, similarity.ts, findBestMatch.ts, config.ts, etc.
└── vision-web/src/         # decodeQr.ts, imageFile.ts, sound.ts

shared/                     # plane.ts (+ __tests__/plane.test.ts), browser-guard.ts, identity/avatar.ts, matchbox/types.ts
db/                         # README.md + migrations/ (01–07 provider-independent PostgreSQL 17+)
app/
├── adapters/web/           # apiClient.ts, authClient.ts, hostAuthClient.ts, consoleAuthClient.ts, avatarStorage.ts, realtimeClient.ts, indexedDbChatCache.ts
├── middleware/             # plane-routing.global.ts
├── features/               # airnotes/, chats/ (useChatRealtime.ts, useChatScroll.ts, chatScrollPolicy.ts, notificationRouting.ts), contacts/, location/ (geo.ts, useUserLocation.ts, useLocationLock.ts, __tests__/geo.test.ts), map/ (LeafletMapCanvas.vue w/ interactivePin, tileConfig.ts), print-kit/, profile/, radar/ (useRadarFeed.ts, useSpaceFeed.ts, etc.), scanner/
├── components/             # Thin wrappers + airnotes/, auth/CaptchaWidget.vue, chat/ (ChatListRow, ChatMessageBubble, ChatOutboxBubble, ChatRoomModals), drawcode/, location/LocationContextBar.vue, matchbox/
├── utils/                  # anon, api, broadcast-channel, chat-cache, device-identity, nuxt-context, sanitize-error, wipe-device
└── pages/                  # 27 pages: /, /about, /airnotes, /auth, /chats, /chat/[chatId], /console/{auth,index}, /debug (noindex), /drop/{airnote,dropcode,qr}, /host, /join/[poolId], /n/[shortId], /offline, /portal/{auth,index}, /print, /profile/*, /radar, /scan, /settings, /spaces/*

server/
├── api/                    # 111 Nitro endpoints (108 documented in docs/openapi.json + 3 Better Auth catch-alls)
├── middleware/             # csrf.ts (multi-plane same-origin enforcement)
└── utils/                  # auth, better-auth, cleanup, contacts, container, csrf, db, device-consolidation, device-session, email, identity, plane-auth, push, realtime, runtime-env, server-utils, spaces, storage, validate
```

### Verification Commands (Run After Changes)
```sh
npm run openapi:generate   # Regenerate docs/openapi.json from @dropnote/contracts
npm run verify:packages    # Standalone tsc / vue-tsc across all 6 workspaces
npm run test               # Vitest suite (44 files, 207 tests)
npm run typecheck          # Full Nuxt/App vue-tsc --noEmit
npm run lint               # ESLint across app, server, shared, packages
npm run build              # Production Nuxt + Nitro build (requires ~/.nuxtrc read outside sandbox)
npm run db:migrate         # Apply pending db/migrations/*.sql via MIGRATION_DATABASE_URL
npm run db:check           # Verify schema, RLS, checksums, hardened dropnote_app, timeouts, and env hygiene
npm run db:backup          # Timestamped read-only pg_dump -> db-backups/
npm run db:migrate-avatars # Migrate legacy Supabase avatar URLs into S3 object storage
```

**Boundary Sanity Greps:**
- `grep -rn "getSupabaseClient\|@supabase/" app/` → must return **0** matches.
- `grep -rn "@supabase/supabase-js" package.json server/ packages/` → must return **0** matches.
- `grep -rn "apiPost\|apiGet" app/` → must match **only** `app/utils/api.ts` and `app/adapters/web/apiClient.ts`.
- `grep -rn "import.meta.client" packages/ui/src/` → must return **0** matches.
- `grep -rn "mock-db\|memoryStore" app/ server/ shared/ packages/` → must return **0** matches.
