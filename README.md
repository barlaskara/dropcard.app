# DropNote

**Privacy-first IRL icebreakers connecting hand-drawn DropCodes, on-screen QRs, AirNotes, shared venue Spaces, and local Radar.**

DropNote (`dropnote.ch`, powered by the Matchbox engine) is an offline-ready Progressive Web App (PWA) built with **Vue 3**, **Nuxt 4**, **Tailwind CSS v4**, **PostgreSQL** (`pg.Pool`), **S3-compatible Object Storage**, and the **DrawCode** OpenCV engine in a **Layered Vertical Split** npm workspace monorepo.

---

## Core Experiences

- **Drop a Note (`/`, `/drop/dropcode`, `/drop/qr`, `/drop/airnote`, `/scan`, `/n/[shortId]`):** Draw 4 corner markers (`○`/`■` + `3 ●`) with a doodle for multi-frame consensus (`>= 82%`) or create an on-screen Quick QR / Link with optional unified Location Lock (`useUserLocation` supporting GPS, OpenStreetMap address search, or interactive `map_pin`). Creating notes requires a verified account (`DropAuthGate`), while scanning and opening notes remains open & anonymous (with up to **4 free replies** before optional sign-in). Every Note includes a 6-digit backup `short_id` and opens a text-only chat (`30d` unclaimed window, `7d` pending archive, `30d` anonymous inactivity purge; registered users' joined chats and mutual Contacts are never auto-deleted).
- **AirNotes (`/airnotes`, `/drop/airnote`):** Asynchronous proximity-locked geo-notes (`25 m–1000 m` drop radius, `public` / `friends` / `private`, up to 90-day renewable expiry). Locked passersby see only distance, landmark hint, and drop zone on a light-mode Leaflet map; full text unlocks server-side only after stepping inside the radius (`75 m` bounded GPS accuracy grace), with proximity-verified votes and comments (`PROXIMITY_REQUIRED`), Walk Watch GPS alerts, configurable discovery radius (`5 km` default, `1–50 km`), interactive click-to-pin (`map_pin`) on `/airnotes` and `/drop/airnote`, and inline author editing for AirNotes and comments (`edited_at`).
- **Spaces 2.0 & Local Radar (`/radar`, `/spaces`, `/spaces/create`, `/join/[poolId]`, `/host`):** Physical QR + GPS geofenced check-ins with pause-on-exit/resume, shared client location context (`useUserLocation` + `LocationContextBar` with `> 250 m` low-accuracy desktop warnings and OSM search in `RadarFilterSheet`), bounded blind **Wave** matching (`Wave` quotas, paired match coupons, symmetric Space pause), a light-mode Leaflet nearby venue headcount map (`NearbySpacesMap` with `Verified Venue` badges), multi-promo offers, area-scoped Open Space feeds (`15 km` default via coarse `roundCoarseCoord`), and moderated text-only Space Feeds (`modules/space-feed`) with inline author editing for posts and comments (`edited_at`).
- **3-Plane Subdomain Split (`dropnote.ch` · `host.dropnote.ch` · `console.dropnote.ch`):** A single Nuxt 4 / Nitro server enforces isolated planes (`shared/plane.ts`, `plane-routing.global.ts`):
  - **Consumer (`dropnote.ch` / `localhost:3000`):** Social notes, AirNotes, chats, casual free `/host`, and Spaces.
  - **Business Host Portal (`host.dropnote.ch` / `host.localhost:3000`, `/portal`):** Dedicated email+password, Email OTP, and Passkey login (`dn-host`, business email validation, Turnstile/hCaptcha bot protection), organization profiles active immediately with admin-reviewed `Verified Venue` badges, multi-Space/offer management, feed moderation, and future paid tiers / external POS & ERP integrations.
  - **Admin Console (`console.dropnote.ch` / `console.localhost:3000`, `/console`):** Passwordless Email OTP + Passkey access restricted strictly to `DROPNOTE_ADMIN_EMAILS` (`dn-console`), reviewing host verification, Space feeds, AirNotes, safety reports, and immutable `admin_audit_logs`.
- **Guides & On-Screen QR Policy (`/about`, `/drop/qr`, `/scan`, `/settings`, Profile QR):** Chat and contact QRs are intended strictly for **on-screen** sharing (like WhatsApp QR without exposing phone numbers) to prevent physical QR phishing, while hand-drawn DropCodes are used on paper. `/about` explains how DropNote works, blank vs. drawn cards, and age/safety rules.
- **Mobile-First Chat (`/chat/[chatId]` & `/chats`):** Uses `interactive-widget=resizes-content` + `visualViewport` / `screen.orientation` tracking so only message history scrolls while `BottomNav.vue` auto-hides, paired with an optimistic retry outbox, synchronous zero-link text-only enforcement (`LINK_NOT_ALLOWED`), WhatsApp-style retention (`7d` pending archive / `30d` anonymous inactivity purge, mutual Contacts & registered joined chats exempt), message edit/delete, batch archive/leave, IndexedDB chat cache (`dropnote-chat-cache` v1), per-side soft chat deletion (`"Left chat"` live read-only notice), private per-user custom chat/contact titles (`/api/chats/rename`), and visibility-aware adaptive polling (`RealtimeClientPort` + `POST /api/chats/poll`).
- **Mini Tarot Print Kit (`/print`):** A4 PDF (`jsPDF`) and browser print sheets for **`45 × 75 mm`** hand-drawn DropCode cards (`12` per duplex sheet with symmetric `9 mm` / `28 mm` margins and crop marks, or `6` `90 × 75 mm` foldable strips) plus an editable A4 App Flyer. Zero pre-printed Note QR cards.
- **Portable Auth, Passkeys, Anti-Abuse & Account Lifecycle (`/auth`, `/profile`, `/profile/account`, `/settings`):** Passwordless Better Auth Email OTP (41-domain personal allowlist + hard disposable-email block) + 1-Tap WebAuthn Passkeys with staged progress UI, Wi-Fi-safe device-scoped disposable abuse blocking (`TRUST_PROXY` 15m IP cooldown after 3+ strikes), silent `ECDSA P-256` WebCrypto session (`HttpOnly` `mb_device` cookie, up to 5 synced devices), multi-plane CSRF middleware (`server/middleware/csrf.ts`), server-backed reporting/blocking with 3-reporter auto-suspension (`modules/safety`), provider-independent PostgreSQL RLS/RPC lockdown (`db/migrations/` `01`–`07`, two-role `dropnote_app` vs `MIGRATION_DATABASE_URL`), and signed-in / signed-out data deletion.
- **Installed PWA, VAPID Web Push & Offline Cache (`public/sw-push.js` `v7`):** Standalone-aware idle cache warming (`OPENCV_CACHE` + core consumer routes respecting `saveData`), restart-safe chunk purging, IndexedDB chat cache (`dropnote-chat-cache` v1) with quota-aware fallback, iOS 16.4+ / Android VAPID Web Push + `notificationclick` SPA ACK + OS tray auto-clear + App Badge sync, and sanitized user errors via `ApiClientError`.

---

## Layered Vertical Split Workspace Architecture

```text
app/       Nuxt 4 frontend adapter (27 pages, app/components/*, app/features/*, app/adapters/web/*)
server/    Nitro API adapter (111+ route files in server/api/*, container.ts, plane-auth.ts, db.ts, storage.ts)
shared/    Shared UI-free helpers (plane.ts, re-exports via @dropnote/ui/{tokens,avatar})
db/        Provider-independent PostgreSQL migrations (db/migrations/ 01–07, 40 tables, 7 RPCs)
packages/
├── contracts/    @dropnote/contracts    — Zod schemas, safety/email policies, OpenAPI 3.1 (docs/openapi.json, 109 paths)
├── app-core/     @dropnote/app-core     — Typed API client SDK & storage/cache ports
├── backend/      @dropnote/backend      — 13 vertical slices + kernel/{storage,email,PresenceRepository}
├── ui/           @dropnote/ui           — Pure Vue 3 primitives/widgets, tokens & avatar utils
├── vision-core/  @dropnote/vision-core  — Pure CV marker detector, warper & matcher
└── vision-web/   @dropnote/vision-web   — Browser QR decoding, image & audio helpers
```

ESLint `no-restricted-imports` rules in [eslint.config.js](./eslint.config.js) strictly enforce layer boundaries across all 6 workspaces.

---

## Current State & Remaining Tasks

- **Completed (Current Baseline):** Milestones 1 & 2A (Portable Auth/Passkeys/Email, Safety Backend, 4-Reply Quota, Per-Side Leave/Rename), Spaces 2.0 (QR+GPS check-in, Wave, Space Feed, Map, Multi-Promo Offers), Auth/Email Hardening, AirNotes + Dedicated `/drop/airnote` Page + Configurable Light-Mode Leaflet Tile API Key Support, 3-Plane Subdomain Split (`/portal` Host Portal & `/console` Admin Console), Unified Location Service & Content Editing, Chat Lifecycle/IDB Cache/Push-Click Hardening (`sw-push.js` `v7`), and **Portable PostgreSQL + S3 Cutover & Two-Role Hardening** (`db/migrations/` `01`–`07`, `pg.Pool`, SigV4 S3 object storage, `dropnote_app` + `15s`/`5s`/`30s` timeouts vs `MIGRATION_DATABASE_URL`, `app_migrations` checksums, zero Supabase runtime dependencies).
- **Remaining Tasks (Prioritized):**
  1. **Legal Pages, Versioned 18+ Consent Gate & Helplines Drawer (Milestone 2B):** `/privacy`, `/terms`, `consent_acceptances` (`403 CONSENT_REQUIRED`), Under-18 immediate exit guard, and `"Do you need help?"` locale `tel:` helpline drawer (`@dropnote/ui`).
  2. **Spaces Phase 4 Mini-Games:** Ephemeral icebreaker mini-games inside checked-in Spaces.
  3. **Host Portal Monetization, Print Kit Gating & Integrations:** Subscription tiers on `host.dropnote.ch`, external POS/ERP integrations, paired-perk decks, and role-gating `/print` for Admins / Marketing / Verified Hosts.
  4. **Compliance & Moderation Scale:** Pre-delivery multilingual toxicity/CSAM/under-18 screening, daily Dropper/Chat strike limits, 180-day KMS (`AES-256-GCM`) `compliance_vault_events` + break-glass audit + Day-180 auto-shred cron, and appeals workflow in `/console`.
  5. **Notification & PWA Refactor:** Modularize `useNotifications.ts` / `usePushNotifications.ts` (`docs/PWA_AND_NOTIFICATIONS_SKILL.md`), cross-device `chat_read` sync, foreground push suppression, 90-day `push_subscriptions` pruning, and Nitro SSE/WebSocket evaluation.
  6. **Future Exploration — Rich Avatar Studio:** Expand `AvatarCustomConfig` vector primitives + transient AI photo-to-primitives mapper (retiring `profile-photos` uploads later; existing `AvatarEditorSheet.vue` remains untouched for now).

---

## Documentation & Skills

- **[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)**: Full Layered Vertical Split architecture, workspace dependency graph, 3-plane subdomain design, map tile configuration, Print Kit geometry/QR rules, current state, and full remaining roadmap.
- **[docs/PORTABLE_AUTH_AND_EMAIL.md](./docs/PORTABLE_AUTH_AND_EMAIL.md)**: Deep-dive on Better Auth across Consumer/Host/Console planes, WebAuthn Passkeys, Nodemailer `EmailSenderPort`, Turnstile/hCaptcha (including Host Portal hostnames), Wi-Fi-safe abuse blocking, `DROPNOTE_ADMIN_EMAILS`, and local subdomain testing.
- **[docs/SKILL.md](./docs/SKILL.md)**: AI Agent operational runbook with exact ESLint import boundaries, Nitro subpath rules, identity/safety/Spaces/AirNotes/map invariants, current state, remaining tasks, and verification checklists.
- **[docs/DATABASE_MIGRATION_GUIDE.md](./docs/DATABASE_MIGRATION_GUIDE.md)**: Portable PostgreSQL + S3 migration guide, two-role security setup, scheduled purge, off-provider backup, and scaling guidelines.
- **[docs/PWA_AND_NOTIFICATIONS_SKILL.md](./docs/PWA_AND_NOTIFICATIONS_SKILL.md)**: Deep-dive runbook for in-app notifications, VAPID Web Push (Android/FCM & iOS/APNs), `sw-push.js` `v7` PWA caching, and notification state modularization.
- **[docs/openapi.json](./docs/openapi.json)**: Generated OpenAPI 3.1.0 specification covering all 109 documented API paths.
- **[demo-ideas/](./demo-ideas/)**: Upstream strategic, legal, compliance, and feature exploration drafts.
- **[db/README.md](./db/README.md)**: Provider-independent PostgreSQL migrations (`01`–`07`), RLS lockdown, and authoring rules.

---

## Development & Scripts

Requires Node.js and npm.

```sh
npm install
npm run dev              # Start Nuxt 4 dev server + Nitro API on port 3000
npm run test               # Run Vitest unit & contract suites (44 files, 207 tests)
npm run typecheck          # Run vue-tsc --noEmit across app/, server/, shared/
npm run verify:packages    # Standalone tsc / vue-tsc --noEmit across all 6 workspaces
npm run lint               # ESLint across app/, server/, shared/, packages/
npm run openapi:generate   # Regenerate docs/openapi.json from @dropnote/contracts
npm run db:migrate         # Apply pending db/migrations/*.sql via MIGRATION_DATABASE_URL
npm run db:check           # Verify schema, RLS, checksums, hardened dropnote_app, timeouts & env hygiene
npm run db:backup          # Timestamped read-only pg_dump -> db-backups/
npm run db:migrate-avatars # Migrate legacy Supabase avatar URLs into S3 object storage
npm run build              # Production Nuxt + Nitro build
npm run start              # Serve production build (.output/server/index.mjs) on port 3000
```
