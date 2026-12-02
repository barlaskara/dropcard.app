# DropNote

**Privacy-first IRL icebreakers connecting hand-drawn DropCodes, on-screen QRs, shared venue Spaces, and local Radar.**

DropNote (`dropnote.ch`, powered by the Matchbox engine) is an offline-ready Progressive Web App (PWA) built with **Vue 3**, **Nuxt 4**, **Tailwind CSS v4**, **Supabase**, and the **DrawCode** OpenCV engine in a **Layered Vertical Split** npm workspace monorepo.

---

## Core Experiences

- **Drop a Note (`/`, `/drop/dropcode`, `/drop/qr`, `/scan`, `/n/[shortId]`):** Draw 4 corner markers (`○`/`■` + `3 ●`) with a doodle for multi-frame consensus (`>= 82%`) or create an on-screen Quick QR / Link with optional coarse GPS / OpenStreetMap Location Lock. Creating notes requires a verified account (`DropAuthGate`), while scanning and opening notes remains open & anonymous (with up to **4 free replies** before optional sign-in). Every Note includes a 6-digit backup `short_id` and opens a 48-hour text-only chat (or permanent Contact via mutual verified Keep).
- **Guides & On-Screen QR Policy (`/about`, `/drop/qr`, `/scan`, `/settings`, Profile QR):** Chat and contact QRs are intended strictly for **on-screen** sharing (like WhatsApp QR without exposing phone numbers) to prevent physical QR phishing, while hand-drawn DropCodes are used on paper. `/about` explains how DropNote works, blank vs. drawn cards, and age/safety rules.
- **Mobile-First Chat (`/chat/[chatId]` & `/chats`):** Uses `interactive-widget=resizes-content` + `visualViewport` / `screen.orientation` tracking so only message history scrolls while `BottomNav.vue` auto-hides, paired with an optimistic retry outbox, synchronous zero-link text-only enforcement (`LINK_NOT_ALLOWED`), 48-hour expiry guard, per-side soft chat deletion (showing a live `"Left chat"` notice + read-only history to the remaining person until they delete or expire), private per-user custom chat/contact titles (`/api/chats/rename`), and server-driven private Realtime Broadcast / adaptive polling (`server/utils/realtime.ts`).
- **Local Radar & Hosted Spaces (`/radar`, `/spaces`, `/spaces/create`, `/join/[poolId]`, `/host`):** Live room check-ins via QR posters, bounded blind Hi/DM quotas, symmetric Space pause, paired match coupons, server-backed block filtering, and direct per-Space linking into Print Kit.
- **Mini Tarot Print Kit (`/print`):** A4 PDF (`jsPDF`) and browser print sheets for **`45 × 75 mm`** hand-drawn DropCode cards (`12` per duplex sheet with symmetric `9 mm` / `28 mm` margins and crop marks, or `6` `90 × 75 mm` foldable strips) plus an editable A4 App Flyer. Zero pre-printed Note QR cards.
- **Portable Auth, Passkeys, Safety & Account Lifecycle (`/auth`, `/profile`, `/profile/account`, `/settings`):** Passwordless Better Auth Email OTP (35-domain personal allowlist + hard disposable-email block) + 1-Tap WebAuthn Passkeys with staged progress UI, silent `ECDSA P-256` WebCrypto session (`HttpOnly` `mb_device` cookie) paired with up to 5 synced devices, same-origin CSRF middleware (`server/middleware/csrf.ts`), server-backed reporting/blocking with 3-reporter auto-suspension & silent chat freeze (`modules/safety`), PostgreSQL RLS/RPC lockdown (Migrations `01`–`10`), per-device sign-out rotation, and signed-in / signed-out data deletion.
- **Installed PWA, VAPID Web Push & Offline Cache (`public/sw-push.js` `v5`):** Standalone-aware idle cache warming (`OPENCV_CACHE` + core routes respecting `saveData`), restart-safe chunk purging, quota-aware offline chat cache eviction, iOS 16.4+ / Android VAPID Web Push + App Badge sync, and sanitized user errors via `ApiClientError`.

---

## Layered Vertical Split Workspace Architecture

```text
app/       Nuxt 4 frontend adapter (pages, components, app/features/*, app/adapters/web/*)
server/    Nitro API adapter (53 routes in server/api/*, container.ts)
shared/    Shared UI-free helpers (re-exports tokens/avatar via @dropnote/ui/{tokens,avatar})
packages/
├── contracts/    @dropnote/contracts    — Zod schemas, safety/email policies, OpenAPI 3.1 (docs/openapi.json)
├── app-core/     @dropnote/app-core     — Typed API client SDK & storage/cache ports
├── backend/      @dropnote/backend      — 9 vertical slices (incl. safety) + kernel/PresenceRepository
├── ui/           @dropnote/ui           — Pure Vue 3 primitives/widgets, tokens & avatar utils
├── vision-core/  @dropnote/vision-core  — Pure CV marker detector, warper & matcher
└── vision-web/   @dropnote/vision-web   — Browser QR decoding, image & audio helpers
```

ESLint `no-restricted-imports` rules in [eslint.config.js](./eslint.config.js) strictly enforce layer boundaries across all 6 workspaces.

---

## Documentation & Open Roadmap

- **[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)**: Full Layered Vertical Split architecture, workspace dependency graph, Print Kit geometry/QR rules, implemented safety/quota/per-side-leave/Passkey systems, and **Open Topics / Planned Roadmap** (Legal pages & Versioned 18+ Consent Gate, `"Do you need help?"` helplines drawer, Admin Moderation Portal, 180-day KMS Compliance Vault, and Rich Avatar Studio (Photo-to-Primitives)).
- **[docs/PORTABLE_AUTH_AND_EMAIL.md](./docs/PORTABLE_AUTH_AND_EMAIL.md)**: Deep-dive on Better Auth Email OTP + WebAuthn Passkeys (incl. Passkey latency optimization & progress UI), Nodemailer `EmailSenderPort`, optional Turnstile/hCaptcha, and adaptive `RealtimeClientPort` polling.
- **[docs/SKILL.md](./docs/SKILL.md)**: AI Agent operational runbook with exact ESLint import boundaries, Nitro subpath rules, identity/safety/quota invariants, vision & Print Kit constants, and verification checklists.
- **[docs/PWA_AND_NOTIFICATIONS_SKILL.md](./docs/PWA_AND_NOTIFICATIONS_SKILL.md)**: Deep-dive runbook for in-app notifications, VAPID Web Push (Android/FCM & iOS/APNs), `sw-push.js` `v5` PWA caching, and subscription state transitions.
- **[docs/openapi.json](./docs/openapi.json)**: Generated OpenAPI 3.1.0 specification covering all 53 API routes.
- **[demo-ideas/](./demo-ideas/)**: Upstream strategic, legal, compliance, and feature exploration drafts.
- **[supabase/README.md](./supabase/README.md)**: PostgreSQL migrations (`01`–`10`) and RLS setup.

---

## Development & Scripts

Requires Node.js and npm.

```sh
npm install
npm run dev              # Start Nuxt 4 dev server + Nitro API on port 3000
npm run test             # Run Vitest unit & contract suites (27 files, 110 tests)
npm run typecheck        # Run vue-tsc --noEmit across app/, server/, shared/
npm run verify:packages  # Standalone tsc / vue-tsc --noEmit across all 6 workspaces
npm run lint             # ESLint across app/, server/, shared/, packages/
npm run openapi:generate # Regenerate docs/openapi.json from @dropnote/contracts
npm run build            # Production Nuxt 4 + Nitro build
npm run start            # Serve production build (.output/server/index.mjs) on port 3000
```
