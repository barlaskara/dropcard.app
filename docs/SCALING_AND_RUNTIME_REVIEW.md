# DropNote Architecture, Authentication, Node.js Runtime & Multi-Node Scaling Review

**Date:** `2026-12-24`  
**Baseline Commit:** `0d2cc0a` *(post `db/migrations/` 01–07 squash, two-role `dropnote_app` separation, runtime timeouts, `PG_POOL_MAX`, `S3ObjectStorageAdapter`, and Supabase runtime removal)*  
**Scope:** Authentication & state portability, Node.js single-threaded event-loop risks, PostgreSQL load/concurrency, frontend/SSR blocking work, and multi-instance scaling readiness.

---

## Executive Summary

> **Remediation Status (2026-12-24):** All **6 P0 fixes** plus targeted **P1/P2/Frontend quick wins** and **Migration `08`** (`db/migrations/20261224000008_08_scaling_rate_limits_and_hardening.sql`) are now implemented in code (see table below). Remaining action before production multi-node rollout: run `npm run db:migrate && npm run db:check` against target databases to apply Migration `08`, and optionally set `DISABLE_IN_REQUEST_CLEANUP=true` when an external cron invokes `purge_expired_data()`.

DropNote's core identity and messaging design is **structurally well-suited for horizontal Node.js scaling**: sessions and devices live in PostgreSQL, the `mb_device` cookie is HMAC-signed, realtime uses stateless adaptive polling instead of sticky WebSockets, and avatars live in S3-compatible object storage.

| Item | Status | Implementation Summary |
| :--- | :---: | :--- |
| **P0-1** (`pg.Pool` `'error'` listener) | **Fixed** | Added `_pool.on("error", ...)` in `server/utils/db.ts`. |
| **P0-2** (DropCode matching off main thread) | **Fixed** | Added `DoodleMatcherPort`, `WorkerPoolDoodleMatcher` (esbuild-bundled `worker_threads` pool via `npm run build:worker`), and 5s single-flight active doodle cache with mutation invalidation in `NoteService`. |
| **P0-3** (Transient DB errors → `503`) | **Fixed** | Added `isDatabaseUnavailableError()` in `server/utils/db.ts`; `getOptionalAuth` / `getOptionalHostAuth` / `getOptionalConsoleAuth` throw HTTP `503` instead of returning `null`. |
| **P0-4** (Spoofable & local rate limits) | **Fixed** | Added `resolveClientIpFromHeaders()` (`TRUST_PROXY`-gated) + atomic Postgres `rate_limit_buckets` (`consume_rate_limit_atomic` RPC in Migration `08`), Better Auth `rateLimit.storage: "database"` (`auth_rate_limits`), `TRUST_PROXY`-gated CSRF forwarded headers, `await enforceRateLimit(...)` across all 70+ handlers, and rate limits on 6 previously unprotected hot routes. |
| **P0-5** (Uncoordinated `purge_expired_data()`) | **Fixed** | Added `pg_try_advisory_xact_lock` in Migration `08`, `DISABLE_IN_REQUEST_CLEANUP=true` opt-out + error logging in `server/utils/cleanup.ts`. |
| **P0-6** (`mb_device` ephemeral key fallback) | **Fixed** | Unified `DEVICE_SESSION_SECRET` → `BETTER_AUTH_SECRET` → `AUTH_SECRET`, deterministic dev fallback, and production fail-fast in `server/utils/device-session.ts`. |
| **P1-1** (`devices.last_seen_at` throttling) | **Fixed** | Conditional SQL update (`last_seen_at < now - 5 minutes`) in `PostgresIdentityRepository.ts`. |
| **P1-2** (Better Auth `session.cookieCache`) | **Fixed** | Enabled compact signed `session.cookieCache` (`maxAge: 120`) on Consumer & Host Portal auth (kept off on Admin Console); added `disableCookieCache` bypass on `getOptionalAuth`/`requireAuth` and enforced it on `/api/account/delete`. |
| **P1-3** (Push non-blocking & OSM geocoder cache) | **Fixed** | `ChatService.send()` push is fire-and-forget `void`; `OsmGeocoderAdapter` adds bounded LRU+TTL+single-flight caching and compliant `DropNote/1.0 (https://dropnote.ch; info@dropnote.ch)` `User-Agent`. *(SMTP/Push background queue remains optional follow-up.)* |
| **P1-4** (Open Space SQL geo filter & schema hygiene) | **Fixed** | Added `geoBounds` SQL bounding-box filter in `SpaceFeedService` / `PostgresSpaceFeedRepository`; Migration `08` adds `messages_touch_updated_at` trigger, anon `abuse_reports` dedupe index, and 90-day `push_subscriptions` pruning. |
| **P1-5** (Avatar magic bytes, streaming & cleanup) | **Fixed** | Added `detectImageMimeFromBytes()` on upload, streaming `getObjectStream()` + `If-None-Match` `304` on avatar GET proxy, and safe `deletePrefix(..., { excludeKey })` pruning of superseded avatars on `ProfileService.update()`. |
| **Frontend 5.1** (Nitro SWR for SSR shells) | **Fixed** | Added multi-plane-safe Nitro `cache: { swr: true, maxAge: 300, staleMaxAge: 86_400, varies: ["host", "x-forwarded-host"] }` on data-free consumer SSR shells (`nuxt.config.ts`). |
| **Frontend 5.2 & 5.4** (Polling jitter & SSR ref) | **Fixed** | Added `±15%` jitter to chat & inbox polling (`realtimeClient.ts`) and isolated SSR refs in `useAppUpdate.ts`. |
| **Frontend 5.3** (`jsQR` off main thread) | **Fixed** | Added `useQrWorker.ts` (prefers native `BarcodeDetector`, falls back to lightweight `app/workers/qr.worker.ts` running `jsQR` off the main thread without waiting for OpenCV). |
| **P2** (DB TLS `verify-full` & `/api/health/ready`) | **Fixed** | `shouldUseSsl()` respects `sslmode=verify-full`/`verify-ca` (`rejectUnauthorized: true`); added `server/api/health/ready.get.ts` + OpenAPI entry. |
| **Deferred / Follow-up** | **Open** | SMTP/Push durable background queue, commercial/self-hosted geocoder option, and future SSE/WS pub/sub via Redis or `LISTEN/NOTIFY`. |

| Severity | Count | Summary |
| :--- | :---: | :--- |
| **P0 (Fix First)** | 6 | Crash risk on idle PG errors, synchronous DropCode matching blocking Node's main thread, transient DB errors triggering destructive device rotation, spoofable/process-local rate limits, uncoordinated `purge_expired_data()` colliding with `dropnote_app` timeouts, and ephemeral `mb_device` signing key fallback. |
| **P1 (Before Heavy Load)** | 5 | `devices.last_seen_at` write amplification, per-request query fan-out / no `cookieCache`, external HTTP/SMTP/Push calls held inside request lifecycles, SQL/indexing gaps (`space_posts_open_geo_idx`, unbounded chat candidates, missing route rate limits), and avatar buffering/magic-byte validation. |
| **Frontend & SSR Audit** | 4 | Full SSR without CDN + SW 6-route warming storm, polling amplification / no jitter, main-thread `jsQR` decoding at 12 FPS on `/scan`, and module-level `updateAvailable` ref in `useAppUpdate.ts`. |
| **P2 (Operational Hardening)** | 4 | DB TLS verification (`rejectUnauthorized: false`), `/api/health/ready` probe, pool sizing + `UV_THREADPOOL_SIZE`, and future SSE/WebSocket pub/sub architecture. |

---

## 1. Immediate Must-Fix Problems (P0 — Fix First)

### P0-1 · Missing `pg.Pool` `'error'` Listener Crashes the Node.js Process
- **Location:** [`server/utils/db.ts`](../server/utils/db.ts#L53-L68) (`getDbPool()`)
- **Root Cause:** `new Pool(...)` registers no `_pool.on("error", ...)` listener.
- **Failure Mode:** On Neon scale-to-zero, PgBouncer idle eviction, or transient network resets, `pg.Pool` emits an `'error'` event for idle clients. In Node.js, an unhandled `EventEmitter` `'error'` event crashes the entire Nitro process and drops every in-flight request.
- **Remediation:**
  1. Attach `_pool.on("error", (err) => console.error("[db:pool] idle client error", err))` immediately when constructing the pool.
  2. Add a graceful shutdown hook calling `_pool?.end()` on `SIGTERM`/`SIGINT` during rolling deploys.

### P0-2 · Synchronous CPU-Heavy DropCode Matching Blocks Node's Event Loop
- **Locations:**
  - [`packages/backend/src/modules/notes/application/NoteService.ts`](../packages/backend/src/modules/notes/application/NoteService.ts#L104-L130) (`create()`)
  - [`packages/backend/src/modules/notes/application/NoteService.ts`](../packages/backend/src/modules/notes/application/NoteService.ts#L227-L270) (`match()`)
  - [`packages/vision-core/src/findBestMatch.ts`](../packages/vision-core/src/findBestMatch.ts)
  - [`server/api/sparks/match.post.ts`](../server/api/sparks/match.post.ts)
  - [`app/pages/scan.vue`](../app/pages/scan.vue#L374-L389) (fires `POST /api/sparks/match` every `700 ms` — ~1.4 req/s per active scanner)
- **Root Cause:** Every `match()` and doodle `create()` fetches up to **500** active `qr_codes` rows (including `doodle_variants_hex`), unpacks bitmaps, and runs synchronous JS `findBestMatch()` / `checkDuplicateWithLocation()` (up to 4 rotations × 25 shift positions per candidate) directly on the single Node.js main thread.
- **Failure Mode:** A burst of concurrent scanners starves the event loop, stalling unrelated chat polls, auth checks, API responses, and SSR HTML renders on the same server instance.
- **Remediation:**
  1. Offload `findBestMatch` and `checkDuplicateWithLocation` to a bounded `worker_threads` pool (e.g., `piscina`) or a dedicated matching worker service.
  2. Pre-filter candidates in SQL (bounding box when coordinates exist, plus an ink-density column for cheap pre-screening).
  3. Cache active doodle candidates briefly (5–10s TTL per node or Redis) instead of pulling 500 bitmap rows on every 700 ms scan tick.
  4. Benchmark `findBestMatch` at 500 codes to establish baseline p50/p95/p99 CPU time.

### P0-3 · Transient DB / Pool Errors Silently Downgrade Signed-In Users & Trigger Destructive Device Rotation
- **Locations:**
  - [`server/utils/auth.ts`](../server/utils/auth.ts#L76-L81) (`getOptionalAuth()`)
  - [`server/utils/plane-auth.ts`](../server/utils/plane-auth.ts#L51-L60) (`getOptionalHostAuth()`) & [`L102-L111`](../server/utils/plane-auth.ts#L102-L111) (`getOptionalConsoleAuth()`)
  - [`packages/backend/src/modules/identity/application/IdentityService.ts`](../packages/backend/src/modules/identity/application/IdentityService.ts#L50-L82)
  - [`app/utils/device-identity.ts`](../app/utils/device-identity.ts#L243-L255)
  - [`app/composables/useDeviceIdentity.ts`](../app/composables/useDeviceIdentity.ts#L114-L122)
- **Root Cause:** `getOptionalAuth()` and both plane-auth equivalents catch **all** non-403 exceptions (including `pg.Pool` `connectionTimeoutMillis: 5_000`, `statement_timeout = '15s'`, or transient DB restarts) and return `null` (treating the user as anonymous).
- **Failure Mode:** Under DB saturation, signed-in users whose `mb_device` row has `devices.user_id != null` appear to `IdentityService` as `authUserId = null` holding an owned device. That triggers HTTP `409` (`deviceMismatch` / `requiresRotation`), causing the client to wipe local device keys and rotate to a fresh anonymous identity merely because the DB was briefly slow.
- **Remediation:**
  1. Distinguish missing/invalid session cookies from infrastructure/DB errors; rethrow DB/pool/timeout errors as HTTP `503 Service Unavailable` instead of returning `null`.
  2. Restrict client-side destructive rotation to explicit `DEVICE_OWNER_MISMATCH` responses only — never on transient `5xx` errors.

### P0-4 · Client-Spoofable Rate Limiting & Process-Local Rate/Auth Buckets
- **Locations:**
  - [`server/utils/validate.ts`](../server/utils/validate.ts#L42-L73) (`rateBuckets` `Map`, `enforceRateLimit()`, `getRequestIP(event, { xForwardedFor: true })` at line 68)
  - [`server/middleware/csrf.ts`](../server/middleware/csrf.ts#L24-L25) (`xForwardedProto` / `xForwardedHost` trusted unconditionally)
  - [`packages/backend/src/modules/identity/infra/createDropNoteAuth.ts`](../packages/backend/src/modules/identity/infra/createDropNoteAuth.ts)
  - [`packages/backend/src/modules/identity/infra/createHostPortalAuth.ts`](../packages/backend/src/modules/identity/infra/createHostPortalAuth.ts)
  - [`packages/backend/src/modules/identity/infra/createConsoleAdminAuth.ts`](../packages/backend/src/modules/identity/infra/createConsoleAdminAuth.ts)
- **Root Cause:**
  1. `enforceRateLimit()` calls `getRequestIP(event, { xForwardedFor: true })` unconditionally without checking `TRUST_PROXY`. Any direct-to-origin client can rotate a fake `X-Forwarded-For` header on every request and bypass all rate limits (OTP sending, DropCode matching, avatar upload, geocoder proxy, etc.). Similarly, `server/middleware/csrf.ts` trusts `xForwardedProto`/`xForwardedHost` unconditionally.
  2. `rateBuckets` is an in-memory `Map`, and Better Auth's built-in rate limiter defaults to `storage: "memory"` when neither `secondaryStorage` nor `rateLimit.storage` is configured. Across `N` Node instances, effective limits multiply by `N`.
- **Remediation:**
  1. Reuse the `TRUST_PROXY`-aware IP extraction pattern from [`AuthAbusePolicy.ts`](../packages/backend/src/modules/identity/domain/AuthAbusePolicy.ts) inside `enforceRateLimit()` and gate forwarded proto/host handling in CSRF checks behind `TRUST_PROXY`.
  2. Configure Better Auth `rateLimit: { storage: "database" }` or Redis `secondaryStorage`.
  3. Move `enforceRateLimit()` to a shared store (Redis, edge WAF rate rules, or PostgreSQL) before deploying multiple Node instances.

### P0-5 · Uncoordinated Multi-Node `purge_expired_data()` Collides With Migration 07 `dropnote_app` Timeouts
- **Locations:**
  - [`server/utils/cleanup.ts`](../server/utils/cleanup.ts#L484-L505) (`CLEANUP_INTERVAL_MS = 5 * 60 * 1000`, `lastCleanupAt`, `maybeRunScheduledCleanup()`)
  - [`server/utils/container.ts`](../server/utils/container.ts#L199-L200)
  - [`db/migrations/20261220000007_07_security_rpcs_and_maintenance.sql`](../db/migrations/20261220000007_07_security_rpcs_and_maintenance.sql#L551-L906) (`purge_expired_data()`) & [`L1048-L1050`](../db/migrations/20261220000007_07_security_rpcs_and_maintenance.sql#L1048-L1050) (`dropnote_app` timeouts)
- **Root Cause:** Migration 07 rightly added defensive role-level timeouts on `dropnote_app` (`statement_timeout = '15s'`, `lock_timeout = '5s'`, `idle_in_transaction_session_timeout = '30s'`). However, `maybeRunScheduledCleanup()` still fires the heavy 20-step `SELECT public.purge_expired_data()` opportunistically from normal request paths (`ChatService.list`, `NoteService.match`) gated only by an in-memory 5-minute timestamp.
- **Failure Mode:** Across `N` Node instances (plus optional `pg_cron` or external cron), concurrent `purge_expired_data()` calls compete on row locks across `chats`, `messages`, `qr_codes`, and `devices`, consume runtime pool connections, hit the new `5s` lock timeout or `15s` statement timeout, and fail silently (`catch {}`).
- **Remediation:**
  1. In Migration `08+`, guard `purge_expired_data()` with `IF NOT pg_try_advisory_xact_lock(...) THEN RETURN jsonb_build_object('skipped', true); END IF;`.
  2. Disable opportunistic in-request execution in production (or gate behind an explicit env flag) and run `purge_expired_data()` exclusively from a single scheduled job (external cron or dedicated `dropnote_maintenance` role, as outlined in [`DATABASE_MIGRATION_GUIDE.md`](./DATABASE_MIGRATION_GUIDE.md)).

### P0-6 · Silent Ephemeral Signing Key Fallback for `mb_device` Cookie
- **Locations:**
  - [`server/utils/device-session.ts`](../server/utils/device-session.ts#L51-L73) (`hmacKey()`)
  - [`server/utils/better-auth.ts`](../server/utils/better-auth.ts#L23-L36) (`resolveAuthSecret()`)
- **Root Cause:** `device-session.ts` checks only `DEVICE_SESSION_SECRET` and `BETTER_AUTH_SECRET` (ignoring `AUTH_SECRET`, unlike `better-auth.ts`). If neither is set, it silently generates a random in-memory CSPRNG key (`crypto.getRandomValues`).
- **Failure Mode:** If misconfigured across multiple Node instances (or after any restart), every instance generates a different key and rejects `mb_device` cookies minted by sibling nodes, causing unexpected session churn and device re-registration.
- **Remediation:**
  1. Unify secret resolution across `device-session.ts` and `better-auth.ts`.
  2. Fail fast at startup when `NODE_ENV === "production"` if `DEVICE_SESSION_SECRET`, `BETTER_AUTH_SECRET`, `EMAIL_HMAC_PEPPER`, or `VAPID_*` keys are absent (never silently generate ephemeral signing keys in production).

---

## 2. What Recent Database Migration Updates (`b28ce09` → `0d2cc0a`) Already Solved

The recent database refactor and hardening commits resolved several foundational multi-node and portability concerns:

- **Provider-independent 7-file baseline (`db/migrations/`):** 40 active tables and 13 functions with zero `@supabase/supabase-js` runtime dependencies, zero `auth.uid()` / PostgREST dependencies, and SHA-256 checksum tracking (`app_migrations.applied_migrations`).
- **Two-role least-privilege separation:** Owner DDL/backups are isolated to CLI-only `MIGRATION_DATABASE_URL`, while runtime uses `dropnote_app` over `DATABASE_URL` (no DDL, `admin_audit_logs` append-only, RLS enforced).
- **Defensive runtime timeouts on `dropnote_app`:** `statement_timeout = '15s'`, `lock_timeout = '5s'`, and `idle_in_transaction_session_timeout = '30s'` prevent runaway queries and idle transactions from exhausting pool connections. *(Also raises the urgency of P0-5 above.)*
- **Configurable connection pool size:** [`server/utils/db.ts`](../server/utils/db.ts#L45-L51) now supports `PG_POOL_MAX` (default `10`, clamped `1..50`) so multi-worker deployments can budget connections explicitly behind PgBouncer.
- **Clean realtime swap point:** [`server/utils/realtime.ts`](../server/utils/realtime.ts) removed the dead Supabase Realtime HTTP broadcasts and is now a zero-overhead `RealtimePort` hook for future Redis Pub/Sub or PostgreSQL `LISTEN/NOTIFY`.
- **Portable S3 object storage & verification:** `S3ObjectStorageAdapter` handles avatars via path-style SigV4 with legacy avatar migration verified via `npm run db:check`.

---

## 3. Authentication & State Multi-Node Readiness Matrix

| Component | Backing Store | Multi-Node Status | Notes |
| :--- | :--- | :---: | :--- |
| Consumer Better Auth (`dropnote.ch`) | PostgreSQL (`auth_sessions`) | Ready *(tune P1-2)* | Stateless across nodes; every request hits DB until `cookieCache` is enabled. |
| Host Portal (`host.dropnote.ch`) | PostgreSQL (`host_sessions`) | Ready | Isolated `dn-host` cookie prefix & DB tables. |
| Admin Console (`console.dropnote.ch`) | PostgreSQL (`console_sessions`) | Ready | Isolated `dn-console` cookie prefix & `DROPNOTE_ADMIN_EMAILS` gate. |
| Passkey & OTP verifications | PostgreSQL (`*_verifications`, `*_passkeys`) | Ready | Shared across all nodes. |
| Device cookie (`mb_device`) | HMAC-SHA256 cookie + `devices` table | **Conditional (P0-6)** | Safe only when `DEVICE_SESSION_SECRET` / `BETTER_AUTH_SECRET` match across all nodes and ephemeral fallback is disabled in prod. |
| Disposable-email abuse & IP cooldowns | PostgreSQL (`auth_verifications`) | Ready | Uses `TRUST_PROXY`-aware `extractClientIp()`. |
| Better Auth built-in rate limits | **Process memory (default)** | **Broken (P0-4)** | `N` servers allow `N ×` limit; switch to DB or Redis storage. |
| `enforceRateLimit()` (`server/utils/validate.ts`) | **Process memory `Map`** | **Broken (P0-4)** | `N` servers allow `N ×` limit **and** ignores `TRUST_PROXY` (`X-Forwarded-For` spoofable). |
| `maybeRunScheduledCleanup()` (`server/utils/cleanup.ts`) | **Process memory timer** | **Broken (P0-5)** | Fires concurrently from every node + collides with `dropnote_app` timeouts. |
| VAPID Push keys (`server/utils/push.ts`) | Env vars (prod) / `/tmp` (dev) | Ready *(prod)* | Required from env in production; verify all nodes share identical keys. |
| Profile avatars (`S3ObjectStorageAdapter`) | S3-compatible bucket | Ready *(tune P1-5)* | No local disk state; currently buffered in RAM on GET proxy. |

---

## 4. High-Priority Scaling Bottlenecks (P1 — Fix Before Heavy Load)

### P1-1 · Write Amplification on Every Authenticated Request (`devices.last_seen_at`)
- **Locations:** [`IdentityService.ts`](../packages/backend/src/modules/identity/application/IdentityService.ts#L77), [`PostgresIdentityRepository.ts`](../packages/backend/src/modules/identity/infra/PostgresIdentityRepository.ts#L46-L50)
- **Problem:** `IdentityService.resolve()` fires an unguarded `UPDATE public.devices SET last_seen_at = $2::timestamptz WHERE id = $1::uuid` on **every** API call — including 2.5 s chat polls. At 1,000 active chatters, that creates ~400 writes/sec (plus WAL, index churn, and dead tuples) to `devices` alone.
- **Remediation:** Throttle in SQL (`AND last_seen_at < $2::timestamptz - INTERVAL '5 minutes'`) or gate behind a short-TTL in-process map.

### P1-2 · Query Fan-Out Per Request & Missing Better Auth `cookieCache`
- **Locations:** [`server/utils/auth.ts`](../server/utils/auth.ts), [`server/api/auth/session.get.ts`](../server/api/auth/session.get.ts#L24), [`ChatService.ts`](../packages/backend/src/modules/chats/application/ChatService.ts#L501-L515)
- **Problem:** Each `POST /api/chats/poll` executes ~6–7 queries (session/user lookup, device lookup, `last_seen_at` write, chat lookup, messages query, anonymous slot count). At 1,000 users polling every 2.5 s, that produces ~400 req/s and ~2,600 queries/s. `GET /api/auth/session` also performs a separate `COUNT(*)` query on `user_passkeys`.
- **Remediation:**
  1. Enable short-lived Better Auth `session.cookieCache` (60–300 s) on read-heavy endpoints while keeping fresh DB ban/revocation checks on sensitive mutations.
  2. Streamline/combine hot `poll` queries (e.g., skip `countMessagesBySlot` once a participant is registered or past quota).

### P1-3 · External Network I/O Held Open Inside Request Lifecycles (Web Push, SMTP, OSM Geocoder)
- **Locations:**
  - [`ChatService.ts`](../packages/backend/src/modules/chats/application/ChatService.ts#L481) (`await this.notifications.notifyChatMessage(...)`) & [`server/utils/push.ts`](../server/utils/push.ts) (`5s` timeout + `300ms` retry)
  - [`packages/backend/src/kernel/email/NodemailerEmailAdapter.ts`](../packages/backend/src/kernel/email/NodemailerEmailAdapter.ts#L36-L40) (`pool: false`, up to `20s` combined timeouts)
  - [`packages/backend/src/modules/location/infra/OsmGeocoderAdapter.ts`](../packages/backend/src/modules/location/infra/OsmGeocoderAdapter.ts)
- **Problem:**
  1. `chats.send` blocks its HTTP response waiting on APNs/FCM push delivery (up to 5–10 s stall if a push relay is slow).
  2. `NodemailerEmailAdapter` opens a fresh TCP/TLS/SMTP handshake per OTP/notification email inside the auth request handler.
  3. `OsmGeocoderAdapter` proxies public `photon.komoot.io` and `nominatim.openstreetmap.org` directly with **no server-side cache** and a generic `User-Agent: MatchboxApp/1.0`. Under multi-user load, Nominatim's 1 req/s per-IP policy will rate-limit or ban your Node egress IPs.
- **Remediation:**
  1. Decouple push and transactional email delivery into a bounded async queue / background worker with retry.
  2. Add server-side geocoder caching (rounded coordinates / normalized query TTL cache), set a compliant `User-Agent` with a real contact email/URL, or migrate to a commercial/self-hosted geocoder.

### P1-4 · SQL, Indexing & Route Rate-Limit Gaps Under Growth
- **Unused Open Space geo index (`space_posts_open_geo_idx`):** [`PostgresSpaceFeedRepository.ts`](../packages/backend/src/modules/space-feed/infra/PostgresSpaceFeedRepository.ts#L255-L309) fetches the latest `LIMIT 50` posts globally across all cities, and `SpaceFeedService` filters distance in JS. Once other cities produce >50 posts, local Open Space posts vanish from results. Push a bounding-box `WHERE` filter into SQL for `short_id = 'open'`.
- **Unbounded `findCandidateChatsForActor()` + `Promise.all` burst:** [`PostgresChatRepository.ts`](../packages/backend/src/modules/chats/infra/PostgresChatRepository.ts#L106-L138) has no `LIMIT`, and [`ChatService.ts`](../packages/backend/src/modules/chats/application/ChatService.ts#L235-L236) runs `Promise.all(accessibleCandidates.map(...applyLazyRetention...))`, which can burst concurrent updates against a 10-connection pool. Verify query plan on the 6-way `OR` (`device_a/b`, `participant_a/b`, `anon_token_a/b`) and bound concurrency.
- **Missing rate limits on hot/expensive endpoints:** Notably un-limited routes include `server/api/chats/{list,get,bind}.post.ts`, `server/api/profile/avatar/[userId]/[filename].get.ts`, `server/api/spaces/feed/list.post.ts`, and `server/api/spaces/checkin.post.ts`.
- **Schema hardening candidates for Migration `08+`:**
  1. Add deduplication unique index on `abuse_reports` for anonymous `reported_device_id` (currently only `reported_user_id` is deduplicated).
  2. Add a `BEFORE UPDATE` trigger for `messages.updated_at` as a safety net alongside manual updates in [`PostgresChatRepository.ts`](../packages/backend/src/modules/chats/infra/PostgresChatRepository.ts#L297-L335).
  3. Add 90-day stale `push_subscriptions` pruning inside `purge_expired_data()`.

### P1-5 · Avatar Proxy Buffering, Unvalidated Magic Bytes & Orphaned S3 Objects
- **Locations:**
  - [`server/api/profile/avatar.post.ts`](../server/api/profile/avatar.post.ts)
  - [`server/api/profile/avatar/[userId]/[filename].get.ts`](../server/api/profile/avatar/[userId]/[filename].get.ts)
  - [`packages/backend/src/kernel/storage/S3ObjectStorageAdapter.ts`](../packages/backend/src/kernel/storage/S3ObjectStorageAdapter.ts#L279-L299)
- **Problem:** `getObject()` buffers the full file (`res.arrayBuffer()`, up to 5 MB) in Node heap on every uncached GET request with no rate limit. `avatar.post.ts` trusts the client-supplied `Content-Type` header without verifying image magic bytes and leaves old avatar objects orphaned in S3 on replacement.
- **Remediation:** Stream `res.body` (or serve via CDN / signed URLs), verify JPEG/PNG/WebP magic bytes on upload, rate-limit/cache avatar GETs behind a CDN, and delete superseded avatar keys.

---

## 5. Frontend Code & SSR Audit (Blocking Work & Load Amplification)

### 5.1 SSR Overhead Without CDN + Service Worker Warming Storm
- **Locations:** [`nuxt.config.ts`](../nuxt.config.ts#L189-L295), [`app/plugins/bootstrap.client.ts`](../app/plugins/bootstrap.client.ts#L45-L120), [`public/sw-push.js`](../public/sw-push.js#L187-L260)
- **Observation:** All pages render via SSR (`useAsyncData`/`useFetch` are unused; all state hydrates client-side in `bootstrap.client.ts`). Meanwhile, `sw-push.js` triggers `WARM_CACHE` (`/offline` + assets) and `WARM_PWA_HEAVY` (5 SSR HTML routes: `/`, `/chats`, `/scan`, `/radar`, `/offline` + `opencv.js` / `opencv.wasm`) on installed PWAs.
- **Risk:** The `s-maxage=300, stale-while-revalidate=86400` headers only offload Node if a shared CDN sits in front. Without a CDN, traffic spikes amplify SSR rendering by up to 6× on Node's main thread.
- **Remediation:** Ensure a CDN sits in front honoring `s-maxage`, or enable Nitro `swr` / prerendered static app shells for these data-free routes.

### 5.2 Client Polling Matrix & Thundering-Herd Risk

| Source | Endpoint(s) | Interval | Behavior |
| :--- | :--- | :--- | :--- |
| Active chat ([`realtimeClient.ts`](../app/adapters/web/realtimeClient.ts)) | `POST /api/chats/poll` | `2.5s → 5s → 8s` | Pauses when hidden/offline; good adaptive backoff. |
| Global inbox ([`useNotifications.ts`](../app/composables/useNotifications.ts)) | `POST /api/chats/list` + `POST /api/contacts/list-requests` | `25s` | Runs even while inside an active chat room (`chats/list` uses `fingerprint`). |
| Radar ([`useRadarFeed.ts`](../app/features/radar/useRadarFeed.ts)) | Radar refresh | `12s` | Active when Radar/Spaces enabled. |
| Contact requests fallback ([`useContactRequests.ts`](../app/features/contacts/useContactRequests.ts)) | `POST /api/contacts/list-requests` | `15s` | Only when realtime reports disconnected. |
| Spaces sync ([`useMatchbox.ts`](../app/composables/useMatchbox.ts)) | Spaces sync | `30s` | Gated by `canAccessRadarSpaces`. |
| DropCode scanner ([`scan.vue`](../app/pages/scan.vue#L374)) | `POST /api/sparks/match` | `700 ms` | **Primary CPU amplification source (P0-2).** |

- **Remediation:** Add `±15%` jitter to all client polling intervals to prevent synchronized spikes after deploys or network reconnects; avoid polling `contacts/list-requests` separately when inbox fingerprint is unchanged.

### 5.3 Browser Main-Thread Blocking (`jsQR` at 12 FPS)
- **Locations:** [`app/pages/scan.vue`](../app/pages/scan.vue#L509-L518), [`packages/vision-web/src/decodeQr.ts`](../packages/vision-web/src/decodeQr.ts)
- **Good:** OpenCV DropCode processing is properly isolated in [`app/workers/vision.worker.ts`](../app/workers/vision.worker.ts).
- **Issue:** In QR scan mode, `scan.vue` calls `decodeQrFromVideo()` (`drawImage` + `getImageData` up to 640 px + synchronous `jsQR`) on the **browser main thread at 12 FPS**, which can cause mobile UI jank on lower-end phones.
- **Remediation:** Prefer native `BarcodeDetector` where available and fall back to decoding `jsQR` inside a Web Worker. *(Note: `printPdf.ts` also runs synchronously on the main thread, which is acceptable on the low-traffic `/print` page.)*

### 5.4 SSR Cross-Request State Isolation Check
- Most module-level mutable variables in `app/composables/`, `app/features/`, `app/utils/`, and `app/adapters/` are safely gated behind `typeof window !== "undefined"` or `bootstrap.client.ts`.
- **Single hygiene fix:** [`app/composables/useAppUpdate.ts`](../app/composables/useAppUpdate.ts#L10) defines module-level `const updateAvailable = ref(false)` instead of `useState(...)`. Convert it to `useState` so future SSR callers cannot share reactive state across requests.

---

## 6. Operational & Multi-Node Hardening (P2)

1. **Enforce DB TLS certificate verification:** [`server/utils/db.ts`](../server/utils/db.ts#L16-L31) always returns `{ rejectUnauthorized: false }` for remote hosts, even when `sslmode=verify-full` is specified. Respect `sslmode=verify-full` and system/provider CA certs in production.
2. **Add readiness probe:** Keep [`server/api/health.get.ts`](../server/api/health.get.ts) lightweight for liveness, and add `/api/health/ready` running a short-timeout `SELECT 1` so load balancers stop routing to nodes that lose DB connectivity.
3. **Budget pool connections & threadpool size:** Size `N × PG_POOL_MAX` safely below PgBouncer / Neon `-pooler` limits (e.g., `PG_POOL_MAX=5..10` per Node worker). Set `UV_THREADPOOL_SIZE=8..16` for concurrent `scrypt` (Host Portal passwords), crypto, and DNS lookups.
4. **Future SSE / WebSockets fan-out:** When eventually replacing polling, wire [`server/utils/realtime.ts`](../server/utils/realtime.ts) to Redis Pub/Sub or PostgreSQL `LISTEN/NOTIFY` (using a dedicated non-pooled session connection per Node instance) so multi-node deployments remain free of sticky sessions.

---

## 7. Target Multi-Node Reference Architecture

```text
                        ┌────────────────────────────────────┐
                        │     CDN / Edge WAF / Rate Limit    │
                        │  (Caches /_nuxt/** & s-maxage HTML)│
                        └─────────────────┬──────────────────┘
                                          │
                        ┌─────────────────▼──────────────────┐
                        │  Stateless L7 LB (No Sticky Req'd) │
                        └───────┬──────────────────┬─────────┘
                                │                  │
                ┌───────────────▼──┐            ┌──▼───────────────┐
                │  Nitro Node #1   │   . . .    │  Nitro Node #N   │
                │ + worker_threads │            │ + worker_threads │
                │  (vision match)  │            │  (vision match)  │
                └───────┬──┬───────┘            └──┬──┬────────────┘
                        │  │                       │  │
           ┌────────────┘  │      Optional Redis   │  └──────────────┐
           │               └──► (shared rate limit │                 │
           │                    & future pub/sub)  │                 │
           ▼                                       ▼                 ▼
┌──────────────────────┐              ┌──────────────────┐  ┌──────────────────┐
│ PgBouncer (-pooler)  │              │  S3 Object Store │  │ Single Cron /    │
│  dropnote_app role   │◄─────────────┤  (Avatars, CDN)  │  │ Maintenance Role │
└──────────┬───────────┘   advisory   └──────────────────┘  │ + Push/SMTP Jobs │
           │                lock                            └──────────────────┘
           ▼
┌──────────────────────┐
│ PostgreSQL 17+       │
│ (40 tables, RLS on,  │
│  15s/5s/30s timeouts)│
└──────────────────────┘
```
