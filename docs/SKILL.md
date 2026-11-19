---
name: matchbox-agent
description: Comprehensive operational guide and skill for AI agents developing, debugging, and extending Matchbox. Covers DrawCode computer vision algorithms, 6-digit short_id codes, secret note editing, scanning thresholds, camera overlays, Nuxt 4 architecture, Supabase schema, and runbooks.
---

# Matchbox Agent Skill & Runbook

This skill document defines the architectural conventions, domain invariants, computer-vision guidelines, and development runbooks for AI agents working in the **Matchbox** codebase.

---

## 1. Project Overview & Tech Stack

Matchbox is an ephemeral, privacy-first progressive web app connecting physical paper doodles ("DrawCodes"), instant QR slips, localized radar matching, and anonymous chats.

- **Frontend**: Nuxt 4 (`app/` directory), Vue 3 (`<script setup lang="ts">`), Tailwind CSS v4 with 7 built-in themes.
- **Backend / API**: Nuxt Nitro server engine (`server/api/*`, `server/utils/*`).
- **Computer Vision**: Client-side Web Worker (`app/workers/vision.worker.ts`) using OpenCV.js for real-time marker detection, perspective normalization, and bitmapped DrawCode extraction.
- **Persistence**: Supabase (PostgreSQL) with anonymous device-based cryptography (`Ed25519` + `X25519`) and an in-memory mock database fallback (`shared/supabase/mock-db.ts`) for offline and preview development.

---

## 2. Invariants & Critical Conventions

### A. The 6-Digit Code & `short_id`
1. **Single Source of Truth**: The `short_id` column in the `qr_codes` table is the **only** identifier used for short URLs (`/n/:shortId`), QR codes, and 6-digit numeric claim/approval codes.
2. **NO Redundant DB Columns**: Do **NOT** create or add `code`, `approval_code`, or extra columns to `qr_codes`. The 6-digit code *is* `short_id`.
3. **Generation**: Generated using `make6DigitCode()` from [server-utils.ts](file:///Users/barlas/Documents/OpenSourceSetups/remix-drawcode-matchbox/remix-match-drawcode-aquare/server/utils/server-utils.ts) (which yields a 6-digit string from `100000` to `999999`).
4. **Queries**: When looking up notes by code, use case-insensitive `.ilike("short_id", code)` or `.eq("short_id", code)` (after `.trim()`).
5. **Fallback Flow**: When computer-vision scanning fails or lighting is poor, users can enter the 6-digit code directly in the scanner UI (`ScanNoMatchCard.vue` / `scan.vue`) to claim the note and unlock the chat.

### B. Secret Note Editing
1. **Owner-Only Endpoint**: `POST /api/sparks/update` allows the note creator to edit their secret note message.
2. **Identification**: Accepts `{ shortId, chatId, message, anonToken }`.
3. **Ownership Check**: Verifies that the requester's `anonToken`, `deviceId`, or `userId` matches the note's `owner_anon_token`, `owner_device_id`, or `owner_id`.
4. **Propagation**: Updates both `qr_codes.message` and the opening message (`sender_slot: 'a'`) in all existing chat conversations linked to that note.

### C. DrawCode Marker & Shape Constraints
1. **Paper Slip Topology**:
   - Exactly 4 corner markers:
     - **Top-Left**: Hollow Donut (`○`) or Solid Square (`■`).
     - **Remaining 3 Corners**: Solid Circles (`●`).
   - Center area: Freeform user doodle or drawing.
2. **Approximate Square Constraint**:
   - Marker combinations must form an approximate quadrilateral square rather than arbitrary polygons, skewed trapezoids, or random shapes.
   - Checked in [detectMarkers.ts](file:///Users/barlas/Documents/OpenSourceSetups/remix-drawcode-matchbox/remix-match-drawcode-aquare/shared/drawcode/detectMarkers.ts):
     - **Corner Angles**: Each internal angle must be within tolerance of 90° (`maxCos <= cos(50°)`).
     - **Opposite Side Parallelism**: Angle between opposite sides must satisfy `parCos >= cos(38°)`.
     - **Diagonal Ratio**: Ratio of the two diagonals must be `>= 0.58`.
     - **Squareness**: Aspect ratio of width to height must be `>= 0.50`.
     - **Taper / Trapezoid Rejection**: Ratio of opposing side lengths must be `>= 0.46`.
3. **Viewfinder Corner Guidance**:
   - Viewfinder HUD [DetectionOverlay.vue](file:///Users/barlas/Documents/OpenSourceSetups/remix-drawcode-matchbox/remix-match-drawcode-aquare/app/components/drawcode/DetectionOverlay.vue) displays red circular target markers at the corners of the camera guide area.
   - The user is instructed to align their paper's corner markers with these red corner guides.
   - Candidate ranking gives proximity preference to markers positioned near the frame corners.
4. **Camera Zoom Stability**:
   - Auto-zoom is disabled by default (`autoZoomEnabled: false` in [useCamera.ts](file:///Users/barlas/Documents/OpenSourceSetups/remix-drawcode-matchbox/remix-match-drawcode-aquare/app/composables/useCamera.ts)) to prevent erratic focal shifts while the user aligns their slip.

### D. Scoring & Matching Thresholds
Found in [config.ts](file:///Users/barlas/Documents/OpenSourceSetups/remix-drawcode-matchbox/remix-match-drawcode-aquare/shared/drawcode/config.ts) and [similarity.ts](file:///Users/barlas/Documents/OpenSourceSetups/remix-drawcode-matchbox/remix-match-drawcode-aquare/shared/drawcode/similarity.ts):
- `ACCEPT_THRESHOLD = 0.78`: Minimum score required to accept a match.
- `MARGIN_THRESHOLD = 0.08`: Minimum score difference between best candidate and second-best candidate.
- `CONSISTENCY_THRESHOLD = 0.82`: Multi-frame consensus agreement threshold (requires 3–5 frames matching `>= 0.82`).
- `DUPLICATE_REJECT_THRESHOLD = 0.72`: Threshold above which a new drop is rejected as a duplicate of an existing nearby slip.
- `ROTATION_CHECK_THRESHOLD = 0.95`: Threshold above which candidate rotations are evaluated.
- **Score Blend**: `exactScore * 0.30 + dilatedScore * 0.70` (favors dilated morphological overlap to tolerate hand-drawn ink variations).
- **Consensus Bitmaps**: `averageBitmaps` threshold set to `0.50`.

---

## 3. Directory & File Reference

```text
app/
├── components/
│   ├── drawcode/
│   │   ├── DetectionOverlay.vue      # Viewfinder HUD: red corner markers, bounding box, status
│   │   ├── DrawCodeScannerView.vue   # Unified camera stream + photo upload viewer
│   │   ├── DropConfirmedView.vue     # Post-creation summary with 6-digit code display
│   │   ├── DropConsensusStrip.vue    # Visual 3-5 frame consensus progress strip
│   │   ├── PrintableDropCard.vue     # Printable paper slip template showing code
│   │   ├── ScanNoMatchCard.vue       # Unmatched scan card with 6-digit manual entry input
│   │   └── SparkCodeDisplay.vue      # Reusable badge showing "#<shortId>"
│   └── matchbox/                     # AppShell, Radar, Spaces, Profile, Auth components
├── composables/
│   ├── useCamera.ts                  # MediaDevices controller (torch, flip, manual/auto zoom)
│   ├── useVisionLoop.ts              # Frame pump sending video frames to Web Worker
│   └── useDeviceIdentity.ts          # On-device Ed25519/X25519 keypair and handle
├── pages/
│   ├── index.vue                     # Spark Drop: Paper Slip multi-scan consensus & Quick QR
│   ├── scan.vue                      # Universal Scanner: DrawCode + QR payload router + code fallback
│   ├── chats.vue                     # List of active & pending chats (with Edit Note option)
│   ├── chat/[chatId].vue             # Real-time chat view (with secret note modal edit)
│   ├── n/[shortId].vue               # Public claim/view page for a single Spark Slip or Contact QR
│   └── radar.vue                     # Local Bluetooth/presence peer radar & blind Hi's
└── workers/
    └── vision.worker.ts              # Off-thread OpenCV.js worker (thresholding, warp, extraction)

server/
├── api/
│   ├── sparks/
│   │   ├── create.post.ts            # Creates spark: 6-digit shortId, stores doodleHex, initializes chat
│   │   ├── claim.post.ts             # Claims spark by short_id, joins chat, enforces limits
│   │   └── update.post.ts            # Owner-only edit of secret note text
│   └── contacts/
│       └── resolve.post.ts           # Resolves /n/:shortId into note or contact payload
└── utils/
    ├── server-utils.ts               # make6DigitCode(), makeShortId(), distance calculations
    ├── identity.ts                   # requireIdentity(), resolveIdentity()
    └── supabase.ts                   # Supabase admin client and mock-db fallback switcher

shared/
└── drawcode/
    ├── bitmap.ts                     # Hex <-> binary conversions, bit packing, complexity gates
    ├── config.ts                     # Grid sizes (64x64/128x128), scan thresholds, tolerances
    ├── detectMarkers.ts              # 4-corner marker detection, contour analysis, square geometry filter
    ├── geo.ts                        # Haversine distance, duplicate check within radius
    ├── normalize.ts                  # Perspective transform warp into canonical matrix
    ├── similarity.ts                 # Bitwise Jaccard similarity with shift & dilation
    └── thinning.ts                   # Zhang-Suen morphological skeletonization
```

---

## 4. Key Developer Runbooks

### Runbook 1: Adjusting Marker Detection & Square Constraints
- **Where**: `shared/drawcode/detectMarkers.ts`.
- **Key Function**: `filterAndOrderMarkers()`.
- **Guidelines**:
  - Keep internal angles relaxed around 90° (`maxCos <= cos(50°)`) to allow for hand-drawn perspective tilt.
  - Keep parallelism tolerant (`parCos >= cos(38°)`) to accommodate non-perpendicular camera angles.
  - Maintain diagonal ratio (`diagRatio >= 0.58`) and squareness (`squareness >= 0.50`) to reject non-quadrilateral shapes while tolerating phone tilt.
  - Ensure candidate sorting prioritizes proximity to corners: `cornerProxBonus`.

### Runbook 2: Modifying Note Creation or Claiming Logic
- **Where**: `server/api/sparks/create.post.ts`, `server/api/sparks/claim.post.ts`, `server/api/sparks/update.post.ts`.
- **Guidelines**:
  - Always use `make6DigitCode()` for generating `shortId`.
  - Always query `qr_codes` table via `short_id`.
  - Do not alter or add migration files that introduce redundant columns for codes; use the existing `short_id`.
  - In `update.post.ts`, verify the caller's identity matches `owner_anon_token`, `owner_device_id`, or `owner_id`.

### Runbook 3: Adding or Modifying Scan Fallbacks
- **Where**: `app/components/drawcode/ScanNoMatchCard.vue` and `app/pages/scan.vue`.
- **Guidelines**:
  - When scanning fails after repeated attempts or the user manually expands the fallback, provide an input field for the 6-digit code.
  - Route the entered code to `POST /api/sparks/claim` with `{ shortId: enteredCode, anonToken }`.
  - On success, navigate to `/chat/:chatId`.

### Runbook 4: Testing & Verification
- **Development Server**: `npm run dev` (starts on port 3000).
- **TypeScript Verification**: Run `npm run typecheck` or verify file compilation. Note that Nuxt auto-imports globals (`defineEventHandler`, `readBody`, `createError`, `supabaseAdmin`, `requireIdentity`), which resolve in the Nuxt context.
- **Mock Database**: When running without live Supabase credentials, `shared/supabase/mock-db.ts` acts as an in-memory database. Ensure any query operations added to endpoints are supported by the mock DB methods (`eq`, `ilike`, `in`, `is`, `order`, `limit`, `single`, `maybeSingle`).
