# Matchbox

**Zero-account, privacy-first icebreakers connecting paper doodles, QR notes, shared spaces, and local radar.**

Matchbox is a Progressive Web App (PWA) built with **Vue 3**, **Nuxt 4**, **Tailwind CSS v4**, and the **DrawCode** computer-vision engine. Anyone starts immediately with a silent on-device cryptographic identity—no signup walls, phone numbers, or app store downloads.

---

## Core Experiences & User Flows

### 1. Drop a Spark (`/` Drop & `/scan` Scan)
Turn any physical napkin, sticky note, or quick digital QR into a secret **48-hour** pending chat:
- **Paper Slip (Default)**: Draw 4 corner markers—a hollow **Donut (`○`)** or **Solid Square (`■`)** in the top-left corner and **3 solid circles (`●`)** in the remaining corners—plus any center doodle. Tap **Open Camera** (or upload a photo) for 3–5× multi-scan consensus (`>= 85%` consistency), attach your secret note, and optionally lock by GPS radius or OpenStreetMap address autocomplete.
- **Quick QR / Link (Secondary Tab)**: Create an instant digital QR note & shareable link right on `/` when no paper is handy.
- **Unified Pending Chats (`/chats`)**: Every dropped Paper Slip or Quick QR immediately creates a **pending chat** (`waiting_for_join`) inside **Chats (`/chats`)** until someone scans and joins.
- **Universal Scanner (`/scan`)**: One camera viewfinder & photo upload flow decodes **both** hand-drawn Paper DrawCodes (any `360°` angle) and standard Matchbox QR codes (`/join/...`, `/n/...`, `/pair/...`, `/scan/...`).

### 2. Local Radar & Shared Spaces (`/radar` & `/spaces`)
Meet real checked-in people in the same physical room without endless global swiping:
- **Real Backend Presence & Blind Hi**: Radar shows real checked-in peers synced via Nitro API + Supabase (`/api/spaces/peers`) and turns blind mutual Hi's into a real 48-hour chat (`/api/spaces/hi`).
- **Inline Presence Editor**: Edit your room caption, privacy blur slider, and avatar right inside **Radar (`/radar`)** without switching pages.
- **Bounded Pools & Anti-Spam**: Switch between **Open · nearby** and venue/event pools; start with `10` active Hi tokens (`24h` refund) and at most `5` active matches.

### 3. Host Mode for Cafés, Folk Festivals, Parties & Events (`/spaces?mode=host` & `/join/[poolId]`)
Organizers can create ephemeral match pools with paired order discounts:
- **Live Pool Overview (`HostModeDashboard.vue`)**: Monitor live visitor counts, active match perks, and redeemed pair orders (`tabular-nums`).
- **Print Unique Pool QR (`PrintablePoolCard.vue`)**: Print table cards or posters encoding `/join/<poolId>` with active pair coupons.
- **Matched User Redemption (`MatchOfferBanner.vue`)**: Visitors see pool discounts on `/join/[poolId]`, `/radar`, `MatchCelebration`, and `/chat/[chatId]`.

### 4. On-Device Identity, Contact QR & Optional Cloud Sync (`/profile` & `/settings`)
- **Silent On-Device Cryptography**: Automatically generates an `Ed25519` signing keypair + `X25519` encryption keypair via Web Crypto (with CSPRNG fallback) with zero upfront modal gate.
- **Personal Contact QR (`MyContactCode.vue`)**: Share a permanent `/n/[shortId]` add-me QR code directly from **Profile (`/profile`)**.
- **Optional Recovery & Cloud Sync**: Optionally link a recovery email, pair another device (`/pair`), or sign in for cross-device cloud profile sync right inside `/profile`.
- **7 Built-In Themes**: Switch anytime between dark (`Night`, `Ember`, `Brutal`) and daylight (`Paper`, `Mint`, `Playful`, `Editorial`) palettes.

---

## Project Structure

```text
app/
├── assets/css/main.css     # Tailwind CSS v4 tokens & 7 built-in themes
├── pages/                  # Nuxt 4 file-based routes (Drop, Scan, Chats, Chat, Radar, Spaces, Join, Note, Pair, Auth, Profile, Settings, Debug)
├── components/
│   ├── drawcode/           # Vision UI: DrawCodeScannerView, DetectionOverlay, DropGuideBanner, DropConsensusStrip, DropVerifyForm, DropConfirmedView, MarkerGuide, PrintableDropCard, Scan cards
│   └── matchbox/           # AppShell, OnboardingGate, AvatarEditorSheet, MyContactCode, HostModeDashboard, PoolCategoryIcon, MatchOfferBanner, PrintablePoolCard, PWAInstallButton, PushNotificationsCard, OfflineIndicator, QRCodeView, RadarCard/Grid, MatchCelebration, SafetySheet, RecoverySetup
├── composables/            # useMatchbox, useCamera, useVisionWorker, useVisionLoop, useWakeLock, useGeolocation, useCopyFeedback, useDeviceIdentity, usePendingRequestCount, usePWAInstall, usePushNotifications, useOnlineStatus, useAuthed, useAnonToken
├── utils/                  # anon, api, chat-cache, device-identity, previewAuthStorage, supabase, theme
└── workers/
    └── vision.worker.ts    # Off-thread OpenCV/vision normalization & burst selection worker
server/
├── api/                    # Nuxt Nitro REST API endpoints (/api/sparks/*, /api/chats/*, /api/location/*, /api/spaces/*, /api/contacts/*, /api/device/*, /api/pairing/*, /api/profile/*, /api/push/*)
└── utils/                  # Supabase server client, device session cookies, auth helpers, cleanup, Web Push
shared/
├── drawcode/               # 4-corner marker detector, perspective normalization, consensus averaging, matching, geo helpers
├── qr/                     # Universal QR decoder & Matchbox URL/path parser (jsqr)
├── identity/               # Canonical WebCrypto identity keys, fingerprint handles, SVG avatar generator
├── matchbox/               # Shared types, pool helpers, seed data, time formatting
└── supabase/               # Database types & local in-memory fallback adapter
```

---

## Development & Scripts

Requires Node.js and npm.

```sh
npm install
npm run dev      # Starts Nuxt 4 dev server + Nitro API on port 3000
npm run build    # Production Nuxt 4 + Nitro node-server build
npm run start    # Runs production server (.output/server/index.mjs) on port 3000
npm run lint     # ESLint verification across app/, server/, and shared/
```
