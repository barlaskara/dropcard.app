---
name: dropnote-agent
description: Operational runbook and AI Agent skill for DropNote (dropnote.ch). Covers the Layered Vertical Split monorepo architecture, strict ESLint/Nitro package boundaries, portable Better Auth + Passkeys + Nodemailer SMTP (`docs/PORTABLE_AUTH_AND_EMAIL.md`), CSRF/cookie hardening, PostgreSQL RLS/RPC lockdown, adaptive Nitro chat polling (`RealtimeClientPort`), VAPID Web Push & installed-PWA caching (`sw-push.js` v5), Print Kit Mini Tarot specs, on-screen QR safety rules, anonymous/email multi-device invariants, DropCode vision parameters, and the Governance/Safety roadmap.
---

# DropNote Agent Skill & Runbook

This skill defines the architectural boundaries, domain/security invariants, Print Kit & QR safety conventions, open implementation roadmap, and verification workflows for AI agents working in the **DropNote** (`dropnote.ch`) codebase.

---

## 1. Current Architecture (Layered Vertical Split)

DropNote is a Nuxt 4 + Vue 3 + Nitro + Supabase PWA structured as an **npm workspaces monorepo** across `packages/*`, paired with thin Nuxt (`app/`) and Nitro (`server/`) adapters.

### Workspace Packages & Enforced Boundaries (`eslint.config.js`)

| Package | Role | Must NEVER Import (`no-restricted-imports`) |
| :--- | :--- | :--- |
| **`@dropnote/contracts`** | Pure Zod schemas, DTOs, `auth/emailPolicy` (35-domain allowlist), OpenAPI 3.1 generator (`buildOpenApiDocument()` → `docs/openapi.json`, 47 routes). | `vue`, `nuxt`, `h3`, `@supabase/*`, `@dropnote/ui`, `@dropnote/backend`, `@dropnote/app-core`, `~/`, `~~/` |
| **`@dropnote/app-core`** | Platform-agnostic typed `createApiClient`, `StoragePort`, chat cache helpers. | `vue`, `nuxt`, `nuxt/*`, `#imports`, `#app`, `h3`, `@dropnote/ui`, `@dropnote/backend`, `~/`, `~~/` |
| **`@dropnote/backend`** | 8 vertical slices (`chats`, `contacts`, `identity` w/ Better Auth + Passkeys + `EmailHmac`, `location`, `notes`, `notifications`, `profile`, `radar`), `composition/`, `kernel/` (inc. `PresenceRepository`, `kernel/email/` `EmailSenderPort` + Nodemailer + Console + templates). | `h3`, `nitropack`, `nitropack/*`, `nuxt`, `nuxt/*`, `#imports`, `vue`, `@dropnote/ui`, `~/` |
| **`@dropnote/ui`** | Pure Vue 3 primitives (`UiAlert`, `UiBadge`, `UiButton`, `UiCard`, `UiInput`, `UiModal`), widgets (`CartoonAvatar`, `CountdownBadge`, `LocationPickerCard`, `OfflineFallbackCard`, `QrCodeView`, `UiAppShell`, `UiBottomNav`), plus subpaths `@dropnote/ui/tokens` and `@dropnote/ui/avatar`. | `nuxt`, `nuxt/*`, `#imports`, `#app`, `h3`, `@supabase/*`, `vue-sonner`, `@dropnote/backend`, `@dropnote/app-core`, `~/`, `~~/` |
| **`@dropnote/vision-core`** | Pure OpenCV marker detection, quad validation, `64×64` normalization, similarity matching, geo checks. | `vue`, `nuxt`, `nuxt/*`, `#imports`, `h3`, `@supabase/*`, `@dropnote/vision-web`, `@dropnote/ui`, `@dropnote/backend`, `~/`, `~~/` |
| **`@dropnote/vision-web`** | Browser `jsqr` decoding, image file normalization, chime feedback. | `nuxt`, `nuxt/*`, `#imports`, `h3`, `@supabase/*`, `@dropnote/backend`, `~/`, `~~/` |

### Critical Architectural Rules (DO NOT VIOLATE)

1. **`@dropnote/ui` Nitro Separation:** Any file reachable by Nitro/SSR (`shared/`, `server/`, `nuxt.config.ts`) **must** import non-SFC UI utilities via subpaths (`@dropnote/ui/tokens`, `@dropnote/ui/avatar`), **never** the bare `@dropnote/ui` barrel, otherwise Rollup/Nitro attempts to parse `.vue` SFCs directly during server bundling. Also keep `@dropnote/ui` components free of `import.meta.client` (use `typeof window !== "undefined"` if needed).
2. **`apiClient` Only in `app/`:** Feature composables and pages must call `useApiClient()` (`app/adapters/web/apiClient.ts`) or `authClient` (`app/adapters/web/authClient.ts`). Direct `apiGet` / `apiPost` calls are confined strictly to `app/utils/api.ts` and `app/adapters/web/apiClient.ts`.
3. **No Direct Supabase Anywhere in `app/`:** Browser code (`app/**/*.{ts,vue}`) must **never** import `@supabase/*` or `~/utils/supabase` (`eslint.config.js` rejects it). All DB, auth, storage (`/api/profile/avatar`), and realtime polling (`/api/chats/poll`) flow through Nitro `server/api/`.
4. **No In-Memory Mock DB Fallback:** `shared/supabase/mock-db.ts` is permanently retired. Repository interfaces in `packages/backend` are the testing seam (vitest unit tests inject in-memory fakes per module).
5. **Retired Dead Helpers & Kept Intentional Files:** `app/utils/supabase.ts`, `app/utils/previewAuthStorage.ts`, `server/utils/bootstrap.ts`, `shared/matchbox/dropHelpers.ts`, and `shared/matchbox/notifications.ts` are deleted; `server/utils/server-utils.ts` contains only `isSafePostgrestValue`. `app/pages/debug.vue` carries `robots: "noindex, nofollow"`. `app/components/drawcode/DropGuideBanner.vue` is intentionally retained.
6. **Same-Origin CSRF Middleware:** `server/middleware/csrf.ts` enforces same-origin (`Sec-Fetch-Site`, `Origin`/`Referer`) on cookie-authenticated API mutations (`/api/*` non-safe methods carrying `mb_device` or Better Auth cookies without Bearer or `X-Device-Session`).
7. **Presence Metadata Isolation:** `devices.label` access inside `packages/backend` must go exclusively through `PresenceRepository`.
8. **Package TS Rules:** All 6 packages have standalone `tsconfig.json` (`strict: true`, `noEmit: true`, `allowImportingTsExtensions: true`), verified independently via `npm run verify:packages`.

---

## 2. Domain, Security, Vision & Print Kit Invariants

### A. Anonymous Device, CSRF & Portable Better Auth / Passkeys (`Migration 08`, `docs/PORTABLE_AUTH_AND_EMAIL.md`)
1. **Strict Ownership Boundary (`packages/backend/src/modules/identity/`, `server/utils/`):**
   - Portable authentication uses **Better Auth (`emailOTP` + `@better-auth/passkey`)** over `pg.Pool` targeting `public.users` (`email_hmac`, `email_domain`, `role`, `strike_count`, `banned_at`), `auth_sessions`, `auth_accounts`, `auth_verifications`, `user_passkeys` (`counter BIGINT`), and `banned_email_hashes` (zero passwords; `rpID` anchored to `dropnote.ch` / `localhost` in dev).
   - Server identity resolution (`server/utils/auth.ts` + `server/utils/identity.ts`) **must deny** access (`deviceMismatch: true`, `requiresRotation: true`, HTTP `409`) whenever `mb_device` (`HttpOnly`, `SameSite=Lax`, `Secure` on `https://`) references an email-owned device (`devices.user_id != null`) that does not match the caller's verified `userId`, or lacks an auth header when signed out.
   - Once a chat slot (`participant_a_id` / `participant_b_id`) or QR (`owner_id`) is bound to an email `userId`, **only** matching `userId` grants access—never fall back to `anonToken` or `deviceId`.
2. **Email Anti-Abuse, Portable SMTP & Optional CAPTCHA:**
   - Trusted 35-domain DACH/international allowlist (`packages/contracts/src/auth/emailPolicy.ts`), `googlemail.com -> gmail.com`, `+alias` stripping, Gmail dot stripping, non-ASCII rejection, and `HMAC-SHA256` permanent ban checking (`EmailHmac.ts`).
   - Transactional emails route through `EmailSenderPort` (`NodemailerEmailAdapter` w/ `pool: false` + `resolveSmtpTlsOptions` STARTTLS/TLS guard, or `ConsoleEmailAdapter` when SMTP is unconfigured). Better Auth & deletion hooks **await** non-fatal `emailSender.send(...)` calls so Vercel serverless functions never freeze mid-handshake.
   - `CAPTCHA_ENABLED=true` toggles optional Turnstile (`action: "email-otp-signin"`, `allowedHostnames`) or zero-dependency lazy hCaptcha via `CaptchaWidget.vue` + Better Auth `captcha()`. Single `.env` supports `DROPNOTE_ENV` and `*_LOCAL` / `*_PROD` overrides via `server/utils/runtime-env.ts`.
3. **Multi-Device Sync & Consolidation:**
   - Up to **`5` active devices** seen within **30 days** stay linked per `userId` (`userInboxChannelName(userId)`).
   - Always call `migrateDevicesIntoTarget()` (backed by `migrate_devices_into_target_atomic`) before deleting retired/excess device rows so chats, QRs, deduplicated `contact_requests` (`contact_requests_pair_pending`), Spaces, offer redemptions, and 24h cooldown logs transfer cleanly.
   - Deduplicate `kind = 'contact'` rows in `reconcileContactQrsForUser()` before updating `owner_device_id` (`qr_codes_contact_per_device` constraint).
4. **Sign-Out, Rotation & Deletion:**
   - Wrap manual sign-out / delete flows in `setManualAuthTransition(true/false)` so `bootstrap.client.ts` does not double-rotate concurrently; keep `rotateDeviceIdentity()` single-flight.
   - Signed-in `/api/account/delete` broadcasts `"account_deleted"`, deletes `public.users` via `deletePortableUser`, and sends `renderAccountDeletedEmail` (while preserving `banned_email_hashes`); signed-out `/api/device/delete` wipes only strictly unbound rows (`user_id IS NULL`, `owner_id IS NULL`). Always keep **Delete account & all data** visible in `app/pages/profile/account.vue`.
   - Background sync/network timers in `useMatchbox.ts` and `useOnlineStatus.ts` gate on tab visibility and online state; outbound server calls carry explicit `AbortSignal.timeout(...)` / `timeoutMs` limits.

### B. PostgreSQL Security, RLS Lockdown, Indexes & Atomic RPCs (Migrations `05`–`08`)
1. **PostgREST Grant Revocation:** Public/authenticated PostgREST table grants are revoked across `users`, `auth_sessions`, `auth_accounts`, `auth_verifications`, `user_passkeys`, `banned_email_hashes`, `devices`, `qr_codes`, `contact_requests`, `spaces`, `pool_checkins`, `space_offers`, `offer_redemptions`, `push_subscriptions`, `chats`, and `messages`. All mutations and peer reads execute exclusively via Nitro (`pg.Pool` / `service_role`); `profile-photos` uploads proxy through `POST /api/profile/avatar` (`5 MB`, `image/{jpeg,png,webp}`).
2. **Atomic RPCs (`supabase/migrations/*_06_*.sql`):** Concurrency-critical mutations run as Postgres RPCs (`increment_qr_claims_atomic`, `toggle_chat_keep_atomic`, `redeem_space_offer_atomic`, `list_chat_summaries`, `migrate_devices_into_target_atomic`, `cleanup_expired_anonymous_devices`, `purge_expired_data`).
3. **Supabase CLI Push Pitfall (`realtime.messages`):** Never include `ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;` in migrations. `realtime.messages` is owned by `supabase_realtime_admin` and already has RLS enabled; `supautils` allows `CREATE POLICY` directly, whereas `ALTER TABLE` causes `supabase db push` to fail with `ERROR: must be owner of table messages`.

### C. Portable Client Realtime (`RealtimeClientPort`) + Server Broadcast
1. **Zero Direct Browser Realtime Subscriptions:** Clients never connect directly to Supabase Realtime. `app/adapters/web/realtimeClient.ts` (`useChatRealtime.ts`, `useNotifications.ts`) polls `POST /api/chats/poll` adaptively (`2.5s -> 5s -> 8s`, pausing when hidden/offline) alongside VAPID Web Push, multi-tab `BroadcastChannel` sync, `navigator.setAppBadge` / `clearAppBadge`, and single-flight `syncPending` coalescing.
2. **Stateless Server Broadcast (`server/utils/realtime.ts`):** Database tables remain excluded from `supabase_realtime`; server helpers stay modular for future drop-in upgrade of `RealtimeClientPort` to Nitro SSE or Centrifugo.

### D. VAPID Web Push, Installed-PWA Caching (`sw-push.js` `v5`), Local Cache & Mobile Chat
- **Sanitized Errors:** All API/network errors shown to users must pass through `sanitizeErrorMessage()` or `ApiClientError`—never expose stack traces, `FetchError`, or `/api/...` URLs.
- **VAPID Web Push (`server/utils/push.ts`, `usePushNotifications.ts`):** Keys strictly validated (`65B` pub / `32B` priv strict base64url; `mailto:`/`https://` subject; env-required in production). Payloads clamp cleanly (`<= 3500 B`), `Topic` headers sanitize to `<= 32` chars, stale tokens auto-prune, and iOS 16.4+/iPadOS detection avoids deprecated `navigator.platform` checks. Notification clicks route in-app via `postMessage` (`self.navigator.setAppBadge` for badge updates).
- **Service Worker (`public/sw-push.js`, `CACHE_VERSION = "v5"`):**
  - Separate caches: `SHELL_CACHE`, `PAGES_CACHE` (`CACHEABLE_PAGE_ROUTES`), `ASSETS_CACHE` (`MAX_ASSET_ENTRIES = 80`), and dedicated **`OPENCV_CACHE`** (`dropnote-opencv-v1`, survives app shell version bumps so `/opencv/opencv.js` & `.wasm` aren't re-downloaded).
  - **Installed-PWA Optimizations:** `WARM_PWA_HEAVY` warms `/opencv/*` + `PWA_CORE_ROUTES` during idle *only* inside installed standalone PWAs (`display-mode: standalone` / `navigator.standalone`) and skips when `navigator.connection?.saveData` is enabled. Navigation timeout (`NAV_TIMEOUT_MS = 3_000`) triggers only when `pagesCache.match(url.pathname)` exists (so uncached routes won't abort early into `/offline`). Stale `/_nuxt/*` chunk purging is restart-safe via `hasCachedNuxtScripts(assetsCache)`.
  - Failed `/api/*` GETs return sanitized `503` JSON; `nuxt.config.ts` sets `Cache-Control: no-cache, no-store, must-revalidate` + `Service-Worker-Allowed: /` on `/sw-push.js` and `no-store` on `/api/**`.
- **Local Chat Cache & Mobile Chat (`app/pages/chat/[chatId].vue`, `@dropnote/app-core`):** Progressive storage quota eviction + `clearAll()` on sign-out/switch/wipe (`clearUserBrowserCaches`, `wipeAllDeviceData`). Mobile chat adds optimistic `outbox` delivery with retry, `onIncomingMessage` same-sender `"sending"` dedup, 48h expiry guard, `interactive-widget=resizes-content`, and `screen.orientation` listeners (`useMobileKeyboard.ts` shrinks only `messagesContainerRef` and hides `BottomNav.vue`).
- **`short_id` Single Source of Truth:** `qr_codes.short_id` is the only 6-digit code (`make6DigitCode()` in `100000–999999`) for URLs (`/n/:shortId`), QRs, and manual backup claim codes.
- **Deep-Dive Notification & PWA Runbook:** See [docs/PWA_AND_NOTIFICATIONS_SKILL.md](./PWA_AND_NOTIFICATIONS_SKILL.md) for the complete Android/iOS APNs/FCM matrix, `dn_push_user_paused`/`dn_push_sync_fp` state machine, Vercel push retry/pruning rules, and the modular refactor blueprint for `useNotifications.ts`.

### E. DropCode Computer Vision Geometry (`packages/vision-core`)
- **Topology:** Top-Left Donut (`○`) or Solid Square (`■`), plus 3 Solid Circles (`●`), enclosing a center drawing.
- **Square Gates (`detectMarkers.ts`):** corner angle `maxCos <= cos(50°)`; parallelism `parCos >= cos(38°)`; diagonal ratio `>= 0.58`; squareness `>= 0.50`; taper `>= 0.46`; auto-zoom off (`autoZoomEnabled: false`).
- **Thresholds (`config.ts`, `similarity.ts`):** `ACCEPT_THRESHOLD = 0.78`, `MARGIN_THRESHOLD = 0.08`, `CONSISTENCY_THRESHOLD = 0.82`, `DUPLICATE_REJECT_THRESHOLD = 0.72`, `ROTATION_CHECK_THRESHOLD = 0.95`. Blend: `0.30 * exact + 0.70 * dilated`.

### F. Print Kit (`/print`), `/about` & On-Screen QR Policy
1. **No Blank / Pre-Printed Note QR Cards:** Physical cards in Print Kit are strictly **hand-drawn DropCode templates**—never pre-printed Note QR pools—preventing physical QR phishing/forgery.
2. **Mini Tarot Geometry (`app/features/print-kit/types.ts`):**
   - `45 × 75 mm` Mini Tarot cards: pure white top **`45 × 45 mm`** marker zone (`9.2%` diam, `5%` inset, `46%` donut cutout, `22.5%` guide box), **`5.5 mm` untouched pure white quiet buffer** (`QUIET_BUFFER_MM`), `24.5 mm` bottom caption strip.
   - **1:1 Duplex A4 (`12 cards/page`, `4 × 3`):** `4 mm` X gutter, `8 mm` Y gutter, **`9 mm`** symmetric left/right margins, **`28 mm`** symmetric top/bottom margins, `mirrorRowsForDuplex(..., 4)`, corner crop marks (`0.6 mm` offset, `1.3 mm` length), and outer trim ticks matching 1:1 between `.print-sheet-exact` (`@page print-a4-exact`) and `printPdf.ts` (lazy-loaded `jsPDF`).
   - **Foldable (`6/page`, `2 × 3`):** `90 × 75 mm` strips with `8 mm` X/Y gutters and `11 mm` side / `28 mm` vertical margins.
3. **Copy & Age Phrasing:**
   - Default copy distinguishes drawn cards (*"You got a Note!"*) vs. blank cards (*"Drop a Note"*), places `"Read this entire guide and safety info first!"` (`backNotice`) above Step 1, formats Receiver & Sender guides as newline-delimited bullet steps (`parseStepLines`), uses **Ink-Saver Color** pastels (`public/icon.svg`) or **Pure B&W**, splits **Age 18 & Above** + **Your Safety First**, and displays `More info & Help: dropnote.ch/about`.
   - **Never use `18+` or `+18` shorthand** on cards/flyers (avoids adult-content confusion); spell out *"18 years old or above"*.
4. **Access & Navigation Boundaries:**
   - Keep `/print` linked from Host Mode (`/host`, `HostPoolCard.vue`), **NOT** on `/about` (Print Kit will be role-gated to admins/marketing/verified Hosts in a future milestone).
   - Keep `/about` linked directly below *"How DropNote works"* on `/` (`index.vue`), in `Settings`, and on printed cards.
   - **On-Screen QR Policy (Never Printed for Chats/Contacts):** Across `/`, `/about`, `/drop/qr`, `/scan`, `MyContactCode.vue`, `/settings`, guides state clearly that chat/contact QRs are **on-screen only** (like WhatsApp QR, keeping phone numbers private), verify `dropnote.ch` origin, are **not recommended to print/distribute**, and that **anonymous never means unaccountable** (private email and on-device Passkey verification). There is no Print button on `/n/[shortId]`.

---

## 3. Open Topics & Planned Features (Pickup Blueprint)

### Milestone Progress
- **Completed (Milestone 1):** Portable Better Auth (`emailOTP` + `@better-auth/passkey`) on `public.users`, 35-domain allowlist + alias normalization + `EmailHmac`, `EmailSenderPort` (Nodemailer SMTP + Console + 5 templates), optional Turnstile/hCaptcha, `RealtimeClientPort` adaptive polling (`/api/chats/poll`), `/api/profile/avatar` proxy, single-`.env` runtime resolver, and zero `@supabase/*` in `app/`.
- **Next Up (Milestone 2):** Legal pages (`/privacy`, `/terms`), versioned 18+ Consent Gate, zero-URL / text-only / under-18 disclosure filter, and Report / Block / Leave + `"Do you need help?"` drawer.

Full strategic/legal drafts live in `demo-ideas/dropnote-governance-and-strategy/`. Planned governance & compliance milestones:

### Phase 1 · Core Safety UX, Age/Consent Gate & Zero-URL Pipeline
1. **Legal Pages & One-Time Versioned Consent Gate (`modules/safety`):**
   - Add `/privacy` and `/terms` (from `demo-ideas/dropnote-governance-and-strategy/04-privacy-policy-and-terms.md`).
   - Create `consent_acceptances` (`terms_version`, `privacy_version`, `confirmed_18_plus: true`, `context`: `drop | scan | space_join | host_create`, `space_id?`, `region_code?`) + local storage version flag.
   - Enforce **`403 CONSENT_REQUIRED`** before Drop, Scan/Reply, Space Check-In (`/spaces`, `/join/:poolId`), and Host Space Creation (also requiring adult-venue 18+ placement confirmation). Prompt once per policy version; Space Join still shows a 1-line live visibility notice.
2. **Persistent `"Do you need help?"` Drawer (`@dropnote/ui` `SafetyHelpDrawer`):**
   - **Leave/Drop Chat** (`POST /api/chats/:id/leave`), **DSA Art. 16 Report & Block** (`POST /api/reports` with `legal_hold = true`), **Under-18 Immediate Exit** (wipes local session/consent and locks screen), and locale-aware **`tel:` helplines**.
3. **Platform-Wide `text/plain` + Zero-URL Blocker (`LINK_NOT_ALLOWED`):**
   - Synchronously validate all notes, Space names/blurbs/offers/captions, and chat messages (48h + Kept) to reject URLs, TLDs, IP links, obfuscated domains (`example[.]com`), and unverified-window handle luring (`@user`). Keep zero media upload paths.

### Phase 2 · Phone Number Verification, Passkeys & Receiver Sandbox
1. **Dropper & Host Verification (`modules/identity`):**
   - **Pre-SMS VoIP & Carrier Lookup + Turnstile:** Reject `voip`, `non_fixed_voip`, `virtual`, `toll_free`, `landline`, and disposable SMS numbers *before* spending OTP quota.
   - **Cascading Phone OTP + Peer Blindness:** WhatsApp/Telegram → SMS OTP fallback; store `phone_hmac = HMAC_SHA256(pepper, normalized_e164_phone)` in `verified_subjects` (raw phone never exposed to peers or Radar/Chat DTOs).
   - **Passwordless Multi-Device Auth:** Offer WebAuthn **Passkey** immediately post-OTP + optional post-phone **Recovery Email OTP** (recovery email can never bypass a `phone_hmac` ban; zero traditional passwords).
2. **Receiver Anonymous Sandbox (`modules/chats`):**
   - Issue server-signed HTTP-only `receiver_sandbox_token` (`chat_id`, `anon_device_token`, `ip_prefix_hash`, `reply_quota_max = 3`, configurable `2–4`). Sender cannot send a 2nd message until Receiver replies.
   - At reply `#4`, **Keep Permanently**, or **Drop/Host**, return **`403 STEP_UP_VERIFICATION_REQUIRED`** and open an inline verification drawer preserving the unsent draft.

### Phase 3 · AI Moderation, 180-Day KMS Compliance Vault & Admin Print Kit
- Multilingual toxicity/CSAM screening + strike/cooldown limits (`3` active unaccepted / `10` daily drops).
- Operational `48h` hard-purge vs. isolated append-only `compliance_vault_events` (`180-day` AES-256-GCM KMS envelope encryption excluding pinpoint GPS; operational roles have zero read access; dual-approver + `(report_id | warrant_ref)` break-glass audit; Day-180 auto-shred cron).
- Role-gate `/print` for admins/marketing/verified Hosts and wire Space paired-perk decks.

---

## 4. Directory Map & Runbooks

```text
packages/
├── contracts/src/          # auth (emailPolicy, schemas), chats (+ poll), common, contacts, identity, location, notes, notifications, openapi, profile (+ avatar), radar
├── app-core/src/           # client/createApiClient.ts, ports/, storage/chatCache.ts
├── backend/src/            # composition/, kernel/ (+ email/), modules/{chats,contacts,identity,location,notes,notifications,profile,radar}
├── ui/src/                 # primitives/, widgets/, tokens/, utils/{avatar.ts,cn.ts}
├── vision-core/src/        # detectMarkers.ts, normalize.ts, similarity.ts, findBestMatch.ts, config.ts, etc.
└── vision-web/src/         # decodeQr.ts, imageFile.ts, sound.ts

app/
├── adapters/web/           # apiClient.ts, authClient.ts, avatarStorage.ts, realtimeClient.ts
├── features/               # chats/, contacts/, location/, print-kit/, profile/, radar/, scanner/
├── components/             # Thin wrappers + auth/CaptchaWidget.vue + drawcode/ & matchbox/ components
├── composables/            # useAnonToken, useAuthed, useCamera, useCopyFeedback, useDeviceIdentity, useGeolocation, useMatchbox, useMobileKeyboard, useNotifications, useOnlineStatus, usePWAInstall, usePendingRequestCount, usePushNotifications, useSignOut, useTheme, useVisionLoop, useVisionWorker, useWakeLock
└── pages/                  # /, /about, /auth, /chats, /chat/[chatId], /debug (noindex), /drop/{dropcode,qr}, /host, /join/[poolId], /n/[shortId], /offline, /print, /profile/*, /radar, /scan, /settings, /spaces/*

server/
├── api/                    # 47 Nitro endpoints matching docs/openapi.json
├── middleware/             # csrf.ts (same-origin enforcement on mb_device + Better Auth cookies)
└── utils/                  # auth, better-auth, cleanup, contacts, container, db, device-consolidation, device-session, email, identity, push (+ __tests__/push.test.ts), realtime (+ __tests__/realtime.test.ts), runtime-env (+ __tests__/runtime-env.test.ts), server-utils, spaces, supabase, validate
```

### Verification Commands (Run After Changes)
```sh
npm run openapi:generate   # Regenerate docs/openapi.json from @dropnote/contracts
npm run verify:packages    # Standalone tsc / vue-tsc across all 6 workspaces
npm run test               # Vitest suite (25 files, 102 tests)
npm run typecheck          # Full Nuxt/App vue-tsc --noEmit
npm run lint               # ESLint across app, server, shared, packages
npm run build              # Production Nuxt + Nitro build (requires ~/.nuxtrc read outside sandbox)
```

**Boundary Sanity Greps:**
- `grep -rn "getSupabaseClient\|@supabase/" app/` → must return **0** matches.
- `grep -rn "apiPost\|apiGet" app/` → must match **only** `app/utils/api.ts` and `app/adapters/web/apiClient.ts`.
- `grep -rn "import.meta.client" packages/ui/src/` → must return **0** matches.
- `grep -rn "mock-db\|memoryStore" app/ server/ shared/ packages/` → must return **0** matches.
