# Radar & Spaces Architecture

Concise reference for how **Radar** and **Spaces** behave for users and in PostgreSQL (reflecting Migrations `05`, `15`, `17`, and `18`).

---

## 1. User-Side Behavior

### Access & 3-Layer Gating
1. **Release gate (`RADAR_SPACES_ENABLED`):** Off by default (`false`). Allows optional `RADAR_SPACES_ALLOWLIST_EMAILS`. When disabled, `/radar` renders AirNotes and all consumer `/api/spaces/**` routes return `403 FEATURE_DISABLED`.
2. **Per-user opt-in (`public.users.radar_enabled`):** Defaults to `false` (Migration `17`). Users explicitly enable or disable Radar from `/radar`, `/spaces`, `/join/[poolId]`, `/profile/radar`, or `/profile/account`. Disabling Radar deletes all active `public.pool_checkins` rows for that user and blocks `checkin`, `listPeers`, `sendWave`, and `sendDm` with `403 FORBIDDEN` (`details.code = "RADAR_DISABLED"`).
3. **Consumer Host Mode gate (`HOST_MODE_ENABLED`):** Optional gate (default `false`, supports `_LOCAL`/`_PROD` and `HOST_MODE_ALLOWLIST_EMAILS`) controlling consumer `/host`, `/spaces/create`, the Spaces tab Host Mode button, and hosting mutation APIs. B2B Host Portal (`host.dropnote.ch`) and Admin Console (`console.dropnote.ch`) are unaffected.

### Open Nearby vs. Hosted Spaces
- **Open Nearby (`short_id = "open"`):**
  - Requires coarse location (`roundCoarseCoord`, 2 decimals ≈ `1.1 km` grid). Without location, the user is not checked in to `"open"`.
  - Shows people inside the user's chosen radius (`radiusKm`, default `10 km`, up to `MAX_RADAR_RADIUS_KM`) with optional gender/age filters.
  - **No public feed:** Open Space public posting was retired in Migration `15`; all public location-bound posts live in **AirNotes**.
- **Hosted Spaces (venues, festivals, campuses, events):**
  - Visitors join by **scanning the venue QR** while physically inside the venue geofence (`radius_m` + up to `75 m` GPS accuracy grace).
  - Moving outside the radius marks the check-in `paused_away` (excluded from live counts and peer lists) and auto-resumes when the visitor returns within `checkin_ttl_minutes` (15–1440 min, default 180) and before `ends_at`.
  - **Nearby Map (`NearbySpacesMap.vue`):** Shows only discoverable venue pins, anonymized live headcounts, and Console-verified `verifiedVenue` badges — never profiles or remote joining.
  - **Space Feed (`useSpaceFeed.ts`):** Venue-only posts, comments, votes, pre-approval moderation, pinning, mutes, and author-only inline edits (`edited_at`), enforcing `validateTextNoLinks`.
  - **Host controls:** Pause/resume (clears all live check-ins immediately), clear Space (`clearPosts` optional), update visibility/TTL/expiry/feed settings, delete Space, and manage multi-promo vouchers (`pair_match`, `game_winner`, `puzzle_match`, `general`).

### Interactions, Quotas & Perks
- **Presence & privacy:** Peers idle > `10 min` show as `idle`; check-ins older than `30 min` without heartbeat drop out of live discovery. Anonymity `>= 0.85` hides the profile `first_name` behind the visitor's `displayHint`.
- **Waves (`10 / 24h` rolling):** Silent one-way signal backed by expiring rows in `public.radar_waves`. If both users have an active unexpired Wave, DropNote opens a real private chat (`public.chats`), sends push/realtime `mutual_wave`, and surfaces it in `/chats`. Unanswered Waves expire and refund automatically after `24h`.
- **Direct Messages (`3 / 24h` rolling):** Sends a link-free intro note as a `public.contact_requests` row (shown in `/chats` Requests tab). If the peer already sent a pending DM, it auto-accepts into a chat immediately. Refunds after `24h` if unanswered.
- **Venue Perks (`space_offers` / `offer_redemptions`):** Redemptions are idempotent per `(offer_id, context_key)` via `redeem_space_offer_atomic()` and enforce `active`, `expires_at`, and `max_redemptions`.
- **Safety:** Blocked peers (`SafetyService`) are excluded from Radar listings and cannot exchange Waves or DMs (`403 BLOCKED`).

### Client State & Reliability
- **`useRadarFeed.ts`:** Uses a `refreshSeq` counter to discard out-of-order responses when filters/radius/Spaces change, and gates `visibilitychange` + foreground polling strictly on `canRunRadar()`.
- **`useSpaceActions.ts`:** `createPool`, `togglePoolActive`, `updatePoolOffer`, and `redeemMatchOffer` are `async` with optimistic rollback + `sanitizeErrorMessage` error toasts. `createPool` uses the server-canonical slug; `syncPools` uses structural comparison (`arePoolsEqual`).
- **`useSpaceFeed.ts`:** Scopes cache invalidations to the affected `shortId` / `postId` instead of wiping all Space feed caches.
- **`useMatchbox.ts`:** Debounces `localStorage` persistence (`300 ms`, flushed on `pagehide`). Legacy client-only mock wave/match simulation (`ActiveMatchCard`, `PendingMatchCard`, `MatchCelebration`, `reconcileAppState`) is removed; live Waves and DMs appear exclusively in `/chats`.

---

## 2. Database & Backend Architecture

### Core Tables
| Table | Purpose | Key Constraints / Indexes |
| :--- | :--- | :--- |
| `public.users` | Stores `radar_enabled BOOLEAN NOT NULL DEFAULT false` (Migration `17`). | Checked on `checkin`, `listPeers`, `sendWave`, `sendDm`. Disabling deletes user's `pool_checkins`. |
| `public.spaces` | Hosted venues/events + singleton `'open'` row. | Unique `lower(short_id)` (`spaces_short_id_lower_idx`), `spaces_discoverable_geo_idx`, `checkin_ttl_minutes BETWEEN 15 AND 1440`. |
| `public.pool_checkins` | Active & paused check-ins with coarse `lat`/`lng` (Migration `18`). | PK `(space_id, visitor_key)`, `pool_checkins_open_geo_idx` partial index (`WHERE paused_at IS NULL AND lat IS NOT NULL AND lng IS NOT NULL`). |
| `public.radar_waves` | Atomic expiring outgoing Waves (Migration `18`). | `UNIQUE (from_user_id, to_user_id)`, `CHECK (from_user_id <> to_user_id)`, indexes `(from_user_id, expires_at DESC)`, `(to_user_id, from_user_id, expires_at DESC)`, `expires_at`. RLS enabled; `dropnote_app` DML only; **0** grants to `dropnote_maintenance`. |
| `public.devices` | `devices.label` JSON holds non-wave presence (`caption`, `anonymity`, `avatarConfig`, coarse `lat`/`lng`, `radiusKm`, filters, joined/active Space IDs, `dmLog`, `dmNotes`). | Accessed **exclusively** via `PresenceRepository`. `saveOwnedDevicePresence` runs a single atomic `UPDATE ... WHERE id = $4 AND (user_id IS NULL OR user_id = $2)`. |
| `public.space_offers` / `public.offer_redemptions` | Multi-promo venue vouchers & idempotent redemption log. | `UNIQUE (offer_id, context_key)`; atomic redemption via `redeem_space_offer_atomic`. |
| `public.space_posts` / `space_post_comments` / `space_post_votes` / `space_member_mutes` | Hosted-venue Space Feed & moderation (`'open'` excluded). | Explicit `edited_at` for author edits; trigger `updated_at` reserved for metadata changes. |

### Query, Concurrency & Headcount Guarantees
- **Distinct-user headcounts:** `countLiveCheckins` and `countLiveCheckinsBySpaceIds` (plus `PostgresHostPortalRepository`) use SQL `GROUP BY space_id` with `COUNT(DISTINCT COALESCE(user_id::text, visitor_key))`, avoiding multi-device double-counting and row-limit truncation (`LIMIT 1000/1500` JS tallies removed).
- **Batched check-ins (no N+1):** `RadarService.checkin` fetches the full `'open'` row from `ensureOpenSpace()`, prunes `missingShortIds` before saving `devices.label` **once**, batch-reads existing check-ins (`findUserCheckinsBySpaceIds`), batch-upserts via deduplicated `UNNEST` (`upsertCheckinsBatch`), and batch-counts headcounts (`countLiveCheckinsBySpaceIds`). `listPeers` also batch-reads check-ins once.
- **SQL geo bounding box for Open Nearby:** `listPeers` passes `openGeoBounds` (`radiusKm + 2 km` padding for coarse grid rounding) to `findLiveCheckinsBySpaceIds` so global check-ins cannot crowd out nearby peers before `LIMIT 250` (legacy rows with `lat IS NULL AND lng IS NULL` pass through during rollout).
- **Indexed slug lookup:** `findSpaceByShortIdIlike` runs a single `WHERE lower(short_id) = lower($1) LIMIT 1` hitting `spaces_short_id_lower_idx`.
- **Race-free Wave quota:** `PostgresPresenceRepository.recordWaveAtomic` executes inside a transaction with `pg_advisory_xact_lock(hashtext('radar_wave:' || $1))`, checks active unexpired count against `WAVE_ALLOWANCE` (`10`), and upserts `(from_user_id, to_user_id)` with `expires_at = now + 24h`. `sendWave` never writes `waveTo`/`waveLog` into `devices.label` and ignores legacy non-expiring `waveTo` for mutual matching (read-only fallback applies only to unexpired `waveLog`).
- **Single-query active chat count:** `countActiveChatsForUser` runs a single SQL `SELECT count(*)::int` excluding left, frozen, and expired pending note chats. `sendWave` and `sendDm` compute updated balances in memory without a duplicate `computeBalance()` round-trip.
- **No redundant disable trigger:** Migration `18` dropped `spaces_cleanup_checkins_on_disable` and `cleanup_inactive_pool_checkins_on_space_disable()`. `RadarService.toggleSpace` and Host Portal delete all check-ins synchronously when pausing a Space.

### `/api/spaces/*` Rate Limiting & Auth Order
- All authenticated `/api/spaces/*` endpoints call `requireAuth(event)` **before** Postgres-backed `enforceRateLimit(...)` so unauthenticated requests fail fast with `401` before touching rate-limit buckets:
  - `checkin` (`30/60s`), `checkout` (`30/60s`), `create` (`15/60s`), `delete` (`10/60s`), `toggle` (`20/60s`), `clear` (`15/60s`), `settings` (`20/60s`), `offer` (`20/60s`), `offers/{upsert,delete}` (`20/60s`), `offers/list` (`60/60s`), `snapshot` (`60/60s`), `lookup` (`30/60s`), `peers` (`60/60s`), `wave` (`30/60s`), `dm` (`15/60s`), `redeem` (`15/60s`).
- `nearby.post.ts` is public and rate-limited (`60/60s`, no unused `getOptionalAuth`).

### Retention & Cleanup (`public.purge_expired_data(INT, INT)`)
- Prunes `pool_checkins` inactive `> 2 hours` or past `expires_at`.
- Prunes expired `radar_waves` (`expires_at <= now()`).
- Prunes expired `space_posts`, expired `space_member_mutes`, and ended (`ends_at < now() - 1h`) or inactive (`active = false` for `7 days`) non-`'open'` Spaces.
- Executed via zero-table-privilege `dropnote_maintenance` (expected schema counts in `scripts/db-check.mjs`: **`45` tables, `13` functions**).
