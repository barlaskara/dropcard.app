# DropNote

**Privacy-first IRL icebreakers connecting hand-drawn DropCodes, on-screen QRs, shared venue Spaces, and local Radar.**

DropNote (`dropnote.ch`, powered by the Matchbox engine) is an offline-ready Progressive Web App (PWA) built with **Vue 3**, **Nuxt 4**, **Tailwind CSS v4**, **Supabase**, and the **DrawCode** OpenCV engine in a **Layered Vertical Split** npm workspace monorepo.

---

## Core Experiences

- **Drop a Note (`/`, `/drop/dropcode`, `/drop/qr`, `/scan`, `/n/[shortId]`):** Draw 4 corner markers (`○`/`■` + `3 ●`) with a doodle for multi-frame consensus (`>= 82%`) or create an on-screen Quick QR / Link with optional coarse GPS / OpenStreetMap Location Lock. Every Note includes a 6-digit backup `short_id` and opens an anonymous 48-hour chat (or permanent Contact via mutual Keep).
- **Guides & On-Screen QR Policy (`/about`, `/drop/qr`, `/scan`, `/settings`, Profile QR):** Chat and contact QRs are intended strictly for **on-screen** sharing (like WhatsApp QR without exposing phone numbers) to prevent physical QR phishing, while hand-drawn DropCodes are used on paper. `/about` explains how DropNote works, blank vs. drawn cards, and age/safety rules.
- **Mobile-First Chat (`/chat/[chatId]`):** Uses `interactive-widget=resizes-content` + `visualViewport` / `screen.orientation` tracking so only message history scrolls while `BottomNav.vue` auto-hides, paired with an optimistic retry outbox, 48-hour expiry guard, and server-driven private Realtime Broadcast delivery (`server/utils/realtime.ts`).
- **Local Radar & Hosted Spaces (`/radar`, `/spaces`, `/spaces/create`, `/join/[poolId]`, `/host`):** Live room check-ins via QR posters, bounded blind Hi/DM quotas, symmetric Space pause, paired match coupons, and direct per-Space linking into Print Kit.
- **Mini Tarot Print Kit (`/print`):** A4 PDF (`jsPDF`) and browser print sheets for **`45 × 75 mm`** hand-drawn DropCode cards (`12` per duplex sheet with symmetric `9 mm` / `28 mm` margins and crop marks, or `6` `90 × 75 mm` foldable strips) plus an editable A4 App Flyer. Zero pre-printed Note QR cards.
- **Device Identity, Security & Account Lifecycle (`/auth`, `/profile`, `/profile/account`):** Silent `ECDSA P-256` WebCrypto session (`HttpOnly` `mb_device` cookie) paired with up to 5 synced devices on email sign-in, same-origin CSRF middleware (`server/middleware/csrf.ts`), locked-down Supabase RLS & atomic RPCs (Migrations `01`–`07`), per-device sign-out rotation, and signed-in / signed-out data deletion.
- **Installed PWA, VAPID Web Push & Offline Cache (`public/sw-push.js` `v5`):** Standalone-aware idle cache warming (`OPENCV_CACHE` + core routes respecting `saveData`), restart-safe chunk purging, quota-aware offline chat cache eviction, iOS 16.4+ / Android VAPID Web Push + App Badge sync, and sanitized user errors via `ApiClientError`.

---

## Layered Vertical Split Workspace Architecture

```text
app/       Nuxt 4 frontend adapter (pages, components, app/features/*, app/adapters/web/*)
server/    Nitro API adapter (43 routes in server/api/*, container.ts)
shared/    Shared UI-free helpers (re-exports tokens/avatar via @dropnote/ui/{tokens,avatar})
packages/
├── contracts/    @dropnote/contracts    — Zod schemas, DTOs, OpenAPI 3.1 (docs/openapi.json)
├── app-core/     @dropnote/app-core     — Typed API client SDK & storage/cache ports
├── backend/      @dropnote/backend      — 8 vertical slices + kernel/PresenceRepository
├── ui/           @dropnote/ui           — Pure Vue 3 primitives/widgets, tokens & avatar utils
├── vision-core/  @dropnote/vision-core  — Pure CV marker detector, warper & matcher
└── vision-web/   @dropnote/vision-web   — Browser QR decoding, image & audio helpers
```

ESLint `no-restricted-imports` rules in [eslint.config.js](./eslint.config.js) strictly enforce layer boundaries across all 6 workspaces.

---

## Documentation & Open Roadmap

- **[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)**: Full Layered Vertical Split architecture, workspace dependency graph, Print Kit geometry/QR rules, and **Open Topics / Planned Roadmap** (Global Compliance High-Water Mark, Versioned Consent & Age 18+ Verification, Pre-SMS VoIP Lookup + Cascading Phone OTP + WebAuthn Passkeys, 3-Reply Receiver Sandbox, Text-Only/Zero-URL Moderation, `"Do you need help?"` Drawer, and 180-day KMS Compliance Vault).
- **[docs/SKILL.md](./docs/SKILL.md)**: AI Agent operational runbook with exact ESLint import boundaries, Nitro subpath rules, identity/consolidation invariants, vision & Print Kit constants, and verification checklists.
- **[docs/PWA_AND_NOTIFICATIONS_SKILL.md](./docs/PWA_AND_NOTIFICATIONS_SKILL.md)**: Deep-dive runbook for in-app notifications, VAPID Web Push (Android/FCM & iOS/APNs), `sw-push.js` `v5` PWA caching, subscription state transitions, and the notification refactor blueprint.
- **[docs/openapi.json](./docs/openapi.json)**: Generated OpenAPI 3.1.0 specification covering all 43 API routes.
- **[demo-ideas/](./demo-ideas/)**: Upstream strategic, legal, compliance, and feature exploration drafts.
- **[supabase/README.md](./supabase/README.md)**: PostgreSQL migrations and RLS setup.

---

## Development & Scripts

Requires Node.js and npm.

```sh
npm install
npm run dev              # Start Nuxt 4 dev server + Nitro API on port 3000
npm run test             # Run Vitest unit & contract suites (20 files, 83 tests)
npm run typecheck        # Run vue-tsc --noEmit across app/, server/, shared/
npm run verify:packages  # Standalone tsc / vue-tsc --noEmit across all 6 workspaces
npm run lint             # ESLint across app/, server/, shared/, packages/
npm run openapi:generate # Regenerate docs/openapi.json from @dropnote/contracts
npm run build            # Production Nuxt 4 + Nitro build
npm run start            # Serve production build (.output/server/index.mjs) on port 3000
```
