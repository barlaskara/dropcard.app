# Matchbox Architecture & Design Guide

This document describes the application architecture, state lifecycle, vision/QR pipeline, Host Mode workflow, and visual design conventions of **Matchbox**.

---

## 1. User Journey & Wayfinding

Matchbox lets newcomers start immediately with zero signup walls or blocking onboarding modals:

1. **Silent Identity Boot (`OnboardingGate.tsx`)**
   - Automatically generates an on-device **Ed25519 + X25519** identity keypair (with CSPRNG fallback) and handle (`MB-XXXX-XXX`) on first mount—no multi-step modal gate required.
2. **Primary Loop (`BottomNav.tsx`)**
   - Five primary destinations: **Drop (`/`)**, **Radar (`/radar`)**, centered **Scan (`/scan`)**, **Chats (`/chats`)**, and **Profile (`/profile`)**.
   - On mobile (`< 768px`), renders as a thumb-zone bottom bar; on desktop (`md:`), renders as a centered floating dock while routes expand via `AppShell`.
3. **Simplified Cross-Mode Flow**
   - **Drop (`/`)**: Defaults to **Paper Slip** (DrawCode 3–5× consensus) since people rarely carry printers, with a **Quick QR / Link** segmented option on the same page. Every Spark/Drop creates a **pending chat** (`waiting_for_join`) inside **Chats (`/chats`)**.
   - **Scan (`/scan`)**: Universal live viewfinder + photo upload that detects both standard Matchbox QR codes (`/join/...`, `/n/...`, `/pair/...`, `/scan/...`) and hand-drawn Paper DrawCodes.
   - **Radar (`/radar`)**: Displays real checked-in peers (`listSpacePeers`), sends blind Hi's (`sendSpaceHi`) that create real mutual chats, and includes an inline **Edit presence** panel.
   - **Profile (`/profile`)**: Focused on **Avatar Studio**, personal **Share QR** (`MyContactCode` -> `/n/$shortId`), **Hi/Match counters**, **Link Another Device (`/pair`)**, **Settings (`/settings`)**, optional **Cloud Sync**, and **Multi-Device Recovery**.

---

## 2. State Management & Persistence (`src/lib/matchbox/store.tsx`)

`MatchboxProvider` manages client-first state persisted to `localStorage` (`matchbox.state.v2`), syncs real presence & pools with Supabase (`spaces.functions.ts`), and runs a background **reconciliation loop** every 15 seconds:

- **Hi Refunds**: `HiRecord` entries in `"sent"` state older than `24h` (`HI_REFUND_MS`) transition to `"refunded"`, restoring balance toward `HI_ALLOWANCE (10)`.
- **Match Expiry & Promotion**: Silent `"active"` matches older than `48h` (`MATCH_EXPIRY_MS`) expire cleanly, promoting `"pending"` matches when active count drops below `MAX_ACTIVE_MATCHES (5)`.
- **48h Anonymous Chat Auto-Burn**: Ephemeral chats expire cleanly after 48 hours unless saved by both participants / backed by an account.
- **Real Pool & Presence Sync**: `pools: MatchPool[]` syncs live visitor counts, Host Mode coupons (`updatePoolOffer`, `redeemMatchOffer`), and real peer presence (`checkInHostedPool`, `listSpacePeers`, `sendSpaceHi`) across Supabase.

---

## 3. Universal Scan & DrawCode Vision Pipeline

Shared between **Drop (`/`)** and **Scan (`/scan`)**:

- **Hardware Management (`useCamera` + `useWakeLock`)**:
  - Cameras open explicitly on user tap on Drop (`/`), and start cleanly on Scan (`/scan`) with immediate cleanup (`stopCamera()`, `releaseLock()`) on unmount.
  - `DrawCodeScannerView` provides a unified 4:3 viewfinder and HUD (Torch, Camera Flip, Auto-Zoom toggle, Auto/Manual capture toggle).
- **Universal QR + DrawCode Detection (`decodeQr.ts` + `vision.worker.ts`)**:
  - Live frames and uploaded images first check for Matchbox QR payloads (`decodeQrFromVideo` / `decodeQrFromImageData` via `jsqr` + `parseScannedQrPayload`) and immediately route to `/join/$poolId`, `/n/$shortId`, `/pair/$code`, or `/scan/$slotId`.
  - Simultaneously runs the off-thread DrawCode vision worker (`useVisionLoop` + `vision.worker.ts`) to detect the **Top-Left Donut (`○`)** and **3 Solid Corner Circles (`●`)** and warp perspective into a `64×64` binary matrix.
- **Paper Registration Consensus (`index.tsx`)**:
  - Captures `3–5` normalized variants, computes majority-vote consensus (`averageBitmaps`), enforces `>= 0.85` (`CONSISTENCY_THRESHOLD`) and `5%–60%` ink bounds, prevents duplicates, optionally pins GPS coordinates, and creates a pending chat (`sparks.functions.ts`).

---

## 4. Design System & Theme Contract (`src/styles.css` & `src/lib/theme.ts`)

- **7 Built-In Palettes**: `night`, `ember`, `brutal` (dark) and `paper`, `mint`, `playful`, `editorial` (light), synchronized across `<ThemeToggle />`, `/settings`, `MatchboxProvider`, and pre-hydration `<HeadContent />`.
- **Semantic Surfaces**: Components use semantic tokens (`bg-background`, `bg-card`, `bg-secondary`, `bg-surface`, `bg-surface-2`, `border-border`, `text-foreground`, `text-muted-foreground`, `bg-primary`) so both dark and light themes preserve high contrast.
- **Metadata & Restraint**: Static metadata uses plain inline typography (`·`) rather than decorative pill stacks; interactive toggles use accessible `>= 40px` touch targets.
