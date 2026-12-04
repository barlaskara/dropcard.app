# DropNote Architecture, Strategy & Roadmap Guide

**Domain:** `dropnote.ch` · **Stack:** Nuxt 4 + Vue 3 + Nitro + Tailwind CSS v4 + PostgreSQL (`pg` + Supabase adapters) + OpenCV.js  
**Last Updated:** 2026-12-02 *(Post Safety, Quotas, Per-Side Chat Deletion, Custom Titles & Passkey Speed Optimization)*

This document captures:
1. **Current Architecture** — the Layered Vertical Split workspace layout, structural boundaries, Portable Auth/Passkeys/Email ([docs/PORTABLE_AUTH_AND_EMAIL.md](./PORTABLE_AUTH_AND_EMAIL.md)), Server-Backed Safety/Blocking/Reporting, Dropper Auth & 4-Reply Receiver Quota, Per-Side Chat Deletion & Private Custom Titles, Print Kit, `/about` & on-screen QR safety rules, and verified product systems.
2. **Open Topics & Planned Features** — remaining governance/compliance roadmap (legal pages & versioned 18+ consent gate, `"Do you need help?"` helplines drawer, Admin moderation portal, and 180-day KMS compliance vault) so any new session can resume seamlessly.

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
           │  Pure Vue 3 widgets │   │  app-core   │   │ 12 Vertical Slices│
           │  & theme tokens     │   │  API client │   │  + Kernel Ports   │
           └──────────┬──────────┘   │  & storage  │   └─────────┬─────────┘
                      │              └──────┬──────┘             │
                      │                     │                    │
                      └──────────┬──────────┴──────────┬─────────┘
                                 ▼                     ▼
                     ┌───────────────────────┐  ┌──────────────────────────┐
                     │  @dropnote/contracts  │  │  @dropnote/vision-core   │
                     │  Zod schemas, DTOs &  │  │  Pure CV marker & bitmap │
                     │  OpenAPI 3.1 (98 APIs)│  │  matching (no DOM)       │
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
| **`@dropnote/contracts`** | `packages/contracts/src/` | Zod request/response schemas & TypeScript DTOs across `auth` (`emailPolicy` 41-domain personal allowlist + `normalizeAndValidateBusinessEmail`, session/passkey/config), `airnotes`, `host-portal`, `admin-console`, `chats` (`poll`, `leave`, `rename`, `peer_left`, `custom_title`, `frozen`), `common`, `contacts`, `identity`, `location`, `notes`, `notifications`, `profile`, `radar`, `spaces-feed`, `safety` (`textPolicy` zero-link filter, report/block/unblock schemas), plus OpenAPI 3.1.0 generator (`buildOpenApiDocument()` → `docs/openapi.json` covering **98 endpoints**). | Pure TypeScript + `zod` only. |
| **`@dropnote/app-core`** | `packages/app-core/src/` | Platform-agnostic typed `createApiClient` (100% endpoint coverage across `auth`, `notes`, `airnotes`, `hostPortal`, `console`, `chats` + `poll`/`leave`/`rename`, `contacts`, `radar`, `spaceFeed`, `safety`, `identity`, `profile`, `location`, `push`, `health`), storage ports (`StoragePort`), and offline chat snapshot/message cache helpers. | `@dropnote/contracts` only (no Vue, Nuxt, or backend). |
| **`@dropnote/backend`** | `packages/backend/src/` | Composition root (`composition/`), shared kernel/ports (`kernel/`, including `PresenceRepository` isolating `devices.label` and portable `kernel/email/` `EmailSenderPort` + `NodemailerEmailAdapter` + `ConsoleEmailAdapter` + 5 HTML templates), and **12 backend vertical slices** (`modules/admin-console`, `airnotes`, `chats`, `contacts`, `host-portal`, `identity` w/ Better Auth across Consumer/Host/Console + Passkeys + `EmailHmac` + `AuthAbusePolicy`, `location`, `notes`, `notifications`, `profile`, `radar`, `space-feed`, `safety` w/ `PostgresSafetyRepository` over `pg.Pool`). **Note:** `shared/supabase/mock-db.ts` is permanently retired. | `@dropnote/contracts`, `@dropnote/vision-core`, `@supabase/*`, `better-auth`, `@better-auth/passkey`, `pg`, `nodemailer`, Node primitives (no `h3`, `nitropack`, `nuxt`, `vue`, `@dropnote/ui`). |
| **`@dropnote/ui`** | `packages/ui/src/` | Pure Vue 3 + Tailwind v4 components: primitives (`UiAlert`, `UiBadge`, `UiButton`, `UiCard`, `UiInput`, `UiModal`), widgets (`CartoonAvatar`, `CountdownBadge`, `LocationPickerCard`, `OfflineFallbackCard`, `QrCodeView`, `UiAppShell`, `UiBottomNav`), subpath `@dropnote/ui/tokens` (`THEMES`, `buildThemeInitScript`), and subpath `@dropnote/ui/avatar` (`avatarArt`, `hashSeed`). | `vue`, `reka-ui`, `lucide-vue-next`, `qrcode`, `@dropnote/contracts`. |
| **`@dropnote/vision-core`** | `packages/vision-core/src/` | Pure DrawCode geometry & CV matching (`config`, `detectMarkers`, `normalize`, `findBestMatch`, `similarity`, `thinning`, `bitmap`, `geo`, `sharpness`, `validation`, `qrPayload`). | Pure TypeScript + OpenCV instance interface (no DOM, Vue, Nuxt, or backend). |
| **`@dropnote/vision-web`** | `packages/vision-web/src/` | Browser image decoding, `jsqr` QR decoding (`decodeQr`), file normalization (`imageFile`), and scan chime audio (`sound`). | `@dropnote/vision-core`, `jsqr`, browser APIs (no Nuxt, H3, or backend). |

### 3. Host Application Structure (`app/` & `server/`)

- **Nuxt 4 Client (`app/`):**
  - **Adapters (`app/adapters/web/`):** `apiClient.ts` (wires `createApiClient` to `apiGet`/`apiPost`), `authClient.ts` (Better Auth Email OTP + WebAuthn Passkey client), `realtimeClient.ts` (`RealtimeClientPort` visibility-aware adaptive polling via `POST /api/chats/poll`), and `avatarStorage.ts` (uploads `FormData` to `POST /api/profile/avatar`). All UI/feature callers route through Nitro rather than calling Supabase directly.
  - **Feature Composables (`app/features/`):**
    - `chats/` (`useChatRealtime.ts`, `useChatScroll.ts`)
    - `contacts/` (`useContactRequests.ts`, `useMyContactCode.ts`)
    - `location/` (`useLocationLock.ts`)
    - `print-kit/` (`types.ts`, `printPdf.ts`, `MiniTarotCardFront.vue`, `MiniTarotCardBack.vue`, `PrintableDropCodeSheet.vue`, `PrintableFlyerSheet.vue`)
    - `profile/` (`useAvatarUpload.ts`)
    - `radar/` (`storage.ts`, `useMatchSafety.ts`, `useRadarFeed.ts`, `useSpaceActions.ts`)
    - `scanner/` (`useCameraVisionSession.ts`)
  - **Composables (`app/composables/`):** `useAnonToken`, `useAuthed` (Better Auth session + `BroadcastChannel`), `useCamera`, `useCopyFeedback`, `useDeviceIdentity`, `useGeolocation`, `useMatchbox`, `useMobileKeyboard`, `useNotifications`, `useOnlineStatus`, `usePWAInstall`, `usePendingRequestCount`, `usePushNotifications`, `useSignOut`, `useTheme`, `useVisionLoop`, `useVisionWorker`, `useWakeLock`.
  - **Thin Nuxt Wrappers (`app/components/`):** Wrap `@dropnote/ui` widgets (e.g., `BottomNav.vue`, `BackButton.vue`, `CountdownBadge.vue`, `auth/CaptchaWidget.vue`, `drawcode/DropAuthGate.vue`, `matchbox/AppShell.vue`, `matchbox/CartoonAvatar.vue`, `matchbox/OfflineFallbackCard.vue`, `matchbox/QRCodeView.vue`, `matchbox/SafetySheet.vue`) with zero direct Supabase imports (`app/utils/supabase.ts` and `app/utils/previewAuthStorage.ts` are deleted; `app/components/drawcode/DropGuideBanner.vue` is intentionally retained).
  - **Routes (`app/pages/`):** `/`, `/about`, `/auth` (Passkey 1-Tap w/ staged progress bar + Trusted Email OTP + Duplicate-Suppressed Passkey enrollment), `/chats` (private Rename, `"Left chat"` badges), `/chat/[chatId]` (inline Rename, read-only left banner + 1-tap Delete, 4-reply quota draft preservation), `/debug` (`noindex, nofollow`), `/drop/dropcode` (`DropAuthGate`), `/drop/qr` (`DropAuthGate`), `/host`, `/join/[poolId]`, `/n/[shortId]`, `/offline`, `/print`, `/profile/*`, `/radar`, `/scan`, `/settings` (server-backed block list & unblock), `/spaces/*`. Consistent `BackButton` placement sits in the top-left of non-BottomNav pages.
- **Nitro Server (`server/`):**
  - Thin H3 endpoints in `server/api/*` (53 routes, including `/api/auth/[...all]`, `/api/auth/session`, `/api/auth/config`, `/api/chats/{poll,leave,rename}`, `/api/safety/{report,block,unblock,blocks}`, `/api/profile/avatar`) delegating to the backend container built in `server/utils/container.ts`.
  - `server/middleware/csrf.ts` enforces same-origin checks (`Sec-Fetch-Site`, `Origin`/`Referer`) on cookie-authenticated API mutations (`mb_device` and Better Auth cookies).
  - Core server utilities: `auth.ts` (Better Auth `requireAuth` / `getOptionalAuth`), `better-auth.ts`, `db.ts` (`pg.Pool` `max: 10`, `keepAlive: true`), `email.ts`, `runtime-env.ts` (single-`.env` localhost/production mode + Turnstile hostnames), `realtime.ts` (`__tests__/realtime.test.ts`), `push.ts` (strict VAPID config, payload clamping, stale token pruning), `device-session.ts`, `device-consolidation.ts`, `identity.ts`, `contacts.ts`, `spaces.ts`, `cleanup.ts`, `validate.ts`, and `server-utils.ts` (`isSafePostgrestValue` only).
- **Shared Cross-Boundary Helpers (`shared/`):**
  - Minimal non-UI exports consumed by Nuxt/Nitro: `shared/identity/avatar.ts` re-exports from `@dropnote/ui/avatar` (not `@dropnote/ui`), keeping Nitro server builds decoupled from `.vue` SFC barrels. `shared/matchbox/types.ts` consumes `@dropnote/ui/tokens`.

### 4. Key Enforced Structural Rules

1. **ESLint Package Boundaries (`eslint.config.js`):** Strict `no-restricted-imports` rules enforce acyclic dependencies across all 6 workspaces plus `@typescript-eslint/no-unused-vars` errors inside `packages/**`.
2. **Subpath Isolation for `@dropnote/ui`:** Any code reachable by Nitro (`shared/`, `server/`, `nuxt.config.ts`) must import non-SFC utilities from `@dropnote/ui/tokens` or `@dropnote/ui/avatar`, never the main `@dropnote/ui` barrel, so Rollup/Nitro does not traverse `.vue` files.
3. **Zero Direct Supabase in Client App (`eslint.config.js`):** Feature callers in `app/` invoke `apiClient.*` or `authClient.*` exclusively; `apiGet`/`apiPost` appear only in `app/utils/api.ts` and `app/adapters/web/apiClient.ts`; `@supabase/*` and `~/utils/supabase` are forbidden anywhere in `app/**/*.{ts,vue}`.
4. **Standalone Package Typechecking:** Every workspace has its own `tsconfig.json` (`noEmit`, `allowImportingTsExtensions`) verified via `npm run verify:packages`.
5. **Contract-First OpenAPI 3.1:** `npm run openapi:generate` (`scripts/generate-openapi.mjs`) emits `docs/openapi.json` directly from `@dropnote/contracts` Zod schemas.

### 5. Implemented Core Systems & Security Choices

- **Portable Auth, Anti-Abuse Email OTP, Passkeys, Performance & Multi-Device Lifecycle (Migration `08`):** Passwordless Better Auth (`emailOTP` hashed 6-digit codes + `@better-auth/passkey` `rpID` anchored to `dropnote.ch` / `localhost` in dev) runs on standard PostgreSQL `public.users` + `user_passkeys` + `banned_email_hashes`, enforcing the 35-domain personal email allowlist, hard disposable-email rejection without provider-list leakage, alias/dot normalization, single-query `isUserIdBanned` checks, `HMAC-SHA256` permanent ban enforcement, duplicate-passkey suppression per device, optional Cloudflare Turnstile / hCaptcha, `pg.Pool` keep-alive (`max: 10`), non-blocking post-login background sync + instant session hydration + `PasskeyLoginStage` progress UI, and portable Nodemailer SMTP / Console email templates alongside zero-account `ECDSA P-256` (`mb_device`) device identity (up to **`5` active devices** `< 30d`, lossless `migrateDevicesIntoTarget()`, independent signed-in vs. signed-out deletion). See [docs/PORTABLE_AUTH_AND_EMAIL.md](./PORTABLE_AUTH_AND_EMAIL.md).
- **Server-Backed Safety, Zero-Link Enforcement & Auto-Suspension (Migration `09`, `modules/safety`):** `PostgresSafetyRepository` (portable `pg.Pool`) implements peer-blind blocking (`public.user_blocks`), abuse reporting with last-10-message JSONB snapshots (`public.abuse_reports`), silent chat freezing (`chats.frozen_at`), filtering across Chats/Radar/Contacts/Notes, unblocking in `/settings`, and automatic account suspension (`banned_at` + `banned_email_hashes` + session deletion + non-fatal `renderEnforcementNoticeEmail`) on **`>= 3` distinct reporters** against an account. `validateTextNoLinks()` (`LINK_NOT_ALLOWED`) synchronously rejects URLs, shortlinks, domains, IPs, Markdown links, and obfuscated domains across Notes, Chats, and Spaces on both client and server while allowing `@handles`, decimals, and abbreviations.
- **Dropper Registration & 4-Reply Receiver Quota (`NoteService`, `ChatService`, `ContactService`):** Dropping or editing notes requires a verified account (`ACCOUNT_REQUIRED`, gated upfront by `DropAuthGate.vue` on `/drop/dropcode` and `/drop/qr`), while scanning/receiving stays anonymous for up to **`4` free replies** (`RECEIVER_ANON_REPLY_LIMIT = 4`, returning `403 STEP_UP_VERIFICATION_REQUIRED` on reply `#5` or `Keep` permanently while preserving the draft in `sessionStorage` across `/auth?next=...`). Droppers are never blocked from sending follow-up messages.
- **Per-Side Soft Chat Deletion & Private Custom Titles (Migration `10`, `ChatService`, `ContactService`):** Removing or leaving an active/kept chat sets only the caller's `left_a_at` / `left_b_at`, removes only their copy, preserves full read-only history (`peer_left: true`) + a live `"Left chat"` badge & banner with one-tap **Delete chat** (in-app `"chat_left"` realtime only, zero OS push), hard-deletes on second leave or unjoined pending note, and allows clean fresh reconnects. Each participant can set a private link-free custom title (`title_a` / `title_b`, max 60 chars, cleared on blank) from `/chats` or `/chat/[chatId]` via `POST /api/chats/rename`.
- **PostgreSQL Schema Lockdown, Indexes & Atomic RPCs (Migrations `05`–`14`):** PostgREST grants are revoked across public, auth, `host_*`, `console_*`, `space_*`, and `air_notes` tables so all mutations and peer reads flow through Nitro (`pg.Pool` / `service_role`); `profile-photos` uploads are proxied via `POST /api/profile/avatar` (`5 MB`, `image/{jpeg,png,webp}`). Critical updates use atomic RPCs (`increment_qr_claims_atomic`, `toggle_chat_keep_atomic`, `redeem_space_offer_atomic`, `list_chat_summaries`, `migrate_devices_into_target_atomic`, `cleanup_expired_anonymous_devices`, `purge_expired_data`). `shared/supabase/types.ts` stays synced through Migration `14`.
- **Spaces 2.0, AirNotes & 3-Plane Subdomain Split (Migrations `11`–`14`):** Spaces feature physical QR+GPS check-in with pause-on-exit/resume, `"Wave"` mutual matching, Leaflet nearby venue headcount map (`NearbySpacesMap.vue` with `Verified Venue` badges), multi-promo offers, and text-only moderated Space Feeds (`modules/space-feed`). AirNotes (`/airnotes`, `modules/airnotes`) lock messages (`25m–1000m`, `public`/`friends`/`private`, up to 90-day renewable expiry) strictly to GPS radius on the server with proximity-verified votes & comments. `shared/plane.ts` + `plane-routing.global.ts` isolate `dropnote.ch` (`/api/auth`), `host.dropnote.ch` (`/portal`, `/api/host-auth`, `hostPortal`), and `console.dropnote.ch` (`/console`, `/api/console-auth`, `adminConsole` with immutable `admin_audit_logs`) while preserving casual free `/host` on the consumer app.
- **Portable Client Realtime (`RealtimeClientPort`) + Server Broadcast/Push (`app/adapters/web/realtimeClient.ts`, `POST /api/chats/poll`):** Zero browser-to-Supabase subscriptions (`supabase_realtime` disabled for database tables). Clients sync via visibility- and network-aware adaptive Nitro polling (`2.5s -> 5s -> 8s`, pauses when hidden/offline) paired with VAPID Web Push, multi-tab `BroadcastChannel` sync, `syncPending` coalescing, and `navigator.setAppBadge` / `clearAppBadge` — keeping future upgrade to Nitro SSE or Centrifugo transparent behind `RealtimeClientPort`.
- **VAPID Web Push & Installed-PWA Caching (`sw-push.js` `v5`, `server/utils/push.ts`):** Strict VAPID P-256 base64url + key-pair math validation (with `VAPID_PUBLIC_KEY` auto-derivation fallback, non-localhost `VAPID_SUBJECT` guard in prod, and handled `503` via `VapidConfigError`), `PUSH_HTTPS_AGENT` (`keepAlive: false`) + `5s` timeout + `300 ms` transient network retry for Vercel serverless stability across both FCM and iOS APNs, `<= 3500 B` payload clamping, sanitized `Topic` headers, stale endpoint pruning (`404`/`410`/APNs `400 BadDeviceToken`), non-deprecated iOS 16.4+/iPadOS standalone detection, clean opt-in/pause/OS-restore push lifecycle (`dn_push_user_paused`, `dn_push_sync_fp`, foreground `visibilitychange` re-sync), SPA `postMessage` notification clicks, and `self.navigator.setAppBadge`. Service Worker `v5` separates `SHELL_CACHE`, `PAGES_CACHE`, `ASSETS_CACHE` (max 80), and persistent `OPENCV_CACHE` (`dropnote-opencv-v1`); warms `/opencv/*` + core routes in idle only inside installed standalone PWAs respecting `saveData`; scopes the 3s navigation timeout strictly to routes already cached in `pagesCache`; and purges stale `/_nuxt/*` chunks restart-safely via `hasCachedNuxtScripts`. Local chat cache (`@dropnote/app-core`) performs progressive quota eviction and `clearAll()` on sign-out/switch. *(See [docs/PWA_AND_NOTIFICATIONS_SKILL.md](./PWA_AND_NOTIFICATIONS_SKILL.md) for the dedicated Android/iOS PWA & Notification architecture and state refactor blueprint.)*
- **Mobile Chat Keyboard & Optimistic Outbox (`app/pages/chat/[chatId].vue`):** `interactive-widget=resizes-content` + `useMobileKeyboard()` (with modern `screen.orientation` listeners) shrinks only `messagesContainerRef` while hiding `BottomNav.vue`. Optimistic `outbox` delivery tracks `"sending"`/`"failed"` with retry, deduplicates matching confirmed realtime messages from the same sender, and enforces a 48h expiry guard. Client errors pass through `ApiClientError` and `sanitizeErrorMessage()`.
- **DropCode Vision Engine:** Top-Left Donut (`○`) or Square (`■`) + 3 solid circles (`●`), `64×64` warped normalization, `ACCEPT_THRESHOLD = 0.78`, `CONSISTENCY_THRESHOLD = 0.82`, `DUPLICATE_REJECT_THRESHOLD = 0.72`. Auto-zoom disabled by default.
- **Mini Tarot Print Kit (`/print`) & Host Mode Link (`/host`):**
  - **`45 × 75 mm` Mini Tarot DropCode Cards:** Top `45 × 45 mm` pure white marker zone + **`5.5 mm` untouched white quiet buffer** (`y = 45..50.5 mm`) before the `24.5 mm` caption strip so front text never confuses marker detection.
  - **1:1 Duplex A4 Alignment:** **`12` cards/page (`4 cols × 3 rows`)** with **`4 mm`** horizontal & **`8 mm`** vertical card gutters, **`9 mm`** symmetric left/right margins, **`28 mm`** symmetric top/bottom margins, horizontal row mirroring (`[0,1,2,3] → [3,2,1,0]`), exterior corner crop marks (`0.6 mm` offset, `1.3 mm` length), and edge trim ticks across both HTML SVG preview (`.print-sheet-exact` `@page print-a4-exact`) and lazy-loaded `jsPDF` vector export (`app/features/print-kit/printPdf.ts`). Also supports **`90 × 75 mm` Foldable** strips (`2 × 3 = 6/page`), **A4 App Flyer** (with root website QR + optional foldable starter card), **Ink-Saver Color** / **Pure B&W**, and live editing of every card & flyer string.
  - **Blank QR Cards Intentionally Removed:** Print Kit generates **only hand-drawn DropCode templates**—zero pre-printed Note QR pools—eliminating physical QR phishing/forgery attacks.
  - **Print Kit Discoverability:** Linked in Host Mode (`/host`, per-Space **Print Cards** pre-filling `?venue=...&perk=...`) and intentionally omitted from `/about` so public flyers/cards can be gated to admins, marketing, or verified Hosts later.
  - **Plain Age Phrasing:** Uses *"You must be 18 years old or above..."* (never `18+` / `+18`) to avoid misinterpretation as adult content.
- **Public Guide (`/about`) & On-Screen QR Safety Policy:**
  - Dedicated `/about` page linked right below *"How DropNote works"* on `/` (`index.vue`), in `Settings`, and on the footer of printed Mini Tarot cards (`More info & Help: dropnote.ch/about`).
  - Explains blank vs. drawn DropCode cards, why DropCodes prevent QR phishing, 48h ephemeral privacy, and *"You have to be 18 years old and above to use dropnote.ch."*
  - Consistent messaging across `/`, `/about`, `/drop/qr`, `/scan`, `MyContactCode.vue`, and `/settings`: **chat and contact QR codes are strictly for on-screen sharing** (like WhatsApp QR, without exposing phone numbers) so scanning in-app proves the link was generated by `dropnote.ch`, **not recommended to print/distribute publicly**, and **anonymous never means unaccountable** (private email and on-device Passkey verification, never shown to peers). (Print button removed from `/n/[shortId]` QR Chat/Note view.)

---

## PART II · Open Topics & Planned Features (Next Sessions)

### 0. Milestone Status (`Milestone 1 & Milestone 2A Completed` · Legal/Compliance & Admin/KMS Next)
- **Completed (Milestone 1 — Auth & Decoupling):** Browser calls are 100% decoupled from Supabase (Better Auth + Passkeys on standard PostgreSQL `public.users`, Nodemailer `EmailSenderPort`, Turnstile/hCaptcha bot guard, `/api/profile/avatar` upload proxy, and `RealtimeClientPort` adaptive Nitro polling via `POST /api/chats/poll`).
- **Completed (Milestone 2A — Technical Safety, Quotas, Per-Side Chat Deletion & Passkey UX):** Strictly text-only / zero-link enforcement (`LINK_NOT_ALLOWED`), server-backed Report / Block / Unblock / Leave with 3-reporter auto-suspension (`modules/safety`), Dropper verification (`DropAuthGate`), 4-reply Receiver quota (`STEP_UP_VERIFICATION_REQUIRED` w/ draft preservation), per-side soft chat deletion (`"Left chat"` live read-only notice), private custom titles (`/api/chats/rename`), and faster Passkey login + progress UI.
- **Next Up (Milestone 2B — Legal & Consent UX):** Legal pages (`/privacy`, `/terms`), versioned 18+ Consent Gate (`403 CONSENT_REQUIRED`), persistent `"Do you need help?"` helpline drawer (`tel:` + Under-18 exit), followed by Admin Moderation Portal and 180-day KMS Compliance Vault.

Detailed strategic, legal, business, and compliance drafts live in `demo-ideas/`. Below is the remaining governance & compliance roadmap aligned to our workspace packages.

### 1. Governance & Global Compliance Baseline

- **Global High-Water Mark Strategy:** Design once to satisfy **EU (GDPR, DSA, ePrivacy)**, **Germany (DDG, BDSG, JMStV)**, and **Switzerland (revDSG/FADP)** as the strict baseline, layered globally with **US (CCPA/CPRA "Do Not Sell/Share", Sec. 230, COPPA, NCMEC `18 U.S.C. § 2258A`)**, **Turkey (KVKK, Law No. 5651)**, **Middle East (UAE/Saudi PDPL & cybercrime)**, and **Asia-Pacific (SG PDPA, JP APPI, KR PIPA, India DPDP Act 2023)**.
- **Strictly 18+ Positioning (without "adult content" branding):** Hosting Spaces (especially cafés, festivals, libraries) restricts placement/participation to adults 18 years and older (e.g., adult library sections only—never schools/youth zones).
- **Zero-Sale / Zero-Ad-Tracking Guarantee:** Private notes, chats, and coarse locations are never sold or used for behavioral ad profiling; regional compliance routes privacy/safety intake (`privacy@dropnote.ch`, `safety@dropnote.ch`).

### 2. Age Requirement, Legal Pages & Versioned Consent Gate

- **Data Model (`consent_acceptances`):** Track `{ id, subject_or_anon_token, terms_version, privacy_version, confirmed_18_plus: true, accepted_at, context: "drop" | "scan" | "space_join" | "host_create", space_id?, region_code? }` alongside local versioned flag.
- **One-Time Tick Flow:**
  - Enforced server-side (`403 CONSENT_REQUIRED`) before first Drop, first Scan/Reply, joining a Space, or creating a Host Space, linking to `/privacy` and `/terms`.
  - **Immediate Under-18 Exit Guard:** Action (*"I am under 18 — Leave Now"*) wiping local tokens/sessions on the device and locking into a static exit screen with helpline resources.

### 3. Moderation Enhancements, Helplines & Dual Retention

1. **Automated Under-18 Disclosure & Multilingual Screening:** Pre-delivery filtering/flagging beyond zero-link enforcement, paired with daily Dropper/Chat rate limits.
2. **Persistent `"Do you need help?"` Helpline Drawer (`@dropnote/ui`):** Locale-aware emergency & crisis `tel:` helplines alongside existing Leave / Report / Block actions.
3. **Dual Data Retention (`48h` Active vs. `180-Day` KMS Compliance Vault):**
   - **Active Operational DB (`0–48h`):** Unkept notes/chats expire at 48h and hard-delete from operational UI & tables (`chats`, `messages`, `qr_codes`); kept contacts expire after 30 days of inactivity.
   - **Isolated Compliance Vault (`Day 0–180`):** Append-only `compliance_vault_events` schema using monthly-rotated KMS envelope encryption (`AES-256-GCM`) storing `{ event_id, chat_id_hash, qr_short_id, actor_subject_hmac, ciphertext_blob (excludes pinpoint GPS), retention_expires_at, legal_hold, hold_reason }`. Operational web/app roles have **zero `SELECT` privilege**; break-glass compliance access requires `(report_id OR warrant_ref) + dual-approver audit log`; nightly cron shreds rows at Day 180 when `legal_hold = false`.

### 4. Rich Avatar Studio & Transient Photo-to-Primitives AI Cartoonizer (Idea / Future)

- **Current Status (Untouched For Now):** `AvatarEditorSheet.vue` ("Avatar Studio") and `POST /api/profile/avatar` (`profile-photos` storage proxy) remain intentionally untouched for now while this direction is explored.
- **Richer Vector Primitives (`AvatarCustomConfig`):** Expand `packages/ui/src/utils/avatar.ts` and `CartoonAvatar.vue` with richer composable vector primitives (more hair styles, expressions, eyewear/glasses with independent colors, accessories, palettes, and optional Space status-adaptive cues/props as sketched in `demo-ideas/`).
- **Transient Photo-to-Primitives AI Cartoonizer:** Let a user optionally supply a selfie/photo and run a fast AI mapper that outputs **the exact same `AvatarCustomConfig` primitive schema** (not a baked raster image) so the user can immediately finish and tweak any trait inside Avatar Studio (e.g., changing glasses color, hair style, or palette) in real time.
- **Privacy & Zero-Photo Path (Rule L3):** Because the photo is only used transiently to infer vector primitives (never stored or shown to peers), this provides a clean path to eventually retire `profile-photos` uploads—eliminating photo moderation/CSAM risk while preserving an IRL visual clue in Spaces and Radar.

### 5. Recommended Staged Rollout

| Phase | Scope | Primary Package Targets | External Dependencies |
| :--- | :--- | :--- | :--- |
| **Milestone 1 (Done) · Portable Auth, Passkeys, Email & Client Decoupling** | Standard Postgres `public.users` + Better Auth (`emailOTP` + `@better-auth/passkey`), 35-domain allowlist + Gmail normalization + HMAC ban hash, optional Turnstile/hCaptcha, `EmailSenderPort` (Nodemailer SMTP + 5 templates), `RealtimeClientPort` adaptive polling (`/api/chats/poll`), `/api/profile/avatar` proxy, single-`.env` runtime resolver, zero `@supabase/*` in `app/`. | `@dropnote/contracts` (`auth`, `chats/poll`), `@dropnote/backend` (`kernel/email`, `identity`), `@dropnote/app-core`, `server/`, `app/`. | `better-auth`, `@better-auth/passkey`, `pg`, `nodemailer`, optional Cloudflare Turnstile / hCaptcha. |
| **Milestone 2A (Done) · Safety Backend, Quotas, Per-Side Leave & Passkey UX** | Zero-link text policy (`LINK_NOT_ALLOWED`), `modules/safety` (Report/Block/Unblock, 3-reporter auto-suspension, silent freeze), `DropAuthGate`, 4-reply Receiver quota (`STEP_UP_VERIFICATION_REQUIRED`), per-side soft chat deletion (`left_a_at`/`left_b_at`, `chat_left`), private custom titles (`/api/chats/rename`), and Passkey speed/progress UI. | `@dropnote/contracts` (`safety`, `chats`), `@dropnote/backend` (`safety`, `chats`, `notes`, `contacts`, `radar`, `identity`), `server/`, `app/`. | None (PostgreSQL + internal code only). |
| **Milestone 2B (Next) · Legal Pages, Consent UX & Helplines Drawer** | `/privacy` & `/terms`, versioned `consent_acceptances` + `403 CONSENT_REQUIRED` gate, Under-18 exit guard, and `"Do you need help?"` locale helpline drawer (`@dropnote/ui`). | `@dropnote/contracts`, `@dropnote/backend`, `@dropnote/ui` (`ConsentGateModal`, `SafetyHelpDrawer`), `app/` routes. | Legal review / entity placeholders. |
| **Milestone 3 · Admin / Moderation Portal & KMS Compliance Vault** | Self-hosted `admin()` `/admin` moderation queue (DSA reports, appeals, `banned_email_hashes`), pre-delivery toxicity/CSAM screening, append-only `AES-256-GCM` KMS `compliance_vault_events` + Day-180 purge cron, and role-gating `/print` (Admin / Marketing / Verified Hosts). | `@dropnote/backend` (`modules/identity`, `modules/safety`, `modules/compliance`), `server/api/admin/*`, `app/pages/admin/`, `app/pages/print.vue`. | KMS provider + Text Moderation API. |
| **Milestone 4 (Exploration) · Rich Avatar Studio & Space Presence Upgrade** | Expanded `AvatarCustomConfig` vector primitives, fast transient AI photo-to-primitives mapper (editable live in Avatar Studio, e.g., glasses color/traits), optional Space status-adaptive avatar cues, and eventual retirement of `profile-photos` storage. | `@dropnote/ui`, `@dropnote/contracts`, `app/components/matchbox/AvatarEditorSheet.vue`, `server/api/profile/`. | Lightweight vision/cartoonizer inference provider (optional). |

### Open Decisions for Milestone 2B
1. Finalize legal entity details, EU Art. 27 / representative placeholders, and `/privacy` + `/terms` copy from `demo-ideas/`.
2. Decide policy version identifiers and consent prompt copy for first-time Drop, Scan, Space Join, and Host Creation.
