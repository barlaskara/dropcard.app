# DropNote Architecture, Strategy & Roadmap Guide

**Domain:** `dropnote.ch` · **Stack:** Nuxt 4 + Vue 3 + Nitro + Tailwind CSS v4 + PostgreSQL (`pg` + Supabase adapters) + OpenCV.js  
**Last Updated:** 2026-11-30 *(Post Governance Milestone 1: Portable Better Auth + Passkeys, Nodemailer SMTP, Adaptive Nitro Polling & Zero Browser-to-Supabase Calls)*

This document captures:
1. **Current Architecture** — the Layered Vertical Split workspace layout, structural boundaries, Portable Auth/Passkeys/Email ([docs/PORTABLE_AUTH_AND_EMAIL.md](./PORTABLE_AUTH_AND_EMAIL.md)), Print Kit, `/about` & on-screen QR safety rules, and verified product systems.
2. **Open Topics & Planned Features** — governance/compliance requirements and the staged safety roadmap (legal pages & versioned 18+ consent gate, strictly text-only zero-link filtering, report/blocking, phone verification/receiver sandbox, and dual retention) so any new session can resume seamlessly.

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
           │  Pure Vue 3 widgets │   │  app-core   │   │  8 Vertical Slices│
           │  & theme tokens     │   │  API client │   │  + Kernel Ports   │
           └──────────┬──────────┘   │  & storage  │   └─────────┬─────────┘
                      │              └──────┬──────┘             │
                      │                     │                    │
                      └──────────┬──────────┴──────────┬─────────┘
                                 ▼                     ▼
                     ┌───────────────────────┐  ┌──────────────────────────┐
                     │  @dropnote/contracts  │  │  @dropnote/vision-core   │
                     │  Zod schemas, DTOs &  │  │  Pure CV marker & bitmap │
                     │  OpenAPI 3.1 (47 APIs)│  │  matching (no DOM)       │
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
| **`@dropnote/contracts`** | `packages/contracts/src/` | Zod request/response schemas & TypeScript DTOs across `auth` (`emailPolicy` 35-domain allowlist, session/passkey/config), `chats` (incl. `poll`), `common`, `contacts`, `identity`, `location`, `notes`, `notifications` (`/api/health`, `/api/push/*`), `profile` (`avatar`), `radar`, plus OpenAPI 3.1.0 generator (`buildOpenApiDocument()` → `docs/openapi.json` covering **47 endpoints**). | Pure TypeScript + `zod` only. |
| **`@dropnote/app-core`** | `packages/app-core/src/` | Platform-agnostic typed `createApiClient` (100% endpoint coverage across `auth`, `notes`, `chats` + `poll`, `contacts`, `radar`, `identity`, `profile`, `location`, `push`, `health`), storage ports (`StoragePort`), and offline chat snapshot/message cache helpers. | `@dropnote/contracts` only (no Vue, Nuxt, or backend). |
| **`@dropnote/backend`** | `packages/backend/src/` | Composition root (`composition/`), shared kernel/ports (`kernel/`, including `PresenceRepository` isolating `devices.label` and portable `kernel/email/` `EmailSenderPort` + `NodemailerEmailAdapter` + `ConsoleEmailAdapter` + 5 HTML templates), and **8 backend vertical slices** (`modules/chats`, `contacts`, `identity` w/ Better Auth + Passkeys + `EmailHmac`, `location`, `notes`, `notifications`, `profile`, `radar`). **Note:** `shared/supabase/mock-db.ts` is permanently retired. | `@dropnote/contracts`, `@dropnote/vision-core`, `@supabase/*`, `better-auth`, `@better-auth/passkey`, `pg`, `nodemailer`, Node primitives (no `h3`, `nitropack`, `nuxt`, `vue`, `@dropnote/ui`). |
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
  - **Thin Nuxt Wrappers (`app/components/`):** Wrap `@dropnote/ui` widgets (e.g., `BottomNav.vue`, `CountdownBadge.vue`, `auth/CaptchaWidget.vue`, `matchbox/AppShell.vue`, `matchbox/CartoonAvatar.vue`, `matchbox/OfflineFallbackCard.vue`, `matchbox/QRCodeView.vue`) with zero direct Supabase imports (`app/utils/supabase.ts` and `app/utils/previewAuthStorage.ts` are deleted; `app/components/drawcode/DropGuideBanner.vue` is intentionally retained).
  - **Routes (`app/pages/`):** `/`, `/about`, `/auth` (Passkey 1-Tap + Trusted Email OTP + Mandatory-with-Escape-Hatch Passkey enrollment), `/chats`, `/chat/[chatId]`, `/debug` (`noindex, nofollow`), `/drop/dropcode`, `/drop/qr`, `/host`, `/join/[poolId]`, `/n/[shortId]`, `/offline`, `/print`, `/profile/*`, `/radar`, `/scan`, `/settings`, `/spaces/*`.
- **Nitro Server (`server/`):**
  - Thin H3 endpoints in `server/api/*` (including `/api/auth/[...all]`, `/api/auth/session`, `/api/auth/config`, `/api/chats/poll`, `/api/profile/avatar`) delegating to the backend container built in `server/utils/container.ts`.
  - `server/middleware/csrf.ts` enforces same-origin checks (`Sec-Fetch-Site`, `Origin`/`Referer`) on cookie-authenticated API mutations (`mb_device` and Better Auth cookies).
  - Core server utilities: `auth.ts` (Better Auth `requireAuth` / `getOptionalAuth`), `better-auth.ts`, `db.ts` (`pg.Pool`), `email.ts`, `runtime-env.ts` (single-`.env` localhost/production mode + Turnstile hostnames), `realtime.ts` (`__tests__/realtime.test.ts`), `push.ts` (strict VAPID config, payload clamping, stale token pruning), `device-session.ts`, `device-consolidation.ts`, `identity.ts`, `contacts.ts`, `spaces.ts`, `cleanup.ts`, `validate.ts`, and `server-utils.ts` (`isSafePostgrestValue` only).
- **Shared Cross-Boundary Helpers (`shared/`):**
  - Minimal non-UI exports consumed by Nuxt/Nitro: `shared/identity/avatar.ts` re-exports from `@dropnote/ui/avatar` (not `@dropnote/ui`), keeping Nitro server builds decoupled from `.vue` SFC barrels. `shared/matchbox/types.ts` consumes `@dropnote/ui/tokens`.

### 4. Key Enforced Structural Rules

1. **ESLint Package Boundaries (`eslint.config.js`):** Strict `no-restricted-imports` rules enforce acyclic dependencies across all 6 workspaces plus `@typescript-eslint/no-unused-vars` errors inside `packages/**`.
2. **Subpath Isolation for `@dropnote/ui`:** Any code reachable by Nitro (`shared/`, `server/`, `nuxt.config.ts`) must import non-SFC utilities from `@dropnote/ui/tokens` or `@dropnote/ui/avatar`, never the main `@dropnote/ui` barrel, so Rollup/Nitro does not traverse `.vue` files.
3. **Zero Direct Supabase in Client App (`eslint.config.js`):** Feature callers in `app/` invoke `apiClient.*` or `authClient.*` exclusively; `apiGet`/`apiPost` appear only in `app/utils/api.ts` and `app/adapters/web/apiClient.ts`; `@supabase/*` and `~/utils/supabase` are forbidden anywhere in `app/**/*.{ts,vue}`.
4. **Standalone Package Typechecking:** Every workspace has its own `tsconfig.json` (`noEmit`, `allowImportingTsExtensions`) verified via `npm run verify:packages`.
5. **Contract-First OpenAPI 3.1:** `npm run openapi:generate` (`scripts/generate-openapi.mjs`) emits `docs/openapi.json` directly from `@dropnote/contracts` Zod schemas.

### 5. Implemented Core Systems & Security Choices

- **Portable Auth, Anti-Abuse Email OTP, Passkeys & Multi-Device Lifecycle (Migration `08`):** Passwordless Better Auth (`emailOTP` hashed 6-digit codes + `@better-auth/passkey` `rpID` anchored to `dropnote.ch` / `localhost` in dev) runs on standard PostgreSQL `public.users` + `user_passkeys` + `banned_email_hashes`, enforcing the 35-domain DACH/international email allowlist, alias/dot normalization, `HMAC-SHA256` permanent ban checks, optional Cloudflare Turnstile / hCaptcha, and portable Nodemailer SMTP / Console email templates alongside zero-account `ECDSA P-256` (`mb_device`) device identity (up to **`5` active devices** `< 30d`, lossless `migrateDevicesIntoTarget()`, independent signed-in vs. signed-out deletion). See [docs/PORTABLE_AUTH_AND_EMAIL.md](./PORTABLE_AUTH_AND_EMAIL.md).
- **Supabase Schema Lockdown, Indexes & Atomic RPCs (Migrations `05`–`08`):** PostgREST grants are revoked across public & auth tables so all mutations and peer reads flow through Nitro (`pg.Pool` / `service_role`); `profile-photos` uploads are proxied via `POST /api/profile/avatar` (`5 MB`, `image/{jpeg,png,webp}`). Critical updates use atomic RPCs (`increment_qr_claims_atomic`, `toggle_chat_keep_atomic`, `redeem_space_offer_atomic`, `list_chat_summaries`, `migrate_devices_into_target_atomic`, `cleanup_expired_anonymous_devices`, `purge_expired_data`).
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

### 0. Milestone Status (`PORTABLE_AUTH_AND_EMAIL.md` Completed · Safety Next)
- **Completed (Milestone 1):** Browser calls are 100% decoupled from Supabase (Better Auth + Passkeys on standard PostgreSQL `public.users`, Nodemailer `EmailSenderPort`, Turnstile/hCaptcha bot guard, `/api/profile/avatar` upload proxy, and `RealtimeClientPort` adaptive Nitro polling via `POST /api/chats/poll`).
- **Next Up (Milestone 2):** Legal pages (`/privacy`, `/terms`), versioned 18+ Consent Gate (`403 CONSENT_REQUIRED`), strictly text-only / zero-link enforcement (`LINK_NOT_ALLOWED` + under-18 disclosure blocker), and server-backed Report / Block / Leave + `"Do you need help?"` drawer.

Detailed strategic, legal, business, and compliance drafts live in `demo-ideas/dropnote-governance-and-strategy/` (`01-legal-and-governance-framework.md` through `04-privacy-policy-and-terms.md`). Below is the engineering synthesis and implementation plan aligned to our workspace packages.

### 1. Governance & Global Compliance Baseline

- **Global High-Water Mark Strategy:** Design once to satisfy **EU (GDPR, DSA, ePrivacy)**, **Germany (DDG, BDSG, JMStV)**, and **Switzerland (revDSG/FADP)** as the strict baseline, layered globally with **US (CCPA/CPRA "Do Not Sell/Share", Sec. 230, COPPA, NCMEC `18 U.S.C. § 2258A`)**, **Turkey (KVKK, Law No. 5651)**, **Middle East (UAE/Saudi PDPL & cybercrime)**, and **Asia-Pacific (SG PDPA, JP APPI, KR PIPA, India DPDP Act 2023)**.
- **Strictly 18+ Positioning (without "adult content" branding):** Hosting Spaces (especially cafés, festivals, libraries) restricts placement/participation to adults 18 years and older (e.g., adult library sections only—never schools/youth zones).
- **Zero-Sale / Zero-Ad-Tracking Guarantee:** Private notes, chats, and coarse locations are never sold or used for behavioral ad profiling; regional compliance routes privacy/safety intake (`privacy@dropnote.ch`, `safety@dropnote.ch`).

### 2. Age Requirement & One-Time Versioned Consent Gate

- **Data Model (`consent_acceptances`):** Track `{ id, subject_or_anon_token, terms_version, privacy_version, confirmed_18_plus: true, accepted_at, context: "drop" | "scan" | "space_join" | "host_create", space_id?, region_code? }` alongside local versioned flag (e.g., `dropnote.consent_v=2026-11-v1`).
- **One-Time Tick Flow:**
  - Checked before first Drop, first Scan/Reply, joining a Space (`/spaces` or `/join/:poolId`), or creating a Host Space (`403 CONSENT_REQUIRED` server-side if missing/outdated).
  - Presents a calm **Short Just-in-Time Notice** (zero obligation to scan/reply; age 18+ confirmation; text-only/no-links/no-media rule; Space visibility notice when joining; `48h` UX purge vs. `6-month` encrypted safety retention) + links to full **`/privacy`** and **`/terms`** sheets + single versioned acceptance checkbox.
  - Never re-prompts once accepted for that policy version (zero repeat friction). Joining a Space still shows a compact 1-line live visibility notice (*"Members in [Space Name] see your alias and short text caption until you leave"*).
- **Immediate Under-18 Exit Guard:** Clear action (*"I am under 18 — Leave Now"*) that wipes local consent/sandbox tokens, disconnects active sessions on the device, and locks into a static exit screen with local helpline numbers.
- **Host Space Compliance Gate:** Creating a Space in Host Mode requires confirmed `18+` adult-venue placement compliance.

### 3. Phone Number Verification, Passkeys & Asymmetric Receiver Sandbox

DropNote pairs **peer-blind accountability** (strangers never see your phone number or real name, only generated `ephemeral_alias` + abstract avatar) with **asymmetric friction**:

#### A. Dropper & Host Verification (Verified Mobile SIM, Zero Selfies, No Passwords)
1. **Pre-SMS VoIP & Disposable Number Filter (`$0` SMS wasted before OTP):**
   - On E.164 input, execute a **Carrier / Line-Type Lookup** (e.g., Prelude Watch / Telnyx Number Lookup / Twilio Lookup v2) *before* sending any OTP.
   - Allow standard cellular **`mobile`** SIMs only; reject `voip`, `non_fixed_voip`, `virtual`, `toll_free`, `landline`, and known disposable SMS denylists immediately.
   - Guard against SMS pumping with Cloudflare Turnstile + IP/subnet rate limits.
2. **Cascading Phone OTP & Privacy Partitioning:**
   - Send 6-digit OTP via lowest-cost verified route (WhatsApp Cloud API / Telegram Gateway where available → SMS fallback via Prelude / Telnyx / Vonage).
   - Store `phone_hmac = HMAC_SHA256(pepper, normalized_e164_phone)` inside `verified_subjects`; never expose raw phone numbers to Space/Chat endpoints or peers.
3. **Zero-Cost Multi-Device Re-Login (WebAuthn Passkeys + Recovery Email OTP):**
   - Immediately post-phone-OTP, prompt to bind passwordless credentials to the same `verified_subjects.id`:
     - **Primary — Passkey (WebAuthn):** Biometric/device sync across same-ecosystem devices at `$0` repeat SMS cost.
     - **Secondary — Optional Recovery Email OTP:** Cross-ecosystem login (e.g., iPhone ↔ Linux/Windows) via low-cost email OTP. Recovery email can **only** be linked *after* phone verification and can never bypass a `phone_hmac` ban.
   - **No traditional passwords:** Prevents credential stuffing and costly SMS password resets.

#### B. Frictionless Anonymous Receiver Sandbox (`2–4` Replies)
1. **Consent-First Note Preview (Zero Spam):** Receiver reads the single Dropper note first. Sender **cannot** send a second message until the Receiver chooses to reply.
2. **Scoped Capability Token (`receiver_sandbox_token`):** On first reply, server issues a signed HTTP-only token bound to `{ chat_id, anon_device_token, ip_prefix_hash, reply_quota_max: 3 }` (configurable `2–4`).
3. **Deterministic Quota Enforcement:** Replies `1..3` succeed seamlessly without an account or phone prompt. Reply `#4`, tapping **Keep Permanently**, or trying to **Drop / Host** returns **`403 STEP_UP_VERIFICATION_REQUIRED`**, opening an inline **Verification Drawer** that preserves the typed draft message until phone OTP completes.

### 4. Pre-Delivery Text-Only Moderation, Safety Drawer & Dual Retention

1. **Platform-Wide Strict `text/plain` + Zero-URL Blocker:**
   - Synchronously reject any URL/domain/shortlink/obfuscated link (`http://`, `https://`, `www.`, `.ch/.com/t.me`, IP links, `[text](url)`, `example[.]com`) on **all** notes, Space titles/blurbs/offers/captions, and chat messages (both 48h and Kept chats), returning structured validation error **`LINK_NOT_ALLOWED`**.
   - Keep zero media upload buckets/endpoints for notes/chats/Space profiles; block off-platform handle-luring inside unverified receiver reply windows.
   - Add automated pre-delivery multilingual toxicity/threat/CSAM-risk screening + per-subject Drop/Chat rate limits & strike tracking.
2. **Persistent `"Do you need help?"` Drawer:**
   - Available in Note preview, Chat header, and Radar/Spaces with 4 immediate actions:
     1. **Leave / Drop Chat** (`POST /api/chats/:id/leave` — revokes sandbox/membership immediately).
     2. **Report & Block** (`POST /api/reports` — DSA Art. 16 categories, freezes chat, blocks actor, sets `legal_hold = true` on vault records).
     3. **Under-18 Immediate Exit**.
     4. **Call Help (`tel:`):** First-party locale-aware emergency & crisis helplines (EU/CH/DE/US/TR/UAE/KSA/APAC selector).
3. **Dual Data Retention (`48h` Active vs. `180-Day` KMS Compliance Vault):**
   - **Active Operational DB (`0–48h`):** Unkept notes/chats expire at 48h and hard-delete from operational UI & tables (`chats`, `messages`, `qr_codes`).
   - **Isolated Compliance Vault (`Day 0–180`):** Append-only `compliance_vault_events` schema using monthly-rotated KMS envelope encryption (`AES-256-GCM`) storing `{ event_id, chat_id_hash, qr_short_id, actor_subject_hmac, ciphertext_blob (excludes pinpoint GPS), retention_expires_at, legal_hold, hold_reason }`. Operational web/app roles have **zero `SELECT` privilege**; break-glass compliance access requires `(report_id OR warrant_ref) + dual-approver audit log`; nightly cron shreds rows at Day 180 when `legal_hold = false`.

### 5. Recommended Staged Rollout

| Phase | Scope | Primary Package Targets | External Dependencies |
| :--- | :--- | :--- | :--- |
| **Milestone 1 (Done) · Portable Auth, Passkeys, Email & Client Decoupling** | Standard Postgres `public.users` + Better Auth (`emailOTP` + `@better-auth/passkey`), 35-domain allowlist + Gmail normalization + HMAC ban hash, optional Turnstile/hCaptcha, `EmailSenderPort` (Nodemailer SMTP + 5 templates), `RealtimeClientPort` adaptive polling (`/api/chats/poll`), `/api/profile/avatar` proxy, single-`.env` runtime resolver, zero `@supabase/*` in `app/`. | `@dropnote/contracts` (`auth`, `chats/poll`), `@dropnote/backend` (`kernel/email`, `identity`), `@dropnote/app-core`, `server/`, `app/`. | `better-auth`, `@better-auth/passkey`, `pg`, `nodemailer`, optional Cloudflare Turnstile / hCaptcha. |
| **Milestone 2 (Next) · Core Safety, Consent UX & Zero-Link Pipeline** | Versioned `consent_acceptances` + `403 CONSENT_REQUIRED` gate, `/privacy` & `/terms`, persistent `"Do you need help?"` drawer (`leave`, `report`, under-18 exit, helplines), synchronous zero-URL + text-only + under-18 disclosure validator (`LINK_NOT_ALLOWED`). | `@dropnote/contracts` (`safety`), `@dropnote/backend` (`modules/safety`), `@dropnote/ui` (`ConsentGateModal`, `SafetyHelpDrawer`), `app/` routes. | None (PostgreSQL + internal code only). |
| **Milestone 3 · Admin / Moderation Portal & Phone Step-Up (Optional)** | Self-hosted `admin()` `/admin` UI (users, permanent `banned_email_hashes`, DSA report queue, DB email template editor), plus optional Pre-SMS VoIP/carrier lookup + `receiver_sandbox_token` 3-reply quota. | `@dropnote/contracts` (`identity`), `@dropnote/backend` (`modules/identity`, `modules/chats`), `server/api/admin/*`, `app/pages/admin/`. | Optional Carrier Lookup + SMS/WhatsApp OTP vendor. |
| **Milestone 4 · AI Moderation, 180d KMS Vault & Admin Print Kit** | Pre-delivery multilingual toxicity/CSAM filter, append-only AES-256-GCM KMS `compliance_vault_events` + break-glass audit tool + Day-180 purge cron, regional compliance pods, and role-gating `/print` (Admin / Marketing / Verified Hosts) + Space perk redemption card integrations. | `@dropnote/backend` (`modules/compliance`, `modules/safety`), `server/` cron/admin routes, `app/pages/print.vue`. | KMS provider (AWS/GCP/Vault) + Text Moderation API + legal counsel sign-off on `[BRACKETED PLACEHOLDERS]`. |

### Open Decisions for Phase 2 Start
1. Confirm OTP + Pre-SMS VoIP lookup vendor (`Prelude` vs. `Telnyx` vs. `Twilio Lookup v2`).
2. Confirm whether `403 STEP_UP_VERIFICATION_REQUIRED` triggers strictly at Receiver reply **#4** (default **`3` free text replies**) and daily Dropper note limits (`3` active unaccepted / `10` per day).
3. Finalize legal entity details, EU Art. 27 / Turkey representative placeholders, and `/privacy` + `/terms` routes from `demo-ideas/dropnote-governance-and-strategy/04-privacy-policy-and-terms.md`.
