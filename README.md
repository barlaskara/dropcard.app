# DropNote

**Swiss-grade, zero-account, privacy-first icebreakers connecting paper doodles, QR notes, shared spaces, and local radar.**

DropNote (`dropnote.ch`, codebase under the Matchbox engine) is an installable offline-ready Progressive Web App (PWA) built with **Vue 3**, **Nuxt 4**, **Tailwind CSS v4**, **Supabase**, and the **DrawCode** computer-vision engine. Anyone starts immediately with a silent on-device cryptographic identity—no signup walls, phone numbers, or app store downloads.

---

## Core Experiences & User Flows

### 1. Drop a Note (`/`, `/drop/dropcode`, `/drop/qr` & `/scan`)
Turn any physical napkin, sticky note, or quick digital QR into a secret **48-hour** pending chat:
- **Guided Home Hub (`/`)**: Presents a calm 3-step overview, an on-demand 4-corner **DropCode Guide**, a single **Drop a Note** CTA (opening the **DropCode** vs **Quick QR / Link** mode picker), and a **Scan Note** entry for receivers.
- **DropCode Studio (`/drop/dropcode`)**: Standalone camera-first capture screen that auto-starts in a fixed viewfinder. Draw 4 corner markers—a hollow **Donut (`○`)** or **Solid Square (`■`)** in the top-left corner and **3 solid circles (`●`)** in the remaining corners—plus any center doodle for 3–5× multi-frame consensus (`>= 82%` consistency), configure an optional **GPS or OpenStreetMap Location Lock**, and attach your secret note.
- **6-Digit Backup Code**: Every note receives a human-readable 6-digit numeric code (`short_id`, e.g. `#481923`) on printable cards and confirmation screens. If camera scanning fails due to lighting, entering this 6-digit code unlocks and claims the note instantly.
- **Secret Note Editing**: Owners can edit their secret note message anytime from `/chat/[chatId]`, `/chats`, or `/n/[shortId]`, propagating immediately to active threads.
- **Quick QR / Link (`/drop/qr`)**: Create an instant digital QR note & shareable link with optional GPS / OpenStreetMap Location Lock when no paper is handy.
- **Universal Scanner (`/scan`)**: One viewfinder & photo upload flow decodes both hand-drawn DropCodes (`360°`) and DropNote QR codes (`/join/...`, `/n/...`), with direct **Open Chat** and **Go to Chats** actions after scanning a Note or Profile QR (`ScanMatchedCard.vue`, `ScanContactCard.vue`).

### 2. Mobile-First Chat & Virtual Keyboard Layout (`/chat/[chatId]`)
- **Pinned Header + Dynamic Scroll Region**: Uses `interactive-widget=resizes-content` combined with `useMobileKeyboard()` (`visualViewport` height/offsetTop + `100dvh`) so opening the mobile virtual keyboard shrinks only the scrollable messages area while keeping the header pinned and auto-scrolling to the latest message.
- **Distraction-Free Typing**: `BottomNav.vue` automatically hides while the virtual keyboard is open and restores smoothly when dismissed.
- **Mutual Keep**: Ephemeral 48-hour chats become permanent **Contacts** once both participants tap **Keep**.

### 3. Local Radar & Shared Spaces (`/radar`, `/spaces`, `/join/[poolId]`)
Meet checked-in people in the same physical room with zero global swiping:
- **Real Backend Presence & Blind Hi**: Radar syncs checked-in peers via Nitro + Supabase (`/api/spaces/peers`) and turns mutual blind Hi's into 48-hour chats (`/api/spaces/hi`).
- **Host Mode & Coupons (`/spaces?mode=host`, `/host`)**: Venues and events create ephemeral rooms with printable `/join/[poolId]` QR posters and paired match offers (`MatchOfferBanner.vue`).
- **Bounded Anti-Spam Allowances**: `10` active Hi tokens & `2` Direct Message tokens (`24h` rolling refund) and up to `5` active Radar matches.

### 4. On-Device Identity, Multi-Device Sync & Account Lifecycle (`/profile` & `/profile/account`)
- **Zero-Account Cryptographic Identity**: Automatically generates a non-extractable **ECDSA P-256** WebCrypto device keypair stored in IndexedDB (`matchbox-identity`) plus local **Ed25519 + X25519** profile keys with zero blocking onboarding gates.
- **Personal Contact QR (`MyContactCode.vue`)**: Share a permanent `/n/[shortId]` add-me QR code directly from **Profile**; once signed in, all devices share one canonical Contact QR (`owner_id`-authoritative).
- **Email Sign-In & Multi-Device Sync (`/auth`)**: Signing in attaches the browser device and local anonymous chats/Notes to your email account, keeping up to **5 active devices** (seen within 30 days) synced simultaneously while safely consolidating older/excess devices without losing chats, Notes, Contact QRs, Spaces, or 24h cooldown quotas.
- **Per-Device Sign-Out & Cross-Account Isolation**: Signing out (or switching accounts) clears user-scoped browser caches, detaches only that browser's push subscription/check-in, preserves your email data on the server, and rotates the browser to a fresh anonymous WebCrypto identity (`signOutAndRotateDevice()`).
- **Always-Available Deletion (`/profile/account`)**: Signed-in deletion (`/api/account/delete`) permanently removes the Supabase account and broadcasts `"account_deleted"` to wipe concurrently signed-in devices; signed-out **Delete device data** (`/api/device/delete`) wipes only unbound anonymous device records (`user_id IS NULL`) and local browser caches while keeping email-backed accounts safe on the server.

### 5. Offline PWA Support & Sanitized Errors
- **App Shell & Page Precaching (`public/sw-push.js`)**: Service worker caches core shell assets, OpenCV scripts/WASM, and primary routes so the installed PWA launches reliably offline. Local Drop Studio, Scanner camera detection, Avatar Studio, Settings, and cached Chats (`app/utils/chat-cache.ts`) remain usable offline.
- **Offline Fallback UI (`/offline`, `OfflineFallbackCard.vue`)**: Network-dependent actions show clear offline views while keeping the persistent `BottomNav` active.
- **Sanitized Error Handling (`app/utils/sanitize-error.ts`)**: All client-facing errors pass through `sanitizeErrorMessage()` / `ApiClientError` so raw network exceptions, stack traces, or internal `/api/*` paths are never exposed to users.

---

## Project Structure

```text
app/
├── assets/css/main.css        # Tailwind CSS v4 tokens & 7 built-in themes
├── components/
│   ├── BottomNav.vue          # Persistent thumb-zone nav (auto-hides with mobile keyboard)
│   ├── drawcode/              # DrawCodeScannerView, DetectionOverlay, ScanMatchedCard, ScanContactCard, etc.
│   └── matchbox/              # AppShell, OfflineFallbackCard, OfflineIndicator, MyContactCode, HostMode, Radar
├── composables/               # useMatchbox, useDeviceIdentity, useAuthed, useNotifications, useMobileKeyboard, useOnlineStatus, useCamera, useVisionLoop
├── pages/                     # Nuxt 4 routes (/, /drop/dropcode, /drop/qr, /scan, /chats, /chat/[chatId], /radar, /spaces, /host, /join/[poolId], /n/[shortId], /offline, /auth, /profile/*, /settings)
├── plugins/                   # api.ts (Bearer auth header injection), bootstrap.client.ts (SW, crypto onboarding, account isolation & bind)
├── utils/                     # api.ts, chat-cache.ts, device-identity.ts, sanitize-error.ts, sign-out.ts, wipe-device.ts
└── workers/vision.worker.ts   # Off-thread OpenCV.js marker & DrawCode worker

public/
└── sw-push.js                 # Service Worker (offline shell/pages/assets cache + Web Push notifications)

server/
├── api/                       # Nitro endpoints (/api/sparks/*, /api/chats/*, /api/contacts/*, /api/spaces/*, /api/device/*, /api/account/*, /api/profile/*, /api/push/*)
└── utils/                     # auth.ts, identity.ts, device-session.ts, device-consolidation.ts, contacts.ts, realtime.ts, spaces.ts, cleanup.ts, validate.ts

shared/
├── drawcode/                  # Marker detector, perspective warp, square constraints, similarity scoring, geo checks
├── qr/                        # Universal QR decoder & payload router (jsqr)
├── identity/                  # Local Ed25519/X25519 keys & procedural avatar generator
├── matchbox/                  # Shared types, pool helpers, notification events, time/label formatting
└── supabase/                  # Database types & in-memory mock-db fallback adapter

docs/
├── ARCHITECTURE.md            # System architecture, device/account lifecycle, offline & UI guidelines
└── SKILL.md                   # AI Agent runbook, domain & security invariants, and verification workflow
```

---

## Documentation & AI Agent Skills

- **[docs/SKILL.md](./docs/SKILL.md)**: AI Agent runbook and operational skill detailing security/identity invariants, multi-device consolidation rules, DrawCode thresholds, offline & error-sanitization rules, and verification steps.
- **[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)**: Full Nuxt 4 system architecture, device/auth lifecycle, mobile chat viewport behavior, and design tokens.
- **[supabase/README.md](./supabase/README.md)**: Squashed Supabase PostgreSQL migrations and RLS setup.

---

## Development & Scripts

Requires Node.js and npm.

```sh
npm install
npm run dev        # Starts Nuxt 4 dev server + Nitro API on port 3000
npm run typecheck  # Runs vue-tsc --noEmit across app/, server/, shared/
npm run lint       # ESLint verification across app/, server/, shared/
npm run build      # Production Nuxt 4 + Nitro node-server build
npm run start      # Runs production server (.output/server/index.mjs) on port 3000
```
