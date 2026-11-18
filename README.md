# Matchbox

**Zero-account, privacy-first icebreakers connecting paper doodles, QR notes, shared spaces, and local radar.**

Matchbox is a Progressive Web App (PWA) built with React, Vite, TanStack Start, Tailwind CSS v4, and the **DrawCode** computer-vision engine. Anyone starts immediately with a silent on-device cryptographic identity—no signup walls, phone numbers, or app store downloads.

---

## Core Experiences & User Flows

### 1. Drop a Spark (`/` Drop & `/scan` Scan)
Turn any physical napkin, sticky note, or quick digital QR into a secret **48-hour** pending chat:
- **Paper Slip (Default)**: Draw a hollow **Donut (`○`)** in the top-left corner, **3 solid circles (`●`)** in the remaining corners, and any center doodle. Tap **Open Camera** (or upload a photo) for 3–5× multi-scan consensus (`>= 85%` consistency), attach your secret note, and optionally lock by GPS radius.
- **Quick QR / Link (Secondary Tab)**: Create an instant digital QR note & shareable link right on `/` when no paper is handy.
- **Unified Pending Chats (`/chats`)**: Every dropped Paper Slip or Quick QR immediately creates a **pending chat** (`waiting_for_join`) inside **Chats (`/chats`)** until someone scans and joins.
- **Universal Scanner (`/scan`)**: One camera viewfinder & photo upload flow decodes **both** hand-drawn Paper DrawCodes (any `360°` angle) and standard Matchbox QR codes (`/join/...`, `/n/...`, `/pair/...`, `/scan/...`).

### 2. Local Radar & Shared Spaces (`/radar` & `/spaces`)
Meet real checked-in people in the same physical room without endless global swiping:
- **Real Backend Presence & Blind Hi**: Radar shows real checked-in peers synced via Supabase (`listSpacePeers`) and turns blind mutual Hi's into a real 48-hour chat (`sendSpaceHi`).
- **Inline Presence Editor**: Edit your room caption, privacy blur slider, and avatar right inside **Radar (`/radar`)** without switching pages.
- **Bounded Pools & Anti-Spam**: Switch between **Open · nearby** and venue/event pools; start with `10` active Hi tokens (`24h` refund) and at most `5` active matches.

### 3. Host Mode for Cafés, Folk Festivals, Parties & Events (`/spaces?mode=host` & `/join/$poolId`)
Organizers can create ephemeral match pools with paired order discounts:
- **Live Pool Overview (`HostModeDashboard`)**: Monitor live visitor counts, active match perks, and redeemed pair orders (`tabular-nums`).
- **Print Unique Pool QR (`PrintablePoolCard`)**: Print table cards or posters encoding `/join/<poolId>` with active pair coupons.
- **Matched User Redemption (`MatchOfferBanner`)**: Visitors see pool discounts on `/join/$poolId`, `/radar`, `MatchCelebration`, and `/chat/$chatId`.

### 4. On-Device Identity, Contact QR & Optional Cloud Sync (`/profile` & `/settings`)
- **Silent On-Device Cryptography**: Automatically generates an `Ed25519` signing keypair + `X25519` encryption keypair via Web Crypto (with CSPRNG fallback) with zero upfront modal gate.
- **Personal Contact QR (`MyContactCode`)**: Share a permanent `/n/$shortId` add-me QR code directly from **Profile (`/profile`)**.
- **Optional Recovery & Cloud Sync**: Optionally link a recovery email, pair another device (`/pair`), or sign in for cross-device cloud profile sync right inside `/profile`.
- **7 Built-In Themes**: Switch anytime between dark (`Night`, `Ember`, `Brutal`) and daylight (`Paper`, `Mint`, `Playful`, `Editorial`) palettes.

---

## Project Structure

```text
src/
├── routes/                 # TanStack Start file-based routes (see src/routes/README.md)
├── components/
│   ├── BottomNav.tsx       # Adaptive bottom nav (mobile bar / centered desktop dock)
│   ├── ThemeToggle.tsx     # Global palette switcher synced with MatchboxProvider
│   ├── drawcode/           # Vision UI: DrawCodeScannerView, DropGuideBanner, DropConsensusStrip, DropVerifyForm, DropConfirmedView, MarkerGuide, PrintableDropCard, ScanResultCards
│   └── matchbox/           # AppShell, OnboardingGate, AvatarEditorSheet, MyContactCode, HostModeDashboard, PoolCategoryIcon, MatchOfferBanner, PrintablePoolCard, PWAInstallButton, PushNotificationsCard, OfflineIndicator, QRCodeView, RadarCards, MatchCelebration, SafetySheet, RecoverySetup
├── hooks/                  # useCamera, useVisionWorker, useVisionLoop, useWakeLock, useGeolocation, useCopyFeedback, useDeviceIdentity, usePendingRequestCount, usePWAInstall, usePushNotifications, useOnlineStatus
├── lib/
│   ├── drawcode/           # 4-marker detector, perspective normalization, consensus averaging, matching, storage adapters
│   ├── qr/                 # Universal QR decoder & Matchbox URL/path parser (jsqr)
│   ├── identity/           # Canonical WebCrypto identity keys, fingerprint handles, SVG/photo CartoonAvatar
│   ├── matchbox/           # State store (MatchboxProvider + reconcile engine), types, pool helpers, time formatting
│   ├── *.functions.ts      # Domain-split server functions (sparks, chats, push, profile, contacts, spaces, pairing, device)
│   └── theme.ts            # Shared 7-theme registry & document class applier
└── workers/
    └── vision.worker.ts    # Off-thread OpenCV/vision normalization & burst selection worker
docs/
└── ARCHITECTURE.md         # System architecture, state machine, vision pipeline & design tokens
```

---

## Development & Scripts

Requires Node.js and npm.

```sh
npm install
npm run dev      # Starts dev server + API/SSR on port 3000
npm run build    # Production Vite + TanStack Start build (regenerates routeTree.gen.ts)
npm run lint     # ESLint verification across src/
```
