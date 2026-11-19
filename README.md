# Matchbox

**Zero-account, privacy-first icebreakers connecting paper doodles, QR notes, shared spaces, and local radar.**

Matchbox is a Progressive Web App (PWA) built with **Vue 3**, **Nuxt 4**, **Tailwind CSS v4**, and the **DrawCode** computer-vision engine. Anyone starts immediately with a silent on-device cryptographic identity—no signup walls, phone numbers, or app store downloads.

---

## Core Experiences & User Flows

### 1. Drop a Spark (`/` Drop & `/scan` Scan)
Turn any physical napkin, sticky note, or quick digital QR into a secret **48-hour** pending chat:
- **Paper Slip (Default)**: Draw 4 corner markers—a hollow **Donut (`○`)** or **Solid Square (`■`)** in the top-left corner and **3 solid circles (`●`)** in the remaining corners—plus any center doodle. Tap **Open Camera** (or upload a photo) for 3–5× multi-scan consensus (`>= 82%` consistency), attach your secret note, and optionally lock by GPS radius or OpenStreetMap address autocomplete.
- **6-Digit Backup Code**: Every slip is assigned a human-readable 6-digit numeric code (`short_id`, e.g. `#481923`) displayed prominently on printable cards and confirmation screens. If scanning fails due to poor lighting or camera issues, entering this 6-digit code unlocks and claims the note instantly.
- **Secret Note Editing**: Owners can edit their secret note message anytime from the chat view (`/chat/[chatId]`), pending chats list (`/chats`), or public note view (`/n/[shortId]`). Edits immediately update the opening message across all active conversations.
- **Quick QR / Link (Secondary Tab)**: Create an instant digital QR note & shareable link right on `/` when no paper is handy.
- **Unified Pending Chats (`/chats`)**: Every dropped Paper Slip or Quick QR immediately creates a **pending chat** (`waiting_for_join`) inside **Chats (`/chats`)** until someone scans and joins.
- **Universal Scanner (`/scan`)**: One camera viewfinder & photo upload flow decodes **both** hand-drawn Paper DrawCodes (any `360°` angle) and standard Matchbox QR codes (`/join/...`, `/n/...`, `/pair/...`, `/scan/...`), with red corner guide markers and manual 6-digit fallback entry.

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

## DrawCode Vision Engine & Geometry

The DrawCode scanner runs off-thread in a dedicated Web Worker ([vision.worker.ts](file:///Users/barlas/Documents/OpenSourceSetups/remix-drawcode-matchbox/remix-match-drawcode-aquare/app/workers/vision.worker.ts)) using OpenCV.js:

- **Corner Marker Detection**: Identifies 1 top-left orientation anchor (hollow donut or square) and 3 solid circle markers.
- **Approximate Square Constraint**: Quad geometry is validated to ensure corner angles approximate 90°, opposite sides are parallel, diagonal ratios are balanced (`>= 0.58`), and trapezoidal taper is rejected.
- **Corner Proximity Alignment**: The viewfinder displays persistent red corner guide targets ([DetectionOverlay.vue](file:///Users/barlas/Documents/OpenSourceSetups/remix-drawcode-matchbox/remix-match-drawcode-aquare/app/components/drawcode/DetectionOverlay.vue)), rewarding markers positioned near the frame corners and reducing rotational ambiguity.
- **Balanced Matching Thresholds**: Uses an accept threshold of `0.78`, multi-frame consensus threshold of `0.82`, and a 30% exact / 70% dilated morphological score blend to accommodate variations in hand-drawn stroke width and lighting.
- **Stable Framing**: Auto-zoom is disabled by default to maintain a steady reference frame while the user aligns their slip.

---

## Project Structure

```text
app/
├── assets/css/main.css     # Tailwind CSS v4 tokens & 7 built-in themes
├── pages/                  # Nuxt 4 file-based routes (Drop, Scan, Chats, Chat, Radar, Spaces, Join, Note, Pair, Auth, Profile, Settings, Debug)
├── components/
│   ├── drawcode/           # Vision UI: DrawCodeScannerView, DetectionOverlay, DropConsensusStrip, PrintableDropCard, ScanNoMatchCard, SparkCodeDisplay
│   └── matchbox/           # AppShell, AvatarEditorSheet, MyContactCode, HostModeDashboard, MatchOfferBanner, PrintablePoolCard, RadarCard/Grid
├── composables/            # useMatchbox, useCamera, useVisionWorker, useVisionLoop, useWakeLock, useGeolocation, useDeviceIdentity
├── utils/                  # anon, api, chat-cache, device-identity, theme
└── workers/
    └── vision.worker.ts    # Off-thread OpenCV.js perspective normalization & bitmap extraction worker

server/
├── api/                    # Nuxt Nitro REST API endpoints (/api/sparks/*, /api/chats/*, /api/contacts/*, /api/spaces/*, /api/device/*, etc.)
└── utils/                  # Supabase admin client, identity verification, server utilities (make6DigitCode)

shared/
├── drawcode/               # Marker detector, perspective normalization, square geometry validator, similarity scoring, geo checks
├── qr/                     # Universal QR decoder & payload router (jsqr)
├── identity/               # Canonical WebCrypto identity keys, fingerprint handles, SVG avatar generator
├── matchbox/               # Shared types, pool helpers, seed data, time formatting
└── supabase/               # Database types & local in-memory mock database adapter

docs/
├── ARCHITECTURE.md         # Full system architecture, state lifecycle, and UX wayfinding
└── SKILL.md                # AI Agent skill, domain invariants, guidelines, and runbook
```

---

## Documentation & AI Agent Skills

- **[docs/SKILL.md](file:///Users/barlas/Documents/OpenSourceSetups/remix-drawcode-matchbox/remix-match-drawcode-aquare/docs/SKILL.md)**: AI Agent runbook and operational skill. Explains invariant rules, 6-digit `short_id` handling, secret note editing, geometric shape constraints, scoring thresholds, and troubleshooting procedures.
- **[docs/ARCHITECTURE.md](file:///Users/barlas/Documents/OpenSourceSetups/remix-drawcode-matchbox/remix-match-drawcode-aquare/docs/ARCHITECTURE.md)**: System architecture, lifecycle state transitions, cryptographic identity boot, and design conventions.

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
